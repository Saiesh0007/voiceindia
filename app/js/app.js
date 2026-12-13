// Bolo Khata — the voice flow and screens.
// One core loop: speak -> understand -> read back -> "haan" -> saved.

import * as S from './store.js';
import { t, LANGS, money, dateLabel, shortDate } from './i18n.js';
import { parseBest, parseYesNo, parseAmount, parseChoice, parseName, parseLater, setCatalog, wakeSplit } from './parser.js';
import { priceLines, unitPrice, toBase } from './pricing.js';
import { matchPayment } from './match.js';
import { stockDelta, lowStock, lowAt, trends, baseQty } from './insights.js';
import * as V from './voice.js';
import * as R from './recorder.js';
import * as API from './api.js';
import { shrinkImage } from './images.js';

const $ = sel => document.querySelector(sel);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const wait = ms => new Promise(r => setTimeout(r, ms));

const lang = () => S.get().lang || 'hi';
let L = t('hi');
const nm = c => (c ? (lang() === 'en' ? c.latin || c.name : c.name) : '');
const firstWord = c => nm(c).split(/\s+/)[0];

const ui = { view: 'home', cid: null, flash: null, remind: { picked: null, queue: null, idx: 0 }, login: { tab: 'shop', mode: 'login', error: '', busy: false }, portal: null, hist: [] };
// Navigation: a forward move pushes the screen we leave; Back pops it; a root move (home) clears the history.
function go(view, cid = null, flash = null) {
  if (ui.view !== view || ui.cid !== cid) { ui.hist.push({ view: ui.view, cid: ui.cid }); if (ui.hist.length > 30) ui.hist.shift(); }
  ui.view = view; ui.cid = cid; if (flash) ui.flash = flash;
  render(); window.scrollTo({ top: 0 });
}
function root(view = 'home', flash = null) {
  ui.hist = []; ui.view = view; ui.cid = null; if (flash) ui.flash = flash;
  render(); window.scrollTo({ top: 0 });
}
function popView() {
  const prev = ui.hist.pop() || { view: 'home', cid: null };
  ui.view = prev.view; ui.cid = prev.cid; ui.flash = null;
  render(); window.scrollTo({ top: 0 });
}
const flow = { pending: null, failures: 0, token: 0, sheet: null };
const BIG = 5000;
const counter = { on: false, lastAuto: null, lastHeard: null, wake: null };
const munim = { on: false }; // hands-free: "मुनीम जी" wakes the app, no tap needed
const recent = { asked: {} }; // customer id -> when their balance was last asked

// ---------------------------------------------------------------- items
const cat = () => S.catalog();
const syncCatalog = () => setCatalog(S.get().items);
const itemName = id => { const it = cat()[id]; return it ? it.name[lang()] || it.name.hi : id; };
const unitName = u => (u && L.unit[u]) || u || '';
const fmtQty = q => String(Math.round(q * 100) / 100);
const newItemName = n => (lang() === 'en' ? n.latin : n.name);
function lineText(l) {
  const name = l.id ? itemName(l.id) : l.newItem ? newItemName(l.newItem) : '';
  if (l.worth) return L.worthText(l.worth, name);
  if (l.qty === null || l.qty === undefined) return name;
  return L.lineText(fmtQty(l.qty), l.unit ? unitName(l.unit) : '', name);
}
const entryItems = e => (e.lines && e.lines.length ? e.lines.map(lineText) : e.items.map(itemName));

// ---------------------------------------------------------------- icons
const P = {
  mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3M8 21h8"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7"/>',
  keypad: '<circle cx="6" cy="6" r="1.4"/><circle cx="12" cy="6" r="1.4"/><circle cx="18" cy="6" r="1.4"/><circle cx="6" cy="12" r="1.4"/><circle cx="12" cy="12" r="1.4"/><circle cx="18" cy="12" r="1.4"/><circle cx="6" cy="18" r="1.4"/><circle cx="12" cy="18" r="1.4"/><circle cx="18" cy="18" r="1.4"/>',
  keyboard: '<rect x="2.5" y="6" width="19" height="12" rx="2.5"/><path d="M6.5 10h1M10.5 10h1M14.5 10h1M7 14h10"/>',
  bell: '<path d="M6 16v-5a6 6 0 0 1 12 0v5l1.5 2h-15z"/><path d="M10 20a2 2 0 0 0 4 0"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.6 1.6 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.6 1.6 0 0 0-1.8-.3 1.6 1.6 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.6 1.6 0 0 0-1-1.5 1.6 1.6 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.6 1.6 0 0 0 .3-1.8 1.6 1.6 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.6 1.6 0 0 0 1.5-1 1.6 1.6 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.6 1.6 0 0 0 1.8.3H9a1.6 1.6 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.6 1.6 0 0 0 1 1.5 1.6 1.6 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.6 1.6 0 0 0-.3 1.8V9a1.6 1.6 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.6 1.6 0 0 0-1.5 1z"/>',
  back: '<path d="M15 18l-6-6 6-6"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7"/>',
  up: '<path d="M7 17 17 7M9 7h8v8"/>',
  down: '<path d="M17 7 7 17M15 17H7V9"/>',
  send: '<path d="M4 12 20 4l-6 16-3-7z"/>',
  file: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M9 13h6M9 17h4"/>',
  alert: '<path d="M12 4 2.5 20h19z"/><path d="M12 10v4M12 17h.01"/>',
  lock: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
  stop: '<rect x="7" y="7" width="10" height="10" rx="2"/>',
  speaker: '<path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M16.5 9.5a3.5 3.5 0 0 1 0 5M19 7a7 7 0 0 1 0 10"/>',
  play: '<path d="M7 5v14l12-7z"/>',
  box: '<path d="M3 7l9-4 9 4-9 4-9-4z"/><path d="M3 7v10l9 4 9-4V7M12 11v10"/>',
  chart: '<path d="M4 19h16"/><path d="M5 15l4-4 3 3 6-6"/>',
  logout: '<path d="M14 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4"/><path d="M9 16l-4-4 4-4M5 12h11"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  minus: '<path d="M5 12h14"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>'
};
const icon = (n, size = 24, sw = 2) =>
  `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[n]}</svg>`;
const bars = n => `<span class="bars" aria-hidden="true">${'<b></b>'.repeat(n)}</span>`;

const seg = typeof Intl !== 'undefined' && Intl.Segmenter ? new Intl.Segmenter(undefined, { granularity: 'grapheme' }) : null;
function initial(s) {
  const str = String(s || '?').trim();
  if (seg) { const it = seg.segment(str)[Symbol.iterator]().next(); return it.value ? it.value.segment.toUpperCase() : '?'; }
  return str.slice(0, 1).toUpperCase();
}
const avatar = (c, cls = '') => `<span class="avatar ${cls}" aria-hidden="true">${esc(initial(nm(c)))}</span>`;

// ---------------------------------------------------------------- speaking + status
function announce(text) { const el = $('#live'); el.textContent = ''; setTimeout(() => { el.textContent = text; }, 30); }
async function say(text) {
  announce(text);
  if (S.get().voiceReplies) await V.speak(text, lang());
}

let toastTimer = null;
function toast(msg, kind = 'ok', opts = {}) {
  const el = $('#toast');
  el.className = 'toast ' + kind;
  el.innerHTML = `<span class="tick">${icon(kind === 'ok' ? 'check' : 'alert', 18, 2.6)}</span><span class="msg">${esc(msg)}</span>` +
    (opts.undo ? `<button data-act="${opts.act || 'undo-entry'}" data-id="${esc(opts.undo)}">${esc(L.undo)}</button>` : '');
  requestAnimationFrame(() => el.classList.add('on'));
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('on'), opts.undo ? 7000 : 4200);
}

// ---------------------------------------------------------------- render
function render() {
  L = t(lang());
  document.documentElement.lang = lang() === 'en' ? 'en-IN' : lang();
  setFavicon(role() === 'shopkeeper' ? profile().logo : null);
  const app = $('#app');
  const s = S.get();
  if (!s.lang) { app.className = 'app no-dock'; app.innerHTML = viewOnboard(); return; }
  const sess = API.session();
  // Shopkeepers log in once a day. Offline when the day's login runs out, the khata keeps working.
  const expiredOffline = sess && API.expired(sess) && sess.user.role === 'shopkeeper' && !navigator.onLine;
  if (!sess || (API.expired(sess) && !expiredOffline) || !['shopkeeper', 'customer'].includes(sess.user.role)) {
    app.className = 'app no-dock'; app.innerHTML = viewLogin(); API.warmUp(); return;
  }
  if (sess.user.role === 'customer') { app.className = 'app no-dock'; app.innerHTML = viewPortal(); return; }
  if (!sess.shop || S.get().shopId !== sess.shop.id) {
    app.className = 'app no-dock';
    app.innerHTML = `<div class="portal"><p class="sub" style="padding:40px 16px">${esc(L.loading)}</p></div>`;
    if (!ui.loading) loadShop(sess).then(render, () => { API.setSession(null); ui.login.error = L.err.offline; render(); });
    return;
  }
  if (ui.view === 'customer' && !S.customer(ui.cid)) ui.view = 'home';
  const html = ui.view === 'customer' ? viewCustomer() : ui.view === 'reminders' ? viewReminders() : ui.view === 'profile' ? viewProfile() : ui.view === 'settings' ? viewSettings() : ui.view === 'inventory' ? viewInventory() : viewHome();
  const noDock = ui.view === 'reminders' || ui.view === 'profile' || ui.view === 'settings' || ui.view === 'inventory';
  const dock = noDock ? '' : viewDock();
  app.className = 'app' + (noDock ? ' no-dock' : '');
  app.innerHTML = (expiredOffline ? `<div class="offline-banner" role="status">${esc(L.offlineGrace)}</div>` : '') +
    html + dock;
  if (ui.view === 'inventory') paintInventory();
  if (ui.flash) {
    [].concat(ui.flash).forEach((f, i) => {
      const el = app.querySelector(`[data-flash="${f}"]`);
      if (!el) return;
      el.classList.add('flash');
      if (i === 0) el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    });
    ui.flash = null;
  }
}

function viewOnboard() {
  const langs = Object.entries(LANGS).map(([k, v]) =>
    `<button class="lang-btn" data-act="set-lang" data-lang="${k}"><strong>${esc(v.label)}</strong><small>${esc(v.hint)}</small></button>`).join('');
  return `<div class="onboard">
    <span class="logo">${icon('mic', 36, 2.2)}</span>
    <h1>बोलो खाता</h1>
    <p class="tag">बोलिए, खाते में लिख जाएगा · Say it, it’s saved</p>
    <h2>अपनी भाषा चुनें · Choose your language</h2>
    <p class="sub">भाषा बाद में बदल सकते हैं</p>
    ${langs}
    <button class="lang-btn soon" disabled aria-disabled="true"><strong>தமிழ் · বাংলা</strong><small>जल्द · soon</small></button>
    <p class="privacy">${icon('lock', 18)} हिसाब सिर्फ़ इसी फ़ोन में रहता है · Your ledger stays on this phone</p>
  </div>`;
}

function viewHome() {
  const s = S.get();
  const tt = S.todayTotals();
  const due = S.dueList();
  const total = due.reduce((a, x) => a + x.bal, 0);
  const dueIds = new Set(due.map(x => x.c.id));
  const settled = s.customers.filter(c => !dueIds.has(c.id));
  const anyToRemind = due.some(x => S.remindedDays(x.c.id) !== 0);
  const weekly = weeklyDue();
  const row = ({ c, bal, days }) => {
    const late = days !== null && days >= 21;
    const meta = [c.note && (lang() === 'en' ? c.noteLatin || c.note : c.note), bal > 0 ? L.since(days || 0) : L.noDue].filter(Boolean).join(' · ');
    return `<li><button class="row" data-act="open" data-id="${c.id}" data-flash="c-${c.id}">
      ${avatar(c)}<span class="info"><span class="name">${esc(nm(c))}</span><span class="meta ${late ? 'late' : ''}">${esc(meta)}</span></span>
      <span class="amt num ${bal === 0 ? 'zero' : bal < 0 ? 'adv' : ''}">${bal === 0 ? '—' : money(bal)}</span></button></li>`;
  };
  return `<header class="top">
      <div class="brand">${shopLogo()}<div><h1>${esc(lang() === 'en' ? s.shop.latin || s.shop.name : s.shop.name)}</h1><p><span class="app-name">${esc(L.appName)} · </span><span id="sync-chip" class="sync-chip ${sync.status}">${esc((API.session() || { user: {} }).user.local ? L.syncLocal : L.sync[sync.status])}</span></p></div></div>
      <div class="top-actions">
        <button class="icon-btn ${counter.on ? 'on' : ''}" data-act="counter" aria-pressed="${counter.on}" aria-label="${esc(L.counter)}">${icon('speaker', 22)}</button>
        <button class="icon-btn" data-act="reminders" aria-label="${esc(L.remindersTitle)}">${icon('bell')}${anyToRemind ? '<span class="dot"></span>' : ''}</button>
        <button class="icon-btn" data-act="settings" aria-label="${esc(L.settings)}">${icon('gear', 22)}</button>
      </div>
    </header>
    ${munimBar(true)}
    ${counter.on ? `<button class="counter-bar" data-act="counter"><span class="rec"></span><span class="txt"><b>${esc(L.counter)}</b><span id="counter-text">${esc(L.counterHint)}…</span></span>${icon('stop', 22)}</button>` : ''}
    ${weekly ? `<div class="weekly-card" role="status"><div class="txt"><b>${esc(L.weeklyTitle)}</b>
        <span>${esc(L.weeklyLine(weekly.length, money(weekly.reduce((a, x) => a + x.bal, 0))))}</span></div>
      <div class="acts"><button class="btn whatsapp" data-act="weekly-send">${icon('send', 20)}${esc(L.weeklySend)}</button>
        <button class="link-btn" data-act="weekly-later">${esc(L.weeklyLater)}</button></div></div>` : ''}
    ${s.unmatched.length ? `<button class="unmatched-card" data-act="unmatched">${icon('alert', 20)}<span>${esc(L.unmatchedLine(s.unmatched.length, money(s.unmatched.reduce((a, u) => a + u.amount, 0))))}</span></button>` : ''}
    <section class="tiles" aria-label="${esc(L.today)}">
      <div class="tile udhaar" data-tile="credit"><span class="label">${icon('up', 18, 2.4)}${esc(L.todayCredit)}</span><strong class="num">${money(tt.credit)}</strong></div>
      <div class="tile jama" data-tile="paid"><span class="label">${icon('down', 18, 2.4)}${esc(L.todayPaid)}</span><strong class="num">${money(tt.paid)}</strong></div>
    </section>
    <div class="quick">
      <button class="quick-btn" data-act="trends">${icon('chart', 20)}<span>${esc(L.trendsBtn)}</span></button>
    </div>
    <section class="section">
      <div class="list-head"><h2>${esc(L.dues)}</h2><span>${esc(L.totalLine('', due.length)).replace(/^(\S*)\s?/, (m, w) => esc(w) + ' <b class="num">' + money(total) + '</b> ')}</span></div>
      ${due.length ? `<ul class="card list">${due.map(row).join('')}</ul>` : `<div class="card empty">${esc(L.noDue)}</div>`}
      ${settled.length ? `<p class="settled-head">${esc(L.noDue)}</p><ul class="card list">${settled.map(c => row({ c, bal: S.balance(c.id), days: null })).join('')}</ul>` : ''}
    </section>`;
}

// Bottom bar: Type, By hand | mic | Inventory, Profile. Settings stays in the top app bar (gear).
function viewDock() {
  return `<nav class="dock" aria-label="${esc(L.appName)}">
    <button class="side" data-act="type"><span>${icon('keyboard', 26)}</span><span>${esc(L.type)}</span></button>
    <button class="side" data-act="manual"><span>${icon('keypad', 26)}</span><span>${esc(L.keypad)}</span></button>
    <div class="mic-wrap"><button class="mic" id="mic" aria-label="${esc(L.holdToTalk)}">${icon('mic', 40, 2.2)}</button><span>${esc(L.holdToTalk)}</span></div>
    <button class="side" data-act="stock"><span>${icon('box', 26)}</span><span>${esc(L.dockInventory)}</span></button>
    <button class="side" data-act="profile"><span>${icon('user', 26)}</span><span>${esc(L.dockProfile)}</span></button>
  </nav>`;
}

// Hands-free: a bar while "मुनीम जी" listens (on every screen); on home, a button to turn it on.
function munimBar(home) {
  if (!V.canListen()) return '';
  if (munim.on) return `<button class="counter-bar munim-bar" data-act="munim" aria-pressed="true"><span class="rec"></span><span class="txt"><b>${esc(L.munimTitle)}</b><span id="munim-text">${esc(L.munimHint)}</span></span>${icon('stop', 22)}</button>`;
  return home ? `<button class="munim-pill" data-act="munim" aria-pressed="false">${icon('mic', 20, 2.2)}<span class="txt">${esc(L.munimPill)}</span><span class="go">${esc(L.munimStart)}</span></button>` : '';
}
function viewCustomer() {
  const c = S.customer(ui.cid);
  const bal = S.balance(c.id), days = S.dueDays(c.id);
  const list = S.entriesOf(c.id);
  // running balance after each entry (list is newest first)
  let run = bal;
  const rows = list.map(e => {
    const after = run;
    run -= e.type === 'credit' ? e.amount : -e.amount;
    const items = entryItems(e).join(', ');
    const title = (e.type === 'credit' ? L.credit : L.payment) + (items ? ' · ' + items : '');
    const via = L.via[e.via] || '';
    return `<li><button class="entry" data-act="edit" data-id="${e.id}" data-flash="e-${e.id}">
      <span class="dir ${e.type}">${icon(e.type === 'credit' ? 'up' : 'down', 20, 2.4)}</span>
      <span class="info"><span class="title">${esc(title)}</span><span class="meta">${esc(dateLabel(e.at, lang()))}${via ? ' · ' + esc(via) : ''}${e.consent ? ` · <span class="consent-tag">${icon('mic', 13, 2.4)}${esc(L.consentTag)}</span>` : ''}</span></span>
      <span class="right"><span class="amt num ${e.type}">${e.type === 'credit' ? '+' : '−'}${money(e.amount)}</span><span class="after num">${esc(L.balance)} ${money(after)}</span></span>
    </button></li>`;
  }).join('');
  const r = S.remindedDays(c.id);
  return `<div class="sub-top"><button class="back" data-act="home" aria-label="${esc(L.back)}">${icon('back', 26)}</button><h1>${esc(nm(c))}</h1></div>
    ${munimBar(false)}
    <section class="hero card">
      ${avatar(c, 'lg')}
      <div class="who">${esc(nm(c))}</div>
      ${c.note ? `<div class="note">${esc(lang() === 'en' ? c.noteLatin || c.note : c.note)}</div>` : ''}
      ${c.phone ? `<div class="note num">${esc(fmtPhone(c.phone))}</div>` : ''}
      <div class="big num ${bal === 0 ? 'zero' : bal < 0 ? 'adv' : ''}" data-flash="bal">${bal === 0 ? esc(L.noDue) : money(bal)}${bal < 0 ? ' ' + esc(L.advance) : ''}</div>
      ${bal > 0 ? `<div class="since">${esc(L.since(days || 0))}${r !== null ? ' · ' + esc(r === 0 ? L.remindedToday : L.remindedAgo(r)) : ''}</div>
      <button class="btn whatsapp full" data-act="remind-one" data-id="${c.id}">${icon('send', 22)}${esc(L.remindSingle)}</button>
      <button class="btn secondary full pdf-btn" data-act="share-pdf" data-id="${c.id}">${icon('file', 20)}${esc(L.pdfBtn)}</button>` : ''}
      <button class="btn secondary full invite-btn" data-act="invite" data-id="${c.id}">${icon('lock', 20)}${esc(L.inviteBtn)}</button>
    </section>
    <section class="section">
      <div class="list-head"><h2>${esc(L.history)}</h2><span>${esc(L.tapToEdit)}</span></div>
      <ul class="card list">${rows || `<li class="empty">—</li>`}</ul>
    </section>`;
}

function viewReminders() {
  const s = S.get();
  const due = S.dueList();
  if (!ui.remind.picked) ui.remind.picked = new Set(due.filter(x => S.remindedDays(x.c.id) !== 0).map(x => x.c.id));
  const picked = ui.remind.picked;
  const chosen = due.filter(x => picked.has(x.c.id));
  const sum = chosen.reduce((a, x) => a + x.bal, 0);
  const q = ui.remind.queue;
  const rows = due.map(({ c, bal, days }) => {
    const r = S.remindedDays(c.id);
    const on = picked.has(c.id);
    const meta = r === 0 ? L.remindedToday : r !== null ? L.remindedAgo(r) : L.since(days || 0);
    return `<li><button class="remind-row" role="checkbox" aria-checked="${on}" data-act="toggle-remind" data-id="${c.id}">
      <span class="box">${on ? icon('check', 18, 3) : ''}</span>
      <span class="info"><span class="name">${esc(nm(c))}</span><span class="meta ${r === 0 ? 'sent' : ''}">${esc(meta)}</span></span>
      <span class="amt num">${money(bal)}</span></button></li>`;
  }).join('');
  const sample = chosen[0] || due[0];
  let btn;
  if (q && ui.remind.idx >= q.length) btn = `<button class="btn success full" data-act="home">${icon('check', 24, 2.6)}${esc(L.allSent)}</button>`;
  else if (q) { const c = S.customer(q[ui.remind.idx]); btn = `<button class="btn whatsapp full" data-act="send-next">${icon('send', 22)}${esc(L.next(nm(c), ui.remind.idx + 1, q.length))}</button>`; }
  else btn = `<button class="btn whatsapp full" data-act="send-start" ${chosen.length ? '' : 'disabled'}>${icon('send', 22)}${esc(L.send(chosen.length))}</button>`;
  return `<div class="sub-top"><button class="back" data-act="home" aria-label="${esc(L.back)}">${icon('back', 26)}</button><h1>${esc(L.remindersTitle)}</h1></div>
    <section class="section" style="padding-top:6px">
      <p class="sub" style="margin:0 4px 12px;color:var(--muted)">${esc(L.remindHint)}</p>
      ${due.length ? `<ul class="card list">${rows}</ul>` : `<div class="card empty">${esc(L.noDue)}</div>`}
      <label class="field"><span>${esc(L.upiId)}</span>
        <input class="input" id="upi" inputmode="email" autocomplete="off" spellcheck="false" placeholder="${esc(L.upiPlaceholder)}" value="${esc(s.shop.upi)}">
        ${s.shop.upi ? '' : `<small>${esc(L.upiMissing)}</small>`}</label>
      ${sample ? `<p class="preview-label">${esc(nm(sample.c))}</p><div class="preview">${esc(reminderText(sample.c, sample.bal))}</div>` : ''}
      <div style="height:150px"></div>
    </section>
    <div class="sticky-foot"><p class="num">${esc(L.selected(chosen.length, money(sum)))}</p>${btn}</div>`;
}

// ---------------------------------------------------------------- reminders
function upiLink(amount) {
  const s = S.get();
  if (!s.shop.upi) return '';
  const q = new URLSearchParams({ pa: s.shop.upi, pn: s.shop.latin || s.shop.name, am: String(amount), cu: 'INR', tn: 'Bolo Khata' });
  return 'upi://pay?' + q.toString();
}
/**
 * The reminder, laid out as an account statement (हिसाब पर्ची): shop, statement number, date, customer,
 * every entry since the account was last clear (items itemised as quantity × rate = amount), the
 * totals and the balance due, in the customer's language. The numbers always add up: any older
 * entries left out are carried as the previous balance.
 */
const STATEMENT_MAX = 10; // the latest entries; older ones become the previous balance, so the message stays readable
// One statement, two outputs: the WhatsApp text below and the PDF (statement-pdf.js).
function buildStatement(c, bal) {
  const s = S.get();
  const cl = c.lang && t(c.lang) ? c.lang : lang();
  const LL = t(cl);
  const shop = cl === 'en' ? s.shop.latin || s.shop.name : s.shop.name;
  const name = cl === 'en' ? c.latin || c.name : c.name;
  const list = s.entries.filter(e => e.cid === c.id).sort((x, y) => x.at - y.at);
  let run = 0, start = 0;
  list.forEach((e, i) => { const before = run; run += e.type === 'credit' ? e.amount : -e.amount; if (before <= 0 && run > 0) start = i; });
  const shown = list.slice(start).slice(-STATEMENT_MAX); // since the balance last went from clear to owing
  const credits = shown.filter(e => e.type === 'credit').reduce((x, e) => x + e.amount, 0);
  const paid = shown.filter(e => e.type === 'payment').reduce((x, e) => x + e.amount, 0);
  const opening = Math.round((bal - credits + paid) * 100) / 100;
  const signed = n => (n < 0 ? '−' : '') + money(n);
  const itemName_ = id => { const it = cat()[id]; return it ? it.name[cl] || it.name.hi : id; };
  const item_ = l => {
    const n = l.id ? itemName_(l.id) : l.newItem ? (cl === 'en' ? l.newItem.latin : l.newItem.name) : '';
    if (l.worth) return LL.worthText(l.worth, n);
    const what = l.qty === null || l.qty === undefined ? n : LL.lineText(fmtQty(l.qty), l.unit ? LL.unit[l.unit] || l.unit : '', n);
    return l.price && l.total !== null && l.total !== undefined && l.qty !== null && l.qty !== undefined
      ? `${what} × ${money(l.price)} = ${money(l.total)}` : what;
  };
  const shopPhone = ((API.session() || {}).user || {}).phone;
  const now = new Date();
  const no = `BK-${String(c.id).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8)}-${String(now.getFullYear()).slice(2)}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`;
  const rows = shown.map(e => ({
    at: e.at, type: e.type, via: e.via, amount: e.amount,
    details: e.type === 'payment' ? [] : e.lines && e.lines.length ? e.lines.map(item_) : (e.items || []).length ? [e.items.map(itemName_).join(', ')] : []
  }));
  return {
    lang: cl, LL, shop, name, no, now, rows, opening, credits, paid, bal, signed, logo: profile().logo, address: profile().address,
    phone: c.phone ? fmtPhone(c.phone) : '', shopPhone: shopPhone ? fmtPhone(shopPhone) : '', upi: s.shop.upi || '',
    dateText: `${shortDate(now.getTime(), cl)} ${now.getFullYear()}`,
    labels: {
      title: LL.billTitle, no: LL.billNo, date: LL.billDate, customer: LL.billCustomer, shopPhone: LL.billShopPhone,
      opening: LL.billOpening, credit: LL.stmtCredit, paid: LL.stmtPaid, totalCredit: LL.billTotalCredit, totalPaid: LL.billTotalPaid,
      due: LL.billDue, pay: LL.billPay, footer: LL.billFooter, colDate: LL.pdfColDate, colDetails: LL.pdfColDetails, note: LL.pdfNote
    }
  };
}
function reminderText(c, bal) {
  const st = buildStatement(c, bal), LL = st.LL, signed = st.signed;
  const rule = '──────────────';
  const out = [
    LL.billGreeting(st.name),
    `*${st.shop}*`,
    `${LL.billTitle} · ${LL.billNo} ${st.no}`,
    `${LL.billDate}: ${st.dateText}`,
    `${LL.billCustomer}: ${st.name}${st.phone ? ` (${st.phone})` : ''}`,
    st.shopPhone ? `${LL.billShopPhone}: ${st.shopPhone}` : '',
    rule,
    st.opening ? `${LL.billOpening}: ${signed(st.opening)}` : ''
  ];
  for (const r of st.rows) {
    const when = shortDate(r.at, st.lang);
    if (r.type === 'payment') { out.push(`${when} · ${LL.stmtPaid}${r.via === 'upi' ? ' (UPI)' : ''} · −${money(r.amount)}`); continue; }
    out.push(`${when} · ${LL.stmtCredit} · ${money(r.amount)}`);
    r.details.forEach(d => out.push(`   ${d}`));
  }
  out.push(rule, `${LL.billTotalCredit}: ${money(st.credits)}`, `${LL.billTotalPaid}: ${money(st.paid)}`, `*${LL.billDue}: ${signed(st.bal)}*`);
  if (st.upi) out.push(`${LL.billPay}: ${st.upi}`, upiLink(st.bal));
  out.push(LL.billFooter);
  return out.filter(Boolean).join('\n');
}

// The same statement as a PDF, shared straight to WhatsApp (or saved where sharing files isn't supported).
let pdfBusy = false;
async function sharePdf(c) {
  if (pdfBusy) return;
  pdfBusy = true;
  const bal = S.balance(c.id);
  const st = buildStatement(c, bal);
  toast(L.pdfMaking);
  try {
    const { statementPdf } = await import('./statement-pdf.js');
    const blob = await statementPdf(st);
    const d = st.now;
    const who = String(c.latin || c.name || 'customer').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'customer';
    const fname = `Bolo-Khata-${who}-${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}.pdf`;
    const file = new File([blob], fname, { type: 'application/pdf' });
    const text = st.LL.pdfShareText(st.name, st.shop, money(bal));
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file], title: fname, text }); }
      catch (e) { if (e && e.name === 'AbortError') return; throw e; }
    } else {
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = fname; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
      toast(L.pdfSaved);
    }
    if (bal > 0) S.markReminded(c.id, bal);
  } catch (e) {
    console.error(e);
    toast(L.pdfFailed, 'warn');
  } finally { pdfBusy = false; }
}

// ---- every 7 days, a prompt to remind everyone who owes and hasn't been reminded in a week
const WEEK = 7 * 86400000;
function weeklyDue() {
  if (Date.now() - (S.get().weeklyAt || 0) < WEEK) return null;
  const list = S.dueList().filter(x => { const d = S.remindedDays(x.c.id); return d === null || d >= 7; });
  return list.length ? list : null;
}
function openWhatsApp(c) {
  const text = reminderText(c, S.balance(c.id));
  let phone = (c.phone || '').replace(/\D/g, '');
  if (phone.length === 10) phone = '91' + phone;
  window.open(`https://wa.me/${phone}?text=${encodeURIComponent(text)}`, '_blank', 'noopener');
  S.markReminded(c.id, S.balance(c.id));
}

// ---------------------------------------------------------------- listening overlay
function showListen() {
  const el = $('#listen');
  el.innerHTML = `<div class="listen-inner">
    <header class="listen-top">
      <p class="status"><span class="rec"></span><span id="l-status">${esc(L.listening)}</span><span class="lang-tag">${esc(LANGS[lang()].label)}</span></p>
      <button class="listen-x" data-act="cancel-listen" aria-label="${esc(L.cancel)}">${icon('close', 22)}</button>
    </header>
    <p class="try">${esc(L.example)}</p>
    <p class="transcript placeholder" id="l-text">“${esc(L.examples[0])}”</p>
    <div class="chips" id="l-chips"></div>
    <div class="stage"><div class="pulse"><i></i><i></i><i></i>
      <button class="mic" data-act="stop-listen" aria-label="${esc(L.tapToStop)}">${icon('mic', 48, 2.2)}</button></div>
      ${bars(7)}</div>
    <p class="hint">${esc(L.tapToStop)}</p>
  </div>`;
  el.classList.remove('hearing');
  el.hidden = false;
  requestAnimationFrame(() => el.classList.add('on'));
}
function hideListen() {
  const el = $('#listen');
  el.classList.remove('on', 'hearing');
  setTimeout(() => { if (!el.classList.contains('on')) el.hidden = true; }, 250);
}
function setTranscript(text) {
  const el = $('#l-text');
  if (!el || !text) return;
  el.classList.remove('placeholder');
  el.textContent = '“' + text + '”';
}
const chipName = p => (p.customer ? nm(p.customer) : p.newName ? (lang() === 'en' ? p.newName.latin : p.newName.name) : p.candidates.length ? firstWord(p.candidates[0]) : '');
function showChips(p) {
  const el = $('#l-chips');
  if (!el) return;
  const chips = [];
  if (p.intent === 'multi') {
    p.entries.forEach(e => chips.push([chipName(e), money(e.amount), e.intent === 'add_payment' ? '#BFE3CF' : '#FFB4A8']));
    el.innerHTML = chips.map(([k, v, c], i) => `<span class="chip" style="animation-delay:${i * 90}ms"><small>${esc(k)}</small><strong style="color:${c}">${esc(v)}</strong></span>`).join('');
    return;
  }
  const who = p.customer ? nm(p.customer) : p.newName ? (lang() === 'en' ? p.newName.latin : p.newName.name) : p.candidates.length ? firstWord(p.candidates[0]) : null;
  if (who) chips.push([L.customer, who, '#fff']);
  if (p.amount !== null) chips.push([L.amount, money(p.amount), p.intent === 'add_payment' ? '#BFE3CF' : '#FFB4A8']);
  if (p.intent === 'add_credit' || p.intent === 'add_payment') chips.push(['', p.intent === 'add_credit' ? L.credit : L.payment, '#fff']);
  el.innerHTML = chips.map(([k, v, c], i) => `<span class="chip" style="animation-delay:${i * 90}ms">${k ? `<small>${esc(k)}</small>` : ''}<strong style="color:${c}">${esc(v)}</strong></span>`).join('');
}

// ---------------------------------------------------------------- stopwatch (?timer)
// For a live race on stage: runs from the mic press to the saved entry.
const race = { on: new URLSearchParams(location.search).has('timer'), t0: 0, tick: null };
function raceEl() {
  let el = document.getElementById('race');
  if (!el) {
    el = document.createElement('div'); el.id = 'race'; el.className = 'race'; el.setAttribute('aria-hidden', 'true');
    document.body.appendChild(el); document.body.classList.add('has-race');
  }
  return el;
}
function raceStart() {
  if (!race.on) return;
  clearInterval(race.tick);
  race.t0 = Date.now();
  const el = raceEl();
  el.classList.remove('done');
  const show = () => { el.textContent = ((Date.now() - race.t0) / 1000).toFixed(1) + 's'; };
  show();
  race.tick = setInterval(show, 100);
}
/** Stop the stopwatch; returns the seconds (one decimal) when it finished an entry. */
function raceStop(saved) {
  if (!race.on || !race.t0) return null;
  clearInterval(race.tick);
  const secs = ((Date.now() - race.t0) / 1000).toFixed(1);
  race.t0 = 0;
  const el = raceEl();
  el.textContent = saved ? secs + 's' : '—';
  el.classList.toggle('done', !!saved);
  return saved ? secs : null;
}

// ---------------------------------------------------------------- main command
let holding = false, downAt = 0;

async function startCommand() {
  if (!V.canListen()) { toast(L.noSpeech, 'warn'); openType(); return; }
  V.stopSpeaking();
  closeSheet(true);
  const my = ++flow.token;
  raceStart();
  showListen();
  const res = await V.listen(lang(), {
    onInterim: setTranscript,
    onSpeech: () => $('#listen').classList.add('hearing')
  });
  if (my !== flow.token) return;
  if (res.error) { hideListen(); return listenError(res.error); }
  return understood(parseBest(res.alternatives, S.get().customers), my, res.alternatives[0]);
}
/** Show what was understood, then act on it: the same for a mic press and for "मुनीम जी, …". */
async function understood(parsed, my, said) {
  setTranscript(parsed.transcript || said);
  const st = $('#l-status'); if (st) st.textContent = L.understood;
  showChips(parsed);
  $('#listen').classList.remove('hearing');
  await wait(parsed.intent === 'unknown' ? 300 : 750);
  if (my !== flow.token) return;
  hideListen();
  handleParsed(parsed, 'voice');
}

function listenError(err) {
  if (err === 'aborted' || err === 'busy') return;
  if (err === 'denied') { toast(L.micDenied, 'warn'); openType(); }
  else if (err === 'network') { toast(L.netErr, 'warn'); openType(); }
  else if (err === 'unsupported') { toast(L.noSpeech, 'warn'); openType(); }
  else { toast(L.heardNothing, 'warn'); say(L.heardNothing); }
}

function cancelListening() { flow.token++; V.stopListening(true); }

const toPending = (p, via) => ({
  type: p.intent === 'add_credit' ? 'credit' : 'payment',
  cid: p.customer ? p.customer.id : null,
  candidates: p.candidates || [],
  newName: p.newName,
  newGuess: p.newGuess || null,
  amount: p.amount,
  items: p.items,
  transcript: p.transcript,
  fixes: p.fixes || [],
  lines: (p.lines || []).map(l => ({ ...l })),
  trace: p.trace || null,
  full: !!p.full,
  heard: p.heard || null,
  picked: p.picked || 0,
  via
});

// ---- "कैसे समझा?": show the working behind an entry
const xrRow = (k, v) => `<div class="xr"><dt>${esc(k)}</dt><dd>${v}</dd></div>`;
function heardRow(x) {
  if (!x.heard || !x.heard.length) return '';
  const alts = x.heard.map((h, i) => `<div class="alt ${i === x.picked ? 'on' : ''}">${i === x.picked ? icon('check', 14, 3) : '<i></i>'}<span>“${esc(h.text)}”</span></div>`).join('');
  return xrRow(x.via === 'voice' ? L.xrayHeard : L.xrayTyped, alts + (x.heard.length > 1 ? `<small>${esc(L.xrayPickedWhy)}</small>` : ''));
}
function xrayRows(x, name) {
  const t = x.trace;
  if (!t) return '';
  const rows = [];
  if (t.name) {
    rows.push(xrRow(L.xrayName, t.name.how === 'new'
      ? `“${esc(t.name.said)}” → ${esc(L.xrayNew)}`
      : `“${esc(t.name.said)}” → <code>${t.name.keys.map(esc).join(' · ')}</code> → <b>${esc(name)}</b><small>${esc(t.name.two ? L.xrayTwo : t.name.how === 'exact' ? L.xrayExact : L.xrayClose)}</small>`));
  }
  if (t.numbers.length) {
    rows.push(xrRow(L.xrayNumbers, t.numbers.map(n => `<div>“${esc(n.said)}” → <b>${n.role === 'qty' ? esc(fmtQty(n.value)) : money(n.value)}</b> <small>${esc(L.xrayRole[n.role])}</small></div>`).join('')));
  }
  if (x.fromBill) rows.push(xrRow(L.xrayAmount, esc(L.xrayBill)));
  if (x.fullClear) rows.push(xrRow(L.xrayAmount, esc(L.xrayFull(money(x.amount)))));
  if (t.items.length) rows.push(xrRow(L.xrayItems, t.items.map(i => `<div>“${esc(i.said)}” → ${esc(i.id ? itemName(i.id) : L.newItem)}</div>`).join('')));
  const words = x.type === 'credit' ? t.signals.credit : t.signals.payment;
  rows.push(xrRow(L.xrayType, words.length
    ? `${words.map(w => `‘${esc(w)}’`).join(', ')} → <b>${esc(x.type === 'credit' ? L.credit : L.payment)}</b>`
    : esc(t.signals.items && x.type === 'credit' ? L.xrayItemsCredit : L.xrayDefault)));
  return rows.join('');
}
const xrayBox = inner => `<div class="xray" id="xray" ${flow.xray ? '' : 'hidden'}><dl>${inner}</dl><p class="xray-foot">${icon('lock', 13)} ${esc(L.xrayFoot)}</p></div>`;
const xrayBtn = () => `<button class="link-btn" data-act="xray" aria-expanded="${!!flow.xray}" aria-controls="xray">${esc(L.xrayBtn)}</button>`;

function handleParsed(p, via) {
  flow.batch = null;
  flow.xray = false;
  switch (p.intent) {
    case 'add_credit':
    case 'add_payment':
      flow.failures = 0;
      flow.pending = toPending(p, via);
      return proceed();
    case 'multi':
      flow.failures = 0;
      flow.batch = { list: p.entries.map(e => ({ ...toPending(e, via), inBatch: true })), transcript: p.transcript, via, heard: p.heard, picked: p.picked || 0 };
      return resolveBatch();
    case 'top_due': flow.failures = 0; return showTop(p.mode);
    case 'upi_received': flow.failures = 0; return handleUpi(p);
    case 'remind_one':
      flow.failures = 0;
      if (p.customer) return showRemindOne(p.customer);
      flow.pending = { purpose: 'remind', candidates: p.candidates, via }; return askChoice();
    case 'set_phone':
      flow.failures = 0;
      flow.pending = { purpose: 'phone', phone: p.phone || null, cid: p.customer ? p.customer.id : null, newName: p.newName, candidates: p.candidates || [], via };
      if (!p.customer && p.candidates.length > 1) return askChoice();
      return askPhone();
    case 'set_lang': flow.failures = 0; return switchLang(p.lang);
    case 'counter':
      flow.failures = 0;
      if (p.mode === 'off') { if (counter.on) return stopCounter(); return say(L.counterOff); }
      return counter.on ? say(L.counterOnSay) : startCounter();
    case 'munim':
      flow.failures = 0;
      if (p.mode === 'off') { if (munim.on) return stopMunim(); return say(L.munimOff); }
      return munim.on ? say(L.munimOnSay) : startMunim();
    case 'stock_in': flow.failures = 0; return stockIn(p);
    case 'stock_out': flow.failures = 0; return stockOut(p);
    case 'stock_set': flow.failures = 0; return stockSet(p);
    case 'cash_sale':
      flow.failures = 0;
      flow.pending = { purpose: 'cash', type: 'credit', lines: p.lines.map(l => ({ ...l })), items: p.items.slice(), amount: p.amount, transcript: p.transcript, via, cid: null, newName: null, candidates: [] };
      return proceed();
    case 'stock_query': flow.failures = 0; return stockQuery(p);
    case 'sales_trend': flow.failures = 0; return openTrends(p.mode.period, true, p.mode.least);
    case 'set_price': flow.failures = 0; return askSetPrice(p.price);
    case 'ask_price': flow.failures = 0; return sayPrice(p.price.id);
    case 'check_balance':
      flow.failures = 0;
      if (p.customer) return showBalance(p.customer);
      if (p.candidates.length > 1) { flow.pending = { purpose: 'view', candidates: p.candidates }; return askChoice(); }
      if (p.newName) { const m = L.notFound(lang() === 'en' ? p.newName.latin : p.newName.name); toast(m, 'warn'); return say(m); }
      break;
    case 'daily_summary': flow.failures = 0; return showSummary();
    case 'send_reminders': flow.failures = 0; return openReminders(true);
    case 'undo': flow.failures = 0; return askUndo();
    default: break;
  }
  flow.failures++;
  if (flow.failures >= 2) {
    flow.failures = 0;
    toast(L.notUnderstood2, 'warn');
    say(L.notUnderstood2);
    openType(p.transcript);
  } else {
    toast(L.notUnderstood, 'warn');
    say(L.notUnderstood);
  }
}

function proceed() {
  const p = flow.pending;
  if (!p) return;
  if (p.inBatch) return resolveBatch();
  if (p.purpose === 'cash') {
    const ask = itemToAsk(p);
    if (ask) return askItemPrice(ask);
    refreshBill(p);
    if (allOutOfStock(p)) return;
    if (p.amount === null || p.amount === undefined) return askAmount();
    return saveCash();
  }
  if (!p.cid && !p.newName) return p.candidates && (p.candidates.length > 1 || (p.candidates.length && p.newGuess)) ? askChoice() : askName();
  // "Sunita ne poora hisaab chukta kar diya": the amount is whatever she owes now
  if (p.full && p.type === 'payment' && (p.amount === null || p.amount === undefined)) {
    const c = p.cid ? S.customer(p.cid) : null;
    const bal = c ? S.balance(c.id) : 0;
    if (bal > 0) { p.amount = bal; p.fullClear = true; }
    else {
      closeSheet(); flow.pending = null;
      const m = c ? L.balanceSay(nm(c), bal, 0) : L.notFound(lang() === 'en' ? p.newName.latin : p.newName.name);
      toast(m, 'warn'); return say(m);
    }
  }
  const ask = itemToAsk(p);
  if (ask) return askItemPrice(ask);
  refreshBill(p);
  if (allOutOfStock(p)) return;
  if (p.amount === null || p.amount === undefined) return askAmount();
  return showConfirm();
}

// ---- items in an entry: price them, learn new ones
/** Work out the bill; with no amount said, the bill is the amount. */
function refreshBill(p, left = {}) {
  if (!p.lines || !p.lines.length) { p.bill = null; p.shorts = []; return; }
  p.shorts = p.type === 'credit' || p.purpose === 'cash' ? capToStock(p.lines, left) : [];
  p.bill = priceLines(p.lines, cat());
  if (p.amount === null || p.amount === undefined || p.fromBill) {
    if (p.bill.complete && p.bill.total > 0) { p.amount = p.bill.total; p.fromBill = true; }
    else if (p.fromBill) { p.amount = null; p.fromBill = false; }
  }
}
/**
 * Never bill more than the shelf holds: "13 Maggi" with 12 in stock becomes 12.
 * `left` carries what earlier lines (or earlier entries in one sentence) took.
 * Returns the lines that were cut, with what was asked and what was there.
 */
function capToStock(lines, left) {
  const st = S.get().stock, c = cat(), shorts = [];
  for (const l of lines) {
    if (!l.id || l.worth || st[l.id] === undefined || !c[l.id] || !c[l.id].unit) continue;
    const it = c[l.id];
    if (!(l.id in left)) left[l.id] = st[l.id];
    l.maxBase = left[l.id];
    const need = baseQty(l, c);
    if (need === null) continue;
    if (need > left[l.id] + 1e-9) {
      if (!l.asked) l.asked = { qty: l.qty === null || l.qty === undefined ? 1 : l.qty, unit: l.unit };
      const per = l.unit ? toBase(it, 1, l.unit) : 1;
      const inUnit = left[l.id] / per;
      if (l.unit && Math.abs(inUnit - Math.round(inUnit)) < 1e-9) l.qty = Math.round(inUnit);
      else { l.qty = left[l.id]; l.unit = null; }
      left[l.id] = 0;
    } else left[l.id] = Math.round((left[l.id] - need) * 1000) / 1000;
    if (l.asked) {
      const askedBase = toBase(it, l.asked.qty, l.asked.unit);
      if (askedBase !== null && askedBase > l.maxBase + 1e-9) shorts.push({ id: l.id, asked: l.asked, avail: l.maxBase });
    }
  }
  return shorts;
}
const shortName = sh => itemName(sh.id);
const askedText = sh => fmtQty(sh.asked.qty) + ' ' + unitName(sh.asked.unit || cat()[sh.id].unit);
const availText = sh => fmtQty(sh.avail) + ' ' + unitName(cat()[sh.id].unit);
const shortSayText = p => (p.shorts && p.shorts.length ? L.shortSay(p.shorts.map(sh => L.shortSayItem(shortName(sh), availText(sh)))) : '');
const shortHTML = p => (p.shorts && p.shorts.length
  ? `<div class="warn short">${icon('alert', 22)}<span><b>${esc(L.shortTitle)}</b><br>${p.shorts.map(sh => esc(L.shortItem(shortName(sh), askedText(sh), availText(sh)))).join('<br>')}<br><small>${esc(L.shortHint)}</small></span></div>` : '');
/** Everything asked for is out of stock: say so and save nothing. */
function allOutOfStock(p) {
  if (!(p.shorts && p.shorts.length && p.bill && p.bill.complete && p.bill.total === 0)) return false;
  closeSheet(); flow.pending = null;
  const m = L.outOfStock(p.shorts.map(shortName));
  toast(m, 'warn'); say(m);
  return true;
}
/** An item the shop hasn't taught yet: ask its price, or learn it from the amount said. */
function itemToAsk(p) {
  const unknown = (p.lines || []).filter(l => !l.id && l.newItem && !l.skip);
  if (!unknown.length) return null;
  if (p.amount !== null && p.amount !== undefined && !p.fromBill) {
    // "Sunita ko 2 packet Bourbon, 60 rupaye": Bourbon is ₹30 a packet
    if (unknown.length === 1 && p.lines.length === 1 && unknown[0].qty) learnItem(unknown[0], p.amount / unknown[0].qty, p);
    return null;
  }
  return unknown[0];
}
function learnItem(line, price, p) {
  price = Math.round(price * 100) / 100;
  const unit = line.unit || 'piece';
  const it = S.addItem({ name: line.newItem.name, latin: line.newItem.latin, unit, price });
  syncCatalog();
  const msg = L.priceSaved(newItemName(line.newItem), price, unitName(unit));
  line.id = it.id; delete line.newItem;
  if (p && p.items && !p.items.includes(it.id)) p.items.push(it.id);
  toast(msg);
}
function askItemPrice(line) {
  const p = flow.pending;
  const name = newItemName(line.newItem);
  const u = unitName(line.unit || 'piece');
  openSheet(`<h2>${esc(L.askItemPrice(name))}</h2>
    <p class="sub">${esc(L.perUnit(u))} · <span class="badge">${esc(L.newItem)}</span></p>
    ${earHTML(L.perUnit(u))}
    <label class="field"><span class="sr-only">${esc(L.amount)}</span>
      <input class="input amount-in num" id="ip" inputmode="decimal" placeholder="₹0" autocomplete="off"></label>
    <div class="actions"><button class="btn secondary" data-act="ip-skip">${esc(L.skip)}</button><button class="btn primary" data-act="ip-go">${esc(L.go)}</button></div>`, 'itemprice');
  flow.itemLine = line;
  const retry = { n: 0 };
  const handler = (alts) => {
    for (const a of alts) { const v = parseAmount(a); if (v) { learnItem(line, v, p); return proceed(); } }
    if (parseYesNo(alts[0]) === 'no' || parseLater(alts[0])) { line.skip = true; return proceed(); }
    if (++retry.n < 2) sayThenListen(L.askItemPriceSay(name, u), handler, L.perUnit(u));
  };
  sayThenListen(L.askItemPriceSay(name, u), handler, L.perUnit(u));
}
function billHTML(p) {
  const b = p.bill;
  if (!b || !b.lines.some(l => l.total !== null)) return '';
  const steppable = !p.inBatch && p.purpose !== 'cash';
  const rows = b.lines.map((l, i) => {
    const src = p.lines[i];
    const it = src && src.id ? cat()[src.id] : null;
    const canStep = steppable && it && it.unit && !src.worth && src.qty !== null && src.qty !== undefined;
    const step = canStep ? stepOf(src, it) : 0;
    const atMax = canStep && src.maxBase !== undefined && toBase(it, src.qty + step, src.unit) > src.maxBase + 1e-9;
    const stepper = canStep ? `<span class="qty-step"><button data-act="qty-dec" data-i="${i}" aria-label="−" ${src.qty - step < 0 ? 'disabled' : ''}>−</button><button data-act="qty-inc" data-i="${i}" aria-label="+" ${atMax ? 'disabled' : ''}>+</button></span>` : '';
    return `<div class="bill-row"><span>${esc(lineText(l))}${l.price && !l.worth && l.total !== null ? ` <small>× ${money(l.price)}</small>` : ''}</span><span class="right-side">${stepper}<span class="num">${l.total !== null ? money(l.total) : '—'}</span></span></div>`;
  }).join('');
  const total = b.complete ? `<div class="bill-row total"><span>${esc(L.billTotal)}</span><span class="num">${money(b.total)}</span></div>` : '';
  const diff = b.complete && !p.fromBill && b.total !== p.amount
    ? `<p class="bill-diff">${esc(L.billDiff(b.total))} <button class="link-btn" data-act="use-bill">${esc(L.useBill(b.total))}</button></p>` : '';
  return `<div class="bill">${rows}${total}</div>${diff}`;
}
const stepOf = (l, it) => ((l.unit || it.unit) === 'kg' || (l.unit || it.unit) === 'l' ? 0.5 : 1);
const itemsSaid = p => (p.bill && p.bill.lines.length ? p.bill.lines.map(lineText) : (p.items || []).map(itemName));
const linesToSave = p => (p.bill ? p.bill.lines.map(({ id, newItem, qty, unit, worth, price, total }) => ({ id: id || null, ...(newItem ? { newItem } : {}), qty, unit, worth, price, total })) : null);

// ---- prices by voice
function askSetPrice(pr) {
  const c = cat();
  const item = pr.id ? c[pr.id] : null;
  let unit, per, name;
  if (item) {
    unit = item.unit || pr.unit || 'piece';
    per = (pr.unit || pr.qty) && item.unit ? unitPrice(item, pr.price, pr.qty, pr.unit) : pr.price;
    if (per === null) per = pr.price;
    name = itemName(pr.id);
  } else {
    unit = pr.unit || 'piece';
    per = pr.qty ? Math.round(pr.price / pr.qty * 100) / 100 : pr.price;
    name = newItemName(pr.newItem);
  }
  flow.pending = { purpose: 'price', id: pr.id || null, newItem: pr.newItem || null, unit, per, name, via: 'voice' };
  showPriceConfirm();
}
function showPriceConfirm() {
  const p = flow.pending;
  openSheet(`<div class="confirm credit">
      <p class="eyebrow">${esc(L.priceList)}</p>
      <div class="who"><div><div class="n">${esc(p.name)}</div>${p.id ? '' : `<span class="badge">${esc(L.newItem)}</span>`}</div></div>
      <div class="amount"><strong class="num">${money(p.per)}</strong><span class="pill payment">${esc(L.perUnit(unitName(p.unit)))}</span></div>
      ${earHTML(L.sayYesNo)}
      <div class="actions"><button class="btn secondary" data-act="confirm-no">${icon('close', 24, 2.4)}${esc(L.no)}</button>
        <button class="btn success" data-act="price-yes">${icon('check', 26, 2.6)}${esc(L.yes)}</button></div></div>`, 'price');
  const handler = (alts) => {
    const yn = parseYesNo(alts[0]) || alts.map(parseYesNo).find(Boolean) || null;
    const v = parseAmount(alts[0]);
    if (yn === 'no' && v) { p.per = v; return showPriceConfirm(); }
    if (yn === 'yes') return savePrice();
    if (yn === 'no') return confirmNo();
  };
  sayThenListen(L.priceAsk(p.name, p.per, unitName(p.unit)), handler, L.sayYesNo);
}
function savePrice() {
  const p = flow.pending;
  if (!p || p.purpose !== 'price') return;
  if (p.id) S.setPrice(p.id, p.per);
  else S.addItem({ name: p.newItem.name, latin: p.newItem.latin, unit: p.unit, price: p.per });
  syncCatalog();
  closeSheet();
  V.chime('ok');
  const msg = L.priceSaved(p.name, p.per, unitName(p.unit));
  toast(msg); say(msg);
}
function sayPrice(id) {
  const it = cat()[id];
  if (!it) return;
  const name = itemName(id);
  const msg = it.price === null || it.price === undefined ? L.noPrice(name) : L.priceSay(name, it.price, unitName(it.unit));
  toast(msg); say(msg);
}
// ---- stock and cash sales
/** " पारले-जी सिर्फ़ 8 पैकेट बचे हैं, ऑर्डर कर लीजिए।" for items this sale took below their low mark. */
function lowWarnText(delta) {
  const c = cat(), st = S.get().stock, items = [], out = [];
  for (const [id, q] of Object.entries(delta || {})) {
    const it = c[id];
    if (!it || st[id] === undefined) continue;
    const la = lowAt(it), before = st[id] + q;
    if (st[id] === 0) out.push(itemName(id));
    else if (st[id] <= la && before > la) items.push(L.lowItem(itemName(id), fmtQty(st[id]), unitName(it.unit)));
  }
  return (out.length ? L.outWarn(out) : '') + (items.length ? L.lowWarn(items) : '');
}
function stockIn(p) {
  const lines = p.lines.map(l => ({ ...l }));
  for (const l of lines) {
    if (!l.id && l.newItem) { const it = S.addItem({ name: l.newItem.name, latin: l.newItem.latin, unit: l.unit || 'piece', price: null }); l.id = it.id; delete l.newItem; }
  }
  syncCatalog();
  const c = cat();
  const delta = stockDelta(lines, c);
  if (!Object.keys(delta).length) { toast(L.notUnderstood, 'warn'); return say(L.notUnderstood); }
  const st0 = S.get().stock;
  rememberStock(S.setStock(Object.fromEntries(Object.entries(delta).map(([id, q]) => [id, (st0[id] || 0) + q]))));
  const st = S.get().stock;
  const msg = L.stockAdded(Object.keys(delta).map(id => L.stockNow(itemName(id), fmtQty(st[id]), unitName(c[id].unit))).join(', '));
  V.chime('ok'); render();
  toast(msg, 'ok', { undo: 'stock', act: 'undo-stock' });
  say(msg);
}
// The counts before the last stock change, so Undo (the button, or saying it) puts them back exactly.
function rememberStock(prev) { flow.lastStock = { prev, at: Date.now() }; }
function undoStock() {
  if (!flow.lastStock) return;
  S.setStock(flow.lastStock.prev); flow.lastStock = null;
  V.chime('undo'); render();
  const m = L.undone(L.stockTitle); toast(m, 'warn'); say(m);
}
const newName_ = l => (l.newItem ? newItemName(l.newItem) : '');
/** "5 मैगी खराब हो गई", "3 पारले जी कम करो": stock goes out without a sale. Never below zero. */
function stockOut(p) {
  const c = cat(), st = S.get().stock;
  const unknown = p.lines.filter(l => !l.id).map(newName_).filter(Boolean);
  const delta = stockDelta(p.lines.filter(l => l.id && c[l.id]), c);
  const ids = Object.keys(delta);
  const untracked = ids.filter(id => st[id] === undefined), live = ids.filter(id => st[id] !== undefined);
  const parts = [];
  if (live.length) {
    const next = {}, short = [];
    for (const id of live) {
      if (delta[id] > st[id] + 1e-9) short.push(L.stockShort(itemName(id), fmtQty(st[id]), unitName(c[id].unit)));
      next[id] = Math.max(0, st[id] - delta[id]);
    }
    const prev = S.setStock(next);
    rememberStock(prev);
    const now = S.get().stock;
    parts.push(L.stockRemoved(live.map(id => L.stockNow(itemName(id), fmtQty(now[id]), unitName(c[id].unit))).join(', ')));
    if (short.length) parts.push(L.stockShortSay(short));
    const w = lowWarnText(Object.fromEntries(live.map(id => [id, prev[id] - now[id]])));
    if (w) parts.push(w.trim());
  }
  if (untracked.length) parts.push(L.notTracked(itemName(untracked[0])));
  if (unknown.length) parts.push(L.unknownItem(unknown[0]));
  if (!parts.length) { toast(L.notUnderstood, 'warn'); return say(L.notUnderstood); }
  V.chime(live.length ? 'ok' : 'err'); render();
  const msg = parts.join(' ');
  toast(msg, live.length ? 'ok' : 'warn', live.length ? { undo: 'stock', act: 'undo-stock' } : {});
  say(msg);
}
/** "पारले जी का स्टॉक 40 है", "मैगी खत्म हो गई": set the count (an item not counted yet starts being counted). */
function stockSet(p) {
  const c = cat(), next = {}, skipped = [];
  for (const l of p.lines) {
    if (!l.id || !c[l.id]) { if (l.newItem) skipped.push(newName_(l)); continue; }
    const q = l.qty === 0 ? 0 : baseQty(l, c);
    if (q === null || q === undefined || Number.isNaN(q)) { skipped.push(itemName(l.id)); continue; }
    next[l.id] = q;
  }
  const ids = Object.keys(next);
  if (!ids.length) {
    const m = skipped.length ? L.unknownItem(skipped[0]) : L.notUnderstood;
    toast(m, 'warn'); return say(m);
  }
  const prev = S.setStock(next);
  rememberStock(prev);
  const now = S.get().stock;
  let msg = L.stockSetMsg(ids.map(id => L.stockNow(itemName(id), fmtQty(now[id]), unitName(c[id].unit))).join(', '));
  const went = Object.fromEntries(ids.filter(id => prev[id] !== undefined && prev[id] > now[id]).map(id => [id, prev[id] - now[id]]));
  const zeroNew = ids.filter(id => prev[id] === undefined && now[id] === 0).map(itemName);
  msg += lowWarnText(went) + (zeroNew.length ? L.outWarn(zeroNew) : '');
  V.chime('ok'); render();
  toast(msg, 'ok', { undo: 'stock', act: 'undo-stock' });
  say(msg);
}
function saveCash() {
  const p = flow.pending;
  closeSheet();
  flow.pending = null;
  const stockOut = S.tracked(stockDelta(p.bill ? p.bill.lines : [], cat()));
  const sale = S.addSale({ lines: linesToSave(p) || [], total: p.amount, stockOut });
  const msg = L.cashSaved(itemsSaid(p).join(', '), p.amount);
  V.chime('ok'); render();
  toast(msg, 'ok', { undo: sale.id, act: 'undo-sale' });
  say(shortSayText(p) + msg + lowWarnText(stockOut));
}
function stockQuery(p) {
  if (!(p.price && p.price.id)) return openStock(true);
  const id = p.price.id, it = cat()[id], st = S.get().stock[id];
  const msg = st === undefined ? L.notTracked(itemName(id)) : L.stockSay(itemName(id), fmtQty(st), unitName(it.unit));
  toast(msg, st === undefined ? 'warn' : 'ok'); say(msg);
}
// ---------------------------------------------------------------- inventory
// A full screen: every item the shop sells, its stock, status, price and unit. Tap a row for its sheet.
const INV_UNITS = ['kg', 'g', 'l', 'ml', 'packet', 'piece', 'dozen', 'bottle', 'bag'];
const invStep = unit => (unit === 'g' || unit === 'ml' ? 100 : 1);
// 'out' at zero, 'low' at or under the shop's low mark, 'ok' above it, 'none' when the item is not tracked.
function invStatus(id, qty, c) {
  if (qty === undefined) return 'none';
  if (qty <= 0) return 'out';
  return qty <= lowAt(c[id]) ? 'low' : 'ok';
}
const invLabel = s => ({ ok: L.invOk, low: L.invLowS, out: L.invOutS, none: L.invNone })[s];
function invRows() {
  const c = cat(), st = S.get().stock, t = ui.inv.tab;
  const needle = (ui.inv.q || '').trim().toLowerCase();
  const rank = { out: 0, low: 1, ok: 2, none: 3 };
  return Object.values(c)
    .filter(it => it.unit)
    .map(it => ({ id: it.id, it, qty: st[it.id], status: invStatus(it.id, st[it.id], c) }))
    .filter(r => t === 'all' || (t === 'low' && r.status === 'low') || (t === 'out' && r.status === 'out') || (t === 'untracked' && r.status === 'none'))
    .filter(r => !needle || itemName(r.id).toLowerCase().includes(needle) || String(r.it.latin || '').toLowerCase().includes(needle))
    .sort((a, b) => rank[a.status] - rank[b.status] || itemName(a.id).localeCompare(itemName(b.id)));
}
function invRowHTML({ id, it, qty, status }) {
  // English names are stored lowercase ("bread"): capitalise Latin only (::first-letter would split a Devanagari letter from its vowel mark)
  const u = unitName(it.unit), tracked = status !== 'none', label = itemName(id).replace(/^[a-z]/, ch => ch.toUpperCase()), name = esc(label);
  // − quantity +: the number sits between the buttons that change it
  const right = tracked
    ? `<div class="invscr-stepper">
        <button data-act="inv-step" data-id="${esc(id)}" data-d="-1" aria-label="− ${name}" ${qty <= 0 ? 'disabled' : ''}>${icon('minus', 18, 2.6)}</button>
        <span class="invscr-qty num" aria-live="polite"><b>${esc(fmtQty(qty))}</b><small>${esc(u)}</small></span>
        <button data-act="inv-step" data-id="${esc(id)}" data-d="1" aria-label="+ ${name}">${icon('plus', 18, 2.6)}</button></div>`
    : `<button class="invscr-track" data-act="inv-track" data-id="${esc(id)}">${icon('plus', 16, 2.6)}${esc(L.invTrackShort)}</button>`;
  return `<li class="invscr-card s-${status}">
    <button class="invscr-card-main" data-act="inv-open" data-id="${esc(id)}">
      <span class="invscr-ava" aria-hidden="true">${esc(initial(label))}</span>
      <span class="invscr-info"><span class="invscr-name">${name}</span>
        <span class="invscr-sub"><span class="invscr-tag">${esc(invLabel(status))}</span><span class="num">${it.price ? esc(money(it.price)) + ' / ' + esc(u) : '—'}</span></span></span>
    </button>
    ${right}
  </li>`;
}
/** The list: on "all", grouped into what to reorder, what is in stock and what is not tracked; on a filter, one group. */
function invListHTML(rows) {
  if (!rows.length) return `<li class="invscr-empty">${icon('box', 30)}<span>${esc(L.invEmpty)}</span></li>`;
  const group = (title, rs, cls = '') => rs.length ? `<li class="invscr-sec ${cls}">${title ? `<h2>${esc(title)}<b class="num">${rs.length}</b></h2>` : ''}<ul class="invscr-group">${rs.map(invRowHTML).join('')}</ul></li>` : '';
  if (ui.inv.tab !== 'all') return group('', rows);
  return group(L.invSecNeed, rows.filter(r => r.status === 'out' || r.status === 'low'), 'need')
    + group(L.invSecOk, rows.filter(r => r.status === 'ok'))
    + group(L.invTabUntracked, rows.filter(r => r.status === 'none'));
}
function viewInventory() {
  ui.inv = ui.inv || { tab: 'all', q: '' };
  return `<section class="invscr">
    <header class="invscr-head"><button class="back" data-act="back" aria-label="${esc(L.back)}">${icon('back', 26)}</button><h1>${esc(L.inventoryTitle)}</h1></header>
    <div class="invscr-hero" id="inv-stats"></div>
    <label class="invscr-bar">${icon('search', 20)}<input id="inv-q" class="invscr-search" type="search" placeholder="${esc(L.invSearch)}" aria-label="${esc(L.invSearch)}" value="${esc(ui.inv.q)}" autocomplete="off" spellcheck="false"></label>
    <div class="invscr-tabs" id="inv-tabs" role="tablist"></div>
    <ul class="invscr-list" id="inv-list"></ul>
    <div class="invscr-foot" id="inv-foot"></div>
  </section>`;
}
/** Redraw the parts of the inventory screen that change: summary, tabs, cards and footer. */
function paintInventory() {
  if (ui.view !== 'inventory') return;
  const c = cat(), st = S.get().stock;
  const ids = Object.keys(st).filter(id => c[id]);
  const n = { ok: 0, low: 0, out: 0 };
  let value = 0;
  for (const id of ids) { const s = invStatus(id, st[id], c); n[s]++; value += st[id] * (c[id].price || 0); }
  const all = Object.values(c).filter(it => it.unit).length;
  $('#inv-stats').innerHTML = `
    <div class="invscr-hero-top"><span class="invscr-eyebrow">${esc(L.invValue)} · ${esc(L.invItems(ids.length))}</span><strong class="invscr-value num">${esc(money(Math.round(value)))}</strong></div>
    <div class="invscr-meter" aria-hidden="true"><i class="ok" style="flex:${n.ok}"></i><i class="low" style="flex:${n.low}"></i><i class="out" style="flex:${n.out}"></i></div>
    <div class="invscr-counts">
      <span class="ok"><b class="num">${n.ok}</b>${esc(L.invOk)}</span>
      <span class="low"><b class="num">${n.low}</b>${esc(L.invLow)}</span>
      <span class="out"><b class="num">${n.out}</b>${esc(L.invOut)}</span>
      <span class="none"><b class="num">${all - ids.length}</b>${esc(L.invNone)}</span>
    </div>`;
  const tabs = [['all', L.invTabAll, all], ['low', L.invTabLow, n.low], ['out', L.invTabOut, n.out], ['untracked', L.invTabUntracked, all - ids.length]];
  $('#inv-tabs').innerHTML = tabs.map(([k, label, count]) => `<button role="tab" class="invscr-tab ${ui.inv.tab === k ? 'on' : ''}" aria-selected="${ui.inv.tab === k}" data-act="inv-tab" data-tab="${k}">${esc(label)}<b class="num">${count}</b></button>`).join('');
  const rows = invRows();
  $('#inv-list').innerHTML = invListHTML(rows);
  $('#inv-foot').innerHTML = `<button class="invscr-add" data-act="inv-new">${icon('plus', 20, 2.6)}${esc(L.invNew)}</button>`
    + (n.low + n.out ? `<button class="invscr-order" data-act="send-order" aria-label="${esc(L.orderBtn)}">${icon('send', 20)}${esc(L.invOrder)}<b class="num">${n.low + n.out}</b></button>` : '');
}
function finishInv(msg = L.invSaved) { closeSheet(); paintInventory(); toast(msg); }
function openInventory(spoken = false) {
  closeSheet();
  ui.inv = ui.inv || { tab: 'all', q: '' };
  go('inventory');
  if (spoken) {
    const c = cat(), low = lowStock(S.get().stock, c);
    const out = low.filter(x => x.qty === 0).map(x => itemName(x.id));
    const few = low.filter(x => x.qty > 0).map(x => L.lowItem(itemName(x.id), fmtQty(x.qty), unitName(c[x.id].unit)));
    say(low.length ? ((out.length ? L.outWarn(out) : '') + (few.length ? L.lowWarn(few) : '')).trim() : L.allStocked);
  }
}
// Kept for the voice path ("stock kitna hai"): same screen.
function openStock(spoken) { openInventory(spoken); }
function openItemSheet(id) {
  const it = cat()[id];
  if (!it) return;
  const st = S.get().stock[id], tracked = st !== undefined, u = unitName(it.unit), status = invStatus(id, st, cat());
  ui.inv.sheetId = id;
  openSheet(`<h2>${esc(itemName(id))}</h2>
    <p class="invscr-chip s-${status}">${esc(invLabel(status))}${tracked ? ` · <b class="num">${esc(fmtQty(st))}</b> ${esc(u)}` : ''}</p>
    <div class="invscr-form">
    ${tracked ? `<label class="field"><span>${esc(L.invSetQty)} · ${esc(u)}</span><span class="invscr-row-in"><input id="inv-qty" class="input num" inputmode="decimal" value="${esc(fmtQty(st))}"><button class="btn primary" data-act="inv-set-qty">${esc(L.invSave)}</button></span></label>
      <label class="field"><span>${esc(L.invAddQty)} · ${esc(u)}</span><span class="invscr-row-in"><input id="inv-add" class="input num" inputmode="decimal" placeholder="0"><button class="btn secondary" data-act="inv-add-qty">${icon('plus', 18, 2.6)}${esc(L.invAdd)}</button></span></label>`
      : `<div class="actions one"><button class="btn primary full" data-act="inv-track-sheet">${icon('plus', 20, 2.6)}${esc(L.invTrack)}</button></div>`}
    <label class="field"><span>${esc(L.invPriceLabel)}</span><span class="invscr-row-in"><input id="inv-price" class="input num" inputmode="decimal" value="${it.price === null || it.price === undefined ? '' : esc(it.price)}" placeholder="₹"><button class="btn secondary" data-act="inv-save-price">${esc(L.invSave)}</button></span></label>
    </div>
    ${tracked ? `<button class="link-btn invscr-untrack" data-act="inv-untrack">${esc(L.invUntrack)}</button>` : ''}`, 'inv');
}
function openNewItemSheet() {
  ui.inv = ui.inv || { tab: 'all', q: '' };
  ui.inv.newUnit = 'kg';
  openSheet(`<h2>${esc(L.invNewTitle)}</h2>
    <div class="field"><span>${esc(L.invName)}</span><input id="inv-nm" class="input" autocomplete="off" autocapitalize="words"></div>
    <div class="field"><span>${esc(L.invUnit)}</span><div class="invscr-units" role="group">${INV_UNITS.map(u => `<button aria-pressed="${u === 'kg'}" data-act="inv-unit" data-unit="${u}">${esc(L.unit[u] || u)}</button>`).join('')}</div></div>
    <div class="field"><span>${esc(L.invPriceLabel)}</span><input id="inv-np" class="input num" inputmode="decimal" placeholder="₹"></div>
    <div class="field"><span>${esc(L.invOpening)}</span><input id="inv-no" class="input num" inputmode="decimal" placeholder="0"></div>
    <div class="actions one"><button class="btn primary full" data-act="inv-new-save">${esc(L.invCreate)}</button></div>`, 'inv');
  setTimeout(() => { const i = $('#inv-nm'); if (i) i.focus(); }, 340);
}
const invActions = {
  'inv-tab': el => { ui.inv.tab = el.dataset.tab; paintInventory(); },
  'inv-step': el => {
    const id = el.dataset.id, it = cat()[id];
    if (!it) return;
    S.setStock(id, (S.get().stock[id] || 0) + Number(el.dataset.d) * invStep(it.unit));
    paintInventory();
  },
  'inv-open': el => openItemSheet(el.dataset.id),
  'inv-track': el => { S.setStock(el.dataset.id, 0); paintInventory(); toast(L.invSaved); },
  'inv-new': () => openNewItemSheet(),
  'inv-track-sheet': () => { S.setStock(ui.inv.sheetId, 0); finishInv(); },
  'inv-set-qty': () => {
    const inp = $('#inv-qty'), v = parseFloat(inp.value);
    if (isNaN(v) || v < 0) return inp.focus();
    S.setStock(ui.inv.sheetId, v);
    finishInv();
  },
  'inv-add-qty': () => {
    const inp = $('#inv-add'), v = parseFloat(inp.value);
    if (!(v > 0)) return inp.focus();
    const id = ui.inv.sheetId;
    S.setStock(id, (S.get().stock[id] || 0) + v);
    finishInv();
  },
  'inv-save-price': () => {
    const inp = $('#inv-price'), v = parseFloat(inp.value);
    if (isNaN(v) || v < 0) return inp.focus();
    S.setPrice(ui.inv.sheetId, v);
    syncCatalog();
    finishInv();
  },
  'inv-untrack': () => { S.untrackStock(ui.inv.sheetId); finishInv(); },
  'inv-unit': el => {
    ui.inv.newUnit = el.dataset.unit;
    document.querySelectorAll('[data-act="inv-unit"]').forEach(b => b.setAttribute('aria-pressed', b === el));
  },
  'inv-new-save': () => {
    const nm = $('#inv-nm'), np = $('#inv-np'), no = $('#inv-no');
    const name = nm.value.trim();
    if (!name) return nm.focus();
    const pRaw = np.value.trim(), price = pRaw === '' ? null : parseFloat(pRaw);
    if (price !== null && (isNaN(price) || price < 0)) return np.focus();
    const oRaw = no.value.trim(), opening = oRaw === '' ? 0 : parseFloat(oRaw);
    if (isNaN(opening) || opening < 0) return no.focus();
    const it = S.addItem({ name, unit: ui.inv.newUnit || 'kg', price });
    S.setStock(it.id, opening);
    syncCatalog();
    finishInv();
  },
};
document.addEventListener('input', ev => {
  if (ev.target && ev.target.id === 'inv-q') { ui.inv.q = ev.target.value; paintInventory(); }
});

function sendOrder() {
  const c = cat(), s = S.get();
  const lines = lowStock(s.stock, c).map(x => `${itemName(x.id)}: ${fmtQty(Math.max(Math.ceil(x.lowAt * 3 - x.qty), x.lowAt))} ${unitName(c[x.id].unit)}`);
  const shop = lang() === 'en' ? s.shop.latin || s.shop.name : s.shop.name;
  window.open(`https://wa.me/?text=${encodeURIComponent(L.orderMsg(shop, lines))}`, '_blank', 'noopener');
}

// ---- sales trends: today, 7 days, 30 days
function trendSay(tr, least) {
  const c = cat();
  if (!tr.top.length) return L.noSales;
  const pw = L.periodWord[tr.period];
  if (least) return L.leastSay(pw, tr.slow.map(x => itemName(x.id)));
  const a = tr.top[0];
  return L.trendTopSay(pw, itemName(a.id), fmtQty(a.qty), unitName(c[a.id].unit), a.total)
    + (tr.top.length > 1 ? L.thenSay(tr.top.slice(1, 3).map(x => itemName(x.id))) : '') + L.salesSay(tr.sales, tr.change);
}
function openTrends(period = 'week', spoken = false, least = false) {
  const s = S.get(), c = cat();
  const tr = trends({ entries: s.entries, sales: s.sales, catalog: c, stock: s.stock }, period);
  const tabs = ['day', 'week', 'month'].map(k => `<button aria-pressed="${k === period}" data-act="trend-period" data-p="${k}">${esc(L.period[k])}</button>`).join('');
  const itemRow = (x, i) => `<li class="rank-row"><span class="no">${i + 1}</span><span class="info"><span class="name">${esc(itemName(x.id))}</span>
      <span class="meta">${x.qty ? esc(fmtQty(x.qty) + ' ' + unitName(c[x.id].unit)) : esc(L.notSold)}</span></span><span class="amt num">${money(x.total)}</span></li>`;
  const custRow = (x, i) => { const cu = S.customer(x.cid); return cu ? `<li class="rank-row"><span class="no">${i + 1}</span><span class="info"><span class="name">${esc(nm(cu))}</span></span><span class="amt num">${money(x.credit)}</span></li>` : ''; };
  openSheet(`<h2>${esc(L.trendsBtn)}</h2>
    <div class="seg three" role="group" style="margin-top:10px">${tabs}</div>
    <div class="trend-head"><span class="label">${esc(L.salesTotal)}</span><strong class="num">${money(tr.sales)}</strong>
      ${tr.change !== null ? `<span class="chg ${tr.change >= 0 ? 'up' : 'down'}">${esc(L.vsPrev(tr.change))}</span>` : ''}</div>
    <div class="trend-split"><span>${esc(L.cashLbl)}<b class="num">${money(tr.cash)}</b></span><span>${esc(L.creditLbl)}<b class="num">${money(tr.credit)}</b></span><span>${esc(L.paidLbl)}<b class="num">${money(tr.paid)}</b></span></div>
    ${tr.top.length ? `<h3 class="trend-h">${esc(L.topItems)}</h3><ul class="rank">${tr.top.slice(0, 5).map(itemRow).join('')}</ul>` : `<p class="sub">${esc(L.noSales)}</p>`}
    ${tr.slow.length ? `<h3 class="trend-h">${esc(L.slowItems)}</h3><ul class="rank slow">${tr.slow.map(itemRow).join('')}</ul>` : ''}
    ${tr.customers.length ? `<h3 class="trend-h">${esc(L.topCustomers)}</h3><ul class="rank">${tr.customers.slice(0, 3).map(custRow).join('')}</ul>` : ''}`, 'trends');
  if (spoken) say(trendSay(tr, least));
}

// ---- − / + on a bill line
function changeQty(i, dir) {
  const p = flow.pending;
  const l = p && p.lines && p.lines[i];
  if (!l) return;
  const it = cat()[l.id];
  const before = { qty: l.qty, unit: l.unit, amount: p.amount, fromBill: p.fromBill };
  l.qty = Math.max(0, Math.round((l.qty + dir * stepOf(l, it)) * 100) / 100);
  if (dir > 0 && l.maxBase !== undefined && toBase(it, l.qty, l.unit) > l.maxBase + 1e-9) { l.qty = before.qty; return; }
  cancelListening(); V.stopSpeaking();
  refreshBill(p);
  // never leave a bill at ₹0
  if (p.bill && p.bill.complete && p.bill.total === 0) { Object.assign(l, { qty: before.qty, unit: before.unit }); p.amount = before.amount; p.fromBill = before.fromBill; refreshBill(p); return; }
  p.bigAsked = false; p.bigOk = false; p.quiet = true;
  showConfirm();
}

// ---- remind one person, phone numbers and language by voice
const fmtPhone = ph => (ph && ph.length === 10 ? ph.slice(0, 5) + ' ' + ph.slice(5) : ph || '');
const spokenPhone = ph => ph.slice(0, 5).split('').join(' ') + ', ' + ph.slice(5).split('').join(' ');
function showRemindOne(c) {
  const bal = S.balance(c.id);
  if (bal <= 0) { const m = L.balanceSay(nm(c), bal, 0); toast(m); return say(m); }
  openSheet(`<h2>${esc(L.remindOneTitle(nm(c)))}</h2>
    <p class="preview-label">${esc(nm(c))}${c.phone ? ' · ' + esc(fmtPhone(c.phone)) : ''}</p>
    <div class="preview">${esc(reminderText(c, bal))}</div>
    ${c.phone ? '' : `<p class="sub" style="margin-top:10px">${esc(L.noPhone(firstWord(c)))}</p>`}
    <div class="actions one"><button class="btn whatsapp full" data-act="remind-one" data-id="${c.id}">${icon('send', 22)}${esc(L.remindSingle)}</button></div>
    <div class="actions one"><button class="btn secondary full pdf-btn" data-act="share-pdf" data-id="${c.id}">${icon('file', 20)}${esc(L.pdfBtn)}</button></div>`, 'remind');
  say(L.remindOneSay(nm(c), bal));
}
function askPhone() {
  const p = flow.pending;
  const c = p.cid ? S.customer(p.cid) : null;
  const name = c ? nm(c) : p.newName ? (lang() === 'en' ? p.newName.latin : p.newName.name) : '';
  if (!p.phone) {
    if (c && c.phone) { const m = L.phoneSay(name, fmtPhone(c.phone)); toast(m); closeSheet(); return say(L.phoneSay(name, spokenPhone(c.phone))); }
    const m = L.phoneAgain(firstWord(c) || name); toast(m, 'warn'); closeSheet(); return say(m);
  }
  openSheet(`<div class="confirm payment">
      <p class="eyebrow">${esc(L.phoneTitle)}</p>
      <div class="who">${c ? avatar(c) : `<span class="avatar new" aria-hidden="true">${esc(initial(name))}</span>`}
        <div><div class="n">${esc(name)}</div>${c ? '' : `<span class="badge">${esc(L.newCustomer)}</span>`}</div></div>
      <div class="amount"><strong class="num phone-num">${esc(fmtPhone(p.phone))}</strong></div>
      ${earHTML(L.sayYesNo)}
      <div class="actions"><button class="btn secondary" data-act="confirm-no">${icon('close', 24, 2.4)}${esc(L.no)}</button>
        <button class="btn success" data-act="phone-yes">${icon('check', 26, 2.6)}${esc(L.yes)}</button></div></div>`, 'phone');
  const handler = (alts) => {
    const yn = parseYesNo(alts[0]) || alts.map(parseYesNo).find(Boolean) || null;
    if (yn === 'yes') return savePhone();
    if (yn === 'no') return confirmNo();
  };
  sayThenListen(L.phoneAsk(name, spokenPhone(p.phone)), handler, L.sayYesNo);
}
function savePhone() {
  const p = flow.pending;
  if (!p || p.purpose !== 'phone' || !p.phone) return;
  let c = p.cid ? S.customer(p.cid) : null;
  if (!c) c = S.addCustomer(p.newName, lang());
  S.setPhone(c.id, p.phone);
  closeSheet();
  V.chime('ok');
  go('customer', c.id);
  const m = L.phoneSaved(nm(c)); toast(m); say(m);
}
function switchLang(to) {
  if (!LANGS[to]) return;
  S.setPref('lang', to);
  L = t(to);
  closeSheet();
  render();
  toast(L.langNow); say(L.langNow);
}


// ---------------------------------------------------------------- login, backup and the customer's view
const role = () => { const s = API.session(); return s && s.user ? s.user.role : null; };
const DIRTY = 'bolokhata.dirty';
const sync = { busy: false, again: false, timer: null, status: localStorage.getItem(DIRTY) ? 'pending' : 'ok' };
function setSyncStatus(st) {
  sync.status = st;
  const el = $('#sync-chip');
  if (el) { el.textContent = L.sync[st]; el.className = 'sync-chip ' + st; }
}
// Every change on the phone is backed up a moment later; offline, it waits and retries.
S.onChange(() => {
  if (role() !== 'shopkeeper' || API.session().user.local) return;
  localStorage.setItem(DIRTY, String(Date.now()) + Math.random()); // a new mark for every change
  setSyncStatus('pending');
  clearTimeout(sync.timer);
  sync.timer = setTimeout(pushNow, 1500);
});
async function pushNow() {
  const sess = API.session();
  if (role() !== 'shopkeeper' || API.expired(sess) || !localStorage.getItem(DIRTY) || sess.user.local) return;
  if (!sess.shop || S.get().shopId !== sess.shop.id) return; // never upload one shop's ledger into another's account
  if (sync.busy) { sync.again = true; return; }
  sync.busy = true;
  setSyncStatus('syncing');
  // The mark stays until the server has the copy, so closing the app mid-upload loses nothing.
  const mark = localStorage.getItem(DIRTY);
  try {
    await API.call('PUT', '/shop/sync', { state: S.get() });
    if (localStorage.getItem(DIRTY) === mark) localStorage.removeItem(DIRTY); // a change made during the upload keeps its own mark
    setSyncStatus(localStorage.getItem(DIRTY) ? 'pending' : 'ok');
  } catch (e) {
    setSyncStatus(e.status === 0 ? 'offline' : 'pending');
  } finally {
    sync.busy = false;
    if (sync.again) { sync.again = false; pushNow(); }
  }
}
if (typeof window !== 'undefined') {
  window.addEventListener('online', pushNow);
  setInterval(() => { if (localStorage.getItem(DIRTY)) pushNow(); }, 30000);
}

// "The shop is online": while the owner is logged in with the app open, it checks in once a minute,
// and customers see a green dot next to the shop's name (red when it hasn't checked in for 3 minutes, or after logout).
let lastPing = 0;
async function pingShop(force) {
  const sess = API.session();
  if (role() !== 'shopkeeper' || !sess || API.expired(sess) || sess.user.local || !navigator.onLine) return;
  if (!force && Date.now() - lastPing < 50000) return;
  lastPing = Date.now();
  try { await API.call('POST', '/shop/ping'); } catch (e) { lastPing = 0; }
}
// A customer's list of shops refreshes once a minute, so the dots stay current.
function refreshPortal() {
  if (role() !== 'customer' || !ui.portal || ui.portal.loading || document.hidden || !navigator.onLine) return;
  if (ui.portal.open) {
    const id = ui.portal.open;
    API.call('GET', `/me/shops/${encodeURIComponent(id)}`).then(d => { if (ui.portal && ui.portal.open === id) { ui.portal.detail = d; render(); } }, () => {});
  } else if (ui.portal.shops) loadPortal();
}
if (typeof window !== 'undefined') {
  setInterval(() => { pingShop(); refreshPortal(); }, 60000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { pingShop(true); refreshPortal(); } });
  window.addEventListener('online', () => pingShop(true));
}

/** After a shopkeeper logs in: bring this phone's ledger in line with the server's copy. */
async function loadShop(sess) {
  pingShop(true);
  ui.loading = true;
  try {
    const local = S.get();
    if (local.shopId === sess.shop.id && localStorage.getItem(DIRTY)) {
      await pushNow(); // this phone has changes the server hasn't seen: send them
    } else {
      const { state } = await API.call('GET', '/shop/sync');
      if (state.customers.length || state.entries.length || state.sales.length) S.replaceState(state, sess.shop.id);
      else S.blankState(sess.shop, sess.shop.id); // a brand-new shop starts empty
      localStorage.removeItem(DIRTY);
      setSyncStatus('ok');
    }
  } finally { ui.loading = false; }
  syncCatalog();
  loadProfile(sess);
  ui.hist = []; ui.view = 'home';
}

// ---------------------------------------------------------------- the shop's profile
// Logo, shop-front photo, address and map. Kept on the phone (so it shows offline)
// and on the server (so the shop's customers see it in their app).
const PROFILE = 'bolokhata.profile';
const blankProfile = () => ({ shopId: null, address: '', lat: null, lng: null, logo: null, photo: null, dirty: false });
function profile() {
  try {
    const p = JSON.parse(localStorage.getItem(PROFILE) || 'null');
    const sess = API.session();
    if (p && sess && sess.shop && p.shopId === sess.shop.id) return { ...blankProfile(), ...p };
  } catch (e) { /* fall through */ }
  return blankProfile();
}
function saveProfile(p) {
  const sess = API.session();
  try { localStorage.setItem(PROFILE, JSON.stringify({ ...p, shopId: sess && sess.shop ? sess.shop.id : null })); }
  catch (e) { toast(L.pfTooBig, 'warn'); return false; } // the phone's storage is full
  return true;
}
async function loadProfile(sess) {
  if (!sess || !sess.shop || sess.user.local) return;
  const mine = profile();
  if (mine.dirty) return pushProfile();
  try {
    const r = await API.call('GET', '/shop/profile');
    saveProfile({ address: r.address, lat: r.lat, lng: r.lng, logo: r.logo, photo: r.photo, dirty: false });
    if (!flow.sheet) render();
  } catch (e) { /* offline: what the phone has is shown */ }
}
let profilePushing = false;
async function pushProfile() {
  const p = profile(), sess = API.session();
  if (!p.dirty || profilePushing || !sess || sess.user.local || role() !== 'shopkeeper') return false;
  profilePushing = true;
  try {
    await API.call('PUT', '/shop/profile', { address: p.address, lat: p.lat, lng: p.lng, logo: p.logo, photo: p.photo });
    saveProfile({ ...profile(), dirty: false });
    return true;
  } catch (e) { return false; } finally { profilePushing = false; }
}
window.addEventListener('online', () => { pushProfile(); });

let faviconNow = null;
function setFavicon(url) {
  const want = url || 'icon.svg';
  if (want === faviconNow) return;
  faviconNow = want;
  const link = document.querySelector('link[rel="icon"]');
  if (link) { link.href = want; link.type = url ? 'image/jpeg' : 'image/svg+xml'; }
}
const shopLogo = (size = 24) => {
  const p = profile();
  return p.logo ? `<img class="logo shop-logo" src="${esc(p.logo)}" alt="">` : `<span class="logo">${icon('mic', size, 2.2)}</span>`;
};
const mapEmbed = (lat, lng) => {
  const d = 0.004;
  return `https://www.openstreetmap.org/export/embed.html?bbox=${lng - d}%2C${lat - d * 0.6}%2C${lng + d}%2C${lat + d * 0.6}&layer=mapnik&marker=${lat}%2C${lng}`;
};
const mapLink = (lat, lng, address) => (lat !== null && lat !== undefined
  ? `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`
  : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address || '')}`);
function mapCard(lat, lng, address, title) {
  const has = lat !== null && lat !== undefined;
  if (!has && !address) return '';
  return `<div class="map-card">
      ${has ? `<iframe class="map" src="${esc(mapEmbed(lat, lng))}" title="${esc(title || L.pfMap)}" loading="lazy"></iframe>` : ''}
      ${address ? `<p class="addr">${esc(address)}</p>` : ''}
      <a class="btn secondary full" href="${esc(mapLink(lat, lng, address))}" target="_blank" rel="noopener">${icon('send', 20)}${esc(L.pfDirections)}</a>
    </div>`;
}

function openProfile() {
  closeSheet();
  const p = profile();
  ui.pf = { address: p.address, lat: p.lat, lng: p.lng, logo: p.logo, photo: p.photo, locating: false };
  go('profile');
}
function viewProfile() {
  const d = ui.pf || profile();
  const s = S.get();
  const user = (API.session() || {}).user || {};
  const name = lang() === 'en' ? s.shop.latin || s.shop.name : s.shop.name;
  const has = d.lat !== null && d.lat !== undefined;
  const phone = String(user.phone || '').replace(/^(\d{5})(\d{5})$/, '$1 $2');
  // What the shop's customers see, and how much of it is filled in.
  const checks = [
    [L.pfChkLogo, !!d.logo], [L.pfChkPhoto, !!d.photo], [L.pfChkAddr, !!String(d.address || '').trim()],
    [L.pfChkMap, has], [L.pfChkUpi, !!s.shop.upi],
  ];
  const done = checks.filter(c => c[1]).length;
  const due = s.customers.reduce((a, c) => a + Math.max(0, S.balance(c.id)), 0);
  const pct = Math.round((done / checks.length) * 100);
  return `<div class="sub-top"><button class="back" data-act="home" aria-label="${esc(L.back)}">${icon('back', 26)}</button><h1>${esc(L.profileTitle)}</h1></div>
    <section class="profile pf-screen">
      <div class="pf-hero">
        <span class="pf-hero-av" aria-hidden="true">${d.logo ? `<img src="${esc(d.logo)}" alt="">` : esc(initial(name))}</span>
        <div class="pf-hero-txt">
          <b>${esc(name)}</b>
          <span>${esc(user.name || '')}${user.name ? ' · ' : ''}${esc(L.pfOwnerRole)}</span>
          <span id="sync-chip" class="sync-chip ${sync.status}">${esc(user.local ? L.syncLocal : L.sync[sync.status])}</span>
        </div>
      </div>

      <div class="pf-setup card">
        <div class="pf-setup-top"><b>${esc(L.pfSetupTitle)}</b><span class="num">${esc(L.pfProgress(done, checks.length))}</span></div>
        <div class="pf-meter" aria-hidden="true"><i style="width:${pct}%"></i></div>
        <div class="pf-chips">${checks.map(([label, ok]) => `<span class="pf-chip ${ok ? 'ok' : ''}">${ok ? icon('check', 14) : ''}${esc(label)}</span>`).join('')}</div>
      </div>

      <h2 class="pf-head">${esc(L.pfAtGlance)}</h2>
      <div class="pf-stats">
        <div class="pf-stat"><b class="num">${s.customers.length}</b><span>${esc(L.pfCustomers)}</span></div>
        <div class="pf-stat"><b class="num">${esc(money(due))}</b><span>${esc(L.pfDue)}</span></div>
        <div class="pf-stat"><b class="num">${Object.keys(s.stock).length}</b><span>${esc(L.pfItems)}</span></div>
      </div>

      <h2 class="pf-head">${esc(L.pfKirana)}</h2>
      <div class="pf-photo card">
        ${d.photo ? `<img src="${esc(d.photo)}" alt="${esc(L.pfPhoto)}">` : `<label class="pf-empty" for="pf-photo">${icon('file', 28)}<span>${esc(L.pfAddPhoto)}</span></label>`}
        <div class="pf-photo-acts"><label class="btn secondary" for="pf-photo">${esc(d.photo ? L.pfChangePhoto : L.pfAddPhotoShort)}</label>
          ${d.photo ? `<button class="link-btn" data-act="pf-clear" data-what="photo">${esc(L.pfRemove)}</button>` : ''}</div>
        <input type="file" id="pf-photo" accept="image/*" hidden>
      </div>
      <div class="pf-logo card">
        ${d.logo ? `<img class="pf-logo-img" src="${esc(d.logo)}" alt="${esc(L.pfLogo)}">` : `<span class="pf-logo-img empty" aria-hidden="true">${esc(initial(name))}</span>`}
        <div class="pf-logo-txt"><b>${esc(name)}</b><span>${esc(L.pfLogoHint)}</span>
          <div class="row-acts"><label class="btn secondary small" for="pf-logo">${esc(d.logo ? L.pfChange : L.pfAddLogo)}</label>
          ${d.logo ? `<button class="link-btn" data-act="pf-clear" data-what="logo">${esc(L.pfRemove)}</button>` : ''}</div></div>
        <input type="file" id="pf-logo" accept="image/*" hidden>
      </div>
      <div class="set-group">
        <div class="set-row"><div class="set-txt"><small>${esc(L.shopName)}</small><b>${esc(s.shop.name || '—')}</b></div></div>
        <div class="set-row"><div class="set-txt"><small>${esc(L.upiId)}</small><b>${esc(s.shop.upi || '—')}</b></div></div>
        <button class="set-row set-link" data-act="settings"><span class="set-ic">${icon('gear', 22)}</span><span class="set-txt"><b>${esc(L.pfOpenSettings)}</b><small>${esc(L.pfNameInSettings)}</small></span></button>
      </div>
      <label class="field"><span>${esc(L.pfAddress)}</span><textarea class="input" id="pf-addr" rows="3" maxlength="300" placeholder="${esc(L.pfAddressPh)}">${esc(d.address || '')}</textarea></label>
      <div class="field"><span>${esc(L.pfMap)}</span>
        <button class="btn secondary full" data-act="pf-locate" ${d.locating ? 'disabled' : ''}>${icon('down', 20)}${esc(d.locating ? L.pfLocating : has ? L.pfRelocate : L.pfLocate)}</button>
        ${has ? `<iframe class="map" src="${esc(mapEmbed(d.lat, d.lng))}" title="${esc(L.pfMap)}" loading="lazy"></iframe>
          <div class="row-acts"><a class="link-btn" href="${esc(mapLink(d.lat, d.lng))}" target="_blank" rel="noopener">${esc(L.pfMapOpen)}</a>
          <button class="link-btn" data-act="pf-clear" data-what="location">${esc(L.pfRemoveLoc)}</button></div>` : ''}
      </div>
      <p class="fineprint">${esc(L.pfHint)}</p>

      <h2 class="pf-head">${esc(L.pfAccount)}</h2>
      <div class="set-group">
        <div class="set-row"><div class="set-txt"><small>${esc(L.pfOwnerName)}</small><b>${esc(user.name || '—')}</b></div></div>
        <div class="set-row"><div class="set-txt"><small>${esc(L.pfPhone)}</small><b class="num">${esc(phone || '—')}</b></div></div>
        <button class="set-row set-link" data-act="change-pin"><span class="set-ic">${icon('lock', 22)}</span><span class="set-txt"><b>${esc(L.pfChangePin)}</b></span></button>
      </div>

      <div class="actions one"><button class="btn primary full" data-act="pf-save">${esc(L.save)}</button></div>
    </section>`;
}
async function profileImage(input) {
  const file = input.files && input.files[0];
  if (!file || !ui.pf) return;
  const logo = input.id === 'pf-logo';
  try {
    ui.pf[logo ? 'logo' : 'photo'] = await shrinkImage(file, logo ? { square: true, size: 256, limit: 100 * 1024 } : { max: 1280, quality: 0.75, limit: 600 * 1024 });
  } catch (e) { toast(L.pfImgErr, 'warn'); }
  ui.pf.address = ($('#pf-addr') || {}).value ?? ui.pf.address;
  render();
}
function profileLocate() {
  if (!navigator.geolocation) { toast(L.pfNoLocation, 'warn'); return; }
  ui.pf.address = ($('#pf-addr') || {}).value ?? ui.pf.address;
  ui.pf.locating = true; render();
  navigator.geolocation.getCurrentPosition(pos => {
    ui.pf.lat = Math.round(pos.coords.latitude * 1e6) / 1e6; ui.pf.lng = Math.round(pos.coords.longitude * 1e6) / 1e6;
    ui.pf.locating = false; render(); toast(L.pfLocated);
  }, () => { ui.pf.locating = false; render(); toast(L.pfNoLocation, 'warn'); }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 });
}
async function profileSave() {
  const d = ui.pf;
  d.address = (($('#pf-addr') || {}).value || '').trim();
  if (!saveProfile({ address: d.address, lat: d.lat, lng: d.lng, logo: d.logo, photo: d.photo, dirty: true })) return;
  const sess = API.session();
  const sent = sess && sess.user.local ? true : await pushProfile();
  if (sess && sess.user.local) saveProfile({ ...profile(), dirty: false });
  ui.pf = null; popView();
  const m = sent ? L.pfSaved : L.pfSavedLater;
  toast(m, sent ? 'ok' : 'warn'); say(m);
}

// The typed values live in ui.login.draft (memory only) so a failed login, or the redraw while
// it runs, does not wipe what the user typed.
const loginField = (name, label, attrs = '') => {
  const v = (ui.login.draft || {})[name];
  return `<label class="field"><span>${esc(label)}</span><input class="input" name="${name}" ${v ? `value="${esc(v)}"` : ''} ${attrs} required></label>`;
};
const PHONE_IN = 'inputmode="numeric" autocomplete="tel" maxlength="10" pattern="[0-9]*"';
const PIN_IN = 'type="password" inputmode="numeric" maxlength="6" pattern="[0-9]*" autocomplete="current-password"';
function viewLogin() {
  const lg = ui.login, shop = lg.tab === 'shop';
  let fields, submit, altMode, altText;
  if (shop && lg.mode === 'register') {
    fields = loginField('name', L.yourName, 'autocomplete="name" maxlength="80"') + loginField('shopName', L.shopName, 'maxlength="80"') +
      loginField('phone', L.phoneF, PHONE_IN) + loginField('pin', L.pinF, PIN_IN.replace('current-password', 'new-password'));
    submit = L.registerBtn; altMode = 'login'; altText = L.haveAccount;
  } else if (!shop && lg.mode === 'activate') {
    fields = loginField('phone', L.phoneF, PHONE_IN) + loginField('code', L.codeF, 'inputmode="numeric" maxlength="6" pattern="[0-9]*" autocomplete="one-time-code"') +
      loginField('pin', L.pinF, PIN_IN.replace('current-password', 'new-password'));
    submit = L.activateBtn; altMode = 'login'; altText = L.haveAccount;
  } else {
    fields = loginField('phone', L.phoneF, PHONE_IN) + loginField('pin', L.pinF, PIN_IN);
    submit = L.loginBtn; altMode = shop ? 'register' : 'activate'; altText = shop ? L.newShop : L.custFirst;
  }
  const langs = Object.entries(LANGS).map(([k, v]) => `<button aria-pressed="${lang() === k}" data-act="login-lang" data-lang="${k}">${esc(v.label)}</button>`).join('');
  return `<div class="login">
    <span class="logo">${icon('mic', 32, 2.2)}</span>
    <h1>बोलो खाता</h1>
    <p class="tag">${esc(L.tagline)}</p>
    <div class="seg login-tabs" role="group">
      <button aria-pressed="${shop}" data-act="login-tab" data-tab="shop">${esc(L.loginShop)}</button>
      <button aria-pressed="${!shop}" data-act="login-tab" data-tab="customer">${esc(L.loginCustomer)}</button></div>
    <form data-form="login" class="login-form" novalidate>
      ${fields}
      ${lg.error ? `<p class="login-err" role="alert">${esc(lg.error)}</p>` : ''}
      <button class="btn primary full" type="submit" ${lg.busy ? 'disabled' : ''}>${esc(lg.busy ? L.loading : submit)}</button>
    </form>
    <button class="link-btn" data-act="login-mode" data-mode="${altMode}">${esc(altText)}</button>
    ${shop ? `<p class="fineprint">${icon('lock', 14)} ${esc(L.loginDaily)}</p>` : ''}
    <div class="seg three login-langs" role="group">${langs}</div>
    <a class="admin-link" href="admin.html">${esc(L.adminLink)}</a>
  </div>`;
}
async function submitLogin(form) {
  const f = Object.fromEntries(new FormData(form));
  const lg = ui.login;
  lg.draft = f;
  lg.busy = true; lg.error = ''; render();
  try {
    let out;
    if (lg.tab === 'shop' && lg.mode === 'register') out = await API.login('shopkeeper/register', { name: f.name, shopName: f.shopName, phone: f.phone, pin: f.pin, lang: lang() });
    else if (lg.tab === 'shop') out = await API.login('shopkeeper/login', { phone: f.phone, pin: f.pin });
    else if (lg.mode === 'activate') out = await API.login('customer/register', { phone: f.phone, code: f.code, pin: f.pin });
    else out = await API.login('customer/login', { phone: f.phone, pin: f.pin });
    if (out.user.role === 'shopkeeper') await loadShop(API.session());
    else ui.portal = null;
    lg.busy = false; lg.mode = 'login'; lg.draft = null;
    render(); window.scrollTo({ top: 0 });
    say(L.welcome(out.user.name || ''));
  } catch (e) {
    if (role() === 'shopkeeper' && S.get().shopId !== (API.session().shop || {}).id) API.setSession(null); // logged in but couldn't load the shop
    lg.busy = false;
    lg.error = L.err[e.code] || L.err.generic;
    // A wrong PIN clears only the PIN and puts the cursor back in it; the number stays.
    if (lg.draft && (e.code === 'wrong_credentials' || e.code === 'locked')) lg.draft.pin = '';
    render();
    const pinEl = document.querySelector('form[data-form="login"] input[name="pin"]');
    if (pinEl && lg.error) { pinEl.focus(); }
  }
}

// ---- the customer's view: every shop they owe or have paid
async function loadPortal() {
  try {
    const d = await API.call('GET', '/me/shops');
    ui.portal = { ...(ui.portal || {}), shops: d.shops, totalDue: d.totalDue, error: '', loading: false };
  } catch (e) {
    ui.portal = { ...(ui.portal || {}), error: L.err[e.code] || L.err.generic, loading: false, shops: (ui.portal || {}).shops || null };
  }
  render();
}
const balLabel = b => (b > 0 ? L.oweAmt(b) : b < 0 ? L.advanceAmt(b) : L.settledLbl);
// Green: the shopkeeper is logged in with the app open. Red: not right now. Always with words, never colour alone.
const presenceDot = on => `<span class="presence ${on ? 'on' : 'off'}" role="img" aria-label="${esc(on ? L.shopOnline : L.shopOffline)}" title="${esc(on ? L.shopOnline : L.shopOffline)}"></span>`;
function viewPortal() {
  const p = ui.portal;
  const sess = API.session();
  if (!p || (!p.shops && !p.error)) {
    if (!p || !p.loading) { ui.portal = { loading: true }; loadPortal(); }
    return `<div class="portal"><p class="sub">${esc(L.loading)}</p></div>`;
  }
  if (p.open) return viewPortalShop();
  const shops = p.shops || [];
  const rows = shops.map(s => `<li><button class="row" data-act="portal-open" data-id="${esc(s.id)}">
      ${s.logo ? `<img class="avatar shop-logo" src="${esc(s.logo)}" alt="">` : `<span class="avatar" aria-hidden="true">${esc(initial(lang() === 'en' ? s.latin || s.name : s.name))}</span>`}
      <span class="info"><span class="name">${esc(lang() === 'en' ? s.latin || s.name : s.name)}${presenceDot(s.online)}</span>
        <span class="meta">${esc([s.online ? L.shopOnline : L.shopOffline, L.paidTotal(s.paid), s.lastAt ? L.lastOn(dateLabel(new Date(s.lastAt).getTime(), lang())) : ''].filter(Boolean).join(' · '))}</span></span>
      <span class="amt num ${s.balance > 0 ? '' : s.balance < 0 ? 'adv' : 'zero'}">${esc(balLabel(s.balance))}</span></button></li>`).join('');
  return `<div class="portal">
    <header class="top"><div class="brand"><span class="logo">${icon('mic', 24, 2.2)}</span><div><h1>${esc((sess.user && sess.user.name) || L.myShops)}</h1><p>${esc(L.appName)}</p></div></div>
      <div class="top-actions"><button class="icon-btn" data-act="change-pin" aria-label="${esc(L.changePin)}">${icon('lock', 22)}</button>
        <button class="icon-btn" data-act="logout" aria-label="${esc(L.logout)}">${icon('close', 22)}</button></div></header>
    <section class="hero card">
      <div class="who">${esc(L.youOwe)}</div>
      <div class="big num ${p.totalDue ? '' : 'zero'}">${p.totalDue ? money(p.totalDue) : esc(L.settledLbl)}</div>
      <button class="btn secondary full" data-act="portal-listen">${icon('speaker', 22)}${esc(L.listen)}</button>
    </section>
    ${p.error ? `<p class="login-err" role="alert" style="margin:12px 16px">${esc(p.error)}</p>` : ''}
    <section class="section"><div class="list-head"><h2>${esc(L.myShops)}</h2><span>${shops.length}</span></div>
      ${shops.length ? `<ul class="card list">${rows}</ul>` : `<div class="card empty">${esc(L.noShops)}</div>`}</section>
  </div>`;
}
function viewPortalShop() {
  const p = ui.portal, d = p.detail;
  if (!d) return `<div class="portal"><div class="sub-top"><button class="back" data-act="portal-back" aria-label="${esc(L.back)}">${icon('back', 26)}</button></div><p class="sub" style="padding:0 16px">${esc(p.error || L.loading)}</p></div>`;
  const name = lang() === 'en' ? d.shop.latin || d.shop.name : d.shop.name;
  const upi = d.shop.upi && d.balance > 0 ? 'upi://pay?' + new URLSearchParams({ pa: d.shop.upi, pn: d.shop.latin || d.shop.name, am: String(d.balance), cu: 'INR', tn: 'Bolo Khata' }) : '';
  const rows = d.entries.map(e => {
    const items = (e.lines && e.lines.length ? e.lines.map(lineText) : (e.items || []).map(itemName)).join(', ');
    return `<li><div class="entry"><span class="dir ${e.type}">${icon(e.type === 'credit' ? 'up' : 'down', 20, 2.4)}</span>
      <span class="info"><span class="title">${esc((e.type === 'credit' ? L.credit : L.payment) + (items ? ' · ' + items : ''))}</span><span class="meta">${esc(dateLabel(new Date(e.at).getTime(), lang()))}</span></span>
      <span class="right"><span class="amt num ${e.type}">${e.type === 'credit' ? '+' : '−'}${money(e.amount)}</span></span></div></li>`;
  }).join('');
  return `<div class="portal"><div class="sub-top"><button class="back" data-act="portal-back" aria-label="${esc(L.back)}">${icon('back', 26)}</button>
      ${d.shop.logo ? `<img class="sub-logo shop-logo" src="${esc(d.shop.logo)}" alt="">` : ''}<h1>${esc(name)}${presenceDot(d.shop.online)}</h1></div>
    <p class="presence-line ${d.shop.online ? 'on' : 'off'}">${esc(d.shop.online ? L.shopOnlineLong : L.shopOfflineLong)}</p>
    ${d.shop.photo ? `<div class="shop-front"><img src="${esc(d.shop.photo)}" alt="${esc(L.pfPhoto)}"></div>` : ''}
    <section class="hero card">
      <div class="big num ${d.balance > 0 ? '' : d.balance < 0 ? 'adv' : 'zero'}">${esc(balLabel(d.balance))}</div>
      ${upi ? `<a class="btn whatsapp full" href="${esc(upi)}">${icon('send', 22)}${esc(L.payUpi)} · ${money(d.balance)}</a>` : ''}
      <button class="btn secondary full" data-act="portal-listen">${icon('speaker', 22)}${esc(L.listen)}</button>
    </section>
    ${d.shop.address || d.shop.lat !== null && d.shop.lat !== undefined ? `<section class="section"><div class="list-head"><h2>${esc(L.pfWhere)}</h2></div>${mapCard(d.shop.lat, d.shop.lng, d.shop.address, name)}</section>` : ''}
    <section class="section"><div class="list-head"><h2>${esc(L.history)}</h2></div><ul class="card list">${rows || '<li class="empty">—</li>'}</ul></section></div>`;
}
async function openPortalShop(id) {
  ui.portal.open = id; ui.portal.detail = null; render();
  try { ui.portal.detail = await API.call('GET', `/me/shops/${encodeURIComponent(id)}`); }
  catch (e) { ui.portal.error = L.err[e.code] || L.err.generic; }
  render(); window.scrollTo({ top: 0 });
}

// ---- a customer's own account: the shop gives them a one-time code
async function inviteCustomer(cid) {
  const c = S.customer(cid);
  if (!c) return;
  if (!c.phone) { const m = L.inviteNoPhone(firstWord(c)); toast(m, 'warn'); return say(m); }
  await pushNow(); // the server must know this customer first
  if (localStorage.getItem(DIRTY)) { toast(L.err.offline, 'warn'); return; }
  try {
    const r = await API.call('POST', `/shop/customers/${encodeURIComponent(cid)}/invite`);
    const shopName = lang() === 'en' ? S.get().shop.latin || S.get().shop.name : S.get().shop.name;
    flow.invite = { phone: c.phone, msg: L.inviteMsg(nm(c), shopName, location.origin + location.pathname, r.code) };
    openSheet(`<h2>${esc(L.inviteTitle(nm(c)))}</h2>
      <div class="invite-code num" aria-label="${esc(r.code)}">${esc(r.code.slice(0, 3))} ${esc(r.code.slice(3))}</div>
      <p class="sub">${esc(L.inviteHint)}</p>
      <div class="actions one"><button class="btn whatsapp full" data-act="invite-send">${icon('send', 22)}${esc(L.inviteSend)}</button></div>`, 'invite');
  } catch (e) { toast(L.err[e.code] || L.err.generic, 'warn'); }
}

async function doLogout() {
  if (role() === 'shopkeeper' && localStorage.getItem(DIRTY)) await pushNow();
  if (role() === 'shopkeeper' && localStorage.getItem(DIRTY)) { toast(L.logoutPending, 'warn'); return say(L.logoutPending); }
  closeSheet();
  if (counter.on) stopCounter(true);
  if (munim.on) stopMunim(true);
  await API.logout();
  S.replaceState({}, null); // nothing of this shop stays on a shared phone
  localStorage.removeItem(PROFILE);
  ui.hist = []; ui.view = 'home'; ui.portal = null; ui.login = { tab: 'shop', mode: 'login', error: '', busy: false };
  render();
}

// ---- UPI soundbox: who paid?
function lastEntryAt(cid) { let t = 0; for (const e of S.get().entries) if (e.cid === cid && e.at > t) t = e.at; return t || null; }
const payers = () => S.get().customers.map(c => ({ id: c.id, bal: S.balance(c.id), remind: S.get().remindAmt[c.id] || null, askedAt: recent.asked[c.id] || null, lastEntryAt: lastEntryAt(c.id) }));

async function handleUpi(p) {
  const m = matchPayment(p.amount, payers());
  if (m.pick) return autoPay(m.pick, p.amount, p.transcript);
  flow.pending = { purpose: 'upi', amount: p.amount, at: Date.now(), transcript: p.transcript, options: m.options, why: m.why, unknown: !!m.unknown, uid: null, via: 'voice' };
  askPayer();
}
async function autoPay(cid, amount, transcript) {
  const c = S.customer(cid);
  const e = S.addEntry({ cid, type: 'payment', amount, items: [], via: 'upi', transcript });
  counter.lastAuto = { id: e.id, at: Date.now() };
  V.chime('ok'); V.vibrate(35);
  const bal = S.balance(cid);
  if (!always()) { ui.view = 'customer'; ui.cid = cid; ui.flash = 'e-' + e.id; } else { ui.view = 'home'; ui.flash = 'c-' + cid; }
  render();
  const msg = L.upiAuto(nm(c), amount, bal);
  toast(msg, 'ok', { undo: e.id });
  await say(msg);
}
function askPayer() {
  const p = flow.pending;
  const opts = p.options.map(id => S.customer(id)).filter(Boolean);
  const rows = opts.map((c, i) => {
    const why = (p.why[c.id] || []).map(w => L.why[w]).filter(Boolean);
    return `<button class="option" data-act="upi-pick" data-id="${c.id}"><span class="no">${i + 1}</span>
      <span class="info"><span class="name">${esc(nm(c))}</span><span class="meta">${esc(why.join(' · ') || L.since(S.dueDays(c.id) || 0))}</span></span>
      <span class="amt num">${money(S.balance(c.id))}</span></button>`;
  }).join('');
  openSheet(`<h2>${esc(L.upiTitle(p.amount))}</h2>
    ${earHTML(L.whichHint)}
    <div class="options">${rows}
      <button class="option" data-act="upi-other"><span class="no plus">+</span><span class="info"><span class="name">${esc(L.otherCustomer)}</span></span></button></div>
    <div class="actions one"><button class="btn secondary full" data-act="upi-later">${esc(L.later)}</button></div>`, 'upi');
  const retry = { n: 0 };
  const handler = (alts) => {
    for (const a of alts) {
      if (parseLater(a)) return upiLater();
      const r = parseName(a, S.get().customers);
      if (r.customer) return upiAssign(r.customer.id);
      if (r.candidates.length) {
        const mine = r.candidates.filter(c => p.options.includes(c.id));
        if (mine.length === 1) return upiAssign(mine[0].id);
      }
      const i = parseChoice(a, opts);
      if (i === -1) return upiLater();
      if (i !== null && i < opts.length) return upiAssign(opts[i].id);
    }
    if (++retry.n < 2) sayThenListen(L.whichHint, handler, L.whichHint);
  };
  const line = p.unknown || opts.length < 2 ? L.upiAskAny(p.amount) : L.upiAskSome(p.amount, opts.map(nm));
  sayThenListen(line, handler, L.whichHint);
}
function upiOther() {
  const p = flow.pending;
  const list = S.get().customers.map(c => `<li><button class="row" data-act="upi-pick" data-id="${c.id}">${avatar(c)}<span class="info"><span class="name">${esc(nm(c))}</span></span><span class="amt num ${S.balance(c.id) ? '' : 'zero'}">${S.balance(c.id) ? money(S.balance(c.id)) : '—'}</span></button></li>`).join('');
  openSheet(`<h2>${esc(L.upiTitle(p.amount))}</h2><div class="pick-list"><ul class="list">${list}</ul></div>
    <div class="actions one"><button class="btn secondary full" data-act="upi-later">${esc(L.later)}</button></div>`, 'upi');
}
function upiAssign(cid) {
  const p = flow.pending;
  if (!p || p.purpose !== 'upi') return;
  closeSheet();
  if (p.uid) S.removeUnmatched(p.uid);
  const c = S.customer(cid);
  const e = S.addEntry({ cid, type: 'payment', amount: p.amount, items: [], via: 'upi', transcript: p.transcript, at: p.at });
  V.chime('ok');
  if (always()) { ui.view = 'home'; ui.flash = 'c-' + cid; } else { ui.view = 'customer'; ui.cid = cid; ui.flash = 'e-' + e.id; }
  render();
  const msg = L.saved({ type: 'payment', name: nm(c) }, S.balance(cid));
  toast(msg, 'ok', { undo: e.id }); say(msg);
}
function upiLater() {
  const p = flow.pending;
  if (!p || p.purpose !== 'upi') return;
  closeSheet();
  if (!p.uid) S.addUnmatched({ amount: p.amount, at: p.at, transcript: p.transcript });
  root('home');
  toast(L.laterSay, 'warn'); say(L.laterSay);
}
function openUnmatched() {
  const u = S.get().unmatched[0];
  if (!u) return;
  const m = matchPayment(u.amount, payers());
  const options = m.pick ? [m.pick, ...m.options.filter(x => x !== m.pick)] : m.options;
  flow.pending = { purpose: 'upi', amount: u.amount, at: u.at, transcript: u.transcript, options, why: m.why, unknown: !m.pick && !!m.unknown, uid: u.id, via: 'voice' };
  askPayer();
}

// ---- counter mode: listen for the soundbox while the shop runs
// One always-on listener serves both counter mode (the soundbox) and hands-free mode (मुनीम जी).
const always = () => counter.on || munim.on;
const setCounterText = txt => { const el = $('#counter-text'); if (el) el.textContent = txt; };
const setMunimText = txt => { const el = $('#munim-text'); if (el) el.textContent = txt; };
async function holdScreen() {
  if (counter.wake) return;
  try { counter.wake = navigator.wakeLock ? await navigator.wakeLock.request('screen') : null; } catch (e) { counter.wake = null; }
}
function releaseScreen() { if (!always() && counter.wake) { counter.wake.release().catch(() => {}); counter.wake = null; } }
async function startCounter() {
  if (!V.canListen()) { toast(L.noSpeech, 'warn'); return; }
  counter.on = true;
  await holdScreen();
  root('home');
  await say(L.counterOnSay);
  counterLoop();
}
function stopCounter(quiet) {
  counter.on = false;
  if (!always() && !flow.sheet && $('#listen').hidden) V.stopListening(true);
  releaseScreen();
  render();
  if (!quiet) say(L.counterOff);
}
async function startMunim() {
  if (!V.canListen()) { toast(L.noSpeech, 'warn'); openType(); return; }
  munim.on = true;
  await holdScreen();
  root('home');
  await say(L.munimOnSay);
  counterLoop();
}
function stopMunim(quiet) {
  munim.on = false;
  if (!always() && !flow.sheet && $('#listen').hidden) V.stopListening(true);
  releaseScreen();
  render();
  if (!quiet) say(L.munimOff);
}
// "मुनीम जी" heard: act on the rest of the sentence, or answer "जी?" and listen for the task.
async function munimWake(alts) {
  const customers = S.get().customers;
  const whole = parseBest(alts, customers);
  if (whole.intent === 'munim') return whole.mode === 'off' ? stopMunim() : munimListen();
  const rest = alts.map(wakeSplit).filter(w => w && w.rest.length > 1).map(w => w.rest);
  if (rest.length) {
    const p = parseBest(rest, customers);
    if (p.intent !== 'unknown') { V.chime('ok'); raceStart(); const my = ++flow.token; showListen(); return understood(p, my, rest[0]); }
  }
  return munimListen();
}
async function munimListen() {
  V.chime('ok'); V.vibrate(30);
  setMunimText(L.munimYes);
  await say(L.munimYes);
  return startCommand();
}
async function counterLoop() {
  if (counter.looping) return;
  counter.looping = true;
  try {
    while (always()) {
      if (flow.sheet || !$('#listen').hidden || V.isListening() || V.isSpeaking() || document.hidden) { await wait(400); continue; }
      setCounterText(L.counterHint + '…'); setMunimText(L.munimHint);
      const res = await V.listen(lang(), { maxMs: 12000, onInterim: x => { setCounterText('“' + x + '”'); setMunimText('“' + x + '”'); } });
      if (!always()) break;
      if (res.error) {
        if (res.error === 'denied' || res.error === 'network' || res.error === 'unsupported') {
          toast(res.error === 'denied' ? L.micDenied : res.error === 'network' ? L.netErr : L.noSpeech, 'warn');
          if (counter.on) stopCounter(true);
          if (munim.on) stopMunim(true);
          break;
        }
        await wait(200); continue;
      }
      await counterHeard(res.alternatives);
    }
  } finally { counter.looping = false; }
}
async function counterHeard(alts) {
  if (munim.on && alts.some(a => wakeSplit(a))) return munimWake(alts);
  if (!counter.on) return; // hands-free only: everything without "मुनीम जी" is shop talk
  const p = parseBest(alts, S.get().customers);
  if (p.intent === 'upi_received') {
    const now = Date.now(), last = counter.lastHeard;
    if (last && last.amount === p.amount && now - last.at < 5000) return; // the same announcement heard twice
    counter.lastHeard = { amount: p.amount, at: now };
    return handleUpi(p);
  }
  // "गलत" right after an automatic match takes it back
  if (p.intent === 'undo' && counter.lastAuto && Date.now() - counter.lastAuto.at < 30000) {
    const id = counter.lastAuto.id; counter.lastAuto = null;
    return undoEntry(id);
  }
  // Anything else said at the counter is ordinary shop talk: ignore it.
}

// ---- the customer's own "हाँ" on an udhaar entry
const consentOn = () => S.get().consent !== false;
async function askConsent(e, c, msg) {
  openSheet(`<h2>${esc(L.consentTitle(firstWord(c)))}</h2>
    <p class="consent-line">${esc(L.consentLine(e.amount))}</p>
    <div class="rec-stage" id="rec-stage"><span class="rec-dot"></span><span id="rec-status">${esc(L.getReady)}</span></div>
    <div class="actions"><button class="btn secondary" data-act="consent-skip">${esc(L.skip)}</button>
      <button class="btn primary" data-act="consent-stop" id="consent-stop" disabled>${esc(L.consentDone)}</button></div>`, 'consent');
  const mine = { entry: e.id, rec: null };
  flow.consent = mine;
  await say(msg + ' ' + L.consentPrompt(firstWord(c), e.amount));
  if (flow.consent !== mine || flow.sheet !== 'consent') return;
  const r = R.record(5000);
  mine.rec = r;
  const stage = $('#rec-stage'); if (stage) stage.classList.add('on');
  const st = $('#rec-status'); if (st) st.textContent = L.recording;
  const btn = $('#consent-stop'); if (btn) btn.disabled = false;
  const res = await r.done;
  if (flow.consent !== mine) return; // skipped, undone or closed
  flow.consent = null;
  closeSheet();
  if (res.blob && S.get().entries.some(x => x.id === e.id)) {
    try { await R.putClip(e.id, res.blob); S.updateEntry(e.id, { consent: true }); } catch (err) { return toast(L.noRecorder, 'warn', { undo: e.id }); }
    render();
    toast(L.consentSaved); say(L.consentSaved);
  // The warning replaces the "saved" toast: keep its undo, or a mic problem would take away the way to take the entry back.
  } else if (res.error === 'denied' || res.error === 'failed') toast(L.noRecorder, 'warn', { undo: e.id });
}


function showBalance(c) {
  recent.asked[c.id] = Date.now();
  go('customer', c.id, 'bal');
  say(L.balanceSay(nm(c), S.balance(c.id), S.dueDays(c.id) || 0));
}

// ---------------------------------------------------------------- sheets
function openSheet(html, name) {
  if (flow.consent && name !== 'consent') { if (flow.consent.rec) flow.consent.rec.abort(); flow.consent = null; }
  const root = $('#sheet-root');
  const fresh = !root.querySelector('.sheet');
  if (fresh) {
    root.innerHTML = `<div class="scrim" data-act="close-sheet"></div><div class="sheet" role="dialog" aria-modal="true"><div class="grab"></div><button class="sheet-close" data-act="close-sheet" aria-label="${esc(L.close)}">${icon('close', 22)}</button><div class="sheet-body"></div></div>`;
  }
  root.querySelector('.sheet-body').innerHTML = html;
  flow.sheet = name;
  flow.gen = (flow.gen || 0) + 1;
  // Also covers re-opening while the previous sheet is still sliding out.
  const sh = root.querySelector('.sheet'), scrim = root.querySelector('.scrim');
  if (!sh.classList.contains('on')) requestAnimationFrame(() => { scrim.classList.add('on'); sh.classList.add('on'); });
  const h = root.querySelector('.sheet h2');
  if (h) { h.setAttribute('tabindex', '-1'); h.focus({ preventScroll: true }); }
}
function closeSheet(keepPending) {
  const root = $('#sheet-root');
  if (!root.querySelector('.sheet')) return;
  cancelListening();
  if (!keepPending) { flow.pending = null; flow.batch = null; }
  if (flow.consent) { if (flow.consent.rec) flow.consent.rec.abort(); flow.consent = null; }
  flow.sheet = null;
  root.querySelector('.scrim').classList.remove('on');
  root.querySelector('.sheet').classList.remove('on');
  const gen = flow.gen;
  setTimeout(() => { if (!flow.sheet && flow.gen === gen) root.innerHTML = ''; }, 320);
}

const earHTML = (label) => `<div class="ear" id="ear">${bars(5)}<span id="ear-text">${esc(label)}</span>
  <button class="ear-btn" data-act="ear-listen" aria-label="${esc(L.holdToTalk)}">${icon('mic', 22, 2.2)}</button></div>`;
function setEar(on, text) {
  const el = $('#ear');
  if (!el) return;
  el.classList.toggle('on', on);
  if (text !== undefined) { const t2 = $('#ear-text'); if (t2) t2.innerHTML = text; }
}

/** Speak a prompt, then listen, but only if the same sheet is still open. */
function sayThenListen(line, handler, label) {
  const gen = flow.gen;
  earHandler = handler; earLabel = label;
  // Typed or hand-entered flows don't auto-open the mic; the sheet's mic button still can.
  const spoken = !flow.pending || !flow.pending.via || flow.pending.via === 'voice';
  return say(line).then(() => { if (spoken && gen === flow.gen && flow.sheet) listenInSheet(handler, label); });
}

/** Listen for a short reply inside a sheet; calls handler(alternatives) */
let earHandler = null, earLabel = '';
async function listenInSheet(handler, label) {
  earHandler = handler; earLabel = label;
  if (!V.canListen() || !flow.sheet || flow.micBlocked) return;
  const my = ++flow.token;
  setEar(true, esc(L.listeningShort) + '…');
  const res = await V.listen(lang(), { onInterim: x => setEar(true, `<span class="heard">“${esc(x)}”</span>`), maxMs: 9000 });
  if (my !== flow.token) return;
  setEar(false, esc(label));
  if (res.error) {
    if (res.error === 'denied' || res.error === 'network') {
      flow.micBlocked = true; // don't nag on every step; the buttons still work
      toast(res.error === 'denied' ? L.micDenied : L.netErr, 'warn');
    }
    return;
  }
  handler(res.alternatives);
}

// ---- ask for the missing name
function askName() {
  const p = flow.pending;
  const list = S.get().customers.map(c =>
    `<li><button class="row" data-act="pick-cid" data-id="${c.id}">${avatar(c)}<span class="info"><span class="name">${esc(nm(c))}</span></span><span class="amt num ${S.balance(c.id) ? '' : 'zero'}">${S.balance(c.id) ? money(S.balance(c.id)) : '—'}</span></button></li>`).join('');
  openSheet(`<h2>${esc(L.askName)}</h2>
    <p class="sub">${esc((p.type === 'credit' ? L.credit : L.payment) + (p.amount ? ' · ' + money(p.amount) : ''))}</p>
    ${earHTML(L.orTap)}
    <div class="pick-list"><ul class="list">${list}</ul></div>
    <label class="field"><span>${esc(L.addNew)}</span>
      <div style="display:flex;gap:8px"><input class="input" id="new-name" placeholder="${esc(L.newNamePlaceholder)}" autocomplete="off">
      <button class="btn primary small" data-act="add-new-name">${esc(L.go)}</button></div></label>`, 'name');
  const retry = { n: 0 };
  const handler = (alts) => {
    for (const a of alts) {
      const r = parseName(a, S.get().customers);
      if (r.customer) { p.cid = r.customer.id; return proceed(); }
      if (r.candidates.length > 1 || (r.candidates.length && r.newGuess)) { p.candidates = r.candidates; p.newGuess = r.newGuess || null; return askChoice(); }
      if (r.newName) { p.newName = r.newName; return proceed(); }
    }
    if (++retry.n < 2) sayThenListen(L.askName, handler, L.orTap);
  };
  sayThenListen(L.askName, handler, L.orTap);
}

// ---- ask for the missing amount
function askAmount() {
  const p = flow.pending;
  const c = p.cid ? S.customer(p.cid) : null;
  const who = c ? nm(c) : p.newName ? (lang() === 'en' ? p.newName.latin : p.newName.name) : '';
  openSheet(`<h2>${esc(L.askAmount)}</h2>
    <p class="sub">${esc(p.purpose === 'cash' ? L.cashLbl : who + ' · ' + (p.type === 'credit' ? L.credit : L.payment))}</p>
    ${earHTML(L.orTap)}
    <label class="field"><span class="sr-only">${esc(L.amount)}</span>
      <input class="input amount-in num" id="amt" inputmode="numeric" pattern="[0-9]*" placeholder="₹0" autocomplete="off" value="${p.amount ? esc(p.amount) : ''}"></label>
    <div class="actions one"><button class="btn primary full" data-act="amount-go">${esc(L.go)}</button></div>`, 'amount');
  const retry = { n: 0 };
  const handler = (alts) => {
    for (const a of alts) {
      const v = parseAmount(a);
      if (v) { p.amount = v; p.fromBill = false; return proceed(); }
    }
    if (parseYesNo(alts[0]) === 'no') { closeSheet(); return say(L.cancelled); }
    if (++retry.n < 2) sayThenListen(L.askAmount, handler, L.orTap);
  };
  sayThenListen(L.askAmount, handler, L.orTap);
}

// ---- ask which of several people with the same name
function askChoice() {
  const p = flow.pending;
  const opts = p.candidates;
  const given = firstWord(opts[0]);
  const optsHTML = opts.map((c, i) => {
    const bal = S.balance(c.id);
    const last = S.entriesOf(c.id)[0];
    const meta = [c.note && (lang() === 'en' ? c.noteLatin || c.note : c.note), last ? dateLabel(last.at, lang()) : ''].filter(Boolean).join(' · ');
    return `<button class="option" data-act="choose" data-i="${i}"><span class="no">${i + 1}</span>
      <span class="info"><span class="name">${esc(nm(c))}</span><span class="meta">${esc(meta)}</span></span><span class="amt num">${bal ? money(bal) : '—'}</span></button>`;
  }).join('');
  const canAdd = p.purpose !== 'view' && p.purpose !== 'remind';
  openSheet(`<h2>${esc(L.whichOne(given))}</h2>
    ${earHTML(L.whichHint)}
    <div class="options">${optsHTML}
      ${canAdd ? `<button class="option" data-act="choose-new"><span class="no plus">+</span><span class="info"><span class="name">${esc(L.newNamed(p.newGuess ? (lang() === 'en' ? p.newGuess.latin : p.newGuess.name) : given))}</span></span></button>` : ''}
    </div>`, 'choice');
  const retry = { n: 0 };
  const handler = (alts) => {
    for (const a of alts) {
      const i = parseChoice(a, opts);
      if (i === -1) { closeSheet(); return say(L.cancelled); }
      if (i !== null && i < opts.length) return choose(i);
    }
    if (++retry.n < 2) sayThenListen(L.whichHint, handler, L.whichHint);
  };
  const names = opts.map((c, i) => `${i + 1}: ${nm(c)}`).join('. ');
  sayThenListen(`${L.whichOne(given)} ${names}.`, handler, L.whichHint);
}
function choose(i) {
  const p = flow.pending;
  const c = p.candidates[i];
  if (p.purpose === 'view') { closeSheet(); return showBalance(c); }
  if (p.purpose === 'remind') { closeSheet(); return showRemindOne(c); }
  if (p.purpose === 'phone') { p.cid = c.id; p.candidates = []; return askPhone(); }
  p.cid = c.id; p.candidates = [];
  proceed();
}

// ---- read back and confirm
function isBig(p) {
  if (p.amount > BIG) return true;
  const typ = p.cid ? S.typicalCredit(p.cid) : null;
  return !!(typ && p.amount > typ * 10);
}

function showConfirm() {
  const p = flow.pending;
  const c = p.cid ? S.customer(p.cid) : null;
  const name = c ? nm(c) : (lang() === 'en' ? p.newName.latin : p.newName.name);
  const before = c ? S.balance(c.id) : 0;
  const after = before + (p.type === 'credit' ? p.amount : -p.amount);
  const items = itemsSaid(p);
  const bill = billHTML(p);
  const fullClear = p.fullClear && p.type === 'payment' && p.amount === before;
  const stageBig = p.bigAsked && !p.bigOk;
  const fix = fixLine(p, name);
  openSheet(`<div class="confirm ${p.type}">
      <p class="eyebrow">${esc(p.type === 'credit' ? L.confirmCredit : L.confirmPayment)}</p>
      <h2 class="sr-only">${esc(p.type === 'credit' ? L.confirmCredit : L.confirmPayment)}</h2>
      <div class="who">${c ? avatar(c) : `<span class="avatar new" aria-hidden="true">${esc(initial(name))}</span>`}
        <div><div class="n">${esc(name)}</div>${c ? '' : `<span class="badge">${esc(L.newCustomer)}</span>`}</div></div>
      <div class="amount"><strong class="num">${money(p.amount)}</strong><span class="pill ${p.type}">${esc(p.type === 'credit' ? L.credit : L.payment)}</span></div>
      ${bill || (items.length ? `<div class="items">${items.map(i => `<span>${esc(i)}</span>`).join('')}</div>` : '')}
      <div class="bal-line"><span>${esc(L.balance)}</span><span class="num">${money(before)} → <b>${money(after)}</b></span></div>
      ${fix ? `<p class="fixed">${icon('check', 16, 2.6)}<span>${esc(L.corrected)}: <s>${esc(fix.from)}</s> → <b>${esc(fix.to)}</b></span></p>` : ''}
      ${fullClear ? `<p class="fixed">${icon('check', 16, 2.6)}<span>${esc(L.fullNote)}</span></p>` : ''}
      ${shortHTML(p)}
      ${p.transcript && p.via !== 'hand' ? `<p class="said">${esc(L.youSaid)}: <q>${esc(p.transcript)}</q></p>` : ''}
      ${stageBig ? `<div class="warn">${icon('alert', 22)}<span>${esc(L.big(money(p.amount)))}</span></div>` : ''}
      ${earHTML(L.sayYesNo)}
      <div class="actions"><button class="btn secondary" data-act="confirm-no">${icon('close', 24, 2.4)}${esc(L.no)}</button>
        <button class="btn success" data-act="confirm-yes">${icon('check', 26, 2.6)}${esc(stageBig ? L.sureYes : L.yes)}</button></div>
      <div class="fix-row"><button class="link-btn" data-act="flip-type">${esc(L.switchTo(p.type === 'credit' ? L.payment : L.credit))}</button>
        <button class="link-btn" data-act="fix-amount">${esc(L.changeAmount)}</button>${p.trace ? xrayBtn() : ''}</div>
      ${p.trace ? xrayBox(heardRow(p) + xrayRows(p, name)) : ''}
    </div>`, 'confirm');

  const retry = { n: 0 };
  const handler = (alts) => {
    const first = alts[0];
    const yn = parseYesNo(first) || alts.map(parseYesNo).find(Boolean) || null;
    const corrected = parseAmount(first);
    if (yn === 'no' && corrected) { p.amount = corrected; p.fromBill = false; p.fixes = []; p.bigAsked = false; p.bigOk = false; return showConfirm(); }
    if (yn === 'yes') return confirmYes();
    if (yn === 'no') return confirmNo();
    if (++retry.n < 2) sayThenListen(L.sayYesNo, handler, L.sayYesNo);
  };
  let line = stageBig ? L.big(money(p.amount)) : L.readback({ type: p.type, name, amount: p.amount, items, isNew: !c });
  // Say the correction back once: "ठीक है, ₹240 नहीं, ₹250।"
  if (fix && !stageBig && !p.fixSaid) { line = L.fixSay(fix.from, fix.to) + line; p.fixSaid = true; }
  if (fullClear && !stageBig) line = L.fullPrefix + line;
  if (p.shorts && p.shorts.length && !stageBig && !p.shortSaid) { line = shortSayText(p) + line; p.shortSaid = true; }
  // − / + taps re-draw the card without reading it all out again
  if (p.quiet) { p.quiet = false; earHandler = handler; earLabel = L.sayYesNo; return; }
  sayThenListen(line, handler, L.sayYesNo);
}

/** The one correction worth showing: amount first, then person, then credit/payment. */
function fixLine(p, name) {
  for (const f of p.fixes || []) {
    if (f.what === 'amount' && f.from !== p.amount) return { from: money(f.from), to: money(p.amount) };
    if (f.what === 'person' && f.from && f.from.id !== p.cid) {
      const from = f.from.id ? nm(f.from) : (lang() === 'en' ? f.from.latin : f.from.name);
      if (from && from !== name) return { from, to: name };
    }
    if (f.what === 'type' && f.from !== (p.type === 'credit' ? 'add_credit' : 'add_payment')) {
      return { from: f.from === 'add_credit' ? L.credit : L.payment, to: p.type === 'credit' ? L.credit : L.payment };
    }
  }
  return null;
}

function confirmYes() {
  const p = flow.pending;
  if (!p) return;
  if (isBig(p) && !p.bigOk) {
    if (!p.bigAsked) { p.bigAsked = true; return showConfirm(); }
    p.bigOk = true;
  }
  commit();
}
function confirmNo() {
  raceStop(false);
  closeSheet();
  toast(L.cancelled, 'warn');
  say(L.cancelled);
}

function commit() {
  const p = flow.pending;
  let c = p.cid ? S.customer(p.cid) : null;
  if (!c) c = S.addCustomer(p.newName, lang());
  const stockOut = p.type === 'credit' && p.bill ? S.tracked(stockDelta(p.bill.lines, cat())) : null;
  const e = S.addEntry({ cid: c.id, type: p.type, amount: p.amount, items: p.items, lines: linesToSave(p), via: p.via, transcript: p.transcript, stockOut });
  const warn = lowWarnText(stockOut);
  closeSheet();
  V.chime('ok'); V.vibrate(35);
  const bal = S.balance(c.id);
  const msg = L.saved({ type: e.type, name: nm(c) }, bal);
  const secs = raceStop(true);
  // hands-free (मुनीम जी or the soundbox): stay on home, ready for the next entry
  if (always()) { ui.view = 'home'; ui.flash = 'c-' + c.id; } else { ui.view = 'customer'; ui.cid = c.id; ui.flash = 'e-' + e.id; }
  render(); window.scrollTo({ top: 0 });
  toast(secs ? `${msg} · ${L.savedIn(secs)}` : msg, 'ok', { undo: e.id });
  if (e.type === 'credit' && consentOn() && R.canRecord()) return askConsent(e, c, msg + warn);
  say(msg + warn);
}

// ---- several entries in one sentence
/** Settle any "which Ramesh?" first, then show one read-back for all entries. */
function resolveBatch() {
  const b = flow.batch;
  if (!b) return;
  const open = b.list.find(x => !x.cid && !x.newName);
  if (open) { flow.pending = open; return askChoice(); }
  const left = {}; // stock shared across the sentence: two customers can't both take the last packet
  for (const x of b.list) {
    const ask = itemToAsk(x);
    if (ask) { flow.pending = x; return askItemPrice(ask); }
    refreshBill(x, left);
    if (x.shorts && x.shorts.length && x.bill && x.bill.complete && x.bill.total === 0) { flow.pending = x; if (allOutOfStock(x)) { flow.batch = null; return; } }
    if (x.amount === null || x.amount === undefined) { flow.pending = x; return askAmount(); }
  }
  flow.pending = { purpose: 'batch', via: b.via };
  showBatchConfirm();
}

function batchRows() {
  const run = {};
  return flow.batch.list.map(x => {
    const c = x.cid ? S.customer(x.cid) : null;
    const name = c ? nm(c) : (lang() === 'en' ? x.newName.latin : x.newName.name);
    const k = c ? c.id : 'new:' + x.newName.latin.toLowerCase();
    const before = k in run ? run[k] : c ? S.balance(c.id) : 0;
    const after = before + (x.type === 'credit' ? x.amount : -x.amount);
    run[k] = after;
    return { x, c, name, before, after, fix: fixLine(x, name) };
  });
}

function showBatchConfirm() {
  const b = flow.batch, p = flow.pending;
  const rows = batchRows();
  const anyBig = b.list.some(isBig);
  const stageBig = p.bigAsked && !p.bigOk;
  const big = b.list.filter(isBig).map(x => money(x.amount)).join(', ');
  const html = rows.map(({ x, c, name, before, after, fix }) => {
    const meta = [itemsSaid(x).join(', '), `${L.balance} ${money(before)} → ${money(after)}`].filter(Boolean).join(' · ')
      + (x.shorts && x.shorts.length ? ' · ' + x.shorts.map(sh => L.shortItem(shortName(sh), askedText(sh), availText(sh))).join(', ') : '');
    return `<li class="batch-row ${x.type}">
      ${c ? avatar(c) : `<span class="avatar new" aria-hidden="true">${esc(initial(name))}</span>`}
      <span class="info"><span class="name">${esc(name)}${c ? '' : ` <span class="badge">${esc(L.newCustomer)}</span>`}</span>
        <span class="meta num">${esc(meta)}</span>
        ${fix ? `<span class="meta fixed-inline">${esc(L.corrected)}: <s>${esc(fix.from)}</s> → ${esc(fix.to)}</span>` : ''}</span>
      <span class="right"><strong class="amt num ${x.type}">${x.type === 'credit' ? '+' : '−'}${money(x.amount)}</strong><span class="pill ${x.type}">${esc(x.type === 'credit' ? L.credit : L.payment)}</span></span>
    </li>`;
  }).join('');
  openSheet(`<h2>${esc(L.batchTitle(rows.length))}</h2>
    <ul class="batch">${html}</ul>
    ${b.transcript && b.via !== 'hand' ? `<p class="said">${esc(L.youSaid)}: <q>${esc(b.transcript)}</q></p>` : ''}
    ${stageBig ? `<div class="warn">${icon('alert', 22)}<span>${esc(L.big(big))}</span></div>` : ''}
    ${earHTML(L.sayYesNo)}
    <div class="actions"><button class="btn secondary" data-act="confirm-no">${icon('close', 24, 2.4)}${esc(L.no)}</button>
      <button class="btn success" data-act="batch-yes">${icon('check', 26, 2.6)}${esc(stageBig ? L.sureYes : L.yes)}</button></div>
    <div class="fix-row">${xrayBtn()}</div>
    ${xrayBox(heardRow(b) + xrRow(L.xraySplit, rows.map(r => `<div>“${esc(r.x.transcript)}”</div>`).join('')) +
      rows.map(r => `<div class="xr-group"><b>${esc(r.name)}</b>${xrayRows(r.x, r.name)}</div>`).join(''))}`, 'batch');
  const retry = { n: 0 };
  const handler = (alts) => {
    const yn = parseYesNo(alts[0]) || alts.map(parseYesNo).find(Boolean) || null;
    if (yn === 'yes') return batchYes();
    if (yn === 'no') return confirmNo();
    if (++retry.n < 2) sayThenListen(L.sayYesNo, handler, L.sayYesNo);
  };
  const line = stageBig ? L.big(big)
    : b.list.map(shortSayText).join('') + L.batchReadback(rows.map(r => L.batchLine({ type: r.x.type, name: r.name, amount: r.x.amount })), rows.length);
  if (!anyBig) p.bigOk = true;
  sayThenListen(line, handler, L.sayYesNo);
}

function batchYes() {
  const p = flow.pending;
  if (!p || p.purpose !== 'batch' || !flow.batch) return;
  if (!p.bigOk) {
    if (!p.bigAsked) { p.bigAsked = true; return showBatchConfirm(); }
    p.bigOk = true;
  }
  commitBatch();
}

function commitBatch() {
  const list = flow.batch.list;
  const made = new Map();
  const out = {};
  const saved = list.map(x => {
    let c = x.cid ? S.customer(x.cid) : null;
    if (!c) {
      const k = x.newName.latin.toLowerCase();
      c = made.get(k) || S.addCustomer(x.newName, lang());
      made.set(k, c);
    }
    const stockOut = x.type === 'credit' && x.bill ? S.tracked(stockDelta(x.bill.lines, cat())) : null;
    const e = S.addEntry({ cid: c.id, type: x.type, amount: x.amount, items: x.items, lines: linesToSave(x), via: x.via, transcript: flow.batch.transcript, stockOut });
    if (stockOut) for (const [id, q] of Object.entries(stockOut)) out[id] = (out[id] || 0) + q;
    return e;
  });
  closeSheet();
  V.chime('ok'); V.vibrate(35);
  const msg = L.batchSaved(saved.length);
  const secs = raceStop(true);
  root('home', [...new Set(saved.map(e => 'c-' + e.cid))]);
  toast(secs ? `${msg} · ${L.savedIn(secs)}` : msg, 'ok', { undo: saved.map(e => e.id).join(',') });
  say(msg + lowWarnText(out));
}

// ---- who owes the most / the longest
function showTop(mode) {
  let due = S.dueList(); // longest-due first
  if (mode !== 'oldest') due = due.slice().sort((a, b) => b.bal - a.bal);
  if (!due.length) { toast(L.noDue, 'warn'); return say(L.noDue); }
  const top = due.slice(0, 3);
  const opts = top.map((x, i) => `<button class="option" data-act="open" data-id="${x.c.id}"><span class="no">${i + 1}</span>
      <span class="info"><span class="name">${esc(nm(x.c))}</span><span class="meta">${esc(L.since(x.days || 0))}</span></span><span class="amt num">${money(x.bal)}</span></button>`).join('');
  openSheet(`<h2>${esc(L.topTitle(mode))}</h2>
    <div class="options">${opts}</div>
    <div class="actions one"><button class="btn whatsapp full" data-act="remind-one" data-id="${top[0].c.id}">${icon('send', 22)}${esc(L.remindSingle)} · ${esc(firstWord(top[0].c))}</button></div>`, 'top');
  say(L.topSay(mode, top.map(x => ({ name: nm(x.c), bal: x.bal, days: x.days || 0 }))));
}

// ---- undo the last entry
function askUndo() {
  const e = S.lastEntry();
  if (flow.lastStock && (!e || flow.lastStock.at > e.at)) return undoStock(); // "गलती हो गई" right after a stock change
  if (!e) { toast(L.nothingToUndo, 'warn'); return say(L.nothingToUndo); }
  const c = S.customer(e.cid);
  const desc = L.entryDesc(nm(c), e);
  flow.pending = { purpose: 'undo', entry: e.id };
  openSheet(`<h2>${esc(L.undoAsk(''))}</h2>
    <div class="confirm ${e.type}"><div class="who">${avatar(c)}<div><div class="n">${esc(nm(c))}</div><span class="meta" style="color:var(--muted)">${esc(dateLabel(e.at, lang()))}</span></div></div>
    <div class="amount"><strong class="num">${money(e.amount)}</strong><span class="pill ${e.type}">${esc(e.type === 'credit' ? L.credit : L.payment)}</span></div></div>
    ${earHTML(L.sayYesNo)}
    <div class="actions"><button class="btn secondary" data-act="close-sheet">${esc(L.no)}</button><button class="btn danger" data-act="undo-yes">${esc(L.del)}</button></div>`, 'undo');
  const handler = (alts) => {
    const yn = alts.map(parseYesNo).find(Boolean);
    if (yn === 'yes') return undoYes();
    if (yn === 'no') { closeSheet(); return say(L.cancelled); }
  };
  sayThenListen(L.undoAsk(desc), handler, L.sayYesNo);
}
function undoEntry(id) {
  const e = S.get().entries.find(x => x.id === id);
  if (!e) return;
  const c = S.customer(e.cid);
  const desc = L.entryDesc(nm(c), e);
  if (flow.consent && flow.consent.entry === id) closeSheet();
  S.removeEntry(id); R.delClip(id);
  V.chime('undo');
  render();
  toast(L.undone(desc), 'warn');
  say(L.undone(desc));
}
function undoEntries(ids) {
  if (ids.length === 1) return undoEntry(ids[0]);
  const descs = [];
  for (const id of ids) {
    const e = S.get().entries.find(x => x.id === id);
    if (!e) continue;
    descs.push(L.entryDesc(nm(S.customer(e.cid)), e));
    S.removeEntry(id); R.delClip(id);
  }
  if (!descs.length) return;
  V.chime('undo');
  render();
  const msg = L.undone(descs.join('; '));
  toast(msg, 'warn');
  say(msg);
}
function undoYes() { const id = flow.pending && flow.pending.entry; closeSheet(); if (id) undoEntry(id); }

// ---- summary
function showSummary() {
  const tt = S.todayTotals();
  const due = S.dueList();
  const total = due.reduce((a, x) => a + x.bal, 0);
  openSheet(`<h2>${esc(L.summaryTitle)}</h2>
    <div class="summary-grid">
      <div class="tile udhaar"><span class="label">${icon('up', 18, 2.4)}${esc(L.todayCredit)}</span><strong class="num">${money(tt.credit)}</strong></div>
      <div class="tile jama"><span class="label">${icon('down', 18, 2.4)}${esc(L.todayPaid)}</span><strong class="num">${money(tt.paid)}</strong></div>
    </div>
    <div class="summary-total"><span>${esc(L.dueTotal)} · ${due.length}</span><strong class="num">${money(total)}</strong></div>
    <div class="actions one"><button class="btn secondary full" data-act="reminders">${icon('bell')}${esc(L.remindersTitle)}</button></div>`, 'summary');
  const un = S.get().unmatched.length;
  say(L.summarySay(tt.credit, tt.paid, total, due.length) + (un ? L.unmatchedSay(un) : ''));
}

function openReminders(spoken) {
  closeSheet();
  ui.remind = { picked: null, queue: null, idx: 0 };
  go('reminders');
  if (spoken) {
    const due = S.dueList().filter(x => ui.remind.picked.has(x.c.id));
    say(L.remindSay(due.length, due.reduce((a, x) => a + x.bal, 0)));
  }
}

// ---- type instead of speaking
function openType(prefill) {
  openSheet(`<h2>${esc(L.typeTitle)}</h2>
    <form data-form="type" class="type-form">
      <input class="input type-in" id="type-in" placeholder="${esc(L.typePlaceholder)}" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="go" value="${esc(prefill || '')}">
      <p class="preview-label">${esc(L.sayLike)}</p>
      <div class="examples">${L.examples.map(x => `<button type="button" class="example" data-act="example" data-text="${esc(x)}">${esc(x)}</button>`).join('')}</div>
      <div class="actions one sticky"><button class="btn primary full" type="submit">${esc(L.go)}</button></div>
    </form>`, 'type');
  setTimeout(() => { const i = $('#type-in'); if (i) i.focus(); }, 340);
}
function submitTyped(text) {
  if (!text || !text.trim()) return;
  closeSheet(true);
  const parsed = parseBest([text.trim()], S.get().customers);
  setTimeout(() => handleParsed(parsed, 'type'), 200);
}

// ---- add by hand
function openManual(state = { type: 'credit', cid: null, q: '', amount: '' }) {
  flow.manual = state;
  const cs = S.get().customers.filter(c => !state.q || (c.name + ' ' + c.latin).toLowerCase().includes(state.q.toLowerCase()));
  const list = cs.map(c => `<li><button class="row" aria-pressed="${state.cid === c.id}" data-act="m-pick" data-id="${c.id}">${avatar(c)}<span class="info"><span class="name">${esc(nm(c))}</span></span><span class="amt num ${S.balance(c.id) ? '' : 'zero'}">${S.balance(c.id) ? money(S.balance(c.id)) : '—'}</span></button></li>`).join('');
  const addNew = state.q && !cs.some(c => nm(c).toLowerCase() === state.q.toLowerCase())
    ? `<li><button class="row" aria-pressed="${state.cid === 'new'}" data-act="m-pick" data-id="new"><span class="avatar new">+</span><span class="info"><span class="name">${esc(L.newNamed(state.q))}</span></span></button></li>` : '';
  openSheet(`<h2>${esc(L.manualTitle)}</h2>
    <div class="seg" style="margin-top:12px" role="group">
      <button class="credit" aria-pressed="${state.type === 'credit'}" data-act="m-type" data-type="credit">${esc(L.credit)}</button>
      <button class="payment" aria-pressed="${state.type === 'payment'}" data-act="m-type" data-type="payment">${esc(L.payment)}</button></div>
    <label class="field"><span>${esc(L.amount)}</span><input class="input amount-in num" id="m-amt" inputmode="numeric" pattern="[0-9]*" placeholder="₹0" value="${esc(state.amount)}" autocomplete="off"></label>
    <label class="field"><span>${esc(L.pickCustomer)}</span><input class="input" id="m-q" placeholder="${esc(L.search)}" value="${esc(state.q)}" autocomplete="off"></label>
    <div class="pick-list"><ul class="list">${addNew}${list}</ul></div>
    <div class="actions one sticky"><button class="btn primary full" data-act="m-go">${esc(L.go)}</button></div>`, 'manual');
}
function manualGo() {
  const m = flow.manual;
  m.amount = ($('#m-amt') || {}).value || m.amount;
  const amount = parseAmount(String(m.amount));
  if (!amount) { $('#m-amt').focus(); return; }
  if (!m.cid) { $('#m-q').focus(); return; }
  flow.pending = {
    type: m.type, amount, items: [], via: 'hand', transcript: '', candidates: [],
    cid: m.cid === 'new' ? null : m.cid,
    newName: m.cid === 'new' ? { name: m.q, latin: m.q } : null
  };
  showConfirm();
}

// ---- edit an entry
function openEdit(id) {
  const e = S.get().entries.find(x => x.id === id);
  if (!e) return;
  flow.edit = { id, type: e.type };
  openSheet(`<h2>${esc(L.edit)}</h2>
    <p class="sub">${esc(dateLabel(e.at, lang()))}${e.items.length || e.lines ? ' · ' + esc(entryItems(e).join(', ')) : ''}</p>
    ${e.consent ? `<button class="btn secondary full play-btn" data-act="play-consent" data-id="${esc(e.id)}">${icon('play', 20)}${esc(L.playConsent)}</button>` : ''}
    <div class="seg" role="group">
      <button class="credit" aria-pressed="${e.type === 'credit'}" data-act="e-type" data-type="credit">${esc(L.credit)}</button>
      <button class="payment" aria-pressed="${e.type === 'payment'}" data-act="e-type" data-type="payment">${esc(L.payment)}</button></div>
    <label class="field"><span>${esc(L.amount)}</span><input class="input amount-in num" id="e-amt" inputmode="numeric" value="${esc(e.amount)}" autocomplete="off"></label>
    ${e.transcript ? `<p class="said">${esc(L.youSaid)}: <q>${esc(e.transcript)}</q></p>` : ''}
    <div class="actions"><button class="btn danger" data-act="e-del">${esc(L.del)}</button><button class="btn primary" data-act="e-save">${esc(L.save)}</button></div>`, 'edit');
}

// ---- settings
// Unsaved edits survive a language change (the screen is re-rendered in the new language).
function captureSettingsDraft() {
  const shop = $('#s-shop');
  if (!shop) return;
  flow.settingsDraft = {
    shop: shop.value,
    upi: $('#s-upi').value,
    voice: $('[data-act="s-voice"]').getAttribute('aria-checked') === 'true',
    consent: $('[data-act="s-consent"]').getAttribute('aria-checked') === 'true'
  };
}
function viewSettings() {
  const s = S.get();
  const d = flow.settingsDraft || {};
  const shopVal = d.shop ?? s.shop.name;
  const upiVal = d.upi ?? s.shop.upi;
  const voiceOn = d.voice ?? !!s.voiceReplies;
  const consentVal = d.consent ?? consentOn();
  const langs = Object.entries(LANGS).map(([k, v]) => `<button aria-pressed="${s.lang === k}" data-act="s-lang" data-lang="${k}">${esc(v.label)}</button>`).join('');
  const theme = themePref();
  const themes = [['system', L.themeAuto], ['light', L.themeLight], ['dark', L.themeNight]]
    .map(([k, label]) => `<button aria-pressed="${theme === k}" data-act="s-theme" data-theme="${k}">${esc(label)}</button>`).join('');
  const user = API.session().user || {};
  const phone = String(user.phone || '').replace(/^(\d{5})(\d{5})$/, '$1 $2');
  return `<div class="sub-top"><button class="back" data-act="back" aria-label="${esc(L.back)}">${icon('back', 26)}</button><h1>${esc(L.settings)}</h1></div>
    <section class="profile settings-screen">
    <div class="set-account">
      <span class="set-avatar" aria-hidden="true">${esc(initial(user.name || s.shop.name))}</span>
      <div class="set-who"><b>${esc(user.name || s.shop.name)}</b>${phone ? `<span class="num">${esc(phone)}</span>` : ''}
        <span class="set-sync"><span id="sync-chip" class="sync-chip ${sync.status}">${esc(L.sync[sync.status])}</span><small id="last-backup" class="fineprint" hidden></small></span></div>
    </div>

    <h2 class="set-head">${esc(L.secShop)}</h2>
    <div class="set-group">
      <label class="set-field"><span>${esc(L.shopName)}</span><input class="input" id="s-shop" value="${esc(shopVal)}" autocomplete="off"></label>
      <label class="set-field"><span>${esc(L.upiId)}</span><input class="input" id="s-upi" value="${esc(upiVal)}" placeholder="${esc(L.upiPlaceholder)}" inputmode="email" spellcheck="false" autocomplete="off"><small>${esc(L.upiHint)}</small></label>
    </div>

    <h2 class="set-head">${esc(L.secLook)}</h2>
    <div class="set-group">
      <div class="set-field"><span>${esc(L.language)}</span><div class="seg three" role="group" aria-label="${esc(L.language)}">${langs}</div></div>
      <div class="set-field"><span>${esc(L.theme)}</span><div class="seg three" role="group" aria-label="${esc(L.theme)}">${themes}</div></div>
    </div>

    <h2 class="set-head">${esc(L.secVoice)}</h2>
    <div class="set-group">
      <div class="set-row"><span class="set-ic">${icon('speaker', 22)}</span><span class="set-txt"><b>${esc(L.voiceReplies)}</b><small>${esc(L.voiceHint)}</small></span>
        <button class="switch" role="switch" aria-checked="${voiceOn}" data-act="s-voice" aria-label="${esc(L.voiceReplies)}"></button></div>
      <div class="set-row"><span class="set-ic">${icon('mic', 22)}</span><span class="set-txt"><b>${esc(L.consentSetting)}</b></span>
        <button class="switch" role="switch" aria-checked="${consentVal}" data-act="s-consent" aria-label="${esc(L.consentSetting)}"></button></div>
    </div>

    <h2 class="set-head">${esc(L.secSecurity)}</h2>
    <div class="set-group">
      <button class="set-row set-link" data-act="change-pin"><span class="set-ic">${icon('lock', 22)}</span><span class="set-txt"><b>${esc(L.changePin)}</b></span><span class="set-chev" aria-hidden="true"></span></button>
      <button class="set-row set-link danger" data-act="logout"><span class="set-ic">${icon('logout', 22)}</span><span class="set-txt"><b>${esc(L.logout)}</b></span></button>
    </div>

    <p class="fineprint">${icon('lock', 14)} ${esc(L.privacy)}</p>
    <div class="actions set-save"><button class="btn primary" data-act="s-save">${icon('check', 22)}${esc(L.save)}</button></div></section>`;
}
// Settings is a full screen (Back returns to where it was opened from).
function openSettings() { closeSheet(); flow.settingsDraft = null; go('settings'); showLastBackup(); }
// When the server last received this shop's ledger (GET /shop). Offline, the line stays hidden.
async function showLastBackup() {
  const sess = API.session();
  if (role() !== 'shopkeeper' || !sess || sess.user.local || API.expired(sess) || !navigator.onLine) return;
  const info = await API.shopInfo();
  const el = $('#last-backup');
  if (!info || !info.syncedAt || !el || ui.view !== 'settings') return;
  el.textContent = L.lastBackup(dateLabel(new Date(info.syncedAt).getTime(), lang()));
  el.hidden = false;
}

// ---- change PIN (shopkeeper and customer)
function openChangePin(state = {}) {
  flow.pin = { error: '', busy: false, ...state };
  const p = flow.pin;
  const pinIn = auto => PIN_IN.replace('current-password', auto);
  openSheet(`<h2>${esc(L.changePin)}</h2>
    <form data-form="change-pin" class="login-form" novalidate>
      ${loginField('oldPin', L.pinOld, pinIn('current-password'))}
      ${loginField('newPin', L.pinNew, pinIn('new-password'))}
      ${loginField('newPin2', L.pinNew2, pinIn('new-password'))}
      ${p.error ? `<p class="login-err" role="alert">${esc(p.error)}</p>` : ''}
      <button class="btn primary full" type="submit" ${p.busy ? 'disabled' : ''}>${esc(p.busy ? L.loading : L.save)}</button>
    </form>
    <p class="fineprint">${icon('lock', 14)} ${esc(L.pinHint)}</p>`, 'change-pin');
}
async function submitChangePin(form) {
  const f = Object.fromEntries(new FormData(form));
  const oldPin = String(f.oldPin || '').trim(), newPin = String(f.newPin || '').trim(), newPin2 = String(f.newPin2 || '').trim();
  if (!/^\d{4,6}$/.test(oldPin) || !/^\d{4,6}$/.test(newPin)) return openChangePin({ error: L.err.invalid_pin });
  if (newPin !== newPin2) return openChangePin({ error: L.pinMismatch });
  openChangePin({ busy: true });
  try {
    await API.changePin(oldPin, newPin);
    closeSheet();
    toast(L.pinChanged); say(L.pinChanged);
  } catch (e) {
    if (!role()) { closeSheet(); render(); return; } // the session itself had ended: back to the login screen
    if (flow.sheet !== 'change-pin') return;
    openChangePin({ error: e.code === 'wrong_credentials' ? L.pinOldWrong : L.err[e.code] || L.err.generic });
  }
}

// ---------------------------------------------------------------- events
const actions = {
  'set-lang': el => { S.setPref('lang', el.dataset.lang); L = t(el.dataset.lang); root('home'); say(L.tagline); },
  home: () => { closeSheet(); root('home'); },
  edit: el => openEdit(el.dataset.id),
  open: el => { closeSheet(); go('customer', el.dataset.id); },
  reminders: () => openReminders(false),
  settings: () => openSettings(),
  profile: () => openProfile(),
  'pf-locate': () => profileLocate(),
  'pf-save': () => profileSave(),
  'pf-clear': el => {
    if (!ui.pf) return;
    ui.pf.address = ($('#pf-addr') || {}).value ?? ui.pf.address;
    if (el.dataset.what === 'location') { ui.pf.lat = null; ui.pf.lng = null; } else ui.pf[el.dataset.what] = null;
    render();
  },
  type: () => openType(),
  manual: () => openManual(),
  'stop-listen': () => V.stopListening(false),
  'cancel-listen': () => { cancelListening(); hideListen(); },
  'close-sheet': () => closeSheet(),
  'ear-listen': () => { if (earHandler && flow.sheet) { V.stopSpeaking(); flow.micBlocked = false; listenInSheet(earHandler, earLabel); } },
  'pick-cid': el => { flow.pending.cid = el.dataset.id; cancelListening(); proceed(); },
  'add-new-name': () => { const v = ($('#new-name') || {}).value; if (v && v.trim()) { flow.pending.newName = { name: v.trim(), latin: v.trim() }; cancelListening(); proceed(); } },
  'amount-go': () => { const v = parseAmount(($('#amt') || {}).value || ''); if (v) { flow.pending.amount = v; flow.pending.fromBill = false; cancelListening(); proceed(); } else $('#amt').focus(); },
  choose: el => { cancelListening(); choose(+el.dataset.i); },
  'choose-new': () => {
    const p = flow.pending; cancelListening();
    p.candidates = [];
    if (p.newGuess) { p.newName = p.newGuess; p.newGuess = null; return proceed(); }
    return askName(); // only a first name was said, and it's already taken: ask for the full name
  },
  'confirm-yes': () => { cancelListening(); V.stopSpeaking(); confirmYes(); },
  'confirm-no': () => { cancelListening(); V.stopSpeaking(); confirmNo(); },
  'flip-type': () => { const p = flow.pending; cancelListening(); p.fixes = []; p.type = p.type === 'credit' ? 'payment' : 'credit'; showConfirm(); },
  'fix-amount': () => { cancelListening(); V.stopSpeaking(); flow.pending.fixes = []; flow.pending.fromBill = false; askAmount(); },
  'undo-entry': el => { $('#toast').classList.remove('on'); undoEntries(el.dataset.id.split(',')); },
  'batch-yes': () => { cancelListening(); V.stopSpeaking(); batchYes(); },
  'undo-yes': () => { cancelListening(); undoYes(); },
  example: el => submitTyped(el.dataset.text),
  'toggle-remind': el => { const id = el.dataset.id; const pk = ui.remind.picked; pk.has(id) ? pk.delete(id) : pk.add(id); ui.remind.queue = null; ui.remind.idx = 0; render(); },
  'send-start': () => {
    saveUpi();
    ui.remind.queue = S.dueList().filter(x => ui.remind.picked.has(x.c.id)).map(x => x.c.id);
    ui.remind.idx = 0;
    actions['send-next']();
  },
  'send-next': () => {
    const q = ui.remind.queue;
    if (!q || ui.remind.idx >= q.length) return;
    openWhatsApp(S.customer(q[ui.remind.idx]));
    ui.remind.idx++;
    render();
  },
  'remind-one': el => { closeSheet(); openWhatsApp(S.customer(el.dataset.id)); render(); },
  'share-pdf': el => { const c = S.customer(el.dataset.id); if (c) sharePdf(c).then(() => render()); },
  'm-type': el => { flow.manual.type = el.dataset.type; flow.manual.amount = $('#m-amt').value; openManual(flow.manual); },
  'm-pick': el => { flow.manual.cid = el.dataset.id; flow.manual.amount = $('#m-amt').value; openManual(flow.manual); },
  'm-go': () => manualGo(),
  'e-type': el => { flow.edit.type = el.dataset.type; document.querySelectorAll('[data-act="e-type"]').forEach(b => b.setAttribute('aria-pressed', b.dataset.type === el.dataset.type)); },
  'e-save': () => {
    const v = parseAmount($('#e-amt').value);
    if (!v) { $('#e-amt').focus(); return; }
    const e = S.updateEntry(flow.edit.id, { amount: v, type: flow.edit.type });
    closeSheet(); ui.flash = 'e-' + e.id; render();
  },
  'e-del': () => { const id = flow.edit.id; closeSheet(); undoEntry(id); },
  // Language applies at once: the whole screen (and the app) switches; typed-but-unsaved fields are kept.
  's-lang': el => {
    if (el.dataset.lang === lang()) return;
    captureSettingsDraft();
    S.setPref('lang', el.dataset.lang); L = t(el.dataset.lang); render();
  },
  // Theme applies at once too; no re-render needed, just move the pressed state.
  's-theme': el => {
    setTheme(el.dataset.theme);
    document.querySelectorAll('[data-act="s-theme"]').forEach(b => b.setAttribute('aria-pressed', b === el));
  },
  's-voice': el => { el.setAttribute('aria-checked', el.getAttribute('aria-checked') !== 'true'); },
  's-consent': el => { el.setAttribute('aria-checked', el.getAttribute('aria-checked') !== 'true'); },
  back: () => { flow.settingsDraft = null; closeSheet(); popView(); },
  'weekly-send': () => {
    const list = weeklyDue() || [];
    S.setPref('weeklyAt', Date.now());
    openReminders(false);
    ui.remind.picked = new Set(list.map(x => x.c.id)); // exactly the customers the prompt counted
    render(); window.scrollTo({ top: 0 });
    say(L.remindSay(list.length, list.reduce((a, x) => a + x.bal, 0)));
  },
  'weekly-later': () => { S.setPref('weeklyAt', Date.now() - WEEK + 86400000); render(); }, // ask again tomorrow
  'login-tab': el => { ui.login = { tab: el.dataset.tab, mode: 'login', error: '', busy: false }; render(); },
  'login-mode': el => { ui.login.mode = el.dataset.mode; ui.login.error = ''; render(); },
  'login-lang': el => { S.setPref('lang', el.dataset.lang); L = t(el.dataset.lang); render(); },
  logout: () => doLogout(),
  'change-pin': () => openChangePin(),
  invite: el => inviteCustomer(el.dataset.id),
  'invite-send': () => { if (flow.invite) window.open(`https://wa.me/91${flow.invite.phone}?text=${encodeURIComponent(flow.invite.msg)}`, '_blank', 'noopener'); },
  'portal-open': el => openPortalShop(el.dataset.id),
  'portal-back': () => { ui.portal.open = null; ui.portal.detail = null; loadPortal(); },
  'portal-listen': () => {
    const p = ui.portal;
    if (p.open && p.detail) return say(L.custShopSay(lang() === 'en' ? p.detail.shop.latin || p.detail.shop.name : p.detail.shop.name, p.detail.balance));
    say(L.custSay(p.totalDue || 0, (p.shops || []).filter(x => x.balance > 0).length));
  },
  'qty-dec': el => changeQty(+el.dataset.i, -1),
  'qty-inc': el => changeQty(+el.dataset.i, +1),
  'phone-yes': () => { cancelListening(); V.stopSpeaking(); savePhone(); },
  xray: el => {
    flow.xray = !flow.xray;
    const box = $('#xray');
    if (box) box.hidden = !flow.xray;
    el.setAttribute('aria-expanded', flow.xray);
    if (flow.xray && box) box.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  },
  stock: () => openInventory(false),
  inventory: () => openInventory(false),
  ...invActions,
  trends: () => openTrends('week'),
  'trend-period': el => openTrends(el.dataset.p),
  'send-order': () => sendOrder(),
  'undo-sale': el => {
    $('#toast').classList.remove('on');
    const sale = S.removeSale(el.dataset.id);
    if (!sale) return;
    V.chime('undo'); render();
    const m = L.undone(`${L.cashLbl} ${money(sale.total)}`); toast(m, 'warn'); say(m);
  },
  'undo-stock': () => { $('#toast').classList.remove('on'); undoStock(); },
  'price-yes': () => { cancelListening(); V.stopSpeaking(); savePrice(); },
  'use-bill': () => { const p = flow.pending; cancelListening(); V.stopSpeaking(); p.amount = p.bill.total; p.fromBill = true; p.fixes = []; showConfirm(); },
  'ip-go': () => { const v = parseAmount(($('#ip') || {}).value || ''); if (!v) { $('#ip').focus(); return; } cancelListening(); learnItem(flow.itemLine, v, flow.pending); proceed(); },
  'ip-skip': () => { cancelListening(); flow.itemLine.skip = true; proceed(); },
  counter: () => (counter.on ? stopCounter() : startCounter()),
  munim: () => (munim.on ? stopMunim() : startMunim()),
  unmatched: () => openUnmatched(),
  'upi-pick': el => { cancelListening(); upiAssign(el.dataset.id); },
  'upi-other': () => { cancelListening(); upiOther(); },
  'upi-later': () => { cancelListening(); upiLater(); },
  'consent-stop': () => { if (flow.consent && flow.consent.rec) flow.consent.rec.stop(); },
  'consent-skip': () => { V.stopSpeaking(); closeSheet(); },
  'play-consent': el => { R.playClip(el.dataset.id).then(ok => { if (!ok) toast(L.noRecorder, 'warn'); }); },
  's-save': () => {
    const s = S.get();
    const shop = $('#s-shop').value.trim() || s.shop.name;
    S.setShop({ name: shop, latin: shop === s.shop.name ? s.shop.latin : shop, upi: $('#s-upi').value.trim() });
    S.setPref('voiceReplies', $('[data-act="s-voice"]').getAttribute('aria-checked') === 'true');
    S.setPref('consent', $('[data-act="s-consent"]').getAttribute('aria-checked') === 'true');
    flow.settingsDraft = null;
    popView();
    toast(L.settingsSaved);
  },
};

function saveUpi() { const i = $('#upi'); if (i) S.setShop({ upi: i.value.trim() }); }

document.addEventListener('click', ev => {
  const el = ev.target.closest('[data-act]');
  if (!el || el.disabled) return;
  if (el.id === 'mic') return; // handled by pointer events
  const fn = actions[el.dataset.act];
  if (fn) { ev.preventDefault(); fn(el); }
});

document.addEventListener('submit', ev => {
  if (ev.target.dataset.form === 'login') { ev.preventDefault(); submitLogin(ev.target); return; }
  if (ev.target.dataset.form === 'change-pin') { ev.preventDefault(); submitChangePin(ev.target); return; }
  if (ev.target.dataset.form === 'type') { ev.preventDefault(); submitTyped($('#type-in').value); }
});

document.addEventListener('input', ev => {
  if (ev.target.id === 'm-q') {
    const pos = ev.target.selectionStart;
    flow.manual.q = ev.target.value; flow.manual.amount = $('#m-amt').value;
    openManual(flow.manual);
    const q = $('#m-q'); q.focus(); q.setSelectionRange(pos, pos);
  }
  if (ev.target.id === 'upi') { saveUpi(); }
});
document.addEventListener('change', ev => {
  if (ev.target.id === 'upi') render();
  if (ev.target.id === 'pf-logo' || ev.target.id === 'pf-photo') profileImage(ev.target);
});

document.addEventListener('keydown', ev => {
  if (ev.key === 'Enter') {
    if (ev.target.id === 'amt') actions['amount-go']();
    if (ev.target.id === 'new-name') actions['add-new-name']();
    if (ev.target.id === 'm-amt') actions['m-go']();
    if (ev.target.id === 'e-amt') actions['e-save']();
  }
  if (ev.key === 'Escape') {
    if ($('#listen').classList.contains('on')) { cancelListening(); hideListen(); }
    else closeSheet();
  }
  // Hold Space to talk (desktop)
  if (ev.code === 'Space' && !ev.repeat && !flow.sheet && S.get().lang && !/INPUT|TEXTAREA|BUTTON/.test(document.activeElement.tagName) && !$('#listen').classList.contains('on')) {
    ev.preventDefault(); holding = true; downAt = Date.now(); startCommand();
  }
});
document.addEventListener('keyup', ev => {
  if (ev.code === 'Space' && holding) { holding = false; if (Date.now() - downAt > 450) V.stopListening(false); }
});

// Mic: hold to talk, or tap to talk until you stop speaking.
document.addEventListener('pointerdown', ev => {
  const mic = ev.target.closest('#mic');
  if (!mic) return;
  ev.preventDefault();
  holding = true; downAt = Date.now();
  startCommand();
});
const release = () => { if (!holding) return; holding = false; if (Date.now() - downAt > 450) V.stopListening(false); };
document.addEventListener('pointerup', release);
document.addEventListener('pointercancel', release);
document.addEventListener('contextmenu', ev => { if (ev.target.closest('#mic')) ev.preventDefault(); });

// ---------------------------------------------------------------- theme
// 'system' follows the phone's dark-mode setting; 'light' / 'dark' are chosen in Settings.
const darkQuery = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
const themePref = () => S.get().theme || 'system';
const isDark = () => document.documentElement.dataset.theme === 'dark';
function applyTheme() {
  const t = themePref();
  const dark = t === 'dark' || (t === 'system' && !!(darkQuery && darkQuery.matches));
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', dark ? '#15161A' : '#F7F5F0');
}
function setTheme(v) { S.setPref('theme', v); applyTheme(); }
if (darkQuery && darkQuery.addEventListener) darkQuery.addEventListener('change', () => { applyTheme(); });

// ---------------------------------------------------------------- back button
// Android Back climbs one level at a time: open sheet -> screen -> home. From home it leaves the app.
// Only the native build has the App plugin; in a browser the Back button is the browser's own.
function goBack() {
  if (flow.sheet) { closeSheet(); return true; }
  if (role() === 'customer' && ui.portal && ui.portal.open) { ui.portal.open = null; ui.portal.detail = null; render(); window.scrollTo({ top: 0 }); return true; }
  if (role() === 'shopkeeper' && (ui.view !== 'home' || ui.hist.length)) { popView(); return true; }
  return false;
}
function setupBackButton() {
  const AppPlugin = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.App;
  if (!AppPlugin || !AppPlugin.addListener) return;
  AppPlugin.addListener('backButton', () => { if (!goBack()) AppPlugin.exitApp(); });
}

// ---------------------------------------------------------------- boot
const params = new URLSearchParams(location.search);
S.load();
// Demo mode is gone: a demo session and its demo ledger left by an older version are removed here.
const oldSess = API.session();
if (oldSess && oldSess.user && oldSess.user.local) { API.setSession(null); S.replaceState({}, null); }
const bootSess = API.session();
API.whenLoggedOut(() => { if (!flow.sheet) render(); });
setInterval(() => { if (role() && API.expired() && navigator.onLine && !flow.sheet && $('#listen').hidden) render(); }, 60000);
syncCatalog();
if (params.get('lang') && LANGS[params.get('lang')]) S.setPref('lang', params.get('lang'));
applyTheme();
setupBackButton();
render();
// Check the stored login with the server once per start: a disabled account or a PIN
// changed on another phone ends here, not at the next backup. Offline, nothing happens.
if (bootSess && !bootSess.user.local && navigator.onLine && !API.expired(bootSess)) {
  API.refreshMe().then(changed => { if (changed && !flow.sheet) render(); }, () => {});
}
pingShop(true); // the shop shows online to its customers as soon as the app opens

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}
