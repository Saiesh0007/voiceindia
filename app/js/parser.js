// Understands one spoken khata sentence in Hindi, Marathi, Hinglish or English.
// Runs fully in the browser with no API keys: tokens are reduced to phonetic
// keys (see translit.js), then numbers, intent, customer and items are found
// with keyword lists and fuzzy name matching.

import { key, translit, displayLatin, isDevanagari, editDistance } from './translit.js';
import { ITEMS } from './data.js';

const set = list => new Set(list.map(key).filter(Boolean));

// ------------------------------------------------------------------ numbers
const HINDI = ['shunya', 'ek', 'do', 'teen', 'chaar', 'paanch', 'chhah', 'saat', 'aath', 'nau', 'das',
  'gyaarah', 'baarah', 'terah', 'chaudah', 'pandrah', 'solah', 'satrah', 'athaarah', 'unnees', 'bees',
  'ikkees', 'baais', 'teis', 'chaubees', 'pachchees', 'chhabbees', 'sattaais', 'atthaais', 'untees', 'tees',
  'iktees', 'battees', 'taintees', 'chautees', 'paintees', 'chhattees', 'saintees', 'adtees', 'untaalees', 'chaalees',
  'iktaalees', 'bayaalees', 'taintaalees', 'chauvaalees', 'paintaalees', 'chhiyaalees', 'saintaalees', 'adtaalees', 'unchaas', 'pachaas',
  'ikyaavan', 'baavan', 'tirpan', 'chauvan', 'pachpan', 'chhappan', 'sattaavan', 'atthaavan', 'unsath', 'saath',
  'iksath', 'baasath', 'tirsath', 'chausath', 'painsath', 'chhiyaasath', 'sadsath', 'adsath', 'unhattar', 'sattar',
  'ikhattar', 'bahattar', 'tihattar', 'chauhattar', 'pachhattar', 'chhihattar', 'sathattar', 'athhattar', 'unaasi', 'assi',
  'ikyaasi', 'bayaasi', 'tiraasi', 'chauraasi', 'pachaasi', 'chhiyaasi', 'sattaasi', 'atthaasi', 'navaasi', 'nabbe',
  'ikyaanave', 'baanave', 'tiraanave', 'chauraanave', 'pachaanave', 'chhiyaanave', 'sattaanave', 'atthaanave', 'ninyaanave'];
export const HINDI_COUNT = HINDI.length;

const EXTRA_NUM = {
  // Hindi spelling variants and Devanagari forms whose transliteration differs
  ik: 1, ekk: 1, दो: 2, तीन: 3, char: 4, panch: 5, पाँच: 5, पांच: 5, chhe: 6, छह: 6, छः: 6, sat: 7, ath: 8, dus: 10,
  gyarah: 11, barah: 12, pandra: 15, bis: 20, tis: 30, chalis: 40, pachas: 50, sath: 60, sattar: 70, assi: 80, nabbe: 90,
  पच्चीस: 25, पैंतीस: 35, चालीस: 40, पैंतालीस: 45, पचास: 50, साठ: 60, सत्तर: 70, अस्सी: 80, नब्बे: 90,
  // Marathi
  don: 2, दोन: 2, paach: 5, पाच: 5, saha: 6, सहा: 6, daha: 10, दहा: 10, akra: 11, bara: 12, tera: 13,
  chauda: 14, pandhra: 15, सोळा: 16, sola: 16, satra: 17, athra: 18, ekonis: 19, vees: 20, वीस: 20, panchvees: 25, पंचवीस: 25,
  pannas: 50, पन्नास: 50, ainshi: 80, ऐंशी: 80, navvad: 90, नव्वद: 90,
  // English
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19,
  twenty: 20, thirty: 30, forty: 40, fourty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90
};
const NUM = new Map();
HINDI.forEach((w, i) => NUM.set(key(w), i));
for (const [w, v] of Object.entries(EXTRA_NUM)) NUM.set(key(w), v);

const MULT = new Map();
for (const [w, v] of Object.entries({
  sau: 100, सौ: 100, so: 100, hundred: 100, shambhar: 100, शंभर: 100,
  hazaar: 1000, hazar: 1000, hajar: 1000, हज़ार: 1000, हजार: 1000, thousand: 1000,
  lakh: 100000, lac: 100000, लाख: 100000, k: 1000
})) MULT.set(key(w), v);

const FRAC = new Map();
for (const [w, v] of Object.entries({
  dhai: 'x2.5', dhaai: 'x2.5', ढाई: 'x2.5', adich: 'x2.5', अडीच: 'x2.5',
  dedh: 'x1.5', derh: 'x1.5', डेढ़: 'x1.5', deed: 'x1.5', दीड: 'x1.5',
  sadhe: '+0.5', saadhe: '+0.5', साढ़े: '+0.5', साढे: '+0.5', saade: '+0.5', साडे: '+0.5',
  paune: '-0.25', पौने: '-0.25', pavne: '-0.25', पावणे: '-0.25',
  sava: '+0.25', savva: '+0.25', सवा: '+0.25',
  aadha: 'x0.5', adha: 'x0.5', aadhaa: 'x0.5', आधा: 'x0.5', आधी: 'x0.5', half: 'x0.5', ardha: 'x0.5', अर्धा: 'x0.5', अर्धी: 'x0.5',
  paav: 'x0.25', pav: 'x0.25', पाव: 'x0.25', quarter: 'x0.25'
})) FRAC.set(key(w), v);
// "पाव" is a quarter only before a unit ("पाव किलो"); otherwise it's bread.
const PAAV = key('पाव');

// Words that are numbers only when next to another number word or "rupees".
const AMBIGUOUS_NUM = set(['do', 'so', 'saath', 'sath', 'one', 'char', 'sat', 'tis', 'bis', 'das', 'ath']);
const JOIN = set(['and', 'aur']);
const CURRENCY = set(['rupaye', 'rupaiye', 'rupay', 'rupaya', 'rupye', 'rupees', 'rupee', 'rs', 'rupiya', 'रुपये', 'रुपए', 'रुपया', 'रूपये', 'रुपयांचे', 'रुपयांची', 'रुपयांचा', 'रुपयाचा', 'रुपयाची', 'रुपयाचे', 'inr']);
const UNIT = set(['kilo', 'kg', 'kilogram', 'kgs', 'gram', 'gm', 'grams', 'litre', 'liter', 'ltr', 'packet', 'paket', 'pkt', 'packets',
  'dozen', 'darjan', 'piece', 'pieces', 'pc', 'bori', 'bag', 'bottle', 'botal', 'किलो', 'लीटर', 'लिटर', 'पैकेट', 'पाकीट', 'दर्जन', 'डझन',
  'ग्राम', 'बोतल', 'बाटली', 'नग', 'पुडा', 'पुड़िया', 'ml', 'millilitre', 'ग्रॅम', 'पीस', 'किलोग्राम']);
const UNIT_CANON = new Map();
for (const [u, words] of Object.entries({
  kg: ['kilo', 'kg', 'kilogram', 'kgs', 'किलो', 'किलोग्राम'], g: ['gram', 'gm', 'grams', 'ग्राम', 'ग्रॅम'],
  l: ['litre', 'liter', 'ltr', 'लीटर', 'लिटर'], ml: ['ml', 'millilitre'],
  packet: ['packet', 'paket', 'pkt', 'packets', 'पैकेट', 'पाकीट', 'पुडा', 'पुड़िया'], dozen: ['dozen', 'darjan', 'दर्जन', 'डझन'],
  piece: ['piece', 'pieces', 'pc', 'नग', 'पीस'], bottle: ['bottle', 'botal', 'बोतल', 'बाटली'], bag: ['bori', 'bag']
})) for (const w of words) UNIT_CANON.set(key(w), u);

// ------------------------------------------------------------------ keywords
const CREDIT = set(['udhaar', 'udhar', 'udhari', 'udaar', 'udhaari', 'उधार', 'उधारी', 'credit', 'likh', 'likho', 'likhna', 'likhdo',
  'likha', 'likhiye', 'लिख', 'लिखो', 'लिखना', 'लिखिए', 'लिखा', 'liha', 'lihun', 'लिहा', 'लिहून', 'मांडा', 'khate', 'khata', 'खाते', 'खाता',
  'owe', 'owes', 'add', 'saman', 'samaan', 'सामान', 'सौदा']);
const PAYMENT = set(['cleared', 'clear', 'settled', 'settle', 'chukta', 'चुकता', 'bheja', 'bheje', 'भेजा', 'भेजे', 'sent', 'मिळाले', 'milale',
  'mil', 'मिल', 'prapt', 'प्राप्त', 'jama', 'jamaa', 'जमा', 'payment', 'paid', 'pay', 'chukaya', 'chukaye', 'chuka', 'चुकाया', 'चुकाए', 'wapas', 'vapas',
  'waapas', 'वापस', 'lautaye', 'लौटाए', 'mile', 'mila', 'मिले', 'मिला', 'bhare', 'bharle', 'भरे', 'भरले', 'parat', 'परत', 'received', 'returned']);
const GIVE = set(['diye', 'diya', 'die', 'de', 'dedi', 'dediye', 'दिए', 'दिये', 'दिया', 'दे', 'dile', 'दिले', 'dila', 'दिला', 'gave', 'given']);
const TAKE = set(['liya', 'liye', 'lie', 'लिया', 'लिए', 'liye', 'gaya', 'ghetle', 'ghetla', 'घेतले', 'घेतला', 'nele', 'नेले', 'uthaya', 'उठाया', 'took', 'bought', 'ordered', 'order', 'purchased', 'purchase', 'buy', 'buys', 'bought', 'takes']);
const AGENT = set(['ne', 'ने']);
// "Sunita ka 500 aa gaya" (money came), with no items in the sentence
const ARRIVED = set(['a', 'aaya', 'aaye', 'aayi', 'aagaya', 'aagaye', 'आया', 'आए', 'आई', 'आ', 'aale', 'आले', 'आला']);
// "Sunita ka 200 kaat do / cut karo / kam karo": take it off the balance
const REDUCE = set(['kaat', 'kat', 'kato', 'kaato', 'katdo', 'काट', 'काटो', 'cut', 'ghatao', 'घटाओ', 'minus', 'reduce', 'less']);
const ME = set(['i', 'maine', 'मैंने', 'मी']);
// "Sunita ne poora hisaab chukta kar diya": paid everything owed, so the amount is the balance
const FULL = set(['poora', 'pura', 'poore', 'pure', 'पूरा', 'पूरे', 'पूरी', 'saara', 'sara', 'saare', 'sare', 'सारा', 'सारे', 'sab', 'सब', 'all',
  'everything', 'full', 'total', 'entire', 'whole', 'poorn', 'purn', 'पूर्ण', 'संपूर्ण', 'sagle', 'sagla', 'सगळे', 'सगळा', 'सगळं', 'pending']);
const CLEARW = set(['chukta', 'चुकता', 'clear', 'cleared', 'settle', 'settled', 'saaf', 'saf', 'साफ़', 'साफ', 'nil', 'khatam', 'खत्म', 'ख़त्म']);
// "daal do" is "put it in", not dal
const PUT = set(['do', 'dena', 'diya', 'dijiye', 'de', 'दो', 'देना', 'दिया', 'दीजिए', 'दे', 'dena']);
const GENITIVE = set(['ka', 'ki', 'ke', 'का', 'की', 'के', 'cha', 'chi', 'che', 'chya', 'चा', 'ची', 'चे', 'च्या', 'for']);
const DATIVE = set(['ko', 'को', 'la', 'ला', 'to']);
const QUESTION = set(['kitna', 'kitne', 'kitni', 'कितना', 'कितने', 'कितनी', 'kiti', 'किती', 'balance', 'how', 'much', 'hisab', 'hisaab', 'हिसाब',
  'हिशोब', 'hishob', 'kya', 'क्या', 'batao', 'बताओ', 'बताइए', 'sanga', 'सांगा', 'due', 'owe', 'owes', 'shillak', 'शिल्लक', 'summary',
  'kiska', 'kiski', 'kiske', 'kisne', 'kisko', 'kis', 'kaun', 'kon', 'who', 'whose', 'किसका', 'किसकी', 'किसके', 'किसने', 'किसको', 'किस', 'कौन',
  'कोण', 'कोणाचे', 'कोणाचा', 'कोणाची', 'कोणाकडे', 'konache', 'konacha', 'konakade', 'कोणता', 'कोणती', 'कोणते', 'konta', 'konti', 'konte',
  'kaunsa', 'kaunsi', 'कौनसा', 'कौनसी', 'which', 'what']);
// "kya" or "batao" alone ("kya haal hai") is small talk, not a question about the ledger
const WEAKQ = set(['kya', 'क्या', 'what', 'which', 'batao', 'बताओ', 'बताइए', 'sanga', 'सांगा', 'how', 'kaun', 'कौन', 'kon', 'कोण']);
const SUMMARY = set(['aajcha', 'आजचा', 'aajchi', 'आजची', 'aaj', 'aj', 'आज', 'today', 'total', 'kul', 'कुल', 'ekun', 'एकूण', 'din', 'दिन', 'sab', 'sabka', 'सबका', 'saglyanche', 'सगळ्यांचे']);
const REMIND = set(['reminder', 'reminders', 'remind', 'रिमाइंडर', 'रिमाइंडर्स', 'yaad', 'याद', 'message', 'messages', 'मैसेज', 'मेसेज', 'sandesh',
  'संदेश', 'aathavan', 'आठवण', 'whatsapp', 'व्हाट्सएप', 'व्हॉट्सॲप']);
const UNDO = set(['wrong', 'galat', 'गलत', 'galti', 'गलती', 'undo', 'mitao', 'mita', 'मिटाओ', 'मिटा', 'hatao', 'hata', 'हटाओ', 'हटा', 'cancel', 'कैंसल',
  'chuk', 'chook', 'चूक', 'radd', 'रद्द', 'kadhun', 'काढून', 'delete', 'remove']);
const TAKE_BACK = set(['lo', 'lelo', 'le', 'लो', 'ले', 'घ्या']);
// "Who owes the most?" / "Whose due is oldest?"
const SUPER = set(['sabse', 'सबसे', 'sarvat', 'सर्वात', 'saglyat', 'सगळ्यात', 'most', 'highest', 'biggest', 'largest', 'maximum', 'top']);
const OLDEST = set(['purana', 'puraana', 'पुराना', 'पुरानी', 'पुराने', 'purani', 'oldest', 'longest', 'juna', 'जुना', 'जुने', 'जुनी', 'der', 'देर']);
// UPI soundbox announcements: "Paytm पर ₹500 प्राप्त हुए", "Received rupees 500 on PhonePe"
const PRAPT = set(['prapt', 'praapt', 'प्राप्त', 'credited', 'मिळाले', 'milale']);
const UPI_APP = set(['paytm', 'पेटीएम', 'phonepe', 'phone', 'फोनपे', 'फ़ोनपे', 'फोन', 'bharatpe', 'भारतपे', 'gpay', 'googlepay', 'google', 'गूगल',
  'upi', 'यूपीआई', 'amazonpay', 'amazon', 'mobikwik', 'freecharge', 'bhim', 'भीम', 'soundbox']);
// "पारले जी का भाव 10 रुपये", "नया सामान पोहा 50 रुपये किलो"
// A price for one unit, not the bill: "हर केचप 10 रुपये", "10 rupees each", "10 रुपये वाला", "प्रति पैकेट", "प्रत्येकी", "एकाचा"
const EACH = set(['each', 'per', 'apiece', 'har', 'हर', 'harek', 'हरेक', 'hareek', 'prati', 'प्रति', 'pratyek', 'प्रत्येक', 'pratyeki', 'प्रत्येकी',
  'wala', 'vala', 'wali', 'vali', 'wale', 'vale', 'वाला', 'वाली', 'वाले', 'वाल्या', 'ekaca', 'एकाचा', 'एकाची', 'एकाचे', 'एका', 'darane', 'दराने']);
const TOTALW = set(['kul', 'कुल', 'total', 'ekun', 'एकूण', 'milakar', 'मिलाकर', 'milake', 'मिलाके', 'altogether', 'overall']);
// Opening a screen by voice: "स्टॉक दिखाओ", "प्रोफ़ाइल खोलो", "सेटिंग्स", "उधार वाले दिखाओ", "होम पर चलो"
const OPENW = set(['dikhao', 'dikha', 'dikhaiye', 'dikhana', 'दिखाओ', 'दिखा', 'दिखाइए', 'दिखाना', 'दिखाओ', 'kholo', 'khol', 'kholiye', 'खोलो', 'खोल',
  'खोलिए', 'खोलना', 'open', 'show', 'dakhva', 'दाखवा', 'दाखव', 'ughda', 'उघडा', 'उघड', 'chalo', 'चलो', 'jao', 'जाओ', 'go', 'page', 'पेज',
  'screen', 'स्क्रीन', 'dekho', 'देखो', 'dekhna', 'देखना', 'bagha', 'बघा', 'see', 'display', 'le', 'ले', 'taka', 'टाका']);
const PAGEW = {
  settings: set(['setting', 'settings', 'सेटिंग', 'सेटिंग्स', 'सेटिंग्ज', 'सेटिंग्स', 'setings']),
  profile: set(['profile', 'प्रोफ़ाइल', 'प्रोफाइल', 'प्रोफाईल', 'प्रोफ़ाईल', 'logo', 'लोगो', 'jankari', 'जानकारी', 'mahiti', 'माहिती', 'details', 'pata', 'पता', 'address', 'एड्रेस']),
  inventory: set(['stock', 'स्टॉक', 'स्टाक', 'inventory', 'इन्वेंटरी', 'इनवेंटरी', 'godam', 'गोदाम', 'saman', 'samaan', 'सामान', 'maal', 'माल']),
  dues: set(['udhaarwale', 'udharwale', 'उधारवाले', 'bakidar', 'बाकीदार', 'baki', 'बाकी', 'udhaar', 'udhar', 'उधार', 'dues', 'due', 'बकाया', 'bakaya', 'reminder', 'रिमाइंडर']),
  orders: set(['order', 'orders', 'ऑर्डर', 'आर्डर', 'ऑर्डर्स', 'आर्डर्स', 'ऑडर', 'feedback', 'फीडबैक', 'फ़ीडबैक', 'shikayat', 'शिकायत', 'शिकायतें', 'तक्रार']),
  home: set(['home', 'होम', 'mukhya', 'मुख्य', 'main', 'वापस', 'wapas', 'vapas', 'back', 'शुरुआत'])
};
const SHOPW = set(['dukaan', 'dukan', 'दुकान', 'shop', 'store']);
const KHATAW = set(['khata', 'खाता', 'खाते', 'account', 'page', 'पेज', 'details']);
const LISTW = set(['list', 'लिस्ट', 'yadi', 'यादी', 'suchi', 'सूची']);
const PRICE = set(['rate', 'ret', 'रेट', 'bhav', 'bhaav', 'भाव', 'daam', 'dam', 'दाम', 'kimat', 'keemat', 'कीमत', 'किंमत', 'price', 'mrp', 'dar', 'दर']);
const NEWW = set(['naya', 'नया', 'nayi', 'नई', 'नवीन', 'navin', 'navi', 'नवी', 'new']);
const ITEMW = set(['saman', 'samaan', 'सामान', 'item', 'vastu', 'वस्तू', 'वस्तु', 'product', 'maal', 'माल', 'cheez', 'चीज़', 'चीज']);
// Stock and sales: "50 पैकेट पारले जी आया", "4 पारले जी नकद", "कौन सा सामान कम है", "इस हफ़्ते क्या बिका"
const STOCK_IN = set(['a', 'आ', 'aaya', 'aaye', 'aayi', 'aya', 'aye', 'आया', 'आए', 'आई', 'aale', 'aala', 'आले', 'आला', 'jodo', 'जोड़ो', 'जोड़', 'joda', 'जोडा',
  'kharida', 'kharide', 'खरीदा', 'खरीदे', 'stock', 'स्टॉक']);
const CASH = set(['nakad', 'naqad', 'nakadi', 'नकद', 'नक़द', 'नगद', 'nagad', 'cash', 'कैश', 'rokh', 'रोख', 'रोखीने']);
const STOCKQ = set(['stock', 'स्टॉक', 'bacha', 'bache', 'bachi', 'बचा', 'बचे', 'बची', 'urla', 'urle', 'उरला', 'उरले', 'उरली', 'khatam', 'खत्म', 'ख़त्म',
  'kam', 'कम', 'low', 'kami', 'कमी']);
// Stock going out without a sale: "5 मैगी खराब हो गई", "2 पैकेट दूध फट गया", "3 पारले जी कम करो", "remove 5 maggi"
const STOCK_OUT = set(['kharab', 'kharaab', 'खराब', 'ख़राब', 'toot', 'toota', 'tooti', 'toote', 'tuta', 'tuti', 'tute', 'टूट', 'टूटा', 'टूटी', 'टूटे',
  'phoot', 'phoota', 'phooti', 'फूट', 'फूटा', 'फूटी', 'फूटे', 'phat', 'phata', 'phati', 'phate', 'fata', 'fati', 'फट', 'फटा', 'फटी', 'फटे',
  'expire', 'expired', 'expiry', 'एक्सपायर', 'एक्सपायरी', 'damage', 'damaged', 'broken', 'spoiled', 'spoilt', 'waste', 'wasted', 'वेस्ट',
  'barbad', 'बर्बाद', 'ghatao', 'ghata', 'ghatado', 'घटाओ', 'घटा', 'घटाना', 'nikalo', 'nikal', 'निकालो', 'निकाल', 'minus', 'माइनस', 'remove', 'reduce',
  'return', 'returned', 'रिटर्न', 'wapas', 'vapas', 'वापस', 'tutle', 'तुटले', 'तुटली', 'futle', 'फुटले', 'फुटली', 'kadha', 'काढा', 'kami', 'कमी',
  'hatao', 'हटाओ', 'mitao', 'मिटाओ', 'delete']);
// "पारले जी का स्टॉक 40 है / कर दो", "मैगी 20 पैकेट बची है", "पारले जी 40 उरले आहेत": set the count
const STOCKW = set(['stock', 'स्टॉक', 'स्टाक', 'inventory', 'इन्वेंटरी', 'ginti', 'गिनती', 'count']);
const LEFTW = set(['bacha', 'bache', 'bachi', 'बचा', 'बचे', 'बची', 'urla', 'urle', 'urli', 'उरला', 'उरले', 'उरली', 'left', 'remaining']);
// Stock words that mean "it arrived" or "add it", not "the count is"
const ARRIVEW = set(['a', 'आ', 'aaya', 'aaye', 'aayi', 'aya', 'aye', 'आया', 'आए', 'आई', 'aale', 'aala', 'आले', 'आला', 'jodo', 'जोड़ो', 'जोड़', 'joda', 'जोडा',
  'kharida', 'kharide', 'खरीदा', 'खरीदे', 'add', 'daalo', 'dalo', 'डालो', 'arrived', 'came', 'plus', 'प्लस']);
// "मैगी खत्म हो गई": none left. Not "खत्म होने वाली है" (about to run out).
const KHATAM = set(['khatam', 'khatm', 'खत्म', 'ख़त्म', 'sampla', 'sample', 'संपला', 'संपले', 'संपली', 'finished']);
const SOON = set(['wali', 'wala', 'wale', 'वाली', 'वाला', 'वाले', 'hone', 'होने', 'soon', 'almost', 'about']);
const SALE = set(['bikta', 'bikti', 'bikte', 'बिकता', 'बिकती', 'बिकते', 'bika', 'biki', 'bike', 'बिका', 'बिकी', 'बिके', 'bikri', 'बिक्री', 'sale', 'sales', 'sold', 'vikri', 'विक्री', 'vikla', 'विकला', 'विकले',
  'chala', 'चला', 'trend', 'ट्रेंड', 'trends', 'report', 'रिपोर्ट', 'रिपोर्ट']);
const LEAST = set(['kam', 'कम', 'least', 'sabsekam', 'kami', 'कमी']);
const WEEK = set(['hafta', 'hafte', 'हफ़्ते', 'हफ्ते', 'हफ़्ता', 'हफ्ता', 'week', 'saptah', 'सप्ताह', 'aathvada', 'आठवडा', 'आठवड्यात']);
const MONTH = set(['mahina', 'mahine', 'महीना', 'महीने', 'month', 'mahinyat', 'महिन्यात', 'महिना']);
const DAY = set(['aaj', 'आज', 'today', 'aajcha', 'आजचा']);
// Phone numbers, language and counter mode by voice
const PHONEW = set(['number', 'nambar', 'numbar', 'नंबर', 'नम्बर', 'mobile', 'मोबाइल', 'फ़ोन', 'फोन', 'contact', 'kramank', 'क्रमांक']);
const LANG_WORDS = { mr: set(['marathi', 'मराठी', 'मराठीत']), hi: set(['hindi', 'हिंदी', 'हिन्दी']), en: set(['english', 'इंग्लिश', 'इंग्रजी', 'angrezi', 'अंग्रेज़ी', 'अंग्रेजी', 'inglish']) };
const SPEAKW = set(['bolo', 'बोलो', 'boliye', 'बोलिए', 'baat', 'बात', 'language', 'bhasha', 'भाषा', 'mein', 'में', 'madhe', 'मध्ये', 'switch', 'change',
  'badlo', 'बदलो', 'karo', 'करो', 'kar', 'कर', 'chalu', 'चालू', 'talk', 'speak', 'bola', 'बोला']);
const COUNTERW = set(['counter', 'काउंटर', 'kaunter', 'soundbox', 'साउंडबॉक्स']);
const ONW = set(['chalu', 'चालू', 'shuru', 'शुरू', 'on', 'start', 'karo', 'करो', 'kholo', 'खोलो']);
const OFFW = set(['band', 'बंद', 'off', 'stop', 'ruko', 'रुको', 'bandh']);
// "मुनीम जी": the hands-free wake word. On/off by voice only when nothing else is said.
const MUNIMW = set(['munim', 'muneem', 'मुनीम', 'मुनिम', 'मुनीमजी', 'munimji']);
const MUNIM_FILL = set(['ji', 'jee', 'जी', 'mode', 'मोड', 'hands', 'free', 'handsfree', 'हैंड्स', 'फ्री', 'ko', 'को', 'kar', 'कर', 'karo', 'करो', 'do', 'दो',
  'dijiye', 'दीजिए', 'kijiye', 'कीजिए', 'ab', 'अब', 'hey', 'हे', 'are', 'अरे', 'suno', 'सुनो', 'please', 'jao', 'जाओ', 'ho', 'हो', 'ja', 'जा', 'aa', 'आ', 'kara', 'करा']);
const DOUBLE = set(['double', 'dabal', 'डबल']), TRIPLE = set(['triple', 'tripal', 'ट्रिपल']);
// "later" when asked whose payment it was
const LATER = set(['baad', 'बाद', 'later', 'nantar', 'नंतर', 'skip']);
// Mid-sentence self-corrections: "240... nahi nahi, 250"
const CORRECTION = set(['nahi', 'nahin', 'नहीं', 'नही', 'नाही', 'no', 'nope', 'sorry', 'matlab', 'मतलब', 'balki', 'बल्कि', 'actually',
  'wait', 'ruko', 'रुको', 'galat', 'गलत', 'mean']);
// Words that join two separate entries: "Sunita ka 240 AUR Ramesh ne 500"
const CONNECT = set(['aur', 'और', 'and', 'ani', 'आणि', 'phir', 'fir', 'फिर', 'then']);
// Fillers people say while thinking; never names.
const FILLER = set(['yaar', 'yar', 'यार', 'arre', 'arey', 'are', 'अरे', 'umm', 'um', 'uh', 'hmm', 'hm', 'accha', 'acha', 'achha', 'अच्छा',
  'matlab', 'मतलब', 'sorry', 'सॉरी', 'actually', 'wait', 'minute', 'second', 'i', 'mean', 'jyada', 'zyada', 'ज़्यादा', 'ज्यादा', 'jaast',
  'जास्त', 'more', 'bada', 'बड़ा', 'se', 'balki', 'बल्कि', 'bas', 'बस', 'toh', 'to', 'तो']);

const YES = set(['haan', 'han', 'haa', 'ha', 'हाँ', 'हां', 'हा', 'ho', 'हो', 'hoy', 'होय', 'yes', 'yeah', 'yep', 'yup', 'sahi', 'सही', 'theek',
  'thik', 'ठीक', 'bilkul', 'बिलकुल', 'बिल्कुल', 'ok', 'okay', 'okey', 'ओके', 'correct', 'right', 'barobar', 'बरोबर', 'chalega', 'चलेगा',
  'likh', 'likho', 'लिखो', 'लिख', 'liha', 'लिहा', 'done', 'pakka', 'पक्का', 'confirm', 'save', 'jee', 'ji']);
const NO = set(['nahi', 'nahin', 'nai', 'na', 'नहीं', 'नही', 'ना', 'no', 'nope', 'nako', 'नको', 'nahi', 'नाही', 'galat', 'गलत', 'cancel',
  'mat', 'मत', 'ruko', 'रुको', 'stop', 'wrong', 'radd', 'रद्द', 'chuk', 'चूक']);
const ORDINAL = [
  set(['ek', 'एक', 'pehla', 'pahla', 'pehle', 'पहला', 'पहले', 'pahila', 'पहिला', 'first', 'one', '1']),
  set(['do', 'दो', 'dusra', 'doosra', 'दूसरा', 'दूसरे', 'dusre', 'don', 'दोन', 'दुसरा', 'second', 'two', '2']),
  set(['teen', 'तीन', 'teesra', 'tisra', 'तीसरा', 'तिसरा', 'third', 'three', '3']),
  set(['chaar', 'चार', 'chautha', 'चौथा', 'fourth', 'four', '4'])
];

const HONORIFIC = set(['didi', 'di', 'दीदी', 'bhaiya', 'bhaiyya', 'bhayya', 'भैया', 'भैय्या', 'bhai', 'भाई', 'bhau', 'भाऊ', 'ji', 'jee', 'जी',
  'tai', 'ताई', 'kaka', 'काका', 'kaki', 'काकी', 'chacha', 'चाचा', 'chachi', 'चाची', 'mausi', 'मौसी', 'mama', 'मामा', 'mami', 'मामी', 'aunty',
  'auntie', 'uncle', 'sahab', 'saheb', 'साहब', 'साहेब', 'seth', 'सेठ', 'bai', 'बाई', 'bi', 'बी', 'bhabhi', 'भाभी', 'dada', 'दादा', 'amma',
  'अम्मा', 'anna', 'अण्णा', 'akka', 'अक्का', 'rao', 'राव', 'madam', 'sir']);

const STOP = set(['ka', 'ki', 'ke', 'ko', 'ne', 'se', 'par', 'pe', 'me', 'mein', 'men', 'main', 'mai', 'hai', 'hain', 'he', 'tha', 'thi', 'the',
  'ho', 'hua', 'hui', 'hue', 'gaya', 'gayi', 'gaye', 'gae', 'kar', 'karo', 'kardo', 'karna', 'kariye', 'kijiye', 'kie', 'kiye', 'kiya', 'karde',
  'do', 'de', 'dena', 'dedo', 'diya', 'diye', 'die', 'dijiye', 'dijie', 'lo', 'le', 'lena', 'lelo', 'aur', 'and', 'ani', 'आणि', 'va', 'or', 'bhi',
  'abhi', 'jara', 'zara', 'please', 'plz', 'pls', 'naam', 'nam', 'name', 'naame', 'नाम', 'नामे', 'the', 'a', 'an', 'of', 'for', 'to', 'from',
  'by', 'at', 'in', 'on', 'is', 'was', 'has', 'have', 'entry', 'एंट्री', 'yah', 'ye', 'yeh', 'woh', 'wo', 'us', 'unka', 'uska', 'unki', 'mera',
  'mere', 'apna', 'sab', 'sabko', 'sabhi', 'सबको', 'सभी', 'kal', 'कल', 'ok', 'abhi', 'अभी', 'bhej', 'bhejo', 'भेज', 'भेजो', 'भेजें', 'send',
  'aaya', 'aaye', 'aya', 'aye', 'आया', 'आए', 'gaya', 'गया', 'गए', 'गई', 'hissab', 'wala', 'wale', 'wali', 'वाला', 'वाले', 'वाली', 'ab', 'अब',
  'cha', 'chi', 'che', 'chya', 'ची', 'चा', 'चे', 'च्या', 'var', 'वर', 'madhe', 'मध्ये', 'ahe', 'aahe', 'आहे', 'hote', 'hota', 'होते', 'होता',
  'zhale', 'jhale', 'झाले', 'kele', 'केले', 'keli', 'केली', 'kara', 'करा', 'ghya', 'घ्या', 'dya', 'द्या', 'yanni', 'यांनी', 'yanchi', 'यांची',
  'money', 'paisa', 'paise', 'पैसा', 'पैसे', 'haal', 'hal', 'हाल', 'everyone', 'everybody', 'all', 'that', 'this', 'last', 'show', 'tell',
  'customer', 'customers', 'grahak', 'ग्राहक', 'hello', 'hi', 'hey', 'namaste', 'नमस्ते', 'namaskar', 'नमस्कार', 'test', 'testing', 'mic',
  'check', 'account', 'online', 'back', 'dues', 'due', 'his', 'her', 'their', 'mein', 'bechi', 'becha', 'beche', 'sang', 'sanga',
  'thank', 'thanks', 'you', 'wants', 'want', 'needs', 'need', 'asked', 'got', 'get', 'costs', 'cost', 'priced', 'it', 'its', 'are', 'be', 'with', 'one', 'each', 'per', 'packets', 'band', 'बंद', 'kuch', 'कुछ', 'tray', 'ट्रे', 'dabba', 'डब्बा', 'box', 'peti', 'पेटी', 'goods', 'worth', 'record',
  'mark', 'open', 'kholo', 'खोलो', 'apna', 'pura', 'poora', 'पूरा', 'ahet', 'aahet', 'आहेत', 'jhalya', 'झाल्या', 'jhali', 'झाली', 'nikli', 'निकली', 'nikle', 'निकले', 'set', 'सेट', 'bheji', 'भेजी', 'bheje', 'भेजे', 'bheja', 'भेजा',
  'yanche', 'यांचे', 'yancha', 'यांचा', 'yanna', 'यांना', 'tyanchi', 'tyanna', 'navavar', 'नावावर', 'navane', 'नावाने', 'nav', 'नाव',
  'sagle', 'sagla', 'sagalyanna', 'सगळ्यांना', 'सगळे', 'pathva', 'पाठवा', 'pathav', 'पाठव', 'mala', 'मला', 'mujhe', 'मुझे', 'humko',
  'karke', 'करके', 'करो', 'कर', 'कीजिए', 'किए', 'किया', 'किये', 'दो', 'दे', 'दीजिए', 'है', 'हैं', 'था', 'थे', 'थी', 'का', 'की', 'के', 'से',
  'पर', 'पे', 'में', 'और', 'भी', 'वो', 'यह', 'ये', 'आज', 'baaki', 'baki', 'बाकी', 'बाक़ी', 'hisaab', 'add', 'credit', 'payment', 'paid']);

// Item names, including several-word ones ("parle g", "double roti"), matched
// longest first. The shop's own items are added with setCatalog().
let PHRASES = [], ITEM_BY_KEY = new Map(), ITEM_FIRST = new Set();
const BUILT_IN = Object.entries(ITEMS).map(([id, it]) => ({ id, words: it.words }));
function indexItems(list) {
  const phrases = [], byKey = new Map(), first = new Set();
  for (const { id, words } of list) {
    for (const w of words || []) {
      const keys = tokenize(w).map(t => t.key).filter(Boolean);
      if (!keys.length) continue;
      phrases.push({ id, keys });
      if (keys.length === 1) byKey.set(keys[0], id);
      first.add(keys[0]);
    }
  }
  phrases.sort((a, b) => b.keys.length - a.keys.length);
  PHRASES = phrases; ITEM_BY_KEY = byKey; ITEM_FIRST = first;
}
/** Teach the parser the shop's own items: [{ id, name, latin, words }]. */
export function setCatalog(custom = []) {
  indexItems(BUILT_IN.concat(custom.map(c => ({ id: c.id, words: (c.words && c.words.length ? c.words : [c.name, c.latin]).filter(Boolean) }))));
}

const NOT_NAME = (k) => STOP.has(k) || CREDIT.has(k) || PAYMENT.has(k) || GIVE.has(k) || TAKE.has(k) || QUESTION.has(k) ||
  SUMMARY.has(k) || REMIND.has(k) || UNDO.has(k) || CURRENCY.has(k) || UNIT.has(k) || ITEM_BY_KEY.has(k) || YES.has(k) || NO.has(k) ||
  NUM.has(k) || MULT.has(k) || FRAC.has(k) || JOIN.has(k) || SUPER.has(k) || OLDEST.has(k) || CORRECTION.has(k) || CONNECT.has(k) ||
  FILLER.has(k) || PRAPT.has(k) || UPI_APP.has(k) || PRICE.has(k) || EACH.has(k) || TOTALW.has(k) || NEWW.has(k) || ITEMW.has(k) || UNIT.has(k) ||
  STOCK_IN.has(k) || STOCK_OUT.has(k) || STOCKW.has(k) || LEFTW.has(k) || KHATAM.has(k) || CASH.has(k) || STOCKQ.has(k) || SALE.has(k) || WEEK.has(k) || MONTH.has(k) || PHONEW.has(k) || COUNTERW.has(k) ||
  DOUBLE.has(k) || TRIPLE.has(k) || Object.values(LANG_WORDS).some(w => w.has(k));

// ------------------------------------------------------------------ tokenise
export function tokenize(text) {
  const t = String(text || '')
    .replace(/[०-९]/g, d => String(d.charCodeAt(0) - 0x0966))
    .replace(/₹/g, ' ₹ ')
    .replace(/(\d),(?=\d)/g, '$1')          // 1,140 -> 1140
    .replace(/(\d)\/-/g, '$1')               // 240/- -> 240
    .replace(/(\d)([^\d\s.])/g, '$1 $2')     // 240rs -> 240 rs
    .replace(/([^\d\s.₹])(\d)/g, '$1 $2')    // rs240 -> rs 240
    .replace(/[?!,;:।॥"“”'‘’()\[\]{}\-–—]/g, ' ');
  return t.split(/\s+/).filter(Boolean).map(raw => ({ raw, key: raw === '₹' ? '₹' : key(raw) })).filter(x => x.key);
}

function classify(tokens, allowAmbiguous) {
  const cls = tokens.map((t, i) => {
    const k = t.key;
    if (k === PAAV && !(tokens[i + 1] && UNIT.has(tokens[i + 1].key))) return { kind: 'word' };
    if (k === '₹' || CURRENCY.has(k)) return { kind: 'cur' };
    if (/^\d+(\.\d+)?$/.test(t.raw.replace(/\.$/, ''))) return { kind: 'num', v: parseFloat(t.raw), digit: true };
    if (MULT.has(k)) return { kind: 'mult', v: MULT.get(k), weak: k === 'so' || k === 'k' };
    if (FRAC.has(k)) return { kind: 'frac', op: FRAC.get(k) };
    if (NUM.has(k)) return { kind: 'num', v: NUM.get(k), amb: AMBIGUOUS_NUM.has(k) };
    // Marathi hundreds glued with "शे": दोनशे = 200, पाचशे = 500
    if (k.length > 3 && k.endsWith('se')) {
      const base = k.slice(0, -2);
      if (NUM.has(base) && NUM.get(base) < 10) return { kind: 'num', v: NUM.get(base) * 100 };
      if (FRAC.has(base) && FRAC.get(base).startsWith('x')) return { kind: 'num', v: parseFloat(FRAC.get(base).slice(1)) * 100 };
    }
    if (UNIT.has(k)) return { kind: 'unit' };
    if (JOIN.has(k)) return { kind: 'join' };
    return { kind: 'word' };
  });
  // Ambiguous number words ("do" in "likh do") count only next to other numbers.
  const isNumish = c => c && (c.kind === 'num' && !c.amb || c.kind === 'mult' && !c.weak || c.kind === 'frac' || c.kind === 'cur');
  for (let i = 0; i < cls.length; i++) {
    const c = cls[i];
    if (c.kind === 'num' && c.amb && !allowAmbiguous) {
      // "do Maggi" is two Maggi, but "likh do aata" is "write it: atta"
      const prev = tokens[i - 1] && tokens[i - 1].key;
      const beforeItem = tokens[i + 1] && ITEM_FIRST.has(tokens[i + 1].key) &&
        !(prev && (CREDIT.has(prev) || GIVE.has(prev) || TAKE.has(prev) || PAYMENT.has(prev)));
      if (!(isNumish(cls[i + 1]) || isNumish(cls[i - 1]) || (cls[i + 1] && cls[i + 1].kind === 'unit') || beforeItem)) cls[i] = { kind: 'word' };
      else c.amb = false;
    }
    if (c.kind === 'mult' && c.weak) {
      const p = cls[i - 1];
      if (!(p && (p.kind === 'num' || p.kind === 'frac'))) cls[i] = { kind: 'word' };
    }
  }
  return cls;
}

function numberGroups(tokens, cls) {
  const groups = [];
  let i = 0;
  while (i < cls.length) {
    const c = cls[i];
    if (!(c.kind === 'num' || c.kind === 'mult' || c.kind === 'frac')) { i++; continue; }
    const start = i;
    let total = 0, cur = 0, pending = null, lastNum = false, digit = false, used = 0;
    while (i < cls.length) {
      const x = cls[i];
      if (x.kind === 'join' && cls[i + 1] && (cls[i + 1].kind === 'num') && used) { i++; continue; }
      if (x.kind === 'num') {
        // Two number groups glued: "240 500" -> stop at the second digit token
        if (x.digit && used && lastNum) break;
        let v = x.v;
        if (pending) { v = applyFrac(pending, v); pending = null; }
        if (x.digit) digit = true;
        if (lastNum && !x.digit && cur > 0 && cur < 10 && v < 10) break; // "one two three" is counting, not 6
        if (lastNum && cur > 0 && cur < 10 && v >= 10 && v < 100) cur = cur * 100 + v; // "two forty" -> 240
        else cur += v;
        lastNum = true;
      } else if (x.kind === 'frac') {
        if (x.op.startsWith('x')) { cur += parseFloat(x.op.slice(1)); lastNum = false; }
        else pending = x.op;
      } else if (x.kind === 'mult') {
        if (pending && !cur) { cur = applyFrac(pending, 1); pending = null; } // "सवा सौ" = 125
        if (x.v === 100) cur = (cur || 1) * 100;
        else { total += (cur || 1) * x.v; cur = 0; }
        lastNum = false;
      } else break;
      used++; i++;
    }
    const value = Math.round((total + cur) * 100) / 100;
    const before = cls[start - 1], after = cls[i];
    groups.push({
      value, digit, start, end: i,
      unit: !!(after && after.kind === 'unit'),
      currency: !!((after && after.kind === 'cur') || (before && before.kind === 'cur'))
    });
  }
  return groups;
}

function applyFrac(op, v) {
  if (op === '+0.5') return v + 0.5;
  if (op === '-0.25') return v - 0.25;
  if (op === '+0.25') return v + 0.25;
  return v;
}

function pickAmount(groups) {
  const usable = groups.filter(g => !g.unit && g.value > 0);
  if (!usable.length) return null;
  const cur = usable.filter(g => g.currency);
  const pool = cur.length ? cur : usable;
  return pool.reduce((a, b) => (b.value > a.value ? b : a));
}

// ------------------------------------------------------------------ customers
function customerTokens(c) {
  const toks = s => String(s || '').split(/\s+/).filter(Boolean);
  const nameParts = toks(c.name), latinParts = toks(c.latin);
  const core = [], extra = [];
  const add = (arr, word) => { const k = key(word); if (k && !arr.includes(k)) arr.push(k); };
  nameParts.forEach((w, i) => (HONORIFIC.has(key(w)) ? add(extra, w) : add(core, w)));
  latinParts.forEach((w) => (HONORIFIC.has(key(w)) ? add(extra, w) : add(core, w)));
  toks(c.note).concat(toks(c.noteLatin)).forEach(w => add(extra, w));
  // Given name = first core token in either script (they reduce to the same key)
  const given = core.length ? [core[0]] : [];
  return { given, core, extra };
}

function tokenMatches(tk, nk) {
  if (!tk || !nk) return Infinity;
  if (tk === nk) return 0;
  if (nk.length >= 4 && tk.startsWith(nk)) return 0.5; // Marathi suffixes: रमेशला, सुनीताताईंनी
  const d = editDistance(tk, nk);
  const allowed = nk.length >= 8 ? 2 : nk.length >= 4 ? 1 : 0;
  return d <= allowed ? d : Infinity;
}

/** Find which customers a set of tokens refers to. Returns { best, candidates, used } */
export function matchCustomers(tokens, customers) {
  const results = [];
  for (const c of customers) {
    const { given, core, extra } = customerTokens(c);
    if (!given.length) continue;
    const used = new Set();
    let dist = 0;
    const findTok = (nk) => {
      let best = -1, bd = Infinity;
      tokens.forEach((t, i) => {
        if (used.has(i) || NOT_NAME(t.key) && !HONORIFIC.has(t.key) && t.key !== nk) return;
        const d = tokenMatches(t.key, nk);
        if (d < bd) { bd = d; best = i; }
      });
      return best >= 0 ? { i: best, d: bd } : null;
    };
    const g = findTok(given[0]);
    if (!g) continue;
    used.add(g.i); dist += g.d;
    let score = 1;
    for (const nk of core.slice(1).concat(extra)) {
      if (nk === given[0]) continue;
      const m = findTok(nk);
      if (m) { used.add(m.i); dist += m.d; score++; }
    }
    results.push({ customer: c, score, dist, used, givenIdx: g.i, surname: core.length > 1 });
  }
  if (!results.length) return { best: null, candidates: [], used: new Set() };
  results.sort((a, b) => b.score - a.score || a.dist - b.dist);
  const top = results[0];
  const ties = results.filter(r => r.score === top.score && r.dist === top.dist);
  // Same given name and nothing else to tell them apart -> ask which one
  if (ties.length > 1) return { best: null, candidates: ties.map(r => r.customer), used: top.used, dist: top.dist, givenIdx: top.givenIdx, results: ties };
  return { best: top.customer, candidates: [top.customer], used: top.used, dist: top.dist, givenIdx: top.givenIdx, results: [top] };
}

function extractNewName(tokens, cls, skip) {
  let run = [];
  const runs = [];
  tokens.forEach((t, i) => {
    const isName = cls[i].kind === 'word' && !skip.has(i) && !NOT_NAME(t.key) && t.key.length > 1;
    const isHon = cls[i].kind === 'word' && !skip.has(i) && HONORIFIC.has(t.key);
    if (isName || (isHon && run.length)) run.push(t);
    else { if (run.length) runs.push(run); run = []; }
  });
  if (run.length) runs.push(run);
  for (let r of runs) {
    while (r.length && HONORIFIC.has(r[0].key)) r = r.slice(1);
    if (r.length && r.some(t => !HONORIFIC.has(t.key))) {
      r = r.slice(0, 3);
      const raw = r.map(t => t.raw).join(' ');
      const pretty = isDevanagari(raw) ? raw : raw.replace(/(^|\s)(\S)/g, (m, s, c) => s + c.toUpperCase());
      return { name: pretty, latin: isDevanagari(raw) ? displayLatin(raw) : pretty };
    }
  }
  return null;
}

// ------------------------------------------------------------------ items
function findItems(tokens, skip) {
  const found = [];
  for (let i = 0; i < tokens.length;) {
    if (skip.has(i)) { i++; continue; }
    const ph = PHRASES.find(p => p.keys.every((k, j) => tokens[i + j] && !skip.has(i + j) && tokens[i + j].key === k));
    if (!ph) { i++; continue; }
    if (ph.id === 'dal' && ph.keys.length === 1 && tokens[i + 1] && PUT.has(tokens[i + 1].key)) { i++; continue; }
    const last = found[found.length - 1];
    // "Maggi noodles", "chai patti": one item, not two
    if (last && last.id === ph.id && last.end === i) last.end = i + ph.keys.length;
    else found.push({ id: ph.id, start: i, end: i + ph.keys.length });
    i += ph.keys.length;
  }
  return found;
}

/**
 * A surname said after the first name decides who it is: "Ganesh Kulkarni" is not Ganesh Patil
 * (a new customer), and "Kavita Sharma" may or may not be the Kavita already in the khata (ask,
 * offering a new "Kavita Sharma"). Honorifics with a case ending ("ताईंचा", "जींचे") and
 * "यांनी" are not surnames.
 */
function refineBySurname(match, tokens, cls, numIdx = new Set()) {
  let newGuess = null;
  if (match.results && match.givenIdx >= 0) {
    const run = [match.givenIdx];
    for (let i = match.givenIdx + 1; i < tokens.length && run.length < 3; i++) {
      const t = tokens[i];
      if (numIdx.has(i) || cls[i].kind !== 'word' || NOT_NAME(t.key) || honorificLike(t.key) || t.key.length < 2 || PHRASES.some(ph => ph.keys[0] === t.key)) break;
      run.push(i);
    }
    const extra = run.slice(1).filter(i => !match.used.has(i));
    if (extra.length) {
      const said = prettyName(run.map(i => tokens[i]));
      const maybe = match.results.filter(r => !r.surname || r.used.size > 1);
      if (!maybe.length) match = { best: null, candidates: [], used: new Set() };
      else if (maybe.every(r => r.used.size > 1)) match = { ...match, best: maybe.length === 1 ? maybe[0].customer : null, candidates: maybe.map(r => r.customer) };
      else { match = { best: null, candidates: maybe.map(r => r.customer), used: new Set(run), dist: match.dist }; newGuess = said; }
    }
  }
  return { match, newGuess };
}
const CASE_END = new Set(['', 'n', 'nc', 'nca', 'nce', 'nci', 'ncya', 'ni', 'na', 'ne', 'nna', 'ca', 'ce', 'ci', 'cya', 'la', 'le', 's', 'ko', 'ka', 'ke', 'ki']);
const PRONOUN = new Set(['yani', 'yanca', 'yance', 'yanci', 'yancya', 'yanna', 'yan', 'unhone', 'unka', 'unki', 'unke', 'unko', 'inhone']);
function honorificLike(k) {
  if (HONORIFIC.has(k) || PRONOUN.has(k)) return true;
  for (const h of HONORIFIC) if (h.length >= 2 && k.startsWith(h) && CASE_END.has(k.slice(h.length))) return true;
  return false;
}
function prettyName(toks) {
  const raw = toks.map(t => t.raw).join(' ');
  const name = isDevanagari(raw) ? raw : raw.replace(/(^|\s)(\S)/g, (m, s, c) => s + c.toUpperCase());
  return { name, latin: isDevanagari(raw) ? displayLatin(raw) : name };
}
const itemWord = (t, c) => c.kind === 'word' && !NOT_NAME(t.key) && t.key.length > 1;

/** A run of unknown words that could be an item name ("Hide and Seek"). */
function nameRun(tokens, cls, from, step, taken) {
  const run = [];
  for (let i = from; i >= 0 && i < tokens.length && run.length < 4; i += step) {
    const t = tokens[i];
    if (taken.has(i)) break;
    if (itemWord(t, cls[i])) { run.push(i); continue; }
    const glue = (JOIN.has(t.key) || CONNECT.has(t.key)) && run.length && tokens[i + step] && !taken.has(i + step) && itemWord(tokens[i + step], cls[i + step]);
    if (glue) { run.push(i); continue; }
    break;
  }
  return step < 0 ? run.reverse() : run;
}

/** Items the shop hasn't taught yet, said with a unit: "2 packet Hide and Seek". */
function unknownItems(tokens, cls, groups, taken, customerKnown, knownIdx, stocky = false, eachish = false) {
  const out = [];
  for (const g of groups) {
    // "5 केचप, 10 रुपये के हिसाब से": with a price of one said, a bare count before a word is a quantity too
    const bare = !g.unit && eachish && customerKnown && !g.currency && g.value > 1 && g.value <= 50;
    if (!g.unit && !bare) continue;
    let after = bare ? g.end : g.end + 1;
    if (tokens[after] && tokens[after].key === 'of') after++; // "5 packets of ketchup"
    if (knownIdx.has(after)) continue; // "4 पाकीट पारले जी": the unit already has its item
    let run = nameRun(tokens, cls, after, 1, taken);
    // the name before the quantity: "सुनीता चीनी 2 किलो", or stock talk "पोहा 10 किलो आया"
    if (!run.length && !bare && (customerKnown || stocky)) run = nameRun(tokens, cls, g.start - 1, -1, taken);
    if (!run.length) continue;
    run.forEach(i => taken.add(i));
    const name = prettyName(run.map(i => tokens[i]));
    if (out.some(o => key(o.newItem.name) === key(name.name))) continue; // the same item said again ("हर केचप")
    out.push({ newItem: prettyName(run.map(i => tokens[i])), start: run[0], end: run[run.length - 1] + 1 });
  }
  return out;
}

/** Tie quantities ("4 packet", "do kilo", "6") and "50 ka" to each item. */
function itemLines(tokens, cls, groups, found, eachish = false) {
  const used = new Set();
  const unitAt = i => (tokens[i] ? UNIT_CANON.get(tokens[i].key) || null : null);
  const isCur = i => tokens[i] && (tokens[i].key === '₹' || CURRENCY.has(tokens[i].key));
  const isGen = i => tokens[i] && GENITIVE.has(tokens[i].key);
  const worthBefore = (g, s) => !g.unit && ((g.end === s - 1 && isGen(g.end)) || (g.end === s - 2 && isCur(g.end) && isGen(g.end + 1)));
  const worthAfter = (g, e) => !g.unit && g.start === e && (isGen(g.end) || (isCur(g.end) && isGen(g.end + 1)));
  const lines = [];
  for (const f of found) {
    const line = { ...(f.id ? { id: f.id } : { newItem: f.newItem }), qty: null, unit: null, worth: null, start: f.start };
    const free = groups.filter(g => !used.has(g));
    const unitBefore = x => x.unit && (x.end + 1 === f.start || (x.end + 2 === f.start && tokens[x.end + 1].key === 'of'));
    // "5 पैकेट केचप 10 रुपये का एक": with a price of one said, "5 पैकेट" is the quantity, not "₹10 worth"
    const countBefore = x => unitBefore(x) || (!x.unit && !x.currency && x.end === f.start && x.value <= 50);
    let g = eachish && free.find(countBefore) ? null : free.find(x => worthBefore(x, f.start)) || free.find(x => worthAfter(x, f.end));
    if (g) { line.worth = g.value; used.add(g); lines.push(line); continue; }
    g = free.find(x => (x.unit ? unitBefore(x) : x.end === f.start && !x.currency && x.value <= 50))
      || free.find(x => x.start === f.end && (x.unit || (!x.currency && x.value <= 20)));
    if (g) { line.qty = g.value; line.unit = g.unit ? unitAt(g.end) : null; used.add(g); }
    lines.push(line);
  }
  return { lines: lines.sort((a, b) => a.start - b.start).map(({ start, ...l }) => l), used };
}

/** "पारले जी का भाव 10 रुपये", "आधा किलो चीनी 25 रुपये", "नया सामान पोहा 50 रुपये किलो" */
function priceSetting(tokens, cls, groups, found, taken) {
  if (!groups.length) return null;
  const unitAt = i => (tokens[i] ? UNIT_CANON.get(tokens[i].key) || null : null);
  const cur = groups.filter(g => g.currency && !g.unit);
  const plain = groups.filter(g => !g.unit);
  const pg = (cur.length ? cur : plain.length ? plain : groups).reduce((a, b) => (b.value > a.value ? b : a));
  const qg = groups.find(g => g !== pg && g.unit);
  let unit = qg ? unitAt(qg.end) : null;
  if (!unit) {
    let j = pg.end;
    if (tokens[j] && (tokens[j].key === '₹' || CURRENCY.has(tokens[j].key))) j++;
    unit = unitAt(j) || (pg.unit ? unitAt(pg.end) : null);
  }
  const item = found.length ? { id: found[0].id } : null;
  let newItem = null;
  if (!item) {
    for (let i = 0; i < tokens.length && !newItem; i++) {
      if (taken.has(i) || !itemWord(tokens[i], cls[i])) continue;
      const run = nameRun(tokens, cls, i, 1, taken);
      if (run.length) newItem = prettyName(run.map(x => tokens[x]));
    }
  }
  if (!item && !newItem) return null;
  return { ...(item || { newItem }), price: pg.value, qty: qg ? qg.value : null, unit };
}

// ------------------------------------------------------------------ phone numbers
// Digits as words, the way a number is read out: "नौ आठ सात…", "nine eight…", "नऊ आठ…"
const DIGIT = new Map();
[['zero', 'shunya', 'shoonya', 'sunya', 'शून्य', 'ज़ीरो', 'जीरो', 'सिफ़र', 'oh'], ['one', 'ek', 'एक'], ['two', 'do', 'don', 'दो', 'दोन'],
  ['three', 'teen', 'तीन'], ['four', 'char', 'chaar', 'चार'], ['five', 'paanch', 'panch', 'paach', 'पाँच', 'पांच', 'पाच'],
  ['six', 'chhah', 'chhe', 'cheh', 'saha', 'छह', 'छः', 'सहा'], ['seven', 'saat', 'सात'], ['eight', 'aath', 'आठ'],
  ['nine', 'nau', 'nao', 'नौ', 'नऊ']].forEach((words, d) => words.forEach(w => DIGIT.set(key(w), d)));

/** Every digit said or written, in order: "नौ आठ 76 डबल पाँच" → "987655". */
export function digitsIn(text) {
  const toks = tokenize(text);
  let digits = '', repeat = 1;
  for (const t of toks) {
    const raw = t.raw.replace(/^\+/, '');
    if (/^\d+$/.test(raw)) { digits += raw.repeat(repeat === 1 || raw.length > 1 ? 1 : repeat); repeat = 1; continue; }
    if (DOUBLE.has(t.key)) { repeat = 2; continue; }
    if (TRIPLE.has(t.key)) { repeat = 3; continue; }
    const d = DIGIT.has(t.key) ? DIGIT.get(t.key) : NUM.has(t.key) && NUM.get(t.key) < 10 ? NUM.get(t.key) : null;
    if (d !== null) { digits += String(d).repeat(repeat); repeat = 1; }
  }
  return digits;
}
/** A 10-digit Indian mobile number said or written in the sentence, or null. */
export function phoneIn(text) {
  let digits = digitsIn(text);
  if (digits.length === 12 && digits.startsWith('91')) digits = digits.slice(2);
  if (digits.length === 11 && digits.startsWith('0')) digits = digits.slice(1);
  return /^[6-9]\d{9}$/.test(digits) ? digits : null;
}

// ------------------------------------------------------------------ main parse
/** Parse one plain command: no corrections, one entry. */
function parseSimple(text, customers) {
  const tokens = tokenize(text);
  const cls = classify(tokens, false);
  const keys = tokens.map(t => t.key);
  const has = s => keys.some(k => s.has(k));
  const count = s => keys.filter(k => s.has(k)).length;

  const groups = numberGroups(tokens, cls);
  const numIdx = new Set();
  groups.forEach(g => { for (let i = g.start; i < g.end; i++) numIdx.add(i); });

  // customer: match against tokens that aren't part of a number
  const nameTokens = tokens.map((t, i) => (numIdx.has(i) ? { raw: '', key: '' } : t));
  const bySurname = refineBySurname(matchCustomers(nameTokens, customers), tokens, cls, numIdx);
  let match = bySurname.match;
  const newGuess = bySurname.newGuess;

  // items: known names first, then unknown names said with a unit
  const taken = new Set([...numIdx, ...(match.used || [])]);
  const known = findItems(tokens, taken);
  const knownIdx = new Set();
  known.forEach(f => { for (let i = f.start; i < f.end; i++) { taken.add(i); knownIdx.add(i); } });
  // "नया सामान पोहा 10 किलो आया" is new stock arriving, not a price
  const arrivalOnly = has(ARRIVEW) && !has(PRICE) && !cls.some(c => c.kind === 'cur');
  const priceWords = has(PRICE) || (has(NEWW) && has(ITEMW) && !arrivalOnly) || has(SALE);
  // ("सामान" and "add" also count as credit words, but not in stock talk)
  const creditWord = keys.some(k => CREDIT.has(k) && !ITEMW.has(k) && k !== key('add'));
  const stocky = (has(ARRIVEW) || has(STOCKW) || has(STOCK_OUT) || has(LEFTW)) && !creditWord && !has(PAYMENT) && !has(GIVE) && !has(TAKE);
  const personish = !!(match.best || match.candidates.length > 1 || has(DATIVE) || has(AGENT));
  const hisabSe = keys.some((k, i) => (k === 'hisab' || k === 'hisob') && keys[i + 1] === 'se');
  const eachish = has(EACH) || hisabSe || (has(PRICE) && personish) || (groups.length > 2 && groups.some(g => g.value === 1 && !g.currency));
  const fresh = priceWords && !personish ? [] : unknownItems(tokens, cls, groups, taken, !!(match.best || match.candidates.length > 1), knownIdx, stocky, eachish);
  const { lines, used: qtyGroups } = itemLines(tokens, cls, groups, known.concat(fresh), eachish);
  const items = [...new Set(known.map(f => f.id))];

  const freeG = groups.filter(g => !qtyGroups.has(g));
  // "5 पैकेट केचप, एक केचप 10 रुपये का": the lone "एक" is "one of them", and 10 is its price
  const oneG = freeG.length > 1 ? freeG.find(g => g.value === 1 && !g.currency) : null; // "एक केचप", "एक पैकेट"
  const amountGroup = pickAmount(oneG ? freeG.filter(g => g !== oneG) : freeG);
  const amount = amountGroup ? amountGroup.value : null;
  const eachSaid = has(EACH) || hisabSe || !!oneG || (has(PRICE) && personish);
  const unitLines = lines.filter(l => l.qty !== null && !l.worth);
  const eachLine = eachSaid && amountGroup && !has(TOTALW) && unitLines.length === 1 ? unitLines[0] : null;
  const newName = match.candidates.length ? null : extractNewName(tokens, cls, taken);

  // intent
  let credit = 3 * count(CREDIT), payment = 3 * count(PAYMENT);
  const give = has(GIVE), take = has(TAKE);
  // "I gave Vikas 150" / "maine diya": the shopkeeper gave, so it's credit
  if (give) { if (has(DATIVE) || has(ME) || lines.some(l => l.qty !== null && !l.worth)) credit += 2; else payment += 2; }
  if (!lines.length && has(ARRIVED)) payment += 3;
  if (keys.some((k, i) => REDUCE.has(k) || (k === 'kam' && /^kar|^kij/.test(keys[i + 1] || '')))) payment += 4;
  if (has(UPI_APP) && (match.best || match.candidates.length > 1)) payment += 2; // "Mohan ji ne GPay kiya 500"
  if (take) credit += 2;
  if (has(AGENT) && give) payment += 1;
  // "credit"/"udhaar" mentioned alongside "jama" -> "jama" wins only if stronger
  const takeBack = keys.some((k, i) => (k === key('wapas') || k === key('vapas') || k === key('वापस')) && TAKE_BACK.has(keys[i + 1] || ''));
  const undo = (has(UNDO) || takeBack) && amount === null;
  const remind = has(REMIND);
  const question = has(QUESTION);
  const strongQ = keys.some(k => QUESTION.has(k) && !WEAKQ.has(k));
  const personSaid = !!(match.best || match.candidates.length > 1 || newName);
  const fullPay = amount === null && personSaid && !lines.length &&
    (has(CLEARW) || (has(FULL) && (has(PAYMENT) || has(GIVE) || (!lines.length && has(ARRIVED)))));
  const summary = has(SUMMARY);
  const customer = match.best;

  const qtyLines = lines.filter(l => l.qty !== null || l.worth);
  const kamKar = keys.some((k, i) => (k === key('kam') || k === key('kami')) && /^kar|^kij/.test(keys[i + 1] || ''));
  const strongQ0 = keys.some(k => QUESTION.has(k) && !WEAKQ.has(k));
  const invOk = !customer && match.candidates.length < 2 && !newName && !has(CASH) && !has(PRICE) && !has(UPI_APP) && !has(PRAPT);
  const stockOut = invOk && !strongQ0 && qtyLines.length > 0 && (has(STOCK_OUT) || kamKar);
  const setAmt = amount !== null ? amount : groups.some(g => g.value === 0) ? 0 : null; // "स्टॉक 0 कर दो"
  const stockSet = invOk && !has(QUESTION) && !stockOut && !kamKar && !has(ARRIVEW) && (has(STOCKW) || has(LEFTW)) && known.length > 0 &&
    (qtyLines.length > 0 || (setAmt !== null && known.length === 1));
  const stockZero = invOk && !has(QUESTION) && known.length > 0 && !qtyLines.length && amount === null && has(KHATAM) && !has(SOON);
  let stockLines = null;
  let intent = 'unknown', explicit = false, mode, price = null, phone = null, langTo = null;
  const noPerson = !customer && match.candidates.length < 2;
  const person = customer || match.candidates.length > 1 || newName;
  const langHit = Object.keys(LANG_WORDS).find(l => has(LANG_WORDS[l]));
  const opens = has(OPENW) || has(LISTW);
  const words = keys.filter(k => k && !FILLER.has(k) && !STOP.has(k) && !GENITIVE.has(k)).length;
  let pageTo = null;
  if (!groups.length && !has(PAYMENT) && !has(REMIND)) {
    if ((customer || match.candidates.length > 1) && opens && (has(KHATAW) || words <= 2) && !lines.length) pageTo = 'customer';
    else if (noPerson && !known.length) {
      const pg = ['settings', 'profile', 'orders', 'inventory', 'dues', 'home'].find(k => has(PAGEW[k]));
      if (pg && (opens || words <= 1) && !(pg === 'dues' && !opens)) pageTo = pg;
      else if (!pg && opens && has(SHOPW)) pageTo = 'profile';
    }
  }
  // Any "<name> ka number …" is about the phone, never an amount; a short number is asked again.
  if (has(PHONEW) && person) { intent = 'set_phone'; explicit = true; phone = phoneIn(text); }
  else if (langHit && noPerson && !groups.length && (has(SPEAKW) || tokens.length <= 2)) { intent = 'set_lang'; explicit = true; langTo = langHit; }
  else if (has(COUNTERW) && noPerson && !groups.length) { intent = 'counter'; explicit = true; mode = has(OFFW) ? 'off' : 'on'; }
  else if (has(MUNIMW) && !groups.length && keys.every(k => !k || MUNIMW.has(k) || MUNIM_FILL.has(k) || ONW.has(k) || OFFW.has(k))) { intent = 'munim'; explicit = true; mode = has(OFFW) ? 'off' : 'on'; }
  // a screen by name: "स्टॉक दिखाओ", "दुकान की प्रोफ़ाइल खोलो", "सुनीता का खाता खोलो"
  else if (pageTo && !stockOut) { intent = pageTo === 'customer' ? 'check_balance' : 'open_page'; explicit = true; if (pageTo !== 'customer') mode = pageTo; }
  // Inventory without a sale: take stock out, set the count, or mark an item finished. Never with a person in the sentence.
  else if (stockOut) { intent = 'stock_out'; explicit = true; }
  else if (stockSet) {
    intent = 'stock_set'; explicit = true;
    // "पारले जी 30 और मैगी 20 बचे हैं": the one item without its own number takes the leftover number
    const withQty = new Set(qtyLines.map(l => l.id));
    const lacking = [...new Set(known.map(f => f.id))].filter(id => !withQty.has(id));
    stockLines = qtyLines.concat(setAmt !== null && lacking.length === 1 ? [{ id: lacking[0], qty: setAmt, unit: null }] : []);
  }
  else if (stockZero) { intent = 'stock_set'; explicit = true; stockLines = [...new Set(known.map(f => f.id))].map(id => ({ id, qty: 0, unit: null })); }
  else if (remind && amount === null && (customer || match.candidates.length > 1)) { intent = 'remind_one'; explicit = true; }
  else if (undo) { intent = 'undo'; explicit = true; }
  else if (remind && amount === null) { intent = 'send_reminders'; explicit = true; }
  else if (priceWords && noPerson && (price = priceSetting(tokens, cls, groups, known, taken))) { intent = 'set_price'; explicit = true; }
  else if (has(PRICE) && noPerson && !groups.length && known.length) { intent = 'ask_price'; explicit = true; price = { id: known[0].id }; }
  else if (noPerson && lines.some(l => l.qty !== null || l.worth) && has(STOCK_IN) && !has(QUESTION) && !has(CASH)) { intent = 'stock_in'; explicit = true; }
  else if (noPerson && lines.length && has(CASH)) { intent = 'cash_sale'; explicit = true; }
  else if (noPerson && has(SALE)) {
    intent = 'sales_trend'; explicit = true;
    mode = { period: has(MONTH) ? 'month' : has(DAY) ? 'day' : 'week', least: has(LEAST) };
  }
  else if (noPerson && amount === null && has(STOCKQ)) { intent = 'stock_query'; explicit = true; if (known.length) price = { id: known[0].id }; }
  else if (amount !== null && !customer && match.candidates.length < 2 && (has(PRAPT) || (has(UPI_APP) && has(PAYMENT)))) {
    intent = 'upi_received'; explicit = true;
  }
  else if (fullPay) { intent = 'add_payment'; explicit = true; mode = 'full'; }
  else if (amount === null && has(SUPER) && !customer && match.candidates.length < 2) {
    intent = 'top_due'; explicit = true; mode = has(OLDEST) ? 'oldest' : 'most';
  }
  else if (amount === null && ((question && (strongQ || customer || match.candidates.length > 1 || summary)) || (summary && !customer && !match.candidates.length))) {
    if (customer || match.candidates.length > 1) intent = 'check_balance';
    else if (newName && !summary) intent = 'check_balance';
    else intent = 'daily_summary';
    explicit = true;
  } else if (credit > 0 || payment > 0 || lines.length || (amount !== null && (customer || match.candidates.length > 1 || newName ||
      amountGroup.digit || amountGroup.currency || amount >= 10))) {
    // Items handed to a customer with no verb ("Sunita ko 4 Parle G") are credit.
    intent = payment > credit ? 'add_payment' : 'add_credit';
    explicit = credit > 0 || payment > 0;
  } else if (customer || match.candidates.length > 1) {
    intent = 'check_balance';
  }

  let confidence = 0.3;
  if (explicit) confidence += 0.3;
  if (amount !== null) confidence += amountGroup.digit || amountGroup.currency || amountGroup.end - amountGroup.start > 1 ? 0.2 : 0.15;
  if (customer) confidence += match.dist === 0 ? 0.2 : 0.1;
  else if (newName) confidence += 0.05;
  if (intent === 'unknown') confidence = Math.min(confidence, 0.3);

  const out = {
    intent,
    amount,
    customer: customer || null,
    candidates: customer ? [] : match.candidates,
    newName: customer || match.candidates.length || ['top_due', 'upi_received', 'set_price', 'ask_price', 'stock_in', 'stock_out', 'stock_set', 'cash_sale', 'sales_trend', 'stock_query', 'set_lang', 'counter', 'munim', 'open_page'].includes(intent) ? null : newName,
    items,
    lines,
    confidence: Math.min(1, Math.round(confidence * 100) / 100),
    explicit,
    fixes: [],
    transcript: String(text || '').trim()
  };
  if (stockLines) out.lines = stockLines;
  // the number was the price of one: the bill is quantity × price (5 × ₹10 = ₹50), not ₹10
  const perUnit = eachLine && ['add_credit', 'cash_sale'].includes(intent);
  if (perUnit) { eachLine.each = amount; out.amount = null; }
  if (mode) out.mode = mode;
  if (newGuess && !customer && match.candidates.length) out.newGuess = newGuess;
  if (price) out.price = price;
  if (phone) out.phone = phone;
  if (mode === 'full') { delete out.mode; out.full = true; }
  if (langTo) out.lang = langTo;
  // How it decided, for the "कैसे समझा?" panel: the words behind each part.
  const said = idx => idx.map(i => tokens[i].raw).join(' ');
  const hits = set => tokens.filter(t => set.has(t.key)).map(t => t.raw);
  const used = match.used ? [...match.used].sort((a, b) => a - b) : [];
  out.trace = {
    name: customer || match.candidates.length > 1
      ? { said: said(used), keys: used.map(i => tokens[i].key), how: (match.dist || 0) === 0 ? 'exact' : 'close', two: !customer }
      : out.newName ? { said: out.newName.name, keys: [], how: 'new' } : null,
    numbers: groups.map(g => ({
      said: tokens.slice(g.start, g.end).map(t => t.raw).join(' ') + (g.unit && tokens[g.end] ? ' ' + tokens[g.end].raw : ''),
      value: g.value,
      role: g === amountGroup ? (perUnit ? 'each' : 'amount') : qtyGroups.has(g) || g.unit ? 'qty' : 'other'
    })),
    signals: {
      credit: hits(CREDIT).concat(take ? hits(TAKE) : []).concat(give && (has(DATIVE) || has(ME)) ? hits(GIVE) : []),
      payment: hits(PAYMENT).concat(give && !(has(DATIVE) || has(ME)) ? hits(GIVE) : []).concat(!lines.length ? hits(ARRIVED) : [])
        .concat(hits(REDUCE)).concat(has(UPI_APP) && (match.best || match.candidates.length > 1) ? hits(UPI_APP) : []),
      items: lines.length > 0
    },
    items: known.concat(fresh).map(f => ({ said: tokens.slice(f.start, f.end).map(t => t.raw).join(' '), id: f.id || null }))
  };
  // With no verb, "Vikas ne 300" leans to payment and "Fatima ka 80" to credit.
  // Used only inside a multi-entry sentence, where the clause is short.
  if (has(AGENT)) out.hint = 'add_payment';
  else if (has(GENITIVE) || has(DATIVE)) out.hint = 'add_credit';
  return out;
}

const ENTRY = new Set(['add_credit', 'add_payment']);
const hasPerson = p => !!(p.customer || p.candidates.length > 1 || p.newName);
const samePerson = (a, b) => (a.customer && b.customer ? a.customer.id === b.customer.id
  : a.newName && b.newName ? key(a.newName.latin) === key(b.newName.latin)
  : a.candidates.length > 1 && b.candidates.length > 1 ? a.candidates[0].id === b.candidates[0].id : false);

/**
 * Handle a correction said mid-sentence: "Sunita ka 240... nahi nahi, 250",
 * "Sunita nahi, Asha tai ka 300", "udhaar nahi, jama". What comes after the
 * last "nahi" replaces what it names (amount, person, credit/payment, items);
 * everything else is kept from before it.
 */
function parseCorrected(text, customers) {
  const tokens = tokenize(text);
  // last run of correction words that has something on both sides
  let end = -1;
  for (let i = tokens.length - 2; i > 0; i--) if (CORRECTION.has(tokens[i].key)) { end = i; break; }
  if (end < 0) return parseSimple(text, customers);
  let start = end;
  while (start > 0 && (CORRECTION.has(tokens[start - 1].key) || FILLER.has(tokens[start - 1].key))) start--;
  if (start === 0) return parseSimple(text, customers);
  const join = arr => arr.map(t => t.raw).join(' ');
  const A = parseCorrected(join(tokens.slice(0, start)), customers);
  const B = parseSimple(join(tokens.slice(end + 1)), customers);
  const bEntry = B.explicit && ENTRY.has(B.intent);
  if (!(B.amount !== null || hasPerson(B) || bEntry || B.lines.length)) return parseSimple(text, customers);

  const amount = B.amount !== null ? B.amount : A.amount;
  const who = hasPerson(B) ? B : A;
  const items = B.items.length ? B.items : A.items;
  const lines = B.lines.length ? B.lines : A.lines;
  const pick = [B, A].find(x => x.explicit);
  let intent = pick ? pick.intent : amount !== null ? 'add_credit' : B.intent !== 'unknown' ? B.intent : A.intent;
  if (amount !== null && !ENTRY.has(intent) && intent !== 'undo') intent = A.explicit && ENTRY.has(A.intent) ? A.intent : 'add_credit';

  const fixes = A.fixes.filter(f => !(f.what === 'amount' && B.amount !== null) && !(f.what === 'person' && hasPerson(B)));
  if (A.amount !== null && B.amount !== null && A.amount !== B.amount) fixes.push({ what: 'amount', from: A.amount });
  if (hasPerson(A) && hasPerson(B) && !samePerson(A, B)) fixes.push({ what: 'person', from: A.customer || A.newName || A.candidates[0] });
  if (A.explicit && bEntry && ENTRY.has(A.intent) && A.intent !== B.intent) fixes.push({ what: 'type', from: A.intent });

  let confidence = 0.3 + (pick ? 0.3 : 0) + (amount !== null ? 0.2 : 0) + (who.customer ? 0.2 : who.newName ? 0.05 : 0);
  if (intent === 'unknown') confidence = Math.min(confidence, 0.3);
  return {
    intent,
    amount,
    customer: who.customer,
    candidates: who.candidates,
    newName: who.newName,
    items,
    lines,
    confidence: Math.min(1, Math.round(confidence * 100) / 100),
    explicit: !!pick,
    fixes,
    hint: B.hint || A.hint,
    trace: {
      name: (hasPerson(B) ? B.trace.name : A.trace.name),
      numbers: A.trace.numbers.map(n => (n.role === 'amount' && B.amount !== null ? { ...n, role: 'replaced' } : n)).concat(B.trace.numbers),
      signals: {
        credit: A.trace.signals.credit.concat(B.trace.signals.credit),
        payment: A.trace.signals.payment.concat(B.trace.signals.payment),
        items: A.trace.signals.items || B.trace.signals.items
      },
      items: B.trace.items.length ? B.trace.items : A.trace.items,
      corrected: true
    },
    transcript: String(text || '').trim()
  };
}

/**
 * Split one breath into several entries:
 * "Sunita ka 240 udhaar, Ramesh Soni ne 500 diye, aur Fatima ka 80".
 * Splits at commas and at "aur / and / phir", then glues back any piece that
 * names no person ("aata aur tel", "two hundred and forty", "nahi nahi, 250").
 * Returns null unless every piece is a complete entry.
 */
function splitEntries(text, customers) {
  const clean = String(text || '').replace(/(\d)[,.](?=\d)/g, (m, d) => (m[1] === '.' ? m : d));
  const pieces = [];
  for (const part of clean.split(/[,;।\n]|\.(?!\d)/)) {
    let cur = [];
    for (const t of tokenize(part)) {
      if (CONNECT.has(t.key) && cur.length) { pieces.push(cur); cur = []; }
      cur.push(t);
    }
    if (cur.length) pieces.push(cur);
  }
  if (pieces.length < 2) return null;
  const firstReal = toks => toks.find(t => !CONNECT.has(t.key) && !FILLER.has(t.key));
  const groups = [];
  for (const toks of pieces) {
    const prev = groups[groups.length - 1];
    const head = firstReal(toks);
    const startsFix = head && CORRECTION.has(head.key);
    const prevEndsFix = prev && CORRECTION.has(prev[prev.length - 1].key);
    const sp = parseSimple(toks.map(t => t.raw).join(' '), customers);
    // "…5 पैकेट केचप लिया, एक केचप 10 रुपये का": "केचप" again is the item, not a new customer
    const onlyNew = sp.newName && !sp.customer && sp.candidates.length < 2;
    // words that were an item (not a person) earlier in the sentence
    const seen = new Set(groups.flatMap(g => parseSimple(g.map(t => t.raw).join(' '), customers).lines)
      .filter(l => l.newItem).flatMap(l => l.newItem.name.split(/\s+/).map(w => key(w))));
    const itemAgain = onlyNew && (toks.some(t => EACH.has(t.key) || PRICE.has(t.key)) || sp.newName.name.split(/\s+/).some(w => seen.has(key(w))));
    const person = hasPerson(sp) && !itemAgain;
    if (!prev || (person && !startsFix && !prevEndsFix)) groups.push(toks.slice());
    else prev.push(...toks);
  }
  if (groups.length < 2) return null;
  const entries = [];
  for (const g of groups) {
    const body = g[0] && CONNECT.has(g[0].key) ? g.slice(1) : g;
    const p = parseCorrected(body.map(t => t.raw).join(' '), customers);
    if (!ENTRY.has(p.intent) || (p.amount === null && !p.lines.length) || !hasPerson(p)) return null;
    // A clause with no verb: "aur Vikas ne 300" is paid, "aur Fatima ka 80" is
    // credit, and anything else carries on the verb of the clause before it.
    if (!p.explicit) p.intent = p.hint || (entries.length ? entries[entries.length - 1].intent : p.intent);
    entries.push(p);
  }
  return entries;
}

/**
 * Parse one command: one entry, several entries ("multi"), or a question.
 * @returns {{intent, amount, customer, candidates, newName, items, confidence, transcript, explicit, fixes, entries?, mode?}}
 */
export function parseCommand(text, customers) {
  const entries = splitEntries(text, customers);
  if (entries) {
    return {
      intent: 'multi', entries,
      amount: null, customer: null, candidates: [], newName: null, items: [], lines: [], fixes: [],
      confidence: Math.min(...entries.map(e => e.confidence)),
      explicit: true,
      transcript: String(text || '').trim()
    };
  }
  return parseCorrected(text, customers);
}

/** Pick the best parse among recogniser alternatives (N-best list). */
export function parseBest(alternatives, customers) {
  const rank = { open_page: 2, multi: 4, set_phone: 3, remind_one: 3, set_lang: 2, counter: 2, munim: 2, upi_received: 3, set_price: 2, ask_price: 2, stock_in: 3, stock_out: 3, stock_set: 3, cash_sale: 3, sales_trend: 2, stock_query: 2, add_credit: 3, add_payment: 3, check_balance: 2, daily_summary: 2, top_due: 2, send_reminders: 2, undo: 2, unknown: 0 };
  let best = null, bestScore = -1, bestIdx = 0;
  const heard = [];
  alternatives.filter(Boolean).forEach((t, i) => {
    const p = parseCommand(t, customers);
    const complete = (p.intent === 'add_credit' || p.intent === 'add_payment') ? (p.amount !== null || p.lines.length > 0) + !!(p.customer || p.newName)
      : p.intent === 'multi' ? 2 * p.entries.length : 0;
    const score = rank[p.intent] + complete * 0.5 + p.confidence - i * 0.05;
    heard.push({ text: t, intent: p.intent, score: Math.round(score * 100) / 100 });
    if (score > bestScore) { best = p; bestScore = score; bestIdx = i; }
  });
  if (best) { best.heard = heard; best.picked = bestIdx; }
  return best || parseCommand('', customers);
}

/**
 * The wake word in a sentence heard while hands-free: "मुनीम जी, सुनीता 200 उधार".
 * Returns null when it isn't there, else { rest } with whatever came after it ('' when only the name was said).
 */
const WAKE = /(?:^|[\s,.!?।])(?:मुन[ीि]म|munee?m|munim|moonee?m)(?:\s*(?:जी|ji|jee|g)\b|\s*जी)?/iu;
export function wakeSplit(text) {
  const t = String(text || '');
  const m = WAKE.exec(' ' + t);
  if (!m) return null;
  const rest = (' ' + t).slice(m.index + m[0].length).replace(/^[\s,.!?।:-]+/u, '').trim();
  return { rest };
}

// ------------------------------------------------------------------ short replies
/** "haan" / "nahi" -> 'yes' | 'no' | null. "No" wins when both appear ("sahi nahi"). */
export function parseYesNo(text) {
  const keys = tokenize(text).map(t => t.key);
  if (keys.some(k => NO.has(k))) return 'no';
  if (keys.some(k => YES.has(k))) return 'yes';
  return null;
}

/** Amount on its own ("do sau chalis", "₹240", "240"). Ambiguous words allowed. */
export function parseAmount(text) {
  const tokens = tokenize(text);
  const g = pickAmount(numberGroups(tokens, classify(tokens, true)));
  return g ? g.value : null;
}

/** "baad mein" / "later" when asked whose payment it was. */
export function parseLater(text) {
  return tokenize(text).some(t => LATER.has(t.key));
}

/** Choice among numbered options: "do" -> 1, "pehla" -> 0, or a name that fits one option. */
export function parseChoice(text, options) {
  const tokens = tokenize(text);
  const keys = tokens.map(t => t.key);
  if (options && options.length) {
    // Score each option by the words that set it apart ("दूधवाले", "सोनी"),
    // ignoring the given name they share.
    const parts = options.map(customerTokens);
    const shared = parts.map(p => p.given[0]);
    const scores = parts.map(p => {
      const own = p.core.concat(p.extra).filter(k => !shared.includes(k));
      return own.filter(nk => tokens.some(t => tokenMatches(t.key, nk) !== Infinity)).length;
    });
    const max = Math.max(...scores);
    if (max > 0 && scores.filter(s => s === max).length === 1) return scores.indexOf(max);
  }
  for (let i = 0; i < ORDINAL.length; i++) if (keys.some(k => ORDINAL[i].has(k))) return i;
  if (parseYesNo(text) === 'no') return -1;
  return null;
}

/** A name on its own: existing customer(s) or a new name. */
export function parseName(text, customers) {
  const tokens = tokenize(text);
  const cls = classify(tokens, false);
  const { match: m, newGuess } = refineBySurname(matchCustomers(tokens, customers), tokens, cls);
  if (m.best) return { customer: m.best, candidates: [] };
  if (m.candidates.length) return { customer: null, candidates: m.candidates, newGuess };
  return { customer: null, candidates: [], newName: extractNewName(tokens, cls, new Set()) };
}

// ------------------------------------------------------------------ getting started by voice (मुनीम जी asks, one field at a time)
const ROLE_SHOP = set(['dukandar', 'दुकानदार', 'दुकानदारी', 'dukaandar', 'dukan', 'dukaan', 'दुकान', 'दुकानवाला', 'दुकानवाले', 'dukanwala', 'shop', 'shopkeeper',
  'owner', 'malik', 'मालिक', 'मालक', 'vyapari', 'व्यापारी', 'seller', 'kirana', 'किराना', 'किराणा', 'retailer', 'store', 'दुकानाचा', 'दुकानदाराचा']);
const ROLE_CUST = set(['grahak', 'ग्राहक', 'customer', 'कस्टमर', 'costumer', 'गिऱ्हाईक', 'गिर्हाईक', 'girhaik', 'kharidar', 'खरीदार', 'buyer', 'gahak', 'गाहक']);
const ACC_NEW = set(['new', 'naya', 'नया', 'नई', 'nayi', 'नए', 'pehli', 'पहली', 'first', 'register', 'रजिस्टर', 'nava', 'नवा', 'नवीन', 'navin', 'navi', 'नवी',
  'pahilyanda', 'पहिल्यांदा', 'banana', 'बनाना', 'banao', 'बनाओ', 'create', 'activate', 'code', 'कोड', 'signup', 'sign']);
const ACC_HAVE = set(['login', 'लॉगिन', 'लोगिन', 'purana', 'पुराना', 'pehle', 'पहले', 'already', 'existing', 'aadhi', 'आधी', 'आधीच', 'aadhich', 'bana', 'बना', 'बनाया', 'hai', 'है']);
const NAME_FILL = set(['mera', 'मेरा', 'meri', 'मेरी', 'naam', 'नाम', 'name', 'my', 'is', 'hai', 'है', 'majha', 'माझं', 'माझे', 'माझा', 'माझी', 'naav', 'नाव', 'i', 'am',
  'main', 'मैं', 'mai', 'हूँ', 'हूं', 'hun', 'hoon', 'hu', 'mi', 'मी', 'aahe', 'आहे', 'ka', 'का', 'ki', 'की', 'che', 'चे', 'chi', 'ची', 'cha', 'चा', 'dukan', 'दुकान',
  'दुकानाचे', 'दुकानाचं', 'shop', 'the', 'its', "it's", 'ji', 'जी', 'okay', 'ok', 'ठीक', 'हाँ', 'हां', 'haan', 'हो', 'ho', 'to', 'तो', 'aur', 'और', 'called', 'of']);
/** "मराठी", "English please", "हिंदी में" → 'mr' | 'en' | 'hi' | null */
export function langFromReply(text) {
  const keys = tokenize(text).map(t => t.key);
  const hit = ['mr', 'en', 'hi'].filter(l => keys.some(k => LANG_WORDS[l].has(k)));
  return hit.length === 1 ? hit[0] : null;
}
/** "मैं दुकानदार हूँ" → 'shop', "ग्राहक" → 'customer', unclear or both → null */
export function roleFromReply(text) {
  const keys = tokenize(text).map(t => t.key);
  const shop = keys.some(k => ROLE_SHOP.has(k)), cust = keys.some(k => ROLE_CUST.has(k));
  return shop === cust ? null : shop ? 'shop' : 'customer';
}
/** "पहले से है" / "हाँ" → 'have'; "नया", "पहली बार", "नहीं" → 'new'; else null */
export function accountReply(text) {
  const keys = tokenize(text).map(t => t.key);
  if (keys.some(k => ACC_NEW.has(k))) return 'new';
  const yn = parseYesNo(text);
  if (yn === 'no') return 'new';
  if (yn === 'yes' || keys.some(k => ACC_HAVE.has(k))) return 'have';
  return null;
}
/** A name said on its own: "मेरा नाम रवि पाटील है" → "रवि पाटील", "my name is Ravi" → "Ravi". */
export function nameFromReply(text) {
  const words = String(text || '').replace(/[.,!?।"“”]/g, ' ').split(/\s+/).filter(Boolean);
  const fill = w => NAME_FILL.has(key(w));
  let a = 0, b = words.length;
  while (a < b && fill(words[a])) a++;
  while (b > a && fill(words[b - 1])) b--;
  // "नाम रवि है": the name sits after the last "नाम/name/नाव" if one is inside
  const mid = words.slice(a, b);
  const at = mid.map(w => key(w)).lastIndexOf(key('नाम'));
  const out = (at >= 0 ? mid.slice(at + 1) : mid).filter((w, i, arr) => !(i === arr.length - 1 && fill(w)));
  return out.map(w => (/^[a-z]/.test(w) ? w[0].toUpperCase() + w.slice(1) : w)).join(' ').trim().slice(0, 80);
}

// ------------------------------------------------------------------ "by when I'll pay": a date from the words
const WEEKDAY = [['ravivar', 'रविवार', 'sunday', 'itvar', 'इतवार'], ['somvar', 'सोमवार', 'monday'], ['mangalvar', 'मंगलवार', 'मंगळवार', 'tuesday'],
  ['budhvar', 'बुधवार', 'wednesday'], ['guruvar', 'गुरुवार', 'brihaspativar', 'बृहस्पतिवार', 'thursday'], ['shukravar', 'शुक्रवार', 'friday'],
  ['shanivar', 'शनिवार', 'saturday']].map(set);
const TOMORROW = set(['kal', 'कल', 'tomorrow', 'udya', 'उद्या']);
const DAY_AFTER = set(['parson', 'परसों', 'parso', 'परसो', 'parva', 'परवा', 'परवा']);
const TODAY = set(['aaj', 'आज', 'today', 'आजच']);
const DAYW = set(['din', 'दिन', 'दिनों', 'days', 'day', 'diwas', 'दिवस', 'दिवसांत', 'दिवसात', 'दिवसांनी']);
const WEEKW = set(['hafta', 'हफ़्ता', 'हफ्ता', 'hafte', 'हफ़्ते', 'हफ्ते', 'week', 'weeks', 'saptah', 'सप्ताह', 'आठवडा', 'आठवड्यात', 'आठवड्याने', 'आठवड्यानंतर']);
const MONTHW = set(['mahina', 'महीना', 'mahine', 'महीने', 'month', 'months', 'महिना', 'महिन्यात', 'महिन्याने']);
const DATEW = set(['tarikh', 'तारीख', 'तारीख़', 'तारीखको', 'तारखेला', 'तारखेपर्यंत', 'तारीखेला', 'date']);
const isoDay = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
/** A number said just before token i (digits or a word up to 31), with its index, or null. */
function numNear(toks, i) {
  for (let j = i - 1; j >= Math.max(0, i - 2); j--) {
    const raw = toks[j].raw, k = toks[j].key;
    if (/^\d+$/.test(raw)) return { v: Number(raw), at: j };
    if (NUM.has(k) && NUM.get(k) <= 31) return { v: NUM.get(k), at: j };
  }
  return null;
}
/** Where the date is said: "20 तारीख तक", "शुक्रवार तक", "एक हफ़्ते में", "3 दिन में", "कल", "next month"
 *  → { date: 'YYYY-MM-DD', used: [token indexes] } counted from `now`, or null. */
function datePhrase(text, now) {
  const toks = tokenize(text), keys = toks.map(t => t.key);
  const day = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const plus = n => { const d = new Date(day); d.setDate(d.getDate() + n); return isoDay(d); };
  const di = keys.findIndex(k => DATEW.has(k));
  if (di >= 0) {
    let n = numNear(toks, di);
    if (!n && toks[di + 1] && /^\d+$/.test(toks[di + 1].raw)) n = { v: Number(toks[di + 1].raw), at: di + 1 };
    if (n && n.v >= 1 && n.v <= 31) {
      let d = new Date(day.getFullYear(), day.getMonth(), n.v);
      if (d < day || d.getDate() !== n.v) d = new Date(day.getFullYear(), day.getMonth() + 1, n.v);
      return { date: isoDay(d), used: [di, n.at], toks };
    }
  }
  for (let i = 0; i < keys.length; i++) {
    const k = keys[i], per = DAYW.has(k) ? 1 : WEEKW.has(k) ? 7 : MONTHW.has(k) ? 30 : 0;
    if (!per) continue;
    const n = numNear(toks, i), v = n ? n.v : 1;
    if (v >= 1 && v * per <= 90) return { date: plus(v * per), used: n ? [i, n.at] : [i], toks };
  }
  const wd = WEEKDAY.findIndex(w => keys.some(k => w.has(k)));
  if (wd >= 0) { let n = (wd - day.getDay() + 7) % 7; if (n === 0) n = 7; return { date: plus(n), used: [keys.findIndex(k => WEEKDAY[wd].has(k))], toks }; }
  for (const [words, n] of [[DAY_AFTER, 2], [TOMORROW, 1], [TODAY, 0]]) {
    const i = keys.findIndex(k => words.has(k));
    if (i >= 0) return { date: plus(n), used: [i], toks };
  }
  return null;
}
/** "20 तारीख तक", "शुक्रवार तक", "एक हफ़्ते में", "कल", "3 दिन में" → 'YYYY-MM-DD' (from `now`), or null. */
export function dateFromReply(text, now = new Date()) { const r = datePhrase(text, now); return r ? r.date : null; }
/** The money in a promise ("20 तारीख तक 500 रुपये दूँगा" → 500), never the date's number; null if no amount is said. */
export function promiseAmount(text, now = new Date()) {
  const r = datePhrase(text, now), toks = r ? r.toks : tokenize(text);
  const rest = toks.filter((t, i) => !(r && r.used.includes(i))).map(t => t.raw).join(' ');
  if (!rest.trim()) return null;
  const hasNum = /\d/.test(rest) || tokenize(rest).some(t => NUM.has(t.key) || MULT.has(t.key));
  if (!hasNum) return null; // "20 तारीख तक दूँगा": the 20 is the date, already taken out
  const a = parseAmount(rest);
  return a && a > 0 ? a : null;
}

export { translit, key };

setCatalog();
