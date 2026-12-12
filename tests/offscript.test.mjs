// Off-script sentences: how a stranger (or a mentor) actually talks to the app.
// Each row: [sentence, intent, amount, who, extra]. who is the customer's
// latin name, 'NEW:Name' for a new customer, 'CAND' when two people share the
// name, or null. A null amount on an item sentence means the bill supplies it.
// Run: node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseCommand } from '../app/js/parser.js';
import { CUSTOMERS } from '../app/js/data.js';

const CASES = [
  // ---- plain English
  ['give Sunita 200 on credit', 'add_credit', 200, 'Sunita didi'],
  ['Sunita took 200 rupees', 'add_credit', 200, 'Sunita didi'],
  ['Sunita paid 500', 'add_payment', 500, 'Sunita didi'],
  ['Ramesh Soni gave me 300', 'add_payment', 300, 'Ramesh Soni'],
  ['I gave Vikas 150', 'add_credit', 150, 'Vikas'],
  ['I gave 150 to Vikas', 'add_credit', 150, 'Vikas'],
  ["add 300 to Mohan's account", 'add_credit', 300, 'Mohan ji'],
  ["put 120 on Fatima's khata", 'add_credit', 120, 'Fatima bi'],
  ['Asha owes 420', 'add_credit', 420, 'Asha tai'],
  ['Asha owes me 420 rupees', 'add_credit', 420, 'Asha tai'],
  ['how much does Vikas owe', 'check_balance', null, 'Vikas'],
  ["what's Mohan's balance", 'check_balance', null, 'Mohan ji'],
  ["show me today's total", 'daily_summary', null, null],
  ['remind everyone', 'send_reminders', null, null],
  ['undo that', 'undo', null, null],
  ['delete the last entry', 'undo', null, null],
  ['that was wrong', 'undo', null, null],
  ['Sunita returned 200', 'add_payment', 200, 'Sunita didi'],
  ['received 500 from Ganesh', 'add_payment', 500, 'Ganesh Patil'],
  ['new customer Kavita 300 credit', 'add_credit', 300, 'NEW:Kavita'],
  ['two hundred for Sunita', 'add_credit', 200, 'Sunita didi'],
  ['Mohan ji one thousand two hundred credit', 'add_credit', 1200, 'Mohan ji'],
  ['credit Sunita 75', 'add_credit', 75, 'Sunita didi'],
  ['Fatima paid back 100', 'add_payment', 100, 'Fatima bi'],
  ['Vikas cleared 650', 'add_payment', 650, 'Vikas'],
  ['Ganesh settled his dues', 'add_payment', null, 'Ganesh Patil'],
  ['Sunita 1k credit', 'add_credit', 1000, 'Sunita didi'],
  ['Sunita 1.5k', 'add_credit', 1500, 'Sunita didi'],
  ['Sunita 240.50 credit', 'add_credit', 240.5, 'Sunita didi'],
  ['Sunita Rs 240', 'add_credit', 240, 'Sunita didi'],
  ['Sunita ₹ 240', 'add_credit', 240, 'Sunita didi'],
  ['who owes me money', 'daily_summary', null, null],
  ['what is the total due', 'daily_summary', null, null],
  ['send a reminder to everyone', 'send_reminders', null, null],

  // ---- messy Hinglish
  ['haan toh Sunita didi ka 240 likh dena', 'add_credit', 240, 'Sunita didi'],
  ['arre Sunita ko do sau ka saman diya', 'add_credit', 200, 'Sunita didi'],
  ['Sunita ne aaj 500 de diye', 'add_payment', 500, 'Sunita didi'],
  ['Sunita ke khate mein 300 daal do', 'add_credit', 300, 'Sunita didi', { items: [] }],
  ['Sunita ka hisaab batao', 'check_balance', null, 'Sunita didi'],
  ['Sunita ka kitna hua', 'check_balance', null, 'Sunita didi'],
  ['kitna baaki hai Sunita ka', 'check_balance', null, 'Sunita didi'],
  ['Ramesh ka 500', 'add_credit', 500, 'CAND'],
  ['Vikas bhai 150 likho', 'add_credit', 150, 'Vikas'],
  ['Mohan uncle ne 1000 jama karaye', 'add_payment', 1000, 'Mohan ji'],
  ['sunita didi pe 240 chadha do', 'add_credit', 240, 'Sunita didi'],
  ['Sunita didi ka udhar 240', 'add_credit', 240, 'Sunita didi'],
  ['Asha tai ke 420 aa gaye', 'add_payment', 420, 'Asha tai'],
  ['Asha tai se 420 mil gaye', 'add_payment', 420, 'Asha tai'],
  ['Vikas se 200 lene hain', 'add_credit', 200, 'Vikas'],
  ['umm Sunita... Sunita didi ka... 240', 'add_credit', 240, 'Sunita didi'],
  ['ek minute, Sunita ka 240', 'add_credit', 240, 'Sunita didi'],
  ['Sunita ka 200 kam karo', 'add_payment', 200, 'Sunita didi'],
  ['Sunita ke 200 kaat do', 'add_payment', 200, 'Sunita didi'],
  ['Sunita ka 200 cut karo', 'add_payment', 200, 'Sunita didi'],
  ['Sunita ne poora hisaab chukta kar diya', 'check_balance', null, 'Sunita didi'],
  ['Fatima bi ka 180 likh lo', 'add_credit', 180, 'Fatima bi'],
  ['Fatima ji ko 180 ka maal diya', 'add_credit', 180, 'Fatima bi'],
  ['bhaiya Vikas ka 50 aur likhna', 'add_credit', 50, 'Vikas'],
  ['Vikas ka 50 aur add karo', 'add_credit', 50, 'Vikas'],
  ['Mohan ji ka paisa aaya 500', 'add_payment', 500, 'Mohan ji'],
  ['Mohan ji ne online bheja 500', 'add_payment', 500, 'Mohan ji'],
  ['Mohan ji ne GPay kiya 500', 'add_payment', 500, 'Mohan ji'],
  ['Mohan ji ne 500 ka payment kiya', 'add_payment', 500, 'Mohan ji'],
  ['Sunita didi 240 udhaar par', 'add_credit', 240, 'Sunita didi'],
  ['Sunita didi ke naam pe 240', 'add_credit', 240, 'Sunita didi'],
  ['सुनीता दीदी के नाम 240 लिखो', 'add_credit', 240, 'Sunita didi'],
  ['सुनीता ने 500 रुपये दे दिए', 'add_payment', 500, 'Sunita didi'],
  ['सुनीता दीदी से 500 मिले', 'add_payment', 500, 'Sunita didi'],
  ['सुनीता का 500 आ गया', 'add_payment', 500, 'Sunita didi'],
  ['विकास के खाते में 300 डाल दो', 'add_credit', 300, 'Vikas', { items: [] }],
  ['मोहन जी का हिसाब बताओ', 'check_balance', null, 'Mohan ji'],
  ['मोहन जी का कितना हुआ', 'check_balance', null, 'Mohan ji'],
  ['आज कितना जमा हुआ', 'daily_summary', null, null],
  ['सबका हिसाब बताओ', 'daily_summary', null, null],
  ['किसका कितना बाकी है', 'daily_summary', null, null],
  ['सुनीता का 200 कम करो', 'add_payment', 200, 'Sunita didi'],
  ['सुनीता के 200 काट दो', 'add_payment', 200, 'Sunita didi'],

  // ---- unknown / new names
  ['Pooja ka 100 udhaar', 'add_credit', 100, 'NEW:Pooja'],
  ['Rahul ne 50 diye', 'add_payment', 50, 'NEW:Rahul'],
  ['Anil Kumar ka 300', 'add_credit', 300, 'NEW:Anil Kumar'],
  ['पूजा का 100 उधार', 'add_credit', 100, 'NEW:Puja'],
  ['Pooja ka kitna baaki hai', 'check_balance', null, 'NEW:Pooja'],

  // ---- numbers
  ['Sunita ka dhai sau', 'add_credit', 250, 'Sunita didi'],
  ['Sunita ka sava sau', 'add_credit', 125, 'Sunita didi'],
  ['Sunita ka pandrah sau', 'add_credit', 1500, 'Sunita didi'],
  ['Sunita ka 2 hazaar 5 sau', 'add_credit', 2500, 'Sunita didi'],
  ['Sunita ka do hazaar paanch sau', 'add_credit', 2500, 'Sunita didi'],
  ['Sunita ka saade teen sau', 'add_credit', 350, 'Sunita didi'],
  ['Sunita ka two forty', 'add_credit', 240, 'Sunita didi'],
  ['Sunita ka do sau chaalis rupaye', 'add_credit', 240, 'Sunita didi'],
  ['सुनीता का ढाई हज़ार', 'add_credit', 2500, 'Sunita didi'],
  ['सुनीता का डेढ़ सौ', 'add_credit', 150, 'Sunita didi'],
  ['Sunita ka sau rupaye', 'add_credit', 100, 'Sunita didi'],
  ['Sunita ka hazaar rupaye', 'add_credit', 1000, 'Sunita didi'],

  // ---- Marathi
  ['सुनीता ताईंचे 200 उधार लिहा', 'add_credit', 200, 'Sunita didi'],
  ['गणेश ने 500 दिले', 'add_payment', 500, 'Ganesh Patil'],
  ['गणेशकडून 500 मिळाले', 'add_payment', 500, 'Ganesh Patil'],
  ['आशा ताईंना 300 चं सामान दिलं', 'add_credit', 300, 'Asha tai'],
  ['विकासचे किती बाकी आहे', 'check_balance', null, 'Vikas'],
  ['आजचा हिशोब सांगा', 'daily_summary', null, null],
  ['गणेश पाटील यांचे 500 जमा करा', 'add_payment', 500, 'Ganesh Patil'],
  ['मोहन जींचे दीडशे उधार', 'add_credit', 150, 'Mohan ji'],

  // ---- things that are not entries
  ['hello', 'unknown', null, null],
  ['kya haal hai', 'unknown', null, null],
  ['test test', 'unknown', null, null],
  ['mic check one two three', 'unknown', undefined, null],
  ['namaste', 'unknown', null, null],
  ['', 'unknown', null, null],

  // ---- soundbox variants
  ['₹500 received on Paytm', 'upi_received', 500, null],
  ['Paytm received 500 rupees', 'upi_received', 500, null],
  ['PhonePe payment received 500', 'upi_received', 500, null],
  ['Paytm पर पाँच सौ रुपये प्राप्त हुए', 'upi_received', 500, null],
  ['BharatPe par 1140 rupaye prapt hue', 'upi_received', 1140, null],

  // ---- items off-script
  ['Sunita ko ek Parle G aur do Maggi de do', 'add_credit', null, 'Sunita didi', { lines: [['parleg', 1], ['noodles', 2]] }],
  ['Sunita ne 2 kilo aata liya', 'add_credit', null, 'Sunita didi', { lines: [['atta', 2]] }],
  ['Vikas 5 ande le gaya', 'add_credit', null, 'Vikas', { lines: [['eggs', 5]] }],
  ['Mohan ji ko 1 kilo cheeni 46 rupaye', 'add_credit', 46, 'Mohan ji', { lines: [['sugar', 1]] }],
  ['half kg sugar for Asha', 'add_credit', null, 'Asha tai', { lines: [['sugar', 0.5]] }],
  ['3 Maggi packets for Fatima', 'add_credit', null, 'Fatima bi', { lines: [['noodles', 3]] }],
  ['Sunita ko teen packet doodh', 'add_credit', null, 'Sunita didi', { lines: [['milk', 3]] }],
  ['Sunita ko 2 bread aur 6 ande', 'add_credit', null, 'Sunita didi', { lines: [['bread', 2], ['eggs', 6]] }],
  ['give Vikas 2 Maggi', 'add_credit', null, 'Vikas', { lines: [['noodles', 2]] }],
  ['Vikas bought 2 Maggi', 'add_credit', null, 'Vikas', { lines: [['noodles', 2]] }],
  ['सुनीता को एक लीटर दूध और एक ब्रेड', 'add_credit', null, 'Sunita didi', { lines: [['milk', 1], ['bread', 1]] }],
  ['Ramesh Soni 1 kilo dal 150', 'add_credit', 150, 'Ramesh Soni', { lines: [['dal', 1]] }],

  // ---- corrections, off-script
  ['Sunita ka 240, sorry 260', 'add_credit', 260, 'Sunita didi'],
  ['Sunita ka 500, I mean 50', 'add_credit', 50, 'Sunita didi'],
  ['Sunita ka 500 nahi yaar 50', 'add_credit', 50, 'Sunita didi'],
  ['Sunita no no Asha tai 300', 'add_credit', 300, 'Asha tai'],
  ['Asha tai ka 300... nahi 350 likho', 'add_credit', 350, 'Asha tai'],

  // ---- stock and trends, off-script
  ['Parle G ka stock kitna hai', 'stock_query', null, null],
  ['Maggi khatam ho gayi kya', 'stock_query', null, null],
  ['what is running low', 'stock_query', null, null],
  ['20 packet Maggi aa gaye', 'stock_in', null, null],
  ['aaj ki bikri kitni hui', 'sales_trend', null, null],
  ['what sold the most this month', 'sales_trend', null, null],
  ['sabse zyada kya bikta hai', 'sales_trend', null, null],
  ['10 Maggi cash mein bechi', 'cash_sale', null, null],
  // ---- a second batch, written after the fixes, to check nothing was tuned to the first
  ['Vikas ke 300 likh do bhai', 'add_credit', 300, 'Vikas'],
  ['bhai Sunita didi ka hisaab kitna hai', 'check_balance', null, 'Sunita didi'],
  ['Sunita ke account mein 150 jod do', 'add_credit', 150, 'Sunita didi'],
  ['Fatima ne 100 rupaye cash diye', 'add_payment', 100, 'Fatima bi'],
  ['Fatima bi ne 100 UPI se bheje', 'add_payment', 100, 'Fatima bi'],
  ['Asha tai ne apna pura udhaar chuka diya', 'add_payment', null, 'Asha tai'],
  ['Mohan ji se 2000 aane hain', 'add_credit', 2000, 'Mohan ji'],
  ['Ganesh ko 75 ka doodh diya', 'add_credit', null, 'Ganesh Patil'],

  ['Vikas 120', 'add_credit', 120, 'Vikas'],
  ['Sunita didi 500 jama', 'add_payment', 500, 'Sunita didi'],
  ['500 jama Sunita didi', 'add_payment', 500, 'Sunita didi'],
  ['jama karo 500 Sunita didi ke', 'add_payment', 500, 'Sunita didi'],
  ['udhaar 240 Sunita', 'add_credit', 240, 'Sunita didi'],
  ['Please add 240 for Sunita didi', 'add_credit', 240, 'Sunita didi'],
  ['Mark 500 paid for Ramesh Soni', 'add_payment', 500, 'Ramesh Soni'],
  ['Record a payment of 300 from Vikas', 'add_payment', 300, 'Vikas'],
  ['Vikas has paid 300', 'add_payment', 300, 'Vikas'],
  ['Fatima has taken goods worth 180', 'add_credit', 180, 'Fatima bi'],
  ['What does Asha owe', 'check_balance', null, 'Asha tai'],
  ['Show Sunita', 'check_balance', null, 'Sunita didi'],
  ['open Mohan ji', 'check_balance', null, 'Mohan ji'],
  ['today summary please', 'daily_summary', null, null],
  ['how much credit today', 'daily_summary', null, null],
  ['सुनीता दीदी ने आज 300 जमा कराए', 'add_payment', 300, 'Sunita didi'],
  ['मोहन जी को दो सौ का राशन दिया', 'add_credit', null, 'Mohan ji'],
  ['मोहन जी ने दो सौ लौटाए', 'add_payment', 200, 'Mohan ji'],
  ['विकास का पाँच सौ पचास', 'add_credit', 550, 'Vikas'],
  ['फ़ातिमा बी का एक सौ अस्सी', 'add_credit', 180, 'Fatima bi'],
  ['रमेश सोनी से पाँच सौ आ गए', 'add_payment', 500, 'Ramesh Soni'],
  ['आशा ताईंनी 200 दिले', 'add_payment', 200, 'Asha tai'],
  ['गणेशला 100 चं सामान दिलं', 'add_credit', 100, 'Ganesh Patil'],
  ['Sunita ka 2.5k', 'add_credit', 2500, 'Sunita didi'],
  ['Sunita 250 rs', 'add_credit', 250, 'Sunita didi'],
  ['Sunita 250/-', 'add_credit', 250, 'Sunita didi'],
  ['Sunita ko 2 Maggi aur 1 ande ki tray', 'add_credit', null, 'Sunita didi'],
  ['ok', 'unknown', null, null],
  ['thank you', 'unknown', null, null],
  ['band karo', 'unknown', null, null],
  ['kuch nahi', 'unknown', null, null],
];

test(`${CASES.length} off-script sentences`, () => {
  const fails = [];
  for (const [text, intent, amount, who, extra = {}] of CASES) {
    const p = parseCommand(text, CUSTOMERS);
    const got = p.customer ? p.customer.latin : p.newName ? 'NEW:' + p.newName.latin : p.candidates.length > 1 ? 'CAND' : null;
    const errs = [];
    if (p.intent !== intent) errs.push(`intent ${p.intent}`);
    if (amount !== undefined && p.intent !== 'multi' && p.amount !== amount) errs.push(`amount ${p.amount}`);
    if (who !== undefined && got !== who) errs.push(`who ${got}`);
    if (extra.items && JSON.stringify(p.items) !== JSON.stringify(extra.items)) errs.push(`items ${p.items}`);
    if (extra.lines) {
      const l = (p.lines || []).map(x => [x.id, x.qty]);
      if (JSON.stringify(l) !== JSON.stringify(extra.lines)) errs.push(`lines ${JSON.stringify(l)}`);
    }
    if (errs.length) fails.push(`${text} -> ${errs.join(', ')}`);
  }
  assert.deepEqual(fails, []);
});
