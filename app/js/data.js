// Demo data and the item dictionary. Pure module: no DOM, so tests can import it.
// The demo shop matches the Round 1 Figma screens: Sharma Kirana, 8 customers,
// ₹6,260 due in total, Sunita didi at ₹900 (₹1,140 after the demo entry of ₹240).

// unit: what the price is for (kg, l, packet, piece). alt: other units and how
// many base units each one is ("1 litre of milk = 2 packets of 500 ml").
// Prices are starting points for a demo shop; the shopkeeper changes any of them
// by voice ("पारले जी का भाव 10 रुपये") and adds their own items the same way.
export const ITEMS = {
  atta:    { hi: 'आटा', mr: 'पीठ', en: 'flour', unit: 'kg', price: 45, words: ['atta', 'aata', 'aatta', 'आटा', 'peeth', 'पीठ', 'flour', 'gehun', 'गेहूँ'] },
  rice:    { hi: 'चावल', mr: 'तांदूळ', en: 'rice', unit: 'kg', price: 60, words: ['chawal', 'chaval', 'चावल', 'tandul', 'तांदूळ', 'तांदूळ', 'rice'] },
  dal:     { hi: 'दाल', mr: 'डाळ', en: 'dal', unit: 'kg', price: 150, words: ['dal', 'daal', 'दाल', 'डाळ', 'dhal', 'lentils'] },
  oil:     { hi: 'तेल', mr: 'तेल', en: 'oil', unit: 'l', price: 160, alt: { packet: 1, bottle: 1 }, words: ['tel', 'तेल', 'oil'] },
  sugar:   { hi: 'चीनी', mr: 'साखर', en: 'sugar', unit: 'kg', price: 46, words: ['cheeni', 'chini', 'चीनी', 'shakkar', 'शक्कर', 'sakhar', 'साखर', 'sugar'] },
  milk:    { hi: 'दूध', mr: 'दूध', en: 'milk', unit: 'packet', price: 34, alt: { l: 2, ml: 0.002 }, words: ['doodh', 'dudh', 'दूध', 'milk'] },
  tea:     { hi: 'चाय पत्ती', mr: 'चहा', en: 'tea', unit: 'packet', price: 130, alt: { g: 0.004 }, words: ['chai', 'chay', 'चाय', 'patti', 'पत्ती', 'chaha', 'चहा', 'tea'] },
  soap:    { hi: 'साबुन', mr: 'साबण', en: 'soap', unit: 'piece', price: 35, alt: { packet: 1 }, words: ['sabun', 'saabun', 'साबुन', 'saban', 'साबण', 'soap'] },
  salt:    { hi: 'नमक', mr: 'मीठ', en: 'salt', unit: 'packet', price: 28, alt: { kg: 1 }, words: ['namak', 'नमक', 'meeth', 'मीठ', 'salt'] },
  eggs:    { hi: 'अंडे', mr: 'अंडी', en: 'eggs', unit: 'piece', price: 7, alt: { dozen: 12 }, words: ['anda', 'ande', 'अंडा', 'अंडे', 'andi', 'अंडी', 'egg', 'eggs'] },
  bread:   { hi: 'ब्रेड', mr: 'ब्रेड', en: 'bread', unit: 'packet', price: 45, words: ['bread', 'ब्रेड', 'pav', 'पाव', 'double roti'] },
  parleg:  { hi: 'पारले-जी', mr: 'पारले-जी', en: 'Parle-G', unit: 'packet', price: 10,
    words: ['parle', 'parleg', 'parle g', 'parle ji', 'parle gee', 'पारले', 'पारले जी', 'पार्ले', 'पार्ले जी', 'पारलेजी', 'parle g biscuit', 'parle biscuit', 'पारले जी बिस्किट'] },
  biscuit: { hi: 'बिस्किट', mr: 'बिस्किट', en: 'biscuits', unit: 'packet', price: 10, words: ['biscuit', 'biskut', 'बिस्किट', 'बिस्कुट', 'biscuits'] },
  noodles: { hi: 'मैगी', mr: 'मॅगी', en: 'Maggi', unit: 'packet', price: 15, words: ['maggi', 'मैगी', 'मॅगी', 'noodles', 'नूडल्स', 'maggi noodles'] },
  chips:   { hi: 'चिप्स', mr: 'चिप्स', en: 'chips', unit: 'packet', price: 10, words: ['chips', 'चिप्स', 'kurkure', 'कुरकुरे', 'namkeen', 'नमकीन'] },
  ghee:    { hi: 'घी', mr: 'तूप', en: 'ghee', unit: 'l', price: 650, alt: { kg: 1 }, words: ['ghee', 'ghi', 'घी', 'toop', 'tup', 'तूप'] },
  spices:  { hi: 'मसाला', mr: 'मसाला', en: 'spices', unit: 'packet', price: 10, words: ['masala', 'मसाला', 'mirchi', 'मिर्च', 'haldi', 'हल्दी', 'spices'] },
  veg:     { hi: 'सब्ज़ी', mr: 'भाजी', en: 'vegetables', unit: 'kg', price: 40, words: ['sabzi', 'sabji', 'सब्ज़ी', 'सब्जी', 'bhaji', 'भाजी', 'vegetables', 'vegetable'] },
  potato:  { hi: 'आलू', mr: 'बटाटा', en: 'potatoes', unit: 'kg', price: 30, words: ['aloo', 'alu', 'आलू', 'batata', 'बटाटा', 'potato', 'potatoes'] },
  onion:   { hi: 'प्याज़', mr: 'कांदा', en: 'onions', unit: 'kg', price: 40, words: ['pyaaz', 'pyaj', 'pyaz', 'प्याज', 'प्याज़', 'kanda', 'कांदा', 'onion', 'onions'] },
  tomato:  { hi: 'टमाटर', mr: 'टोमॅटो', en: 'tomatoes', unit: 'kg', price: 40, words: ['tamatar', 'टमाटर', 'tomato', 'tomatoes', 'टोमॅटो'] },
  curd:    { hi: 'दही', mr: 'दही', en: 'curd', unit: 'packet', price: 35, words: ['dahi', 'दही', 'curd'] },
  paneer:  { hi: 'पनीर', mr: 'पनीर', en: 'paneer', unit: 'packet', price: 90, alt: { g: 0.005 }, words: ['paneer', 'पनीर'] },
  ration:  { hi: 'महीने का राशन', mr: 'महिन्याचे रेशन', en: 'monthly ration', unit: null, price: null, words: ['rashan', 'ration', 'राशन', 'रेशन', 'kirana'] }
};

export const CUSTOMERS = [
  { id: 'c1', name: 'मोहन जी', latin: 'Mohan ji', lang: 'hi' },
  { id: 'c2', name: 'सुनीता दीदी', latin: 'Sunita didi', lang: 'hi' },
  { id: 'c3', name: 'गणेश पाटील', latin: 'Ganesh Patil', lang: 'mr' },
  { id: 'c4', name: 'रमेश भैया', latin: 'Ramesh bhaiya', note: 'दूधवाले', noteLatin: 'milkman', lang: 'hi' },
  { id: 'c5', name: 'विकास', latin: 'Vikas', lang: 'hi' },
  { id: 'c6', name: 'आशा ताई', latin: 'Asha tai', lang: 'mr' },
  { id: 'c7', name: 'रमेश सोनी', latin: 'Ramesh Soni', lang: 'hi' },
  { id: 'c8', name: 'फ़ातिमा बी', latin: 'Fatima bi', lang: 'hi' }
];

const DAY = 86400000;

/** Build the demo ledger relative to `now`, so "12 days due" stays true on any date. */
export function seedState(now = Date.now()) {
  const at = (daysAgo, h, m) => {
    const d = new Date(now - daysAgo * DAY);
    d.setHours(h, m, 0, 0);
    return d.getTime();
  };
  // Today's entries sit a little before "now" so they're never in the future.
  const todayAt = minsAgo => now - minsAgo * 60000;
  let n = 0;
  const e = (cid, type, amount, items, ts, via = 'voice') =>
    ({ id: 'e' + (++n), cid, type, amount, items, at: ts, via, transcript: '' });

  const entries = [
    e('c1', 'credit', 1500, ['ration'], at(28, 10, 15)),
    e('c1', 'credit', 1000, ['oil', 'sugar', 'dal'], at(14, 18, 30)),
    e('c1', 'payment', 350, [], todayAt(95), 'upi'),
    e('c2', 'credit', 1020, ['ration'], at(12, 18, 30)),
    e('c2', 'credit', 380, ['milk', 'bread', 'soap'], at(8, 9, 5)),
    e('c2', 'payment', 500, [], at(5, 19, 15), 'upi'),
    e('c3', 'credit', 860, ['rice', 'dal'], at(9, 11, 40)),
    e('c4', 'credit', 500, ['atta', 'oil'], at(6, 8, 20)),
    e('c4', 'credit', 300, ['sugar', 'tea'], todayAt(40)),
    e('c5', 'credit', 650, ['biscuit', 'noodles', 'eggs'], at(5, 20, 10)),
    e('c6', 'credit', 420, ['veg', 'onion'], at(3, 17, 45)),
    e('c7', 'credit', 700, ['ration'], at(16, 10, 0)),
    e('c7', 'payment', 700, [], at(9, 18, 0), 'upi'),
    e('c7', 'credit', 300, ['milk', 'bread'], at(2, 8, 50)),
    e('c8', 'credit', 180, ['eggs', 'bread'], at(4, 9, 30))
  ];

  // Stock on the shelf, and a month of cash sales that pick up a little each
  // week, so "what sold most this week" has something real to answer.
  const stock = { parleg: 60, noodles: 12, milk: 20, bread: 8, eggs: 30, chips: 40, biscuit: 30, tea: 10, sugar: 25, atta: 40,
    rice: 50, oil: 12, dal: 15, soap: 20, salt: 10, ghee: 3 };
  const daily = { parleg: 8, noodles: 5, milk: 10, bread: 3, eggs: 10, chips: 6, biscuit: 3, tea: 0.4, sugar: 2, atta: 4, rice: 3,
    oil: 1, dal: 1, soap: 1, salt: 0.8, ghee: 0.1 };
  let r = 7;
  const rnd = () => (r = (r * 48271) % 2147483647) / 2147483647;
  const sales = [];
  for (let d = 29; d >= 0; d--) {
    const growth = 0.8 + ((29 - d) / 29) * 0.4;
    const lines = [];
    for (const [id, base] of Object.entries(daily)) {
      const it = ITEMS[id];
      let q = base * growth * (0.6 + rnd() * 0.8);
      q = it.unit === 'kg' || it.unit === 'l' ? Math.round(q * 2) / 2 : Math.round(q);
      if (q > 0) lines.push({ id, qty: q, unit: null, worth: null, price: it.price, total: Math.round(q * it.price * 100) / 100 });
    }
    const total = Math.round(lines.reduce((a, l) => a + l.total, 0) * 100) / 100;
    sales.push({ id: 's' + (30 - d), at: d === 0 ? todayAt(150) : at(d, 20, 0), lines, total });
  }

  return {
    version: 1,
    lang: null,
    voiceReplies: true,
    shop: { name: 'शर्मा किराना', latin: 'Sharma Kirana', upi: '' },
    customers: CUSTOMERS.map(c => ({ ...c, phone: '' })),
    entries,
    reminded: { c3: now - 2 * DAY, c8: now - 1 * DAY },
    remindAmt: {},   // amount in the last reminder, to match UPI payments
    unmatched: [],   // UPI payments heard but not yet tied to a customer
    items: [],       // the shop's own items, taught by voice
    prices: {},      // the shop's prices for built-in items
    stock,           // item id -> quantity in the item's unit
    sales,           // cash sales: { id, at, lines, total }
    seq: n
  };
}
