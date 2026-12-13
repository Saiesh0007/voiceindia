// Bolo Khata — the voice flow and screens.
// One core loop: speak -> understand -> read back -> "haan" -> saved.

import * as S from './store.js';
import { t, LANGS, money, dateLabel, shortDate } from './i18n.js';
import { parseBest, parseYesNo, parseAmount, parseChoice, parseName, parseLater, setCatalog, wakeSplit, phoneIn, digitsIn, langFromReply, roleFromReply, accountReply, nameFromReply, dateFromReply, promiseAmount } from './parser.js';
import { priceLines, unitPrice, toBase } from './pricing.js';
import { matchPayment } from './match.js';
import { stockDelta, lowStock, lowAt, trends, baseQty } from './insights.js';
import * as V from './voice.js';
import * as R from './recorder.js';
import * as API from './api.js';
import { shrinkImage } from './images.js';
import { lastClearing, clears, receiptNo } from './receipt.js';
import { detectLang } from './langdetect.js';
import { key as tkey } from './translit.js';

const $ = sel => document.querySelector(sel);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const wait = ms => new Promise(r => setTimeout(r, ms));

const lang = () => S.get().lang || 'hi';
let L = t('hi');
const nm = c => (c ? (lang() === 'en' ? c.latin || c.name : c.name) : '');
const firstWord = c => nm(c).split(/\s+/)[0];

const ui = { view: 'home', cid: null, flash: null, remind: { picked: null, queue: null, idx: 0 }, login: { tab: 'shop', mode: 'login', error: '', busy: false }, portal: null };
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
  shop: '<path d="M4 10v10h16V10"/><path d="M3 10 5 4h14l2 6"/><path d="M3 10a3 3 0 0 0 6 0 3 3 0 0 0 6 0 3 3 0 0 0 6 0M10 20v-5h4v5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  minus: '<path d="M5 12h14"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  cart: '<path d="M3 4h2.5l2.2 10.5h10.6L20.5 7H6.6"/><circle cx="9.5" cy="19" r="1.4"/><circle cx="17" cy="19" r="1.4"/>'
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
    (opts.undo ? `<button data-act="${opts.act || 'undo-entry'}" data-id="${esc(opts.undo)}">${esc(L.undo)}</button>` : '') +
    `<button class="toast-x" data-act="toast-close" aria-label="${esc(L.close)}">${icon('close', 18, 2.4)}</button>`;
  el.style.transform = ''; el.style.opacity = '';
  requestAnimationFrame(() => el.classList.add('on'));
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('on'), opts.undo ? 7000 : 4200);
}

function hideToast() {
  const el = $('#toast');
  clearTimeout(toastTimer);
  el.style.transform = ''; el.style.opacity = '';
  el.classList.remove('on', 'dragging');
}
// Swipe a message away: sideways or up.
if (typeof document !== 'undefined') {
  let sw = null;
  document.addEventListener('pointerdown', e => {
    const el = e.target.closest && e.target.closest('#toast.on');
    if (!el || e.target.closest('button')) return;
    sw = { x: e.clientX, y: e.clientY, id: e.pointerId, dx: 0, dy: 0 };
    el.classList.add('dragging');
    clearTimeout(toastTimer);
  });
  document.addEventListener('pointermove', e => {
    if (!sw || e.pointerId !== sw.id) return;
    sw.dx = e.clientX - sw.x; sw.dy = Math.min(0, e.clientY - sw.y);
    const el = $('#toast');
    el.style.transform = `translate(calc(-50% + ${sw.dx}px), ${sw.dy}px)`;
    el.style.opacity = String(Math.max(0.2, 1 - Math.max(Math.abs(sw.dx) / 220, -sw.dy / 90)));
  });
  const end = e => {
    if (!sw || e.pointerId !== sw.id) return;
    const gone = Math.abs(sw.dx) > 70 || sw.dy < -36;
    sw = null;
    const el = $('#toast');
    el.classList.remove('dragging');
    if (gone) return hideToast();
    el.style.transform = ''; el.style.opacity = '';
    toastTimer = setTimeout(hideToast, 3000);
  };
  document.addEventListener('pointerup', end);
  document.addEventListener('pointercancel', end);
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
    app.className = 'app no-dock'; app.innerHTML = viewLogin(); return;
  }
  if (sess.user.role === 'customer') { app.className = 'app no-dock'; app.innerHTML = viewPortal(); return; }
  if (!sess.shop || S.get().shopId !== sess.shop.id) {
    app.className = 'app no-dock';
    app.innerHTML = `<div class="portal"><p class="sub" style="padding:40px 16px">${esc(L.loading)}</p></div>`;
    if (!ui.loading) loadShop(sess).then(render, () => { API.setSession(null); ui.login.error = L.err.offline; ui.login.offline = true; render(); });
    return;
  }
  if (ui.view === 'customer' && !S.customer(ui.cid)) ui.view = 'home';
  const html = ui.view === 'customer' ? viewCustomer() : ui.view === 'reminders' ? viewReminders() : ui.view === 'profile' ? viewProfile()
    : ui.view === 'inventory' ? viewInventory() : ui.view === 'orders' ? viewOrders() : viewHome();
  const noDock = ui.view === 'reminders' || ui.view === 'profile';
  const dock = noDock ? '' : viewDock();
  app.className = 'app' + (noDock ? ' no-dock' : '');
  app.innerHTML = (expiredOffline ? `<div class="offline-banner" role="status">${esc(L.offlineGrace)}</div>` : '') +
    (sess.user.local ? `<div class="offline-banner" role="status">${esc(L.offlineDemoNote)}</div>` : '') + html + dock;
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
    ${obPanel(true)}
    <h2>या अपनी भाषा चुनें · Or choose your language</h2>
    <p class="sub">भाषा बाद में बदल सकते हैं</p>
    ${langs}
    <button class="lang-btn auto" data-act="auto-lang"><strong>${icon('mic', 20, 2.2)} अपने-आप पहचानें</strong><small>बोलकर · Detect from my voice</small></button>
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
  const lowN = lowStock(s.stock, cat()).length;
  const row = ({ c, bal, days }) => {
    const late = days !== null && days >= 21;
    const meta = [c.note && (lang() === 'en' ? c.noteLatin || c.note : c.note), bal > 0 ? L.since(days || 0) : L.noDue].filter(Boolean).join(' · ');
    return `<li><button class="row" data-act="open" data-id="${c.id}" data-flash="c-${c.id}">
      ${avatar(c)}<span class="info"><span class="name">${esc(nm(c))}</span><span class="meta ${late ? 'late' : ''}">${esc(meta)}</span></span>
      <span class="amt num ${bal === 0 ? 'zero' : bal < 0 ? 'adv' : ''}">${bal === 0 ? '—' : money(bal)}</span></button></li>`;
  };
  return `<header class="top">
      <div class="brand"><button class="logo-btn" data-act="profile" aria-label="${esc(L.profileTitle)}">${shopLogo()}</button><div><h1>${esc(lang() === 'en' ? s.shop.latin || s.shop.name : s.shop.name)}</h1><p>${esc(L.appName)} · <span id="sync-chip" class="sync-chip ${sync.status}">${esc((API.session() || { user: {} }).user.local ? L.syncLocal : L.sync[sync.status])}</span></p></div></div>
      <div class="top-actions">
        <button class="icon-btn ${counter.on ? 'on' : ''}" data-act="counter" aria-pressed="${counter.on}" aria-label="${esc(L.counter)}">${icon('speaker', 22)}</button>
        <button class="icon-btn" data-act="reminders" aria-label="${esc(L.remindersTitle)}">${icon('bell')}${anyToRemind ? '<span class="dot"></span>' : ''}</button>
        <button class="icon-btn" data-act="settings" aria-label="${esc(L.settings)}">${icon('gear', 22)}</button>
      </div>
    </header>
    ${langNote()}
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

// The bottom bar: type · stock · the big mic · shop profile · by hand
function viewDock() {
  const lowN = lowStock(S.get().stock, cat()).length;
  const inv = ui.view === 'inventory', ords = ui.view === 'orders';
  const ordN = newOrders().length + openNotes().length;
  return `<nav class="dock five" aria-label="${esc(L.appName)}">
    <button class="side ${ords ? 'on' : ''}" data-act="orders" aria-current="${ords ? 'page' : 'false'}"><span>${icon('cart', 24)}${ordN ? `<b class="side-badge num new" aria-label="${esc(L.ordNewH)}">${ordN}</b>` : ''}</span><span>${esc(L.ordersBtn)}</span></button>
    <button class="side ${inv ? 'on' : ''}" data-act="inventory" aria-current="${inv ? 'page' : 'false'}"><span>${icon('box', 24)}${lowN ? `<b class="side-badge num" aria-label="${esc(L.lowCount(lowN))}">${lowN}</b>` : ''}</span><span>${esc(L.stockTitle)}</span></button>
    <div class="mic-wrap"><button class="mic" id="mic" aria-label="${esc(L.holdToTalk)}">${icon('mic', 38, 2.2)}</button><span>${esc(L.holdToTalk)}</span></div>
    <button class="side" data-act="type"><span>${icon('keyboard', 24)}</span><span>${esc(L.type)}</span></button>
    <button class="side" data-act="manual"><span>${icon('keypad', 24)}</span><span>${esc(L.keypad)}</span></button>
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
    const flagged = inbox.notes.some(n => n.kind === 'wrong' && n.status === 'open' && n.entryId === e.id);
    return `<li><button class="entry${flagged ? ' flagged' : ''}" data-act="edit" data-id="${e.id}" data-flash="e-${e.id}">
      <span class="dir ${e.type}">${icon(e.type === 'credit' ? 'up' : 'down', 20, 2.4)}</span>
      <span class="info"><span class="title">${esc(title)}</span>${flagged ? `<span class="flag-tag">${icon('alert', 13, 2.4)}${esc(L.flaggedTag)}</span>` : ''}<span class="meta">${esc(dateLabel(e.at, lang()))}${via ? ' · ' + esc(via) : ''}${e.consent ? ` · <span class="consent-tag">${icon('mic', 13, 2.4)}${esc(L.consentTag)}</span>` : ''}</span></span>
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
      ${promiseOf(c.id) ? `<div class="promise-line">${icon('clock', 16, 2.4)}${esc(L.promiseLine(dueDateText(promiseOf(c.id).dueDate)))}${promiseOf(c.id).amount ? ' · ' + money(promiseOf(c.id).amount) : ''}</div>` : ''}
      <button class="btn whatsapp full" data-act="remind-one" data-id="${c.id}">${icon('send', 22)}${esc(L.remindSingle)}</button>
      <button class="btn secondary full pdf-btn" data-act="share-pdf" data-id="${c.id}">${icon('file', 20)}${esc(L.pdfBtn)}</button>` : ''}
      ${bal <= 0 && hasClearing(c.id) ? `<div class="rcpt-line">${icon('check', 18, 2.6)}${esc(L.rcptReady)}</div>
      <button class="btn whatsapp full rcpt-btn" data-act="rcpt-wa" data-id="${c.id}">${icon('send', 22)}${esc(L.rcptWa)}</button>
      <button class="btn secondary full rcpt-pdf-btn" data-act="rcpt-pdf" data-id="${c.id}">${icon('file', 20)}${esc(L.rcptPdf)}</button>` : ''}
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
  if (!ui.remind.picked) ui.remind.picked = new Set(due.filter(x => S.remindedDays(x.c.id) !== 0 && !promisedAhead(x.c.id)).map(x => x.c.id));
  const picked = ui.remind.picked;
  const chosen = due.filter(x => picked.has(x.c.id));
  const sum = chosen.reduce((a, x) => a + x.bal, 0);
  const q = ui.remind.queue;
  const rows = due.map(({ c, bal, days }) => {
    const r = S.remindedDays(c.id);
    const on = picked.has(c.id);
    const pr = promiseOf(c.id);
    const meta = (r === 0 ? L.remindedToday : r !== null ? L.remindedAgo(r) : L.since(days || 0)) + (pr ? ' · ' + L.promiseLine(dueDateText(pr.dueDate)) : '');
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
    ${munimBar(false)}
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
function buildStatement(c, bal, mode) {
  const s = S.get();
  const cl = c.lang && t(c.lang) ? c.lang : lang();
  const shopPhone = ((API.session() || {}).user || {}).phone;
  return assembleStatement({
    cl, list: s.entries.filter(e => e.cid === c.id), bal, mode,
    shop: cl === 'en' ? s.shop.latin || s.shop.name : s.shop.name, name: cl === 'en' ? c.latin || c.name : c.name,
    noBase: String(c.id), phone: c.phone ? fmtPhone(c.phone) : '', shopPhone: shopPhone ? fmtPhone(shopPhone) : '',
    upi: s.shop.upi || '', logo: profile().logo, address: profile().address
  });
}
/**
 * The statement both outputs are made from. mode 'receipt' is the no-dues receipt: the udhaar that
 * the last clearing payment closed, up to and including that payment (null if nothing was ever cleared).
 */
function assembleStatement({ cl, list, bal, mode, shop, name, noBase, phone, shopPhone, upi, logo, address }) {
  const LL = t(cl);
  list = list.slice().sort((x, y) => new Date(x.at) - new Date(y.at));
  let shown, rc = null;
  if (mode === 'receipt') {
    rc = lastClearing(list);
    if (!rc) return null;
    shown = list.slice(rc.start, rc.idx + 1).slice(-STATEMENT_MAX);
    bal = rc.balAt;
  } else {
    let run = 0, start = 0;
    list.forEach((e, i) => { const before = run; run += e.type === 'credit' ? Number(e.amount) : -Number(e.amount); if (before <= 0 && run > 0) start = i; });
    shown = list.slice(start).slice(-STATEMENT_MAX); // since the balance last went from clear to owing
  }
  const credits = shown.filter(e => e.type === 'credit').reduce((x, e) => x + Number(e.amount), 0);
  const paid = shown.filter(e => e.type === 'payment').reduce((x, e) => x + Number(e.amount), 0);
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
  const now = rc ? new Date(rc.entry.at) : new Date();
  const no = rc ? receiptNo(rc.entry)
    : `BK-${noBase.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8)}-${String(now.getFullYear()).slice(2)}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`;
  const rows = shown.map(e => ({
    at: new Date(e.at).getTime(), type: e.type, via: e.via, amount: Number(e.amount),
    details: e.type === 'payment' ? [] : e.lines && e.lines.length ? e.lines.map(item_) : (e.items || []).length ? [e.items.map(itemName_).join(', ')] : []
  }));
  const st = {
    lang: cl, LL, shop, name, no, now, rows, opening, credits, paid, bal, signed, logo, address,
    phone, shopPhone, upi: rc ? '' : upi,
    dateText: `${shortDate(now.getTime(), cl)} ${now.getFullYear()}`,
    labels: {
      title: rc ? LL.rcptTitle : LL.billTitle, no: LL.billNo, date: LL.billDate, customer: LL.billCustomer, shopPhone: LL.billShopPhone,
      opening: LL.billOpening, credit: LL.stmtCredit, paid: LL.stmtPaid, totalCredit: LL.billTotalCredit, totalPaid: LL.billTotalPaid,
      due: LL.billDue, pay: LL.billPay, footer: LL.billFooter, colDate: LL.pdfColDate, colDetails: LL.pdfColDetails, note: rc ? LL.rcptKeep : LL.pdfNote
    }
  };
  if (rc) {
    st.receipt = { amount: Number(rc.entry.amount), owed: rc.owed, at: now.getTime(), via: rc.entry.via, paidOn: LL.rcptPaidOn(`${st.dateText}, ${clock(now)}`) };
    st.labels.stamp = LL.rcptStamp;
  }
  return st;
}
const clock = d => d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true }).replace(/\s?(am|pm)/i, (m, p) => ' ' + p.toLowerCase());
// The no-dues receipt as WhatsApp text: short, with the number and the date, so it works as proof.
const hasClearing = cid => !!lastClearing(S.get().entries.filter(e => e.cid === cid).sort((x, y) => x.at - y.at));
function receiptText(st) {
  const LL = st.LL, r = st.receipt, rule = '──────────────';
  return [
    LL.billGreeting(st.name),
    `*${st.shop}*`,
    `*${LL.rcptTitle}* · ${LL.billNo} ${st.no}`,
    `${LL.billCustomer}: ${st.name}${st.phone ? ` (${st.phone})` : ''}`,
    st.shopPhone ? `${LL.billShopPhone}: ${st.shopPhone}` : '',
    rule,
    `${LL.rcptOwed}: ${money(r.owed)}`,
    `${LL.stmtPaid}${r.via === 'upi' ? ' (UPI)' : ''}: ${money(r.amount)}`,
    r.paidOn,
    `*${LL.billDue}: ${st.signed(st.bal)}*`,
    rule,
    `✅ ${LL.rcptStamp}`,
    LL.rcptKeep,
    LL.billFooter
  ].filter(Boolean).join('\n');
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
async function sharePdf(c, mode) {
  const bal = S.balance(c.id);
  const st = buildStatement(c, bal, mode);
  if (!st) return;
  const ok = await sharePdfFile(st, c.latin || c.name, mode === 'receipt' ? st.LL.rcptShareText(st.name, st.shop, st.no) : st.LL.pdfShareText(st.name, st.shop, money(bal)));
  if (ok && bal > 0 && mode !== 'receipt') S.markReminded(c.id, bal);
}
/** Make the PDF and hand it to the share sheet (WhatsApp), or download it where files can't be shared. */
async function sharePdfFile(st, who, text) {
  if (pdfBusy) return false;
  pdfBusy = true;
  toast(L.pdfMaking);
  try {
    const { statementPdf } = await import('./statement-pdf.js');
    const blob = await statementPdf(st);
    const d = st.now;
    const slug = String(who || 'customer').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'customer';
    const fname = `Bolo-Khata-${st.receipt ? 'Receipt-' : ''}${slug}-${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}.pdf`;
    const file = new File([blob], fname, { type: 'application/pdf' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file], title: fname, text }); }
      catch (e) { if (e && e.name === 'AbortError') return false; throw e; }
    } else {
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = fname; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
      toast(L.pdfSaved);
    }
    return true;
  } catch (e) {
    console.error(e);
    toast(L.pdfFailed, 'warn');
    return false;
  } finally { pdfBusy = false; }
}
function waOpen(phone, text) {
  phone = (phone || '').replace(/\D/g, '');
  if (phone.length === 10) phone = '91' + phone;
  window.open(`https://wa.me/${phone}?text=${encodeURIComponent(text)}`, '_blank', 'noopener');
}
function sendReceiptWa(c) {
  const st = buildStatement(c, S.balance(c.id), 'receipt');
  if (st) waOpen(c.phone, receiptText(st));
}
// After a payment clears all udhaar: offer the receipt (a sheet), or just say it when hands-free.
function offerReceipt(c, msg) {
  const name = nm(c);
  if (always()) { const m = `${msg} ${L.clearedSay(name)}`; toast(m, 'ok'); return say(m); }
  openSheet(`<div class="cleared-mark">${icon('check', 34, 2.6)}</div>
    <h2>${esc(L.clearedTitle(name))}</h2>
    <p class="sub">${esc(L.clearedHint)}</p>
    <div class="actions one"><button class="btn whatsapp full" data-act="rcpt-wa" data-id="${c.id}">${icon('send', 22)}${esc(L.rcptWa)}</button></div>
    <div class="actions one"><button class="btn secondary full" data-act="rcpt-pdf" data-id="${c.id}">${icon('file', 20)}${esc(L.rcptPdf)}</button></div>
    <div class="actions one"><button class="btn secondary full later-btn" data-act="close-sheet">${esc(L.later)}</button></div>`, 'cleared');
  return say(`${msg} ${L.rcptAsk}`);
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
  waOpen(c.phone, text);
  S.markReminded(c.id, S.balance(c.id));
}

// ---------------------------------------------------------------- listening overlay
function showListen() {
  const el = $('#listen');
  el.innerHTML = `<div class="listen-inner">
    <p class="status"><span class="rec"></span><span id="l-status">${esc(L.listening)}</span></p>
    <p class="transcript placeholder" id="l-text">${esc(L.examples[0])}…</p>
    <div class="chips" id="l-chips"></div>
    <div class="stage"><div class="pulse"><i></i><i></i><i></i>
      <button class="mic" data-act="stop-listen" aria-label="${esc(L.tapToStop)}">${icon('mic', 48, 2.2)}</button></div></div>
    ${bars(7)}
    <p class="hint">${esc(L.tapToStop)}</p>
    <div class="row-actions"><button data-act="cancel-listen">${esc(L.cancel)}</button></div>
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
  autoLang(res.alternatives[0]);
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
    case 'open_page': flow.failures = 0; return openPage(p.mode);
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
  // a price said for one ("5 पैकेट केचप, एक 10 रुपये का"): learn ₹10 a packet, the bill is 5 × ₹10
  for (const l of (p.lines || [])) if (!l.id && l.newItem && !l.skip && l.each) learnItem(l, l.each, p);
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
function openPriceList() {
  const items = Object.values(cat()).filter(it => it.unit).sort((a, b) => (b.custom - a.custom));
  const rows = items.map(it => `<li class="price-row"><span class="info"><span class="name">${esc(it.name[lang()] || it.name.hi)}${it.custom ? ` <span class="badge">${esc(L.newItem)}</span>` : ''}</span>
      <span class="meta">${esc(L.perUnit(unitName(it.unit)))}</span></span>
      <input class="input price-in num" data-pid="${esc(it.id)}" inputmode="decimal" value="${it.price === null || it.price === undefined ? '' : esc(it.price)}" placeholder="₹" aria-label="${esc(it.name[lang()] || it.name.hi)}"></li>`).join('');
  openSheet(`<h2>${esc(L.priceList)}</h2><p class="sub">${esc(L.priceListHint)}</p>
    <ul class="price-list">${rows}</ul>
    <div class="actions one"><button class="btn primary full" data-act="pl-save">${esc(L.save)}</button></div>`, 'prices');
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
function openStock(spoken) {
  const c = cat(), st = S.get().stock;
  const low = lowStock(st, c);
  const lowIds = new Set(low.map(x => x.id));
  const ids = Object.keys(st).filter(id => c[id]).sort((a, b) => (lowIds.has(b) - lowIds.has(a)) || st[a] / lowAt(c[a]) - st[b] / lowAt(c[b]));
  const rows = ids.map(id => `<li class="stock-row ${lowIds.has(id) ? 'low' : ''}"><span class="info"><span class="name">${esc(itemName(id))}</span>
      ${lowIds.has(id) ? `<span class="meta">${icon('alert', 14, 2.4)} ${esc(L.lowTitle)}</span>` : ''}</span>
      <span class="qty num">${esc(fmtQty(st[id]))} ${esc(unitName(c[id].unit))}</span></li>`).join('');
  openSheet(`<h2>${esc(L.stockTitle)}</h2>
    <ul class="stock-list">${rows || `<li class="empty">—</li>`}</ul>
    ${low.length ? `<div class="actions one"><button class="btn whatsapp full" data-act="send-order">${icon('send', 22)}${esc(L.orderBtn)}</button></div>` : ''}`, 'stock');
  if (spoken) {
    const out = low.filter(x => x.qty === 0).map(x => itemName(x.id));
    const few = low.filter(x => x.qty > 0).map(x => L.lowItem(itemName(x.id), fmtQty(x.qty), unitName(c[x.id].unit)));
    say(low.length ? ((out.length ? L.outWarn(out) : '') + (few.length ? L.lowWarn(few) : '')).trim() : L.allStocked);
  }
}
// ---- the inventory page: every item, its count, − / + and a box to type the count
const INV_UNITS = ['packet', 'piece', 'kg', 'l', 'bottle', 'bag', 'dozen'];
function openInventory() { closeSheet(); ui.view = 'inventory'; render(); window.scrollTo({ top: 0 }); }
function viewInventory() {
  const c = cat(), st = S.get().stock;
  const low = lowStock(st, c), lowIds = new Set(low.map(x => x.id));
  const items = Object.values(c).filter(it => it.unit);
  const byName = (a, b) => itemName(a.id).localeCompare(itemName(b.id));
  const counted = items.filter(it => st[it.id] !== undefined).sort((a, b) => (lowIds.has(b.id) - lowIds.has(a.id)) || (st[a.id] === 0 ? -1 : 0) - (st[b.id] === 0 ? -1 : 0) || byName(a, b));
  const rest = items.filter(it => st[it.id] === undefined).sort(byName);
  const outN = counted.filter(it => st[it.id] === 0).length;
  const priceTxt = it => (it.price === null || it.price === undefined ? L.noPriceShort : `${money(it.price)} / ${unitName(it.unit)}`);
  const row = it => {
    const q = st[it.id], name = itemName(it.id), isLow = lowIds.has(it.id), out = q === 0;
    return `<li class="inv-row ${out ? 'out' : isLow ? 'low' : ''}" data-flash="i-${esc(it.id)}">
      <span class="info"><span class="name">${esc(name)}${it.custom ? ` <span class="badge">${esc(L.newItem)}</span>` : ''}</span>
        <span class="meta">${esc(priceTxt(it))}${out ? ` · <b class="flag">${esc(L.outLbl)}</b>` : isLow ? ` · <b class="flag">${esc(L.lowTitle)}</b>` : ''}</span></span>
      <span class="stepper">
        <button class="step" data-act="inv-step" data-id="${esc(it.id)}" data-d="-1" aria-label="${esc(L.lessOf(name))}" ${q <= 0 ? 'disabled' : ''}>${icon('minus', 20, 2.6)}</button>
        <input class="inv-qty num" data-iid="${esc(it.id)}" inputmode="decimal" enterkeyhint="done" value="${esc(fmtQty(q))}" aria-label="${esc(L.countOf(name, unitName(it.unit)))}">
        <button class="step" data-act="inv-step" data-id="${esc(it.id)}" data-d="1" aria-label="${esc(L.moreOf(name))}">${icon('plus', 20, 2.6)}</button>
      </span>
      <span class="u">${esc(unitName(it.unit))}</span></li>`;
  };
  const restRow = it => `<li class="inv-row idle"><span class="info"><span class="name">${esc(itemName(it.id))}</span><span class="meta">${esc(priceTxt(it))}</span></span>
      <button class="btn secondary small" data-act="inv-track" data-id="${esc(it.id)}">${icon('plus', 18, 2.4)}${esc(L.startCount)}</button></li>`;
  return `<div class="sub-top"><button class="back" data-act="home" aria-label="${esc(L.back)}">${icon('back', 26)}</button><h1>${esc(L.invTitle)}</h1></div>
    ${munimBar(false)}
    <section class="inv-stats" aria-label="${esc(L.invTitle)}">
      <div class="stat"><strong class="num">${counted.length}</strong><span>${esc(L.invCounted)}</span></div>
      <div class="stat ${low.length - outN ? 'is-warn' : ''}"><strong class="num">${low.length - outN}</strong><span>${esc(L.lowTitle)}</span></div>
      <div class="stat ${outN ? 'is-bad' : ''}"><strong class="num">${outN}</strong><span>${esc(L.outLbl)}</span></div>
    </section>
    <div class="inv-actions">
      <button class="btn primary" data-act="inv-add">${icon('plus', 22, 2.4)}${esc(L.addItemBtn)}</button>
      <button class="btn secondary" data-act="price-list">${esc(L.priceList)}</button>
      ${low.length ? `<button class="btn whatsapp" data-act="send-order">${icon('send', 20)}${esc(L.orderBtn)}</button>` : ''}
    </div>
    <details class="card inv-voice"><summary>${icon('mic', 20, 2.2)}<b>${esc(L.invVoiceTitle)}</b></summary>
      <ul>${L.invVoiceEx.map(x => `<li>“${esc(x)}”</li>`).join('')}</ul><p class="sub">${esc(L.invVoiceNote)}</p></details>
    <section class="section"><div class="list-head"><h2>${esc(L.invCounted)}</h2><span>${counted.length}</span></div>
      ${counted.length ? `<ul class="card list inv-list">${counted.map(row).join('')}</ul>` : `<div class="card empty">${esc(L.invNone)}</div>`}</section>
    ${rest.length ? `<section class="section"><div class="list-head"><h2>${esc(L.invNotCounted)}</h2><span>${rest.length}</span></div>
      <ul class="card list inv-list">${rest.map(restRow).join('')}</ul></section>` : ''}`;
}
/** A count typed or stepped on the inventory page. */
function setCount(id, q) {
  const it = cat()[id];
  if (!it || q === null || q === undefined || Number.isNaN(q) || q < 0 || q > 1e6) { render(); return; }
  const before = S.get().stock[id];
  if (before !== undefined && Math.abs(before - q) < 1e-9) return;
  rememberStock(S.setStock({ [id]: q }));
  ui.flash = 'i-' + id;
  render();
  const msg = L.stockNow(itemName(id), fmtQty(S.get().stock[id]), unitName(it.unit));
  toast(msg, 'ok', { undo: 'stock', act: 'undo-stock' });
}
function openAddItem(err = '') {
  const v = ui.addItem || { name: '', unit: 'packet', price: '', qty: '' };
  ui.addItem = v;
  openSheet(`<h2>${esc(L.addItemTitle)}</h2><p class="sub">${esc(L.addItemHint)}</p>
    <label class="field"><span>${esc(L.itemNameLbl)}</span><input class="input" id="ai-name" value="${esc(v.name)}" maxlength="40" autocomplete="off" placeholder="${esc(L.itemNamePh)}"></label>
    <div class="field"><span>${esc(L.unitLbl)}</span><div class="seg wrap" role="group">${INV_UNITS.map(u => `<button type="button" data-act="ai-unit" data-u="${u}" aria-pressed="${v.unit === u}">${esc(unitName(u))}</button>`).join('')}</div></div>
    <div class="two">
      <label class="field"><span>${esc(L.priceLbl(unitName(v.unit)))}</span><input class="input num" id="ai-price" inputmode="decimal" value="${esc(v.price)}" placeholder="₹"></label>
      <label class="field"><span>${esc(L.openingLbl)}</span><input class="input num" id="ai-qty" inputmode="decimal" value="${esc(v.qty)}" placeholder="0"></label>
    </div>
    ${err ? `<p class="login-err" role="alert">${esc(err)}</p>` : ''}
    <div class="actions one"><button class="btn primary full" data-act="ai-save">${esc(L.save)}</button></div>`, 'add-item');
}
function readAddItem() {
  const v = ui.addItem || {};
  const n = $('#ai-name'), pr = $('#ai-price'), q = $('#ai-qty');
  if (n) v.name = n.value; if (pr) v.price = pr.value; if (q) v.qty = q.value;
  return v;
}
function saveAddItem() {
  const v = readAddItem();
  const name = String(v.name || '').trim().replace(/\s+/g, ' ');
  const price = v.price === '' ? null : parseFloat(v.price), qty = v.qty === '' ? null : parseFloat(v.qty);
  if (!name || name.length < 2) return openAddItem(L.itemNameNeed);
  if (price !== null && (Number.isNaN(price) || price <= 0 || price > 1e6)) return openAddItem(L.badNumber);
  if (qty !== null && (Number.isNaN(qty) || qty < 0 || qty > 1e6)) return openAddItem(L.badNumber);
  const it = S.addItem({ name, unit: v.unit || 'packet', price });
  syncCatalog();
  if (qty !== null) rememberStock(S.setStock({ [it.id]: qty }));
  else if (S.get().stock[it.id] === undefined) S.setStock({ [it.id]: 0 });
  ui.addItem = null;
  closeSheet();
  ui.view = 'inventory'; ui.flash = 'i-' + it.id; render();
  const msg = L.itemAdded(itemName(it.id), fmtQty(S.get().stock[it.id]), unitName(it.unit));
  V.chime('ok'); toast(msg); say(msg);
}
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
  ui.view = 'customer'; ui.cid = c.id; render(); window.scrollTo({ top: 0 });
  const m = L.phoneSaved(nm(c)); toast(m); say(m);
}
function switchLang(to) {
  if (!LANGS[to]) return;
  S.setPref('lang', to); S.setPref('langAuto', false);
  L = t(to);
  closeSheet();
  render();
  toast(L.langNow); say(L.langNow);
}

/** The phone's own language as a first guess while nothing is picked: Marathi or Hindi, else Hindi. */
function guessLang() {
  const ls = (navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language || '']).map(x => String(x).toLowerCase());
  for (const x of ls) { if (x.startsWith('mr')) return 'mr'; if (x.startsWith('hi')) return 'hi'; }
  return 'hi';
}
/**
 * No language picked yet: the first sentence that clearly sounds Hindi, Marathi or English sets it,
 * once. Settings (or the language buttons) change it any time after.
 */
function autoLang(text) {
  if (!S.get().langAuto) return;
  const to = detectLang(text);
  if (!to) return;
  S.setPref('langAuto', false);
  if (to !== lang()) { S.setPref('lang', to); L = t(to); }
  ui.langNote = to;
  render();
  toast(L.langDetected(LANGS[to].label));
}
// After a language was detected: a note that stays on screen, to change it if it was wrong
function langNote() {
  if (!ui.langNote || !LANGS[ui.langNote]) return '';
  return `<button class="lang-note" data-act="lang-note">${icon('check', 16, 2.6)}<span>${esc(L.langDetected(LANGS[ui.langNote].label))}</span><b>${esc(L.langChange)}</b></button>`;
}
// The customer asks by voice: "मेरा कितना बाकी है", "शर्मा किराना में कितना", "रसीद"
async function portalAsk() {
  if (!V.canListen()) { toast(L.noSpeech, 'warn'); return; }
  V.stopSpeaking();
  const btn = $('[data-act="portal-ask"]');
  if (btn) btn.classList.add('listening');
  toast(L.askListening);
  const res = await V.listen(lang(), { maxMs: 9000 });
  if (btn) btn.classList.remove('listening');
  if (res.error) { if (res.error !== 'aborted') { toast(L.heardNothing, 'warn'); say(L.heardNothing); } return; }
  autoLang(res.alternatives[0]);
  return answerCustomer(res.alternatives);
}
// ---- the customer's मुनीम जी does the rest by voice too: send an order, "I paid", "I'll pay by …",
// "this entry is wrong", "it arrived / didn't", "cancel the order". Each one is read back and goes
// to the shop only on "हाँ"; the form stays on screen, so a tap works at every step.
const CV = {
  cancel: /रद्द|कैंसल|कैन्सल|कॅन्सल|cancel|radd/i,
  notGot: /(नहीं|नही|नाही|nahi|nahin|not)\s*(मिला|मिली|मिले|आया|आई|आए|mila|mili|aaya|aya|received|arrived)|मिळाले नाही|मिळालं नाही|मिळाला नाही|मिळाली नाही|आले नाही|आलं नाही|आली नाही|didn'?t (get|receive|come|arrive)|never (came|arrived)|haven'?t (got|received)/i,
  got: /मिल गया|मिल गई|मिल गयी|मिल गए|सामान मिला|ऑर्डर मिला|आ गया|आ गई|आ गए|पहुँच गया|पहुंच गया|mil gaya|mil gayi|aa gaya|received|got (it|the|my|everything)|arrived|मिळाले|मिळालं|मिळाला|मिळाली|पोहोचलं|पोहोचले/i,
  wrong: /गलत|ग़लत|galat|wrong|चुकीच|चुकलं|mistake|गड़बड़|गडबड/i,
  promise: /दूँगा|दूंगा|दूँगी|दूंगी|दुंगा|दुंगी|dunga|dungi|will pay|i'?ll pay|pay (you )?(by|on|next|tomorrow|in)|देईन|देतो|देते|देऊ|देणार|भरेन|चुका दूँगा|चुका दूंगा/i,
  paid: /भेज दिए|भेज दिया|भेजे हैं|भेजे है|भेज दी है|दे दिए|दे दिया|दे दी है|चुका दिए|चुका दिया|जमा कर दिए|जमा कर दिया|पे कर दिया|पे कर दिए|पेमेंट कर दिया|bhej diye|bhej diya|de diye|de diya|chuka diye|pay kar diya|paid|i sent|sent (the |you )?(money|payment|rs|₹)|पाठवले|पाठवलेत|पैसे दिले|भरले/i
};
const shopNamed = alts => {
  const shops = (ui.portal || {}).shops || [];
  const keys = new Set(alts.join(' ').split(/\s+/).map(w => tkey(w)).filter(k => k && k.length > 2));
  return shops.find(sh => [sh.name, sh.latin].filter(Boolean).join(' ').split(/\s+/).some(w => { const k = tkey(w); return k.length > 2 && keys.has(k); })) || null;
};
/** Which shop this is about: the one named, the one open, the only one, or asked for. Opens it. */
async function custShop(alts) {
  const p = ui.portal || {}, shops = p.shops || [];
  let sh = shopNamed(alts) || (p.open && p.detail ? shops.find(x => x.id === p.open) || { id: p.open } : shops.length === 1 ? shops[0] : null);
  if (!sh && shops.length) {
    await say(L.vWhichShop);
    const res = V.canListen() ? await V.listen(lang(), { maxMs: 8000, onInterim: x => setMunimText('“' + x + '”') }) : { error: 'unsupported' };
    if (!res.error) sh = shopNamed(res.alternatives);
    if (!sh) { say(L.vNoSuchShop); return null; }
  }
  if (!sh) return null;
  // always the latest: an order may have been accepted since the page was opened
  if (ui.portal.open === sh.id && ui.portal.detail) { try { ui.portal.detail = await API.call('GET', `/me/shops/${encodeURIComponent(sh.id)}`); render(); } catch (e) { /* the copy on screen will do */ } }
  else await openPortalShop(sh.id);
  return ui.portal.detail && ui.portal.open === sh.id ? ui.portal.detail : null;
}
/** Put the listening strip above a form's buttons. */
function addEar() { const a = document.querySelector('#sheet-root .sheet-body .actions'); if (a && !document.querySelector('#sheet-root .ear')) a.insertAdjacentHTML('beforebegin', earHTML(L.sayYesNo)); }
/** Say a line, then listen once in this form; silence calls handler([]). */
function custSheetAsk(line, handler) {
  const gen = flow.gen, sheet = flow.sheet;
  earHandler = handler; earLabel = L.sayYesNo;
  return say(line).then(async () => {
    if (gen !== flow.gen || flow.sheet !== sheet || !V.canListen() || flow.micBlocked) return;
    const my = ++flow.token;
    setEar(true, esc(L.listeningShort) + '…');
    const res = await V.listen(lang(), { onInterim: x => setEar(true, `<span class="heard">“${esc(x)}”</span>`), maxMs: 9000 });
    if (my !== flow.token || gen !== flow.gen || flow.sheet !== sheet) return;
    setEar(false, esc(L.sayYesNo));
    if (res.error) {
      if (res.error === 'denied' || res.error === 'network') { flow.micBlocked = true; toast(res.error === 'denied' ? L.micDenied : L.netErr, 'warn'); return; }
      if (res.error === 'aborted') return;
      return handler([]);
    }
    handler(res.alternatives);
  });
}
const ynOf = alts => alts.map(a => parseYesNo(a)).find(Boolean) || null;
const ORD_STRIP = /^(मँगा|मंगा|मँगवा|मंगवा|ऑर्डर|आर्डर|order|चाहिए|chahiye|हवे|हवं|पाठवा|भेज|bhej|mangwa|manga|से|कडून|from|please|प्लीज़|मुझे|mujhe|मला|है|हैं|करना|करो|दो|देना|ना|i|want|need|to)/i;
function orderText(said, d) {
  const shopKeys = new Set([d.shop.name, d.shop.latin].filter(Boolean).join(' ').split(/\s+/).map(w => tkey(w)).filter(k => k && k.length > 2));
  return String(said || '').split(/\s+/).filter(w => !shopKeys.has(tkey(w)) && !ORD_STRIP.test(w)).join(' ').replace(/^[,\s]+|[,\s]+$/g, '');
}
function voiceOrder(text) {
  const d = ui.portal.detail;
  myOrderSheet(text); addEar();
  let tries = 0;
  const line = () => { const cur = String(($('#my-ord-text') || {}).value || '').trim(); return cur ? L.vOrdConfirm(cur, shopNameOf(d)) : L.vOrdWhat; };
  const handler = alts => {
    if (flow.sheet !== 'my-order') return;
    const box = $('#my-ord-text'), cur = box ? box.value.trim() : '', yn = ynOf(alts);
    if (yn === 'yes' && cur) return sendMyOrder();
    if (yn === 'no') { closeSheet(); return say(L.vNotSent); }
    const said = alts[0] ? orderText(alts[0], d) : '';
    if (said && box) box.value = /^(और|aur|and|आणि|ani|plus)\b/i.test(said) && cur ? cur + ', ' + said.replace(/^\S+\s*/, '') : said;
    if (++tries > 3) return; // the form stays for a tap
    custSheetAsk(line(), handler);
  };
  return custSheetAsk(line(), handler);
}
function voicePaid(alts) {
  const d = ui.portal.detail;
  myPaidSheet(); addEar();
  const said = alts.map(a => parseAmount(a)).find(a => a > 0);
  if (said) $('#my-paid-amt').value = said;
  let tries = 0;
  const amt = () => Number(String(($('#my-paid-amt') || {}).value || '').replace(/[^\d.]/g, ''));
  const line = () => (amt() > 0 ? L.vPaidConfirm(amt(), shopNameOf(d)) : L.vPaidHowMuch);
  const handler = alts2 => {
    if (flow.sheet !== 'my-paid') return;
    const yn = ynOf(alts2), a = alts2.map(x => parseAmount(x)).find(x => x > 0);
    if (a) $('#my-paid-amt').value = a;
    else if (yn === 'yes' && amt() > 0) return sendMyPaid();
    else if (yn === 'no') { closeSheet(); return say(L.vNotSent); }
    if (++tries > 3) return;
    custSheetAsk(line(), handler);
  };
  return custSheetAsk(line(), handler);
}
function voicePromise(alts) {
  myPromiseSheet(); addEar();
  const okDate = x => x && x >= isoIn(0) && x <= isoIn(90);
  const setFrom = list => {
    const dt = list.map(a => dateFromReply(a)).find(okDate), a = list.map(x => promiseAmount(x)).find(x => x > 0);
    if (dt) $('#my-prom-date').value = dt;
    if (a) $('#my-prom-amt').value = a;
    return !!(dt || a);
  };
  let have = !!alts.map(a => dateFromReply(a)).find(okDate);
  setFrom(alts);
  let tries = 0;
  const line = () => (have ? L.vPromConfirm(Number(String($('#my-prom-amt').value).replace(/[^\d.]/g, '')) || null, dueDateText($('#my-prom-date').value)) : L.vPromWhen);
  const handler = alts2 => {
    if (flow.sheet !== 'my-promise') return;
    const yn = ynOf(alts2);
    if (alts2.some(a => okDate(dateFromReply(a)))) have = true;
    if (setFrom(alts2)) { /* read back the change */ }
    else if (yn === 'yes' && have) return sendMyPromise();
    else if (yn === 'no') { closeSheet(); return say(L.vNotSent); }
    if (++tries > 3) return;
    custSheetAsk(line(), handler);
  };
  return custSheetAsk(line(), handler);
}
function voiceWrong() {
  const d = ui.portal.detail, e = (d.entries || [])[0];
  if (!e) return say(L.vNoEntries);
  myWrongSheet(e.id); addEar();
  const desc = (e.type === 'credit' ? L.credit : L.payment) + ' ' + money(e.amount) + ', ' + dateLabel(new Date(e.at).getTime(), lang());
  let tries = 0;
  const handler = alts => {
    if (flow.sheet !== 'my-wrong') return;
    const box = $('#my-wrong-note'), cur = box ? box.value.trim() : '', yn = ynOf(alts);
    if (cur && yn === 'yes') return sendMyWrong();
    if (yn === 'no' && (!alts[0] || alts[0].trim().split(/\s+/).length < 3)) { closeSheet(); return say(L.vNotSent); }
    if (alts[0] && alts[0].trim() && box) box.value = alts[0].trim();
    if (++tries > 3) return;
    const now = box ? box.value.trim() : '';
    custSheetAsk(now ? L.vWrongConfirm(now) : L.vWrongWhat(desc), handler);
  };
  return custSheetAsk(L.vWrongWhat(desc), handler);
}
function voiceReceived(got) {
  const d = ui.portal.detail, o = (d.orders || []).find(x => x.status === 'accepted' && (x.received === null || x.received === undefined));
  if (!o) return say(L.vNoOrderWait);
  myReceivedSheet(o.id, got); addEar();
  return custSheetAsk(got ? L.vGotAsk(o.text) : L.vNotGotAsk(o.text), alts => {
    if (flow.sheet !== 'my-recv') return;
    const said = (alts[0] || '').trim(), yn = ynOf(alts);
    if (said && !(yn === 'no' && said.split(/\s+/).length < 3) && !(yn === 'yes' && said.split(/\s+/).length < 2)) $('#my-fb').value = said;
    return sendMyReceived();
  });
}
function voiceCancel() {
  const d = ui.portal.detail, o = (d.orders || []).find(x => x.status === 'new');
  if (!o) return say(L.vNoOrderNew);
  openSheet(`<h2>${esc(L.ordCancel)}</h2><p class="sub">“${esc(o.text)}”</p>${earHTML(L.sayYesNo)}
    <div class="actions"><button class="btn secondary" data-act="close-sheet">${esc(L.cancel)}</button><button class="btn danger" data-act="my-ord-cancel" data-id="${esc(o.id)}">${esc(L.ordCancel)}</button></div>`, 'my-cancel');
  let tries = 0;
  const handler = alts => {
    if (flow.sheet !== 'my-cancel') return;
    const yn = ynOf(alts);
    if (yn === 'yes') return portalPost(`/me/orders/${encodeURIComponent(o.id)}/cancel`, {}, L.ordCancelled);
    if (yn === 'no') { closeSheet(); return say(L.vKept); }
    if (++tries > 2) return;
    custSheetAsk(L.vCancelAsk(o.text), handler);
  };
  return custSheetAsk(L.vCancelAsk(o.text), handler);
}
/** "I paid", "I'll pay by …", "wrong", "arrived", "cancel": true when it was one of these. */
async function custVoiceAct(alts) {
  const all = alts.join(' ');
  const act = CV.cancel.test(all) ? 'cancel' : CV.notGot.test(all) ? 'notgot' : CV.got.test(all) ? 'got' : CV.wrong.test(all) ? 'wrong'
    : CV.promise.test(all) ? 'promise' : CV.paid.test(all) ? 'paid' : null;
  if (!act) return false;
  const d = await custShop(alts);
  if (!d) return true;
  if (act === 'cancel') voiceCancel();
  else if (act === 'notgot' || act === 'got') voiceReceived(act === 'got');
  else if (act === 'wrong') voiceWrong();
  else if (act === 'promise') voicePromise(alts);
  else voicePaid(alts);
  return true;
}
async function answerCustomer(alts) {
  if (await custVoiceAct(alts)) return;
  const p = ui.portal || {}, shops = p.shops || [];
  const keys = new Set(alts.join(' ').split(/\s+/).map(w => tkey(w)).filter(k => k && k.length > 2));
  const named = shops.find(sh => [sh.name, sh.latin].filter(Boolean).join(' ').split(/\s+/).some(w => { const k = tkey(w); return k.length > 2 && keys.has(k); }));
  const wantsReceipt = alts.some(a => /रसीद|पावती|receipt|rasid|raseed|pavti/i.test(a));
  const wantsOrder = alts.some(a => /मँगा|मंगा|मँगवा|मंगवा|ऑर्डर|आर्डर|order|चाहिए|chahiye|हवे|हवं|पाठवा|भेज दो|bhej do|mangwa|manga/i.test(a));
  const target = named || (p.open && p.detail ? null : shops.length === 1 ? shops[0] : null);
  if (wantsOrder && (target || (p.open && p.detail))) {
    if (target && (!p.open || p.open !== target.id)) await openPortalShop(target.id);
    const d = ui.portal.detail;
    if (!d) return;
    return voiceOrder(orderText(alts[0], d));
  }
  if (named) {
    await openPortalShop(named.id);
    const d = ui.portal.detail;
    if (!d) return;
    if (wantsReceipt && d.balance <= 0) return portalReceipt();
    return say(L.custShopSay(lang() === 'en' ? d.shop.latin || d.shop.name : d.shop.name, d.balance));
  }
  if (wantsReceipt && p.open && p.detail && p.detail.balance <= 0) return portalReceipt();
  if (p.open && p.detail) return say(L.custShopSay(lang() === 'en' ? p.detail.shop.latin || p.detail.shop.name : p.detail.shop.name, p.detail.balance));
  return say(L.custSay(p.totalDue || 0, shops.filter(x => x.balance > 0).length));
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
  setInterval(() => { if (!document.hidden) loadInbox(); }, 30000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { pingShop(true); refreshPortal(); loadInbox(); } });
  window.addEventListener('online', () => { pingShop(true); loadInbox(); });
}

/** After a shopkeeper logs in: bring this phone's ledger in line with the server's copy. */
async function loadShop(sess) {
  pingShop(true);
  setTimeout(loadInbox, 1500);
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
  ui.view = 'home';
}

// ---------------------------------------------------------------- the shop's profile
// Logo, shop-front photo, address and map. Kept on the phone (so it shows offline)
// and on the server (so the shop's customers see it in their app).
const PROFILE = 'bolokhata.profile';
const blankProfile = () => ({ shopId: null, address: '', hours: '', lat: null, lng: null, logo: null, photo: null, dirty: false });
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
    saveProfile({ address: r.address, hours: r.hours || '', lat: r.lat, lng: r.lng, logo: r.logo, photo: r.photo, dirty: false });
    if (!flow.sheet) render();
  } catch (e) { /* offline: what the phone has is shown */ }
}
let profilePushing = false;
async function pushProfile() {
  const p = profile(), sess = API.session();
  if (!p.dirty || profilePushing || !sess || sess.user.local || role() !== 'shopkeeper') return false;
  profilePushing = true;
  try {
    await API.call('PUT', '/shop/profile', { address: p.address, hours: p.hours || '', lat: p.lat, lng: p.lng, logo: p.logo, photo: p.photo });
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
  ui.pf = { address: p.address, hours: p.hours || '', lat: p.lat, lng: p.lng, logo: p.logo, photo: p.photo, locating: false };
  ui.view = 'profile'; render(); window.scrollTo({ top: 0 });
}
function viewProfile() {
  const d = ui.pf || profile();
  const s = S.get();
  const name = lang() === 'en' ? s.shop.latin || s.shop.name : s.shop.name;
  const has = d.lat !== null && d.lat !== undefined;
  return `<div class="sub-top"><button class="back" data-act="home" aria-label="${esc(L.back)}">${icon('back', 26)}</button><h1>${esc(L.profileTitle)}</h1></div>
    ${munimBar(false)}
    <section class="profile">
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
      <label class="field"><span>${esc(L.pfAddress)}</span><textarea class="input" id="pf-addr" rows="3" maxlength="300" placeholder="${esc(L.pfAddressPh)}">${esc(d.address || '')}</textarea></label>
      <label class="field"><span>${esc(L.pfHours)}</span><input class="input" id="pf-hours" maxlength="80" autocomplete="off" placeholder="${esc(L.pfHoursPh)}" value="${esc(d.hours || '')}"></label>
      <div class="field"><span>${esc(L.pfMap)}</span>
        <button class="btn secondary full" data-act="pf-locate" ${d.locating ? 'disabled' : ''}>${icon('down', 20)}${esc(d.locating ? L.pfLocating : has ? L.pfRelocate : L.pfLocate)}</button>
        ${has ? `<iframe class="map" src="${esc(mapEmbed(d.lat, d.lng))}" title="${esc(L.pfMap)}" loading="lazy"></iframe>
          <div class="row-acts"><a class="link-btn" href="${esc(mapLink(d.lat, d.lng))}" target="_blank" rel="noopener">${esc(L.pfMapOpen)}</a>
          <button class="link-btn" data-act="pf-clear" data-what="location">${esc(L.pfRemoveLoc)}</button></div>` : ''}
      </div>
      <p class="fineprint">${esc(L.pfHint)}</p>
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
  ui.pf.address = ($('#pf-addr') || {}).value ?? ui.pf.address; ui.pf.hours = ($('#pf-hours') || {}).value ?? ui.pf.hours;
  render();
}
function profileLocate() {
  if (!navigator.geolocation) { toast(L.pfNoLocation, 'warn'); return; }
  ui.pf.address = ($('#pf-addr') || {}).value ?? ui.pf.address; ui.pf.hours = ($('#pf-hours') || {}).value ?? ui.pf.hours;
  ui.pf.locating = true; render();
  navigator.geolocation.getCurrentPosition(pos => {
    ui.pf.lat = Math.round(pos.coords.latitude * 1e6) / 1e6; ui.pf.lng = Math.round(pos.coords.longitude * 1e6) / 1e6;
    ui.pf.locating = false; render(); toast(L.pfLocated);
  }, () => { ui.pf.locating = false; render(); toast(L.pfNoLocation, 'warn'); }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 });
}
async function profileSave() {
  const d = ui.pf;
  d.address = (($('#pf-addr') || {}).value || '').trim();
  d.hours = (($('#pf-hours') || {}).value || '').trim().slice(0, 80);
  if (!saveProfile({ address: d.address, hours: d.hours, lat: d.lat, lng: d.lng, logo: d.logo, photo: d.photo, dirty: true })) return;
  const sess = API.session();
  const sent = sess && sess.user.local ? true : await pushProfile();
  if (sess && sess.user.local) saveProfile({ ...profile(), dirty: false });
  ui.view = 'home'; ui.pf = null; render(); window.scrollTo({ top: 0 });
  const m = sent ? L.pfSaved : L.pfSavedLater;
  toast(m, sent ? 'ok' : 'warn'); say(m);
}

const loginField = (name, label, attrs = '') => `<label class="field"><span>${esc(label)}</span><input class="input" name="${name}" ${attrs} value="${esc(((ui.login && ui.login.vals) || {})[name] || '')}" required></label>`;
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
    ${obPanel(false)}
    <div class="seg login-tabs" role="group">
      <button aria-pressed="${shop}" data-act="login-tab" data-tab="shop">${esc(L.loginShop)}</button>
      <button aria-pressed="${!shop}" data-act="login-tab" data-tab="customer">${esc(L.loginCustomer)}</button></div>
    <form data-form="login" class="login-form" novalidate>
      ${fields}
      ${lg.error ? `<p class="login-err" role="alert">${esc(lg.error)}</p>` : ''}
      ${lg.offline ? `<button class="btn secondary full" type="button" data-act="login-offline">${esc(L.offlineDemo)}</button>` : ''}
      <button class="btn primary full" type="submit" ${lg.busy ? 'disabled' : ''}>${esc(lg.busy ? L.loading : submit)}</button>
    </form>
    <button class="link-btn" data-act="login-mode" data-mode="${altMode}">${esc(altText)}</button>
    ${shop ? `<p class="fineprint">${icon('lock', 14)} ${esc(L.loginDaily)}</p>` : ''}
    <div class="seg three login-langs" role="group">${langs}</div>
    <a class="admin-link" href="admin.html">${esc(L.adminLink)}</a>
  </div>`;
}
async function submitLogin(form, opts = {}) {
  const f = Object.fromEntries(new FormData(form));
  const lg = ui.login;
  lg.vals = { ...f, pin: '' }; // a re-render keeps what was typed, never the PIN
  lg.busy = true; lg.error = ''; render();
  try {
    let out;
    if (lg.tab === 'shop' && lg.mode === 'register') out = await API.login('shopkeeper/register', { name: f.name, shopName: f.shopName, phone: f.phone, pin: f.pin, lang: lang() });
    else if (lg.tab === 'shop') out = await API.login('shopkeeper/login', { phone: f.phone, pin: f.pin });
    else if (lg.mode === 'activate') out = await API.login('customer/register', { phone: f.phone, code: f.code, pin: f.pin });
    else out = await API.login('customer/login', { phone: f.phone, pin: f.pin });
    if (out.user.role === 'shopkeeper') await loadShop(API.session());
    else ui.portal = null;
    lg.busy = false; lg.mode = 'login';
    lg.vals = {};
    render(); window.scrollTo({ top: 0 });
    if (!opts.quiet) {
      say(L.welcome(out.user.name || ''));
      if (munimPref() && !munim.on) setTimeout(() => { if (role() && !munim.on) startMunim({ silent: true }); }, 1500);
    }
  } catch (e) {
    if (role() === 'shopkeeper' && S.get().shopId !== (API.session().shop || {}).id) API.setSession(null); // logged in but couldn't load the shop
    lg.busy = false;
    lg.error = L.err[e.code] || L.err.generic; lg.code = e.code || '';
    lg.offline = e.code === 'offline' || e.status >= 500; // the server is unreachable: the app can still run as a demo
    render();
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
        <span class="meta">${esc([s.online ? L.shopOnline : L.shopOffline, L.paidTotal(s.paid), s.lastAt ? L.lastOn(dateLabel(new Date(s.lastAt).getTime(), lang())) : ''].filter(Boolean).join(' · '))}</span>
        ${s.balance > 0 && s.dueSince ? `<span class="meta due-days ${daysSince(s.dueSince) >= DUE_ALERT ? 'late' : ''}">${esc(L.since(daysSince(s.dueSince)))}${s.promise ? ' · ' + esc(L.myPromise(dueDateText(s.promise.dueDate))) : ''}</span>` : ''}</span>
      <span class="amt num ${s.balance > 0 ? '' : s.balance < 0 ? 'adv' : 'zero'}">${esc(balLabel(s.balance))}</span></button></li>`).join('');
  return `<div class="portal">
    <header class="top"><div class="brand"><span class="logo">${icon('mic', 24, 2.2)}</span><div><h1>${esc((sess.user && sess.user.name) || L.myShops)}</h1><p>${esc(L.appName)}</p></div></div>
      <div class="top-actions"><button class="icon-btn" data-act="logout" aria-label="${esc(L.logout)}">${icon('close', 22)}</button></div></header>
    <section class="hero card">
      <div class="who">${esc(L.youOwe)}</div>
      <div class="big num ${p.totalDue ? '' : 'zero'}">${p.totalDue ? money(p.totalDue) : esc(L.settledLbl)}</div>
      <button class="btn secondary full" data-act="portal-listen">${icon('speaker', 22)}${esc(L.listen)}</button>
      <button class="btn primary full portal-ask" data-act="portal-ask">${icon('mic', 22, 2.2)}${esc(L.askBtn)}</button>
      <p class="sub ask-hint">${esc(L.askHint)}</p>
    </section>
    <div class="portal-munim">${munimBar(true)}</div>
    ${shops.filter(s => s.balance > 0 && s.dueSince && daysSince(s.dueSince) >= DUE_ALERT && !(s.promise && s.promise.dueDate >= todayISO())).map(s =>
      `<button class="due-alert" data-act="portal-open" data-id="${esc(s.id)}">${icon('alert', 20)}<span>${esc(L.dueAlert(lang() === 'en' ? s.latin || s.name : s.name, money(s.balance), daysSince(s.dueSince)))}</span></button>`).join('')}
    ${langNote()}
    ${p.error ? `<p class="login-err" role="alert" style="margin:12px 16px">${esc(p.error)}</p>` : ''}
    <section class="section"><div class="list-head"><h2>${esc(L.myShops)}</h2><span>${shops.length}</span></div>
      ${shops.length ? `<ul class="card list">${rows}</ul>` : `<div class="card empty">${esc(L.noShops)}</div>`}</section>
    <section class="section" id="portal-lang"><div class="list-head"><h2>${esc(L.language)}</h2></div>
      <div class="seg three" role="group">${Object.entries(LANGS).map(([k, v]) => `<button aria-pressed="${!S.get().langAuto && lang() === k}" data-act="portal-lang" data-lang="${k}">${esc(v.label)}</button>`).join('')}</div>
      ${S.get().langAuto ? `<small class="lang-auto-note">${esc(L.langAutoNote)}</small>` : ''}</section>
  </div>`;
}
function viewPortalShop() {
  const p = ui.portal, d = p.detail;
  if (!d) return `<div class="portal"><div class="sub-top"><button class="back" data-act="portal-back" aria-label="${esc(L.back)}">${icon('back', 26)}</button></div><p class="sub" style="padding:0 16px">${esc(p.error || L.loading)}</p></div>`;
  const name = lang() === 'en' ? d.shop.latin || d.shop.name : d.shop.name;
  const upi = d.shop.upi && d.balance > 0 ? 'upi://pay?' + new URLSearchParams({ pa: d.shop.upi, pn: d.shop.latin || d.shop.name, am: String(d.balance), cu: 'INR', tn: 'Bolo Khata' }) : '';
  const notes = d.notes || [], orders = d.orders || [];
  const rows = d.entries.map(e => {
    const bill = e.lines && e.lines.length ? e.lines : null;
    const items = bill ? '' : (e.items || []).map(itemName).join(', ');
    const flag = e.id && notes.find(n => n.kind === 'wrong' && n.entryId === e.id);
    return `<li><div class="entry portal-entry${flag && flag.status === 'open' ? ' flagged' : ''}"><span class="dir ${e.type}">${icon(e.type === 'credit' ? 'up' : 'down', 20, 2.4)}</span>
      <span class="info"><span class="title">${esc((e.type === 'credit' ? L.credit : L.payment) + (items ? ' · ' + items : ''))}</span>
        ${bill ? `<span class="bill-lines">${bill.map(l => `<span class="bill-line"><span>${esc(lineText(l))}${l.price && l.qty ? ` × ${money(l.price)}` : ''}</span>${l.total !== null && l.total !== undefined ? `<b class="num">${money(l.total)}</b>` : ''}</span>`).join('')}</span>` : ''}
        <span class="meta">${esc(dateLabel(new Date(e.at).getTime(), lang()))}</span>
        ${flag ? `<span class="flag-tag ${flag.status}">${icon(flag.status === 'open' ? 'alert' : 'check', 13, 2.4)}${esc(flag.status === 'open' ? L.flaggedSent : L.flaggedSeen)}</span>`
          : e.id ? `<button class="link-btn wrong-btn" data-act="portal-wrong" data-id="${esc(e.id)}">${esc(L.wrongBtn)}</button>` : ''}</span>
      <span class="right"><span class="amt num ${e.type}">${e.type === 'credit' ? '+' : '−'}${money(e.amount)}</span></span></div></li>`;
  }).join('');
  const oRows = orders.map(o => {
    const st = o.status === 'accepted' ? (o.received === true ? L.ordGot : o.received === false ? L.ordNotGot : L.ordReady) : L.ordStatusMine[o.status] || o.status;
    return `<li class="my-order ${o.status}"><div class="mo-top"><span class="mo-text">“${esc(o.text)}”</span>${o.total !== null && o.total !== undefined ? `<b class="num">${money(o.total)}</b>` : ''}</div>
      <div class="mo-meta"><b class="ord-st ${o.status}${o.received === false ? ' bad' : ''}">${esc(st)}</b> · ${esc(dateLabel(new Date(o.createdAt).getTime(), lang()))}</div>
      ${o.reason ? `<p class="mo-reason">${esc(L.ordReasonLine(o.reason))}</p>` : ''}
      ${o.feedback ? `<p class="feedback">“${esc(o.feedback)}”</p>` : ''}
      ${o.status === 'new' ? `<div class="note-btns"><button class="btn small secondary" data-act="my-ord-cancel" data-id="${esc(o.id)}">${esc(L.ordCancel)}</button></div>` : ''}
      ${o.status === 'accepted' && o.received === null ? `<div class="note-btns"><button class="btn small primary" data-act="my-ord-got" data-id="${esc(o.id)}">${esc(L.ordGotBtn)}</button><button class="btn small secondary" data-act="my-ord-notgot" data-id="${esc(o.id)}">${esc(L.ordNotGotBtn)}</button></div>` : ''}</li>`;
  }).join('');
  const nRows = notes.filter(n => n.kind !== 'wrong').map(n => `<li class="my-note"><span>${esc(n.kind === 'paid' ? L.myPaid(money(n.amount || 0)) : L.myPromise(dueDateText(n.dueDate)) + (n.amount ? ' · ' + money(n.amount) : ''))}</span>
      <small class="${n.status}">${esc(n.status === 'open' ? L.noteWaiting : L.noteSeen)}</small></li>`).join('');
  const days = d.balance > 0 && d.dueSince ? daysSince(d.dueSince) : 0;
  const prom = notes.find(n => n.kind === 'promise' && n.status === 'open');
  return `<div class="portal"><div class="sub-top"><button class="back" data-act="portal-back" aria-label="${esc(L.back)}">${icon('back', 26)}</button>
      ${d.shop.logo ? `<img class="sub-logo shop-logo" src="${esc(d.shop.logo)}" alt="">` : ''}<h1>${esc(name)}${presenceDot(d.shop.online)}</h1></div>
    ${munim.on ? `<div class="portal-munim">${munimBar(false)}</div>` : ''}
    <p class="presence-line ${d.shop.online ? 'on' : 'off'}">${esc(d.shop.online ? L.shopOnlineLong : L.shopOfflineLong)}</p>
    ${d.shop.hours ? `<p class="hours-line">${icon('clock', 16, 2.2)}${esc(L.hoursLine(d.shop.hours))}</p>` : ''}
    ${d.shop.photo ? `<div class="shop-front"><img src="${esc(d.shop.photo)}" alt="${esc(L.pfPhoto)}"></div>` : ''}
    <section class="hero card">
      <div class="big num ${d.balance > 0 ? '' : d.balance < 0 ? 'adv' : 'zero'}">${esc(balLabel(d.balance))}</div>
      ${days ? `<div class="since ${days >= DUE_ALERT ? 'late' : ''}">${esc(L.since(days))}</div>` : ''}
      ${prom ? `<div class="promise-line">${icon('clock', 16, 2.4)}${esc(L.myPromise(dueDateText(prom.dueDate)))}${prom.amount ? ' · ' + money(prom.amount) : ''}</div>` : ''}
      ${upi ? `<a class="btn whatsapp full" href="${esc(upi)}">${icon('send', 22)}${esc(L.payUpi)} · ${money(d.balance)}</a>` : ''}
      <button class="btn secondary full" data-act="portal-listen">${icon('speaker', 22)}${esc(L.listen)}</button>
      ${d.balance <= 0 && lastClearing(d.entries.slice().sort((x, y) => new Date(x.at) - new Date(y.at))) ? `<button class="btn secondary full portal-rcpt" data-act="portal-rcpt">${icon('file', 20)}${esc(L.rcptPortal)}</button>` : ''}
    </section>
    <section class="section"><div class="list-head"><h2>${esc(L.talkShop)}</h2></div>
      <div class="talk-grid">
        <button class="talk-btn" data-act="my-order">${icon('cart', 22)}<span>${esc(L.orderBtnMine)}</span></button>
        <button class="talk-btn" data-act="my-paid" ${d.balance > 0 ? '' : 'disabled'}>${icon('check', 22, 2.4)}<span>${esc(L.paidBtn)}</span></button>
        <button class="talk-btn" data-act="my-promise" ${d.balance > 0 ? '' : 'disabled'}>${icon('clock', 22)}<span>${esc(L.promiseBtn)}</span></button>
        <button class="talk-btn" data-act="my-stmt" ${d.entries.length ? '' : 'disabled'}>${icon('file', 22)}<span>${esc(L.myStmtBtn)}</span></button>
      </div></section>
    ${oRows ? `<section class="section"><div class="list-head"><h2>${esc(L.myOrdersH)}</h2><span>${orders.length}</span></div><ul class="card list my-orders">${oRows}</ul></section>` : ''}
    ${nRows ? `<section class="section"><div class="list-head"><h2>${esc(L.myNotesH)}</h2></div><ul class="card list my-notes">${nRows}</ul></section>` : ''}
    ${d.shop.address || d.shop.lat !== null && d.shop.lat !== undefined ? `<section class="section"><div class="list-head"><h2>${esc(L.pfWhere)}</h2></div>${mapCard(d.shop.lat, d.shop.lng, d.shop.address, name)}</section>` : ''}
    <section class="section"><div class="list-head"><h2>${esc(L.history)}</h2></div><ul class="card list">${rows || '<li class="empty">—</li>'}</ul></section></div>`;
}
// The customer's own copy of the no-dues receipt, made from the shop's entries on the server.
function portalReceipt() {
  const d = ui.portal.detail;
  if (!d) return;
  const cl = lang(), me = (API.session() || {}).user || {};
  const st = assembleStatement({
    cl, list: d.entries, bal: d.balance, mode: 'receipt',
    shop: cl === 'en' ? d.shop.latin || d.shop.name : d.shop.name, name: me.name || '', noBase: '',
    phone: me.phone ? fmtPhone(me.phone) : '', shopPhone: '', upi: '', logo: d.shop.logo || null, address: d.shop.address || ''
  });
  if (st) sharePdfFile(st, d.shop.latin || d.shop.name, st.LL.rcptShareText(st.name, st.shop, st.no));
}
async function openPortalShop(id) {
  ui.portal.open = id; ui.portal.detail = null; render();
  try { ui.portal.detail = await API.call('GET', `/me/shops/${encodeURIComponent(id)}`); }
  catch (e) { ui.portal.error = L.err[e.code] || L.err.generic; }
  render(); window.scrollTo({ top: 0 });
}

// ---- the customer talks to the shop: an order, "this entry is wrong", "I paid", "I'll pay by …", their own statement
const DUE_ALERT = 7; // days of unpaid udhaar before the customer's app warns them
const daysSince = iso => Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 86400000));
const shopNameOf = d => (lang() === 'en' ? d.shop.latin || d.shop.name : d.shop.name);
async function portalPost(path, body, okMsg) {
  const gen = flow.sheet ? flow.gen : null; // the form this was sent from
  try { await API.call('POST', path, body); }
  catch (e) { toast(L.err[e.code] || L.err.generic, 'warn'); return false; }
  if (gen !== null && flow.sheet && flow.gen === gen) closeSheet(); // never a form opened since
  V.chime('ok');
  if (okMsg) { toast(okMsg); say(okMsg); }
  if (ui.portal && ui.portal.open) { try { ui.portal.detail = await API.call('GET', `/me/shops/${encodeURIComponent(ui.portal.open)}`); } catch (e) { /* the next refresh brings it */ } }
  render();
  return true;
}
function myOrderSheet(prefill) {
  const d = ui.portal && ui.portal.detail;
  if (!d) return;
  openSheet(`<h2>${esc(L.orderTitleMine(shopNameOf(d)))}</h2>
    <p class="sub">${esc(L.orderHintMine)}</p>
    <div class="say-row"><textarea class="input" id="my-ord-text" rows="3" maxlength="300" placeholder="${esc(L.orderPlaceholder)}">${esc(prefill || '')}</textarea>
      <button class="icon-btn mic-small" data-act="my-ord-mic" aria-label="${esc(L.askBtn)}">${icon('mic', 22, 2.2)}</button></div>
    <div class="actions"><button class="btn secondary" data-act="close-sheet">${esc(L.cancel)}</button><button class="btn primary" data-act="my-ord-send">${icon('send', 20)}${esc(L.orderSend)}</button></div>`, 'my-order');
  if (!prefill) setTimeout(() => { const t = $('#my-ord-text'); if (t) t.focus(); }, 60);
}
async function dictateOrder() {
  if (!V.canListen()) { toast(L.noSpeech, 'warn'); return; }
  const btn = $('[data-act="my-ord-mic"]');
  if (btn) btn.classList.add('listening');
  const res = await V.listen(lang(), { maxMs: 12000, onInterim: x => { const t = $('#my-ord-text'); if (t) t.placeholder = x; } });
  if (btn) btn.classList.remove('listening');
  if (res.error) { if (res.error !== 'aborted') toast(L.heardNothing, 'warn'); return; }
  const t = $('#my-ord-text');
  if (t) t.value = (t.value.trim() ? t.value.trim() + ', ' : '') + res.alternatives[0];
}
function sendMyOrder() {
  const d = ui.portal.detail, text = String(($('#my-ord-text') || {}).value || '').trim();
  if (!text) { toast(L.orderEmpty, 'warn'); return; }
  return portalPost(`/me/shops/${encodeURIComponent(d.shop.id)}/orders`, { text }, L.orderSent(shopNameOf(d)));
}
function myPaidSheet() {
  const d = ui.portal.detail;
  openSheet(`<h2>${esc(L.paidTitle)}</h2><p class="sub">${esc(L.paidHint(shopNameOf(d)))}</p>
    <label class="field"><span>${esc(L.amountLbl)}</span><input class="input num" id="my-paid-amt" inputmode="decimal" autocomplete="off" value="${esc(String(d.balance > 0 ? d.balance : ''))}"></label>
    <label class="field"><span>${esc(L.noteLbl)}</span><input class="input" id="my-paid-note" maxlength="300" autocomplete="off" placeholder="${esc(L.paidNotePh)}"></label>
    <div class="actions"><button class="btn secondary" data-act="close-sheet">${esc(L.cancel)}</button><button class="btn primary" data-act="my-paid-send">${esc(L.tellShop)}</button></div>`, 'my-paid');
}
function sendMyPaid() {
  const d = ui.portal.detail, amount = Number(String($('#my-paid-amt').value).replace(/[^\d.]/g, ''));
  if (!(amount > 0)) { toast(L.amountNeeded, 'warn'); return; }
  return portalPost(`/me/shops/${encodeURIComponent(d.shop.id)}/notes`, { kind: 'paid', amount, note: $('#my-paid-note').value }, L.paidSent);
}
function isoIn(days) { const x = new Date(Date.now() + days * 86400000); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; }
function myPromiseSheet() {
  const d = ui.portal.detail;
  openSheet(`<h2>${esc(L.promiseTitle)}</h2><p class="sub">${esc(L.promiseHint)}</p>
    <label class="field"><span>${esc(L.promiseDate)}</span><input class="input" type="date" id="my-prom-date" min="${isoIn(0)}" max="${isoIn(90)}" value="${isoIn(7)}"></label>
    <label class="field"><span>${esc(L.promiseAmt)}</span><input class="input num" id="my-prom-amt" inputmode="decimal" autocomplete="off" value="${esc(String(d.balance))}"></label>
    <label class="field"><span>${esc(L.noteLbl)}</span><input class="input" id="my-prom-note" maxlength="300" autocomplete="off"></label>
    <div class="actions"><button class="btn secondary" data-act="close-sheet">${esc(L.cancel)}</button><button class="btn primary" data-act="my-prom-send">${esc(L.tellShop)}</button></div>`, 'my-promise');
}
function sendMyPromise() {
  const d = ui.portal.detail, dueDate = $('#my-prom-date').value;
  const amount = Number(String($('#my-prom-amt').value).replace(/[^\d.]/g, '')) || null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dueDate) || dueDate < isoIn(0) || dueDate > isoIn(90)) { toast(L.promiseBad, 'warn'); return; }
  return portalPost(`/me/shops/${encodeURIComponent(d.shop.id)}/notes`, { kind: 'promise', dueDate, amount, note: $('#my-prom-note').value }, L.promiseSent(dueDateText(dueDate)));
}
function myWrongSheet(entryId) {
  const d = ui.portal.detail, e = d.entries.find(x => x.id === entryId);
  if (!e) return;
  flow.wrong = entryId;
  openSheet(`<h2>${esc(L.wrongTitle)}</h2>
    <p class="sub">${esc((e.type === 'credit' ? L.credit : L.payment) + ' ' + money(e.amount) + ' · ' + dateLabel(new Date(e.at).getTime(), lang()))}</p>
    <label class="field"><span>${esc(L.wrongWhat)}</span><textarea class="input" id="my-wrong-note" rows="3" maxlength="300" placeholder="${esc(L.wrongPh)}"></textarea></label>
    <div class="actions"><button class="btn secondary" data-act="close-sheet">${esc(L.cancel)}</button><button class="btn primary" data-act="my-wrong-send">${esc(L.tellShop)}</button></div>`, 'my-wrong');
}
function sendMyWrong() {
  const d = ui.portal.detail, note = $('#my-wrong-note').value.trim();
  if (!note) { toast(L.wrongEmpty, 'warn'); return; }
  return portalPost(`/me/shops/${encodeURIComponent(d.shop.id)}/notes`, { kind: 'wrong', entryId: flow.wrong, note }, L.wrongSent);
}
function myReceivedSheet(id, got) {
  flow.recv = { id, got };
  openSheet(`<h2>${esc(got ? L.ordGotTitle : L.ordNotGotTitle)}</h2>
    <label class="field"><span>${esc(L.feedbackLbl)}</span><textarea class="input" id="my-fb" rows="3" maxlength="300" placeholder="${esc(got ? L.feedbackPhGot : L.feedbackPhNot)}"></textarea></label>
    <div class="actions"><button class="btn secondary" data-act="close-sheet">${esc(L.cancel)}</button><button class="btn primary" data-act="my-recv-send">${esc(L.tellShop)}</button></div>`, 'my-recv');
}
function sendMyReceived() {
  const r = flow.recv;
  if (!r) return;
  return portalPost(`/me/orders/${encodeURIComponent(r.id)}/received`, { received: r.got, feedback: $('#my-fb').value }, r.got ? L.ordThanks : L.ordSorry);
}
function myStatement() {
  const d = ui.portal.detail;
  if (!d) return;
  const cl = lang(), me = (API.session() || {}).user || {};
  const st = assembleStatement({
    cl, list: d.entries, bal: d.balance, mode: 'statement',
    shop: shopNameOf(d), name: me.name || '', noBase: me.phone ? String(me.phone).slice(-4) : 'ME',
    phone: me.phone ? fmtPhone(me.phone) : '', shopPhone: '', upi: d.shop.upi || '', logo: d.shop.logo || null, address: d.shop.address || ''
  });
  if (st) sharePdfFile(st, d.shop.latin || d.shop.name, st.LL.pdfShareText(st.name, st.shop, money(d.balance)));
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
  obStop();
  await API.logout();
  S.replaceState({}, null); // nothing of this shop stays on a shared phone
  localStorage.removeItem(PROFILE);
  ui.view = 'home'; ui.portal = null; ui.login = { tab: 'shop', mode: 'login', error: '', busy: false };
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
  if (clears(e, bal)) return offerReceipt(c, msg);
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
  toast(msg, 'ok', { undo: e.id });
  if (clears(e, S.balance(cid))) return offerReceipt(c, msg);
  say(msg);
}
function upiLater() {
  const p = flow.pending;
  if (!p || p.purpose !== 'upi') return;
  closeSheet();
  if (!p.uid) S.addUnmatched({ amount: p.amount, at: p.at, transcript: p.transcript });
  ui.view = 'home'; render(); window.scrollTo({ top: 0 });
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
  ui.view = 'home'; render();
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
// Remembered per account, so on a shared phone one person's choice never switches it on for another.
const MUNIM_PREF = 'bolokhata.munimPref';
const munimKey = () => { const s = API.session(), u = s && s.user; return u ? `${MUNIM_PREF}.${u.role || ''}.${u.phone || u.id || ''}` : null; };
const munimPref = () => { const k = munimKey(); return !!k && localStorage.getItem(k) === 'on'; };
const setMunimPref = v => { const k = munimKey(); if (k) localStorage.setItem(k, v); };
async function startMunim(opts = {}) {
  if (!V.canListen()) { toast(L.noSpeech, 'warn'); if (role() === 'shopkeeper') openType(); return; }
  munim.on = true;
  setMunimPref('on'); // remembered: on again the next time the app opens
  await holdScreen();
  if (role() === 'shopkeeper') ui.view = 'home';
  render();
  if (!opts.silent) await say(role() === 'customer' ? L.munimOnSayCust : L.munimOnSay);
  counterLoop();
}
function stopMunim(quiet) {
  if (!quiet) setMunimPref('off'); // turned off by the user: stays off
  munim.on = false;
  if (!always() && !flow.sheet && $('#listen').hidden) V.stopListening(true);
  releaseScreen();
  render();
  if (!quiet) say(L.munimOff);
}
// "मुनीम जी" heard: act on the rest of the sentence, or answer "जी?" and listen for the task.
// No full-screen listening view: the bar shows what was heard and the task decides where to go
// (an entry, the stock page, the profile, sales, a customer's khata…).
async function munimWake(alts) {
  const customers = S.get().customers;
  const whole = parseBest(alts, customers);
  if (whole.intent === 'munim') return whole.mode === 'off' ? stopMunim() : munimListen();
  const rest = alts.map(wakeSplit).filter(w => w && w.rest.length > 1).map(w => w.rest);
  if (rest.length) {
    const p = parseBest(rest, customers);
    if (p.intent !== 'unknown') return munimAct(p, rest[0]);
  }
  return munimListen();
}
async function munimListen() {
  V.chime('ok'); V.vibrate(30);
  setMunimText(L.munimYes);
  await say(L.munimYes);
  if (!munim.on) return;
  const res = await V.listen(lang(), { maxMs: 10000, onInterim: x => setMunimText('“' + x + '”') });
  if (!munim.on) return;
  if (res.error) { setMunimText(L.munimHint); return; }
  const alts = res.alternatives.map(a => (wakeSplit(a) ? wakeSplit(a).rest : a)).filter(Boolean);
  if (!alts.length) { setMunimText(L.munimHint); return; }
  const p = parseBest(alts, S.get().customers);
  if (p.intent === 'munim') return p.mode === 'off' ? stopMunim() : undefined;
  return munimAct(p, alts[0]);
}
function munimAct(p, said) {
  flow.token++;
  setMunimText('“' + (p.transcript || said) + '”');
  autoLang(p.transcript || said);
  if (p.intent === 'unknown') { toast(L.notUnderstood, 'warn'); return say(L.notUnderstood); } // never the typing box: hands stay free
  V.chime('ok'); raceStart();
  handleParsed(p, 'voice');
}
// The customer's मुनीम जी: "मुनीम जी, मेरा कितना बाकी है?", "मुनीम जी, शर्मा किराना से 2 मैगी मँगाना है"
async function custMunimWake(alts) {
  if (!alts.some(a => wakeSplit(a))) return; // talk without "मुनीम जी" is ignored
  const whole = parseBest(alts, []);
  if (whole.intent === 'munim') return whole.mode === 'off' ? stopMunim() : custMunimListen();
  const rest = alts.map(wakeSplit).filter(w => w && w.rest.length > 1).map(w => w.rest);
  if (rest.length) { setMunimText('“' + rest[0] + '”'); V.chime('ok'); autoLang(rest[0]); return answerCustomer(rest); }
  return custMunimListen();
}
async function custMunimListen() {
  V.chime('ok'); V.vibrate(30);
  setMunimText(L.munimYes);
  await say(L.munimYes);
  if (!munim.on) return;
  const res = await V.listen(lang(), { maxMs: 10000, onInterim: x => setMunimText('“' + x + '”') });
  if (!munim.on) return;
  if (res.error) { setMunimText(L.munimHint); return; }
  const alts = res.alternatives.map(a => (wakeSplit(a) ? wakeSplit(a).rest : a)).filter(Boolean);
  if (!alts.length) { setMunimText(L.munimHint); return; }
  const p = parseBest(alts, []);
  if (p.intent === 'munim') return p.mode === 'off' ? stopMunim() : undefined;
  setMunimText('“' + alts[0] + '”');
  autoLang(alts[0]);
  return answerCustomer(alts);
}

// ---- getting started by voice: मुनीम जी greets a new user, asks the language, then every field
// of registration or login one at a time, fills the form as it goes, and logs in.
// Browsers let a page speak only after one tap, so it starts from a tap on its own button.
const ob = { on: false, gen: 0, said: '', heard: '', listening: false };
function obPanel(first) {
  if (!V.canListen()) return '';
  if (!ob.on) {
    return `<button class="ob-start ${first ? 'first' : ''}" data-act="ob-start" data-first="${first ? 1 : 0}">
      <span class="ob-mic">${icon('mic', first ? 30 : 24, 2.2)}</span>
      <span class="ob-txt"><b>${esc(first ? t('hi').obStartBtn + ' · Talk to Munim ji' : L.obLoginBtn)}</b><small>${esc(first ? t('hi').obStartSub : L.obLoginSub)}</small></span></button>`;
  }
  return `<div class="ob-panel" role="status" aria-live="polite">
      <div class="ob-head"><span class="ob-mic ${ob.listening ? 'live' : ''}">${icon('mic', 22, 2.2)}</span><b>${esc(L.munimTitleShort || 'मुनीम जी')}</b>
        <button class="link-btn ob-stop" data-act="ob-stop">${esc(L.obStop)}</button></div>
      <p class="ob-said" id="ob-said">${esc(ob.said)}</p>
      <p class="ob-heard" id="ob-heard">${esc(ob.heard)}</p></div>`;
}
const obAlive = g => ob.on && g === ob.gen;
function obShow() {
  const a = $('#ob-said'), b = $('#ob-heard'), m = document.querySelector('.ob-panel .ob-mic');
  if (a) a.textContent = ob.said;
  if (b) b.textContent = ob.heard;
  if (m) m.classList.toggle('live', ob.listening);
}
async function obSay(g, text, cl) {
  if (!obAlive(g)) return;
  ob.said = text; ob.heard = ''; obShow();
  announce(text);
  await V.speak(text, cl || lang());
}
/** Ask and listen: the words heard (alternatives), [] when nothing was said, null when the flow stopped or the mic can't work. */
async function obAsk(g, text, opts = {}) {
  await obSay(g, text, opts.lang);
  if (!obAlive(g)) return null;
  ob.listening = true; ob.heard = L.obListening; obShow();
  const res = await V.listen(opts.lang || lang(), { maxMs: opts.maxMs || 9000, onInterim: x => { ob.heard = opts.secret ? '•'.repeat(Math.min(6, digitsIn(x).length || 1)) : '“' + x + '”'; obShow(); } });
  ob.listening = false;
  if (!obAlive(g)) return null;
  if (res.error) {
    if (res.error === 'denied' || res.error === 'network' || res.error === 'unsupported') {
      obEnd(g, res.error === 'denied' ? L.micDenied : res.error === 'network' ? L.netErr : L.noSpeech);
      return null;
    }
    ob.heard = ''; obShow();
    return [];
  }
  ob.heard = opts.secret ? '•'.repeat(Math.min(6, digitsIn(res.alternatives[0]).length || 1)) : '“' + res.alternatives[0] + '”';
  obShow();
  return res.alternatives;
}
function obEnd(g, msg) {
  if (g !== undefined && g !== ob.gen) return;
  ob.on = false; ob.listening = false; ob.gen++;
  V.stopListening(true);
  render();
  if (msg) { toast(msg, 'warn'); say(msg); }
}
function obStop() { if (!ob.on) return; ob.on = false; ob.gen++; ob.listening = false; V.stopListening(true); V.stopSpeaking(); render(); }
function obFill(name, value) {
  ui.login.vals = { ...(ui.login.vals || {}), [name]: value };
  const el = document.querySelector(`form[data-form="login"] [name="${name}"]`);
  if (el) el.value = value;
}
const obTyped = name => { const el = document.querySelector(`form[data-form="login"] [name="${name}"]`); return el && el.value.trim() ? el.value.trim() : ''; };
const spaced = d => d.split('').join(' ');
/** One field, asked until it is clear: a name read back and confirmed, digits counted, a new PIN said twice. */
async function obField(g, name) {
  const typed = obTyped(name);
  if (typed && name !== 'pin') return typed; // typed in meanwhile: keep it
  const newPin = name === 'pin' && (ui.login.mode === 'register' || ui.login.mode === 'activate');
  for (let tries = 0; tries < 3; tries++) {
    const q = tries ? L.obAgain[name] : name === 'pin' && newPin ? L.obAsk.newPin : L.obAsk[name];
    const alts = await obAsk(g, q, { secret: name === 'pin', maxMs: name === 'phone' || name === 'code' ? 12000 : 9000 });
    if (alts === null) return null;
    if (!alts.length) continue;
    let v = null;
    if (name === 'name' || name === 'shopName') v = alts.map(nameFromReply).find(x => x && x.length > 1) || null;
    else if (name === 'phone') v = alts.map(phoneIn).find(Boolean) || null;
    else if (name === 'code') v = alts.map(digitsIn).find(x => x.length === 6) || null;
    else v = alts.map(digitsIn).find(x => x.length >= 4 && x.length <= 6) || null;
    if (!v) continue;
    if (name === 'pin') {
      if (!newPin) { obFill(name, v); return v; }
      const again = await obAsk(g, L.obAsk.pinAgain, { secret: true });
      if (again === null) return null;
      if (again.map(digitsIn).includes(v)) { obFill(name, v); return v; }
      await obSay(g, L.obPinMismatch);
      continue;
    }
    obFill(name, v);
    const shown = name === 'phone' || name === 'code' ? spaced(v) : v;
    const ok = await obAsk(g, L.obConfirm(shown));
    if (ok === null) return null;
    const yn = ok.length ? parseYesNo(ok[0]) || ok.map(parseYesNo).find(Boolean) : null;
    if (yn === 'no') { obFill(name, ''); continue; }
    return v; // "हाँ", or silence with the value on screen
  }
  return null;
}
async function obRun(first) {
  const g = ++ob.gen;
  ob.on = true; ob.said = ''; ob.heard = '';
  render();
  // 1. Who Munim ji is, and the language. Nothing heard: Hindi.
  if (first) {
    const alts = await obAsk(g, t('hi').obIntro, { lang: 'hi', maxMs: 8000 });
    if (alts === null) return;
    const said = alts[0] || '';
    let cl = alts.map(langFromReply).find(Boolean) || null;
    if (!cl && said.trim().split(/\s+/).length >= 2) cl = detectLang(said);
    if (!cl && !alts.length) await obSay(g, t('hi').obNoLang, 'hi');
    cl = cl || 'hi';
    S.setPref('lang', cl); S.setPref('langAuto', false); L = t(cl);
    render();
    await obSay(g, L.obLangSet);
  }
  // 2. Shopkeeper or customer
  let tab = null;
  for (let i = 0; i < 3 && !tab; i++) {
    const alts = await obAsk(g, i ? L.obRoleAgain : L.obRole);
    if (alts === null) return;
    tab = alts.map(roleFromReply).find(Boolean) || null;
  }
  if (!tab) return obEnd(g, L.obTapRole);
  ui.login = { tab, mode: 'login', error: '', busy: false, vals: {} };
  render();
  // 3. A new account, or logging in
  let acc = null;
  for (let i = 0; i < 3 && !acc; i++) {
    const alts = await obAsk(g, tab === 'shop' ? L.obHaveShop : L.obHaveCust);
    if (alts === null) return;
    acc = alts.map(accountReply).find(Boolean) || null;
  }
  if (!acc) return obEnd(g, L.obTypeRest);
  ui.login.mode = acc === 'have' ? 'login' : tab === 'shop' ? 'register' : 'activate';
  render();
  // 4. Each field, then register or log in. A wrong PIN or number: asked again, twice at most.
  const fields = ui.login.mode === 'register' ? ['name', 'shopName', 'phone', 'pin'] : ui.login.mode === 'activate' ? ['phone', 'code', 'pin'] : ['phone', 'pin'];
  for (let attempt = 0; attempt < 3; attempt++) {
    for (const f of fields) {
      const v = await obField(g, f);
      if (v === null) { if (obAlive(g)) obEnd(g, L.obTypeRest); return; }
    }
    if (!obAlive(g)) return;
    await obSay(g, ui.login.mode === 'login' ? L.obLoggingIn : L.obCreating);
    const form = document.querySelector('form[data-form="login"]');
    if (!form || !obAlive(g)) return;
    await submitLogin(form, { quiet: true });
    if (!obAlive(g)) return;
    if (role()) {
      ob.on = false; ob.gen++;
      setMunimPref('on');
      render();
      const sess = API.session();
      await V.speak(L.welcome((sess && sess.user && sess.user.name) || '') + ' ' + (role() === 'customer' ? L.obDoneCust : L.obDone), lang());
      if (role() && !munim.on) startMunim({ silent: true });
      return;
    }
    const err = ui.login.error || L.err.generic;
    if (attempt === 2) return obEnd(g, err);
    // a number already registered: log in with it instead
    if (ui.login.mode === 'register' && ui.login.code === 'phone_taken') { ui.login.mode = 'login'; fields.splice(0, fields.length, 'pin'); }
    else for (const f of fields) if (f !== 'name' && f !== 'shopName') obFill(f, '');
    ui.login.vals = { ...(ui.login.vals || {}), pin: '' };
    render();
    await obSay(g, L.obRetry(err));
  }
}

// ---- a screen by voice: "स्टॉक दिखाओ", "प्रोफ़ाइल खोलो", "सेटिंग्स", "उधार वाले दिखाओ", "होम"
function openPage(pg) {
  closeSheet();
  if (pg === 'inventory') openInventory();
  else if (pg === 'profile') openProfile();
  else if (pg === 'dues') openReminders(false);
  else if (pg === 'orders') openOrdersPage();
  else if (pg === 'settings') { ui.view = 'home'; render(); openSettings(); }
  else { ui.view = 'home'; render(); window.scrollTo({ top: 0 }); }
  const m = L.pageSay[pg] || L.pageSay.home;
  toast(m); return say(m);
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
  if (munim.on && role() === 'customer') return custMunimWake(alts);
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
    try { await R.putClip(e.id, res.blob); S.updateEntry(e.id, { consent: true }); } catch (err) { return toast(L.noRecorder, 'warn'); }
    render();
    toast(L.consentSaved); say(L.consentSaved);
  } else if (res.error === 'denied' || res.error === 'failed') toast(L.noRecorder, 'warn');
}


function showBalance(c) {
  recent.asked[c.id] = Date.now();
  ui.view = 'customer'; ui.cid = c.id; ui.flash = 'bal';
  render(); window.scrollTo({ top: 0 });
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
  if (clears(e, bal)) return offerReceipt(c, msg);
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
  ui.view = 'home'; ui.flash = [...new Set(saved.map(e => 'c-' + e.cid))];
  render(); window.scrollTo({ top: 0 });
  toast(secs ? `${msg} · ${L.savedIn(secs)}` : msg, 'ok', { undo: saved.map(e => e.id).join(',') });
  // a customer whose udhaar this sentence cleared (checked on their last entry in it)
  const done = saved.filter(e => saved.filter(x => x.cid === e.cid).pop() === e && e.type === 'payment' && lastClearing(S.get().entries.filter(x => x.cid === e.cid).sort((x, y) => x.at - y.at))?.entry.id === e.id && S.balance(e.cid) <= 0);
  say(msg + lowWarnText(out) + done.map(e => ' ' + L.clearedSay(nm(S.customer(e.cid)))).join(''));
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
  if (flow.sheet === 'cleared') closeSheet();
  S.removeEntry(id); R.delClip(id);
  V.chime('undo');
  render();
  toast(L.undone(desc), 'warn');
  say(L.undone(desc));
}
function undoEntries(ids) {
  if (ids.length === 1) return undoEntry(ids[0]);
  if (flow.sheet === 'cleared') closeSheet();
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
  ui.view = 'reminders'; ui.remind = { picked: null, queue: null, idx: 0 };
  render(); window.scrollTo({ top: 0 });
  if (spoken) {
    const due = S.dueList().filter(x => ui.remind.picked.has(x.c.id));
    say(L.remindSay(due.length, due.reduce((a, x) => a + x.bal, 0)));
  }
}

// ---- type instead of speaking
function openType(prefill) {
  openSheet(`<h2>${esc(L.typeTitle)}</h2>
    <form data-form="type"><div style="display:flex;gap:8px;margin-top:10px">
      <input class="input" id="type-in" placeholder="${esc(L.typePlaceholder)}" autocomplete="off" value="${esc(prefill || '')}">
      <button class="btn primary small" type="submit">${esc(L.go)}</button></div></form>
    <p class="preview-label">${esc(L.sayLike)}</p>
    <div class="examples">${L.examples.map(x => `<button class="example" data-act="example" data-text="${esc(x)}">${esc(x)}</button>`).join('')}</div>`, 'type');
  setTimeout(() => { const i = $('#type-in'); if (i) i.focus(); }, 340);
}
function submitTyped(text) {
  if (!text || !text.trim()) return;
  closeSheet(true);
  autoLang(text);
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
    <div class="actions one"><button class="btn primary full" data-act="m-go">${esc(L.go)}</button></div>`, 'manual');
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
function openSettings() {
  const s = S.get();
  const langs = Object.entries(LANGS).map(([k, v]) => `<button aria-pressed="${!s.langAuto && s.lang === k}" data-act="s-lang" data-lang="${k}">${esc(v.label)}</button>`).join('');
  openSheet(`<h2>${esc(L.settings)}</h2>
    <div class="field"><span>${esc(L.language)}</span><div class="seg three" role="group">${langs}</div>${s.langAuto ? `<small class="lang-auto-note">${esc(L.langAutoNote)}</small>` : ''}</div>
    <label class="field"><span>${esc(L.shopName)}</span><input class="input" id="s-shop" value="${esc(s.shop.name)}" autocomplete="off"></label>
    <label class="field"><span>${esc(L.upiId)}</span><input class="input" id="s-upi" value="${esc(s.shop.upi)}" placeholder="${esc(L.upiPlaceholder)}" inputmode="email" spellcheck="false" autocomplete="off"></label>
    <div class="toggle"><span>${esc(L.voiceReplies)}</span><button class="switch" role="switch" aria-checked="${s.voiceReplies}" data-act="s-voice" aria-label="${esc(L.voiceReplies)}"></button></div>
    <div class="toggle"><span>${esc(L.consentSetting)}</span><button class="switch" role="switch" aria-checked="${consentOn()}" data-act="s-consent" aria-label="${esc(L.consentSetting)}"></button></div>
    <button class="btn secondary full" style="margin-top:12px" data-act="profile">${icon('file', 20)}${esc(L.profileBtn)}</button>
    <button class="btn secondary full" style="margin-top:12px" data-act="price-list">${esc(L.priceList)}</button>
    <div class="account-box"><span>${esc(L.account)}</span><b>${esc((API.session().user || {}).name || '')} · ${esc((API.session().user || {}).phone || '')}</b>
      <span id="sync-chip" class="sync-chip ${sync.status}">${esc(L.sync[sync.status])}</span>
      <button class="btn secondary full" data-act="logout">${esc(L.logout)}</button></div>
    <div class="actions">${(API.session().shop || {}).demo ? `<button class="btn danger" data-act="s-reset">${esc(L.resetDemo)}</button>` : ''}<button class="btn primary" data-act="s-save">${esc(L.save)}</button></div>
    <p class="fineprint">${icon('lock', 14)} ${esc(L.privacy)}</p>`, 'settings');
}

// ---------------------------------------------------------------- orders and what customers tell the shop
// A customer orders from their own app ("4 पारले जी, 2 मैगी"). मुनीम जी reads it against the shelf
// and the customer's khata, says what it found, and on "हाँ" writes it as udhaar. The customer then
// says whether it arrived, with feedback, which the shop sees here too. Customers can also say an
// entry is wrong, that they paid, or by when they will pay.
const inbox = { orders: [], notes: [], at: 0, busy: false };
const SEEN = 'bolokhata.seenOrders';
const seenOrders = () => { try { return new Set(JSON.parse(localStorage.getItem(SEEN) || '[]')); } catch (e) { return new Set(); } };
function markSeen(id) { const s = seenOrders(); s.add(id); localStorage.setItem(SEEN, JSON.stringify([...s].slice(-300))); }
const newOrders = () => inbox.orders.filter(o => o.status === 'new');
const openNotes = () => inbox.notes.filter(n => n.status === 'open');
const promiseOf = cid => inbox.notes.find(n => n.kind === 'promise' && n.status === 'open' && n.customerId === cid) || null;
const todayISO = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const promisedAhead = cid => { const p = promiseOf(cid); return !!(p && p.dueDate >= todayISO()); };
const dueDateText = iso => { const [y, m, d] = iso.split('-').map(Number); return shortDate(new Date(y, m - 1, d).getTime(), lang()); };
const custOf = x => (x && x.customerId ? S.customer(x.customerId) : null);
const whoOf = x => { const c = custOf(x); return c ? nm(c) : x.customerName || '—'; };

async function loadInbox() {
  const sess = API.session();
  if (role() !== 'shopkeeper' || !sess || API.expired(sess) || sess.user.local || !navigator.onLine || inbox.busy) return;
  inbox.busy = true;
  try { const r = await API.call('GET', '/shop/inbox'); inbox.orders = r.orders || []; inbox.notes = r.notes || []; inbox.at = Date.now(); }
  catch (e) { return; }
  finally { inbox.busy = false; }
  if (['home', 'orders', 'customer', 'reminders'].includes(ui.view) && !document.querySelector('#app input:focus, #app textarea:focus')) render();
  announceOrders();
  announceNotes();
}
// A new order: open it and say it (hands-free too), unless something else is on screen; then try at the next check.
function announceOrders() {
  if (role() !== 'shopkeeper' || flow.sheet || !$('#listen').hidden || V.isSpeaking()) return;
  const seen = seenOrders();
  const o = newOrders().slice().reverse().find(x => !seen.has(x.id));
  if (!o) return;
  markSeen(o.id);
  V.chime('ok'); V.vibrate(40);
  openOrder(o.id, true);
}

// With मुनीम जी on, what customers tell the shop is read out too: "I paid" (write jama?), "wrong
// entry" (open the khata?), a promise, and whether an order arrived. Each only once.
const SEEN_N = 'bolokhata.seenNotes';
const seenNotes = () => { try { return new Set(JSON.parse(localStorage.getItem(SEEN_N) || '[]')); } catch (e) { return new Set(); } };
function markNoteSeen(id) { const s = seenNotes(); s.add(id); localStorage.setItem(SEEN_N, JSON.stringify([...s].slice(-300))); }
function announceNotes() {
  if (role() !== 'shopkeeper' || !always() || flow.sheet || !$('#listen').hidden || V.isSpeaking()) return;
  const seen = seenNotes(), recent = iso => iso && Date.now() - new Date(iso).getTime() < 86400000;
  const n = inbox.notes.slice().reverse().find(x => x.status === 'open' && !seen.has(x.id) && recent(x.createdAt));
  if (n) { markNoteSeen(n.id); return sayNote(n); }
  const o = inbox.orders.slice().reverse().find(x => x.status === 'accepted' && x.received !== null && x.received !== undefined && !seen.has('fb-' + x.id) && recent(x.receivedAt));
  if (o) {
    markNoteSeen('fb-' + o.id);
    const m = o.received ? L.vFbGot(whoOf(o), o.feedback) : L.vFbNot(whoOf(o), o.feedback);
    V.chime(o.received ? 'ok' : 'warn'); toast(m, o.received ? 'ok' : 'warn'); say(m);
  }
}
function sayNote(n) {
  const c = custOf(n), who = whoOf(n);
  V.chime('ok'); V.vibrate(30);
  if (n.kind === 'promise' || !c || (n.kind === 'paid' && !(n.amount > 0))) {
    const m = n.kind === 'promise' ? L.vNotePromise(who, n.amount, dueDateText(n.dueDate))
      : n.kind === 'paid' ? L.vNotePaid(who, n.amount || 0, n.note).replace(/[^।.?]*\?$/, '') : L.vNoteWrong(who, '', n.note).replace(/[^।.?]*\?$/, '');
    toast(m); return say(m);
  }
  const e = n.entryId ? S.get().entries.find(x => x.id === n.entryId) : null;
  const what = n.kind === 'paid' ? L.vNotePaid(who, n.amount, n.note)
    : L.vNoteWrong(who, e ? (e.type === 'credit' ? L.credit : L.payment) + ' ' + money(e.amount) : '', n.note);
  openSheet(`<h2>${esc(L.vNoteTitle(who))}</h2><p class="sub">${esc(what)}</p>${earHTML(L.sayYesNo)}
    <div class="actions"><button class="btn secondary" data-act="close-sheet">${esc(L.later)}</button>
      ${n.kind === 'paid' ? `<button class="btn primary" data-act="note-jama" data-id="${esc(n.id)}">${esc(L.noteJamaBtn)}</button>`
        : `<button class="btn primary" data-act="open" data-id="${esc(c.id)}">${esc(L.noteSeeEntry)}</button>`}</div>`, 'note');
  flow.pending = null;
  let tries = 0;
  const handler = alts => {
    if (flow.sheet !== 'note') return;
    const yn = ynOf(alts);
    if (yn === 'yes') { closeSheet(); if (n.kind === 'paid') return noteJama(n.id); ui.view = 'customer'; ui.cid = c.id; render(); window.scrollTo({ top: 0 }); return; }
    if (yn === 'no' || parseLater(alts[0] || '')) { closeSheet(); return say(L.vNoteLater); }
    if (++tries > 2) return;
    listenInSheet(handler, L.sayYesNo);
  };
  sayThenListen(what, handler, L.sayYesNo);
}

/** What मुनीम जी checks in an order: each item against the shelf and the price list, and the customer's khata. */
function orderInsight(o) {
  const p = parseBest([o.text], []);
  const raw = p.intent === 'multi' ? p.entries.flatMap(e => e.lines || []) : p.lines || [];
  const lines = raw.filter(l => l.id || l.newItem).map(l => ({ ...l }));
  const st = S.get().stock;
  const before = Object.fromEntries(lines.filter(l => l.id).map(l => [l.id, st[l.id]]));
  capToStock(lines, {});
  const bill = priceLines(lines, cat());
  const rows = bill.lines.map((l, i) => {
    const name = l.id ? itemName(l.id) : newItemName(l.newItem);
    let state = 'ok';
    if (!l.id) state = 'new';
    else if (before[l.id] === undefined) state = 'nocount';
    else if (lines[i].asked) state = before[l.id] <= 0 ? 'out' : 'short';
    return { name, text: lineText(l.asked ? { ...l, qty: l.asked.qty, unit: l.asked.unit } : l), give: lineText(l), state, total: l.total, have: before[l.id] };
  });
  const c = custOf(o);
  return { lines: bill.lines, total: bill.complete && bill.total > 0 ? bill.total : null, rows, c, bal: c ? S.balance(c.id) : 0, days: c ? S.dueDays(c.id) || 0 : 0,
    promise: c ? promiseOf(c.id) : null, understood: rows.length > 0, allOk: rows.length > 0 && rows.every(r => r.state === 'ok' || r.state === 'nocount') };
}
function orderSpeech(o, ins) {
  const name = whoOf(o), parts = [L.ordNewSay(name, ins.rows.map(r => r.text).join(', ') || o.text)];
  if (!ins.understood) parts.push(L.ordNotUnderstood);
  else if (ins.allOk) parts.push(L.ordAllIn);
  else for (const r of ins.rows) {
    if (r.state === 'out') parts.push(L.ordOut(r.name));
    else if (r.state === 'short') parts.push(L.ordShort(r.name, r.give));
    else if (r.state === 'new') parts.push(L.ordNewItem(r.name));
  }
  parts.push(ins.total !== null ? L.ordBill(ins.total) : L.ordNoPrice);
  if (ins.bal > 0) parts.push(L.ordOwes(ins.bal, ins.days));
  if (ins.promise) parts.push(L.ordPromise(dueDateText(ins.promise.dueDate)));
  parts.push(L.ordAsk);
  return parts.join(' ');
}
function openOrder(id, spoken) {
  const o = inbox.orders.find(x => x.id === id);
  if (!o) return;
  if (o.status !== 'new') return openOrdersPage();
  const ins = orderInsight(o);
  flow.order = { id, ins };
  const chip = r => `<span class="ord-chip ${r.state}">${esc(L.ordState[r.state](r))}</span>`;
  const rows = ins.rows.map(r => `<div class="ord-row"><span class="what">${esc(r.text)}</span>${chip(r)}<span class="num">${r.total !== null && r.total !== undefined ? money(r.total) : '—'}</span></div>`).join('');
  openSheet(`<h2>${esc(L.ordTitle(whoOf(o)))}</h2>
    <p class="sub ord-said">“${esc(o.text)}” · ${esc(dateLabel(new Date(o.createdAt).getTime(), lang()))}</p>
    <div class="ord-rows">${rows || `<p class="sub">${esc(L.ordNotUnderstood)}</p>`}</div>
    ${ins.total !== null ? `<div class="ord-total"><span>${esc(L.ordBillLbl)}</span><b class="num">${money(ins.total)}</b></div>`
      : `<label class="field"><span>${esc(L.ordAmtLbl)}</span><input class="input" id="ord-amt" inputmode="decimal" placeholder="₹" autocomplete="off"></label>`}
    <p class="ord-cust">${esc(ins.c ? (ins.bal > 0 ? L.ordOwesLine(money(ins.bal), ins.days) : L.noDue) : L.ordNoCust)}${ins.promise ? ' · ' + esc(L.promiseLine(dueDateText(ins.promise.dueDate))) : ''}</p>
    ${earHTML(L.sayYesNo)}
    <div class="actions"><button class="btn secondary" data-act="ord-no">${esc(L.ordDecline)}</button><button class="btn primary" data-act="ord-yes" ${ins.c ? '' : 'disabled'}>${esc(L.ordAccept)}</button></div>
    <div class="actions one"><button class="btn secondary full later-btn" data-act="close-sheet">${esc(L.later)}</button></div>`, 'order');
  const handler = alts => {
    const yn = parseYesNo(alts[0]) || alts.map(parseYesNo).find(Boolean) || null;
    if (yn === 'yes') return acceptOrder(true);
    if (yn === 'no') return declineOrder();
    const amt = ins.total === null ? alts.map(parseAmount).find(a => a) : null;
    if (amt) { const i = $('#ord-amt'); if (i) i.value = amt; return acceptOrder(true); }
    if (parseLater(alts[0])) { closeSheet(); return say(L.laterSay); }
    listenInSheet(handler, L.sayYesNo);
  };
  flow.pending = null;
  if (spoken || always()) sayThenListen(orderSpeech(o, ins), handler, L.sayYesNo);
  else say(orderSpeech(o, ins));
}
async function acceptOrder(voice) {
  const f = flow.order;
  if (!f) return;
  const o = inbox.orders.find(x => x.id === f.id), ins = f.ins;
  if (!o || !ins.c) return;
  const amount = ins.total !== null ? ins.total : Number(String(($('#ord-amt') || {}).value || '').replace(/[^\d.]/g, ''));
  if (!(amount > 0)) {
    const i = $('#ord-amt'); if (i) i.focus();
    toast(L.ordNeedAmt, 'warn');
    if (voice) sayThenListen(L.ordNeedAmt, alts => { const a = alts.map(parseAmount).find(x => x); if (a) { const el = $('#ord-amt'); if (el) el.value = a; acceptOrder(true); } }, L.ordAmtLbl);
    return;
  }
  const c = ins.c;
  const lines = ins.total !== null ? ins.lines : [];
  const stockOut = lines.length ? S.tracked(stockDelta(lines, cat())) : null;
  const items = [...new Set(lines.filter(l => l.id).map(l => l.id))];
  const e = S.addEntry({ cid: c.id, type: 'credit', amount, items, lines: linesToSave({ bill: { lines } }), via: 'order', transcript: o.text, stockOut });
  try { await API.call('POST', `/shop/orders/${encodeURIComponent(o.id)}/decide`, { accept: true, total: amount, entryId: e.id }); }
  catch (err) {
    S.removeEntry(e.id);
    toast(L.err[err.code] || L.ordFailed, 'warn'); say(L.ordFailed);
    return;
  }
  Object.assign(o, { status: 'accepted', total: amount, entryId: e.id, decidedAt: new Date().toISOString() });
  flow.order = null;
  closeSheet();
  V.chime('ok'); V.vibrate(35);
  if (always()) { ui.view = 'home'; ui.flash = 'c-' + c.id; } else { ui.view = 'orders'; }
  render();
  const msg = L.ordAccepted(nm(c), amount, S.balance(c.id)) + lowWarnText(stockOut);
  toast(msg, 'ok', { undo: e.id });
  say(msg);
}
async function declineOrder() {
  const f = flow.order;
  if (!f) return;
  const o = inbox.orders.find(x => x.id === f.id);
  if (!o) return;
  const reason = String(($('#ord-reason') || {}).value || '').trim() || (f.ins.rows.some(r => r.state === 'out') ? L.ordOutReason : '');
  try { await API.call('POST', `/shop/orders/${encodeURIComponent(o.id)}/decide`, { accept: false, reason }); }
  catch (err) { toast(L.err[err.code] || L.ordFailed, 'warn'); return; }
  Object.assign(o, { status: 'declined', reason });
  flow.order = null;
  closeSheet(); render();
  const m = L.ordDeclined(whoOf(o));
  toast(m, 'warn'); say(m);
}
async function noteDone(id, quiet) {
  const n = inbox.notes.find(x => x.id === id);
  if (!n) return;
  try { await API.call('POST', `/shop/notes/${encodeURIComponent(id)}/done`); } catch (err) { toast(L.err[err.code] || L.ordFailed, 'warn'); return false; }
  n.status = 'done'; render();
  if (!quiet) toast(L.noteDoneMsg);
  return true;
}
// "I paid ₹950" from the customer: write it as jama, then mark the note done
async function noteJama(id) {
  const n = inbox.notes.find(x => x.id === id), c = custOf(n);
  if (!n || !c || !(n.amount > 0)) return;
  const e = S.addEntry({ cid: c.id, type: 'payment', amount: n.amount, items: [], via: 'upi', transcript: n.note || '' });
  await noteDone(id, true);
  V.chime('ok');
  const bal = S.balance(c.id), msg = L.saved({ type: 'payment', name: nm(c) }, bal);
  render();
  toast(msg, 'ok', { undo: e.id });
  if (clears(e, bal)) return offerReceipt(c, msg);
  say(msg);
}
function openOrdersPage() { closeSheet(); ui.view = 'orders'; render(); window.scrollTo({ top: 0 }); loadInbox(); }
function viewOrders() {
  const fresh = newOrders(), notes = openNotes();
  const old = inbox.orders.filter(o => o.status !== 'new');
  const oRow = o => {
    const c = custOf(o);
    const st = o.status === 'accepted' ? (o.received === true ? L.ordGot : o.received === false ? L.ordNotGot : L.ordWaiting) : L.ordStatus[o.status] || o.status;
    return `<li><button class="row" data-act="ord-open" data-id="${esc(o.id)}">${c ? avatar(c) : '<span class="avatar">?</span>'}
      <span class="info"><span class="name">${esc(whoOf(o))}</span><span class="meta">“${esc(o.text)}”</span>
        <span class="meta">${esc(dateLabel(new Date(o.createdAt).getTime(), lang()))} · <b class="ord-st ${o.status}${o.received === false ? ' bad' : ''}">${esc(st)}</b></span>
        ${o.feedback ? `<span class="meta feedback">“${esc(o.feedback)}”</span>` : ''}</span>
      ${o.total !== null && o.total !== undefined ? `<span class="amt num">${money(o.total)}</span>` : ''}</button></li>`;
  };
  const nRow = n => {
    const c = custOf(n);
    const e = n.entryId ? S.get().entries.find(x => x.id === n.entryId) : null;
    const what = n.kind === 'wrong' ? L.noteWrong(e ? `${e.type === 'credit' ? L.credit : L.payment} ${money(e.amount)}, ${shortDate(e.at, lang())}` : '')
      : n.kind === 'paid' ? L.notePaid(money(n.amount || 0)) : L.notePromise(dueDateText(n.dueDate), n.amount ? money(n.amount) : '');
    const btns = n.kind === 'paid' ? `<button class="btn small primary" data-act="note-jama" data-id="${esc(n.id)}" ${c ? '' : 'disabled'}>${esc(L.noteJamaBtn)}</button><button class="btn small secondary" data-act="note-done" data-id="${esc(n.id)}">${esc(L.noteNotGot)}</button>`
      : n.kind === 'wrong' ? `${c ? `<button class="btn small secondary" data-act="open" data-id="${esc(c.id)}">${esc(L.noteSeeEntry)}</button>` : ''}<button class="btn small primary" data-act="note-done" data-id="${esc(n.id)}">${esc(L.noteFixed)}</button>`
      : `<button class="btn small secondary" data-act="note-done" data-id="${esc(n.id)}">${esc(L.noteOk)}</button>`;
    return `<li class="note-row ${n.kind}"><div class="note-head">${c ? avatar(c) : ''}<div><b>${esc(whoOf(n))}</b><p>${esc(what)}</p>${n.note ? `<p class="feedback">“${esc(n.note)}”</p>` : ''}<small>${esc(dateLabel(new Date(n.createdAt).getTime(), lang()))}</small></div></div>
      <div class="note-btns">${btns}</div></li>`;
  };
  return `<div class="sub-top"><button class="back" data-act="home" aria-label="${esc(L.back)}">${icon('back', 26)}</button><h1>${esc(L.ordersTitle)}</h1></div>
    ${munimBar(false)}
    <section class="section"><div class="list-head"><h2>${esc(L.ordNewH)}</h2><span>${fresh.length}</span></div>
      ${fresh.length ? `<ul class="card list">${fresh.map(oRow).join('')}</ul>` : `<div class="card empty">${esc(L.ordNone)}</div>`}</section>
    <section class="section"><div class="list-head"><h2>${esc(L.notesH)}</h2><span>${notes.length}</span></div>
      ${notes.length ? `<ul class="card list notes">${notes.map(nRow).join('')}</ul>` : `<div class="card empty">${esc(L.notesNone)}</div>`}</section>
    ${old.length ? `<section class="section"><div class="list-head"><h2>${esc(L.ordOldH)}</h2><span>${old.length}</span></div><ul class="card list">${old.map(oRow).join('')}</ul></section>` : ''}
    <p class="fineprint" style="padding:0 16px 120px">${esc(L.ordHint)}</p>`;
}

// ---------------------------------------------------------------- events
const actions = {
  'set-lang': el => { obStop(); S.setPref('lang', el.dataset.lang); S.setPref('langAuto', false); L = t(el.dataset.lang); ui.view = 'home'; render(); say(L.tagline); },
  // No language picked: start in the phone's own language if it is Marathi or Hindi (else Hindi), and set it from the first clear sentence
  'auto-lang': () => { obStop(); S.setPref('lang', guessLang()); S.setPref('langAuto', true); L = t(lang()); ui.view = 'home'; render(); toast(L.langAutoOn); },
  home: () => { closeSheet(); ui.view = 'home'; render(); window.scrollTo({ top: 0 }); },
  edit: el => openEdit(el.dataset.id),
  open: el => { closeSheet(); ui.view = 'customer'; ui.cid = el.dataset.id; render(); window.scrollTo({ top: 0 }); },
  reminders: () => openReminders(false),
  settings: () => openSettings(),
  profile: () => openProfile(),
  'pf-locate': () => profileLocate(),
  'pf-save': () => profileSave(),
  'pf-clear': el => {
    if (!ui.pf) return;
    ui.pf.address = ($('#pf-addr') || {}).value ?? ui.pf.address; ui.pf.hours = ($('#pf-hours') || {}).value ?? ui.pf.hours;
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
  'rcpt-wa': el => { const c = S.customer(el.dataset.id); if (flow.sheet === 'cleared') closeSheet(); if (c) sendReceiptWa(c); },
  'rcpt-pdf': el => { const c = S.customer(el.dataset.id); if (flow.sheet === 'cleared') closeSheet(); if (c) sharePdf(c, 'receipt'); },
  'portal-rcpt': () => portalReceipt(),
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
  's-lang': el => { document.querySelectorAll('[data-act="s-lang"]').forEach(b => b.setAttribute('aria-pressed', b === el)); flow.settingsLang = el.dataset.lang; },
  's-voice': el => { el.setAttribute('aria-checked', el.getAttribute('aria-checked') !== 'true'); },
  's-consent': el => { el.setAttribute('aria-checked', el.getAttribute('aria-checked') !== 'true'); },
  'price-list': () => openPriceList(),
  'weekly-send': () => {
    const list = weeklyDue() || [];
    S.setPref('weeklyAt', Date.now());
    openReminders(false);
    ui.remind.picked = new Set(list.map(x => x.c.id)); // exactly the customers the prompt counted
    render(); window.scrollTo({ top: 0 });
    say(L.remindSay(list.length, list.reduce((a, x) => a + x.bal, 0)));
  },
  'weekly-later': () => { S.setPref('weeklyAt', Date.now() - WEEK + 86400000); render(); }, // ask again tomorrow
  'login-tab': el => { obStop(); ui.login = { tab: el.dataset.tab, mode: 'login', error: '', busy: false }; render(); },
  'login-mode': el => { obStop(); ui.login.mode = el.dataset.mode; ui.login.error = ''; render(); },
  // The server is unreachable (no internet, or not deployed yet): run the app as it was, offline, with the demo shop.
  'login-offline': () => {
    API.setSession({ token: null, expiresAt: new Date(Date.now() + 30 * 86400000).toISOString(), user: { role: 'shopkeeper', name: 'Demo', local: true },
      shop: { id: 'local-demo', name: 'शर्मा किराना', latin: 'Sharma Kirana', lang: lang(), demo: true, local: true } });
    S.resetDemo(); S.replaceState({ ...S.get() }, 'local-demo');
    syncCatalog(); ui.login = { tab: 'shop', mode: 'login', error: '', busy: false }; ui.view = 'home';
    render(); say(L.tagline);
  },
  'login-lang': el => { obStop(); S.setPref('lang', el.dataset.lang); S.setPref('langAuto', false); L = t(el.dataset.lang); render(); },
  'portal-lang': el => { S.setPref('lang', el.dataset.lang); S.setPref('langAuto', false); L = t(el.dataset.lang); render(); },
  'portal-ask': () => portalAsk(),
  'my-order': () => myOrderSheet(''),
  'my-ord-mic': () => dictateOrder(),
  'my-ord-send': () => sendMyOrder(),
  'my-ord-cancel': el => portalPost(`/me/orders/${encodeURIComponent(el.dataset.id)}/cancel`, {}, L.ordCancelled),
  'my-ord-got': el => myReceivedSheet(el.dataset.id, true),
  'my-ord-notgot': el => myReceivedSheet(el.dataset.id, false),
  'my-recv-send': () => sendMyReceived(),
  'my-paid': () => myPaidSheet(),
  'my-paid-send': () => sendMyPaid(),
  'my-promise': () => myPromiseSheet(),
  'my-prom-send': () => sendMyPromise(),
  'portal-wrong': el => myWrongSheet(el.dataset.id),
  'my-wrong-send': () => sendMyWrong(),
  'my-stmt': () => myStatement(),
  'lang-note': () => {
    ui.langNote = null;
    if (role() === 'customer') { render(); const el = $('#portal-lang'); if (el) el.scrollIntoView({ behavior: 'smooth' }); return; }
    render(); openSettings();
  },
  logout: () => doLogout(),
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
  stock: () => openStock(false),
  inventory: () => openInventory(),
  orders: () => openOrdersPage(),
  'toast-close': () => hideToast(),
  'ob-start': el => obRun(el.dataset.first === '1'),
  'ob-stop': () => obStop(),
  'ord-open': el => openOrder(el.dataset.id, false),
  'ord-yes': () => acceptOrder(false),
  'ord-no': () => declineOrder(),
  'note-done': el => noteDone(el.dataset.id),
  'note-jama': el => noteJama(el.dataset.id),
  'inv-step': el => { const id = el.dataset.id, q = S.get().stock[id] || 0; setCount(id, Math.max(0, Math.round((q + Number(el.dataset.d)) * 1000) / 1000)); },
  'inv-track': el => setCount(el.dataset.id, 0),
  'inv-add': () => { ui.addItem = null; openAddItem(); },
  'ai-unit': el => { readAddItem(); ui.addItem.unit = el.dataset.u; openAddItem(); },
  'ai-save': () => saveAddItem(),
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
  'pl-save': () => {
    const c = cat();
    document.querySelectorAll('.price-in').forEach(inp => {
      const v = parseFloat(inp.value);
      const it = c[inp.dataset.pid];
      if (it && !isNaN(v) && v > 0 && v !== it.price) S.setPrice(it.id, v);
    });
    syncCatalog(); closeSheet(); render(); toast(L.save);
  },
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
    if (flow.settingsLang) { S.setPref('lang', flow.settingsLang); S.setPref('langAuto', false); }
    flow.settingsLang = null;
    closeSheet(); render();
  },
  's-reset': () => { if (confirm(L.resetConfirm)) { S.resetDemo(); closeSheet(); ui.view = 'home'; render(); } }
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
  if (ev.target.classList.contains('inv-qty')) setCount(ev.target.dataset.iid, ev.target.value.trim() === '' ? NaN : parseFloat(ev.target.value.replace(',', '.')));
});

document.addEventListener('keydown', ev => {
  if (ev.key === 'Enter') {
    if (ev.target.id === 'amt') actions['amount-go']();
    if (ev.target.id === 'new-name') actions['add-new-name']();
    if (ev.target.id === 'm-amt') actions['m-go']();
    if (ev.target.id === 'e-amt') actions['e-save']();
    if (ev.target.classList && ev.target.classList.contains('inv-qty')) ev.target.blur(); // commits through "change"
    if (ev.target.id === 'ai-name' || ev.target.id === 'ai-price' || ev.target.id === 'ai-qty') saveAddItem();
  }
  if (ev.key === 'Escape') {
    if ($('#listen').classList.contains('on')) { cancelListening(); hideListen(); }
    else closeSheet();
  }
  // Hold Space to talk (desktop demo)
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

// ---------------------------------------------------------------- boot
const params = new URLSearchParams(location.search);
S.load();
const bootSess = API.session();
if (params.has('reset') && bootSess && bootSess.shop && bootSess.shop.demo && S.get().shopId === bootSess.shop.id && !API.expired(bootSess)) S.resetDemo();
API.whenLoggedOut(() => { if (!flow.sheet) render(); });
setInterval(() => { if (role() && API.expired() && navigator.onLine && !flow.sheet && $('#listen').hidden) render(); }, 60000);
syncCatalog();
if (params.get('lang') && LANGS[params.get('lang')]) S.setPref('lang', params.get('lang'));
render();
setTimeout(loadInbox, 2500);
// Munim ji was left on: on again as soon as the app opens (speaking waits for the first tap; listening needs no tap)
if (munimPref() && role() && !API.expired() && V.canListen()) setTimeout(() => { if (role() && !munim.on) startMunim({ silent: true }); }, 1200);
pingShop(true); // the shop shows online to its customers as soon as the app opens

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}
