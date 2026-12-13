// The account statement (हिसाब पर्ची) as a PDF, made entirely on the phone.
// The browser draws it on a canvas, which renders Hindi and Marathi properly
// (PDF libraries break Devanagari conjuncts), and each A4 page goes into a small
// PDF file as an image. No library, no server, works offline.

import { money, shortDate } from './i18n.js';
import { imageFrom } from './images.js';

const W = 1240, H = 1754; // A4 at 150 dpi
const M = 80;             // page margin
const C = { ink: '#1A1A17', muted: '#5E5B53', line: '#E2DDD0', head: '#12204D', headText: '#C9D3F5', band: '#F2EFE8',
  udhaar: '#B42318', jama: '#05704A', paper: '#FFFFFF' };
const BODY = 'Mukta, "Noto Sans Devanagari", "Nirmala UI", "Mangal", sans-serif';
const DISPLAY = '"Baloo 2", Mukta, "Noto Sans Devanagari", "Nirmala UI", sans-serif';
const COL = { date: M + 16, details: M + 200, credit: W - M - 200, paid: W - M - 16 }; // credit/paid are right edges

/**
 * @param st the statement from app.js buildStatement(): labels already in the customer's language
 * @returns Blob (application/pdf)
 */
export async function statementPdf(st) {
  if (document.fonts && document.fonts.ready) { try { await document.fonts.ready; } catch (e) { /* draw with what's there */ } }
  const logo = await imageFrom(st.logo);
  const pages = [];
  let ctx, y;
  const newPage = first => {
    const canvas = document.createElement('canvas');
    canvas.width = W; canvas.height = H;
    ctx = canvas.getContext('2d');
    ctx.fillStyle = C.paper; ctx.fillRect(0, 0, W, H);
    ctx.textBaseline = 'alphabetic';
    pages.push(canvas);
    y = first ? header() : continued();
  };
  const font = (w, px, fam = BODY) => { ctx.font = `${w} ${px}px ${fam}`; };
  const text = (s, x, yy, { color = C.ink, align = 'left' } = {}) => { ctx.fillStyle = color; ctx.textAlign = align; ctx.fillText(s, x, yy); };
  const rule = (yy, color = C.line, w = 2) => { ctx.fillStyle = color; ctx.fillRect(M, yy, W - 2 * M, w); };
  const wrap = (s, max) => {
    const words = String(s).split(' '), out = [];
    let cur = '';
    for (const w of words) { const t = cur ? cur + ' ' + w : w; if (ctx.measureText(t).width > max && cur) { out.push(cur); cur = w; } else cur = t; }
    if (cur) out.push(cur);
    return out;
  };

  function header() {
    const band = st.address ? 250 : 210;
    ctx.fillStyle = C.head; ctx.fillRect(0, 0, W, band);
    let x = M;
    if (logo) { // the shop's own logo, a rounded square at the left of the header
      const sz = 130, ly = 40;
      ctx.save(); ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(M, ly, sz, sz, 26); else ctx.rect(M, ly, sz, sz);
      ctx.clip(); ctx.fillStyle = '#FFFFFF'; ctx.fillRect(M, ly, sz, sz); ctx.drawImage(logo, M, ly, sz, sz); ctx.restore();
      x = M + sz + 34;
    }
    font(800, 58, DISPLAY); text(st.shop, x, 100, { color: '#FFFFFF' });
    font(600, 30); text(`${st.labels.title} · ${st.labels.no} ${st.no}`, x, 156, { color: C.headText });
    font(600, 28); text(`${st.labels.date}: ${st.dateText}`, W - M, 156, { color: C.headText, align: 'right' });
    if (st.address) {
      font(400, 24);
      let a = st.address.replace(/\s+/g, ' ');
      while (ctx.measureText(a).width > W - x - M && a.length > 10) a = a.slice(0, -2);
      if (a !== st.address.replace(/\s+/g, ' ')) a = a.trimEnd() + '…';
      text(a, x, 204, { color: C.headText });
    }
    let yy = band + 70;
    font(600, 24); text(st.labels.customer, M, yy, { color: C.muted });
    if (st.shopPhone) text(st.labels.shopPhone, W - M, yy, { color: C.muted, align: 'right' });
    yy += 46;
    font(700, 38); text(st.name, M, yy);
    if (st.shopPhone) { font(600, 30); text(st.shopPhone, W - M, yy, { align: 'right' }); }
    if (st.phone) { yy += 40; font(400, 28); text(st.phone, M, yy, { color: C.muted }); }
    return tableHead(yy + 50);
  }
  function continued() {
    font(700, 30, DISPLAY); text(`${st.shop} · ${st.labels.title} · ${st.no}`, M, 100);
    return tableHead(140);
  }
  function tableHead(yy) {
    ctx.fillStyle = C.band; ctx.fillRect(M, yy, W - 2 * M, 60);
    font(700, 24);
    text(st.labels.colDate, COL.date, yy + 40, { color: C.muted });
    text(st.labels.colDetails, COL.details, yy + 40, { color: C.muted });
    text(st.labels.credit, COL.credit, yy + 40, { color: C.muted, align: 'right' });
    text(st.labels.paid, COL.paid, yy + 40, { color: C.muted, align: 'right' });
    return yy + 60;
  }
  function row(dateText, title, details, amount, type, bold) {
    font(400, 24);
    const lines = details.flatMap(d => wrap(d, COL.credit - COL.details - 190));
    const h = 26 + 36 + lines.length * 34 + 16;
    if (y + h > H - 120) newPage(false);
    const top = y;
    font(600, 26); text(dateText, COL.date, top + 46, { color: C.muted });
    font(bold ? 700 : 600, 28); text(title, COL.details, top + 46);
    font(700, 30);
    if (amount !== null) text(money(amount), type === 'payment' ? COL.paid : COL.credit, top + 46, { color: type === 'payment' ? C.jama : C.udhaar, align: 'right' });
    font(400, 24);
    lines.forEach((l, i) => text(l, COL.details + 6, top + 46 + 36 + i * 34, { color: C.muted }));
    y = top + h;
    rule(y - 2);
  }

  newPage(true);
  if (st.opening) row('', st.labels.opening, [], Math.abs(st.opening), st.opening < 0 ? 'payment' : 'credit', true);
  for (const r of st.rows) {
    const title = r.type === 'credit' ? st.labels.credit : st.labels.paid + (r.via === 'upi' ? ' (UPI)' : '');
    row(shortDate(r.at, st.lang), title, r.details, r.amount, r.type, false);
  }

  // totals
  if (y + 300 > H - 120) newPage(false);
  y += 30;
  const tl = W - M - 520, tr = W - M - 16;
  const total = (label, value, color, big) => {
    font(big ? 800 : 600, big ? 40 : 28, big ? DISPLAY : BODY); text(label, tl, y + (big ? 48 : 38));
    text(value, tr, y + (big ? 48 : 38), { color, align: 'right' });
    y += big ? 70 : 50;
  };
  total(st.labels.totalCredit, money(st.credits), C.udhaar);
  total(st.labels.totalPaid, money(st.paid), C.jama);
  ctx.fillStyle = C.ink; ctx.fillRect(tl, y + 6, tr - tl, 3); y += 14;
  total(st.labels.due, (st.bal < 0 ? '−' : '') + money(st.bal), st.bal > 0 ? C.udhaar : C.jama, true);

  // the no-dues receipt: a green "paid in full" stamp with when it was cleared
  if (st.receipt) {
    y += 30;
    if (y + 170 > H - 140) newPage(false);
    ctx.save();
    ctx.fillStyle = '#E7F4EE'; ctx.strokeStyle = C.jama; ctx.lineWidth = 4;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(M, y, W - 2 * M, 150, 22); else ctx.rect(M, y, W - 2 * M, 150);
    ctx.fill(); ctx.stroke(); ctx.restore();
    font(800, 40, DISPLAY); text(`✓ ${st.labels.stamp}`, M + 36, y + 64, { color: C.jama });
    font(600, 28); text(st.receipt.paidOn, M + 36, y + 114, { color: C.ink });
    y += 150;
  }

  // payment, note, footer
  y += 30;
  if (st.upi) { font(600, 28); text(`${st.labels.pay}: ${st.upi}`, M, y); y += 46; }
  font(400, 22);
  text(st.labels.note, M, H - 110, { color: C.muted });
  text(st.labels.footer, M, H - 74, { color: C.muted });
  pages.forEach((p, i) => {
    const c2 = p.getContext('2d');
    c2.font = `400 22px ${BODY}`; c2.fillStyle = C.muted; c2.textAlign = 'right';
    if (pages.length > 1) c2.fillText(`${i + 1} / ${pages.length}`, W - M, H - 74);
  });

  const jpegs = [];
  for (const p of pages) {
    const blob = await new Promise(res => p.toBlob(res, 'image/jpeg', 0.9));
    jpegs.push({ w: W, h: H, jpeg: new Uint8Array(await blob.arrayBuffer()) });
  }
  return pdfFromJpegs(jpegs);
}

/** A minimal PDF: one A4 page per JPEG image. */
export function pdfFromJpegs(pages) {
  const enc = new TextEncoder();
  const chunks = [], offsets = [];
  let len = 0;
  const push = x => { const b = typeof x === 'string' ? enc.encode(x) : x; chunks.push(b); len += b.length; };
  const obj = (num, parts) => { offsets[num] = len; push(`${num} 0 obj\n`); [].concat(parts).forEach(push); push('\nendobj\n'); };
  push('%PDF-1.4\n%âãÏÓ\n');
  const n = pages.length;
  obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
  obj(2, `<< /Type /Pages /Count ${n} /Kids [${pages.map((_, i) => `${3 + 3 * i} 0 R`).join(' ')}] >>`);
  pages.forEach((p, i) => {
    const pg = 3 + 3 * i, ct = pg + 1, im = pg + 2;
    obj(pg, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595.28 841.89] /Resources << /XObject << /Im0 ${im} 0 R >> >> /Contents ${ct} 0 R >>`);
    const cs = 'q 595.28 0 0 841.89 0 0 cm /Im0 Do Q';
    obj(ct, [`<< /Length ${cs.length} >>\nstream\n`, cs, '\nendstream']);
    obj(im, [`<< /Type /XObject /Subtype /Image /Width ${p.w} /Height ${p.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.jpeg.length} >>\nstream\n`,
      p.jpeg, '\nendstream']);
  });
  const size = 3 + 3 * n;
  const xref = len;
  let x = `xref\n0 ${size}\n0000000000 65535 f \n`;
  for (let k = 1; k < size; k++) x += `${String(offsets[k]).padStart(10, '0')} 00000 n \n`;
  push(`${x}trailer\n<< /Size ${size} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  return new Blob(chunks, { type: 'application/pdf' });
}
