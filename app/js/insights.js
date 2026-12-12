// Stock and sales trends from what the shop already says out loud: udhaar
// entries with items and cash sales ("4 पारले जी नकद"). Pure module.

import { toBase } from './pricing.js';

const DAY = 86400000;
const COUNTED = new Set(['packet', 'piece', 'bottle', 'bag']);

/** How much of the item's base unit a line moves ("50 ka Parle G" at ₹10 = 5 packets). */
export function baseQty(line, catalog) {
  const item = line.id && catalog[line.id];
  if (!item || !item.unit) return null;
  if (line.worth) return item.price ? Math.round((line.worth / item.price) * 1000) / 1000 : null;
  const qty = line.qty === null || line.qty === undefined ? (line.unit || COUNTED.has(item.unit) ? 1 : null) : line.qty;
  return qty === null ? null : toBase(item, qty, line.unit);
}

/** Stock change for a set of lines: { itemId: baseQty }. */
export function stockDelta(lines, catalog) {
  const out = {};
  for (const l of lines || []) {
    const q = baseQty(l, catalog);
    if (q) out[l.id] = Math.round(((out[l.id] || 0) + q) * 1000) / 1000;
  }
  return out;
}

/** Below this, the app says "order soon". */
export const lowAt = item => (item.unit === 'kg' || item.unit === 'l' ? 5 : item.unit === 'piece' && item.alt && item.alt.dozen ? 12 : 10);

export function lowStock(stock, catalog) {
  return Object.entries(stock || {})
    .filter(([id, q]) => catalog[id] && q <= lowAt(catalog[id]))
    .map(([id, q]) => ({ id, qty: q, lowAt: lowAt(catalog[id]) }))
    .sort((a, b) => a.qty / a.lowAt - b.qty / b.lowAt);
}

/** Start of the period that contains `now`: today, the last 7 days, the last 30 days. */
export function periodRange(period, now = Date.now()) {
  const d0 = new Date(now); d0.setHours(0, 0, 0, 0);
  const days = period === 'day' ? 1 : period === 'month' ? 30 : 7;
  const from = d0.getTime() - (days - 1) * DAY;
  return { from, to: now, prevFrom: from - days * DAY, prevTo: from };
}

function sum(entries, sales, catalog, from, to) {
  const items = {};
  let cash = 0, credit = 0, paid = 0;
  const custCredit = {};
  const addLines = (lines) => {
    for (const l of lines || []) {
      if (!l.id) continue;
      const it = items[l.id] || (items[l.id] = { id: l.id, qty: 0, total: 0 });
      it.qty += baseQty(l, catalog) || 0;
      it.total += l.total || 0;
    }
  };
  for (const e of entries) {
    if (e.at < from || e.at >= to) continue;
    if (e.type === 'credit') { credit += e.amount; custCredit[e.cid] = (custCredit[e.cid] || 0) + e.amount; addLines(e.lines); }
    else paid += e.amount;
  }
  for (const s of sales) {
    if (s.at < from || s.at >= to) continue;
    cash += s.total || 0;
    addLines(s.lines);
  }
  const list = Object.values(items).map(x => ({ ...x, qty: Math.round(x.qty * 100) / 100, total: Math.round(x.total * 100) / 100 }));
  return { items: list, cash, credit, paid, sales: cash + credit, custCredit };
}

/**
 * Trends for a period: what sold most and least, cash vs udhaar, collections,
 * top customers, and the change from the period before.
 */
export function trends({ entries, sales, catalog, stock }, period, now = Date.now()) {
  const r = periodRange(period, now);
  const cur = sum(entries, sales, catalog, r.from, r.to + 1);
  const prev = sum(entries, sales, catalog, r.prevFrom, r.prevTo);
  const top = cur.items.slice().sort((a, b) => b.total - a.total || b.qty - a.qty);
  // Slow: items the shop stocks that sold least (or not at all) in the period.
  const soldIds = new Set(cur.items.map(x => x.id));
  const stocked = Object.keys(stock || {}).filter(id => catalog[id]);
  const slow = stocked.map(id => cur.items.find(x => x.id === id) || { id, qty: 0, total: 0 })
    .sort((a, b) => a.total - b.total || a.qty - b.qty);
  const customers = Object.entries(cur.custCredit).map(([cid, amt]) => ({ cid, credit: amt })).sort((a, b) => b.credit - a.credit);
  const change = prev.sales > 0 ? Math.round(((cur.sales - prev.sales) / prev.sales) * 100) : null;
  return { period, ...r, top, slow: slow.slice(0, 3), unsold: stocked.filter(id => !soldIds.has(id)), customers, cash: cur.cash, credit: cur.credit, paid: cur.paid, sales: cur.sales, change };
}
