// Run: node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseCommand, parseBest, parseYesNo, parseAmount, parseChoice, parseName, parseLater, setCatalog, HINDI_COUNT, wakeSplit } from '../app/js/parser.js';
import { buildCatalog, priceLines, unitPrice } from '../app/js/pricing.js';
import { matchPayment } from '../app/js/match.js';
import { stockDelta, lowStock, trends, baseQty } from '../app/js/insights.js';
import { translit, displayLatin, key } from '../app/js/translit.js';
import { CUSTOMERS, seedState } from '../app/js/data.js';

const C = CUSTOMERS;
const id = name => C.find(c => c.latin === name).id;
const p = text => parseCommand(text, C);

function expectEntry(text, { intent, amount, who, items, isNew }) {
  const r = p(text);
  assert.equal(r.intent, intent, `${text} -> intent ${r.intent}`);
  if (amount !== undefined) assert.equal(r.amount, amount, `${text} -> amount ${r.amount}`);
  if (who) assert.equal(r.customer && r.customer.id, id(who), `${text} -> customer ${r.customer && r.customer.latin}`);
  if (isNew) assert.equal(r.newName && r.newName.latin, isNew, `${text} -> new ${JSON.stringify(r.newName)}`);
  if (items) assert.deepEqual(r.items, items, `${text} -> items ${r.items}`);
  return r;
}

test('number table is complete', () => assert.equal(HINDI_COUNT, 100));

test('transliteration', () => {
  assert.equal(displayLatin('सुनीता दीदी'), 'Sunita Didi');
  assert.equal(translit('रमेश'), 'ramesh');
  assert.equal(translit('कितना'), 'kitnaa');
  assert.equal(key('सुनीता'), key('Suneeta'));
  assert.equal(key('उधार'), key('udhaar'));
  assert.equal(key('1100'), '1100');
});

test('Hindi credit in Devanagari, with items', () => {
  expectEntry('सुनीता दीदी का 240 उधार लिख दो, आटा और तेल', { intent: 'add_credit', amount: 240, who: 'Sunita didi', items: ['atta', 'oil'] });
});

test('Hinglish credit in Latin script', () => {
  expectEntry('Sunita didi ka 240 udhaar likh do atta aur tel', { intent: 'add_credit', amount: 240, who: 'Sunita didi', items: ['atta', 'oil'] });
});

test('spelling variants and number words', () => {
  expectEntry('Suneeta ji ka do sau chalis likho', { intent: 'add_credit', amount: 240, who: 'Sunita didi' });
  expectEntry('सुनीता दीदी का दो सौ चालीस उधार', { intent: 'add_credit', amount: 240, who: 'Sunita didi' });
  expectEntry('Mohan ji ka dhai sau udhaar', { intent: 'add_credit', amount: 250, who: 'Mohan ji' });
  expectEntry('मोहन जी का साढ़े तीन सौ लिख दो', { intent: 'add_credit', amount: 350, who: 'Mohan ji' });
  expectEntry('vikas ka ek hazaar do sau udhaar', { intent: 'add_credit', amount: 1200, who: 'Vikas' });
  expectEntry('Vikas ka ₹1,140 likh do', { intent: 'add_credit', amount: 1140, who: 'Vikas' });
});

test('"do" as a verb is not the number two', () => {
  const r = expectEntry('सुनीता दीदी का 240 लिख दो', { intent: 'add_credit', amount: 240 });
  assert.equal(r.amount, 240);
});

test('quantities are not amounts', () => {
  expectEntry('मोहन जी दो किलो चावल 120 रुपये', { intent: 'add_credit', amount: 120, who: 'Mohan ji', items: ['rice'] });
  const r = p('Sunita didi do kilo atta');
  assert.equal(r.amount, null);
});

test('payments', () => {
  expectEntry('रमेश भैया ने 500 जमा किए', { intent: 'add_payment', amount: 500, who: 'Ramesh bhaiya' });
  expectEntry('Ramesh Soni ne paanch sau diye', { intent: 'add_payment', amount: 500, who: 'Ramesh Soni' });
  expectEntry('Ramesh Soni paid 500', { intent: 'add_payment', amount: 500, who: 'Ramesh Soni' });
});

test('giving TO a customer is credit, giving BY a customer is payment', () => {
  expectEntry('vikas ko 300 ka saman diya', { intent: 'add_credit', amount: 300, who: 'Vikas' });
  expectEntry('vikas ne 300 diye', { intent: 'add_payment', amount: 300, who: 'Vikas' });
});

test('two customers called Ramesh -> ask which one', () => {
  const r = p('रमेश ने 500 जमा किए');
  assert.equal(r.intent, 'add_payment');
  assert.equal(r.customer, null);
  assert.deepEqual(r.candidates.map(c => c.latin).sort(), ['Ramesh Soni', 'Ramesh bhaiya']);
  expectEntry('दूधवाले रमेश का 300 उधार', { intent: 'add_credit', amount: 300, who: 'Ramesh bhaiya' });
});

test('Marathi', () => {
  expectEntry('आशा ताईंच्या नावावर 300 उधार लिहा', { intent: 'add_credit', amount: 300, who: 'Asha tai' });
  expectEntry('गणेश पाटील यांनी 500 रुपये जमा केले', { intent: 'add_payment', amount: 500, who: 'Ganesh Patil' });
  expectEntry('सुनीताताईंनी पाचशे दिले', { intent: 'add_payment', amount: 500, who: 'Sunita didi' });
  expectEntry('मोहन जी दीड हजार उधार', { intent: 'add_credit', amount: 1500, who: 'Mohan ji' });
  expectEntry('आशा ताईंचे किती बाकी आहे', { intent: 'check_balance', who: 'Asha tai' });
});

test('English', () => {
  expectEntry('Add 240 credit for Sunita', { intent: 'add_credit', amount: 240, who: 'Sunita didi' });
  expectEntry('Fatima two hundred and forty credit', { intent: 'add_credit', amount: 240, who: 'Fatima bi' });
  expectEntry('Fatima two forty udhaar', { intent: 'add_credit', amount: 240, who: 'Fatima bi' });
  expectEntry('How much does Sunita owe', { intent: 'check_balance', who: 'Sunita didi' });
});

test('new customer', () => {
  expectEntry('Kavita ka dhai sau udhaar', { intent: 'add_credit', amount: 250, isNew: 'Kavita' });
  const r = expectEntry('कविता जी का 180 उधार', { intent: 'add_credit', amount: 180 });
  assert.equal(r.newName.name, 'कविता जी');
});

test('missing parts are reported, not guessed', () => {
  const noAmt = p('सुनीता दीदी का उधार लिख दो');
  assert.equal(noAmt.intent, 'add_credit');
  assert.equal(noAmt.amount, null);
  const noName = p('240 उधार लिख दो');
  assert.equal(noName.customer, null);
  assert.equal(noName.newName, null);
  assert.equal(noName.amount, 240);
});

test('questions, summary, reminders, undo', () => {
  expectEntry('सुनीता का कितना बाकी है?', { intent: 'check_balance', who: 'Sunita didi' });
  expectEntry('Sunita ka kitna baaki hai', { intent: 'check_balance', who: 'Sunita didi' });
  expectEntry('आज कितना उधार दिया', { intent: 'daily_summary' });
  expectEntry('आज का हिसाब', { intent: 'daily_summary' });
  expectEntry('सबको रिमाइंडर भेज दो', { intent: 'send_reminders' });
  expectEntry('sabko reminder bhej do', { intent: 'send_reminders' });
  expectEntry('सगळ्यांना आठवण पाठवा', { intent: 'send_reminders' });
  expectEntry('गलत हो गया', { intent: 'undo' });
  expectEntry('galat ho gaya, wapas lo', { intent: 'undo' });
  expectEntry('Sunita didi', { intent: 'check_balance', who: 'Sunita didi' });
  assert.equal(p('मौसम कैसा है').intent, 'unknown');
});

test('N-best: a complete alternative beats an incomplete first guess', () => {
  const r = parseBest(['सुनीता दीदी का उधार', 'सुनीता दीदी का 240 उधार'], C);
  assert.equal(r.amount, 240);
});

test('yes / no', () => {
  for (const y of ['हाँ', 'haan likh do', 'हो', 'होय', 'ठीक है', 'yes', 'sahi hai', 'बरोबर']) assert.equal(parseYesNo(y), 'yes', y);
  for (const n of ['नहीं', 'nahi', 'सही नहीं है', 'नको', 'no', 'गलत', 'नाही']) assert.equal(parseYesNo(n), 'no', n);
  assert.equal(parseYesNo('सुनीता'), null);
});

test('amount on its own', () => {
  assert.equal(parseAmount('दो सौ चालीस'), 240);
  assert.equal(parseAmount('240 रुपये'), 240);
  assert.equal(parseAmount('do'), 2);
  assert.equal(parseAmount('पाचशे'), 500);
  assert.equal(parseAmount('कुछ नहीं'), null);
});

test('choosing between options', () => {
  const opts = [C.find(c => c.id === 'c4'), C.find(c => c.id === 'c7')];
  assert.equal(parseChoice('दो', opts), 1);
  assert.equal(parseChoice('पहला', opts), 0);
  assert.equal(parseChoice('दूधवाले', opts), 0);
  assert.equal(parseChoice('सोनी', opts), 1);
  assert.equal(parseChoice('ek', opts), 0);
});

test('name on its own', () => {
  assert.equal(parseName('सुनीता दीदी', C).customer.id, 'c2');
  assert.equal(parseName('रमेश', C).candidates.length, 2);
  assert.equal(parseName('Kavita', C).newName.latin, 'Kavita');
});

test('demo data matches the Figma screens', () => {
  const s = seedState(Date.UTC(2026, 10, 28, 10));
  const bal = cid => s.entries.filter(e => e.cid === cid).reduce((a, e) => a + (e.type === 'credit' ? e.amount : -e.amount), 0);
  assert.equal(s.customers.length, 8);
  assert.equal(bal('c2'), 900);
  assert.equal(s.customers.reduce((a, c) => a + bal(c.id), 0), 6260);
});

// ------------------------------------------------------------------ finale: how people really talk

test('self-correction mid-sentence: the amount', () => {
  let r = expectEntry('Sunita didi ka 240 nahi nahi 250 likh do', { intent: 'add_credit', amount: 250, who: 'Sunita didi' });
  assert.deepEqual(r.fixes.map(f => [f.what, f.from]), [['amount', 240]]);
  expectEntry('सुनीता दीदी का 240, नहीं नहीं, 250 उधार', { intent: 'add_credit', amount: 250, who: 'Sunita didi' });
  expectEntry('Sunita ka 240 sorry 250', { intent: 'add_credit', amount: 250, who: 'Sunita didi' });
  expectEntry('Sunita ka 240 arre nahi yaar 250', { intent: 'add_credit', amount: 250, who: 'Sunita didi' });
  expectEntry('Ramesh Soni ne 500 diye nahi 600', { intent: 'add_payment', amount: 600, who: 'Ramesh Soni' });
  r = expectEntry('Mohan ji ka 240 nahi 250 nahi 260', { intent: 'add_credit', amount: 260, who: 'Mohan ji' });
  assert.deepEqual(r.fixes.map(f => [f.what, f.from]), [['amount', 250]]);
});

test('self-correction: the person, the type, the items', () => {
  let r = expectEntry('Sunita nahi, Asha tai ka 300', { intent: 'add_credit', amount: 300, who: 'Asha tai' });
  assert.equal(r.fixes[0].what, 'person');
  assert.equal(r.fixes[0].from.latin, 'Sunita didi');
  expectEntry('सुनीता नहीं आशा ताई का 300 उधार', { intent: 'add_credit', amount: 300, who: 'Asha tai' });
  expectEntry('Sunita ka 240, nahi, Asha tai ka 240', { intent: 'add_credit', amount: 240, who: 'Asha tai' });
  r = expectEntry('Ramesh Soni ka 500 udhaar nahi jama', { intent: 'add_payment', amount: 500, who: 'Ramesh Soni' });
  assert.deepEqual(r.fixes.map(f => [f.what, f.from]), [['type', 'add_credit']]);
  expectEntry('Sunita ka 240 likh do aata nahi chawal', { intent: 'add_credit', amount: 240, who: 'Sunita didi', items: ['rice'] });
});

test('"nahi" that is not a correction changes nothing', () => {
  const r = expectEntry('Sunita ka 240 likh do, nahi?', { intent: 'add_credit', amount: 240, who: 'Sunita didi' });
  assert.deepEqual(r.fixes, []);
  expectEntry('गलत हो गया', { intent: 'undo' });
  assert.equal(parseYesNo('सही नहीं है'), 'no');
});

test('several entries in one breath', () => {
  const r = p('Sunita didi ka 240 udhaar, Ramesh Soni ne 500 diye, aur Fatima ka 80');
  assert.equal(r.intent, 'multi');
  assert.deepEqual(r.entries.map(e => [e.intent, e.amount, e.customer.latin]),
    [['add_credit', 240, 'Sunita didi'], ['add_payment', 500, 'Ramesh Soni'], ['add_credit', 80, 'Fatima bi']]);
  const hi = p('सुनीता दीदी का 240 उधार और रमेश सोनी ने 500 जमा किए');
  assert.deepEqual(hi.entries.map(e => [e.intent, e.amount, e.customer.latin]),
    [['add_credit', 240, 'Sunita didi'], ['add_payment', 500, 'Ramesh Soni']]);
  const mr = p('आशा ताईंच्या नावावर 300 उधार आणि गणेश पाटील यांनी 500 जमा केले');
  assert.deepEqual(mr.entries.map(e => [e.intent, e.amount, e.customer.latin]),
    [['add_credit', 300, 'Asha tai'], ['add_payment', 500, 'Ganesh Patil']]);
  const same = p('Vikas ko 300 ka saman diya aur Vikas ne 200 diye');
  assert.deepEqual(same.entries.map(e => [e.intent, e.amount]), [['add_credit', 300], ['add_payment', 200]]);
  const carry = p('Ramesh Soni ne 500 jama kiye aur Vikas ne 300');
  assert.deepEqual(carry.entries.map(e => e.intent), ['add_payment', 'add_payment']);
});

test('several entries: corrections, new names and ambiguous names inside', () => {
  const r = p('Sunita ka 240 aur Mohan ji ka 340, nahi nahi, 350');
  assert.deepEqual(r.entries.map(e => [e.amount, e.customer.latin]), [[240, 'Sunita didi'], [350, 'Mohan ji']]);
  const n = p('Sunita ka 240 aur Kavita ka 300');
  assert.equal(n.entries[1].newName.latin, 'Kavita');
  const a = p('Ramesh ne 500 diye aur Vikas ka 100');
  assert.equal(a.entries[0].candidates.length, 2);
  assert.equal(a.entries[1].intent, 'add_credit');
  const big = p('Mohan ji ka 1,140 aur Vikas ka 2.5 hazaar');
  assert.deepEqual(big.entries.map(e => e.amount), [1140, 2500]);
});

test('"and" inside one entry does not split it', () => {
  expectEntry('Sunita didi ka 240 udhaar likh do aata aur tel', { intent: 'add_credit', amount: 240, who: 'Sunita didi', items: ['atta', 'oil'] });
  expectEntry('Fatima two hundred and forty credit', { intent: 'add_credit', amount: 240, who: 'Fatima bi' });
  expectEntry('Mohan ji do kilo chawal 120 rupaye', { intent: 'add_credit', amount: 120, who: 'Mohan ji', items: ['rice'] });
  assert.notEqual(p('Sunita ka 240 aur Asha tai ka').intent, 'multi');
});

test('asking the ledger: who owes the most, oldest due', () => {
  for (const q of ['sabse zyada kiska baaki hai', 'सबसे ज़्यादा बाकी किसका है', 'who owes the most', 'सर्वात जास्त बाकी कोणाचे']) {
    const r = p(q);
    assert.equal(r.intent, 'top_due', q);
    assert.equal(r.mode, 'most', q);
    assert.equal(r.newName, null, q);
  }
  assert.equal(p('sabse purana udhaar kiska hai').mode, 'oldest');
  assert.equal(p('सबसे पुराना बाकी किसका है').mode, 'oldest');
  expectEntry('Sunita ka kitna baaki hai', { intent: 'check_balance', who: 'Sunita didi' });
});

test('N-best prefers the alternative that heard every entry', () => {
  const r = parseBest(['Sunita ka 240 aur', 'Sunita ka 240 aur Asha tai ka 300'], C);
  assert.equal(r.intent, 'multi');
});

// ------------------------------------------------------------------ items, quantities and prices

const bill = (text, custom = []) => {
  setCatalog(custom);
  const r = p(text);
  const b = priceLines(r.lines, buildCatalog(custom, {}));
  setCatalog();
  return { r, b, lines: r.lines.map(l => [l.id || l.newItem.latin, l.qty, l.unit, l.worth]) };
};

test('items with quantities add up to the amount', () => {
  let x = bill('Sunita ko 4 packet Parle G aur 2 Maggi');
  assert.equal(x.r.intent, 'add_credit');
  assert.equal(x.r.amount, null, 'no amount was said');
  assert.deepEqual(x.lines, [['parleg', 4, 'packet', null], ['noodles', 2, null, null]]);
  assert.equal(x.b.total, 70);
  x = bill('सुनीता दीदी को 4 पैकेट पारले जी और 2 मैगी');
  assert.equal(x.b.total, 70);
  assert.equal(bill('Sunita didi Parle G 4 packet').b.total, 40);
  assert.equal(bill('सुनीता को दो किलो चावल और आधा किलो चीनी').b.total, 143);
  assert.equal(bill('Vikas ko ek darjan ande').b.total, 84);
  assert.equal(bill('Vikas ko 6 ande').b.total, 42);
  assert.equal(bill('Asha tai ko 250 gram dal').b.total, 37.5);
  assert.equal(bill('सुनीता को पाव किलो दाल').b.total, 37.5);
  assert.equal(bill('Sunita ko 1 litre doodh').b.total, 68);
  assert.equal(bill('Fatima ko 50 ka Parle G').b.total, 50);
  assert.equal(bill('Sunita ko do Maggi aur ek Parle G biscuit').b.total, 40);
});

test('a spoken amount still wins, and old sentences are unchanged', () => {
  const x = bill('Mohan ji do kilo chawal 120 rupaye');
  assert.equal(x.r.amount, 120);
  assert.deepEqual(x.lines, [['rice', 2, 'kg', null]]);
  const y = bill('Sunita ka 240 udhaar likh do aata aur tel');
  assert.equal(y.r.amount, 240);
  assert.deepEqual(y.lines, [['atta', null, null, null], ['oil', null, null, null]], '"likh do" is not two of anything');
  assert.equal(y.b.complete, false, 'loose items with no quantity are not guessed');
  assert.equal(bill('सुनीता को 2 पाव').lines[0][0], 'bread', 'पाव alone is bread');
});

test('items the shop has not taught yet, and taught ones', () => {
  let x = bill('Sunita ko 2 packet Bourbon');
  assert.deepEqual(x.lines, [['Bourbon', 2, 'packet', null]]);
  assert.equal(x.b.complete, false);
  assert.equal(x.r.customer.latin, 'Sunita didi');
  const taught = [{ id: 'i1', name: 'Hide and Seek', latin: 'Hide and Seek', unit: 'packet', price: 30 }];
  x = bill('Sunita ko 2 packet Hide and Seek', taught);
  assert.deepEqual(x.lines, [['i1', 2, 'packet', null]]);
  assert.equal(x.b.total, 60);
});

test('several entries with items', () => {
  const r = p('Sunita ko 4 Parle G aur Vikas ko 2 Maggi');
  assert.equal(r.intent, 'multi');
  assert.deepEqual(r.entries.map(e => [e.customer.latin, e.lines.map(l => [l.id, l.qty])]), [['Sunita didi', [['parleg', 4]]], ['Vikas', [['noodles', 2]]]]);
});

test('setting and asking prices by voice', () => {
  let r = p('पारले जी का भाव 12 रुपये');
  assert.equal(r.intent, 'set_price');
  assert.deepEqual(r.price, { id: 'parleg', price: 12, qty: null, unit: null });
  r = p('doodh ka bhav 68 rupaye litre');
  assert.deepEqual(r.price, { id: 'milk', price: 68, qty: null, unit: 'l' });
  const cat = buildCatalog();
  assert.equal(unitPrice(cat.milk, 68, null, 'l'), 34, 'a litre is two 500 ml packets');
  r = p('aadha kilo cheeni ka bhav 25 rupaye');
  assert.equal(unitPrice(cat.sugar, r.price.price, r.price.qty, r.price.unit), 50);
  r = p('नया सामान पोहा 50 रुपये किलो');
  assert.equal(r.intent, 'set_price');
  assert.deepEqual(r.price, { newItem: { name: 'पोहा', latin: 'Poha' }, price: 50, qty: null, unit: 'kg' });
  assert.equal(p('Bourbon ka rate 30 rupaye packet').price.newItem.latin, 'Bourbon');
  assert.equal(p('Parle G ka rate kya hai').intent, 'ask_price');
  assert.equal(p('Sunita ka kitna baaki hai').intent, 'check_balance');
});

test('shop prices override the defaults', () => {
  const cat = buildCatalog([], { parleg: 12 });
  assert.equal(priceLines([{ id: 'parleg', qty: 4, unit: null, worth: null }], cat).total, 48);
});

// ------------------------------------------------------------------ UPI soundbox

test('soundbox announcements', () => {
  for (const t of ['Paytm पर ₹500 प्राप्त हुए', 'पेटीएम पर पाँच सौ रुपये प्राप्त हुए', 'Received rupees 500 on PhonePe', 'PhonePe पर 500 रुपये प्राप्त हुए', '₹500 प्राप्त हुए']) {
    const r = p(t);
    assert.equal(r.intent, 'upi_received', t);
    assert.equal(r.amount, 500, t);
    assert.equal(r.newName, null, t);
  }
  assert.equal(p('BharatPe पर ₹1,140 प्राप्त हुए').amount, 1140);
  expectEntry('Sunita ne 500 Paytm pe diye', { intent: 'add_payment', amount: 500, who: 'Sunita didi' });
  assert.equal(parseLater('बाद में'), true);
  assert.equal(parseLater('रमेश'), false);
});

test('matching a UPI payment to a customer', () => {
  const now = Date.UTC(2026, 11, 13, 10);
  const MIN = 60000;
  const base = [
    { id: 'sunita', bal: 900 }, { id: 'vikas', bal: 800 }, { id: 'ramesh', bal: 800 }, { id: 'asha', bal: 420 }, { id: 'paid', bal: 0 }
  ];
  const ppl = patch => base.map(x => ({ remind: null, askedAt: null, lastEntryAt: null, ...x, ...(patch[x.id] || {}) }));
  // a reminder for exactly this amount wins
  let m = matchPayment(900, ppl({ sunita: { remind: { at: now - 10 * MIN, amount: 900 } } }), now);
  assert.equal(m.pick, 'sunita');
  // one person owes exactly this
  assert.equal(matchPayment(420, ppl({}), now).pick, 'asha');
  // two people owe ₹800 and nothing else separates them: ask
  m = matchPayment(800, ppl({}), now);
  assert.equal(m.pick, null);
  assert.deepEqual(m.options.sort(), ['ramesh', 'vikas']);
  // one of them was just at the counter, but that alone is not enough: still ask, Vikas first
  m = matchPayment(800, ppl({ vikas: { lastEntryAt: now - 2 * MIN } }), now);
  assert.equal(m.pick, null);
  assert.equal(m.options[0], 'vikas');
  // the shopkeeper just asked for Vikas's balance: that settles it
  m = matchPayment(800, ppl({ vikas: { askedAt: now - 3 * MIN } }), now);
  assert.equal(m.pick, 'vikas');
  // an old reminder or an old visit counts for nothing
  m = matchPayment(800, ppl({ vikas: { remind: { at: now - 5 * 24 * 60 * MIN, amount: 800 }, lastEntryAt: now - 60 * MIN } }), now);
  assert.equal(m.pick, null);
  // nobody fits: closest dues offered, nothing picked
  m = matchPayment(500, ppl({}), now);
  assert.equal(m.pick, null);
  assert.equal(m.unknown, true);
  assert.equal(m.options[0], 'asha');
  assert.ok(!m.options.includes('paid'));
});

// ------------------------------------------------------------------ stock and trends

test('stock in, cash sales, stock and sales questions', () => {
  let r = p('50 पैकेट पारले जी आया');
  assert.equal(r.intent, 'stock_in');
  assert.deepEqual(r.lines.map(l => [l.id, l.qty, l.unit]), [['parleg', 50, 'packet']]);
  assert.equal(p('24 packet Maggi aaya aur 30 packet Parle G').lines.length, 2);
  assert.equal(p('स्टॉक में 20 किलो चावल जोड़ो').intent, 'stock_in');
  assert.equal(p('10 packet Bourbon aaya').lines[0].newItem.latin, 'Bourbon');
  r = p('4 पारले जी नकद');
  assert.equal(r.intent, 'cash_sale');
  assert.equal(r.lines[0].qty, 4);
  assert.equal(p('2 kilo cheeni cash').intent, 'cash_sale');
  assert.equal(p('कौन सा सामान कम है').intent, 'stock_query');
  r = p('Parle G kitne bache');
  assert.equal(r.intent, 'stock_query');
  assert.equal(r.price.id, 'parleg');
  r = p('इस हफ़्ते सबसे ज़्यादा क्या बिका');
  assert.equal(r.intent, 'sales_trend');
  assert.deepEqual(r.mode, { period: 'week', least: false });
  assert.deepEqual(p('is mahine sabse kam kya bika').mode, { period: 'month', least: true });
  assert.equal(p('aaj kya bika').mode.period, 'day');
  // these still mean what they meant
  assert.equal(p('sabse zyada kiska baaki hai').intent, 'top_due');
  assert.equal(p('Sunita aayi thi 4 Parle G').intent, 'add_credit');
  assert.equal(p('आज का हिसाब').intent, 'daily_summary');
});

test('inventory by voice: stock out, set the count, finished, new items, and never a person', () => {
  const L = r => r.lines.map(l => [l.id || (l.newItem && l.newItem.name), l.qty, l.unit]);
  // stock going out without a sale
  for (const [text, line] of [['5 मैगी खराब हो गई', ['noodles', 5, null]], ['2 पैकेट दूध फट गया', ['milk', 2, 'packet']], ['3 पारले जी कम करो', ['parleg', 3, null]],
    ['5 मैगी हटाओ', ['noodles', 5, null]], ['1 दर्जन अंडे टूट गए', ['eggs', 1, 'dozen']], ['remove 5 maggi', ['noodles', 5, null]], ['5 maggi damaged', ['noodles', 5, null]],
    ['5 मॅगी खराब झाल्या', ['noodles', 5, null]], ['3 पारले जी कमी करा', ['parleg', 3, null]], ['2 kilo cheeni kam karo', ['sugar', 2, 'kg']],
    ['आधा किलो चीनी खराब', ['sugar', 0.5, 'kg']], ['3 मैगी वापस भेजी', ['noodles', 3, null]], ['पारले जी 3 खराब', ['parleg', 3, null]]]) {
    const r = p(text);
    assert.equal(r.intent, 'stock_out', text);
    assert.deepEqual(L(r)[0], line, text);
    assert.equal(r.newName, null, text + ': no new customer');
  }
  // setting the count
  for (const [text, lines] of [['पारले जी का स्टॉक 40 है', [['parleg', 40, null]]], ['पारले जी का स्टॉक 40 कर दो', [['parleg', 40, null]]],
    ['मैगी 20 पैकेट बची है', [['noodles', 20, 'packet']]], ['set maggi stock to 20', [['noodles', 20, null]]], ['पारले जी 40 उरले आहेत', [['parleg', 40, null]]],
    ['मैगी का स्टॉक 0 कर दो', [['noodles', 0, null]]], ['आटा 5 किलो बचा है', [['atta', 5, 'kg']]], ['parle g ka stock 40 hai', [['parleg', 40, null]]],
    ['मैगी खत्म हो गई', [['noodles', 0, null]]], ['चीनी खत्म', [['sugar', 0, null]]], ['मॅगी संपली', [['noodles', 0, null]]], ['Maggi khatam ho gayi', [['noodles', 0, null]]]]) {
    const r = p(text);
    assert.equal(r.intent, 'stock_set', text);
    assert.deepEqual(L(r), lines, text);
  }
  const two = p('पारले जी 30 और मैगी 20 बचे हैं');
  assert.deepEqual(L(two).sort(), [['noodles', 20, null], ['parleg', 30, null]], 'two items, each with its own count');
  // questions stay questions; "about to run out" isn't "finished"
  for (const text of ['क्या मैगी खत्म हो गई', 'पारले जी कितने बचे हैं', 'मैगी खत्म होने वाली है', 'पारले जी किती उरले', 'parle g ka stock kitna hai', 'कौन सा सामान कम है'])
    assert.equal(p(text).intent, 'stock_query', text);
  // new items arriving, in either word order; a price is still a price
  for (const text of ['नया सामान पोहा 10 किलो आया', 'पोहा 10 किलो आया', 'सामान पोहा 10 किलो आया', '10 किलो पोहा आया']) {
    const r = p(text);
    assert.equal(r.intent, 'stock_in', text);
    assert.deepEqual(L(r), [['पोहा', 10, 'kg']], text);
  }
  assert.equal(p('नया सामान साबुन 20 पीस आया').intent, 'stock_in', 'a quantity that arrived, not a price');
  assert.equal(p('नया सामान पोहा 50 रुपये किलो').intent, 'set_price');
  assert.equal(p('stock mein 10 maggi aur 5 parle g jodo').intent, 'stock_in');
  // with a person in the sentence it is never stock
  assert.equal(p('सुनीता का 200 कम करो').intent, 'add_payment');
  assert.equal(p('सुनीता को 5 मैगी').intent, 'add_credit');
  assert.equal(p('रमेश 500 आया').intent, 'add_payment');
  assert.equal(p('Vikas ne 500 diye').intent, 'add_payment');
  assert.equal(p('सुनीता को सामान 200').intent, 'add_credit');
  // hands-free: the same sentences after "मुनीम जी"
  assert.equal(p(wakeSplit('मुनीम जी, 2 पारले जी कम करो').rest).intent, 'stock_out');
  assert.equal(p(wakeSplit('मुनीम जी मैगी खत्म हो गई').rest).intent, 'stock_set');
});

test('stock movement and low stock', () => {
  const cat = buildCatalog();
  assert.deepEqual(stockDelta([{ id: 'eggs', qty: 2, unit: 'dozen' }, { id: 'parleg', qty: null, unit: null, worth: 50 }], cat), { eggs: 24, parleg: 5 });
  assert.equal(baseQty({ id: 'atta', qty: null, unit: null }, cat), null, 'loose item with no quantity is not guessed');
  const low = lowStock({ parleg: 8, noodles: 30, atta: 3 }, cat);
  assert.deepEqual(low.map(x => x.id).sort(), ['atta', 'parleg']);
});

test('sales trends', () => {
  const now = new Date(2026, 11, 13, 18).getTime();
  const DAYMS = 86400000;
  const cat = buildCatalog();
  const L = (id, qty) => ({ id, qty, unit: null, worth: null, price: cat[id].price, total: qty * cat[id].price });
  const sales = [
    { at: now - 1 * 3600000, lines: [L('parleg', 10), L('noodles', 2)], total: 130 },
    { at: now - 2 * DAYMS, lines: [L('parleg', 5)], total: 50 },
    { at: now - 9 * DAYMS, lines: [L('parleg', 3)], total: 30 }
  ];
  const entries = [
    { cid: 'c2', type: 'credit', amount: 45, at: now - 3600000, lines: [L('milk', 1), L('parleg', 1)] },
    { cid: 'c2', type: 'payment', amount: 100, at: now - 7200000 }
  ];
  const stock = { parleg: 40, noodles: 10, ghee: 2 };
  const w = trends({ entries, sales, catalog: cat, stock }, 'week', now);
  assert.equal(w.top[0].id, 'parleg');
  assert.equal(w.top[0].qty, 16);
  assert.equal(w.cash, 180);
  assert.equal(w.credit, 45);
  assert.equal(w.paid, 100);
  assert.equal(w.sales, 225);
  assert.equal(w.change, Math.round((225 - 30) / 30 * 100), 'compared with the 7 days before');
  assert.equal(w.slow[0].id, 'ghee', 'stocked but not sold');
  assert.deepEqual(w.customers, [{ cid: 'c2', credit: 45 }]);
  const d = trends({ entries, sales, catalog: cat, stock }, 'day', now);
  assert.equal(d.cash, 130);
});

test('demo data has a month of sales and some stock', () => {
  const s = seedState(Date.UTC(2026, 11, 13, 12));
  assert.equal(s.sales.length, 30);
  assert.ok(s.stock.parleg > 0 && s.stock.noodles > 0);
  const t = trends({ entries: s.entries, sales: s.sales, catalog: buildCatalog(), stock: s.stock }, 'week', Date.UTC(2026, 11, 13, 12));
  assert.ok(t.change > 0, 'this week is busier than the last');
});

// ------------------------------------------------------------------ the rest by voice

test('remind one person, phone numbers, language, counter mode', () => {
  let r = p('सुनीता को रिमाइंडर भेजो');
  assert.equal(r.intent, 'remind_one');
  assert.equal(r.customer.latin, 'Sunita didi');
  assert.equal(p('Ramesh ko reminder bhejo').candidates.length, 2);
  assert.equal(p('sabko reminder bhej do').intent, 'send_reminders');
  for (const t of ['सुनीता का नंबर 98765 43210', 'Sunita ka number 9876543210', 'Sunita ka mobile plus 91 98765 43210',
    'सुनीता दीदी का नंबर नौ आठ सात छह पाँच चार तीन दो एक शून्य', 'सुनीता ताईंचा नंबर नऊ आठ सात सहा पाच चार तीन दोन एक शून्य']) {
    r = p(t);
    assert.equal(r.intent, 'set_phone', t);
    assert.equal(r.phone, '9876543210', t);
    assert.equal(r.customer.latin, 'Sunita didi', t);
  }
  assert.equal(p('Asha tai ka number nine eight double seven six five four three two one').phone, '9877654321');
  r = p('Sunita ka number 12345');
  assert.equal(r.intent, 'set_phone', 'a short number is asked again, never saved as money');
  assert.equal(r.phone, undefined);
  assert.equal(p('Kavita ka number 9123456780').newName.latin, 'Kavita');
  assert.equal(p('मराठी में बोलो').lang, 'mr');
  assert.equal(p('English mein baat karo').lang, 'en');
  assert.equal(p('hindi').lang, 'hi');
  assert.equal(p('Sunita marathi hai').intent, 'check_balance', 'a language name about a person is not a switch');
  assert.equal(p('काउंटर मोड चालू करो').mode, 'on');
  assert.equal(p('counter mode band karo').mode, 'off');
});

test('"paid everything" means the full balance, not a question', () => {
  for (const t of ['Sunita ne poora hisaab chukta kar diya', 'Sunita ne saara udhaar de diya', 'Sunita paid everything', 'Sunita paid in full',
    'Ganesh settled his dues', 'Vikas ka hisaab clear ho gaya', 'विकास ने पूरा हिसाब चुका दिया', 'सुनीता का सारा बाकी आ गया',
    'मोहन जी का हिसाब साफ़', 'आशा ताईंनी पूर्ण पैसे दिले', 'गणेशने सगळे पैसे भरले', 'Sunita ne sab paise de diye']) {
    const r = p(t);
    assert.equal(r.intent, 'add_payment', t);
    assert.equal(r.full, true, t);
    assert.equal(r.amount, null, t);
  }
  assert.equal(p('Ramesh ne poora hisaab chukta kiya').candidates.length, 2);
  // still what they were
  assert.equal(p('Vikas cleared 650').full, undefined);
  assert.equal(p('Vikas cleared 650').amount, 650);
  assert.equal(p('Sunita ka poora hisaab batao').intent, 'check_balance');
  assert.equal(p('Sunita ne 500 diye').full, undefined);
});

test('"मुनीम जी" wakes the app: the name, then the task', () => {
  assert.deepEqual(wakeSplit('मुनीम जी'), { rest: '' });
  assert.deepEqual(wakeSplit('मुनीम जी, सुनीता 200 उधार'), { rest: 'सुनीता 200 उधार' });
  assert.deepEqual(wakeSplit('मुनिमजी रमेश को 50'), { rest: 'रमेश को 50' });
  assert.deepEqual(wakeSplit('Munim ji Sunita 200 udhaar'), { rest: 'Sunita 200 udhaar' });
  assert.deepEqual(wakeSplit('muneem ji'), { rest: '' });
  assert.deepEqual(wakeSplit('Munim G'), { rest: '' });
  assert.deepEqual(wakeSplit('अरे मुनीम जी, आज का हिसाब'), { rest: 'आज का हिसाब' });
  // shop talk without the name never wakes it
  for (const t of ['सुनीता 200 उधार', 'कम्युनिटी हॉल', 'मनी मनी', 'Sunita paid 200', '']) assert.equal(wakeSplit(t), null, t);
});

test('"मुनीम जी चालू/बंद करो" turns hands-free on and off; anything else is a task', () => {
  assert.equal(p('मुनीम जी चालू करो').intent, 'munim');
  assert.equal(p('मुनीम जी चालू करो').mode, 'on');
  assert.equal(p('मुनीम जी बंद करो').mode, 'off');
  assert.equal(p('munim ji band karo').mode, 'off');
  assert.equal(p('मुनीम जी').intent, 'munim');
  assert.equal(p('मुनीम जी आज का हिसाब').intent, 'daily_summary');
  assert.equal(p('मुनीम जी undo करो').intent, 'undo');
  assert.notEqual(p('मुनीम जी सुनीता 200 उधार').intent, 'munim');
});

test('full names: a different surname is a new customer, never someone else', () => {
  const kavita = [...CUSTOMERS, { id: 'k1', name: 'कविता', latin: 'Kavita' }];
  // a surname that isn't theirs: a new customer with the whole name
  for (const [t, name] of [['Ganesh Kulkarni 100 udhaar', 'Ganesh Kulkarni'], ['गणेश कुलकर्णी 100 उधार', 'गणेश कुलकर्णी'], ['Rahul Kumar Verma ko 150 udhaar', 'Rahul Kumar Verma'], ['Kavita Sharma 200 udhaar', 'Kavita Sharma']]) {
    const r = p(t);
    assert.equal(r.customer, null, t);
    assert.equal(r.newName.name, name, t);
  }
  // the customer has no surname: ask, offering the whole name as a new customer
  for (const [t, who, guess] of [['Kavita Sharma 200 udhaar', 'Kavita', 'Kavita Sharma'], ['Mohan Lal 50 udhaar', 'Mohan ji', 'Mohan Lal'], ['Ramesh Gupta 100 udhaar', 'Ramesh bhaiya', 'Ramesh Gupta']]) {
    const r = parseCommand(t, kavita);
    assert.equal(r.customer, null, t);
    assert.deepEqual(r.candidates.map(c => c.latin), [who], t);
    assert.equal(r.newGuess.name, guess, t);
  }
  // their own surname, honorifics and Marathi case endings still find them
  assert.equal(p('Ganesh Patil 100 udhaar').customer.latin, 'Ganesh Patil');
  assert.equal(p('Ramesh Soni 100 udhaar').customer.latin, 'Ramesh Soni');
  assert.equal(p('सुनीता ताईंचे 200 उधार लिहा').customer.latin, 'Sunita didi');
  assert.equal(p('Sunita doodh 50').customer.latin, 'Sunita didi');
  // the name asked for on its own
  assert.equal(parseName('Ganesh Kulkarni', CUSTOMERS).newName.name, 'Ganesh Kulkarni');
  assert.equal(parseName('Ramesh Gupta', CUSTOMERS).newGuess.name, 'Ramesh Gupta');
});
