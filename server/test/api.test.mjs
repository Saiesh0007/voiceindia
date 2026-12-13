// End-to-end API tests against the real database (the Neon dev branch).
// Every account uses a random phone number and is deleted afterwards.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/index.js';
import { migrate, q, close } from '../src/db.js';
import { ensureAdmin, sessionExpiry, nextMidnightIST } from '../src/auth.js';
import { seedState } from '../../app/js/data.js';

let server, base;
const created = [];
const phone = () => '9' + String(Math.floor(Math.random() * 1e9)).padStart(9, '0');
const call = async (method, path, body, token) => {
  const r = await fetch(base + path, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, body: await r.json().catch(() => null) };
};
async function shopkeeper(name = 'Test Shop') {
  const p = phone();
  const r = await call('POST', '/api/auth/shopkeeper/register', { phone: p, pin: '4321', name: 'Owner', shopName: name });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  created.push(p);
  return { phone: p, token: r.body.token, body: r.body };
}

before(async () => {
  await migrate();
  await ensureAdmin();
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(async () => {
  if (created.length) await q('delete from users where phone = any($1)', [created]);
  server.close();
  await close();
});

test('health', async () => {
  const r = await call('GET', '/api/health');
  assert.equal(r.status, 200);
  assert.equal(r.body.ok, true);
});

test('shopkeepers log in once a day: the session ends at midnight India time', () => {
  // 10:00 IST on 13 Dec 2026 is 04:30 UTC; the session ends 00:00 IST 14 Dec = 18:30 UTC 13 Dec
  const t = Date.UTC(2026, 11, 13, 4, 30);
  assert.equal(sessionExpiry('shopkeeper', t).toISOString(), '2026-12-13T18:30:00.000Z');
  // logging in at 23:30 IST counts for the next day too
  const late = Date.UTC(2026, 11, 13, 18, 0);
  assert.equal(sessionExpiry('shopkeeper', late).toISOString(), '2026-12-14T18:30:00.000Z');
  assert.equal(nextMidnightIST(t).toISOString(), '2026-12-13T18:30:00.000Z');
  assert.ok(sessionExpiry('customer', t) - t > 20 * 86400000);
});

test('register, log in, wrong PIN, lockout, logout', async () => {
  const s = await shopkeeper();
  assert.equal(s.body.user.role, 'shopkeeper');
  assert.equal(s.body.shop.name, 'Test Shop');
  assert.equal((await call('POST', '/api/auth/shopkeeper/register', { phone: s.phone, pin: '1111', name: 'X', shopName: 'Y' })).status, 409, 'one shop per number');
  assert.equal((await call('POST', '/api/auth/shopkeeper/login', { phone: s.phone, pin: '0000' })).status, 401);
  const ok = await call('POST', '/api/auth/shopkeeper/login', { phone: s.phone, pin: '4321' });
  assert.equal(ok.status, 200);
  assert.equal((await call('GET', '/api/auth/me', null, ok.body.token)).body.user.role, 'shopkeeper');
  for (let i = 0; i < 4; i++) await call('POST', '/api/auth/shopkeeper/login', { phone: s.phone, pin: '0000' });
  const locked = await call('POST', '/api/auth/shopkeeper/login', { phone: s.phone, pin: '0000' });
  assert.equal(locked.status, 429, 'five wrong PINs lock the account');
  assert.equal((await call('POST', '/api/auth/shopkeeper/login', { phone: s.phone, pin: '4321' })).status, 429, 'even the right PIN waits out the lock');
  await call('POST', '/api/auth/logout', null, ok.body.token);
  assert.equal((await call('GET', '/api/auth/me', null, ok.body.token)).status, 401);
  assert.equal((await call('POST', '/api/auth/shopkeeper/login', { phone: '12345', pin: '4321' })).status, 400);
});

test('roles are enforced', async () => {
  const s = await shopkeeper();
  assert.equal((await call('GET', '/api/shop')).status, 401);
  assert.equal((await call('GET', '/api/admin/stats', null, s.token)).status, 403, 'a shopkeeper is not the admin');
  assert.equal((await call('GET', '/api/me/shops', null, s.token)).status, 403);
  assert.equal((await call('GET', '/api/shop', null, 'not-a-real-token')).status, 401);
});

test('the phone app backs up its whole ledger and gets it back', async () => {
  const s = await shopkeeper();
  const state = seedState();
  const put = await call('PUT', '/api/shop/sync', { state }, s.token);
  assert.equal(put.status, 200, JSON.stringify(put.body));
  assert.equal(put.body.saved.customers, 8);
  assert.equal(put.body.saved.entries, state.entries.length);
  const got = (await call('GET', '/api/shop/sync', null, s.token)).body.state;
  assert.equal(got.customers.length, 8);
  assert.equal(got.entries.length, state.entries.length);
  assert.equal(got.sales.length, 30);
  assert.equal(got.stock.parleg, 60);
  const bal = id => got.entries.filter(e => e.cid === id).reduce((a, e) => a + (e.type === 'credit' ? e.amount : -e.amount), 0);
  assert.equal(bal('c2'), 900, 'Sunita didi still owes ₹900');
  assert.equal(got.shop.name, state.shop.name);
  assert.equal((await call('PUT', '/api/shop/sync', { state: { nope: 1 } }, s.token)).status, 400);
});

test('customers, entries with items, stock that never goes negative, undo', async () => {
  const s = await shopkeeper();
  await call('PUT', '/api/shop/sync', { state: seedState() }, s.token);
  const c = await call('POST', '/api/shop/customers', { name: 'Kavita', phone: phone() }, s.token);
  assert.equal(c.status, 201);
  const cid = c.body.id;
  // 4 Parle-G and 2 Maggi, no amount: the server prices it (₹70)
  const e = await call('POST', '/api/shop/entries', { customerId: cid, type: 'credit', lines: [{ id: 'parleg', qty: 4, unit: 'packet' }, { id: 'noodles', qty: 2 }] }, s.token);
  assert.equal(e.status, 201, JSON.stringify(e.body));
  assert.equal(e.body.amount, 70);
  assert.equal(e.body.balance, 70);
  let st = (await call('GET', '/api/shop/stock', null, s.token)).body.stock;
  assert.equal(st.parleg, 56);
  assert.equal(st.noodles, 10);
  // 13 Maggi with 10 left: refused, with what's there
  const over = await call('POST', '/api/shop/entries', { customerId: cid, type: 'credit', lines: [{ id: 'noodles', qty: 13 }] }, s.token);
  assert.equal(over.status, 409);
  assert.deepEqual(over.body.short, [{ itemId: 'noodles', asked: 13, available: 10 }]);
  // undo puts the stock back
  assert.equal((await call('DELETE', `/api/shop/entries/${e.body.id}`, null, s.token)).status, 200);
  st = (await call('GET', '/api/shop/stock', null, s.token)).body.stock;
  assert.equal(st.parleg, 60);
  assert.equal(st.noodles, 12);
  // a payment, then the summary
  await call('POST', '/api/shop/entries', { customerId: 'c2', type: 'payment', amount: 400 }, s.token);
  const sum = (await call('GET', '/api/shop/summary', null, s.token)).body;
  assert.equal(sum.dues.find(d => d.customerId === 'c2').balance, 500);
  assert.ok(sum.lowStock.length > 0);
  const one = (await call('GET', '/api/shop/customers/c2', null, s.token)).body;
  assert.equal(one.balance, 500);
  assert.equal((await call('POST', '/api/shop/entries', { customerId: 'c2', type: 'credit', amount: -5 }, s.token)).status, 400);
  assert.equal((await call('DELETE', '/api/shop/customers/c2', null, s.token)).status, 409, 'has entries');
});

test('items, prices, stock in, cash sales, trends', async () => {
  const s = await shopkeeper();
  await call('PUT', '/api/shop/sync', { state: seedState() }, s.token);
  assert.equal((await call('PUT', '/api/shop/items/parleg/price', { price: 12 }, s.token)).status, 200);
  const item = await call('POST', '/api/shop/items', { name: 'Bourbon', unit: 'packet', price: 30 }, s.token);
  assert.equal(item.status, 201);
  const items = (await call('GET', '/api/shop/items', null, s.token)).body.items;
  assert.equal(items.find(i => i.id === 'parleg').price, 12);
  assert.equal(items.find(i => i.id === item.body.id).price, 30);
  const sin = await call('POST', '/api/shop/stock/in', { lines: [{ itemId: 'parleg', qty: 50, unit: 'packet' }, { itemId: item.body.id, qty: 10 }] }, s.token);
  assert.equal(sin.body.stock.parleg, 110);
  assert.equal(sin.body.stock[item.body.id], 10);
  const sale = await call('POST', '/api/shop/sales', { lines: [{ id: 'parleg', qty: 4 }] }, s.token);
  assert.equal(sale.status, 201);
  assert.equal(sale.body.total, 48, 'uses the shop’s new price, 4 × ₹12');
  assert.equal((await call('DELETE', `/api/shop/sales/${sale.body.id}`, null, s.token)).status, 200);
  assert.equal((await call('GET', '/api/shop/stock', null, s.token)).body.stock.parleg, 110);
  const tr = (await call('GET', '/api/shop/trends?period=week', null, s.token)).body;
  assert.ok(tr.top.length > 0 && tr.sales > 0);
});

test('reminders, UPI matching, payments not yet matched', async () => {
  const s = await shopkeeper();
  await call('PUT', '/api/shop/sync', { state: seedState() }, s.token);
  const rem = await call('POST', '/api/shop/reminders', { customerId: 'c2' }, s.token);
  assert.equal(rem.body.amount, 900);
  const m = (await call('POST', '/api/shop/upi/match', { amount: 900 }, s.token)).body;
  assert.equal(m.pick, 'c2', 'a reminder for exactly ₹900 points to Sunita');
  const u = await call('POST', '/api/shop/unmatched', { amount: 500, transcript: '₹500 प्राप्त हुए' }, s.token);
  assert.equal((await call('GET', '/api/shop/unmatched', null, s.token)).body.unmatched.length, 1);
  const a = await call('POST', `/api/shop/unmatched/${u.body.id}/assign`, { customerId: 'c5' }, s.token);
  assert.equal(a.status, 200);
  assert.equal((await call('GET', '/api/shop/customers/c5', null, s.token)).body.balance, 150);
  assert.equal((await call('GET', '/api/shop/unmatched', null, s.token)).body.unmatched.length, 0);
});

test('a customer activates with the shop’s code and sees every shop', async () => {
  const custPhone = phone();
  created.push(custPhone);
  const a = await shopkeeper('Shop A'), b = await shopkeeper('Shop B');
  const ca = await call('POST', '/api/shop/customers', { name: 'Meena', phone: custPhone }, a.token);
  const cb = await call('POST', '/api/shop/customers', { name: 'Meena ji', phone: custPhone }, b.token);
  await call('POST', '/api/shop/entries', { customerId: ca.body.id, type: 'credit', amount: 300 }, a.token);
  await call('POST', '/api/shop/entries', { customerId: cb.body.id, type: 'credit', amount: 200 }, b.token);
  await call('POST', '/api/shop/entries', { customerId: cb.body.id, type: 'payment', amount: 50 }, b.token);
  // without a code: refused
  assert.equal((await call('POST', '/api/auth/customer/register', { phone: custPhone, pin: '5555', code: '000000' })).status, 400);
  const inv = await call('POST', `/api/shop/customers/${ca.body.id}/invite`, null, a.token);
  assert.equal(inv.status, 201);
  assert.match(inv.body.code, /^\d{6}$/);
  const reg = await call('POST', '/api/auth/customer/register', { phone: custPhone, pin: '5555', code: inv.body.code });
  assert.equal(reg.status, 201, JSON.stringify(reg.body));
  assert.equal(reg.body.user.name, 'Meena');
  assert.equal((await call('POST', '/api/auth/customer/register', { phone: custPhone, pin: '5555', code: inv.body.code })).status, 400, 'a code works once');
  const me = (await call('GET', '/api/me/shops', null, reg.body.token)).body;
  assert.equal(me.shops.length, 2);
  assert.equal(me.totalDue, 450);
  const shopB = me.shops.find(x => x.name === 'Shop B');
  assert.equal(shopB.balance, 150);
  assert.equal(shopB.paid, 50);
  const detail = (await call('GET', `/api/me/shops/${shopB.id}`, null, reg.body.token)).body;
  assert.equal(detail.entries.length, 2);
  // the customer can't see shops they have nothing to do with, or anyone's ledger
  const other = await shopkeeper('Shop C');
  assert.equal((await call('GET', `/api/me/shops/${other.body.shop.id}`, null, reg.body.token)).status, 404);
  assert.equal((await call('GET', '/api/shop/customers', null, reg.body.token)).status, 403);
  const login = await call('POST', '/api/auth/customer/login', { phone: custPhone, pin: '5555' });
  assert.equal(login.status, 200);
});

test('admin: login, totals, shops, logins, disable and reset a PIN', async () => {
  assert.ok(process.env.ADMIN_USERNAME && process.env.ADMIN_PASSWORD, 'server/.env has the admin login');
  assert.equal((await call('POST', '/api/auth/admin/login', { username: process.env.ADMIN_USERNAME, password: 'wrong-password-123' })).status, 401);
  const ad = await call('POST', '/api/auth/admin/login', { username: process.env.ADMIN_USERNAME, password: process.env.ADMIN_PASSWORD });
  assert.equal(ad.status, 200);
  const t = ad.body.token;
  const s = await shopkeeper('Admin Test Shop');
  await call('PUT', '/api/shop/sync', { state: seedState() }, s.token);
  const stats = (await call('GET', '/api/admin/stats', null, t)).body;
  assert.ok(stats.users.shopkeepers >= 1 && stats.ledger.entries_7d >= 1);
  const shops = (await call('GET', '/api/admin/shops', null, t)).body.shops;
  const mine = shops.find(x => x.phone === s.phone);
  assert.equal(mine.customers, 8);
  assert.equal(mine.outstanding, 6260);
  const detail = (await call('GET', `/api/admin/shops/${mine.id}`, null, t)).body;
  assert.ok(Array.isArray(detail.daily));
  assert.equal(detail.entries, undefined, 'the admin sees totals, not customer ledgers');
  assert.ok((await call('GET', '/api/admin/logins?days=7', null, t)).body.logins.length > 0);
  // disable: their session ends and they can't log in
  assert.equal((await call('PATCH', `/api/admin/users/${mine.ownerId}`, { disabled: true }, t)).status, 200);
  assert.equal((await call('GET', '/api/shop', null, s.token)).status, 401);
  assert.equal((await call('POST', '/api/auth/shopkeeper/login', { phone: s.phone, pin: '4321' })).status, 403);
  await call('PATCH', `/api/admin/users/${mine.ownerId}`, { disabled: false }, t);
  const reset = (await call('POST', `/api/admin/users/${mine.ownerId}/reset-pin`, null, t)).body;
  assert.match(reset.pin, /^\d{6}$/);
  assert.equal((await call('POST', '/api/auth/shopkeeper/login', { phone: s.phone, pin: reset.pin })).status, 200);
  const users = (await call('GET', '/api/admin/users?role=customer', null, t)).body.users;
  assert.ok(users.every(u => !u.phone || /x{5}/.test(u.phone)), 'customer numbers are masked for the admin');
});

test('many honest logins from one IP are never blocked', async () => {
  const s = await shopkeeper();
  for (let i = 0; i < 30; i++) assert.equal((await call('POST', '/api/auth/shopkeeper/login', { phone: s.phone, pin: '4321' })).status, 200, `login ${i + 1}`);
});

test('the shop profile: logo, shop-front photo, address and map, seen by its customers', async () => {
  const a = await shopkeeper('Profile Shop');
  const empty = await call('GET', '/api/shop/profile', null, a.token);
  assert.equal(empty.status, 200);
  assert.deepEqual({ ...empty.body, updatedAt: null }, { address: '', hours: '', lat: null, lng: null, logo: null, photo: null, updatedAt: null });
  const logo = 'data:image/jpeg;base64,' + 'A'.repeat(2000);
  const photo = 'data:image/jpeg;base64,' + 'B'.repeat(20000);
  const put = await call('PUT', '/api/shop/profile', { logo, photo, address: ' Shop 4, MG Road, Electronic City ', lat: 12.8452, lng: 77.6602 }, a.token);
  assert.equal(put.status, 200, JSON.stringify(put.body));
  assert.equal(put.body.address, 'Shop 4, MG Road, Electronic City');
  assert.equal(put.body.logo, logo);
  assert.equal(put.body.lat, 12.8452);
  // change only the address: the rest stays
  const addr = await call('PUT', '/api/shop/profile', { address: 'Shop 5, MG Road' }, a.token);
  assert.equal(addr.body.logo, logo);
  assert.equal(addr.body.photo, photo);
  assert.equal(addr.body.lng, 77.6602);
  // refused: not an image, too large, a bad location
  assert.equal((await call('PUT', '/api/shop/profile', { logo: 'data:text/html;base64,PHNjcmlwdD4=' }, a.token)).status, 400);
  assert.equal((await call('PUT', '/api/shop/profile', { logo: 'javascript:alert(1)' }, a.token)).status, 400);
  assert.equal((await call('PUT', '/api/shop/profile', { logo: 'data:image/jpeg;base64,' + 'A'.repeat(200 * 1024) }, a.token)).status, 413);
  assert.equal((await call('PUT', '/api/shop/profile', { lat: 200, lng: 77 }, a.token)).status, 400);
  // only the shopkeeper edits it
  const custPhone = phone();
  created.push(custPhone);
  const c = await call('POST', '/api/shop/customers', { name: 'Ravi', phone: custPhone }, a.token);
  await call('POST', '/api/shop/entries', { customerId: c.body.id, type: 'credit', amount: 120 }, a.token);
  const inv = await call('POST', `/api/shop/customers/${c.body.id}/invite`, null, a.token);
  const reg = await call('POST', '/api/auth/customer/register', { phone: custPhone, pin: '5555', code: inv.body.code });
  assert.equal((await call('PUT', '/api/shop/profile', { address: 'x' }, reg.body.token)).status, 403);
  // the customer sees the logo in the list, and everything on the shop's page
  const me = (await call('GET', '/api/me/shops', null, reg.body.token)).body;
  assert.equal(me.shops[0].logo, logo);
  assert.equal(me.shops[0].address, 'Shop 5, MG Road');
  assert.equal(me.shops[0].photo, undefined, 'the list stays light: no photo');
  const d = (await call('GET', `/api/me/shops/${me.shops[0].id}`, null, reg.body.token)).body;
  assert.equal(d.shop.photo, photo);
  assert.equal(d.shop.lat, 12.8452);
  // remove the logo and the location
  const rm = await call('PUT', '/api/shop/profile', { logo: null, lat: null, lng: null }, a.token);
  assert.equal(rm.body.logo, null);
  assert.equal(rm.body.lat, null);
  assert.equal(rm.body.photo, photo);
});

test('the shop shows online to its customers while the owner is logged in, offline after logout', async () => {
  const a = await shopkeeper('Online Shop');
  const custPhone = phone();
  created.push(custPhone);
  const c = await call('POST', '/api/shop/customers', { name: 'Sita', phone: custPhone }, a.token);
  await call('POST', '/api/shop/entries', { customerId: c.body.id, type: 'credit', amount: 90 }, a.token);
  const inv = await call('POST', `/api/shop/customers/${c.body.id}/invite`, null, a.token);
  const reg = await call('POST', '/api/auth/customer/register', { phone: custPhone, pin: '5555', code: inv.body.code });
  const shopOnline = async () => (await call('GET', '/api/me/shops', null, reg.body.token)).body.shops[0].online;
  // just logged in: online, in the list and on the shop's page
  assert.equal(await shopOnline(), true, 'online right after the owner logs in');
  const id = a.body.shop.id;
  assert.equal((await call('GET', `/api/me/shops/${id}`, null, reg.body.token)).body.shop.online, true);
  // the app checks in; only the shopkeeper can
  assert.equal((await call('POST', '/api/shop/ping', null, a.token)).status, 200);
  assert.equal((await call('POST', '/api/shop/ping', null, reg.body.token)).status, 403);
  assert.equal((await call('POST', '/api/shop/ping')).status, 401);
  // no check-in for over 3 minutes (the app was closed): offline
  await q("update shops set seen_at = now() - interval '4 minutes' where id = $1", [id]);
  assert.equal(await shopOnline(), false, 'offline when the app has not checked in for 3 minutes');
  await call('POST', '/api/shop/ping', null, a.token);
  assert.equal(await shopOnline(), true, 'back online on the next check-in');
  // logged in on a second phone: logging out of one keeps the shop online
  const second = await call('POST', '/api/auth/shopkeeper/login', { phone: a.phone, pin: '4321' });
  await call('POST', '/api/auth/logout', null, a.token);
  assert.equal(await shopOnline(), true, 'still logged in on the other phone');
  // the last logout: offline at once
  await call('POST', '/api/auth/logout', null, second.body.token);
  assert.equal(await shopOnline(), false, 'offline as soon as the owner logs out');
  // a customer logging out never changes the shop's status
  await call('POST', '/api/auth/shopkeeper/login', { phone: a.phone, pin: '4321' });
  const cl = await call('POST', '/api/auth/customer/login', { phone: custPhone, pin: '5555' });
  await call('POST', '/api/auth/logout', null, cl.body.token);
  assert.equal(await shopOnline(), true);
});

test('the customer orders, the shop accepts or declines, the customer says it arrived; notes to the shop', async () => {
  const a = await shopkeeper('Order Shop');
  const custPhone = phone();
  created.push(custPhone);
  const c = await call('POST', '/api/shop/customers', { name: 'Geeta', phone: custPhone }, a.token);
  const ent = await call('POST', '/api/shop/entries', { customerId: c.body.id, type: 'credit', amount: 300 }, a.token);
  const inv = await call('POST', `/api/shop/customers/${c.body.id}/invite`, null, a.token);
  const reg = await call('POST', '/api/auth/customer/register', { phone: custPhone, pin: '5555', code: inv.body.code });
  const ct = reg.body.token, shopId = a.body.shop.id;
  // order
  assert.equal((await call('POST', `/api/me/shops/${shopId}/orders`, { text: '' }, ct)).status, 400, 'an empty order is refused');
  const o = await call('POST', `/api/me/shops/${shopId}/orders`, { text: '4 पारले जी, 2 मैगी' }, ct);
  assert.equal(o.status, 201, JSON.stringify(o.body));
  assert.equal(o.body.order.status, 'new');
  assert.equal((await call('POST', `/api/me/shops/${shopId}/orders`, { text: 'x y' }, a.token)).status, 403, 'only customers order');
  // the shop's inbox, with the customer's id in the khata
  const inbox = (await call('GET', '/api/shop/inbox', null, a.token)).body;
  assert.equal(inbox.orders.length, 1);
  assert.equal(inbox.orders[0].customerId, c.body.id);
  assert.equal(inbox.orders[0].customerName, 'Geeta');
  assert.equal((await call('GET', '/api/shop/inbox', null, ct)).status, 403);
  // accept: needs a total
  assert.equal((await call('POST', `/api/shop/orders/${o.body.order.id}/decide`, { accept: true }, a.token)).status, 400);
  const acc = await call('POST', `/api/shop/orders/${o.body.order.id}/decide`, { accept: true, total: 70, entryId: 'e99' }, a.token);
  assert.equal(acc.status, 200, JSON.stringify(acc.body));
  assert.equal(acc.body.order.status, 'accepted');
  assert.equal(acc.body.order.total, 70);
  assert.equal((await call('POST', `/api/shop/orders/${o.body.order.id}/decide`, { accept: false }, a.token)).status, 404, 'decided once');
  // received, with feedback; seen by the shop
  const got = await call('POST', `/api/me/orders/${o.body.order.id}/received`, { received: true, feedback: 'सब ठीक मिला' }, ct);
  assert.equal(got.status, 200);
  assert.equal(got.body.order.received, true);
  const after = (await call('GET', '/api/shop/inbox', null, a.token)).body.orders[0];
  assert.equal(after.received, true);
  assert.equal(after.feedback, 'सब ठीक मिला');
  // a second order is declined; a third is cancelled by the customer
  const o2 = (await call('POST', `/api/me/shops/${shopId}/orders`, { text: '1 किलो चीनी' }, ct)).body.order;
  const dec = await call('POST', `/api/shop/orders/${o2.id}/decide`, { accept: false, reason: 'चीनी खत्म' }, a.token);
  assert.equal(dec.body.order.status, 'declined');
  assert.equal((await call('POST', `/api/me/orders/${o2.id}/received`, { received: true }, ct)).status, 404, 'only an accepted order can be received');
  const o3 = (await call('POST', `/api/me/shops/${shopId}/orders`, { text: '2 साबुन' }, ct)).body.order;
  assert.equal((await call('POST', `/api/me/orders/${o3.id}/cancel`, null, ct)).body.order.status, 'cancelled');
  // notes: wrong entry, paid, promise (a new promise replaces the old)
  assert.equal((await call('POST', `/api/me/shops/${shopId}/notes`, { kind: 'wrong' }, ct)).status, 400, 'which entry?');
  assert.equal((await call('POST', `/api/me/shops/${shopId}/notes`, { kind: 'wrong', entryId: 'e-not-mine', note: 'x' }, ct)).status, 404, 'only an entry of their own');
  const w = await call('POST', `/api/me/shops/${shopId}/notes`, { kind: 'wrong', entryId: ent.body.id, note: 'मैंने यह नहीं लिया' }, ct);
  assert.equal(w.status, 201);
  assert.equal((await call('POST', `/api/me/shops/${shopId}/notes`, { kind: 'paid', amount: 300, note: 'UPI' }, ct)).status, 201);
  const today = new Date().toISOString().slice(0, 10);
  const later = new Date(Date.now() + 5 * 86400000).toISOString().slice(0, 10);
  assert.equal((await call('POST', `/api/me/shops/${shopId}/notes`, { kind: 'promise', dueDate: '2001-01-01' }, ct)).status, 400, 'not in the past');
  await call('POST', `/api/me/shops/${shopId}/notes`, { kind: 'promise', dueDate: today }, ct);
  const p2 = await call('POST', `/api/me/shops/${shopId}/notes`, { kind: 'promise', dueDate: later, amount: 300 }, ct);
  assert.equal(p2.body.note.dueDate, later);
  const list = (await call('GET', '/api/me/shops', null, ct)).body.shops[0];
  assert.deepEqual(list.promise, { dueDate: later, amount: 300 });
  assert.ok(list.dueSince, 'since when it is due');
  const notes = (await call('GET', '/api/shop/inbox', null, a.token)).body.notes;
  assert.equal(notes.filter(n => n.kind === 'promise' && n.status === 'open').length, 1, 'only the latest promise is open');
  assert.equal(notes.find(n => n.kind === 'wrong').customerId, c.body.id);
  const done = await call('POST', `/api/shop/notes/${w.body.note.id}/done`, null, a.token);
  assert.equal(done.body.note.status, 'done');
  // the customer sees it all on the shop's page; hours from the profile
  await call('PUT', '/api/shop/profile', { hours: 'सुबह 8 से रात 10' }, a.token);
  const d = (await call('GET', `/api/me/shops/${shopId}`, null, ct)).body;
  assert.equal(d.shop.hours, 'सुबह 8 से रात 10');
  assert.equal(d.orders.length, 3);
  assert.equal(d.notes.find(n => n.kind === 'wrong').status, 'done');
});
