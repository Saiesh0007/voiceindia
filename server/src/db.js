// PostgreSQL (Neon) connection and migrations.
import pg from 'pg';
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));

/** Load DATABASE_URL and friends from the repo's .env.local (written by `neon init`). */
export function loadEnv() {
  for (const f of [join(here, '../../.env.local'), join(here, '../../.env'), join(here, '../.env')]) {
    if (existsSync(f)) { try { process.loadEnvFile(f); } catch (e) { /* already set */ } }
  }
}

// numeric comes back as a string by default; money fits safely in a JS number.
pg.types.setTypeParser(1700, v => (v === null ? null : parseFloat(v)));

let pool = null;
export function db() {
  if (!pool) {
    loadEnv();
    if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is not set. Run `neon init` (it writes .env.local).');
    pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 8, idleTimeoutMillis: 30000 });
  }
  return pool;
}

export const q = (text, params) => db().query(text, params);

/** Run fn(client) inside one transaction. */
export async function tx(fn) {
  const client = await db().connect();
  try {
    await client.query('begin');
    const out = await fn(client);
    await client.query('commit');
    return out;
  } catch (e) {
    await client.query('rollback').catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}

/** Apply any migration in server/migrations that hasn't run yet, in order. */
export async function migrate(log = () => {}) {
  await q('create table if not exists schema_migrations (version text primary key, applied_at timestamptz not null default now())');
  const done = new Set((await q('select version from schema_migrations')).rows.map(r => r.version));
  const dir = join(here, '../migrations');
  for (const f of readdirSync(dir).filter(f => f.endsWith('.sql')).sort()) {
    if (done.has(f)) continue;
    await tx(async c => {
      await c.query(readFileSync(join(dir, f), 'utf8'));
      await c.query('insert into schema_migrations (version) values ($1)', [f]);
    });
    log(`applied ${f}`);
  }
}

export async function close() { if (pool) { await pool.end(); pool = null; } }
