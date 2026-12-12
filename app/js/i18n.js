// UI text and spoken replies for Hindi, Marathi and English (Hinglish speakers
// usually pick English or Hindi). Replies always repeat name, amount and type
// so a misheard entry is caught before it's saved.

import { ITEMS } from './data.js';

export const LANGS = {
  hi: { label: 'हिंदी', speech: 'hi-IN', voice: ['hi-IN'], hint: 'हिंदी और हिंग्लिश' },
  mr: { label: 'मराठी', speech: 'mr-IN', voice: ['mr-IN', 'hi-IN'], hint: 'मराठी' },
  en: { label: 'English', speech: 'en-IN', voice: ['en-IN', 'en-GB', 'en-US'], hint: 'English & Hinglish' }
};

export const money = n => '₹' + new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 }).format(Math.abs(n));

const joinList = (arr, and) => arr.length <= 1 ? arr.join('') : arr.slice(0, -1).join(', ') + and + arr[arr.length - 1];

const MONTHS = {
  hi: ['जन', 'फ़र', 'मार्च', 'अप्रै', 'मई', 'जून', 'जुला', 'अग', 'सित', 'अक्टू', 'नवं', 'दिसं'],
  mr: ['जाने', 'फेब्रु', 'मार्च', 'एप्रि', 'मे', 'जून', 'जुलै', 'ऑग', 'सप्टें', 'ऑक्टो', 'नोव्हें', 'डिसें'],
  en: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
};

const T = {
  hi: {
    appName: 'बोलो खाता', tagline: 'बोलिए, खाते में लिख जाएगा',
    chooseLang: 'अपनी भाषा चुनें', chooseLangSub: 'बाद में सेटिंग में बदल सकते हैं', soon: 'जल्द आ रहा है',
    todayCredit: 'आज उधार', todayPaid: 'आज जमा', entriesToday: n => `${n} एंट्री`,
    dues: 'किसका कितना बाकी', totalLine: (amt, n) => `कुल ${amt} · ${n} ग्राहक`,
    holdToTalk: 'दबाकर बोलें', listening: 'सुन रहा हूँ…', understood: 'समझ गया', thinking: 'समझ रहा हूँ…',
    releaseToSend: 'छोड़ें तो लिख दूँ', tapToStop: 'बोलकर रुकें, या दबाएँ',
    sayLike: 'ऐसे बोलिए',
    examples: ['सुनीता दीदी का 240 उधार लिख दो, आटा और तेल', 'सुनीता का 240 नहीं नहीं, 250 उधार', 'सुनीता दीदी को 4 पैकेट पारले जी और 2 मैगी', 'Paytm पर ₹900 प्राप्त हुए', '50 पैकेट पारले जी आया', '4 पारले जी नकद', 'कौन सा सामान कम है?', 'इस हफ़्ते सबसे ज़्यादा क्या बिका?', 'पारले जी का भाव 12 रुपये', 'सुनीता ने पूरा हिसाब चुकता कर दिया', 'सुनीता को रिमाइंडर भेजो', 'सुनीता का नंबर 98765 43210', 'काउंटर मोड चालू करो', 'English mein baat karo', 'सुनीता दीदी का 240 उधार और रमेश सोनी ने 500 जमा किए', 'सबसे ज़्यादा बाकी किसका है?', 'रमेश ने 500 जमा किए', 'सुनीता का कितना बाकी है?', 'आज का हिसाब', 'सबको रिमाइंडर भेज दो', 'गलत हो गया'],
    type: 'लिखकर', typeTitle: 'बोल नहीं सकते? लिखिए', typePlaceholder: 'जैसे: सुनीता दीदी का 240 उधार', go: 'आगे',
    keypad: 'हाथ से', credit: 'उधार', payment: 'जमा',
    yes: 'हाँ, लिख दो', no: 'नहीं', sayYesNo: 'बोलिए “हाँ” या “नहीं”', listeningShort: 'सुन रहा हूँ',
    confirmCredit: 'उधार लिखना है?', confirmPayment: 'जमा लिखना है?',
    newCustomer: 'नया ग्राहक', youSaid: 'आपने कहा', balance: 'बाकी', after: 'के बाद',
    since: n => (n <= 0 ? 'आज से बाकी' : `${n} दिन से बाकी`), noDue: 'कोई बाकी नहीं', advance: 'एडवांस',
    askAmount: 'कितने रुपये?', askName: 'किसके नाम पर?', whichOne: n => `कौन से ${n}?`,
    whichHint: 'नंबर बोलें या दबाएँ', newNamed: n => `नया ग्राहक “${n}”`, orTap: 'या नीचे से चुनें',
    switchTo: l => `${l} करें`, changeAmount: 'रकम बदलें',
    big: amt => `${amt} बड़ी रकम है। पक्का लिखूँ?`, bigTitle: 'बड़ी रकम', sureYes: 'हाँ, पक्का',
    reminders: 'याद दिलाएँ', remindersTitle: 'पैसे याद दिलाएँ', remindHint: 'जिन्हें भेजना है, उन पर टिक करें',
    send: n => `WhatsApp पर भेजें (${n})`, next: (name, i, n) => `अगला: ${name} (${i}/${n})`, allSent: 'सबको भेज दिया',
    remindedToday: 'आज याद दिलाया', remindedAgo: n => (n === 1 ? 'कल याद दिलाया' : n === 2 ? 'परसों याद दिलाया' : `${n} दिन पहले याद दिलाया`),
    upiId: 'आपकी UPI ID', upiPlaceholder: 'जैसे: sharmakirana@okbank', upiMissing: 'UPI ID डालें तो मैसेज में पेमेंट लिंक भी जाएगा',
    remindSingle: 'WhatsApp पर याद दिलाएँ', selected: (n, amt) => `${n} चुने · ${amt}`,
    history: 'हिसाब', tapToEdit: 'दबाएँ तो सुधारें', via: { voice: 'आवाज़ से', type: 'लिखकर', hand: 'हाथ से', upi: 'UPI' },
    today: 'आज', yesterday: 'कल',
    settings: 'सेटिंग', shopName: 'दुकान का नाम', voiceReplies: 'आवाज़ में जवाब', language: 'भाषा',
    resetDemo: 'डेमो डेटा फिर से भरें', resetConfirm: 'सारा हिसाब मिटाकर डेमो डेटा भरें?',
    save: 'सेव करें', del: 'एंट्री हटाएँ', edit: 'एंट्री सुधारें', amount: 'रकम', customer: 'ग्राहक', search: 'नाम खोजें',
    close: 'बंद करें', back: 'वापस', undo: 'वापस लें', cancel: 'रद्द करें', manualTitle: 'हाथ से लिखें', pickCustomer: 'ग्राहक चुनें',
    addNew: 'नया ग्राहक जोड़ें', newNamePlaceholder: 'नाम लिखें', summaryTitle: 'आज का हिसाब', dueTotal: 'कुल बाकी',
    noSpeech: 'इस ब्राउज़र में आवाज़ नहीं चलती। Chrome या Edge में खोलें, या लिखकर बताइए।',
    micDenied: 'माइक की अनुमति नहीं मिली। ब्राउज़र में माइक चालू करें, या लिखकर बताइए।',
    netErr: 'आवाज़ पहचानने के लिए इंटरनेट चाहिए। हिसाब ऑफ़लाइन भी चलता है, अभी लिखकर बताइए।',
    heardNothing: 'कुछ सुनाई नहीं दिया। फिर से बोलिए।',
    privacy: 'हिसाब सिर्फ़ इसी फ़ोन में रहता है।',
    item: id => ITEMS[id] ? ITEMS[id].hi : id, and: ' और ',

    // spoken / shown replies
    readback: (e) => e.type === 'credit'
      ? `${e.isNew ? 'नया ग्राहक। ' : ''}${e.name}, ${money(e.amount)} उधार${e.items.length ? ', ' + joinList(e.items, ' और ') : ''}। सही है?`
      : `${e.isNew ? 'नया ग्राहक। ' : ''}${e.name} ने ${money(e.amount)} जमा किए। सही है?`,
    saved: (e, bal) => e.type === 'credit'
      ? `लिख दिया। ${e.name} का कुल बाकी ${money(bal)}।`
      : bal > 0 ? `हो गया। अब ${e.name} का बाकी ${money(bal)}।` : bal === 0 ? `हो गया। ${e.name} का हिसाब साफ़।` : `हो गया। ${e.name} का ${money(bal)} एडवांस है।`,
    cancelled: 'ठीक है, नहीं लिखा।', undone: d => `हटा दिया: ${d}`,
    notUnderstood: 'समझ नहीं आया। फिर से बोलिए, जैसे “सुनीता दीदी का 240 उधार”।',
    notUnderstood2: 'माफ़ कीजिए, फिर भी समझ नहीं आया। लिखकर बताइए या हाथ से चुनिए।',
    balanceSay: (name, bal, days) => bal > 0 ? `${name} का ${money(bal)} बाकी है, ${days <= 0 ? 'आज से' : days + ' दिन से'}।` : bal === 0 ? `${name} का कोई बाकी नहीं।` : `${name} का ${money(bal)} एडवांस है।`,
    summarySay: (cr, pd, total, n) => `आज ${money(cr)} उधार दिया, ${money(pd)} जमा हुआ। कुल ${money(total)} बाकी है, ${n} लोगों पर।`,
    remindSay: (n, total) => n ? `${n} लोगों का कुल ${money(total)} बाकी है। हरा बटन दबाकर WhatsApp पर भेजिए।` : 'किसी का कुछ बाकी नहीं।',
    undoAsk: d => `पिछली एंट्री हटाऊँ? ${d}`, nothingToUndo: 'हटाने के लिए कोई एंट्री नहीं है।',
    notFound: n => `${n} नाम का कोई ग्राहक नहीं मिला।`,
    // items and prices
    unit: { kg: 'किलो', g: 'ग्राम', l: 'लीटर', ml: 'ml', packet: 'पैकेट', piece: 'पीस', dozen: 'दर्जन', bottle: 'बोतल', bag: 'बोरी' },
    lineText: (qty, unit, name) => `${qty}${unit ? ' ' + unit : ''} ${name}`, worthText: (amt, name) => `${money(amt)} का ${name}`,
    billTotal: 'कुल', billDiff: amt => `सामान का जोड़ ${money(amt)}`, useBill: amt => `${money(amt)} लिखें`,
    askItemPrice: name => `${name} का भाव?`, perUnit: u => `एक ${u} का`,
    askItemPriceSay: (name, u) => `${name} का भाव कितना है, एक ${u} का?`, skip: 'छोड़ें',
    priceAsk: (name, amt, u) => `${name}: एक ${u} ${money(amt)}। सही है?`, newItem: 'नया सामान',
    priceSaved: (name, amt, u) => `याद रखा। ${name}, एक ${u} ${money(amt)}।`,
    priceSay: (name, amt, u) => `${name}: एक ${u} ${money(amt)}।`,
    noPrice: name => `${name} का भाव अभी नहीं पता। बोलिए, जैसे “${name} का भाव 10 रुपये”।`,
    priceList: 'भाव सूची', priceListHint: 'बोलकर भी बदलें: “पारले जी का भाव 12 रुपये” या “नया सामान पोहा 50 रुपये किलो”',
    // UPI soundbox
    counter: 'काउंटर मोड', counterHint: 'UPI साउंडबॉक्स सुन रहा हूँ',
    counterOnSay: 'काउंटर मोड चालू। UPI पेमेंट की आवाज़ सुनते ही खाते में जमा कर दूँगा।', counterOff: 'काउंटर मोड बंद।',
    upiAuto: (name, amt, bal) => `${money(amt)} आए। ${name} का जमा किया। ${bal > 0 ? `अब बाकी ${money(bal)}।` : bal === 0 ? 'हिसाब साफ़।' : `${money(bal)} एडवांस।`} गलत हो तो बोलिए “गलत”।`,
    upiTitle: amt => `${money(amt)} आए · किसके?`,
    upiAskSome: (amt, names) => `${money(amt)} आए। ${names.map(n => n + ' के').join(' या ')}?`,
    upiAskAny: amt => `${money(amt)} आए। किसके हैं?`,
    later: 'बाद में', laterSay: 'ठीक है, बाद में पूछूँगा।', otherCustomer: 'कोई और',
    unmatchedLine: (n, amt) => `${n} पेमेंट की पहचान बाकी · ${amt}`, unmatchedSay: n => ` ${n} पेमेंट की पहचान बाकी है।`,
    why: { reminder: 'इतने का रिमाइंडर भेजा था', asked: 'अभी हिसाब पूछा था', exact: 'पूरा बाकी इतना ही', recent: 'अभी आए थे' },
    // customer's own "yes"
    consentTitle: name => `${name}, आप बोलिए`, consentLine: amt => `“हाँ, ${money(amt)} उधार सही है”`,
    consentPrompt: (name, amt) => `${name}, अब आप बोलिए: हाँ, ${money(amt)} उधार सही है।`,
    getReady: 'तैयार…', recording: 'रिकॉर्ड हो रहा है…', consentDone: 'हो गया', consentSaved: 'ग्राहक की हाँ सेव हो गई।',
    consentTag: 'ग्राहक की हाँ', playConsent: 'ग्राहक की हाँ सुनें', consentSetting: 'उधार पर ग्राहक की आवाज़ में हाँ लें',
    noRecorder: 'इस फ़ोन पर रिकॉर्डिंग नहीं चलती।',
    // stock and trends
    stockTitle: 'स्टॉक', trendsBtn: 'बिक्री और रुझान', period: { day: 'आज', week: '7 दिन', month: '30 दिन' },
    stockAdded: list => `स्टॉक जोड़ा: ${list}।`, stockNow: (name, qty, u) => `${name} अब ${qty} ${u}`,
    cashSaved: (items, amt) => `${items}, ${money(amt)} नकद बिक्री लिखी।`,
    lowItem: (name, qty, u) => `${name} सिर्फ़ ${qty} ${u}`, lowWarn: items => ` ${joinList(items, ' और ')} बचे हैं, ऑर्डर कर लीजिए।`, outWarn: names => ` ${joinList(names, ' और ')} खत्म हो गया, ऑर्डर कर लीजिए।`,
    lowCount: n => `${n} कम`, lowTitle: 'कम स्टॉक', allStocked: 'सब सामान काफ़ी है।',
    stockSay: (name, qty, u) => `${name}: ${qty} ${u} बचे हैं।`,
    notTracked: name => `${name} का स्टॉक अभी नहीं लिखा। बोलिए, जैसे “50 पैकेट ${name} आया”।`,
    orderBtn: 'ऑर्डर WhatsApp पर भेजें', orderMsg: (shop, lines) => `नमस्ते, ${shop} का ऑर्डर:\n${lines.join('\n')}\nधन्यवाद!`,
    periodWord: { day: 'आज', week: 'इस हफ़्ते', month: 'इस महीने' },
    trendTopSay: (pw, name, qty, u, amt) => `${pw} सबसे ज़्यादा ${name} बिका: ${qty} ${u}, ${money(amt)}।`,
    thenSay: names => ` फिर ${joinList(names, ' और ')}।`,
    leastSay: (pw, names) => `${pw} सबसे कम ${joinList(names, ' और ')} बिके।`,
    salesSay: (amt, ch) => ` कुल बिक्री ${money(amt)}` + (ch === null ? '।' : ch >= 0 ? `, पिछली बार से ${ch}% ज़्यादा।` : `, पिछली बार से ${-ch}% कम।`),
    noSales: 'इस समय में कोई बिक्री नहीं लिखी गई।',
    salesTotal: 'कुल बिक्री', cashLbl: 'नकद', creditLbl: 'उधार', paidLbl: 'जमा मिला', topItems: 'सबसे ज़्यादा बिका', slowItems: 'सबसे कम बिका',
    topCustomers: 'सबसे ज़्यादा उधार', vsPrev: ch => `पिछली बार से ${ch >= 0 ? '+' : ''}${ch}%`, notSold: 'नहीं बिका',
    // "how I understood"
    xrayBtn: 'कैसे समझा?', xrayHeard: 'माइक ने सुना', xrayTyped: 'लिखा गया',
    xrayPickedWhy: 'माइक ने कई अंदाज़े दिए। जिसमें नाम, रकम और काम सबसे पूरे थे, वही चुना।',
    xrayName: 'ग्राहक', xrayExact: 'नाम मिला: आवाज़ की चाबी एक जैसी', xrayClose: 'मिलता-जुलता नाम, स्पेलिंग अलग', xrayNew: 'नया ग्राहक',
    xrayTwo: 'इस नाम के दो लोग, इसलिए पूछा', xrayNumbers: 'गिनती',
    xrayRole: { amount: 'रकम', qty: 'मात्रा', replaced: 'सुधार में हटाया', other: 'छोड़ा' },
    xrayAmount: 'रकम', xrayBill: 'रकम नहीं बोली, तो सामान के भाव से जोड़ी', xrayType: 'उधार या जमा',
    xrayDefault: 'कोई साफ़ शब्द नहीं, इसलिए उधार माना', xrayItemsCredit: 'ग्राहक को सामान दिया, इसलिए उधार', xrayItems: 'सामान',
    xraySplit: 'एक वाक्य को अलग-अलग एंट्री में बाँटा', xrayFoot: 'सब इसी फ़ोन पर हुआ। कोई AI API नहीं: नाम, गिनती और भाषा का अपना इंजन।',
    remindOneTitle: name => `${name} को याद दिलाएँ`,
    remindOneSay: (name, amt) => `${name} का ${money(amt)} बाकी है। मैसेज तैयार है, हरा बटन दबाइए।`,
    noPhone: name => `${name} का नंबर नहीं जुड़ा, WhatsApp में नाम चुनना होगा। नंबर जोड़ने के लिए बोलिए: “${name} का नंबर …”`,
    phoneTitle: 'मोबाइल नंबर', phoneAsk: (name, spoken) => `${name} का नंबर ${spoken}। सही है?`,
    phoneSaved: name => `${name} का नंबर सेव हो गया। अब रिमाइंडर सीधे उन्हें जाएगा।`,
    phoneSay: (name, spoken) => `${name} का नंबर ${spoken} है।`,
    phoneAgain: name => `${name} का पूरा नंबर नहीं सुनाई दिया। दस अंक बोलिए, जैसे “${name} का नंबर 98765 43210”।`,
    langNow: 'ठीक है, अब हिंदी में बात करेंगे।',
    fullNote: 'पूरा बाकी चुकाया, हिसाब साफ़ हो जाएगा', fullPrefix: 'पूरा बाकी। ', xrayFull: amt => `रकम नहीं बोली, “पूरा” कहा, तो पूरा बाकी ${amt}`,
    shortTitle: 'स्टॉक कम', shortItem: (name, asked, avail) => `${name}: बोले ${asked}, स्टॉक में सिर्फ़ ${avail}`,
    shortSayItem: (name, avail) => `${name} स्टॉक में सिर्फ़ ${avail} हैं`, shortSay: items => `${items.join(', ')}, उतने का ही बिल बनाया। `,
    shortHint: 'गिनती बदलनी हो तो − / + दबाएँ', outOfStock: names => `${joinList(names, ' और ')} स्टॉक में नहीं है, एंट्री नहीं लिखी।`,
    corrected: 'सुधारा', fixSay: (from, to) => `ठीक है, ${from} नहीं, ${to}। `,
    batchTitle: n => `${n} एंट्री लिखनी हैं?`,
    batchLine: r => r.type === 'credit' ? `${r.name}, ${money(r.amount)} उधार` : `${r.name} ने ${money(r.amount)} जमा किए`,
    batchReadback: (lines, n) => `${n} एंट्री। ${lines.join('। ')}। सही है?`,
    batchSaved: n => `${n} एंट्री लिख दीं।`,
    topTitle: m => (m === 'oldest' ? 'सबसे पुराना बाकी' : 'सबसे ज़्यादा बाकी'),
    topSay: (m, rows) => {
      const [a, ...rest] = rows;
      const since = d => (d <= 0 ? 'आज से' : `${d} दिन से`);
      const first = m === 'oldest' ? `सबसे पुराना बाकी ${a.name} का है, ${money(a.bal)}, ${since(a.days)}।` : `सबसे ज़्यादा बाकी ${a.name} का है, ${money(a.bal)}।`;
      return first + (rest.length ? ` उसके बाद ${joinList(rest.map(r => `${r.name}, ${m === 'oldest' ? since(r.days) : money(r.bal)}`), ' और ')}।` : '');
    },
    savedIn: s => `${s} सेकंड`,
    entryDesc: (name, e) => `${name}, ${money(e.amount)} ${e.type === 'credit' ? 'उधार' : 'जमा'}`,
    reminderMsg: (name, amt, shop, upi, link) =>
      `नमस्ते ${name}, ${shop} में आपका ${money(amt)} बाकी है।` + (upi ? `\nUPI से भेज सकते हैं: ${upi}\n${link}` : '') + `\nधन्यवाद!`
  },

  mr: {
    appName: 'बोलो खाता', tagline: 'बोला, खात्यात लिहिलं जाईल',
    chooseLang: 'तुमची भाषा निवडा', chooseLangSub: 'नंतर सेटिंगमध्ये बदलता येईल', soon: 'लवकरच',
    todayCredit: 'आज उधार', todayPaid: 'आज जमा', entriesToday: n => `${n} नोंदी`,
    dues: 'कोणाचे किती बाकी', totalLine: (amt, n) => `एकूण ${amt} · ${n} ग्राहक`,
    holdToTalk: 'दाबून बोला', listening: 'ऐकतोय…', understood: 'समजलं', thinking: 'समजून घेतोय…',
    releaseToSend: 'सोडा, लिहितो', tapToStop: 'बोलून थांबा, किंवा दाबा',
    sayLike: 'असं बोला',
    examples: ['आशा ताईंच्या नावावर 300 उधार लिहा', 'आशा ताई 300, नाही नाही, 350 उधार', 'आशा ताईंना 4 पाकीट पारले जी आणि 2 मॅगी', 'PhonePe वर ₹420 प्राप्त झाले', '50 पाकीट पारले जी आले', '4 पारले जी रोख', 'कोणता माल कमी आहे?', 'या आठवड्यात सर्वात जास्त काय विकले?', 'आशा ताईंनी पूर्ण पैसे दिले', 'आशा ताईंना आठवण पाठवा', 'हिंदी में बोलो', 'आशा ताई 300 उधार आणि गणेश पाटील यांनी 500 जमा केले', 'सर्वात जास्त बाकी कोणाचे?', 'गणेश पाटील यांनी 500 जमा केले', 'सुनीता ताईंचे किती बाकी आहे?', 'आजचा हिशोब', 'सगळ्यांना आठवण पाठवा', 'चूक झाली'],
    type: 'लिहून', typeTitle: 'बोलता येत नाही? लिहा', typePlaceholder: 'उदा: आशा ताई 300 उधार', go: 'पुढे',
    keypad: 'हाताने', credit: 'उधार', payment: 'जमा',
    yes: 'हो, लिहा', no: 'नाही', sayYesNo: 'बोला “हो” किंवा “नाही”', listeningShort: 'ऐकतोय',
    confirmCredit: 'उधार लिहायचं?', confirmPayment: 'जमा लिहायचं?',
    newCustomer: 'नवीन ग्राहक', youSaid: 'तुम्ही म्हणालात', balance: 'बाकी', after: 'नंतर',
    since: n => (n <= 0 ? 'आजपासून बाकी' : `${n} दिवसांपासून बाकी`), noDue: 'काही बाकी नाही', advance: 'ॲडव्हान्स',
    askAmount: 'किती रुपये?', askName: 'कोणाच्या नावावर?', whichOne: n => `कोणते ${n}?`,
    whichHint: 'नंबर बोला किंवा दाबा', newNamed: n => `नवीन ग्राहक “${n}”`, orTap: 'किंवा खालून निवडा',
    switchTo: l => `${l} करा`, changeAmount: 'रक्कम बदला',
    big: amt => `${amt} मोठी रक्कम आहे. नक्की लिहू?`, bigTitle: 'मोठी रक्कम', sureYes: 'हो, नक्की',
    reminders: 'आठवण', remindersTitle: 'पैशांची आठवण', remindHint: 'ज्यांना पाठवायचं, त्यांना टिक करा',
    send: n => `WhatsApp वर पाठवा (${n})`, next: (name, i, n) => `पुढचे: ${name} (${i}/${n})`, allSent: 'सगळ्यांना पाठवलं',
    remindedToday: 'आज आठवण केली', remindedAgo: n => (n === 1 ? 'काल आठवण केली' : `${n} दिवसांपूर्वी आठवण केली`),
    upiId: 'तुमचा UPI ID', upiPlaceholder: 'उदा: sharmakirana@okbank', upiMissing: 'UPI ID टाकला तर मेसेजमध्ये पेमेंट लिंक जाईल',
    remindSingle: 'WhatsApp वर आठवण करा', selected: (n, amt) => `${n} निवडले · ${amt}`,
    history: 'हिशोब', tapToEdit: 'दाबून दुरुस्त करा', via: { voice: 'आवाजाने', type: 'लिहून', hand: 'हाताने', upi: 'UPI' },
    today: 'आज', yesterday: 'काल',
    settings: 'सेटिंग', shopName: 'दुकानाचे नाव', voiceReplies: 'आवाजात उत्तर', language: 'भाषा',
    resetDemo: 'डेमो डेटा पुन्हा भरा', resetConfirm: 'सगळा हिशोब पुसून डेमो डेटा भरायचा?',
    save: 'सेव्ह करा', del: 'नोंद काढा', edit: 'नोंद दुरुस्त करा', amount: 'रक्कम', customer: 'ग्राहक', search: 'नाव शोधा',
    close: 'बंद करा', back: 'मागे', undo: 'परत घ्या', cancel: 'रद्द करा', manualTitle: 'हाताने लिहा', pickCustomer: 'ग्राहक निवडा',
    addNew: 'नवीन ग्राहक जोडा', newNamePlaceholder: 'नाव लिहा', summaryTitle: 'आजचा हिशोब', dueTotal: 'एकूण बाकी',
    noSpeech: 'या ब्राउझरमध्ये आवाज चालत नाही. Chrome किंवा Edge मध्ये उघडा, किंवा लिहून सांगा.',
    micDenied: 'माइकची परवानगी मिळाली नाही. ब्राउझरमध्ये माइक चालू करा, किंवा लिहून सांगा.',
    netErr: 'आवाज ओळखायला इंटरनेट लागतं. हिशोब ऑफलाइनही चालतो, आत्ता लिहून सांगा.',
    heardNothing: 'काही ऐकू आलं नाही. पुन्हा बोला.',
    privacy: 'हिशोब फक्त याच फोनमध्ये राहतो.',
    item: id => ITEMS[id] ? ITEMS[id].mr : id, and: ' आणि ',

    readback: (e) => e.type === 'credit'
      ? `${e.isNew ? 'नवीन ग्राहक. ' : ''}${e.name}, ${money(e.amount)} उधार${e.items.length ? ', ' + joinList(e.items, ' आणि ') : ''}. बरोबर आहे?`
      : `${e.isNew ? 'नवीन ग्राहक. ' : ''}${e.name} यांनी ${money(e.amount)} जमा केले. बरोबर आहे?`,
    saved: (e, bal) => e.type === 'credit'
      ? `लिहिलं. ${e.name} यांचे एकूण बाकी ${money(bal)}.`
      : bal > 0 ? `झालं. आता ${e.name} यांचे बाकी ${money(bal)}.` : bal === 0 ? `झालं. ${e.name} यांचा हिशोब पूर्ण.` : `झालं. ${e.name} यांचे ${money(bal)} ॲडव्हान्स आहेत.`,
    cancelled: 'ठीक आहे, लिहिलं नाही.', undone: d => `काढलं: ${d}`,
    notUnderstood: 'समजलं नाही. पुन्हा बोला, जसं “आशा ताई 300 उधार”.',
    notUnderstood2: 'माफ करा, तरी समजलं नाही. लिहून सांगा किंवा हाताने निवडा.',
    balanceSay: (name, bal, days) => bal > 0 ? `${name} यांचे ${money(bal)} बाकी आहेत, ${days <= 0 ? 'आजपासून' : days + ' दिवसांपासून'}.` : bal === 0 ? `${name} यांचे काही बाकी नाही.` : `${name} यांचे ${money(bal)} ॲडव्हान्स आहेत.`,
    summarySay: (cr, pd, total, n) => `आज ${money(cr)} उधार दिलं, ${money(pd)} जमा झाले. एकूण ${money(total)} बाकी, ${n} लोकांकडे.`,
    remindSay: (n, total) => n ? `${n} लोकांचे एकूण ${money(total)} बाकी आहेत. हिरवं बटण दाबून WhatsApp वर पाठवा.` : 'कोणाचेच काही बाकी नाही.',
    undoAsk: d => `मागची नोंद काढू? ${d}`, nothingToUndo: 'काढायला कोणतीही नोंद नाही.',
    notFound: n => `${n} नावाचा कोणी ग्राहक सापडला नाही.`,
    unit: { kg: 'किलो', g: 'ग्रॅम', l: 'लिटर', ml: 'ml', packet: 'पाकीट', piece: 'नग', dozen: 'डझन', bottle: 'बाटली', bag: 'पोतं' },
    lineText: (qty, unit, name) => `${qty}${unit ? ' ' + unit : ''} ${name}`, worthText: (amt, name) => `${money(amt)}चे ${name}`,
    billTotal: 'एकूण', billDiff: amt => `सामानाची बेरीज ${money(amt)}`, useBill: amt => `${money(amt)} लिहा`,
    askItemPrice: name => `${name} चा भाव?`, perUnit: u => `एक ${u}चा`,
    askItemPriceSay: (name, u) => `${name} चा भाव किती, एक ${u}चा?`, skip: 'वगळा',
    priceAsk: (name, amt, u) => `${name}: एक ${u} ${money(amt)}. बरोबर आहे?`, newItem: 'नवीन वस्तू',
    priceSaved: (name, amt, u) => `लक्षात ठेवलं. ${name}, एक ${u} ${money(amt)}.`,
    priceSay: (name, amt, u) => `${name}: एक ${u} ${money(amt)}.`,
    noPrice: name => `${name} चा भाव अजून माहीत नाही. बोला, जसं “${name} चा भाव 10 रुपये”.`,
    priceList: 'भाव यादी', priceListHint: 'बोलूनही बदला: “पारले जी चा भाव 12 रुपये” किंवा “नवीन वस्तू पोहे 50 रुपये किलो”',
    counter: 'काउंटर मोड', counterHint: 'UPI साउंडबॉक्स ऐकतोय',
    counterOnSay: 'काउंटर मोड चालू. UPI पेमेंटचा आवाज ऐकताच खात्यात जमा करेन.', counterOff: 'काउंटर मोड बंद.',
    upiAuto: (name, amt, bal) => `${money(amt)} आले. ${name} यांचे जमा केले. ${bal > 0 ? `आता बाकी ${money(bal)}.` : bal === 0 ? 'हिशोब पूर्ण.' : `${money(bal)} ॲडव्हान्स.`} चुकलं तर बोला “चूक”.`,
    upiTitle: amt => `${money(amt)} आले · कोणाचे?`,
    upiAskSome: (amt, names) => `${money(amt)} आले. ${names.join(' की ')}?`,
    upiAskAny: amt => `${money(amt)} आले. कोणाचे?`,
    later: 'नंतर', laterSay: 'ठीक, नंतर विचारतो.', otherCustomer: 'दुसरे कोणी',
    unmatchedLine: (n, amt) => `${n} पेमेंटची ओळख बाकी · ${amt}`, unmatchedSay: n => ` ${n} पेमेंटची ओळख बाकी आहे.`,
    why: { reminder: 'इतक्याची आठवण पाठवली होती', asked: 'आत्ताच हिशोब विचारला', exact: 'पूर्ण बाकी इतकंच', recent: 'आत्ताच आले होते' },
    consentTitle: name => `${name}, तुम्ही बोला`, consentLine: amt => `“हो, ${money(amt)} उधार बरोबर आहे”`,
    consentPrompt: (name, amt) => `${name}, आता तुम्ही बोला: हो, ${money(amt)} उधार बरोबर आहे.`,
    getReady: 'तयार…', recording: 'रेकॉर्ड होतंय…', consentDone: 'झालं', consentSaved: 'ग्राहकाचा होकार सेव्ह झाला.',
    consentTag: 'ग्राहकाचा होकार', playConsent: 'ग्राहकाचा होकार ऐका', consentSetting: 'उधारीवर ग्राहकाचा आवाजातील होकार घ्या',
    noRecorder: 'या फोनवर रेकॉर्डिंग चालत नाही.',
    stockTitle: 'स्टॉक', trendsBtn: 'विक्री आणि कल', period: { day: 'आज', week: '7 दिवस', month: '30 दिवस' },
    stockAdded: list => `स्टॉक जोडला: ${list}.`, stockNow: (name, qty, u) => `${name} आता ${qty} ${u}`,
    cashSaved: (items, amt) => `${items}, ${money(amt)} रोख विक्री लिहिली.`,
    lowItem: (name, qty, u) => `${name} फक्त ${qty} ${u}`, lowWarn: items => ` ${joinList(items, ' आणि ')} उरले आहेत, ऑर्डर करा.`, outWarn: names => ` ${joinList(names, ' आणि ')} संपले, ऑर्डर करा.`,
    lowCount: n => `${n} कमी`, lowTitle: 'कमी स्टॉक', allStocked: 'सगळा माल पुरेसा आहे.',
    stockSay: (name, qty, u) => `${name}: ${qty} ${u} उरले आहेत.`,
    notTracked: name => `${name} चा स्टॉक अजून लिहिला नाही. बोला, जसं “50 पाकीट ${name} आले”.`,
    orderBtn: 'ऑर्डर WhatsApp वर पाठवा', orderMsg: (shop, lines) => `नमस्कार, ${shop} ची ऑर्डर:\n${lines.join('\n')}\nधन्यवाद!`,
    periodWord: { day: 'आज', week: 'या आठवड्यात', month: 'या महिन्यात' },
    trendTopSay: (pw, name, qty, u, amt) => `${pw} सर्वात जास्त ${name} विकले: ${qty} ${u}, ${money(amt)}.`,
    thenSay: names => ` नंतर ${joinList(names, ' आणि ')}.`,
    leastSay: (pw, names) => `${pw} सर्वात कमी ${joinList(names, ' आणि ')} विकले.`,
    salesSay: (amt, ch) => ` एकूण विक्री ${money(amt)}` + (ch === null ? '.' : ch >= 0 ? `, मागच्या वेळेपेक्षा ${ch}% जास्त.` : `, मागच्या वेळेपेक्षा ${-ch}% कमी.`),
    noSales: 'या काळात विक्री लिहिलेली नाही.',
    salesTotal: 'एकूण विक्री', cashLbl: 'रोख', creditLbl: 'उधार', paidLbl: 'जमा मिळाले', topItems: 'सर्वात जास्त विकले', slowItems: 'सर्वात कमी विकले',
    topCustomers: 'सर्वात जास्त उधार', vsPrev: ch => `मागच्या वेळेपेक्षा ${ch >= 0 ? '+' : ''}${ch}%`, notSold: 'विकले नाही',
    xrayBtn: 'कसं समजलं?', xrayHeard: 'माइकने ऐकलं', xrayTyped: 'लिहिलं',
    xrayPickedWhy: 'माइकने अनेक अंदाज दिले. ज्यात नाव, रक्कम आणि काम सर्वात पूर्ण होतं, ते निवडलं.',
    xrayName: 'ग्राहक', xrayExact: 'नाव जुळलं: आवाजाची किल्ली एकच', xrayClose: 'जवळचं नाव, स्पेलिंग वेगळं', xrayNew: 'नवीन ग्राहक',
    xrayTwo: 'या नावाचे दोघं, म्हणून विचारलं', xrayNumbers: 'आकडे',
    xrayRole: { amount: 'रक्कम', qty: 'प्रमाण', replaced: 'दुरुस्तीत काढलं', other: 'सोडलं' },
    xrayAmount: 'रक्कम', xrayBill: 'रक्कम सांगितली नाही, म्हणून वस्तूंच्या भावावरून बेरीज', xrayType: 'उधार की जमा',
    xrayDefault: 'स्पष्ट शब्द नाही, म्हणून उधार मानलं', xrayItemsCredit: 'ग्राहकाला सामान दिलं, म्हणून उधार', xrayItems: 'सामान',
    xraySplit: 'एका वाक्याच्या वेगवेगळ्या नोंदी केल्या', xrayFoot: 'सगळं याच फोनवर झालं. कोणतंही AI API नाही: नाव, आकडे आणि भाषेचं स्वतःचं इंजिन.',
    remindOneTitle: name => `${name} यांना आठवण करा`,
    remindOneSay: (name, amt) => `${name} यांचे ${money(amt)} बाकी आहेत. मेसेज तयार आहे, हिरवं बटण दाबा.`,
    noPhone: name => `${name} यांचा नंबर जोडलेला नाही, WhatsApp मध्ये नाव निवडावं लागेल. जोडण्यासाठी बोला: “${name} चा नंबर …”`,
    phoneTitle: 'मोबाइल नंबर', phoneAsk: (name, spoken) => `${name} यांचा नंबर ${spoken}. बरोबर आहे?`,
    phoneSaved: name => `${name} यांचा नंबर सेव्ह झाला. आता आठवण थेट त्यांना जाईल.`,
    phoneSay: (name, spoken) => `${name} यांचा नंबर ${spoken} आहे.`,
    phoneAgain: name => `${name} यांचा पूर्ण नंबर ऐकू आला नाही. दहा अंक बोला, जसं “${name} चा नंबर 98765 43210”.`,
    langNow: 'ठीक आहे, आता मराठीत बोलूया.',
    fullNote: 'पूर्ण बाकी भरले, हिशोब पूर्ण होईल', fullPrefix: 'पूर्ण बाकी. ', xrayFull: amt => `रक्कम सांगितली नाही, “पूर्ण” म्हणालात, म्हणून पूर्ण बाकी ${amt}`,
    shortTitle: 'स्टॉक कमी', shortItem: (name, asked, avail) => `${name}: सांगितले ${asked}, स्टॉकमध्ये फक्त ${avail}`,
    shortSayItem: (name, avail) => `${name} स्टॉकमध्ये फक्त ${avail} आहेत`, shortSay: items => `${items.join(', ')}, तेवढ्याचंच बिल केलं. `,
    shortHint: 'संख्या बदलायची असेल तर − / + दाबा', outOfStock: names => `${joinList(names, ' आणि ')} स्टॉकमध्ये नाही, नोंद केली नाही.`,
    corrected: 'दुरुस्त केलं', fixSay: (from, to) => `ठीक, ${from} नाही, ${to}. `,
    batchTitle: n => `${n} नोंदी लिहायच्या?`,
    batchLine: r => r.type === 'credit' ? `${r.name}, ${money(r.amount)} उधार` : `${r.name} यांनी ${money(r.amount)} जमा केले`,
    batchReadback: (lines, n) => `${n} नोंदी. ${lines.join('. ')}. बरोबर आहे?`,
    batchSaved: n => `${n} नोंदी लिहिल्या.`,
    topTitle: m => (m === 'oldest' ? 'सर्वात जुने बाकी' : 'सर्वात जास्त बाकी'),
    topSay: (m, rows) => {
      const [a, ...rest] = rows;
      const since = d => (d <= 0 ? 'आजपासून' : `${d} दिवसांपासून`);
      const first = m === 'oldest' ? `सर्वात जुने बाकी ${a.name} यांचे आहे, ${money(a.bal)}, ${since(a.days)}.` : `सर्वात जास्त बाकी ${a.name} यांचे आहे, ${money(a.bal)}.`;
      return first + (rest.length ? ` त्यानंतर ${joinList(rest.map(r => `${r.name}, ${m === 'oldest' ? since(r.days) : money(r.bal)}`), ' आणि ')}.` : '');
    },
    savedIn: s => `${s} सेकंदात`,
    entryDesc: (name, e) => `${name}, ${money(e.amount)} ${e.type === 'credit' ? 'उधार' : 'जमा'}`,
    reminderMsg: (name, amt, shop, upi, link) =>
      `नमस्कार ${name}, ${shop} येथे तुमचे ${money(amt)} बाकी आहेत.` + (upi ? `\nUPI ने पाठवू शकता: ${upi}\n${link}` : '') + `\nधन्यवाद!`
  },

  en: {
    appName: 'Bolo Khata', tagline: 'Say it, and it’s in the khata',
    chooseLang: 'Choose your language', chooseLangSub: 'You can change this later in settings', soon: 'Coming soon',
    todayCredit: 'Credit today', todayPaid: 'Paid today', entriesToday: n => `${n} ${n === 1 ? 'entry' : 'entries'}`,
    dues: 'Who owes what', totalLine: (amt, n) => `${amt} total · ${n} customers`,
    holdToTalk: 'Hold to talk', listening: 'Listening…', understood: 'Got it', thinking: 'Working it out…',
    releaseToSend: 'Let go to save', tapToStop: 'Stop talking, or tap',
    sayLike: 'Try saying',
    examples: ['Sunita didi ka 240 udhaar likh do, atta aur tel', 'Sunita 240, no no, 250 credit', 'Sunita didi ko 4 packet Parle G aur 2 Maggi', 'Received rupees 900 on Paytm', '50 packet Parle G aaya', '4 Parle G cash', 'Parle G kitne bache', 'What sold most this week?', 'Parle G rate 12 rupees', 'Sunita paid everything', 'Remind Sunita', 'Sunita number 98765 43210', 'Marathi mein bolo', 'Sunita didi 240 credit and Ramesh Soni paid 500', 'Who owes the most?', 'Ramesh paid 500', 'How much does Sunita owe?', 'Today’s summary', 'Send reminders to everyone', 'That was wrong'],
    type: 'Type', typeTitle: 'Can’t speak right now? Type it', typePlaceholder: 'e.g. Sunita didi 240 credit', go: 'Go',
    keypad: 'By hand', credit: 'Credit', payment: 'Paid',
    yes: 'Yes, save it', no: 'No', sayYesNo: 'Say “yes” or “no”', listeningShort: 'Listening',
    confirmCredit: 'Save this credit?', confirmPayment: 'Save this payment?',
    newCustomer: 'New customer', youSaid: 'You said', balance: 'Due', after: 'after',
    since: n => (n <= 0 ? 'due since today' : `due ${n} ${n === 1 ? 'day' : 'days'}`), noDue: 'Nothing due', advance: 'advance',
    askAmount: 'How much?', askName: 'For whom?', whichOne: n => `Which ${n}?`,
    whichHint: 'Say the number, or tap', newNamed: n => `New customer “${n}”`, orTap: 'or pick below',
    switchTo: l => `Make it ${l.toLowerCase()}`, changeAmount: 'Change amount',
    big: amt => `${amt} is a large amount. Are you sure?`, bigTitle: 'Large amount', sureYes: 'Yes, I’m sure',
    reminders: 'Remind', remindersTitle: 'Payment reminders', remindHint: 'Tick the people you want to remind',
    send: n => `Send on WhatsApp (${n})`, next: (name, i, n) => `Next: ${name} (${i}/${n})`, allSent: 'All sent',
    remindedToday: 'Reminded today', remindedAgo: n => (n === 1 ? 'Reminded yesterday' : `Reminded ${n} days ago`),
    upiId: 'Your UPI ID', upiPlaceholder: 'e.g. sharmakirana@okbank', upiMissing: 'Add a UPI ID to include a payment link',
    remindSingle: 'Remind on WhatsApp', selected: (n, amt) => `${n} selected · ${amt}`,
    history: 'History', tapToEdit: 'Tap to fix', via: { voice: 'by voice', type: 'typed', hand: 'by hand', upi: 'UPI' },
    today: 'Today', yesterday: 'Yesterday',
    settings: 'Settings', shopName: 'Shop name', voiceReplies: 'Spoken replies', language: 'Language',
    resetDemo: 'Reload demo data', resetConfirm: 'Erase everything and reload the demo data?',
    save: 'Save', del: 'Delete entry', edit: 'Fix entry', amount: 'Amount', customer: 'Customer', search: 'Search names',
    close: 'Close', back: 'Back', undo: 'Undo', cancel: 'Cancel', manualTitle: 'Add by hand', pickCustomer: 'Pick a customer',
    addNew: 'Add new customer', newNamePlaceholder: 'Type a name', summaryTitle: 'Today’s summary', dueTotal: 'Total due',
    noSpeech: 'Voice doesn’t work in this browser. Open it in Chrome or Edge, or type instead.',
    micDenied: 'Microphone permission was blocked. Turn the mic on in your browser, or type instead.',
    netErr: 'Speech recognition needs internet. The ledger works offline, so type for now.',
    heardNothing: 'I didn’t hear anything. Please try again.',
    privacy: 'Your ledger stays on this phone.',
    item: id => ITEMS[id] ? ITEMS[id].en : id, and: ' and ',

    readback: (e) => e.type === 'credit'
      ? `${e.isNew ? 'New customer. ' : ''}${e.name}, ${money(e.amount)} on credit${e.items.length ? ': ' + joinList(e.items, ' and ') : ''}. Is that right?`
      : `${e.isNew ? 'New customer. ' : ''}${e.name} paid ${money(e.amount)}. Is that right?`,
    saved: (e, bal) => e.type === 'credit'
      ? `Saved. ${e.name} now owes ${money(bal)}.`
      : bal > 0 ? `Done. ${e.name} now owes ${money(bal)}.` : bal === 0 ? `Done. ${e.name} is all settled.` : `Done. ${e.name} has ${money(bal)} in advance.`,
    cancelled: 'Okay, not saved.', undone: d => `Removed: ${d}`,
    notUnderstood: 'Sorry, I didn’t get that. Try “Sunita didi 240 credit”.',
    notUnderstood2: 'Still didn’t get it. Type it, or add it by hand.',
    balanceSay: (name, bal, days) => bal > 0 ? `${name} owes ${money(bal)}, ${days <= 0 ? 'since today' : 'for ' + days + ' days'}.` : bal === 0 ? `${name} owes nothing.` : `${name} has ${money(bal)} in advance.`,
    summarySay: (cr, pd, total, n) => `Today you gave ${money(cr)} on credit and collected ${money(pd)}. ${money(total)} is due from ${n} people.`,
    remindSay: (n, total) => n ? `${n} people owe ${money(total)} in total. Press the green button to send on WhatsApp.` : 'Nobody owes anything.',
    undoAsk: d => `Remove the last entry? ${d}`, nothingToUndo: 'There’s no entry to remove.',
    notFound: n => `I couldn’t find a customer called ${n}.`,
    unit: { kg: 'kg', g: 'g', l: 'litre', ml: 'ml', packet: 'packet', piece: 'pc', dozen: 'dozen', bottle: 'bottle', bag: 'bag' },
    lineText: (qty, unit, name) => `${qty}${unit ? ' ' + unit : ''} ${name}`, worthText: (amt, name) => `${name} worth ${money(amt)}`,
    billTotal: 'Total', billDiff: amt => `Items add up to ${money(amt)}`, useBill: amt => `Use ${money(amt)}`,
    askItemPrice: name => `Price of ${name}?`, perUnit: u => `per ${u}`,
    askItemPriceSay: (name, u) => `What's the price of ${name}, per ${u}?`, skip: 'Skip',
    priceAsk: (name, amt, u) => `${name}: ${money(amt)} per ${u}. Is that right?`, newItem: 'New item',
    priceSaved: (name, amt, u) => `Saved. ${name}, ${money(amt)} per ${u}.`,
    priceSay: (name, amt, u) => `${name}: ${money(amt)} per ${u}.`,
    noPrice: name => `I don't know the price of ${name} yet. Say, for example, “${name} rate 10 rupees”.`,
    priceList: 'Price list', priceListHint: 'Or change by voice: “Parle G rate 12 rupees” or “new item Poha 50 rupees kilo”',
    counter: 'Counter mode', counterHint: 'Listening for the UPI soundbox',
    counterOnSay: 'Counter mode on. When the soundbox announces a UPI payment, I’ll mark it paid.', counterOff: 'Counter mode off.',
    upiAuto: (name, amt, bal) => `${money(amt)} received. Marked as paid by ${name}. ${bal > 0 ? `${money(bal)} still due.` : bal === 0 ? 'All settled.' : `${money(bal)} in advance.`} Say “wrong” if that’s not right.`,
    upiTitle: amt => `${money(amt)} received · from whom?`,
    upiAskSome: (amt, names) => `${money(amt)} received. ${names.join(' or ')}?`,
    upiAskAny: amt => `${money(amt)} received. Who paid?`,
    later: 'Later', laterSay: 'Okay, I’ll ask later.', otherCustomer: 'Someone else',
    unmatchedLine: (n, amt) => `${n} payment${n > 1 ? 's' : ''} not matched · ${amt}`, unmatchedSay: n => ` ${n} payment${n > 1 ? 's' : ''} still to match.`,
    why: { reminder: 'sent a reminder for this amount', asked: 'just asked their balance', exact: 'owes exactly this', recent: 'was just here' },
    consentTitle: name => `${name}, please say it`, consentLine: amt => `“Yes, ${money(amt)} on credit is right”`,
    consentPrompt: (name, amt) => `${name}, now please say: yes, ${money(amt)} on credit is right.`,
    getReady: 'Get ready…', recording: 'Recording…', consentDone: 'Done', consentSaved: 'Customer’s yes saved.',
    consentTag: 'Customer said yes', playConsent: 'Play customer’s yes', consentSetting: 'Record the customer’s yes on credit',
    noRecorder: 'Recording doesn’t work on this phone.',
    stockTitle: 'Stock', trendsBtn: 'Sales & trends', period: { day: 'Today', week: '7 days', month: '30 days' },
    stockAdded: list => `Stock added: ${list}.`, stockNow: (name, qty, u) => `${name} now ${qty} ${u}`,
    cashSaved: (items, amt) => `${items}, ${money(amt)} cash sale saved.`,
    lowItem: (name, qty, u) => `${name} ${qty} ${u}`, lowWarn: items => ` Only ${joinList(items, ' and ')} left. Time to reorder.`, outWarn: names => ` ${joinList(names, ' and ')} ${names.length > 1 ? 'are' : 'is'} out of stock. Time to reorder.`,
    lowCount: n => `${n} low`, lowTitle: 'Running low', allStocked: 'Everything is well stocked.',
    stockSay: (name, qty, u) => `${name}: ${qty} ${u} left.`,
    notTracked: name => `I don't have stock for ${name} yet. Say, for example, “50 packet ${name} aaya”.`,
    orderBtn: 'Send order on WhatsApp', orderMsg: (shop, lines) => `Hello, order from ${shop}:\n${lines.join('\n')}\nThank you!`,
    periodWord: { day: 'Today', week: 'This week', month: 'This month' },
    trendTopSay: (pw, name, qty, u, amt) => `${pw}, ${name} sold the most: ${qty} ${u}, ${money(amt)}.`,
    thenSay: names => ` Then ${joinList(names, ' and ')}.`,
    leastSay: (pw, names) => `${pw}, ${joinList(names, ' and ')} sold the least.`,
    salesSay: (amt, ch) => ` Total sales ${money(amt)}` + (ch === null ? '.' : `, ${ch >= 0 ? ch + '% more' : -ch + '% less'} than the period before.`),
    noSales: 'No sales recorded in this period.',
    salesTotal: 'Total sales', cashLbl: 'Cash', creditLbl: 'Credit', paidLbl: 'Collected', topItems: 'Sold most', slowItems: 'Sold least',
    topCustomers: 'Most credit', vsPrev: ch => `${ch >= 0 ? '+' : ''}${ch}% vs before`, notSold: 'not sold',
    xrayBtn: 'How I understood', xrayHeard: 'The mic heard', xrayTyped: 'Typed',
    xrayPickedWhy: 'The mic offered several guesses. The one with the most complete name, amount and action was used.',
    xrayName: 'Customer', xrayExact: 'name matched: same sound key', xrayClose: 'close match, spelt differently', xrayNew: 'new customer',
    xrayTwo: 'two people with this name, so it asked', xrayNumbers: 'Numbers',
    xrayRole: { amount: 'amount', qty: 'quantity', replaced: 'replaced by the correction', other: 'ignored' },
    xrayAmount: 'Amount', xrayBill: 'no amount was said, so it is the bill for the items', xrayType: 'Credit or paid',
    xrayDefault: 'no clear word, so taken as credit', xrayItemsCredit: 'goods handed to the customer, so credit', xrayItems: 'Items',
    xraySplit: 'One sentence, split into separate entries', xrayFoot: 'All of this ran on this phone. No AI API: our own engine for names, numbers and language.',
    remindOneTitle: name => `Remind ${name}`,
    remindOneSay: (name, amt) => `${name} owes ${money(amt)}. The message is ready, press the green button.`,
    noPhone: name => `No number saved for ${name}, so WhatsApp will ask you to pick the contact. To add it, say: “${name} number …”`,
    phoneTitle: 'Mobile number', phoneAsk: (name, spoken) => `${name}'s number is ${spoken}. Is that right?`,
    phoneSaved: name => `Saved ${name}'s number. Reminders will now go straight to them.`,
    phoneSay: (name, spoken) => `${name}'s number is ${spoken}.`,
    phoneAgain: name => `I didn't catch all of ${name}'s number. Say the ten digits, for example “${name} number 98765 43210”.`,
    langNow: 'Okay, let’s talk in English.',
    fullNote: 'Full balance paid, the account will be settled', fullPrefix: 'The full balance. ', xrayFull: amt => `No amount was said, but “all of it”, so the full balance of ${amt}`,
    shortTitle: 'Not enough stock', shortItem: (name, asked, avail) => `${name}: asked ${asked}, only ${avail} in stock`,
    shortSayItem: (name, avail) => `only ${avail} ${name} in stock`, shortSay: items => `Not enough stock: ${items.join(', ')}. Billed for what’s there. `,
    shortHint: 'Tap − / + to change the count', outOfStock: names => `${joinList(names, ' and ')} ${names.length > 1 ? 'are' : 'is'} out of stock. Nothing saved.`,
    corrected: 'Corrected', fixSay: (from, to) => `Got it, not ${from}, ${to}. `,
    batchTitle: n => `Save these ${n} entries?`,
    batchLine: r => r.type === 'credit' ? `${r.name}, ${money(r.amount)} on credit` : `${r.name} paid ${money(r.amount)}`,
    batchReadback: (lines, n) => `${n} entries. ${lines.join('. ')}. Is that right?`,
    batchSaved: n => `Saved ${n} entries.`,
    topTitle: m => (m === 'oldest' ? 'Oldest dues' : 'Who owes the most'),
    topSay: (m, rows) => {
      const [a, ...rest] = rows;
      const since = d => (d <= 0 ? 'since today' : `for ${d} ${d === 1 ? 'day' : 'days'}`);
      const first = m === 'oldest' ? `${a.name} has owed the longest: ${money(a.bal)}, ${since(a.days)}.` : `${a.name} owes the most: ${money(a.bal)}.`;
      return first + (rest.length ? ` Then ${joinList(rest.map(r => `${r.name}, ${m === 'oldest' ? since(r.days) : money(r.bal)}`), ' and ')}.` : '');
    },
    savedIn: s => `${s} s`,
    entryDesc: (name, e) => `${name}, ${money(e.amount)} ${e.type === 'credit' ? 'credit' : 'paid'}`,
    reminderMsg: (name, amt, shop, upi, link) =>
      `Hello ${name}, you have ${money(amt)} due at ${shop}.` + (upi ? `\nYou can pay by UPI: ${upi}\n${link}` : '') + `\nThank you!`
  }
};

export function t(lang) { return T[lang] || T.hi; }

export function dateLabel(ts, lang, now = Date.now()) {
  const d = new Date(ts), n = new Date(now);
  const day = x => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((day(n) - day(d)) / 86400000);
  const time = d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true }).replace(/\s?(am|pm)/i, (m, p) => ' ' + p.toLowerCase());
  const L = t(lang);
  if (diff === 0) return `${L.today}, ${time}`;
  if (diff === 1) return `${L.yesterday}, ${time}`;
  return `${d.getDate()} ${MONTHS[lang] ? MONTHS[lang][d.getMonth()] : MONTHS.en[d.getMonth()]}, ${time}`;
}

/** Text for the speech synthesiser: "₹1,140" read as "1140 रुपये" so every voice says it right. */
export function speakable(text, lang) {
  const word = lang === 'en' ? 'rupees' : 'रुपये';
  // A comma counts as part of the number only between digits: "₹1,140" but not "₹240, ₹250".
  return String(text).replace(/₹\s?(\d+(?:,\d+)*(?:\.\d+)?)/g, (m, n) => `${n.replace(/,/g, '')} ${word}`).replace(/“|”/g, '');
}
