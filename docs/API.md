# Bolo Khata API

The REST API behind Bolo Khata, for building another client such as a Flutter app. The source is [server/src/routes.js](../server/src/routes.js); the database tables are in [server/migrations](../server/migrations).

- **Base URL:** `https://bolo-khata-api.onrender.com/api`. Run it on your own machine at `http://localhost:8787/api` (see the README).
- **Format:** JSON request and response bodies. Send `Content-Type: application/json`.
- **Demo accounts:** shop `9000000001`, customer `9000000002`, second shop `9000000003`, all with PIN `1234`.

## Contents

1. [Basics: auth, errors, data conventions](#basics)
2. [Login and account](#login-and-account) · `/auth`
3. [Shopkeeper](#shopkeeper) · `/shop`
4. [Customer](#customer) · `/me`
5. [Admin](#admin) · `/admin`
6. [The ledger format used by sync](#the-ledger-format-used-by-sync)
7. [Features built in the app, from this data](#features-built-in-the-app-from-this-data): the account statement and its PDF, the weekly reminder prompt, hands-free "मुनीम जी", full names
8. [Notes for a Flutter app](#notes-for-a-flutter-app)

---

## Basics

### Authentication

Every login returns a `token`. Send it on every other request:

```
Authorization: Bearer <token>
```

| Role | Logs in with | Session length |
|---|---|---|
| `shopkeeper` | phone + PIN | until **midnight, India time**. A login in the last hour before midnight lasts until the next midnight |
| `customer` | phone + PIN | 30 days |
| `admin` | username + password | 12 hours |

When the session has ended, any call returns `401`. Show the login screen again. The login reply also gives `expiresAt`, so the app can check this itself.

- **Phone numbers:** 10 digits starting with 6–9. `+91…` and a leading `0` are accepted and removed.
- **PINs:** 4 to 6 digits.
- **Lockout:** five wrong PINs on one account lock it for 15 minutes (`429 locked`). After 50 failed logins from one IP address in 15 minutes, that IP gets `429 too_many_attempts`. Successful logins never count toward this.

### Errors

Every error has the same shape:

```json
{ "error": "insufficient_stock", "message": "Not enough stock", "short": [ ... ] }
```

`message` is optional. Some errors add extra fields, like `short` above.

| Status | Meaning | Common `error` codes |
|---|---|---|
| 400 | Bad input | `invalid_input`, `invalid_phone`, `invalid_pin`, `invalid_amount`, `invalid_price`, `invalid_qty`, `invalid_code`, `no_phone`, `no_known_items`, `invalid_state`, `invalid_json` |
| 401 | Not logged in, wrong credentials, or the session ended | `login_required`, `wrong_credentials` |
| 403 | Logged in with the wrong role, or the account is disabled | `forbidden`, `account_disabled` |
| 404 | Not found, or not yours | `no_shop`, `no_customer`, `no_entry`, `no_item`, `no_sale`, `no_payment`, `no_user`, `not_found` |
| 409 | Conflict | `phone_taken`, `has_entries`, `insufficient_stock`, `nothing_due`, `already_exists` |
| 413 | Body over 2 MB | `too_large` |
| 429 | Too many attempts | `locked`, `too_many_attempts` |
| 500 | Server or database problem; try again | `server_error` |

### Data conventions

- **IDs:** customers, entries, sales, items and unmatched payments are identified by a short string id (`c2`, `e17`, `s30`, …). The web app makes these ids itself; records created through the API get ids like `cmlab1x2k9f`. Shops and users use UUIDs.
- **Money:** a plain number in rupees, with up to 2 decimals (`240`, `37.5`).
- **Dates:** ISO 8601 strings in UTC (`2026-12-12T13:25:49.245Z`). The one exception is the [sync ledger format](#the-ledger-format-used-by-sync), which uses milliseconds since 1970 because the phone app stores them that way.
- **Languages:** `hi` (Hindi), `mr` (Marathi), `en` (English).
- **Item lines:** what was sold, in the shape the pricing code reads:

  ```json
  { "id": "parleg", "qty": 4, "unit": "packet", "worth": null }
  ```

  | Field | Meaning |
  |---|---|
  | `id` | item id: a built-in item (below) or the shop's own item |
  | `qty` | how many, in `unit`. `null` means 1 for counted items (packet, piece) |
  | `unit` | `kg`, `g`, `l`, `ml`, `packet`, `piece`, `dozen`, `bottle`, `bag`, or `null` for the item's own unit |
  | `worth` | "₹50 worth of", instead of a quantity: `{ "id": "parleg", "worth": 50 }` |

  Units convert where it makes sense: grams to kg, dozen to pieces, and 1 litre of milk to 2 packets of 500 ml.

  **Built-in item ids:** `atta`, `rice`, `dal`, `oil`, `sugar`, `milk`, `tea`, `soap`, `salt`, `eggs`, `bread`, `parleg`, `biscuit`, `noodles` (Maggi), `chips`, `ghee`, `spices`, `veg`, `potato`, `onion`, `tomato`, `curd`, `paneer`, `ration`. Their default units and prices are in [app/js/data.js](../app/js/data.js).

### Health

`GET /health`, no login needed.

```json
{ "ok": true, "time": "2026-12-12T13:25:49.245Z" }
```

---

## Login and account

All under `/auth`. The register and login routes need no token.

### Login reply

Every login and register route returns this. `shop` is only present for shopkeepers:

```json
{
  "token": "xpRj5PRMEv40VSF97jlWBggu1ZoJ1iSH5NorilQZ_t4",
  "expiresAt": "2026-12-12T18:30:00.000Z",
  "user": { "id": "962c7598-…", "role": "shopkeeper", "name": "शर्मा जी", "phone": "9000000001" },
  "shop": { "id": "466e54dc-…", "name": "शर्मा किराना", "latin": "Sharma Kirana", "lang": "hi", "demo": true }
}
```

### Routes

| Method & path | Body | Returns | Errors |
|---|---|---|---|
| `POST /auth/shopkeeper/register` | `{ "phone", "pin", "name", "shopName", "shopLatin"?, "lang"? }` | `201` + login reply. The new shop starts empty | `409 phone_taken`, `400 invalid_*` |
| `POST /auth/shopkeeper/login` | `{ "phone", "pin" }` | login reply | `401`, `403 account_disabled`, `429` |
| `POST /auth/customer/register` | `{ "phone", "code", "pin", "name"? }`, where `code` is the 6-digit code from a shop ([invite](#customers)) | `201` + login reply. `name` defaults to the name the shop saved | `400 invalid_code` (wrong, used or expired), `409 phone_taken` |
| `POST /auth/customer/login` | `{ "phone", "pin" }` | login reply | as for shopkeepers |
| `POST /auth/admin/login` | `{ "username", "password" }` | login reply (`phone` is `null`) | `401`, `429` (limit of 10 failures per IP) |
| `POST /auth/logout` | (none) | `{ "ok": true }` | `401` |
| `GET /auth/me` | (none) | `{ "user": { "id", "role", "name", "phone", "username" }, "expiresAt" }` | `401` |
| `POST /auth/change-pin` | `{ "oldPin", "newPin" }` (the admin uses passwords of 10+ characters) | `{ "ok": true }`. Your other sessions are logged out | `401 wrong_credentials`, `400 invalid_pin` |

Example:

```http
POST /api/auth/shopkeeper/login
Content-Type: application/json

{ "phone": "9000000001", "pin": "1234" }
```

---

## Shopkeeper

All under `/shop`. Each route needs a **shopkeeper** token and only ever touches that shopkeeper's own shop.

### Shop settings

| Method & path | Body | Returns |
|---|---|---|
| `GET /shop` | (none) | `{ "id", "name", "latin", "upi", "lang", "voiceReplies", "consent", "demo", "syncedAt" }` |
| `PATCH /shop` | any of `{ "name", "latin", "upi", "lang", "voiceReplies", "consent" }` | the updated shop |

`upi` is the shop's UPI ID, used in reminder payment links. `consent` turns recording the customer's spoken "हाँ" on or off.

### Shop profile (logo, shop-front photo, address, map)

| Method & path | Body | Returns |
|---|---|---|
| `GET /shop/profile` | (none) | `{ "address", "lat", "lng", "logo", "photo", "updatedAt" }`; unset fields are `""` or `null` |
| `PUT /shop/profile` | any of `{ "logo", "photo", "address", "lat", "lng" }` | the whole profile, as above |

- `logo` and `photo` are **data URLs** of a JPEG, PNG or WebP image (`data:image/jpeg;base64,…`). Shrink them on the phone first; the web app makes a 256 × 256 px logo (about 20 KB) and a photo at most 1280 px wide (about 150 KB). The server refuses a logo over 120 KB and a photo over 700 KB of data URL (`413 image_too_large`), and anything that isn't an image (`400 bad_image`).
- Send only the fields that change; the rest stay. `null` removes a field. `"lat": null, "lng": null` removes the location; otherwise both must be valid numbers (`400 bad_location`).
- `address` is free text, at most 300 characters.
- In Flutter: `image_picker` for the photo, the `image` package to crop and shrink it, `geolocator` for "I'm at the shop", and `flutter_map` (OpenStreetMap, no key) or a link to `https://www.google.com/maps/dir/?api=1&destination=<lat>,<lng>` for directions.

```http
PUT /api/shop/profile
Authorization: Bearer <token>

{ "address": "Shop 4, MG Road, Electronic City, Bengaluru", "lat": 12.845213, "lng": 77.660198 }
```

### Whole-ledger sync

How the web app backs up and restores. One request each way. The format is described [below](#the-ledger-format-used-by-sync).

| Method & path | Body | Returns |
|---|---|---|
| `GET /shop/sync` | (none) | `{ "state": <ledger> }` |
| `PUT /shop/sync` | `{ "state": <ledger> }` | `{ "ok": true, "saved": { "customers", "entries", "items", "sales" }, "syncedAt" }` |

> **PUT replaces the shop's entire ledger.** Anything not in the uploaded copy is deleted. See [Notes for a Flutter app](#notes-for-a-flutter-app) before mixing this with the routes below.

### Customers

| Method & path | Body / query | Returns |
|---|---|---|
| `GET /shop/customers` | (none) | `{ "customers": [ { "id", "name", "latin", "phone", "note", "noteLatin", "lang", "balance" } ] }` |
| `POST /shop/customers` | `{ "name", "latin"?, "phone"?, "note"?, "noteLatin"?, "lang"? }` | `201 { "id", "name", "phone", "balance": 0 }` |
| `GET /shop/customers/:id` | (none) | `{ "id", "name", "latin", "phone", "note", "balance", "entries": [ entry… ] }`, newest first |
| `PATCH /shop/customers/:id` | any of `{ "name", "latin", "phone", "note" }` (`"phone": ""` removes it) | `{ "ok": true }` |
| `DELETE /shop/customers/:id` | `?force=true` to also delete their entries | `{ "ok": true }`, or `409 has_entries` without `force` |
| `POST /shop/customers/:id/invite` | (none) | `201 { "code": "192075", "phone", "expiresAt" }`, or `400 no_phone` |

`balance` is positive when the customer owes the shop and negative for an advance.

The invite `code` lets the customer create an account (`POST /auth/customer/register`). It is valid for 7 days and works once. Send it to the customer yourself, for example on WhatsApp. Once registered, the customer sees every shop that has their phone number.

### Entries (udhaar and jama)

| Method & path | Body / query | Returns |
|---|---|---|
| `GET /shop/entries` | `?customerId=c2&from=<ISO>&to=<ISO>&limit=100` (`limit` max 500; all optional) | `{ "entries": [ { "id", "customerId", "type", "amount", "items", "lines", "via", "transcript", "at", "consent" } ] }`, newest first |
| `POST /shop/entries` | see below | `201 { "id", "customerId", "type", "amount", "stockOut", "balance" }` |
| `PATCH /shop/entries/:id` | `{ "amount"?, "type"? }` | `{ "ok": true }` |
| `DELETE /shop/entries/:id` | (none) | `{ "ok": true }`. Undo: any stock the entry took goes back on the shelf |

**Creating an entry:**

```json
{
  "customerId": "c2",
  "type": "credit",
  "amount": 70,
  "lines": [ { "id": "parleg", "qty": 4, "unit": "packet" }, { "id": "noodles", "qty": 2 } ],
  "items": ["parleg", "noodles"],
  "via": "voice",
  "transcript": "सुनीता दीदी को 4 पैकेट पारले जी और 2 मैगी",
  "at": "2026-12-12T10:15:00Z"
}
```

| Field | Notes |
|---|---|
| `type` | **Required.** `credit` = udhaar (the customer took goods); `payment` = jama (the customer paid) |
| `amount` | Optional if `lines` are given: the server then prices the lines from the shop's catalog |
| `lines` | Optional. On a `credit`, tracked stock goes down |
| `items` | Optional. Item ids, used for display |
| `via` | Optional label: `voice`, `type`, `hand`, `upi`. Defaults to `api` |
| `transcript` | Optional. What was said, kept for disputes |
| `at` | Optional. Defaults to now |

Errors:
- `404 no_customer`
- `400 invalid_amount`: no amount, and the lines couldn't all be priced.
- `409 insufficient_stock`: it never bills more than the shelf holds:

  ```json
  { "error": "insufficient_stock", "message": "Not enough stock",
    "short": [ { "itemId": "noodles", "asked": 13, "available": 12 } ] }
  ```

### Items, prices and stock

| Method & path | Body | Returns |
|---|---|---|
| `GET /shop/items` | (none) | `{ "items": [ { "id", "name": { "hi", "mr", "en" }, "unit", "price", "custom", "stock" } ] }`. Built-in and the shop's own items, with the shop's prices; `stock` is `null` when not tracked |
| `POST /shop/items` | `{ "name", "latin"?, "unit", "price"? }` | `201 { "id", "name", "unit", "price" }` |
| `PUT /shop/items/:id/price` | `{ "price" }` | `{ "id", "price" }`. Works for built-in and custom items |
| `GET /shop/stock` | (none) | `{ "stock": { "parleg": 60, … }, "low": [ { "id", "qty", "lowAt" } ] }` |
| `POST /shop/stock/in` | `{ "lines": [ { "itemId": "parleg", "qty": 50, "unit": "packet" } ] }` | `{ "added": { "parleg": 50 }, "stock": { … } }` |
| `PUT /shop/stock/:itemId` | `{ "qty" }` | `{ "itemId", "qty" }`. Sets a count, for example after counting the shelf |

Stock quantities are in the item's own unit (`unit` above). An item is "low" at 5 for kg and litre items, 12 for eggs, and 10 for everything else.

### Cash sales

Sales paid on the spot. They count for stock and trends, not for anyone's khata.

| Method & path | Body | Returns |
|---|---|---|
| `GET /shop/sales` | (none) | `{ "sales": [ { "id", "at", "lines", "total" } ] }`, the latest 200 |
| `POST /shop/sales` | `{ "lines": [ … ], "total"? }`. `total` defaults to the priced lines | `201 { "id", "total", "stockOut" }`, or `409 insufficient_stock` as for entries |
| `DELETE /shop/sales/:id` | (none) | `{ "ok": true }`. The stock goes back |

### Reminders and UPI payments

| Method & path | Body | Returns |
|---|---|---|
| `GET /shop/reminders` | (none) | `{ "reminders": [ { "customerId", "at", "amount" } ] }` |
| `POST /shop/reminders` | `{ "customerId" }` | `{ "customerId", "amount", "phone" }`, or `409 nothing_due` |
| `POST /shop/upi/match` | `{ "amount": 900 }` | who probably paid; see below |
| `GET /shop/unmatched` | (none) | `{ "unmatched": [ { "id", "amount", "at", "transcript" } ] }` |
| `POST /shop/unmatched` | `{ "amount", "transcript"? }` | `201 { "id", "amount" }`. Parks a payment to match later |
| `POST /shop/unmatched/:id/assign` | `{ "customerId" }` | `{ "entryId", "customerId", "amount" }`. Becomes a payment, at the original time |
| `DELETE /shop/unmatched/:id` | (none) | `{ "ok": true }` |

`POST /shop/reminders` records that a reminder went out and for how much, which the UPI matching uses. Sending the WhatsApp message itself is up to the app: open `https://wa.me/91<phone>?text=<message>`.

**Matching a UPI payment.** A soundbox only says the amount, so this works out who probably paid:

```json
{ "pick": "c2", "options": ["c2"], "why": { "c2": ["reminder", "exact"] } }
```

- `pick` is set when one customer clearly stands out. Save it as a payment, and tell the shopkeeper with an undo.
- Otherwise `pick` is `null`, and `options` lists up to 3 likely customers to ask about by name.
- `"unknown": true` means nothing pointed to anyone, and `options` are the customers whose dues are closest to the amount.
- `why` reasons:
  - `reminder`: a reminder for exactly this amount went out recently.
  - `asked`: the shopkeeper just asked this customer's balance.
  - `exact`: the whole due equals the amount.
  - `recent`: an entry in the last 15 minutes.

### Summary and trends

`GET /shop/summary` returns:

```json
{
  "today": { "credit": 300, "paid": 350, "entries": 2 },
  "totalDue": 6260,
  "dues": [ { "customerId": "c1", "name": "मोहन जी", "balance": 2150 } ],
  "lowStock": [ { "id": "noodles", "qty": 10, "lowAt": 10 } ],
  "unmatched": 0
}
```

`GET /shop/trends?period=week` takes `period` = `day` (today), `week` (the last 7 days) or `month` (the last 30 days):

```json
{
  "period": "week",
  "sales": 16723, "cash": 14373, "credit": 2350, "paid": 850,
  "change": 20,
  "top":  [ { "id": "milk", "qty": 86, "total": 2924 } ],
  "slow": [ { "id": "ghee", "qty": 0, "total": 0 } ],
  "unsold": ["ghee"],
  "customers": [ { "cid": "c2", "credit": 240 } ],
  "from": 1765045800000, "to": 1765545800000, "prevFrom": 1764441000000, "prevTo": 1765045800000
}
```

`change` is the percentage against the period before, or `null` when there's nothing to compare. `from`, `to`, `prevFrom` and `prevTo` are in milliseconds.

---

## Customer

All under `/me`, with a **customer** token. These routes show every shop whose customer list has this customer's phone number.

| Method & path | Returns |
|---|---|
| `GET /me/shops` | `{ "shops": [ { "id", "name", "latin", "upi", "logo", "address", "balance", "paid", "lastAt" } ], "totalDue" }` |
| `GET /me/shops/:shopId` | `{ "shop": { "id", "name", "latin", "upi", "logo", "photo", "address", "lat", "lng" }, "balance", "entries": [ { "id", "type", "amount", "items", "lines", "at" } ] }`, latest 200 first. `404` if the customer isn't on that shop's list |

- `balance` is positive when the customer owes the shop.
- `paid` is the total of the customer's payments at that shop.
- To offer UPI payment, build `upi://pay?pa=<upi>&pn=<shop name>&am=<balance>&cu=INR` when `upi` is set.
- `logo` (in the list) and `photo`, `address`, `lat`, `lng` (on the shop's page) come from the shop profile. The list leaves out the photo to stay light. Show the map and a directions button when `lat`/`lng` are set, and the address on its own otherwise.

---

## Admin

All under `/admin`, with the **admin** token. These routes show totals and manage accounts. They never return which customer owes what, and customer phone numbers come back masked (`90xxxxx002`).

| Method & path | Body / query | Returns |
|---|---|---|
| `GET /admin/stats` | (none) | totals; see below |
| `GET /admin/shops` | (none) | `{ "shops": [ { "id", "name", "lang", "demo", "createdAt", "syncedAt", "ownerId", "owner", "phone", "disabled", "lastLoginAt", "customers", "entries7d", "outstanding" } ] }` |
| `GET /admin/shops/:id` | (none) | `{ "id", "name", "owner", "phone", "disabled", "lastLoginAt", "createdAt", "syncedAt", "customers", "daily": [ { "day", "entries", "credit", "paid" } ] }`, covering the last 14 days |
| `GET /admin/logins` | `?days=14` (1–60) | `{ "days", "logins": [ { "day", "role", "ok", "failed", "people" } ] }`, by day (India time) and role |
| `GET /admin/users` | `?role=shopkeeper` or `customer` | `{ "users": [ { "id", "role", "phone", "name", "disabled", "createdAt", "lastLoginAt", "locked" } ] }` |
| `PATCH /admin/users/:id` | `{ "disabled": true }` | `{ "id", "disabled" }`. Disabling also logs them out |
| `POST /admin/users/:id/reset-pin` | (none) | `{ "id", "pin": "482913" }`. A new 6-digit PIN, shown once; their sessions end |

`GET /admin/stats` returns:

```json
{
  "users":  { "shopkeepers": 2, "customers": 1, "new_shops_7d": 2, "disabled": 0 },
  "ledger": { "customer_records": 9, "entries_24h": 2, "entries_7d": 9, "outstanding": 6440,
              "credit_7d": 2350, "collected_7d": 1010, "cash_sales_7d": 15697,
              "voice_7d": 6, "upi_7d": 3, "voiceShare7d": 67 },
  "logins": { "shops_active_24h": 1, "failed_24h": 0 }
}
```

---

## The ledger format used by sync

`GET /shop/sync` returns, and `PUT /shop/sync` takes, the whole ledger in the phone app's own format (`app/js/store.js`). Times here are **milliseconds since 1970**.

```json
{
  "version": 1,
  "lang": "hi", "voiceReplies": true, "consent": true,
  "shop": { "name": "शर्मा किराना", "latin": "Sharma Kirana", "upi": "" },
  "customers": [
    { "id": "c2", "name": "सुनीता दीदी", "latin": "Sunita didi", "phone": "9000000002", "lang": "hi",
      "note": null, "noteLatin": null, "added": false }
  ],
  "entries": [
    { "id": "e5", "cid": "c2", "type": "credit", "amount": 380, "items": ["milk", "bread", "soap"],
      "at": 1765181100000, "via": "voice", "transcript": "", "lines": null, "stockOut": null, "consent": false }
  ],
  "items":  [ { "id": "i1", "name": "Bourbon", "latin": "Bourbon", "unit": "packet", "price": 30, "words": ["Bourbon"] } ],
  "prices": { "parleg": 12 },
  "stock":  { "parleg": 60, "noodles": 12 },
  "sales":  [ { "id": "s1", "at": 1765206000000, "lines": [ … ], "total": 412, "stockOut": {} } ],
  "reminded":  { "c3": 1765353600000 },
  "remindAmt": { "c2": { "at": 1765540000000, "amount": 900 } },
  "unmatched": [ { "id": "u1", "amount": 500, "at": 1765541000000, "transcript": "₹500 प्राप्त हुए" } ],
  "seq": 15
}
```

| Field | Meaning |
|---|---|
| `customers[].added` | `true` for customers added by the shopkeeper rather than the demo data |
| `entries[].cid` | the customer's `id` |
| `entries[].stockOut` | the stock the entry took (`{ "parleg": 4 }`), returned to the shelf if the entry is deleted |
| `items` | the shop's own items |
| `prices` | the shop's prices for built-in items |
| `stock` | item id to quantity, for tracked items only |
| `sales` | cash sales |
| `reminded` | when each customer was last reminded |
| `remindAmt` | the amount of each customer's last reminder |
| `unmatched` | UPI payments not yet matched to a customer |
| `seq` | the highest entry number, so new entries continue from `e16` |

On upload the server cleans the data. It drops entries whose customer isn't in `customers`, entries with an amount of 0 or less, and unknown entry types. Text fields are cut to safe lengths.

---

## Features built in the app, from this data

These run in the app, not on the server, so there's no endpoint for them. Another client builds them from the data above, the same way, so every app sends the same thing. The web app's code is in [app/js/app.js](../app/js/app.js) (`reminderText`, `weeklyDue`).

### The reminder: an account statement (हिसाब पर्ची)

When the shopkeeper reminds a customer, the WhatsApp message is an account statement, written in **the customer's language** (the customer's `lang`, else the app's language):

```
नमस्ते सुनीता दीदी,
*शर्मा किराना*
हिसाब पर्ची · नं. BK-C2-261213
तारीख: 13 दिसं 2026
ग्राहक: सुनीता दीदी (90000 00002)
दुकान का फ़ोन: 90000 00001
──────────────
1 दिसं · उधार · ₹1,020
   महीने का राशन
5 दिसं · उधार · ₹380
   दूध, ब्रेड, साबुन
8 दिसं · जमा (UPI) · −₹500
12 दिसं · उधार · ₹70
   4 पैकेट पारले-जी × ₹10 = ₹40
   2 मैगी × ₹15 = ₹30
──────────────
कुल उधार: ₹1,470
कुल जमा: ₹500
*बाकी: ₹970*
UPI से भेजें: sharmakirana@okbank
upi://pay?pa=sharmakirana%40okbank&pn=Sharma+Kirana&am=970&cu=INR&tn=Bolo+Khata
बोलो खाता से भेजा गया · धन्यवाद!
```

**How to build it:**

1. **Entries:** take the customer's entries (`GET /shop/customers/:id`, or the ledger), oldest first.
2. **Where to start:** walk through them keeping a running balance. Start from the last entry where the balance went from 0 or less to more than 0. That's when the current unpaid run began.
3. **Trim long histories:** show the **latest 10** of those entries. Carry anything older as `पिछला बाकी` (previous balance), calculated as `balance − total udhaar shown + total paid shown`, so the numbers always add up. Leave the line out when it's 0.
4. **Header:**
   - a greeting, then the shop name in `*bold*` (WhatsApp bold);
   - `हिसाब पर्ची · नं. BK-<CUSTOMER ID>-<YYMMDD>`;
   - the date;
   - the customer's name and phone, if saved;
   - the shop's phone (the shopkeeper's login phone).
5. **Lines:**
   - a udhaar (credit): `<date> · उधार · ₹<amount>`, then each item indented. When an item has a price, write `<qty> <unit> <name> × ₹<rate> = ₹<total>`; otherwise just its name.
   - a payment: `<date> · जमा · −₹<amount>`, adding ` (UPI)` when `via` is `upi`.
6. **Totals:** `कुल उधार` (total udhaar), `कुल जमा` (total paid), then `*बाकी: ₹<balance>*` in bold.
7. **Payment and footer:** the UPI ID and `upi://pay` link when the shop has a UPI ID, then the footer.
8. **Send it:** open `https://wa.me/91<phone>?text=<url-encoded message>`, then call `POST /shop/reminders { "customerId" }` so the UPI matching knows a reminder for that amount went out.

The words in Hindi, Marathi and English are the `bill…` and `stmt…` strings in [app/js/i18n.js](../app/js/i18n.js).

This is a **statement of account**, not a GST tax invoice. Don't label it as an invoice.

#### The same statement as a PDF

Next to the WhatsApp button the app has **हिसाब पर्ची PDF भेजें** (send statement PDF), on the customer page and in the remind sheet. It builds the same statement (same entries, totals and language) as an A4 PDF on the phone, with no server call:

- A dark header with the shop name, statement number and date; customer and shop phone; a table with Date, Details, Udhaar (red) and Jama (green) columns; a "previous balance" row when older entries are left out; item lines under each udhaar; the totals and the balance due in bold; the UPI ID; the note "statement of account, not a GST invoice"; page numbers when it runs past one page.
- File name: `Bolo-Khata-<customer latin name>-<YYYYMMDD>.pdf`.
- It opens the phone's share sheet with the PDF attached, so the shopkeeper picks WhatsApp and the customer. Where the browser can't share files, the PDF is saved instead and the shopkeeper attaches it in WhatsApp. Sending to a chosen contact through WhatsApp needs no Business API.
- After sharing, call `POST /shop/reminders { "customerId" }` like the text reminder.

In Flutter: draw the same layout with the `pdf` package (embed a Devanagari font such as Noto Sans Devanagari, or render the page to an image so the conjuncts shape correctly), then share it with `share_plus` (`Share.shareXFiles`). The web app's version is [app/js/statement-pdf.js](../app/js/statement-pdf.js); the strings are the `pdf…` keys in i18n.js.

### The weekly reminder prompt

Every 7 days the home screen offers to remind everyone who owes and hasn't been reminded in a week:

- **Who it counts:** customers with a balance above 0 whose last reminder (`GET /shop/reminders`, or `reminded` in the ledger) was 7 or more days ago, or never.
- **When to show it:** only if at least one customer qualifies, and the prompt was last answered at least 7 days ago. The web app keeps that time on the phone as `weeklyAt`.
- **"सबको रिमाइंडर भेजें"** (remind them all): set `weeklyAt` to now, and open the reminder list with exactly those customers ticked. Each one is then sent as above.
- **"कल याद दिलाना"** (remind me tomorrow): set `weeklyAt` to now minus 6 days, so the prompt comes back in one day.

Fully automatic sending (no tap) would need the WhatsApp Business Platform. It isn't used.

### Hands-free: "मुनीम जी"

A button on the home screen turns on hands-free mode. The app then listens continuously (Chrome's speech recognition restarted in a loop, the screen kept awake with the Wake Lock API) and acts only on sentences that contain the wake word:

1. **Find the wake word** in each recognised sentence: `मुनीम` or `मुनिम`, or the Latin spellings `munim`/`muneem`, optionally followed by `जी`/`ji`/`g`. The rest of the sentence after it is the task. The web app's version is `wakeSplit()` in [app/js/parser.js](../app/js/parser.js).
2. **On/off by voice:** if the whole sentence is only the name plus on/off words ("मुनीम जी बंद करो", "munim ji chalu karo"), turn the mode off or on.
3. **Name and task in one breath** ("मुनीम जी, सुनीता 200 उधार"): handle the rest exactly like a mic press: read back, wait for "हाँ", save.
4. **Name alone:** chime, say "जी, बोलिए?" and listen once for the task.
5. **Anything without the name is ignored**, so ordinary talk at the counter never becomes an entry. Nothing is saved without "हाँ".

Counter mode (listening for the UPI soundbox) shares the same listening loop; both can be on.

In Flutter, `speech_to_text` with `listenMode: ListenMode.dictation` and a restart on `onStatus == 'done'` gives the same loop while the app is open. Background listening needs a foreground service on Android and an on-device wake-word model.

### Full names and surnames

When a sentence names a customer, the words right after the first name decide who it is:

| Said | Existing customers | Result |
|---|---|---|
| "Ganesh **Kulkarni** 100 udhaar" | Ganesh **Patil** | a **new** customer "Ganesh Kulkarni" (a different surname is a different person) |
| "Kavita **Sharma** 200 udhaar" | Kavita (no surname) | ask "कौन सी कविता?": the existing Kavita, or **new customer "Kavita Sharma"** |
| "Ganesh Patil 100 udhaar" | Ganesh Patil | Ganesh Patil |
| "आशा ताईंच्या नावावर 300" | Asha tai | Asha tai (honorifics with Marathi or Hindi case endings are not surnames) |

The new customer always keeps the whole name that was said. If only a first name was said and it's taken, the app asks for the full name.

### Other client-side pieces

- **Saving a phone number by voice** ("सुनीता का नंबर 98765 43210"): the app parses the number and saves it with `PATCH /shop/customers/:id { "phone" }`, or in the ledger and then syncs.
- **The supplier order:** the stock screen builds the message from `GET /shop/stock` (the `low` list). The suggested quantity for each item is `max(lowAt × 3 − qty, lowAt)`. It opens `https://wa.me/?text=<message>` with no number, so the shopkeeper picks whom to send it to.

---

## Notes for a Flutter app

**1. Pick one way of saving per shop.**
- `PUT /shop/sync` replaces the whole ledger. That's how the web app works: the phone keeps the main copy and works offline.
- The individual routes (`POST /shop/entries` and so on) edit the server copy directly.

If the same shop has the web app open while the Flutter app uses the individual routes, the web app's next upload overwrites the Flutter changes. Either:
- **Use sync in Flutter too:** keep the ledger in local storage (for example `sqflite` or `hive`), call `GET /shop/sync` after login, and `PUT /shop/sync` a moment after each change. Retry when back online. This works offline, the same way as the web app.
- **Use the individual routes only:** simpler. Treat the server as the source of truth and don't use the web app for that shop at the same time. This needs a connection for every change.

**2. The voice understanding is not on the server.** Turning "सुनीता का 240 उधार" into `{ customer: c2, amount: 240, type: credit }` happens in [app/js/parser.js](../app/js/parser.js), in the browser. For Flutter, either port that file to Dart, or add a `POST /api/parse { text }` route that runs the same parser on the server (Node can import it as it is). For the microphone and spoken replies, the `speech_to_text` and `flutter_tts` packages support Hindi (`hi-IN`), Marathi (`mr-IN`) and Indian English (`en-IN`).

**3. The free Render plan sleeps.** After 15 idle minutes, the first request takes about a minute while the server wakes. Use a generous timeout (60 seconds) for the first call, show a loading state, and retry once on a timeout. A paid "Starter" instance doesn't sleep.

**4. Sessions end at midnight for shopkeepers.** Save `token` and `expiresAt` (for example with `flutter_secure_storage`). Check `expiresAt` when the app opens, and treat any `401` as "log in again".

**5. CORS only applies to browsers.** A native Flutter app can call the API directly. Flutter **web** would need its address added to `CORS_ORIGINS` on the server.

A minimal client with the `dio` package:

```dart
final api = Dio(BaseOptions(
  baseUrl: 'https://bolo-khata-api.onrender.com/api',
  connectTimeout: const Duration(seconds: 60),
  receiveTimeout: const Duration(seconds: 60),
));

Future<void> login(String phone, String pin) async {
  final r = await api.post('/auth/shopkeeper/login', data: {'phone': phone, 'pin': pin});
  final token = r.data['token'] as String;          // save with flutter_secure_storage
  api.options.headers['Authorization'] = 'Bearer $token';
}

Future<List<dynamic>> customers() async =>
    (await api.get('/shop/customers')).data['customers'] as List<dynamic>;

Future<Map<String, dynamic>> addCredit(String customerId, num amount, String transcript) async =>
    (await api.post('/shop/entries', data: {
      'customerId': customerId, 'type': 'credit', 'amount': amount, 'via': 'voice', 'transcript': transcript,
    })).data as Map<String, dynamic>;
```
