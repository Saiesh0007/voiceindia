// The no-dues receipt: finding the payment that cleared all udhaar, and its number.
import test from 'node:test';
import assert from 'node:assert/strict';
import { lastClearing, clears, receiptNo } from '../app/js/receipt.js';

const at = (d, h = 10) => new Date(2026, 11, d, h).getTime();
const E = (id, type, amount, d) => ({ id, type, amount, at: at(d) });

test('no clearing when nothing was ever owed, or it is still owed', () => {
  assert.equal(lastClearing([]), null);
  assert.equal(lastClearing([E('e1', 'credit', 100, 1), E('e2', 'payment', 40, 2)]), null);
  assert.equal(lastClearing([E('e1', 'payment', 100, 1)]), null, 'an advance with no udhaar is not a clearing');
});

test('finds the payment that took the balance to zero, and where that udhaar began', () => {
  const list = [E('e1', 'credit', 100, 1), E('e2', 'credit', 50, 2), E('e3', 'payment', 50, 3), E('e4', 'payment', 100, 4)];
  const r = lastClearing(list);
  assert.equal(r.entry.id, 'e4');
  assert.equal(r.start, 0);
  assert.equal(r.owed, 100);
  assert.equal(r.balAt, 0);
});

test('the latest clearing wins, and its cycle starts after the previous one', () => {
  const list = [E('e1', 'credit', 100, 1), E('e2', 'payment', 100, 2), E('e3', 'credit', 70, 3), E('e4', 'payment', 70, 4), E('e5', 'credit', 20, 5)];
  const r = lastClearing(list);
  assert.equal(r.entry.id, 'e4');
  assert.equal(r.start, 2);
  assert.equal(r.owed, 70);
});

test('paying extra still clears (balance goes into advance)', () => {
  const r = lastClearing([E('e1', 'credit', 100, 1), E('e2', 'payment', 150, 2)]);
  assert.equal(r.entry.id, 'e2');
  assert.equal(r.balAt, -50);
});

test('amounts that arrive as strings (from the server) and paise add up exactly', () => {
  const r = lastClearing([E('e1', 'credit', '10.10', 1), E('e2', 'credit', '20.20', 1), E('e3', 'payment', '30.30', 2)]);
  assert.equal(r.entry.id, 'e3');
  assert.equal(r.balAt, 0);
});

test('clears(): only a payment that moves owing to clear', () => {
  assert.equal(clears({ type: 'payment', amount: 100 }, 0), true);
  assert.equal(clears({ type: 'payment', amount: 150 }, -50), true);
  assert.equal(clears({ type: 'payment', amount: 50 }, 50), false, 'still owes');
  assert.equal(clears({ type: 'payment', amount: 50 }, -100), false, 'was already in advance');
  assert.equal(clears({ type: 'credit', amount: 50 }, 0), false);
  assert.equal(clears(null, 0), false);
});

test('receipt number: the payment date and its entry id, the same on every phone', () => {
  assert.equal(receiptNo({ id: 'e42', at: new Date(2026, 11, 13, 16, 5).getTime() }), 'BK-R-261213-E42');
  assert.equal(receiptNo({ id: 'e42', at: new Date(2026, 11, 13, 16, 5).toISOString() }), 'BK-R-261213-E42', 'ISO date from the server');
});
