// The shop's ledger in the database, and the conversion to and from the phone
// app's own format. The phone keeps working offline; when the shopkeeper is
// logged in it sends its whole ledger here (PUT /api/shop/sync), and a new
// phone gets it back (GET /api/shop/sync).
//
// Uses the same pricing, stock and trend logic as the app (app/js/*.js), so
// the server and the phone always agree.
import { buildCatalog } from '../../app/js/pricing.js';
import { stockDelta } from '../../app/js/insights.js';
import { bad, HttpError } from './http.js';

const num = v => (v === null || v === undefined ? null : Number(v));
const ms = v => (v ? new Date(v).getTime() : null);

export async function shopOf(c, user) {
  const r = await c.query('select * from shops where owner_id = $1', [user.id]);
  if (!r.rows[0]) throw new HttpError(404, 'no_shop');
  return r.rows[0];
}

export async function catalogOf(c, shopId) {
  const items = (await c.query('select client_id as id, name, latin, unit, price, words from items where shop_id = $1', [shopId])).rows;
  const prices = Object.fromEntries((await c.query('select item_id, price from prices where shop_id = $1', [shopId])).rows.map(r => [r.item_id, r.price]));
  return { items, prices, catalog: buildCatalog(items, prices) };
}

export async function stockOf(c, shopId) {
  return Object.fromEntries((await c.query('select item_id, qty from stock where shop_id = $1', [shopId])).rows.map(r => [r.item_id, r.qty]));
}

/**
 * Take stock off the shelf for a sale. Refuses (409) if any item would go
 * below zero, and says how much there is, so the caller can bill only that.
 */
export async function takeStock(c, shopId, lines) {
  const { catalog } = await catalogOf(c, shopId);
  const st = await stockOf(c, shopId);
  const want = Object.fromEntries(Object.entries(stockDelta(lines || [], catalog)).filter(([id]) => st[id] !== undefined));
  const short = Object.entries(want).filter(([id, q]) => q > st[id] + 1e-9).map(([id, q]) => ({ itemId: id, asked: q, available: st[id] }));
  if (short.length) throw new HttpError(409, 'insufficient_stock', 'Not enough stock', { short });
  for (const [id, q] of Object.entries(want)) await c.query('update stock set qty = qty - $3 where shop_id = $1 and item_id = $2', [shopId, id, q]);
  return want;
}
export async function returnStock(c, shopId, stockOut) {
  for (const [id, q] of Object.entries(stockOut || {})) {
    await c.query(`insert into stock (shop_id, item_id, qty) values ($1, $2, $3)
      on conflict (shop_id, item_id) do update set qty = stock.qty + excluded.qty`, [shopId, id, q]);
  }
}

// ---------------------------------------------------------------- whole ledger, app format
export async function exportState(c, shop) {
  const id = shop.id;
  const [cust, ent, items, prices, stock, sales, rem, un] = await Promise.all([
    c.query('select * from customers where shop_id = $1 order by created_at', [id]),
    c.query('select e.*, cu.client_id as cid from entries e join customers cu on cu.id = e.customer_id where e.shop_id = $1 order by e.at', [id]),
    c.query('select * from items where shop_id = $1', [id]),
    c.query('select item_id, price from prices where shop_id = $1', [id]),
    c.query('select item_id, qty from stock where shop_id = $1', [id]),
    c.query('select * from sales where shop_id = $1 order by at', [id]),
    c.query('select * from reminders where shop_id = $1', [id]),
    c.query('select * from unmatched_payments where shop_id = $1 order by at', [id])
  ]);
  const seq = ent.rows.reduce((m, e) => Math.max(m, parseInt(String(e.client_id).replace(/\D/g, ''), 10) || 0), 0);
  return {
    version: 1,
    lang: shop.lang, voiceReplies: shop.voice_replies, consent: shop.consent,
    shop: { name: shop.name, latin: shop.latin, upi: shop.upi },
    customers: cust.rows.map(r => ({ id: r.client_id, name: r.name, latin: r.latin, phone: r.phone, lang: r.lang,
      ...(r.note ? { note: r.note, noteLatin: r.note_latin } : {}), ...(r.added ? { added: true } : {}) })),
    entries: ent.rows.map(r => ({ id: r.client_id, cid: r.cid, type: r.type, amount: num(r.amount), items: r.items || [], at: ms(r.at), via: r.via,
      transcript: r.transcript, ...(r.lines ? { lines: r.lines } : {}), ...(r.stock_out ? { stockOut: r.stock_out } : {}), ...(r.consent ? { consent: true } : {}) })),
    items: items.rows.map(r => ({ id: r.client_id, name: r.name, latin: r.latin, unit: r.unit, price: num(r.price), words: r.words })),
    prices: Object.fromEntries(prices.rows.map(r => [r.item_id, num(r.price)])),
    stock: Object.fromEntries(stock.rows.map(r => [r.item_id, num(r.qty)])),
    sales: sales.rows.map(r => ({ id: r.client_id, at: ms(r.at), lines: r.lines, total: num(r.total), stockOut: r.stock_out })),
    reminded: Object.fromEntries(rem.rows.map(r => [r.customer_client_id, ms(r.at)])),
    remindAmt: Object.fromEntries(rem.rows.filter(r => r.amount !== null).map(r => [r.customer_client_id, { at: ms(r.at), amount: num(r.amount) }])),
    unmatched: un.rows.map(r => ({ id: r.client_id, amount: num(r.amount), at: ms(r.at), transcript: r.transcript })),
    seq
  };
}

const str = (v, max = 200) => String(v === null || v === undefined ? '' : v).slice(0, max);
const iso = v => { const d = new Date(typeof v === 'number' ? v : v || Date.now()); return isNaN(d) ? new Date().toISOString() : d.toISOString(); };

/** Replace the shop's ledger with the phone's copy, in one transaction. */
export async function importState(c, shop, s) {
  if (!s || typeof s !== 'object' || !Array.isArray(s.customers) || !Array.isArray(s.entries)) throw bad('invalid_state');
  const id = shop.id;
  const customers = s.customers.filter(x => x && x.id && x.name).map(x => ({
    client_id: str(x.id, 64), name: str(x.name), latin: str(x.latin), phone: str(x.phone, 10).replace(/\D/g, ''), note: x.note ? str(x.note) : null,
    note_latin: x.noteLatin ? str(x.noteLatin) : null, lang: ['hi', 'mr', 'en'].includes(x.lang) ? x.lang : 'hi', added: !!x.added }));
  const known = new Set(customers.map(x => x.client_id));
  const entries = s.entries.filter(e => e && e.id && known.has(String(e.cid)) && (e.type === 'credit' || e.type === 'payment') && Number(e.amount) > 0).map(e => ({
    client_id: str(e.id, 64), cid: str(e.cid, 64), type: e.type, amount: Math.round(Number(e.amount) * 100) / 100, items: Array.isArray(e.items) ? e.items : [],
    lines: Array.isArray(e.lines) ? e.lines : null, via: str(e.via || 'voice', 16), transcript: str(e.transcript, 500), at: iso(e.at),
    stock_out: e.stockOut && typeof e.stockOut === 'object' ? e.stockOut : null, consent: !!e.consent }));
  const items = (Array.isArray(s.items) ? s.items : []).filter(x => x && x.id && x.name).map(x => ({ client_id: str(x.id, 64), name: str(x.name), latin: str(x.latin),
    unit: x.unit ? str(x.unit, 16) : null, price: x.price === null || x.price === undefined ? null : Number(x.price), words: Array.isArray(x.words) ? x.words : [] }));
  const prices = Object.entries(s.prices || {}).filter(([, p]) => Number(p) >= 0).map(([k, p]) => ({ item_id: str(k, 64), price: Number(p) }));
  const stock = Object.entries(s.stock || {}).filter(([, q]) => Number(q) >= 0).map(([k, q]) => ({ item_id: str(k, 64), qty: Number(q) }));
  const sales = (Array.isArray(s.sales) ? s.sales : []).filter(x => x && x.id && Number(x.total) >= 0).map(x => ({ client_id: str(x.id, 64), at: iso(x.at),
    lines: Array.isArray(x.lines) ? x.lines : [], total: Number(x.total) || 0, stock_out: x.stockOut && typeof x.stockOut === 'object' ? x.stockOut : {} }));
  const reminders = Object.entries(s.reminded || {}).map(([cid, at]) => ({ customer_client_id: str(cid, 64), at: iso(at),
    amount: s.remindAmt && s.remindAmt[cid] ? Number(s.remindAmt[cid].amount) : null }));
  const unmatched = (Array.isArray(s.unmatched) ? s.unmatched : []).filter(u => u && u.id && Number(u.amount) > 0)
    .map(u => ({ client_id: str(u.id, 64), amount: Number(u.amount), at: iso(u.at), transcript: str(u.transcript, 500) }));

  for (const t of ['customers', 'items', 'prices', 'stock', 'sales', 'reminders', 'unmatched_payments']) await c.query(`delete from ${t} where shop_id = $1`, [id]);
  const j = v => JSON.stringify(v);
  await c.query(`insert into customers (shop_id, client_id, name, latin, phone, note, note_latin, lang, added)
    select $1, client_id, name, latin, phone, note, note_latin, lang, added from jsonb_to_recordset($2::jsonb)
    as x(client_id text, name text, latin text, phone text, note text, note_latin text, lang text, added boolean)`, [id, j(customers)]);
  await c.query(`insert into entries (shop_id, customer_id, client_id, type, amount, items, lines, via, transcript, at, stock_out, consent)
    select $1, cu.id, x.client_id, x.type, x.amount, x.items, x.lines, x.via, x.transcript, x.at, x.stock_out, x.consent
    from jsonb_to_recordset($2::jsonb) as x(client_id text, cid text, type text, amount numeric, items jsonb, lines jsonb, via text, transcript text,
      at timestamptz, stock_out jsonb, consent boolean)
    join customers cu on cu.shop_id = $1 and cu.client_id = x.cid`, [id, j(entries)]);
  await c.query(`insert into items (shop_id, client_id, name, latin, unit, price, words)
    select $1, client_id, name, latin, unit, price, words from jsonb_to_recordset($2::jsonb)
    as x(client_id text, name text, latin text, unit text, price numeric, words jsonb)`, [id, j(items)]);
  await c.query(`insert into prices (shop_id, item_id, price) select $1, item_id, price from jsonb_to_recordset($2::jsonb) as x(item_id text, price numeric)`, [id, j(prices)]);
  await c.query(`insert into stock (shop_id, item_id, qty) select $1, item_id, qty from jsonb_to_recordset($2::jsonb) as x(item_id text, qty numeric)`, [id, j(stock)]);
  await c.query(`insert into sales (shop_id, client_id, at, lines, total, stock_out)
    select $1, client_id, at, lines, total, stock_out from jsonb_to_recordset($2::jsonb)
    as x(client_id text, at timestamptz, lines jsonb, total numeric, stock_out jsonb)`, [id, j(sales)]);
  await c.query(`insert into reminders (shop_id, customer_client_id, at, amount)
    select $1, customer_client_id, at, amount from jsonb_to_recordset($2::jsonb) as x(customer_client_id text, at timestamptz, amount numeric)`, [id, j(reminders)]);
  await c.query(`insert into unmatched_payments (shop_id, client_id, amount, at, transcript)
    select $1, client_id, amount, at, transcript from jsonb_to_recordset($2::jsonb) as x(client_id text, amount numeric, at timestamptz, transcript text)`, [id, j(unmatched)]);
  await c.query(`update shops set name = coalesce(nullif($2, ''), name), latin = $3, upi = $4, lang = $5, voice_replies = $6, consent = $7, synced_at = now() where id = $1`,
    [id, str(s.shop && s.shop.name), str(s.shop && s.shop.latin), str(s.shop && s.shop.upi, 100), ['hi', 'mr', 'en'].includes(s.lang) ? s.lang : shop.lang,
      s.voiceReplies !== false, s.consent !== false]);
  return { customers: customers.length, entries: entries.length, sales: sales.length, items: items.length };
}

/** Balance of every customer in a shop: client_id -> amount. */
export async function balances(c, shopId) {
  const r = await c.query(`select cu.client_id, coalesce(sum(case when e.type = 'credit' then e.amount else -e.amount end), 0) as bal
    from customers cu left join entries e on e.customer_id = cu.id where cu.shop_id = $1 group by cu.client_id`, [shopId]);
  return Object.fromEntries(r.rows.map(x => [x.client_id, Number(x.bal)]));
}

export const newClientId = prefix => `${prefix}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
