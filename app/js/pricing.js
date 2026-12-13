// Turning spoken item lines ("4 packet Parle-G", "aadha kilo cheeni") into a
// bill. Pure module: no DOM, so tests can import it.

import { ITEMS } from './data.js';

// Units a price can be "per", and how the common ones convert.
export const UNITS = ['kg', 'g', 'l', 'ml', 'packet', 'piece', 'dozen', 'bottle', 'bag'];
const GENERIC = { g: { kg: 0.001 }, ml: { l: 0.001 }, dozen: { piece: 12 }, kg: { g: 1000 }, l: { ml: 1000 } };
const COUNTED = new Set(['packet', 'piece', 'bottle', 'bag']);

/**
 * The shop's catalog: built-in items with the shop's own prices, plus items
 * the shopkeeper taught by voice. id -> { id, name: {hi, mr, en}, words, unit, price, alt, custom }
 */
export function buildCatalog(custom = [], prices = {}) {
  const cat = {};
  for (const [id, it] of Object.entries(ITEMS)) {
    cat[id] = { id, name: { hi: it.hi, mr: it.mr, en: it.en }, words: it.words, unit: it.unit, alt: it.alt || {},
      price: prices[id] !== undefined ? prices[id] : it.price, custom: false };
  }
  for (const it of custom) {
    cat[it.id] = { id: it.id, name: { hi: it.name, mr: it.name, en: it.latin || it.name }, words: it.words || [it.name, it.latin].filter(Boolean),
      unit: it.unit || null, alt: {}, price: it.price !== undefined ? it.price : null, custom: true };
  }
  return cat;
}

/** How many base units `qty` of `unit` is for this item, or null if they don't convert. */
export function toBase(item, qty, unit) {
  if (!item.unit) return null;
  if (!unit || unit === item.unit) return qty;
  if (item.alt && item.alt[unit] !== undefined) return qty * item.alt[unit];
  const g = GENERIC[unit] && GENERIC[unit][item.unit];
  return g !== undefined ? qty * g : null;
}

const round2 = n => Math.round(n * 100) / 100;

/**
 * Price each line. A line is { id, qty, unit, worth } (or { newItem, qty, unit }
 * for an item the shop hasn't taught yet). Counted items with no quantity
 * count as 1 ("ek Parle-G" or just "Parle-G"); loose items (kg, litre) need one.
 * Returns { lines: [...line, price, total], total, complete }.
 */
export function priceLines(lines, catalog) {
  const out = (lines || []).map(l => {
    if (l.worth) return { ...l, price: null, total: l.worth };
    // a price said for one unit ("5 packet ketchup, 10 rupees each"): quantity × that price
    if (l.each) return { ...l, price: l.each, total: round2((l.qty === null || l.qty === undefined ? 1 : l.qty) * l.each) };
    const item = l.id ? catalog[l.id] : null;
    if (!item || item.price === null || item.price === undefined) return { ...l, price: null, total: null };
    let qty = l.qty;
    if (qty === null || qty === undefined) {
      if (l.unit || COUNTED.has(item.unit)) qty = 1;
      else return { ...l, price: item.price, total: null };
    }
    const base = toBase(item, qty, l.unit);
    return { ...l, price: item.price, total: base === null ? null : round2(base * item.price) };
  });
  const complete = out.length > 0 && out.every(l => l.total !== null);
  return { lines: out, total: complete ? round2(out.reduce((a, l) => a + l.total, 0)) : null, complete };
}

/** A spoken price for a quantity ("aadha kilo 30 rupaye") -> price per base unit. */
export function unitPrice(item, price, qty, unit) {
  const base = toBase(item, qty || 1, unit || item.unit);
  return base ? round2(price / base) : null;
}
