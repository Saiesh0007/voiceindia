// `npm run migrate`: create or update the tables, and make sure the admin account exists.
import { migrate, close } from './db.js';
import { ensureAdmin } from './auth.js';

try {
  await migrate(m => console.log(m));
  const admin = await ensureAdmin();
  console.log(admin ? `admin account ready: ${admin}` : 'no ADMIN_USERNAME / ADMIN_PASSWORD set: admin account not created');
  console.log('database is up to date');
} finally {
  await close();
}
