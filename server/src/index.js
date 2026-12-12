// Bolo Khata server: the API under /api, and the web app itself everywhere else.
//   npm start            (reads DATABASE_URL from .env.local, written by `neon init`)
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { loadEnv, migrate } from './db.js';
import { userFromRequest, ensureAdmin } from './auth.js';
import { HttpError, readJson, send, cors, serveStatic } from './http.js';
import { api, seedDemo } from './routes.js';

loadEnv();
const here = dirname(fileURLToPath(import.meta.url));
const APP = join(here, '../../app');

export function createApp() {
  return createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    cors(req, res);
    if (req.method === 'OPTIONS') { res.writeHead(204); return res.end(); }
    if (!url.pathname.startsWith('/api/')) {
      if (req.method === 'GET' && await serveStatic(APP, req, res)) return;
      return send(res, 404, { error: 'not_found' });
    }
    const hit = api.match(req.method, url.pathname);
    if (!hit) return send(res, 404, { error: 'not_found' });
    if (hit.methodNotAllowed) return send(res, 405, { error: 'method_not_allowed' });
    const ctx = { req, res, params: hit.params, query: url.searchParams, status: 200, ip: req.headers['x-forwarded-for']?.split(',')[0].trim() || req.socket.remoteAddress };
    try {
      ctx.body = await readJson(req);
      ctx.user = await userFromRequest(req);
      let out;
      for (const h of hit.route.handlers) out = await h(ctx);
      send(res, ctx.status, out);
    } catch (e) {
      if (e instanceof HttpError) return send(res, e.status, { error: e.code, message: e.message !== e.code ? e.message : undefined, ...(e.extra || {}) });
      if (e && e.code === '23505') return send(res, 409, { error: 'already_exists' });
      console.error(new Date().toISOString(), req.method, url.pathname, e);
      send(res, 500, { error: 'server_error' });
    }
  });
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  await migrate(m => console.log(m));
  const admin = await ensureAdmin();
  if (!admin) console.warn('ADMIN_USERNAME / ADMIN_PASSWORD not set: no admin account yet');
  if (process.env.SEED_DEMO === 'true') console.log('demo accounts:', await seedDemo());
  const port = Number(process.env.PORT || 8787);
  createApp().listen(port, () => console.log(`Bolo Khata on http://localhost:${port} (API at /api)`));
}
