// The ledger lives on the phone (localStorage), so it works offline and
// nothing leaves the device unless the shopkeeper sends a reminder.

import { displayLatin, isDevanagari, key } from './translit.js';
import { buildCatalog } from './pricing.js';

const KEY = 'bolokhata.v1';
const DAY = 86400000;
let state = null;

function safeGet() {
  try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { return null; }
}
// Anything that should follow a change (the server backup) subscribes here.
const listeners = [];
export function onChange(fn) { listeners.push(fn); }
let quiet = false;
export function persist() {
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* private mode: keep in memory */ }
  if (!quiet) listeners.forEach(fn => { try { fn(state); } catch (e) { /* never break a save */ } });
}

/** Replace the whole ledger with a copy from the server (keeps this phone's preferences unless given). */
/** A new, empty ledger: no customers, no entries, no demo shop. */
export function emptyState() {
  return { version: 1, lang: null, voiceReplies: true, shop: { name: '', latin: '', upi: '' }, customers: [], entries: [],
    reminded: {}, remindAmt: {}, unmatched: [], items: [], prices: {}, stock: {}, sales: [], seq: 0 };
}

export function replaceState(next, shopId) {
  // Keep this phone's settings, but only the ones it actually has: a missing one falls back to the default.
  const keep = Object.fromEntries(Object.entries({ lang: get().lang, voiceReplies: get().voiceReplies, consent: get().consent, theme: get().theme }).filter(([, v]) => v !== undefined && v !== null));
  state = { ...emptyState(), customers: [], entries: [], sales: [], stock: {}, items: [], prices: {}, reminded: {}, remindAmt: {}, unmatched: [], seq: 0,
    ...next, ...keep, shopId }; // this phone's own settings (its language above all) win over the server copy
  for (const [k, v] of Object.entries({ remindAmt: {}, unmatched: [], items: [], prices: {}, reminded: {}, stock: {}, sales: [] })) if (!state[k]) state[k] = v;
  quiet = true; persist(); quiet = false;
}
/** An empty ledger for a new shop. */
export function blankState(shop, shopId) {
  replaceState({ customers: [], entries: [], sales: [], stock: {}, items: [], prices: {}, reminded: {}, remindAmt: {}, unmatched: [], seq: 0,
    shop: { name: shop.name, latin: shop.latin || shop.name, upi: '' }, lang: shop.lang || get().lang }, shopId);
}

export function load() {
  const saved = safeGet();
  state = saved && saved.version === 1 ? saved : emptyState();
  // Ledgers saved by an older version lack the newer fields.
  for (const [k, v] of Object.entries({ remindAmt: {}, unmatched: [], items: [], prices: {}, reminded: {}, stock: {}, sales: [] })) if (!state[k]) state[k] = v;
  if (!saved) persist();
  return state;
}
export function get() { return state || load(); }

export const customer = id => get().customers.find(c => c.id === id) || null;
export const entriesOf = id => get().entries.filter(e => e.cid === id).sort((a, b) => b.at - a.at);

export function balance(id) {
  return get().entries.reduce((a, e) => (e.cid !== id ? a : a + (e.type === 'credit' ? e.amount : -e.amount)), 0);
}

/** Days since the current unpaid run began (balance went from 0 to positive). */
export function dueDays(id, now = Date.now()) {
  const list = get().entries.filter(e => e.cid === id).sort((a, b) => a.at - b.at);
  let bal = 0, start = null;
  for (const e of list) {
    const before = bal;
    bal += e.type === 'credit' ? e.amount : -e.amount;
    if (before <= 0 && bal > 0) start = e.at;
    if (bal <= 0) start = null;
  }
  if (start === null) return null;
  const d0 = new Date(start); d0.setHours(0, 0, 0, 0);
  const d1 = new Date(now); d1.setHours(0, 0, 0, 0);
  return Math.round((d1 - d0) / DAY);
}

export function remindedDays(id, now = Date.now()) {
  const ts = get().reminded[id];
  if (!ts) return null;
  const d0 = new Date(ts); d0.setHours(0, 0, 0, 0);
  const d1 = new Date(now); d1.setHours(0, 0, 0, 0);
  return Math.round((d1 - d0) / DAY);
}

export function dueList() {
  return get().customers
    .map(c => ({ c, bal: balance(c.id), days: dueDays(c.id) }))
    .filter(x => x.bal > 0)
    .sort((a, b) => (b.days || 0) - (a.days || 0) || b.bal - a.bal);
}

export function todayTotals(now = Date.now()) {
  const d0 = new Date(now); d0.setHours(0, 0, 0, 0);
  let credit = 0, paid = 0, count = 0;
  for (const e of get().entries) {
    if (e.at < d0.getTime()) continue;
    count++;
    if (e.type === 'credit') credit += e.amount; else paid += e.amount;
  }
  return { credit, paid, count };
}

export function addCustomer({ name, latin }, lang) {
  const s = get();
  const id = 'c' + Date.now().toString(36) + s.customers.length.toString(36); // unique even for two new names saved in the same instant
  const c = { id, name, latin: latin || (isDevanagari(name) ? displayLatin(name) : name), lang: lang || s.lang || 'hi', phone: '', added: true };
  s.customers.push(c);
  persist();
  return c;
}

export function addEntry({ cid, type, amount, items, lines, via, transcript, at, stockOut }) {
  const s = get();
  const e = { id: 'e' + (++s.seq), cid, type, amount, items: items || [], at: at || Date.now(), via: via || 'voice', transcript: transcript || '' };
  if (lines && lines.length) e.lines = lines;
  if (stockOut && Object.keys(stockOut).length) { e.stockOut = stockOut; adjustStock(stockOut, -1); }
  s.entries.push(e);
  persist();
  return e;
}

export function updateEntry(id, patch) {
  const e = get().entries.find(x => x.id === id);
  if (e) Object.assign(e, patch);
  persist();
  return e;
}

export function removeEntry(id) {
  const s = get();
  const i = s.entries.findIndex(x => x.id === id);
  const [gone] = i >= 0 ? s.entries.splice(i, 1) : [null];
  if (gone && gone.stockOut) adjustStock(gone.stockOut, +1);
  // A brand-new customer whose only entry was undone goes too.
  const owner = gone && s.customers.find(c => c.id === gone.cid);
  if (owner && owner.added && !s.entries.some(e => e.cid === gone.cid)) {
    s.customers = s.customers.filter(c => c.id !== gone.cid);
  }
  persist();
  return gone;
}

/** Most recent entry made in this app. */
export function lastEntry() {
  const list = get().entries.slice().sort((a, b) => b.at - a.at);
  return list[0] || null;
}

export function markReminded(id, amount) {
  const s = get();
  s.reminded[id] = Date.now();
  if (amount) s.remindAmt[id] = { at: Date.now(), amount };
  persist();
}

// ---- UPI payments heard but not yet tied to a customer
export function addUnmatched(p) {
  const s = get();
  const u = { id: 'u' + Date.now().toString(36) + s.unmatched.length, amount: p.amount, at: p.at || Date.now(), transcript: p.transcript || '' };
  s.unmatched.push(u); persist();
  return u;
}
export function removeUnmatched(id) { const s = get(); s.unmatched = s.unmatched.filter(u => u.id !== id); persist(); }

// ---- the shop's items and prices
export const catalog = () => buildCatalog(get().items, get().prices);
export function setPrice(id, price) {
  const s = get();
  const own = s.items.find(i => i.id === id);
  if (own) own.price = price; else s.prices[id] = price;
  persist();
}
/** Add an item the shopkeeper taught by voice; an item of the same name is updated instead. */
export function addItem({ name, latin, unit, price }) {
  const s = get();
  const k = key(latin || name);
  let it = s.items.find(i => key(i.latin || i.name) === k);
  if (it) { Object.assign(it, { unit: unit || it.unit, price: price === null || price === undefined ? it.price : price }); persist(); return it; }
  it = { id: 'i' + Date.now().toString(36) + s.items.length, name, latin: latin || (isDevanagari(name) ? displayLatin(name) : name), unit: unit || 'piece', price, words: [name, latin].filter(Boolean) };
  s.items.push(it); persist();
  return it;
}
export function setPref(k, v) { get()[k] = v; persist(); }
export function setShop(patch) { Object.assign(get().shop, patch); persist(); }

/** Typical credit size, used to flag amounts that are probably misheard. */
export function typicalCredit(id) {
  const xs = get().entries.filter(e => e.cid === id && e.type === 'credit').map(e => e.amount).sort((a, b) => a - b);
  if (xs.length < 3) return null;
  return xs[Math.floor(xs.length / 2)];
}

// ---- stock and cash sales
const r3 = n => Math.round(n * 1000) / 1000;
/** Move stock: sign -1 for a sale, +1 for stock coming in. Only items the shop tracks change on a sale. */
export function adjustStock(delta, sign) {
  const s = get();
  for (const [id, q] of Object.entries(delta || {})) {
    if (s.stock[id] === undefined) { if (sign > 0) s.stock[id] = 0; else continue; }
    s.stock[id] = r3(Math.max(0, s.stock[id] + sign * q));
  }
  persist();
}
/** Set a count: setStock(id, qty), or setStock({ id: qty, ... }) for several at once.
 * A missing or non-number qty stops counting that item. Map form returns the counts before, for undo. */
export function setStock(a, b) {
  const s = get();
  if (a && typeof a === 'object') {
    const prev = {};
    for (const [id, q] of Object.entries(a)) {
      prev[id] = s.stock[id];
      if (q === undefined || q === null || Number.isNaN(q)) delete s.stock[id]; else s.stock[id] = r3(Math.max(0, Number(q) || 0));
    }
    persist();
    return prev;
  }
  s.stock[a] = r3(Math.max(0, Number(b) || 0));
  persist();
  return undefined;
}
/** Stop tracking an item: it keeps its price, but has no stock count. */
export function untrackStock(id) { const s = get(); delete s.stock[id]; persist(); }
/** The part of a stock change that applies to tracked items. */
export function tracked(delta) {
  const s = get();
  return Object.fromEntries(Object.entries(delta || {}).filter(([id]) => s.stock[id] !== undefined));
}
export function addSale({ lines, total, stockOut }) {
  const s = get();
  const sale = { id: 's' + Date.now().toString(36) + s.sales.length, at: Date.now(), lines, total, stockOut: stockOut || {} };
  s.sales.push(sale);
  adjustStock(sale.stockOut, -1);
  return sale;
}
export function removeSale(id) {
  const s = get();
  const sale = s.sales.find(x => x.id === id);
  if (!sale) return null;
  s.sales = s.sales.filter(x => x.id !== id);
  adjustStock(sale.stockOut, +1);
  return sale;
}

export function setPhone(id, phone) { const c = customer(id); if (c) { c.phone = phone; persist(); } return c; }
