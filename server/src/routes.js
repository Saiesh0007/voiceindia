// Every API route. Roles:
//   shopkeeper  /api/shop/*   their own shop only
//   customer    /api/me/*     every shop where their phone is on record
//   admin       /api/admin/*  totals and account management, no customer ledgers
import { randomInt, createHash } from 'node:crypto';
import { createRouter, bad, notFound, HttpError } from './http.js';
import { q, tx } from './db.js';
import { hashSecret, verifyLogin, createSession, endSession, rateLimited, noteFailure, PHONE, PIN, normPhone, checkSecret } from './auth.js';
import { shopOf, catalogOf, stockOf, takeStock, returnStock, exportState, importState, balances, newClientId } from './ledger.js';
import { priceLines } from '../../app/js/pricing.js';
import { trends, lowStock, stockDelta } from '../../app/js/insights.js';
import { matchPayment } from '../../app/js/match.js';
import { seedState } from '../../app/js/data.js';

export const api = createRouter();
const sha256 = s => createHash('sha256').update(s).digest('hex');
const money = n => Math.round(Number(n) * 100) / 100;
const need = cond => { if (!cond) throw bad('invalid_input'); };
const maskPhone = p => (p && p.length === 10 ? `${p.slice(0, 2)}xxxxx${p.slice(7)}` : '');

/** Guard: the route needs a logged-in user with one of these roles. */
const role = (...roles) => ctx => {
  if (!ctx.user) throw new HttpError(401, 'login_required');
  if (!roles.includes(ctx.user.role)) throw new HttpError(403, 'forbidden');
};

api.get('/api/health', async () => {
  await q('select 1');
  return { ok: true, time: new Date().toISOString() };
});

// ================================================================ auth
function checkCredentials(ctx, { phone, pin }) {
  if (rateLimited('user:' + ctx.ip)) throw new HttpError(429, 'too_many_attempts');
  phone = normPhone(phone);
  if (!PHONE.test(phone)) throw bad('invalid_phone', 'A 10-digit mobile number is needed');
  if (!PIN.test(String(pin || ''))) throw bad('invalid_pin', 'The PIN is 4 to 6 digits');
  return { phone, pin: String(pin) };
}
async function loginReply(user) {
  const s = await createSession(user);
  const out = { token: s.token, expiresAt: s.expiresAt, user: { id: user.id, role: user.role, name: user.name, phone: user.phone || null } };
  if (user.role === 'shopkeeper') {
    const shop = s.shop;
    if (shop) await q('update shops set seen_at = now() where id = $1', [shop.id]);
    out.shop = shop ? { id: shop.id, name: shop.name, latin: shop.latin, lang: shop.lang, demo: shop.is_demo } : null;
  }
  return out;
}

api.post('/api/auth/shopkeeper/register', async ctx => {
  const { phone, pin } = checkCredentials(ctx, ctx.body);
  const name = String(ctx.body.name || '').trim().slice(0, 80);
  const shopName = String(ctx.body.shopName || '').trim().slice(0, 80);
  need(name && shopName);
  const lang = ['hi', 'mr', 'en'].includes(ctx.body.lang) ? ctx.body.lang : 'hi';
  const user = await tx(async c => {
    const exists = await c.query("select 1 from users where role = 'shopkeeper' and phone = $1", [phone]);
    if (exists.rows[0]) throw new HttpError(409, 'phone_taken', 'A shop is already registered with this number');
    const u = (await c.query("insert into users (role, phone, name, secret_hash) values ('shopkeeper', $1, $2, $3) returning *",
      [phone, name, await hashSecret(pin)])).rows[0];
    await c.query('insert into shops (owner_id, name, latin, lang) values ($1, $2, $3, $4)', [u.id, shopName, String(ctx.body.shopLatin || shopName).slice(0, 80), lang]);
    return u;
  });
  ctx.status = 201;
  return loginReply(user);
});

api.post('/api/auth/shopkeeper/login', async ctx => {
  const { phone, pin } = checkCredentials(ctx, ctx.body);
  const r = await verifyLogin({ role: 'shopkeeper', phone, secret: pin });
  if (r.error) { noteFailure('user:' + ctx.ip); throw new HttpError(r.status, r.error); }
  return loginReply(r.user);
});

// A customer activates their account with the one-time code their shop gave them,
// which proves the phone number is theirs.
api.post('/api/auth/customer/register', async ctx => {
  const { phone, pin } = checkCredentials(ctx, ctx.body);
  const code = String(ctx.body.code || '').replace(/\D/g, '');
  need(/^\d{6}$/.test(code));
  const user = await tx(async c => {
    const inv = (await c.query('select * from invites where code_hash = $1 and used_at is null and expires_at > now() for update', [sha256(`${phone}:${code}`)])).rows[0];
    if (!inv) { noteFailure('user:' + ctx.ip); throw new HttpError(400, 'invalid_code', 'This code is wrong, used or expired. Ask the shop for a new one.'); }
    const exists = await c.query("select 1 from users where role = 'customer' and phone = $1", [phone]);
    if (exists.rows[0]) throw new HttpError(409, 'phone_taken', 'An account already exists for this number. Log in instead.');
    const name = String(ctx.body.name || '').trim().slice(0, 80) ||
      ((await c.query('select name from customers where shop_id = $1 and client_id = $2', [inv.shop_id, inv.customer_client_id])).rows[0] || {}).name || '';
    const u = (await c.query("insert into users (role, phone, name, secret_hash) values ('customer', $1, $2, $3) returning *", [phone, name, await hashSecret(pin)])).rows[0];
    await c.query('update invites set used_at = now() where code_hash = $1', [inv.code_hash]);
    return u;
  });
  ctx.status = 201;
  return loginReply(user);
});

api.post('/api/auth/customer/login', async ctx => {
  const { phone, pin } = checkCredentials(ctx, ctx.body);
  const r = await verifyLogin({ role: 'customer', phone, secret: pin });
  if (r.error) { noteFailure('user:' + ctx.ip); throw new HttpError(r.status, r.error); }
  return loginReply(r.user);
});

api.post('/api/auth/admin/login', async ctx => {
  if (rateLimited('admin:' + ctx.ip, 10)) throw new HttpError(429, 'too_many_attempts');
  const username = String(ctx.body.username || '').trim(), password = String(ctx.body.password || '');
  need(username && password);
  const r = await verifyLogin({ role: 'admin', username, secret: password });
  if (r.error) { noteFailure('admin:' + ctx.ip); throw new HttpError(r.status, r.error); }
  return loginReply(r.user);
});

api.post('/api/auth/logout', async ctx => {
  role('shopkeeper', 'customer', 'admin')(ctx);
  await endSession(ctx.user);
  // the shop goes offline for its customers at once, unless the owner is still logged in on another phone
  if (ctx.user.role === 'shopkeeper' && ctx.user.shop_id) {
    await q(`update shops set seen_at = null where id = $1
      and not exists (select 1 from sessions where user_id = $2 and expires_at > now())`, [ctx.user.shop_id, ctx.user.id]);
  }
  return { ok: true };
});

api.get('/api/auth/me', async ctx => {
  role('shopkeeper', 'customer', 'admin')(ctx);
  const u = ctx.user;
  return { user: { id: u.id, role: u.role, name: u.name, phone: u.phone || null, username: u.username || null }, expiresAt: u.expires_at };
});

api.post('/api/auth/change-pin', async ctx => {
  role('shopkeeper', 'customer', 'admin')(ctx);
  const oldPin = String(ctx.body.oldPin || ''), newPin = String(ctx.body.newPin || '');
  if (ctx.user.role === 'admin' ? newPin.length < 10 : !PIN.test(newPin)) throw bad('invalid_pin');
  const u = (await q('select secret_hash from users where id = $1', [ctx.user.id])).rows[0];
  if (!(await checkSecret(oldPin, u.secret_hash))) throw new HttpError(401, 'wrong_credentials');
  await q('update users set secret_hash = $2 where id = $1', [ctx.user.id, await hashSecret(newPin)]);
  await q('delete from sessions where user_id = $1 and token_hash <> $2', [ctx.user.id, ctx.user.tokenHash]);
  return { ok: true };
});

// ================================================================ shop: the whole ledger
const shopCtx = async (ctx, c) => { role('shopkeeper')(ctx); return shopOf(c, ctx.user); };

api.get('/api/shop', async ctx => {
  const shop = await shopCtx(ctx, { query: q });
  return { id: shop.id, name: shop.name, latin: shop.latin, upi: shop.upi, lang: shop.lang, voiceReplies: shop.voice_replies, consent: shop.consent, demo: shop.is_demo, syncedAt: shop.synced_at };
});
api.patch('/api/shop', async ctx => {
  const shop = await shopCtx(ctx, { query: q });
  const b = ctx.body;
  const r = await q(`update shops set name = coalesce($2, name), latin = coalesce($3, latin), upi = coalesce($4, upi), lang = coalesce($5, lang),
      voice_replies = coalesce($6, voice_replies), consent = coalesce($7, consent) where id = $1 returning *`,
    [shop.id, b.name ? String(b.name).slice(0, 80) : null, b.latin ? String(b.latin).slice(0, 80) : null, b.upi !== undefined ? String(b.upi).slice(0, 100) : null,
      ['hi', 'mr', 'en'].includes(b.lang) ? b.lang : null, typeof b.voiceReplies === 'boolean' ? b.voiceReplies : null, typeof b.consent === 'boolean' ? b.consent : null]);
  const s = r.rows[0];
  return { id: s.id, name: s.name, latin: s.latin, upi: s.upi, lang: s.lang, voiceReplies: s.voice_replies, consent: s.consent };
});

// The shop's profile: logo, shop-front photo, address and map location.
const LOGO_MAX = 120 * 1024, PHOTO_MAX = 700 * 1024; // characters of data URL
const IMAGE = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;
const profileOf = s => ({ address: s.address || '', lat: s.lat ?? null, lng: s.lng ?? null, logo: s.logo || null, photo: s.photo || null,
  hours: s.hours || '', updatedAt: s.profile_at || null });
function image(v, max, field) {
  if (v === undefined) return undefined;
  if (v === null || v === '') return null;
  if (typeof v !== 'string' || !IMAGE.test(v)) throw bad('bad_image', `${field} must be a JPEG, PNG or WebP data URL`);
  if (v.length > max) throw new HttpError(413, 'image_too_large', `${field} is too large`);
  return v;
}
api.get('/api/shop/profile', async ctx => {
  const shop = await shopCtx(ctx, { query: q });
  const r = await q('select address, lat, lng, logo, photo, hours, profile_at from shops where id = $1', [shop.id]);
  return profileOf(r.rows[0]);
});
api.put('/api/shop/profile', async ctx => {
  const shop = await shopCtx(ctx, { query: q });
  const b = ctx.body || {};
  const logo = image(b.logo, LOGO_MAX, 'logo'), photo = image(b.photo, PHOTO_MAX, 'photo');
  let lat = b.lat, lng = b.lng;
  if (lat === null || lng === null) { lat = null; lng = null; }
  else if (lat !== undefined || lng !== undefined) {
    lat = Number(lat); lng = Number(lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) throw bad('bad_location');
  }
  const sets = [], vals = [shop.id];
  const put = (col, v) => { if (v !== undefined) { vals.push(v); sets.push(`${col} = $${vals.length}`); } };
  put('logo', logo); put('photo', photo);
  if (b.address !== undefined) put('address', String(b.address || '').trim().slice(0, 300));
  if (b.hours !== undefined) put('hours', String(b.hours || '').trim().slice(0, 80));
  if (lat !== undefined) { put('lat', lat); put('lng', lng); }
  sets.push('profile_at = now()');
  const r = await q(`update shops set ${sets.join(', ')} where id = $1 returning address, lat, lng, logo, photo, hours, profile_at`, vals);
  return profileOf(r.rows[0]);
});

// The phone app's backup and restore.
// One round trip each: the session already knows the shop.
const sessionShop = ctx => { role('shopkeeper')(ctx); if (!ctx.user.shop_id) throw new HttpError(404, 'no_shop'); return { id: ctx.user.shop_id }; };
api.get('/api/shop/sync', async ctx => ({ state: await exportState({ query: q }, sessionShop(ctx)) }));
// "The shop is online": the app checks in once a minute while the owner is logged in and it is open.
const ONLINE_SQL = "(s.seen_at is not null and s.seen_at > now() - interval '3 minutes')";
api.post('/api/shop/ping', async ctx => {
  const shop = sessionShop(ctx);
  await q('update shops set seen_at = now() where id = $1', [shop.id]);
  return { ok: true, online: true };
});
api.put('/api/shop/sync', async ctx => {
  const saved = await importState({ query: q }, sessionShop(ctx), ctx.body.state);
  return { ok: true, saved, syncedAt: new Date().toISOString() };
});

// ---------------------------------------------------------------- customers
api.get('/api/shop/customers', async ctx => {
  const shop = await shopCtx(ctx, { query: q });
  const bal = await balances({ query: q }, shop.id);
  const rows = (await q('select client_id, name, latin, phone, note, note_latin, lang from customers where shop_id = $1 order by name', [shop.id])).rows;
  return { customers: rows.map(r => ({ id: r.client_id, name: r.name, latin: r.latin, phone: r.phone, note: r.note, noteLatin: r.note_latin, lang: r.lang, balance: bal[r.client_id] || 0 })) };
});
api.post('/api/shop/customers', async ctx => {
  const shop = await shopCtx(ctx, { query: q });
  const name = String(ctx.body.name || '').trim().slice(0, 80);
  need(name);
  const phone = ctx.body.phone ? normPhone(ctx.body.phone) : '';
  if (phone && !PHONE.test(phone)) throw bad('invalid_phone');
  const id = newClientId('c');
  await q(`insert into customers (shop_id, client_id, name, latin, phone, note, note_latin, lang, added) values ($1, $2, $3, $4, $5, $6, $7, $8, true)`,
    [shop.id, id, name, String(ctx.body.latin || name).slice(0, 80), phone, ctx.body.note || null, ctx.body.noteLatin || null, ['hi', 'mr', 'en'].includes(ctx.body.lang) ? ctx.body.lang : shop.lang]);
  ctx.status = 201;
  return { id, name, phone, balance: 0 };
});
async function customerRow(shopId, clientId) {
  const r = (await q('select * from customers where shop_id = $1 and client_id = $2', [shopId, clientId])).rows[0];
  if (!r) throw notFound('no_customer');
  return r;
}
api.get('/api/shop/customers/:id', async ctx => {
  const shop = await shopCtx(ctx, { query: q });
  const cu = await customerRow(shop.id, ctx.params.id);
  const entries = (await q('select client_id, type, amount, items, lines, via, transcript, at, consent from entries where customer_id = $1 order by at desc', [cu.id])).rows;
  const balance = entries.reduce((a, e) => a + (e.type === 'credit' ? e.amount : -e.amount), 0);
  return { id: cu.client_id, name: cu.name, latin: cu.latin, phone: cu.phone, note: cu.note, balance: money(balance),
    entries: entries.map(e => ({ id: e.client_id, type: e.type, amount: e.amount, items: e.items, lines: e.lines, via: e.via, transcript: e.transcript, at: e.at, consent: e.consent })) };
});
api.patch('/api/shop/customers/:id', async ctx => {
  const shop = await shopCtx(ctx, { query: q });
  const cu = await customerRow(shop.id, ctx.params.id);
  const b = ctx.body;
  const phone = b.phone !== undefined ? (b.phone ? normPhone(b.phone) : '') : null;
  if (phone && !PHONE.test(phone)) throw bad('invalid_phone');
  await q('update customers set name = coalesce($2, name), latin = coalesce($3, latin), phone = coalesce($4, phone), note = coalesce($5, note) where id = $1',
    [cu.id, b.name ? String(b.name).slice(0, 80) : null, b.latin ? String(b.latin).slice(0, 80) : null, phone, b.note !== undefined ? String(b.note).slice(0, 80) : null]);
  return { ok: true };
});
api.delete('/api/shop/customers/:id', async ctx => {
  const shop = await shopCtx(ctx, { query: q });
  const cu = await customerRow(shop.id, ctx.params.id);
  const n = (await q('select count(*)::int as n from entries where customer_id = $1', [cu.id])).rows[0].n;
  if (n && ctx.query.get('force') !== 'true') throw new HttpError(409, 'has_entries', 'This customer has entries; pass ?force=true to delete them too');
  await q('delete from customers where id = $1', [cu.id]);
  return { ok: true };
});

// A one-time code the customer uses to make their own account (valid 7 days).
api.post('/api/shop/customers/:id/invite', async ctx => {
  const shop = await shopCtx(ctx, { query: q });
  const cu = await customerRow(shop.id, ctx.params.id);
  if (!PHONE.test(cu.phone)) throw bad('no_phone', 'Add the customer’s phone number first');
  const code = String(randomInt(0, 1000000)).padStart(6, '0');
  const expires = new Date(Date.now() + 7 * 24 * 3600 * 1000);
  await q('insert into invites (code_hash, shop_id, customer_client_id, phone, expires_at) values ($1, $2, $3, $4, $5)',
    [sha256(`${cu.phone}:${code}`), shop.id, cu.client_id, cu.phone, expires]);
  ctx.status = 201;
  return { code, phone: cu.phone, expiresAt: expires.toISOString() };
});

// ---------------------------------------------------------------- entries (udhaar and jama)
api.get('/api/shop/entries', async ctx => {
  const shop = await shopCtx(ctx, { query: q });
  const p = [shop.id], where = ['e.shop_id = $1'];
  if (ctx.query.get('customerId')) { p.push(ctx.query.get('customerId')); where.push(`cu.client_id = $${p.length}`); }
  if (ctx.query.get('from')) { p.push(new Date(ctx.query.get('from'))); where.push(`e.at >= $${p.length}`); }
  if (ctx.query.get('to')) { p.push(new Date(ctx.query.get('to'))); where.push(`e.at < $${p.length}`); }
  const limit = Math.min(500, Math.max(1, parseInt(ctx.query.get('limit') || '100', 10)));
  const r = await q(`select e.*, cu.client_id as cid from entries e join customers cu on cu.id = e.customer_id where ${where.join(' and ')} order by e.at desc limit ${limit}`, p);
  return { entries: r.rows.map(e => ({ id: e.client_id, customerId: e.cid, type: e.type, amount: e.amount, items: e.items, lines: e.lines, via: e.via, transcript: e.transcript, at: e.at, consent: e.consent })) };
});
api.post('/api/shop/entries', async ctx => {
  role('shopkeeper')(ctx);
  const b = ctx.body;
  need(b.type === 'credit' || b.type === 'payment');
  return tx(async c => {
    const shop = await shopOf(c, ctx.user);
    const cu = (await c.query('select * from customers where shop_id = $1 and client_id = $2', [shop.id, String(b.customerId || '')])).rows[0];
    if (!cu) throw notFound('no_customer');
    const lines = Array.isArray(b.lines) ? b.lines : null;
    let amount = b.amount !== undefined ? money(b.amount) : null;
    if (amount === null && lines) { const bill = priceLines(lines, (await catalogOf(c, shop.id)).catalog); if (bill.complete) amount = bill.total; }
    if (!(amount > 0)) throw bad('invalid_amount', 'Give an amount, or items whose prices are known');
    const stockOut = b.type === 'credit' && lines ? await takeStock(c, shop.id, lines) : null;
    const id = newClientId('e');
    await c.query(`insert into entries (shop_id, customer_id, client_id, type, amount, items, lines, via, transcript, at, stock_out)
      values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
      [shop.id, cu.id, id, b.type, amount, JSON.stringify(Array.isArray(b.items) ? b.items : []), lines ? JSON.stringify(lines) : null,
        String(b.via || 'api').slice(0, 16), String(b.transcript || '').slice(0, 500), b.at ? new Date(b.at) : new Date(), stockOut ? JSON.stringify(stockOut) : null]);
    const bal = (await balances(c, shop.id))[cu.client_id];
    ctx.status = 201;
    return { id, customerId: cu.client_id, type: b.type, amount, stockOut, balance: bal };
  });
});
api.patch('/api/shop/entries/:id', async ctx => {
  const shop = await shopCtx(ctx, { query: q });
  const b = ctx.body;
  if (b.type !== undefined) need(b.type === 'credit' || b.type === 'payment');
  if (b.amount !== undefined) need(Number(b.amount) > 0);
  const r = await q('update entries set amount = coalesce($3, amount), type = coalesce($4, type) where shop_id = $1 and client_id = $2 returning client_id',
    [shop.id, ctx.params.id, b.amount !== undefined ? money(b.amount) : null, b.type || null]);
  if (!r.rows[0]) throw notFound('no_entry');
  return { ok: true };
});
api.delete('/api/shop/entries/:id', async ctx => {
  role('shopkeeper')(ctx);
  return tx(async c => {
    const shop = await shopOf(c, ctx.user);
    const e = (await c.query('delete from entries where shop_id = $1 and client_id = $2 returning stock_out', [shop.id, ctx.params.id])).rows[0];
    if (!e) throw notFound('no_entry');
    await returnStock(c, shop.id, e.stock_out); // undo puts the goods back on the shelf
    return { ok: true };
  });
});

// ---------------------------------------------------------------- items, prices, stock
api.get('/api/shop/items', async ctx => {
  const shop = await shopCtx(ctx, { query: q });
  const { catalog } = await catalogOf({ query: q }, shop.id);
  const st = await stockOf({ query: q }, shop.id);
  return { items: Object.values(catalog).map(it => ({ id: it.id, name: it.name, unit: it.unit, price: it.price, custom: it.custom, stock: st[it.id] ?? null })) };
});
api.post('/api/shop/items', async ctx => {
  const shop = await shopCtx(ctx, { query: q });
  const name = String(ctx.body.name || '').trim().slice(0, 80);
  need(name);
  const unit = ['kg', 'g', 'l', 'ml', 'packet', 'piece', 'dozen', 'bottle', 'bag'].includes(ctx.body.unit) ? ctx.body.unit : 'piece';
  const price = ctx.body.price === undefined || ctx.body.price === null ? null : money(ctx.body.price);
  if (price !== null && !(price >= 0)) throw bad('invalid_price');
  const id = newClientId('i');
  await q('insert into items (shop_id, client_id, name, latin, unit, price, words) values ($1, $2, $3, $4, $5, $6, $7)',
    [shop.id, id, name, String(ctx.body.latin || name).slice(0, 80), unit, price, JSON.stringify([name, ctx.body.latin].filter(Boolean))]);
  ctx.status = 201;
  return { id, name, unit, price };
});
api.put('/api/shop/items/:id/price', async ctx => {
  const shop = await shopCtx(ctx, { query: q });
  const price = money(ctx.body.price);
  if (!(price >= 0)) throw bad('invalid_price');
  const own = await q('update items set price = $3 where shop_id = $1 and client_id = $2 returning client_id', [shop.id, ctx.params.id, price]);
  if (!own.rows[0]) {
    const { catalog } = await catalogOf({ query: q }, shop.id);
    if (!catalog[ctx.params.id]) throw notFound('no_item');
    await q('insert into prices (shop_id, item_id, price) values ($1, $2, $3) on conflict (shop_id, item_id) do update set price = excluded.price', [shop.id, ctx.params.id, price]);
  }
  return { id: ctx.params.id, price };
});
api.get('/api/shop/stock', async ctx => {
  const shop = await shopCtx(ctx, { query: q });
  const { catalog } = await catalogOf({ query: q }, shop.id);
  const st = await stockOf({ query: q }, shop.id);
  return { stock: st, low: lowStock(st, catalog) };
});
api.post('/api/shop/stock/in', async ctx => {
  role('shopkeeper')(ctx);
  need(Array.isArray(ctx.body.lines) && ctx.body.lines.length);
  return tx(async c => {
    const shop = await shopOf(c, ctx.user);
    const { catalog } = await catalogOf(c, shop.id);
    const delta = stockDelta(ctx.body.lines.map(l => ({ id: l.itemId || l.id, qty: Number(l.qty), unit: l.unit || null, worth: null })), catalog);
    if (!Object.keys(delta).length) throw bad('no_known_items');
    await returnStock(c, shop.id, delta);
    return { added: delta, stock: await stockOf(c, shop.id) };
  });
});
api.put('/api/shop/stock/:itemId', async ctx => {
  const shop = await shopCtx(ctx, { query: q });
  const qty = Number(ctx.body.qty);
  if (!(qty >= 0)) throw bad('invalid_qty');
  await q('insert into stock (shop_id, item_id, qty) values ($1, $2, $3) on conflict (shop_id, item_id) do update set qty = excluded.qty', [shop.id, ctx.params.itemId, qty]);
  return { itemId: ctx.params.itemId, qty };
});

// ---------------------------------------------------------------- cash sales
api.get('/api/shop/sales', async ctx => {
  const shop = await shopCtx(ctx, { query: q });
  const r = await q('select client_id, at, lines, total from sales where shop_id = $1 order by at desc limit 200', [shop.id]);
  return { sales: r.rows.map(s => ({ id: s.client_id, at: s.at, lines: s.lines, total: s.total })) };
});
api.post('/api/shop/sales', async ctx => {
  role('shopkeeper')(ctx);
  need(Array.isArray(ctx.body.lines) && ctx.body.lines.length);
  return tx(async c => {
    const shop = await shopOf(c, ctx.user);
    const bill = priceLines(ctx.body.lines, (await catalogOf(c, shop.id)).catalog);
    const total = ctx.body.total !== undefined ? money(ctx.body.total) : bill.complete ? bill.total : null;
    if (!(total > 0)) throw bad('invalid_amount');
    const stockOut = await takeStock(c, shop.id, ctx.body.lines);
    const id = newClientId('s');
    await c.query('insert into sales (shop_id, client_id, at, lines, total, stock_out) values ($1, $2, now(), $3, $4, $5)',
      [shop.id, id, JSON.stringify(bill.lines), total, JSON.stringify(stockOut)]);
    ctx.status = 201;
    return { id, total, stockOut };
  });
});
api.delete('/api/shop/sales/:id', async ctx => {
  role('shopkeeper')(ctx);
  return tx(async c => {
    const shop = await shopOf(c, ctx.user);
    const s = (await c.query('delete from sales where shop_id = $1 and client_id = $2 returning stock_out', [shop.id, ctx.params.id])).rows[0];
    if (!s) throw notFound('no_sale');
    await returnStock(c, shop.id, s.stock_out);
    return { ok: true };
  });
});

// ---------------------------------------------------------------- reminders and UPI payments
api.get('/api/shop/reminders', async ctx => {
  const shop = await shopCtx(ctx, { query: q });
  const r = await q('select customer_client_id, at, amount from reminders where shop_id = $1 order by at desc', [shop.id]);
  return { reminders: r.rows.map(x => ({ customerId: x.customer_client_id, at: x.at, amount: x.amount })) };
});
api.post('/api/shop/reminders', async ctx => {
  const shop = await shopCtx(ctx, { query: q });
  const cu = await customerRow(shop.id, String(ctx.body.customerId || ''));
  const amount = (await balances({ query: q }, shop.id))[cu.client_id] || 0;
  if (amount <= 0) throw new HttpError(409, 'nothing_due');
  await q(`insert into reminders (shop_id, customer_client_id, at, amount) values ($1, $2, now(), $3)
    on conflict (shop_id, customer_client_id) do update set at = now(), amount = excluded.amount`, [shop.id, cu.client_id, amount]);
  return { customerId: cu.client_id, amount, phone: cu.phone || null };
});
// Who paid? The soundbox only says the amount; this uses the same matching as the app.
api.post('/api/shop/upi/match', async ctx => {
  const shop = await shopCtx(ctx, { query: q });
  const amount = money(ctx.body.amount);
  if (!(amount > 0)) throw bad('invalid_amount');
  const bal = await balances({ query: q }, shop.id);
  const rem = Object.fromEntries((await q('select customer_client_id, at, amount from reminders where shop_id = $1', [shop.id])).rows
    .map(r => [r.customer_client_id, r.amount !== null ? { at: new Date(r.at).getTime(), amount: r.amount } : null]));
  const last = Object.fromEntries((await q(`select cu.client_id, max(e.at) as at from customers cu join entries e on e.customer_id = cu.id where cu.shop_id = $1 group by cu.client_id`, [shop.id])).rows
    .map(r => [r.client_id, new Date(r.at).getTime()]));
  const people = Object.keys(bal).map(id => ({ id, bal: bal[id], remind: rem[id] || null, askedAt: null, lastEntryAt: last[id] || null }));
  return matchPayment(amount, people);
});
api.get('/api/shop/unmatched', async ctx => {
  const shop = await shopCtx(ctx, { query: q });
  const r = await q('select client_id, amount, at, transcript from unmatched_payments where shop_id = $1 order by at', [shop.id]);
  return { unmatched: r.rows.map(u => ({ id: u.client_id, amount: u.amount, at: u.at, transcript: u.transcript })) };
});
api.post('/api/shop/unmatched', async ctx => {
  const shop = await shopCtx(ctx, { query: q });
  const amount = money(ctx.body.amount);
  if (!(amount > 0)) throw bad('invalid_amount');
  const id = newClientId('u');
  await q('insert into unmatched_payments (shop_id, client_id, amount, at, transcript) values ($1, $2, $3, now(), $4)', [shop.id, id, amount, String(ctx.body.transcript || '').slice(0, 500)]);
  ctx.status = 201;
  return { id, amount };
});
api.post('/api/shop/unmatched/:id/assign', async ctx => {
  role('shopkeeper')(ctx);
  return tx(async c => {
    const shop = await shopOf(c, ctx.user);
    const u = (await c.query('delete from unmatched_payments where shop_id = $1 and client_id = $2 returning *', [shop.id, ctx.params.id])).rows[0];
    if (!u) throw notFound('no_payment');
    const cu = (await c.query('select * from customers where shop_id = $1 and client_id = $2', [shop.id, String(ctx.body.customerId || '')])).rows[0];
    if (!cu) throw notFound('no_customer');
    const id = newClientId('e');
    await c.query(`insert into entries (shop_id, customer_id, client_id, type, amount, via, transcript, at) values ($1, $2, $3, 'payment', $4, 'upi', $5, $6)`,
      [shop.id, cu.id, id, u.amount, u.transcript, u.at]);
    return { entryId: id, customerId: cu.client_id, amount: u.amount };
  });
});
api.delete('/api/shop/unmatched/:id', async ctx => {
  const shop = await shopCtx(ctx, { query: q });
  const r = await q('delete from unmatched_payments where shop_id = $1 and client_id = $2 returning client_id', [shop.id, ctx.params.id]);
  if (!r.rows[0]) throw notFound('no_payment');
  return { ok: true };
});

// ---------------------------------------------------------------- summaries
api.get('/api/shop/summary', async ctx => {
  const shop = await shopCtx(ctx, { query: q });
  const today = (await q(`select coalesce(sum(amount) filter (where type = 'credit'), 0) as credit, coalesce(sum(amount) filter (where type = 'payment'), 0) as paid, count(*)::int as n
    from entries where shop_id = $1 and at >= date_trunc('day', now() at time zone 'Asia/Kolkata') at time zone 'Asia/Kolkata'`, [shop.id])).rows[0];
  const bal = await balances({ query: q }, shop.id);
  const names = Object.fromEntries((await q('select client_id, name from customers where shop_id = $1', [shop.id])).rows.map(r => [r.client_id, r.name]));
  const dues = Object.entries(bal).filter(([, b]) => b > 0).map(([id, b]) => ({ customerId: id, name: names[id], balance: money(b) })).sort((a, b) => b.balance - a.balance);
  const { catalog } = await catalogOf({ query: q }, shop.id);
  return { today: { credit: today.credit, paid: today.paid, entries: today.n }, totalDue: money(dues.reduce((a, d) => a + d.balance, 0)), dues,
    lowStock: lowStock(await stockOf({ query: q }, shop.id), catalog),
    unmatched: (await q('select count(*)::int as n from unmatched_payments where shop_id = $1', [shop.id])).rows[0].n };
});
api.get('/api/shop/trends', async ctx => {
  const shop = await shopCtx(ctx, { query: q });
  const period = ['day', 'week', 'month'].includes(ctx.query.get('period')) ? ctx.query.get('period') : 'week';
  const state = await exportState({ query: q }, shop);
  const { catalog } = await catalogOf({ query: q }, shop.id);
  return trends({ entries: state.entries, sales: state.sales, catalog, stock: state.stock }, period);
});

// ================================================================ customers: every shop they owe
api.get('/api/me/shops', async ctx => {
  role('customer')(ctx);
  const r = await q(`select s.id, s.name, s.latin, s.upi, s.logo, s.address, ${ONLINE_SQL} as online, s.seen_at,
      coalesce(sum(case when e.type = 'credit' then e.amount when e.type = 'payment' then -e.amount end), 0) as balance,
      coalesce(sum(e.amount) filter (where e.type = 'payment'), 0) as paid, max(e.at) as last_at
    from customers cu join shops s on s.id = cu.shop_id left join entries e on e.customer_id = cu.id
    where cu.phone = $1 group by s.id order by balance desc`, [ctx.user.phone]);
  // since when the udhaar is due at each shop (the balance last went from clear to owing), and any promised date
  const ents = await q(`select cu.shop_id, e.type, e.amount, e.at from entries e join customers cu on cu.id = e.customer_id
    where cu.phone = $1 order by e.at`, [ctx.user.phone]);
  const since = {}, run = {};
  for (const x of ents.rows) {
    const before = run[x.shop_id] || 0;
    run[x.shop_id] = money(before + (x.type === 'credit' ? x.amount : -x.amount));
    if (before <= 0 && run[x.shop_id] > 0) since[x.shop_id] = x.at;
    if (run[x.shop_id] <= 0) delete since[x.shop_id];
  }
  const prom = await q("select distinct on (shop_id) shop_id, due_date, amount from cust_notes where phone = $1 and kind = 'promise' and status = 'open' order by shop_id, created_at desc", [ctx.user.phone]);
  const promise = Object.fromEntries(prom.rows.map(x => [x.shop_id, { dueDate: x.due_date, amount: x.amount === null ? null : money(x.amount) }]));
  const shops = r.rows.map(x => ({ id: x.id, name: x.name, latin: x.latin, upi: x.upi || null, logo: x.logo || null, address: x.address || '',
    balance: money(x.balance), paid: money(x.paid), lastAt: x.last_at, online: !!x.online, seenAt: x.seen_at,
    dueSince: since[x.id] || null, promise: promise[x.id] || null }));
  return { shops, totalDue: money(shops.reduce((a, s) => a + Math.max(0, s.balance), 0)) };
});
api.get('/api/me/shops/:shopId', async ctx => {
  role('customer')(ctx);
  if (!/^[0-9a-f-]{36}$/i.test(ctx.params.shopId)) throw notFound('no_shop');
  const shop = (await q(`select s.id, s.name, s.latin, s.upi, s.logo, s.photo, s.address, s.lat, s.lng, s.hours, ${ONLINE_SQL} as online, s.seen_at
    from shops s where s.id = $1`, [ctx.params.shopId])).rows[0];
  if (!shop) throw notFound('no_shop');
  const e = await q(`select e.client_id, e.type, e.amount, e.items, e.lines, e.at from entries e join customers cu on cu.id = e.customer_id
    where cu.shop_id = $1 and cu.phone = $2 order by e.at desc limit 200`, [shop.id, ctx.user.phone]);
  if (!e.rows.length && !(await q('select 1 from customers where shop_id = $1 and phone = $2', [shop.id, ctx.user.phone])).rows[0]) throw notFound('no_shop');
  const balance = e.rows.reduce((a, x) => a + (x.type === 'credit' ? x.amount : -x.amount), 0);
  const orders = await q('select * from orders where shop_id = $1 and phone = $2 order by created_at desc limit 20', [shop.id, ctx.user.phone]);
  const notes = await q('select * from cust_notes where shop_id = $1 and phone = $2 order by created_at desc limit 30', [shop.id, ctx.user.phone]);
  return { shop: { id: shop.id, name: shop.name, latin: shop.latin, upi: shop.upi || null, logo: shop.logo || null, photo: shop.photo || null,
    address: shop.address || '', lat: shop.lat ?? null, lng: shop.lng ?? null, hours: shop.hours || '', online: !!shop.online, seenAt: shop.seen_at }, balance: money(balance),
    entries: e.rows.map(x => ({ id: x.client_id, type: x.type, amount: x.amount, items: x.items, lines: x.lines, at: x.at })),
    orders: orders.rows.map(orderOut), notes: notes.rows.map(noteOut) };
});

// ---------------------------------------------------------------- the customer talks to the shop: orders and notes
const orderOut = o => ({ id: o.id, text: o.text, status: o.status, total: o.total === null ? null : money(o.total), entryId: o.entry_client_id || null,
  reason: o.reason || '', received: o.received, feedback: o.feedback || '', createdAt: o.created_at, decidedAt: o.decided_at, receivedAt: o.received_at,
  customerName: o.customer_name || '', ...(o.cid !== undefined ? { customerId: o.cid } : {}) });
const noteOut = n => ({ id: n.id, kind: n.kind, entryId: n.entry_client_id || null, amount: n.amount === null ? null : money(n.amount),
  dueDate: n.due_date || null, note: n.note || '', status: n.status, createdAt: n.created_at,
  doneAt: n.done_at, customerName: n.customer_name || '', ...(n.cid !== undefined ? { customerId: n.cid } : {}) });
const UUID = /^[0-9a-f-]{36}$/i;
/** The customer's record at this shop (by their phone), or 404. */
async function myCustomer(ctx, shopId) {
  role('customer')(ctx);
  if (!UUID.test(String(shopId))) throw notFound('no_shop');
  const cu = (await q('select client_id, name from customers where shop_id = $1 and phone = $2 limit 1', [shopId, ctx.user.phone])).rows[0];
  if (!cu) throw notFound('no_shop');
  return cu;
}
const text300 = v => String(v || '').replace(/\s+/g, ' ').trim().slice(0, 300);

api.post('/api/me/shops/:shopId/orders', async ctx => {
  const cu = await myCustomer(ctx, ctx.params.shopId);
  const text = text300(ctx.body && ctx.body.text);
  need(text.length >= 2);
  const open = (await q("select count(*)::int as n from orders where shop_id = $1 and phone = $2 and status = 'new'", [ctx.params.shopId, ctx.user.phone])).rows[0].n;
  if (open >= 5) throw new HttpError(429, 'too_many_orders', 'Five orders are already waiting for the shop');
  const r = await q('insert into orders (shop_id, phone, customer_name, text) values ($1, $2, $3, $4) returning *', [ctx.params.shopId, ctx.user.phone, cu.name, text]);
  ctx.status = 201;
  return { order: orderOut(r.rows[0]) };
});
api.post('/api/me/orders/:id/cancel', async ctx => {
  role('customer')(ctx);
  if (!UUID.test(ctx.params.id)) throw notFound('no_order');
  const r = await q("update orders set status = 'cancelled', decided_at = now() where id = $1 and phone = $2 and status = 'new' returning *", [ctx.params.id, ctx.user.phone]);
  if (!r.rows[0]) throw notFound('no_order');
  return { order: orderOut(r.rows[0]) };
});
api.post('/api/me/orders/:id/received', async ctx => {
  role('customer')(ctx);
  if (!UUID.test(ctx.params.id)) throw notFound('no_order');
  const b = ctx.body || {};
  need(typeof b.received === 'boolean');
  const r = await q(`update orders set received = $3, feedback = $4, received_at = now() where id = $1 and phone = $2 and status = 'accepted' returning *`,
    [ctx.params.id, ctx.user.phone, b.received, text300(b.feedback)]);
  if (!r.rows[0]) throw notFound('no_order');
  return { order: orderOut(r.rows[0]) };
});
api.post('/api/me/shops/:shopId/notes', async ctx => {
  const cu = await myCustomer(ctx, ctx.params.shopId);
  const b = ctx.body || {};
  need(['wrong', 'paid', 'promise'].includes(b.kind));
  const amount = b.amount === undefined || b.amount === null || b.amount === '' ? null : Number(b.amount);
  if (amount !== null) need(Number.isFinite(amount) && amount > 0 && amount < 1e7);
  let due = null;
  if (b.kind === 'promise') {
    need(/^\d{4}-\d{2}-\d{2}$/.test(String(b.dueDate || '')));
    due = String(b.dueDate);
    const days = (new Date(due + 'T00:00:00Z') - new Date(new Date().toISOString().slice(0, 10) + 'T00:00:00Z')) / 86400000;
    need(days >= -1 && days <= 91); // a day of slack either way: the phone's date is local, the server's is UTC
  }
  if (b.kind === 'wrong') need(typeof b.entryId === 'string' && b.entryId.length > 0 && b.entryId.length <= 64);
  if (b.kind === 'wrong' && !(await q('select 1 from entries e join customers cu on cu.id = e.customer_id where cu.shop_id = $1 and cu.phone = $2 and e.client_id = $3 limit 1',
    [ctx.params.shopId, ctx.user.phone, b.entryId])).rows[0]) throw notFound('no_entry');
  if (b.kind === 'paid') need(amount !== null);
  const open = (await q("select count(*)::int as n from cust_notes where shop_id = $1 and phone = $2 and status = 'open'", [ctx.params.shopId, ctx.user.phone])).rows[0].n;
  if (open >= 20) throw new HttpError(429, 'too_many_notes');
  // a new promise replaces the one before it
  if (b.kind === 'promise') await q("update cust_notes set status = 'done', done_at = now() where shop_id = $1 and phone = $2 and kind = 'promise' and status = 'open'", [ctx.params.shopId, ctx.user.phone]);
  const r = await q(`insert into cust_notes (shop_id, phone, customer_name, kind, entry_client_id, amount, due_date, note) values ($1, $2, $3, $4, $5, $6, $7, $8) returning *`,
    [ctx.params.shopId, ctx.user.phone, cu.name, b.kind, b.kind === 'wrong' ? b.entryId : null, amount, due, text300(b.note)]);
  ctx.status = 201;
  return { note: noteOut(r.rows[0]) };
});

// The shop's inbox: orders and what customers said, with the customer's current id in the khata.
const CID_SQL = '(select cu.client_id from customers cu where cu.shop_id = x.shop_id and cu.phone = x.phone limit 1) as cid';
api.get('/api/shop/inbox', async ctx => {
  const shop = sessionShop(ctx);
  const orders = await q(`select x.*, ${CID_SQL} from orders x where x.shop_id = $1 and (x.status = 'new' or x.created_at > now() - interval '30 days')
    order by x.created_at desc limit 60`, [shop.id]);
  const notes = await q(`select x.*, ${CID_SQL} from cust_notes x where x.shop_id = $1 and (x.status = 'open' or x.created_at > now() - interval '30 days')
    order by x.created_at desc limit 60`, [shop.id]);
  return { orders: orders.rows.map(orderOut), notes: notes.rows.map(noteOut) };
});
api.post('/api/shop/orders/:id/decide', async ctx => {
  const shop = sessionShop(ctx);
  if (!UUID.test(ctx.params.id)) throw notFound('no_order');
  const b = ctx.body || {};
  need(typeof b.accept === 'boolean');
  const total = b.total === undefined || b.total === null ? null : Number(b.total);
  if (b.accept) need(total !== null && Number.isFinite(total) && total >= 0 && total < 1e7);
  const r = await q(`update orders set status = $3, total = $4, entry_client_id = $5, reason = $6, decided_at = now()
    where id = $1 and shop_id = $2 and status = 'new' returning *`,
    [ctx.params.id, shop.id, b.accept ? 'accepted' : 'declined', b.accept ? total : null, b.accept && b.entryId ? String(b.entryId).slice(0, 64) : null, text300(b.reason)]);
  if (!r.rows[0]) throw notFound('no_order');
  return { order: orderOut(r.rows[0]) };
});
api.post('/api/shop/notes/:id/done', async ctx => {
  const shop = sessionShop(ctx);
  if (!UUID.test(ctx.params.id)) throw notFound('no_note');
  const r = await q("update cust_notes set status = 'done', done_at = now() where id = $1 and shop_id = $2 returning *", [ctx.params.id, shop.id]);
  if (!r.rows[0]) throw notFound('no_note');
  return { note: noteOut(r.rows[0]) };
});

// ================================================================ admin
api.get('/api/admin/stats', async ctx => {
  role('admin')(ctx);
  const one = async (sql, p = []) => (await q(sql, p)).rows[0];
  const users = await one(`select count(*) filter (where role = 'shopkeeper')::int as shopkeepers, count(*) filter (where role = 'customer')::int as customers,
    count(*) filter (where role = 'shopkeeper' and created_at > now() - interval '7 days')::int as new_shops_7d,
    count(*) filter (where disabled)::int as disabled from users`);
  const led = await one(`select (select count(*)::int from customers) as customer_records,
    (select count(*)::int from entries where at > now() - interval '1 day') as entries_24h,
    (select count(*)::int from entries where at > now() - interval '7 days') as entries_7d,
    (select coalesce(sum(case when type = 'credit' then amount else -amount end), 0) from entries) as outstanding,
    (select coalesce(sum(amount), 0) from entries where type = 'credit' and at > now() - interval '7 days') as credit_7d,
    (select coalesce(sum(amount), 0) from entries where type = 'payment' and at > now() - interval '7 days') as collected_7d,
    (select coalesce(sum(total), 0) from sales where at > now() - interval '7 days') as cash_sales_7d,
    (select count(*)::int from entries where via = 'voice' and at > now() - interval '7 days') as voice_7d,
    (select count(*)::int from entries where via = 'upi' and at > now() - interval '7 days') as upi_7d`);
  const logins = await one(`select count(distinct user_id) filter (where success and role = 'shopkeeper' and at > now() - interval '1 day')::int as shops_active_24h,
    count(*) filter (where not success and at > now() - interval '1 day')::int as failed_24h from login_events`);
  return { users, ledger: { ...led, outstanding: money(led.outstanding), voiceShare7d: led.entries_7d ? Math.round(led.voice_7d / led.entries_7d * 100) : null }, logins };
});
api.get('/api/admin/shops', async ctx => {
  role('admin')(ctx);
  const r = await q(`select s.id, s.name, s.lang, s.is_demo, s.created_at, s.synced_at, u.id as owner_id, u.name as owner, u.phone, u.disabled, u.last_login_at,
      (select count(*)::int from customers c where c.shop_id = s.id) as customers,
      (select count(*)::int from entries e where e.shop_id = s.id and e.at > now() - interval '7 days') as entries_7d,
      (select coalesce(sum(case when type = 'credit' then amount else -amount end), 0) from entries e where e.shop_id = s.id) as outstanding
    from shops s join users u on u.id = s.owner_id order by s.created_at desc`);
  return { shops: r.rows.map(x => ({ id: x.id, name: x.name, lang: x.lang, demo: x.is_demo, createdAt: x.created_at, syncedAt: x.synced_at, ownerId: x.owner_id,
    owner: x.owner, phone: x.phone, disabled: x.disabled, lastLoginAt: x.last_login_at, customers: x.customers, entries7d: x.entries_7d, outstanding: money(x.outstanding) })) };
});
api.get('/api/admin/shops/:id', async ctx => {
  role('admin')(ctx);
  if (!/^[0-9a-f-]{36}$/i.test(ctx.params.id)) throw notFound('no_shop');
  const s = (await q('select s.*, u.name as owner, u.phone, u.disabled, u.last_login_at from shops s join users u on u.id = s.owner_id where s.id = $1', [ctx.params.id])).rows[0];
  if (!s) throw notFound('no_shop');
  const daily = await q(`select to_char(date_trunc('day', at at time zone 'Asia/Kolkata'), 'YYYY-MM-DD') as day, count(*)::int as entries,
      coalesce(sum(amount) filter (where type = 'credit'), 0) as credit, coalesce(sum(amount) filter (where type = 'payment'), 0) as paid
    from entries where shop_id = $1 and at > now() - interval '14 days' group by 1 order by 1`, [s.id]);
  // Totals only: the admin doesn't see which customer owes what.
  return { id: s.id, name: s.name, owner: s.owner, phone: s.phone, disabled: s.disabled, lastLoginAt: s.last_login_at, createdAt: s.created_at, syncedAt: s.synced_at,
    customers: (await q('select count(*)::int as n from customers where shop_id = $1', [s.id])).rows[0].n, daily: daily.rows };
});
api.get('/api/admin/logins', async ctx => {
  role('admin')(ctx);
  const days = Math.min(60, Math.max(1, parseInt(ctx.query.get('days') || '14', 10)));
  const r = await q(`select to_char(date_trunc('day', at at time zone 'Asia/Kolkata'), 'YYYY-MM-DD') as day, role,
      count(*) filter (where success)::int as ok, count(*) filter (where not success)::int as failed, count(distinct user_id) filter (where success)::int as people
    from login_events where at > now() - ($1 || ' days')::interval group by 1, 2 order by 1, 2`, [String(days)]);
  return { days, logins: r.rows };
});
api.get('/api/admin/users', async ctx => {
  role('admin')(ctx);
  const which = ['shopkeeper', 'customer'].includes(ctx.query.get('role')) ? ctx.query.get('role') : null;
  const r = await q(`select id, role, phone, name, disabled, created_at, last_login_at, locked_until from users where role <> 'admin' ${which ? 'and role = $1' : ''} order by created_at desc limit 500`, which ? [which] : []);
  return { users: r.rows.map(u => ({ id: u.id, role: u.role, phone: u.role === 'customer' ? maskPhone(u.phone) : u.phone, name: u.name, disabled: u.disabled,
    createdAt: u.created_at, lastLoginAt: u.last_login_at, locked: !!(u.locked_until && new Date(u.locked_until) > new Date()) })) };
});
api.patch('/api/admin/users/:id', async ctx => {
  role('admin')(ctx);
  if (!/^[0-9a-f-]{36}$/i.test(ctx.params.id)) throw notFound('no_user');
  need(typeof ctx.body.disabled === 'boolean');
  const r = await q("update users set disabled = $2 where id = $1 and role <> 'admin' returning id, disabled", [ctx.params.id, ctx.body.disabled]);
  if (!r.rows[0]) throw notFound('no_user');
  if (ctx.body.disabled) await q('delete from sessions where user_id = $1', [ctx.params.id]);
  return r.rows[0];
});
// A new PIN for someone who forgot theirs; shown once, for the admin to pass on.
api.post('/api/admin/users/:id/reset-pin', async ctx => {
  role('admin')(ctx);
  if (!/^[0-9a-f-]{36}$/i.test(ctx.params.id)) throw notFound('no_user');
  const pin = String(randomInt(0, 1000000)).padStart(6, '0');
  const r = await q("update users set secret_hash = $2, failed_attempts = 0, locked_until = null where id = $1 and role <> 'admin' returning id", [ctx.params.id, await hashSecret(pin)]);
  if (!r.rows[0]) throw notFound('no_user');
  await q('delete from sessions where user_id = $1', [ctx.params.id]);
  return { id: ctx.params.id, pin };
});

// ================================================================ demo accounts for the finale
/** A demo shop (the app's demo data), a second shop, and a customer who owes at both. */
export async function seedDemo({ shopPhone = '9000000001', customerPhone = '9000000002', otherPhone = '9000000003', pin = process.env.DEMO_PIN || '1234' } = {}) {
  return tx(async c => {
    const mk = async (role, phone, name) => {
      const u = (await c.query('select * from users where role = $1 and phone = $2', [role, phone])).rows[0];
      return u || (await c.query('insert into users (role, phone, name, secret_hash) values ($1, $2, $3, $4) returning *', [role, phone, name, await hashSecret(pin)])).rows[0];
    };
    const owner = await mk('shopkeeper', shopPhone, 'शर्मा जी');
    let shop = (await c.query('select * from shops where owner_id = $1', [owner.id])).rows[0];
    if (!shop) shop = (await c.query("insert into shops (owner_id, name, latin, lang, is_demo) values ($1, 'शर्मा किराना', 'Sharma Kirana', 'hi', true) returning *", [owner.id])).rows[0];
    const state = { ...seedState(), lang: 'hi' };
    state.customers = state.customers.map(cu => (cu.id === 'c2' ? { ...cu, phone: customerPhone } : cu));
    await importState(c, shop, state);
    const owner2 = await mk('shopkeeper', otherPhone, 'गुप्ता जी');
    let shop2 = (await c.query('select * from shops where owner_id = $1', [owner2.id])).rows[0];
    if (!shop2) shop2 = (await c.query("insert into shops (owner_id, name, latin, lang, is_demo) values ($1, 'गुप्ता डेयरी', 'Gupta Dairy', 'hi', true) returning *", [owner2.id])).rows[0];
    const day = 86400000, now = Date.now();
    await importState(c, shop2, { lang: 'hi', shop: { name: 'गुप्ता डेयरी', latin: 'Gupta Dairy', upi: '' },
      customers: [{ id: 'g1', name: 'सुनीता', latin: 'Sunita', phone: customerPhone, lang: 'hi' }],
      entries: [{ id: 'e1', cid: 'g1', type: 'credit', amount: 340, items: ['milk'], at: now - 9 * day, via: 'voice' },
        { id: 'e2', cid: 'g1', type: 'payment', amount: 160, items: [], at: now - 2 * day, via: 'upi' }] });
    await mk('customer', customerPhone, 'सुनीता');
    return { shop: shopPhone, customer: customerPhone, otherShop: otherPhone };
  });
}
