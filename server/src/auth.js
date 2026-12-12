// Logins for shopkeepers, customers and the admin.
// - PINs and passwords are stored as scrypt hashes with a per-user salt.
// - A session is a random bearer token; only its sha256 is stored, so a leaked
//   database can't be used to log in.
// - Shopkeepers log in once a day: their session ends at midnight, India time.
// - Five wrong PINs lock the account for 15 minutes; logins are also rate-limited per IP.
import { randomBytes, scrypt as scryptCb, timingSafeEqual, createHash } from 'node:crypto';
import { promisify } from 'node:util';
import { q } from './db.js';

const scrypt = promisify(scryptCb);
const KEYLEN = 32;

export async function hashSecret(secret) {
  const salt = randomBytes(16);
  const key = await scrypt(secret, salt, KEYLEN, { N: 16384, r: 8, p: 1 });
  return `scrypt$${salt.toString('base64')}$${key.toString('base64')}`;
}
export async function checkSecret(secret, stored) {
  const [alg, salt, key] = String(stored).split('$');
  if (alg !== 'scrypt' || !salt || !key) return false;
  const want = Buffer.from(key, 'base64');
  const got = await scrypt(secret, Buffer.from(salt, 'base64'), want.length, { N: 16384, r: 8, p: 1 });
  return timingSafeEqual(want, got);
}
const sha256 = s => createHash('sha256').update(s).digest('hex');

export const PHONE = /^[6-9]\d{9}$/;
export const PIN = /^\d{4,6}$/;
export const normPhone = p => {
  let d = String(p || '').replace(/\D/g, '');
  if (d.length === 12 && d.startsWith('91')) d = d.slice(2);
  if (d.length === 11 && d.startsWith('0')) d = d.slice(1);
  return d;
};

// ---------------------------------------------------------------- session length
const IST = 5.5 * 3600 * 1000;
/** The next midnight in India (IST has no daylight saving). */
export function nextMidnightIST(now = Date.now()) {
  const ist = new Date(now + IST);
  const midnightIst = Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate() + 1);
  return new Date(midnightIst - IST);
}
export function sessionExpiry(role, now = Date.now()) {
  if (role === 'shopkeeper') {
    // Once a day. Logging in during the last hour before midnight counts for the next day too.
    let end = nextMidnightIST(now);
    if (end - now < 3600 * 1000) end = new Date(end.getTime() + 24 * 3600 * 1000);
    return end;
  }
  if (role === 'admin') return new Date(now + 12 * 3600 * 1000);
  return new Date(now + 30 * 24 * 3600 * 1000); // customers: a month
}

/** Start a session: one round trip records the login, clears old sessions and returns the user's shop. */
export async function createSession(user) {
  const token = randomBytes(32).toString('base64url');
  const expires = sessionExpiry(user.role);
  const r = await q(`with s as (insert into sessions (token_hash, user_id, expires_at) values ($1, $2, $3)),
      u as (update users set last_login_at = now(), failed_attempts = 0, locked_until = null where id = $2),
      d as (delete from sessions where user_id = $2 and expires_at < now()),
      ev as (insert into login_events (user_id, role, success) values ($2, $4, true))
    select sh.id, sh.name, sh.latin, sh.lang, sh.is_demo from (select 1) one left join shops sh on sh.owner_id = $2`,
    [sha256(token), user.id, expires, user.role]);
  return { token, expiresAt: expires.toISOString(), shop: r.rows[0] && r.rows[0].id ? r.rows[0] : null };
}

/** The logged-in user for a request, or null. */
export async function userFromRequest(req) {
  const h = req.headers.authorization || '';
  const m = /^Bearer (.+)$/.exec(h);
  if (!m) return null;
  const r = await q(`select u.id, u.role, u.phone, u.username, u.name, u.disabled, s.expires_at, sh.id as shop_id
      from sessions s join users u on u.id = s.user_id left join shops sh on sh.owner_id = u.id
      where s.token_hash = $1 and s.expires_at > now()`, [sha256(m[1])]);
  const u = r.rows[0];
  if (!u || u.disabled) return null;
  u.tokenHash = sha256(m[1]);
  return u;
}
export async function endSession(user) { if (user && user.tokenHash) await q('delete from sessions where token_hash = $1', [user.tokenHash]); }

// ---------------------------------------------------------------- brute force
// Failed logins per IP. Only failures count: many phones on Indian mobile networks share
// one IP, so honest logins must never use up the limit. PIN guessing on one account is
// stopped separately, by the lock after 5 wrong PINs.
const failures = new Map(); // ip -> [timestamps]
const WINDOW = 15 * 60 * 1000;
const recent = ip => { const now = Date.now(); const l = (failures.get(ip) || []).filter(t => now - t < WINDOW); failures.set(ip, l); return l; };
export function rateLimited(ip, max = 50) { return recent(ip).length >= max; }
export function noteFailure(ip) { recent(ip).push(Date.now()); }
const LOCK_AFTER = 5, LOCK_MS = 15 * 60 * 1000;

/** Check a login. Returns { user } or { error, status }. */
export async function verifyLogin({ role, phone, username, secret }) {
  const r = role === 'admin'
    ? await q('select * from users where role = $1 and username = $2', [role, username])
    : await q('select * from users where role = $1 and phone = $2', [role, phone]);
  const u = r.rows[0];
  const fail = async (status, error) => {
    await q('insert into login_events (user_id, role, success) values ($1, $2, false)', [u ? u.id : null, role]);
    return { status, error };
  };
  if (!u) { await checkSecret(secret, 'scrypt$AAAAAAAAAAAAAAAAAAAAAA==$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA='); return fail(401, 'wrong_credentials'); }
  if (u.disabled) return fail(403, 'account_disabled');
  if (u.locked_until && new Date(u.locked_until) > new Date()) return fail(429, 'locked');
  if (!(await checkSecret(secret, u.secret_hash))) {
    const n = u.failed_attempts + 1;
    await q('update users set failed_attempts = $2, locked_until = $3 where id = $1',
      [u.id, n >= LOCK_AFTER ? 0 : n, n >= LOCK_AFTER ? new Date(Date.now() + LOCK_MS) : null]);
    return fail(n >= LOCK_AFTER ? 429 : 401, n >= LOCK_AFTER ? 'locked' : 'wrong_credentials');
  }
  return { user: u }; // the successful login is recorded with the session
}

/** Create (or update the password of) the single admin, from ADMIN_USERNAME / ADMIN_PASSWORD. */
export async function ensureAdmin() {
  const username = process.env.ADMIN_USERNAME, password = process.env.ADMIN_PASSWORD;
  if (!username || !password) return null;
  if (password.length < 10) throw new Error('ADMIN_PASSWORD must be at least 10 characters');
  const existing = await q("select id, secret_hash from users where role = 'admin' and username = $1", [username]);
  if (!existing.rows[0]) {
    await q("insert into users (role, username, name, secret_hash) values ('admin', $1, 'Admin', $2)", [username, await hashSecret(password)]);
  } else if (!(await checkSecret(password, existing.rows[0].secret_hash))) {
    await q('update users set secret_hash = $2 where id = $1', [existing.rows[0].id, await hashSecret(password)]);
  }
  return username;
}
