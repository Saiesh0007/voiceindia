// A price said for one item, opening screens by voice, and picking the language from the voice.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseCommand, wakeSplit, dateFromReply, promiseAmount } from '../app/js/parser.js';
import { priceLines, buildCatalog } from '../app/js/pricing.js';
import { detectLang } from '../app/js/langdetect.js';
import { CUSTOMERS } from '../app/js/data.js';

const p = t => parseCommand(t, CUSTOMERS);
const one = (r, qty, each) => {
  assert.equal(r.lines.length, 1, 'one item line');
  assert.equal(r.lines[0].qty, qty, 'quantity');
  assert.equal(r.lines[0].each, each, 'price of one');
  assert.equal(r.amount, null, 'the bill is worked out, not the price of one');
};

test('price of one: 5 packets of ketchup at ₹10 each is ₹50, not ₹10', () => {
  for (const t of [
    'सुनीता को 5 पैकेट केचप, हर केचप का दाम 10 रुपये',
    'सुनीता ने 5 पैकेट केचप लिया, एक केचप 10 रुपये का',
    'सुनीता को 5 पैकेट केचप दिया हर एक 10 रुपये का',
    'सुनीता 5 पैकेट केचप 10 रुपये वाला',
    'सुनीता को 5 पैकेट केचप 10 रुपये प्रति पैकेट',
    'सुनीता को 5 पैकेट केचप दिया केचप की कीमत 10 रुपये',
    'सुनीता को 5 पैकेट केचप 10 रुपये का एक',
    'सुनीता को 5 पैकेट केचप, एक पैकेट 10 रुपये',
    'Sunita ordered 5 packets of ketchup and the price of each ketchup is 10 rupees',
    'Sunita 5 packets ketchup 10 rupees each',
    'sunita ko 5 packet ketchup diya ek ka 10 rupaye',
    'सुनीताला 5 पाकीट केचप दिले, एक केचप 10 रुपयांचा',
    'सुनीताला 5 पाकीट केचप प्रत्येकी 10 रुपये'
  ]) {
    const r = p(t);
    assert.equal(r.intent, 'add_credit', t);
    assert.equal(r.customer && r.customer.id, 'c2', t);
    one(r, 5, 10);
    assert.equal(priceLines(r.lines, {}).total, 50, t);
  }
  // said through मुनीम जी
  const m = p(wakeSplit('मुनीम जी सुनीता को 5 पैकेट केचप हर पैकेट 10 रुपये').rest);
  one(m, 5, 10);
});

test('price of one works for known items, without a unit, and for cash sales', () => {
  const cat = buildCatalog();
  const eggs = p('विकास को 10 अंडे 6 रुपये के हिसाब से');
  one(eggs, 10, 6);
  assert.equal(priceLines(eggs.lines, cat).total, 60);
  const sugar = p('Vikas 2 kg sugar 45 per kg');
  one(sugar, 2, 45);
  assert.equal(priceLines(sugar.lines, cat).total, 90);
  one(p('सुनीता को 5 केचप 10 रुपये के हिसाब से'), 5, 10);
  const cash = p('5 पैकेट केचप नकद 10 रुपये वाला');
  assert.equal(cash.intent, 'cash_sale');
  one(cash, 5, 10);
});

test('a total stays a total', () => {
  const total = p('सुनीता को 5 पैकेट केचप, कुल 50 रुपये');
  assert.equal(total.amount, 50);
  assert.equal(total.lines[0].each, undefined);
  const bourbon = p('सुनीता को 2 पैकेट बोर्बन 60 रुपये'); // ₹60 for the two
  assert.equal(bourbon.amount, 60);
  assert.equal(bourbon.lines[0].each, undefined);
  assert.equal(p('सुनीता को 500 उधार').amount, 500);
  assert.equal(p('विकास ने 500 जमा किए').intent, 'add_payment');
  // a new customer said twice is still two entries; only an item said again joins the clause before
  assert.equal(p('Kavita ka 200 aur Kavita ka 100').intent, 'multi');
  assert.equal(p('सुनीता दीदी का 240 उधार और रमेश सोनी ने 500 जमा किए, और फ़ातिमा बी का 80').entries.length, 3);
  const two = p('सुनीता को 4 पैकेट पारले जी और 2 मैगी');
  assert.deepEqual(two.lines.map(l => [l.id, l.qty]), [['parleg', 4], ['noodles', 2]]);
});

test('opening a screen by voice', () => {
  const cases = {
    inventory: ['स्टॉक दिखाओ', 'इन्वेंटरी खोलो', 'सामान की लिस्ट दिखाओ', 'माल दाखवा', 'स्टॉक उघडा', 'show inventory', 'स्टॉक'],
    profile: ['दुकान की प्रोफ़ाइल खोलो', 'प्रोफाइल दिखाओ', 'open profile', 'मेरी दुकान दिखाओ', 'दुकानाची माहिती दाखवा', 'दुकान का पता दिखाओ'],
    settings: ['सेटिंग्स खोलो', 'settings'],
    dues: ['उधार वाले दिखाओ', 'बाकी दिखाओ'],
    home: ['होम पर जाओ', 'go back home'],
    orders: ['ऑर्डर दिखाओ', 'नए ऑर्डर खोलो', 'show orders', 'ऑर्डर उघडा', 'फीडबैक दिखाओ', 'ऑर्डर']
  };
  for (const [page, list] of Object.entries(cases)) for (const t of list) {
    const r = p(t);
    assert.equal(r.intent, 'open_page', t);
    assert.equal(r.mode, page, t);
    assert.equal(r.newName, null, t);
  }
  for (const t of ['सुनीता का खाता खोलो', 'रमेश का खाता दिखाओ']) assert.equal(p(t).intent, 'check_balance', t);
  // and nothing else changes
  // an order said for a customer is still an entry, never the orders page
  assert.equal(p('सुनीता ने 5 पैकेट केचप ऑर्डर किया').intent, 'add_credit');
  assert.equal(p('बिक्री दिखाओ').intent, 'sales_trend');
  assert.equal(p('sales report').intent, 'sales_trend');
  assert.equal(p('आज का हिसाब').intent, 'daily_summary');
  assert.equal(p('रिमाइंडर भेजो').intent, 'send_reminders');
  assert.equal(p('कौन सा सामान कम है').intent, 'stock_query');
  assert.equal(p('पारले जी कितने बचे हैं').intent, 'stock_query');
  assert.equal(p('5 मैगी खराब हो गई').intent, 'stock_out');
  assert.equal(p('सबसे ज्यादा किसका बाकी है').intent, 'top_due');
  assert.equal(p(wakeSplit('मुनीम जी, स्टॉक दिखाओ').rest).mode, 'inventory');
  assert.equal(p(wakeSplit('मुनीम जी प्रोफ़ाइल खोलो').rest).mode, 'profile');
});

test('the language is picked from what is said', () => {
  const cases = [
    ['सुनीता को 500 उधार लिखो', 'hi'], ['रमेश ने 500 जमा किए', 'hi'], ['सुनीता का कितना बाकी है', 'hi'], ['स्टॉक दिखाओ', 'hi'],
    ['5 मैगी खराब हो गई', 'hi'], ['पारले जी कितने बचे हैं', 'hi'], ['मसाला 2 पैकेट दिया', 'hi'], ['मोहन जी का खाता खोलो', 'hi'],
    ['सुनीताला 500 उधार लिहा', 'mr'], ['रमेशने 500 जमा केले', 'mr'], ['सुनीताचे किती बाकी आहे', 'mr'], ['स्टॉक दाखवा', 'mr'],
    ['5 मॅगी खराब झाल्या', 'mr'], ['पारले जी 40 उरले आहेत', 'mr'], ['गणेशला 4 पाकीट पारले जी दिले', 'mr'], ['मोहन जींचे खाते उघडा', 'mr'],
    ['Sunita paid 500 rupees', 'en'], ['how much does Ramesh owe', 'en'], ['give Sunita 5 packets of ketchup', 'en'], ['show inventory', 'en'],
    ['सुनीता पेड 500 रुपीज़', 'en'], ['हाउ मच इज़ द टोटल', 'en'],
    ['sunita ko 500 udhaar likho', 'hi'], ['ramesh ne 500 jama kiye', 'hi'], ['sunita la 500 dile', 'mr']
  ];
  for (const [t, want] of cases) assert.equal(detectLang(t), want, t);
  // not sure yet: no telling words
  for (const t of ['मुनीम जी', 'सुनीता 500', '500', '']) assert.equal(detectLang(t), null, t);
});

test('getting started by voice: language, role, new or existing account, names and digits', async () => {
  const { langFromReply, roleFromReply, accountReply, nameFromReply, digitsIn, phoneIn } = await import('../app/js/parser.js');
  for (const [t, want] of [['मराठी', 'mr'], ['हिंदी में बात करो', 'hi'], ['English please', 'en'], ['इंग्लिश', 'en'], ['मला मराठी पाहिजे', 'mr'], ['हम्म', null], ['', null]]) assert.equal(langFromReply(t), want, t);
  for (const [t, want] of [['मैं दुकानदार हूँ', 'shop'], ['shopkeeper', 'shop'], ['मी दुकानदार आहे', 'shop'], ['ग्राहक', 'customer'], ['customer', 'customer'], ['मी ग्राहक आहे', 'customer'], ['पता नहीं', null]]) assert.equal(roleFromReply(t), want, t);
  for (const [t, want] of [['हाँ', 'have'], ['हाँ पहले से है', 'have'], ['हो', 'have'], ['login', 'have'], ['नहीं', 'new'], ['पहली बार', 'new'], ['नया खाता', 'new'], ['नाही', 'new'], ['मेरे पास कोड है', 'new'], ['हम्म', null]]) assert.equal(accountReply(t), want, t);
  for (const [t, want] of [['मेरा नाम रवि पाटील है', 'रवि पाटील'], ['my name is ravi patil', 'Ravi Patil'], ['माझं नाव रवी पाटील आहे', 'रवी पाटील'], ['मेरी दुकान का नाम शर्मा किराना है', 'शर्मा किराना'], ['शर्मा किराना स्टोर', 'शर्मा किराना स्टोर']]) assert.equal(nameFromReply(t), want, t);
  assert.equal(digitsIn('चार तीन दो एक'), '4321');
  assert.equal(digitsIn('डबल पाँच छह सात'), '5567');
  assert.equal(phoneIn('नऊ आठ सात सहा पाच चार तीन दोन एक शून्य'), '9876543210');
  assert.equal(phoneIn('चार तीन दो एक'), null);
});

test('by when the customer will pay: a date and an amount from the words', () => {
  const now = new Date(2026, 11, 13); // Sunday 13 Dec 2026
  const cases = [
    ['20 तारीख तक दूँगा', '2026-12-20', null], ['शुक्रवार तक दे दूँगा', '2026-12-18', null], ['एक हफ़्ते में दूँगा', '2026-12-20', null],
    ['कल दे दूँगा', '2026-12-14', null], ['परसों', '2026-12-15', null], ['3 दिन में 500 रुपये दूँगा', '2026-12-16', 500],
    ['20 तारीख तक 500 रुपये दूँगा', '2026-12-20', 500], ['5 तारीख को', '2027-01-05', null], ['10 तारखेपर्यंत देईन', '2027-01-10', null],
    ['उद्या देतो', '2026-12-14', null], ['पुढच्या आठवड्यात देईन', '2026-12-20', null], ['by friday i will pay 300', '2026-12-18', 300],
    ['मैं दूँगा', null, null], ['500 दूँगा', null, 500]
  ];
  for (const [s, d, a] of cases) {
    assert.equal(dateFromReply(s, now), d, s);
    assert.equal(promiseAmount(s, now), a, s + ' (amount)');
  }
});
