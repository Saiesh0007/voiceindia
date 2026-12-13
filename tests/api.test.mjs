// Unit tests for the app's API client (app/js/api.js): the login session on the
// phone, PIN changes, the session check and the server wake-up ping.
// fetch and localStorage are stand-ins; no server is needed.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

const store = new Map();
globalThis.localStorage = {
  getItem: k => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: k => store.delete(k)
};

let calls = [];
let reply = () => ({ status: 200, body: { ok: true } });
globalThis.fetch = async (url, opts = {}) => {
  calls.push({ url, method: opts.method || 'GET', headers: opts.headers || {}, body: opts.body ? JSON.parse(opts.body) : undefined });
  const r = reply(url, opts);
  if (r === 'offline') throw new TypeError('Failed to fetch');
  return { status: r.status, ok: r.status >= 200 && r.status < 300, json: async () => r.body };
};

const API = await import('../app/js/api.js');

const future = () => new Date(Date.now() + 3600 * 1000).toISOString();
const logIn = (user = { id: 'u1', role: 'shopkeeper', name: 'Sharma', phone: '9000000001' }) =>
  API.setSession({ token: 'tok-1', expiresAt: future(), user, shop: { id: 'shop-1', name: 'शर्मा किराना' } });

beforeEach(() => { store.clear(); calls = []; reply = () => ({ status: 200, body: { ok: true } }); });

test('changePin sends the old and new PIN with the login token', async () => {
  logIn();
  await API.changePin('1234', '567890');
  assert.equal(calls.length, 1);
  assert.equal(calls[0].method, 'POST');
  assert.match(calls[0].url, /\/auth\/change-pin$/);
  assert.equal(calls[0].headers.authorization, 'Bearer tok-1');
  assert.deepEqual(calls[0].body, { oldPin: '1234', newPin: '567890' });
});

test('a wrong old PIN is an error but keeps the phone logged in', async () => {
  logIn();
  let loggedOut = false;
  API.whenLoggedOut(() => { loggedOut = true; });
  reply = () => ({ status: 401, body: { error: 'wrong_credentials' } });
  await assert.rejects(API.changePin('0000', '567890'), e => e.code === 'wrong_credentials' && e.status === 401);
  assert.ok(API.session(), 'session kept');
  assert.equal(loggedOut, false);
});

test('a dead session (any other 401) still logs the phone out', async () => {
  logIn();
  let loggedOut = false;
  API.whenLoggedOut(() => { loggedOut = true; });
  reply = () => ({ status: 401, body: { error: 'login_required' } });
  await assert.rejects(API.call('GET', '/shop/sync'), e => e.code === 'login_required');
  assert.equal(API.session(), null);
  assert.equal(loggedOut, true);
});

test('refreshMe updates the stored name and number, keeping the token and shop', async () => {
  logIn();
  reply = () => ({ status: 200, body: { user: { id: 'u1', role: 'shopkeeper', name: 'Sharma ji', phone: '9000000001' }, expiresAt: future() } });
  assert.equal(await API.refreshMe(), true);
  assert.match(calls[0].url, /\/auth\/me$/);
  const s = API.session();
  assert.equal(s.user.name, 'Sharma ji');
  assert.equal(s.token, 'tok-1');
  assert.equal(s.shop.id, 'shop-1');
  assert.equal(await API.refreshMe(), false, 'nothing new the second time');
});

test('refreshMe does nothing without a live session', async () => {
  assert.equal(await API.refreshMe(), false);
  API.setSession({ token: 'old', expiresAt: new Date(Date.now() - 1000).toISOString(), user: { role: 'customer' } });
  assert.equal(await API.refreshMe(), false);
  assert.equal(calls.length, 0, 'no request for a missing or expired session');
});

test('refreshMe on a disabled account ends the session', async () => {
  logIn();
  reply = () => ({ status: 401, body: { error: 'login_required' } });
  await assert.rejects(API.refreshMe());
  assert.equal(API.session(), null);
});

test('shopInfo gives the server copy of the shop, or null when unreachable', async () => {
  logIn();
  reply = () => ({ status: 200, body: { id: 'shop-1', syncedAt: '2026-12-13T10:00:00.000Z' } });
  assert.equal((await API.shopInfo()).syncedAt, '2026-12-13T10:00:00.000Z');
  assert.match(calls[0].url, /\/shop$/);
  reply = () => 'offline';
  assert.equal(await API.shopInfo(), null);
});

test('warmUp pings the health check once, without a login token', async () => {
  logIn();
  API.warmUp();
  API.warmUp();
  await new Promise(r => setTimeout(r, 0));
  const pings = calls.filter(c => /\/health$/.test(c.url));
  assert.equal(pings.length, 1);
  assert.equal(pings[0].headers.authorization, undefined);
});
