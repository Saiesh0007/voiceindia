// The admin dashboard: totals across all shops, daily logins, and account
// management. It shows totals, never which customer owes what.
const BASE = localStorage.getItem('bolokhata.api') || window.BOLO_API || '/api';
const KEY = 'bolokhata.admin';
const $ = s => document.querySelector(s);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const compact = new Intl.NumberFormat('en-IN', { notation: 'compact', maximumFractionDigits: 1 });
const count = n => (n >= 10000 ? compact.format(n) : new Intl.NumberFormat('en-IN').format(n || 0));
const money = n => '₹' + (Math.abs(n) >= 100000 ? compact.format(n) : new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 }).format(n || 0));
const when = d => (d ? new Date(d).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '—');

const state = { token: sessionStorage.getItem(KEY), error: '', data: null, open: null, detail: null, notice: '', pw: null };

async function call(method, path, body) {
  const r = await fetch(BASE + path, { method, headers: { 'content-type': 'application/json', ...(state.token ? { authorization: `Bearer ${state.token}` } : {}) }, body: body ? JSON.stringify(body) : undefined })
    .catch(() => { throw new Error('Can’t reach the server.'); });
  const data = await r.json().catch(() => ({}));
  // A wrong current password while changing it is a 401 too, but the session is still good.
  if (r.status === 401 && state.token && data.error !== 'wrong_credentials') { state.token = null; sessionStorage.removeItem(KEY); }
  if (!r.ok) {
    const err = new Error({ wrong_credentials: 'Wrong username or password.', locked: 'Too many attempts. Try again in 15 minutes.', too_many_attempts: 'Too many attempts. Try again later.', forbidden: 'This account is not the admin.' }[data.error] || data.message || data.error || `Error ${r.status}`);
    err.code = data.error;
    throw err;
  }
  return data;
}

// The hosted server sleeps when idle: one ping when the login form shows starts it waking.
let warmed = false;
function warmUp() {
  if (warmed || navigator.onLine === false) return;
  warmed = true;
  fetch(BASE + '/health').catch(() => { warmed = false; });
}

function viewPassword() {
  const p = state.pw;
  return `<form class="pw-form" id="pw">
    <h2>Change password</h2>
    ${p.error ? `<p class="err" role="alert">${esc(p.error)}</p>` : ''}
    <label>Current password<input name="old" type="password" autocomplete="current-password" required></label>
    <label>New password, at least 10 characters<input name="new" type="password" autocomplete="new-password" minlength="10" required></label>
    <label>New password again<input name="new2" type="password" autocomplete="new-password" minlength="10" required></label>
    <div class="row-actions"><button class="btn primary" type="submit" ${p.busy ? 'disabled' : ''}>${p.busy ? 'Saving…' : 'Save'}</button>
      <button class="btn" type="button" data-act="pw-cancel">Cancel</button></div>
    <p class="muted" style="font-size:14px;margin:10px 0 0">Other browsers logged in as the admin are logged out; this one stays logged in.</p>
  </form>`;
}

function viewLogin() {
  return `<form class="login" id="login">
    <h1>Bolo Khata admin</h1><p>Totals across all shops, logins and accounts.</p>
    ${state.error ? `<p class="err" role="alert">${esc(state.error)}</p>` : ''}
    <label>Username<input name="username" autocomplete="username" required></label>
    <label>Password<input name="password" type="password" autocomplete="current-password" required></label>
    <button class="btn primary" type="submit">Log in</button>
  </form>`;
}

const tile = (label, value, delta) => `<div class="tile"><div class="label">${esc(label)}</div><div class="value">${value}</div>${delta ? `<div class="delta ${delta.up ? 'up' : ''}">${esc(delta.text)}</div>` : ''}</div>`;

function viewDashboard() {
  const { stats, shops, logins, users, me } = state.data;
  const u = stats.users, l = stats.ledger, g = stats.logins;
  const byDay = {};
  for (const r of logins.logins) {
    const d = byDay[r.day] || (byDay[r.day] = { shopkeeper: 0, customer: 0, admin: 0, failed: 0 });
    d[r.role] = r.people; d.failed += r.failed;
  }
  const days = Object.keys(byDay).sort().reverse();
  const shopRows = shops.shops.map(s => `<tr>
      <td><b>${esc(s.name)}</b></td><td>${esc(s.owner)}</td><td>${esc(s.phone)}</td>
      <td class="num">${count(s.customers)}</td><td class="num">${count(s.entries7d)}</td><td class="num">${money(s.outstanding)}</td>
      <td>${when(s.lastLoginAt)}</td><td>${when(s.syncedAt)}</td>
      <td>${s.disabled ? '<span class="tag off">Disabled</span>' : '<span class="tag on">Active</span>'}</td>
      <td><div class="row-actions">
        <button class="btn small" data-act="detail" data-id="${s.id}">${state.open === s.id ? 'Hide' : 'Details'}</button>
        <button class="btn small ${s.disabled ? '' : 'danger'}" data-act="toggle" data-id="${s.ownerId}" data-disabled="${!s.disabled}">${s.disabled ? 'Enable' : 'Disable'}</button>
        <button class="btn small" data-act="reset" data-id="${s.ownerId}" data-name="${esc(s.owner)}">Reset PIN</button></div></td></tr>
      ${state.open === s.id ? detailRow() : ''}`).join('');
  const custRows = users.users.filter(x => x.role === 'customer').map(x => `<tr><td>${esc(x.name)}</td><td>${esc(x.phone)}</td><td>${when(x.createdAt)}</td><td>${when(x.lastLoginAt)}</td>
      <td>${x.disabled ? '<span class="tag off">Disabled</span>' : x.locked ? '<span class="tag off">Locked</span>' : '<span class="tag on">Active</span>'}</td>
      <td><div class="row-actions"><button class="btn small ${x.disabled ? '' : 'danger'}" data-act="toggle" data-id="${x.id}" data-disabled="${!x.disabled}">${x.disabled ? 'Enable' : 'Disable'}</button>
        <button class="btn small" data-act="reset" data-id="${x.id}" data-name="${esc(x.name)}">Reset PIN</button></div></td></tr>`).join('');
  const who = me && me.user ? me.user.username || me.user.name : '';
  return `<header><div><h1>Bolo Khata admin</h1><p>${who ? `Logged in as ${esc(who)} · ` : ''}Updated ${when(new Date())}</p></div>
      <div class="actions"><button class="btn" data-act="refresh">Refresh</button><button class="btn" data-act="pw">Change password</button><button class="btn" data-act="logout">Log out</button></div></header>
    ${state.pw ? viewPassword() : ''}
    <div class="hero"><span class="label">Credit outstanding across all shops</span><span class="value">${money(l.outstanding)}</span>
      <span class="sub">${count(stats.ledger.customer_records)} customer records in ${count(u.shopkeepers)} shops</span></div>
    ${state.notice ? `<p class="notice" role="status">${state.notice}</p>` : ''}
    <div class="kpis">
      ${tile('Shops', count(u.shopkeepers), u.new_shops_7d ? { text: `+${u.new_shops_7d} in the last 7 days`, up: true } : { text: 'none new in the last 7 days' })}
      ${tile('Shops logged in today', count(g.shops_active_24h), { text: `of ${count(u.shopkeepers)} shops, last 24 hours` })}
      ${tile('Customer accounts', count(u.customers))}
      ${tile('Entries, last 7 days', count(l.entries_7d), { text: `${count(l.entries_24h)} in the last 24 hours` })}
      ${tile('Credit given, last 7 days', money(l.credit_7d))}
      ${tile('Collected, last 7 days', money(l.collected_7d), { text: `${count(l.upi_7d)} matched from UPI` })}
      ${tile('Cash sales, last 7 days', money(l.cash_sales_7d))}
      ${tile('Entries made by voice', l.voiceShare7d === null ? '—' : `${l.voiceShare7d}%`, { text: 'share of entries, last 7 days' })}
      ${tile('Failed logins, last 24 hours', count(g.failed_24h), u.disabled ? { text: `${u.disabled} accounts disabled` } : null)}
    </div>
    <section><h2>Shops <small>${shops.shops.length}</small></h2><div class="table-wrap">${shops.shops.length ? `<table>
      <thead><tr><th>Shop</th><th>Owner</th><th>Phone</th><th class="num">Customers</th><th class="num">Entries, 7 days</th><th class="num">Outstanding</th><th>Last login</th><th>Last backup</th><th>Status</th><th></th></tr></thead>
      <tbody>${shopRows}</tbody></table>` : '<p class="empty">No shops yet.</p>'}</div></section>
    <section><h2>Logins by day <small>people who logged in, last 14 days</small></h2><div class="table-wrap">${days.length ? `<table>
      <thead><tr><th>Day</th><th class="num">Shopkeepers</th><th class="num">Customers</th><th class="num">Admin</th><th class="num">Failed attempts</th></tr></thead>
      <tbody>${days.map(d => `<tr><td>${esc(new Date(d + 'T00:00:00').toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' }))}</td>
        <td class="num">${count(byDay[d].shopkeeper)}</td><td class="num">${count(byDay[d].customer)}</td><td class="num">${count(byDay[d].admin)}</td><td class="num">${count(byDay[d].failed)}</td></tr>`).join('')}</tbody></table>` : '<p class="empty">No logins yet.</p>'}</div></section>
    <section><h2>Customer accounts <small>phone numbers are masked</small></h2><div class="table-wrap">${custRows ? `<table>
      <thead><tr><th>Name</th><th>Phone</th><th>Joined</th><th>Last login</th><th>Status</th><th></th></tr></thead><tbody>${custRows}</tbody></table>` : '<p class="empty">No customer accounts yet.</p>'}</div></section>
    <p class="privacy">This dashboard shows totals. Which customer owes what stays with each shop.</p>`;
}
function detailRow() {
  const d = state.detail;
  if (!d) return '<tr class="detail"><td colspan="10">Loading…</td></tr>';
  const rows = d.daily.map(x => `<tr><td>${esc(x.day)}</td><td class="num">${count(x.entries)}</td><td class="num">${money(x.credit)}</td><td class="num">${money(x.paid)}</td></tr>`).join('');
  return `<tr class="detail"><td colspan="10"><b>${esc(d.name)}</b> · joined ${when(d.createdAt)} · ${count(d.customers)} customers
    <div class="table-wrap" style="margin-top:8px">${rows ? `<table><thead><tr><th>Day</th><th class="num">Entries</th><th class="num">Credit given</th><th class="num">Collected</th></tr></thead><tbody>${rows}</tbody></table>` : '<p class="empty">No entries in the last 14 days.</p>'}</div></td></tr>`;
}

function render() {
  const dash = state.token && state.data;
  $('#root').innerHTML = dash ? viewDashboard() : viewLogin();
  if (!dash) warmUp();
}

async function load() {
  try {
    const [stats, shops, logins, users, me] = await Promise.all([call('GET', '/admin/stats'), call('GET', '/admin/shops'), call('GET', '/admin/logins?days=14'), call('GET', '/admin/users'),
      call('GET', '/auth/me').catch(() => null)]); // who is logged in: nice to show, not needed
    state.data = { stats, shops, logins, users, me };
    state.error = '';
  } catch (e) { state.error = e.message; state.data = null; }
  render();
}

document.addEventListener('submit', async ev => {
  if (ev.target.id === 'pw') {
    ev.preventDefault();
    const f = Object.fromEntries(new FormData(ev.target));
    if (String(f.new || '').length < 10) { state.pw = { error: 'The new password needs at least 10 characters.' }; return render(); }
    if (f.new !== f.new2) { state.pw = { error: 'The two new passwords don’t match.' }; return render(); }
    state.pw = { busy: true }; render();
    try {
      await call('POST', '/auth/change-pin', { oldPin: f.old, newPin: f.new });
      state.pw = null; state.notice = 'Password changed. Use the new one next time you log in.';
    } catch (e) {
      if (!state.token) { state.pw = null; state.data = null; state.error = 'Your login ended. Log in again.'; return render(); }
      state.pw = { error: e.code === 'wrong_credentials' ? 'The current password is wrong.' : e.code === 'invalid_pin' ? 'The new password needs at least 10 characters.' : e.message };
    }
    return render();
  }
  if (ev.target.id !== 'login') return;
  ev.preventDefault();
  const f = Object.fromEntries(new FormData(ev.target));
  try {
    const out = await call('POST', '/auth/admin/login', { username: f.username, password: f.password });
    state.token = out.token; sessionStorage.setItem(KEY, out.token);
    await load();
  } catch (e) { state.error = e.message; render(); }
});
document.addEventListener('click', async ev => {
  const el = ev.target.closest('[data-act]');
  if (!el) return;
  const act = el.dataset.act;
  try {
    if (act === 'refresh') { state.notice = ''; await load(); }
    if (act === 'pw') { state.pw = state.pw ? null : { error: '' }; render(); }
    if (act === 'pw-cancel') { state.pw = null; render(); }
    if (act === 'logout') { await call('POST', '/auth/logout').catch(() => {}); state.token = null; state.data = null; state.pw = null; sessionStorage.removeItem(KEY); render(); }
    if (act === 'detail') {
      if (state.open === el.dataset.id) { state.open = null; return render(); }
      state.open = el.dataset.id; state.detail = null; render();
      state.detail = await call('GET', `/admin/shops/${el.dataset.id}`); render();
    }
    if (act === 'toggle') { await call('PATCH', `/admin/users/${el.dataset.id}`, { disabled: el.dataset.disabled === 'true' }); state.notice = ''; await load(); }
    if (act === 'reset') {
      if (!confirm(`Give ${el.dataset.name} a new PIN? Their current PIN stops working and they are logged out.`)) return;
      const r = await call('POST', `/admin/users/${el.dataset.id}/reset-pin`);
      state.notice = `New PIN for ${esc(el.dataset.name)}: <code>${esc(r.pin)}</code> · shown once, tell them in person or by phone.`;
      await load();
    }
  } catch (e) { state.notice = esc(e.message); render(); }
});

if (state.token) load(); else render();
