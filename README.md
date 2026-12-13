# Bolo Khata · बोलो खाता

**A voice-first credit ledger for India's small shops.** The shopkeeper says the entry the way they already talk, *"सुनीता दीदी का 240 उधार लिख दो, आटा और तेल"*. Bolo Khata reads it back, hears "हाँ", and saves it.

Theme: **Livelihoods and small business**

**▶ Live:** https://saiesh0007.github.io/voiceindia/ (open in Chrome or Edge, allow the mic) · API: https://bolo-khata-api.onrender.com · demo shop **9000000001**, PIN **1234** (add `?reset` for fresh demo data)

**Architecture:** [docs/architecture.svg](docs/architecture.svg) · **API:** [docs/API.md](docs/API.md)

---

## The problem

India's kirana stores, vegetable vendors and chai stalls run on *udhaar* (informal credit). Most shops keep it in a paper notebook, or in the owner's memory. Entries get missed during a rush, smudged notes turn into "I already paid" arguments, and asking a neighbour for money face-to-face is awkward. Khata apps exist, but they expect a shopkeeper with one hand on the scale to stop, open a form, find a contact and type an amount.

Bolo Khata replaces the form with one spoken sentence.

## Run it

No API keys, no accounts, no build step.

```bash
docker compose up
```

Then open **http://localhost:8080** in **Chrome or Edge** and allow the microphone.

No `.env` is needed. [.env.example](.env.example) lists the only setting, the optional `PORT` (default 8080).

Without Docker, any static server works: `cd app && python -m http.server 8080`.

| Want to… | Do this |
|---|---|
| Start fresh with demo data | open `http://localhost:8080/?reset` |
| Skip the language screen | add `?lang=hi`, `?lang=mr` or `?lang=en` |
| Talk on a laptop | hold the **Space** bar, or hold the mic button |
| Try it without a mic | tap **लिखकर / Type** and use the example sentences |
| Time an entry (for a live race) | add `?timer`: a stopwatch runs from the mic press to the saved entry |

> **Browser support.** Voice uses the browser's built-in Web Speech API: Chrome, Edge and Safari support it, Firefox doesn't. In Chrome, speech recognition is done by the browser vendor's speech service, so it needs internet. **The ledger itself works offline**, and typing or hand entry works in every browser.

## The core flow (what to try)

1. **Hold the mic** and say: *"सुनीता दीदी का 240 उधार लिख दो, आटा और तेल"*
2. The words appear live, then chips show what was understood: **सुनीता दीदी · ₹240 · उधार**
3. A card reads it back aloud: *"सुनीता दीदी, ₹240 उधार, आटा और तेल। सही है?"* It also shows the balance change, **₹900 → ₹1,140**
4. Say **"हाँ"**. It saves, chimes and says *"लिख दिया। सुनीता दीदी का कुल बाकी ₹1,140।"* An **Undo** button stays on screen for 7 seconds

Other things you can say:

| Say | What happens |
|---|---|
| *(button on home)* **“मुनीम जी” बोलकर बिना हाथ लगाए चलाएँ** | Hands-free mode. The app listens all day and acts only when it hears **"मुनीम जी"**: *"मुनीम जी, सुनीता 200 उधार"* opens the read-back card, *"हाँ"* saves it, no tap at all. Say only *"मुनीम जी"* and it answers *"जी, बोलिए?"* and listens right in its bar (no full-screen view). The task decides where to go: *"मुनीम जी, स्टॉक दिखाओ"*, *"प्रोफ़ाइल खोलो"*, *"उधार वाले दिखाओ"*, *"बिक्री दिखाओ"*, *"सुनीता का खाता खोलो"*, *"होम पर चलो"* open those screens. *"मुनीम जी बंद करो"* turns it off. Everything else said at the counter is ignored |
| सुनीता को 5 पैकेट केचप, एक केचप 10 रुपये का | **₹50**, not ₹10: a price said for one item (हर, प्रति, एक का, वाला, के हिसाब से, प्रत्येकी, each, per) is multiplied by the quantity, and a new item is learned at ₹10 a packet. "कुल 50 रुपये" stays a total |
| *(first screen)* **मुनीम जी से बात करें** | One tap and मुनीम जी takes over: says what Bolo Khata does in one line, asks the language (no answer: Hindi; the choice is remembered), then "दुकानदार या ग्राहक?", "new or existing account?", and every field one at a time (name, shop name, mobile number, the shop's code, PIN), reading back names and numbers for a "हाँ" and asking a new PIN twice. The PIN is never read aloud. It fills the form on screen as it goes, then registers or logs in; a wrong PIN is asked again. The login screen has the same button for returning users. After login मुनीम जी stays on, for shopkeepers and customers ("मुनीम जी, मेरा कितना बाकी है?"); "मुनीम जी बंद करो" or the bar turns it off, and the app remembers the choice for that account. Customers can also order ("शर्मा किराना से 2 मैगी मँगाना है" → read back → "हाँ" sends it), say "मैंने 200 भेज दिए", "20 तारीख तक दूँगा", "आखिरी एंट्री गलत है", "सामान नहीं मिला" or "ऑर्डर रद्द करो"; the shop's मुनीम जी reads each message out ("₹200 भेज दिए। जमा लिखूँ?" → "हाँ"). Browsers only let a page speak after a tap, hence the one tap |
| *(first screen)* **अपने-आप पहचानें** | No language picked: the first clear Hindi, Marathi or English sentence (spoken or typed, by the shopkeeper or a customer) sets the app's language. "भाषा पहचानी: मराठी · बदलें" stays on screen; Settings (or भाषा in the customer's app) changes it any time |
| रमेश ने 500 जमा किए | Two customers are called Ramesh, so it asks **"कौन से रमेश?"** Answer "एक", "दो" or "दूधवाले" |
| गणेश कुलकर्णी 100 उधार · Kavita Sharma 200 udhaar | Full names count. A surname that isn't the existing customer's makes a new customer (*Ganesh Kulkarni* is not *Ganesh Patil*). When the existing customer has no surname (*Kavita*), it asks which one and offers *"नया ग्राहक Kavita Sharma"*. The new customer keeps the whole name |
| विकास का उधार लिख दो | No amount was heard, so it asks only **"कितने रुपये?"** |
| सुनीता दीदी का 240, नहीं नहीं, 250 उधार | Fixes itself mid-sentence: saves ₹250, shows ~~₹240~~ → ₹250 and says *"ठीक है, ₹240 नहीं, ₹250"* |
| सुनीता नहीं, आशा ताई का 300 · रमेश सोनी का 500 उधार नहीं, जमा | The same works for the person, for credit vs payment, and for items (*"आटा नहीं, चावल"*) |
| सुनीता दीदी का 240 उधार और रमेश सोनी ने 500 जमा किए, और फ़ातिमा बी का 80 | Several entries in one breath: one card lists all three with balances, one "हाँ" saves them, one Undo removes them |
| सबसे ज़्यादा बाकी किसका है? · सबसे पुराना बाकी किसका है? | Says who owes the most (or longest), shows the top three and offers a WhatsApp reminder |
| सुनीता ने पूरा हिसाब चुकता कर दिया · Sunita paid everything | A payment of everything owed: fills in her current balance (₹900) instead of asking how much, reads it back as *"पूरा बाकी"*, and settles her account after "हाँ". If nothing is owed, it says so |
| *(during read-back)* नहीं, 350 | Corrects the amount and reads it back again |
| *(any reminder)* | WhatsApp gets an account statement (हिसाब पर्ची): shop, statement number, date, customer and shop phone, every entry since the account was last clear with items as quantity × rate = amount, totals and the balance due, in the customer's language, plus the UPI link. It's a statement of account, not a GST tax invoice |
| *(button)* हिसाब पर्ची PDF भेजें | The same statement as an A4 PDF, made on the phone and shared straight to WhatsApp through the share sheet (saved to the phone where sharing files isn't supported) |
| *(a payment that clears all udhaar)* | "मोहन जी का पूरा हिसाब चुकता!": the app offers a **no-dues receipt (बेबाकी रसीद)** as WhatsApp text or a PDF, with a receipt number, the date and time, and "कोई उधार बाकी नहीं". The customer keeps it as proof if anyone later says money is due. It stays on the customer's page, and the customer can download the same receipt (same number) in their own app. Hands-free, the app just says it and keeps listening |
| *(a customer orders in their app: "4 पारले जी, 2 मैगी")* | The order opens on the shop's phone by itself and **मुनीम जी reads it out**: each item against the stock (in stock, short, out, not in the list), the bill from the price list, what the customer already owes and for how long, any promised date, then *"मंज़ूर करूँ?"*. "हाँ" writes it as udhaar (stock taken out); "नहीं" declines it. Works hands-free too, and "मुनीम जी, ऑर्डर दिखाओ" opens the orders page. The customer then marks it **मिल गया / नहीं मिला** with feedback, which the shop sees |
| *(customer's app → दुकान से बात करें)* | Besides ordering, the customer can flag an entry as wrong (**गलत है?**), say **पैसे भेज दिए** (the shop taps "जमा लिखें"), promise a date (**कब तक दूँगा**; reminders skip them until then), and download their **full statement PDF**. Their app shows each entry's items with price, how many days the udhaar has been due (a warning after 7), and the shop's hours next to the online dot |
| *(Settings → दुकान की प्रोफ़ाइल)* | The shop's logo, a photo of the shop front, the address and its pin on the map ("मैं दुकान पर हूँ" takes the phone's location). The logo appears in the app header, the browser tab and the statement PDF; customers see the logo, photo, address, map and a directions button in their app. Photos are shrunk on the phone first |
| *(every 7 days)* | The home screen offers to remind everyone who owes and hasn't been reminded in a week; one tap opens the list, each message one tap to send. "Remind me tomorrow" snoozes it a day |
| सुनीता को रिमाइंडर भेजो · सुनीता का नंबर 98765 43210 | A reminder for one person, ready to send with one tap (browsers only open WhatsApp after a tap). A number said digit by digit, in figures or words, in Hindi, Marathi or English, is read back and saved, and reminders then go straight to that person |
| मराठी में बोलो · काउंटर मोड चालू करो | Switches language, or counter mode on and off, by voice |
| *(on any read-back card)* **कैसे समझा?** | Shows the working: every guess the mic offered and why one was used, the sound key that matched the name (*Suneeta → sunita → सुनीता दीदी*), which words became the amount or a quantity, and which words made it udhaar or jama. All on the phone, no AI API |
| सुनीता दीदी को 4 पैकेट पारले जी और 2 मैगी | Items with quantities become a priced bill (4 × ₹10 + 2 × ₹15 = ₹70). With no amount said, the bill is the amount; a spoken amount still wins and the item total is shown next to it. Works with "आधा किलो चीनी", "एक दर्जन अंडे", "50 का पारले जी" |
| सुनीता को 2 पैकेट Bourbon | An item the shop hasn't taught yet: asks *"Bourbon का भाव, एक पैकेट का?"* once and remembers it |
| पारले जी का भाव 12 रुपये · नया सामान पोहा 50 रुपये किलो | Sets a price or adds the shop's own item by voice. Price list in settings |
| Paytm पर ₹900 प्राप्त हुए | Matches a UPI soundbox payment to a customer: a reminder sent for that amount, a balance just asked, an exact due. One clear match is saved and announced with undo; a tie is asked by name (*"विकास के या रमेश भैया के?"*); "बाद में" keeps it in a not-matched list |
| *(speaker button)* Counter mode | Listens for the soundbox hands-free all day, ignores shop talk, and takes "गलत" right after a match as undo |
| *(after an udhaar entry)* | The customer says "हाँ" in their own voice; the clip stays on the phone with the entry, for any later dispute |
| 50 पैकेट पारले जी आया · 4 पारले जी नकद | Stock in, and cash sales; udhaar with items takes stock off the shelf too. Low stock is spoken: *"मैगी सिर्फ़ 10 पैकेट बचे हैं, ऑर्डर कर लीजिए"* |
| 5 मैगी खराब हो गई · 3 पारले जी कम करो · remove 5 maggi | Stock out **without a sale** (damaged, expired, returned to the supplier). Never below zero: taking out more than there is stops at 0 and says how many there were. Nothing goes into anyone's khata |
| पारले जी का स्टॉक 40 है · मैगी 20 पैकेट बची है · मैगी खत्म हो गई | Sets the exact count after counting the shelf, or marks an item finished. *"क्या मैगी खत्म हो गई?"* only asks; *"खत्म होने वाली है"* changes nothing |
| नया सामान पोहा 10 किलो आया | A new item learned from the stock that arrived: name, unit and count. Every stock change is said back with an **Undo**, and *"गलती हो गई"* right after it undoes it. All of these work hands-free after *"मुनीम जी"* too |
| *(bottom bar)* **स्टॉक** | The inventory page: every counted item with − / + and a box to type the count, low and finished items first, "गिनती शुरू करें" for the rest, a form for a new item (name, unit, price, opening count), the price list and the supplier order on WhatsApp. The bottom bar is **लिखकर · स्टॉक · 🎤 · दुकान · हाथ से**; **दुकान** opens the shop profile |
| *(bottom bar, left to right)* | **ऑर्डर** · **स्टॉक** · the big mic · **लिखकर** · **हाथ से**. Tap the shop's logo at the top left for the shop profile. Messages can be closed with × or swiped away |
| सुनीता को 13 मैगी *(12 in stock)* | Never bills more than the shelf holds: bills 12, says *"मैगी स्टॉक में सिर्फ़ 12 पैकेट हैं"*, shows the stock on the card, and − / + let the shopkeeper change the count (capped at the stock). Shared across one sentence, so two customers can't both take the last packets; nothing in stock means nothing saved |
| कौन सा सामान कम है? · इस हफ़्ते सबसे ज़्यादा क्या बिका? | Low stock with a one-tap WhatsApp order to the supplier; sales trends for today, 7 days and 30 days: most and least sold, cash vs udhaar, top customers, change from the period before |
| मोहन जी का 24000 उधार | A large or unusual amount gets a second "पक्का?" check |
| सुनीता का कितना बाकी है? | Opens her ledger and says the balance and how many days it's been due |
| आज का हिसाब | Today's credit, collections and total due |
| सबको रिमाइंडर भेज दो | Reminder list. Each customer gets a WhatsApp message in their language, with a UPI payment link |
| गलत हो गया | Removes the last entry after a spoken confirmation |
| Marathi: आशा ताईंच्या नावावर 300 उधार लिहा | Works the same in Marathi |
| English/Hinglish: Ramesh Soni paid 300 | Works the same in English |

## How it handles real shops

| Challenge | What Bolo Khata does |
|---|---|
| **Noise** (traffic, customers, TV) | Push-to-talk, so it only listens when asked, and a live transcript shows what it heard |
| **Mixed languages** ("Sunita ko two forty likho") | Every word is reduced to a phonetic key that's the same across scripts and spellings: *सुनीता*, *Sunita* and *Suneeta* all become `sunita` |
| **Spoken numbers** | Digits, Hindi number words 0–99 (*चालीस*, *पच्चीस*), *सौ/हज़ार/लाख*, *ढाई, डेढ़, साढ़े, पौने, सवा*, Marathi *दोनशे, पाचशे, दीड*, and English ("two forty") |
| **"लिख दो"** isn't the number 2 | Ambiguous words like *do* count as numbers only next to another number ("do sau") |
| **Quantities** ("दो किलो चावल 120 रुपये") | A number followed by a unit is a quantity, not the amount |
| **Who paid whom** | "विकास **ने** 300 दिए" is a payment and "विकास **को** 300 का सामान दिया" is credit |
| **Misheard input** | Uses the recogniser's top 4 guesses and picks the most complete parse. It never saves silently: every entry is read back. A missing piece gets one short follow-up question, not "say it all again" |
| **Two people, same name** | Asks which one, with numbers to answer by voice |
| **Big misheard amounts** | Above ₹5,000, or 10× the customer's usual amount, it confirms twice |
| **Still not understood** | After two misses it offers typing or hand entry. The shopkeeper is never stuck |
| **Self-corrections** ("240… नहीं नहीं, 250") | What comes after the last "नहीं / sorry / matlab" replaces only what it names (amount, person, credit/payment or items); the rest is kept. A "नहीं" with nothing after it changes nothing |
| **Several entries at once** | Splits at commas and "और / and / आणि / फिर", then glues back any piece with no person in it, so "आटा और तेल" and "two hundred and forty" stay whole. Only splits when every piece is a full entry |
| **Disputes later** | Every entry keeps what was said, the time and how it was entered |

## How it works

![Bolo Khata architecture](docs/architecture.svg)

```
mic ──► Web Speech API (hi-IN / mr-IN / en-IN, top 4 guesses)   ◄── "मुनीम जी" wake word (hands-free)
         │
         ▼
   translit.js   Devanagari → Latin, then a phonetic key (script- and spelling-proof)
         │
         ▼
   parser.js     numbers · intent · customer (phonetic, full names) · items · corrections · confidence
         │
         ▼
   app.js        missing piece? ask for just that one · read back · listen for "हाँ"
         │
         ▼
   store.js      ledger on the phone (localStorage, works offline)
         │                    ├──► WhatsApp statement (text or PDF) + UPI link
         ▼                    └──► customer's own "हाँ" kept as a voice clip
   api.js ──► Node server (Render) ──► PostgreSQL (Neon): backup, logins, customer app, admin
```

The voice understanding runs **on the phone**, with **no AI API**: no per-entry cost, and it keeps working offline. The server only stores and syncs: backup, logins for shopkeepers, customers and the admin, the shop profile, and whether the shop is online right now.

## What it depends on

- **Browser speech recognition** (Chrome, Edge, Safari) and **speech synthesis** for replies. Hindi and English voices are widely available. Marathi replies fall back to a Hindi voice where there's no Marathi voice.
- **WhatsApp** (via `wa.me` links and the phone's share sheet) and any **UPI** app (via `upi://pay` links) for reminders and collection. No WhatsApp Business account.
- **The server** (Node 22 on Render) and **PostgreSQL** (Neon) for backup and accounts. The app keeps working without them; changes are sent when the connection is back.
- **OpenStreetMap** for the shop's map (no key).

## Accounts and the server

Three kinds of account, all with their own login:

| Who | Logs in with | Sees |
|---|---|---|
| **Shopkeepers** (many) | phone + 4–6 digit PIN, **once a day** (the session ends at midnight, India time) | their own shop: everything above |
| **Customers** (many) | phone + PIN, after activating with a one-time code from any of their shops | every shop where they owe or have paid, with entries and a UPI pay button. A **green dot** next to a shop's name means the shopkeeper is logged in with the app open right now; **red** means not (with the words "दुकान ऑनलाइन" / "दुकान ऑफ़लाइन"). **बोलकर पूछें**: "मेरा कितना बाकी है?", or a shop's name to open it and hear its balance. A language picker, and the no-dues receipt for a cleared shop |
| **Admin** (one) | username + password, at `/admin.html` | totals across shops, daily logins, shops; can disable an account or reset a PIN. Customer numbers are masked and no customer ledger is shown |

The phone stays the main copy and keeps working offline. When a shopkeeper is logged in, every change is backed up to the server a moment later, and logging in on a new phone brings the ledger back. One phone never uploads one shop's ledger into another shop's account, and logging out clears the shop from the phone.

**Database:** PostgreSQL on [Neon](https://neon.com) (project linked in `neon.ts`, work on a `dev` branch). Money is `numeric`, stock can't go below zero, and loading or backing up a whole ledger is one database round trip ([server/migrations](server/migrations)).

**Security:** PINs and passwords are stored as scrypt hashes; session tokens are random and only their hash is stored. Five wrong PINs lock an account for 15 minutes, and failed logins are limited per IP (only failures count, since many phones share an IP on mobile networks). A customer can only activate an account with a code their shop gives them, which proves the phone number is theirs.

**Run it** (Node 22+):

```bash
neon init                     # once: writes the database credentials to .env.local (never committed)
cd server && npm install
cp .env.example .env          # set ADMIN_USERNAME and a long ADMIN_PASSWORD
npm run migrate               # creates the tables and the admin account
SEED_DEMO=true npm start      # http://localhost:8787 (app + API); demo shop 9000000001, customer 9000000002, PIN 1234
npm test                      # 14 API tests against the database
```

**API reference, with request and response examples:** [docs/API.md](docs/API.md). Every route is in [server/src/routes.js](server/src/routes.js): `/api/auth/*` (register, login, logout, change PIN), `/api/shop/*` (ledger sync, shop profile, customers, invites, entries, items and prices, stock, cash sales, reminders, UPI matching, unmatched payments, summary, trends), `/api/me/*` (the customer's shops) and `/api/admin/*` (stats, shops, logins, users).

## Tests

```bash
node --test tests/parser.test.mjs tests/offscript.test.mjs
```

There are 62 tests, including **177 off-script sentences** (plain English, messy Hinglish, fillers, wrong word order, unknown names, small talk) in [tests/offscript.test.mjs](tests/offscript.test.mjs). Seven check the no-dues receipt ([tests/receipt.test.mjs](tests/receipt.test.mjs)) and seven the price said for one item, opening screens by voice, language detection, getting started by voice and the date and amount in "I'll pay by …" ([tests/voice.test.mjs](tests/voice.test.mjs)). The other 47 cover Hindi, Marathi, Hinglish and English sentences: number words, two customers with the same name, full names and surnames, the "मुनीम जी" wake word, quantities vs amounts, payment vs credit, self-corrections, several entries in one sentence, "who owes the most", items, quantities and prices, UPI soundbox matching, inventory by voice (stock in and out, setting a count, finished items, new items, never a person), stock and sales trends, yes/no replies and the demo data. The server has 14 API tests against a real database (`cd server && npm test`). CI also builds the Docker image and checks that it serves the app.

## Project layout

```
app/                 the whole app (static files, no build step)
  index.html  admin.html  styles.css  sw.js  manifest.webmanifest
  js/app.js          screens, the voice flow, hands-free mode, profile, customer app
  js/parser.js       understanding a sentence (intents, numbers, names, items, wake word)
  js/translit.js     Devanagari ↔ Latin and phonetic keys
  js/i18n.js         Hindi, Marathi and English text and spoken replies
  js/store.js        the on-device ledger
  js/api.js          talking to the server: login, backup
  js/voice.js        speech recognition, speech synthesis, chime
  js/pricing.js  insights.js  match.js   bills, stock and trends, UPI matching (shared with the server)
  js/recorder.js     the customer's recorded "हाँ"
  js/statement-pdf.js  images.js   the statement PDF; shrinking photos on the phone
  js/receipt.js      the no-dues receipt: which payment cleared the udhaar, its number
  js/langdetect.js   which language a sentence is in (Hindi, Marathi, English)
  js/admin.js        the admin dashboard
  js/data.js         demo shop and item names
server/              Node 22 API (node:http, pg): routes, auth, ledger, migrations, tests
tests/               parser tests (node:test, no dependencies)
docs/                API.md, architecture.svg, the finale deck, Round 1 write-ups
render.yaml, Dockerfile, docker-compose.yml, nginx.conf
```

## Limits and what's next

- **Languages:** Hindi, Marathi and English/Hinglish today. Tamil and Bengali are next: they need their own number words and keyword lists, and the script-to-key layer is already built to take them.
- **Speech recognition** relies on the browser's engine. An on-device Indic model (for example, AI4Bharat IndicConformer) would make voice work offline in villages with weak signal.
- **Hands-free mode** works while the app is open on screen. Listening in the background, and a wake word detected fully on the phone, need the native app (the Flutter app is in progress).
- **Two phones on one shop** at the same time: the last backup wins. A per-entry merge is the next step for family shops.
- **Fully automatic WhatsApp reminders** need the WhatsApp Business API; today the app prepares each message and the shopkeeper sends it with one tap.

---

Team Spectrum · Scaler × Wispr finale build
