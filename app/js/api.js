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
  if (r.status === 401 && auth && s) { setSession(null); onLoggedOut(); }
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
