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
/** The whole ledger in the phone app's format: one round trip (see migrations/002). */
export async function exportState(c, shop) {
  const r = await c.query('select bk_export($1) as s', [shop.id]);
  return r.rows[0].s;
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

  const shopFields = { name: str(s.shop && s.shop.name), latin: str(s.shop && s.shop.latin), upi: str(s.shop && s.shop.upi, 100) };
  const r = await c.query('select bk_import($1, $2::jsonb) as saved', [id, JSON.stringify({ customers, entries, items, prices, stock, sales, reminders, unmatched,
    shop: shopFields, lang: ['hi', 'mr', 'en'].includes(s.lang) ? s.lang : null, voiceReplies: s.voiceReplies !== false, consent: s.consent !== false })]);
  return r.rows[0].saved;
}

/** Balance of every customer in a shop: client_id -> amount. */
export async function balances(c, shopId) {
  const r = await c.query(`select cu.client_id, coalesce(sum(case when e.type = 'credit' then e.amount else -e.amount end), 0) as bal
    from customers cu left join entries e on e.customer_id = cu.id where cu.shop_id = $1 group by cu.client_id`, [shopId]);
  return Object.fromEntries(r.rows.map(x => [x.client_id, Number(x.bal)]));
}

export const newClientId = prefix => `${prefix}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
