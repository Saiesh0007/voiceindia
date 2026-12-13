// Talking to the Bolo Khata server, and the login session on this phone.
// The ledger itself stays on the phone and works offline; when a shopkeeper is
// logged in it is backed up to the server after every change.

const SESSION = 'bolokhata.session';
const BASE = localStorage.getItem('bolokhata.api') || (typeof window !== 'undefined' && window.BOLO_API) || '/api'; // a saved override wins (testing)

export function session() {
  try { return JSON.parse(localStorage.getItem(SESSION) || 'null'); } catch (e) { return null; }
}
export function setSession(s) { if (s) localStorage.setItem(SESSION, JSON.stringify(s)); else localStorage.removeItem(SESSION); }
export const expired = (s = session()) => !s || !s.expiresAt || new Date(s.expiresAt) <= new Date();

export class ApiError extends Error {
  constructor(status, body) { super((body && (body.message || body.error)) || `HTTP ${status}`); this.status = status; this.body = body || {}; this.code = this.body.error; }
}

let onLoggedOut = () => {};
export function whenLoggedOut(fn) { onLoggedOut = fn; }

export async function call(method, path, body, { auth = true } = {}) {
  const s = session();
  let r;
  try {
    r = await fetch(BASE + path, {
      method,
      headers: { 'content-type': 'application/json', ...(auth && s ? { authorization: `Bearer ${s.token}` } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body)
    });
  } catch (e) {
    throw new ApiError(0, { error: 'offline' });
  }
  const data = await r.json().catch(() => null);
  // A 401 means the session is gone, except "wrong_credentials": a wrong old PIN
  // while changing it, where the session itself is still good.
  if (r.status === 401 && auth && s && !(data && data.error === 'wrong_credentials')) { setSession(null); onLoggedOut(); }
  if (!r.ok) throw new ApiError(r.status, data);
  return data;
}

export async function login(kind, payload) {
  const out = await call('POST', `/auth/${kind}`, payload, { auth: false });
  setSession({ token: out.token, expiresAt: out.expiresAt, user: out.user, shop: out.shop || null });
  return out;
}
export async function logout() {
  const s = session();
  if (s && s.token) { try { await call('POST', '/auth/logout'); } catch (e) { /* offline: forget the session anyway */ } }
  setSession(null);
}

/**
 * Is this phone's login still good on the server? (An admin may have disabled the
 * account, or the PIN was changed on another phone.) A dead session logs out through
 * call()'s 401 handling; a good one refreshes the name and number kept here.
 * Returns true when the stored user changed.
 */
export async function refreshMe() {
  const s = session();
  if (!s || !s.token || expired(s)) return false;
  const out = await call('GET', '/auth/me');
  const now = session();
  if (!now || now.token !== s.token || !out || !out.user) return false; // logged out or in again meanwhile
  const user = { ...now.user, name: out.user.name ?? now.user.name, phone: out.user.phone ?? now.user.phone };
  const changed = user.name !== now.user.name || user.phone !== now.user.phone;
  if (changed) setSession({ ...now, user });
  return changed;
}

/** Change the logged-in user's PIN. This phone stays logged in; other phones are logged out. */
export function changePin(oldPin, newPin) {
  return call('POST', '/auth/change-pin', { oldPin: String(oldPin), newPin: String(newPin) });
}

/** The server's last backup of this shop's ledger (GET /shop), or null when it can't be reached. */
export async function shopInfo() {
  try { return await call('GET', '/shop'); } catch (e) { return null; }
}

// The hosted server sleeps when idle and takes a while to wake. One ping when the
// login screen opens starts it waking while the person types their number and PIN.
let warmed = false;
export function warmUp() {
  if (warmed || (typeof navigator !== 'undefined' && navigator.onLine === false)) return;
  warmed = true;
  fetch(BASE + '/health').catch(() => { warmed = false; }); // the answer itself doesn't matter
}
