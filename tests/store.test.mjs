// Unit tests for the ledger store. Node has no localStorage, so an in-memory one is installed first.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

const mem = new Map();
globalThis.localStorage = {
  getItem: k => (mem.has(k) ? mem.get(k) : null),
  setItem: (k, v) => mem.set(k, String(v)),
  removeItem: k => mem.delete(k),
  clear: () => mem.clear(),
};
const S = await import('../app/js/store.js');

beforeEach(() => { mem.clear(); S.load(); });

test('a new install starts with an empty ledger and no demo data', () => {
  const s = S.get();
  assert.equal(s.customers.length, 0);
  assert.equal(s.entries.length, 0);
  assert.equal(s.shop.name, '');
});

test('the chosen language is kept when the ledger is replaced', () => {
  S.setPref('lang', 'mr');
  S.replaceState({ customers: [], entries: [] }, 'shop-1');
  assert.equal(S.get().lang, 'mr');
});

test('a new customer starts with zero balance', () => {
  const c = S.addCustomer({ name: 'राम', latin: 'Ram' }, 'hi');
  assert.equal(S.balance(c.id), 0);
  assert.equal(S.customer(c.id).latin, 'Ram');
});

test('credits add to the balance and payments subtract from it', () => {
  const c = S.addCustomer({ name: 'राम', latin: 'Ram' }, 'hi');
  S.addEntry({ cid: c.id, type: 'credit', amount: 50, items: [], lines: [], via: 'test' });
  S.addEntry({ cid: c.id, type: 'credit', amount: 30, items: [], lines: [], via: 'test' });
  S.addEntry({ cid: c.id, type: 'payment', amount: 20, items: [], lines: [], via: 'test' });
  assert.equal(S.balance(c.id), 60);
});

test('removing an entry restores the balance', () => {
  const c = S.addCustomer({ name: 'राम', latin: 'Ram' }, 'hi');
  const e = S.addEntry({ cid: c.id, type: 'credit', amount: 75, items: [], lines: [], via: 'test' });
  assert.equal(S.balance(c.id), 75);
  S.removeEntry(e.id);
  assert.equal(S.balance(c.id), 0);
});

test('entries of one customer are listed newest first and nobody else\'s', () => {
  const a = S.addCustomer({ name: 'अ', latin: 'Aman' }, 'hi');
  const b = S.addCustomer({ name: 'ब', latin: 'Bina' }, 'hi');
  S.addEntry({ cid: a.id, type: 'credit', amount: 10, at: 1000, items: [], lines: [], via: 'test' });
  S.addEntry({ cid: a.id, type: 'credit', amount: 20, at: 3000, items: [], lines: [], via: 'test' });
  S.addEntry({ cid: b.id, type: 'credit', amount: 99, at: 2000, items: [], lines: [], via: 'test' });
  const list = S.entriesOf(a.id);
  assert.deepEqual(list.map(e => e.amount), [20, 10]);
});

test('the ledger survives a reload from storage', () => {
  const c = S.addCustomer({ name: 'राम', latin: 'Ram' }, 'hi');
  S.addEntry({ cid: c.id, type: 'credit', amount: 40, items: [], lines: [], via: 'test' });
  const saved = JSON.parse(mem.get('bolokhata.v1'));
  assert.equal(saved.entries.filter(e => e.cid === c.id).length, 1);
  assert.equal(saved.entries.find(e => e.cid === c.id).amount, 40);
});

test('a corrupt stored ledger falls back to demo data instead of crashing', () => {
  mem.set('bolokhata.v1', '{not json');
  assert.doesNotThrow(() => S.load());
  assert.ok(Array.isArray(S.get().customers));
});

test('setPhone stores the number on the customer', () => {
  const c = S.addCustomer({ name: 'राम', latin: 'Ram' }, 'hi');
  S.setPhone(c.id, '9876543210');
  assert.equal(S.customer(c.id).phone, '9876543210');
});
