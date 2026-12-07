# WhatsApp Order Auto-Messages & Quick Replies — Hall Road Lahore

Ready-to-use message templates for **G Power & Electronics (`hallroadlahore.com`)**.

- **Option A (Free, works today — 2 minutes):** Save these inside **WhatsApp Business App → Settings → Business Tools → Quick Replies**. Type `/confirm`, `/advance`, `/fraud`, etc. in any customer chat to reply in one tap.
- **Option B (Fully Automated with Tap Buttons):** Deploy `functions/order-log-worker.js` to Cloudflare Workers and connect your **Meta WhatsApp Business Cloud API** secrets (instructions below).

---

## Option A — WhatsApp Business App Quick Replies (Free)

### 1. `/confirm` — Order Confirmation & Review
```text
Assalam o Alaikum [Customer Name],

Shukriya! Aapka order *hallroadlahore.com* (G Power & Electronics) par receive ho gaya hai.

*Order ID:* [Order ID]
*Items:* [Items & Qty]
*Total Amount:* Rs. [Grand Total]
*Delivery Address:* [Address, City]

Barah-e-karam apna order aur address verify kar ke *"Confirm Order"* reply karein ta ke hum stock confirm kar ke aapka parcel book kar sakein.

Shukriya!
*G Power & Electronics — Hall Road, Lahore*
```

### 2. `/fraud` — Customer Alert (Payment Fraud Warning)
```text
⚠️ *Customer Alert – Payment Fraud Warning*

Fraudsters customers se payment ke liye rabta kar rahe hain.

Sirf *G Power & Electronics / Hall Road Lahore* ke official registered accounts mein payment karein.

❌ Kisi bhi personal ya unknown account mein payment na bhejein.

Verification ke liye sirf hamare official number par rabta karein:
📞 *0339 6202062*

Apni payment ko mehfooz rakhein.
Shukriya for choosing *hallroadlahore.com*!
```

### 3. `/paymentalert` — Zaroori Payment Alert
```text
⚠️ *ZAROORI PAYMENT ALERT*

✅ Payment karne se pehle product ki availability zaroor confirm karein.
🔴 *MPPT Controllers, Inverters aur EcoFlow Power Stations / Batteries* ke orders ke liye *100% advance payment* lazmi hai.
💚 EasyPaisa / JazzCash se full advance payment par *4% OFF* (discount) haasil karein.

Barah-e-karam payment karne se pehle in hidayaat par amal karein.
```

### 4. `/advance` — Partial Advance Request (Regular COD Orders)
```text
*Partial Advance Payment — Order Confirmation*

Dear Customer,
Apna order secure aur book karne ke liye barah-e-karam advance payment bhej kar slip share kar dein:

• Orders below Rs. 10,000 → *Rs. 500 advance*
• Orders Rs. 10,000 – Rs. 19,999 → *Rs. 1,000 advance*
• Orders Rs. 20,000 – Rs. 49,999 → *Rs. 3,000 advance*
• Orders Rs. 50,000 & above → *100% Full Payment*

Baqi raqam delivery par Cash on Delivery (COD) ada karni hogi.
Payment reference mein apna *Order ID* zaroor likhein.

Waiting for your reply. Shukriya!
```

### 5. `/fulladvance` — Mandatory 100% Advance (Inverters / MPPT / EcoFlow)
```text
*100% Advance Payment Required*

Dear Customer,
*MPPT Solar Controllers, Inverters aur EcoFlow Power Stations / Batteries* par courier safety ki wajah se *100% advance payment* lazmi hai.

✅ *Good news:* Full advance transfer par aap *4% OFF* (product subtotal par) haasil kar sakte hain!
🚚 Heavyweight items (large inverters / power stations) *Cargo Service* ke zariye bhi dispatch kiye ja sakte hain (cargo charges customer delivery par ada karega).

Stock availability confirmed hai — payment slip + *Order ID* share karein ta ke 24 ghanton mein dispatch kar diya jaye.
```

### 6. `/account` — Official EasyPaisa / JazzCash Details
```text
*Official Payment Account — G Power & Electronics (Hall Road Lahore)*

*EasyPaisa / JazzCash*
• Account Title: G Power & Electronics
• Number: *0313-8085023*

📌 Payment karne ke baad screenshot isi WhatsApp (*0339 6202062*) par *Order ID* ke sath bhejein. Payment verify hote hi order dispatch ke liye confirm ho jaye ga.
```

### 7. `/dispatched` — Dispatch & Tracking Update
```text
*Order Dispatched! 🚚*

Assalam o Alaikum [Customer Name],
Aapka order *[Order ID]* dispatch ho chuka hai (G Power & Electronics, Hall Road Lahore).

• *Courier / Cargo:* [Courier Name]
• *Tracking / Bilty No.:* [Tracking Number]
• *Estimated Delivery:* 3–5 working days
• *Remaining COD (if any):* Rs. [COD Balance]

Parcel receive karte waqt seal check kar lein. Kisi bhi maslay ki surat mein *0339 6202062* par rabta karein. Shukriya!
```

---

## Option B — Full Automated WhatsApp Bot with Interactive Buttons (Meta Cloud API)

Your static GitHub Pages website cannot send outbound messages directly to a customer's WhatsApp without Meta's official API. `functions/order-log-worker.js` already includes the ready-to-enable **WhatsApp Cloud API** integration & interactive webhook (`Confirm Order`, `Account Details`, `Customer Support`).

### Setup Checklist
1. Deploy `functions/order-log-worker.js` to **Cloudflare Workers** and bind a KV namespace named `ORDERS`.
2. Paste your deployed worker URL into `site.config.js` → `orderEndpoint`.
3. Create an app at [developers.facebook.com](https://developers.facebook.com/) → add **WhatsApp** product → connect your WhatsApp Business number.
4. Add these **encrypted Worker Secrets** in Cloudflare Dashboard → Settings → Variables & Secrets:
   - `LIST_SECRET` — private password for `GET /orders?secret=...`
   - `WA_ACCESS_TOKEN` — Meta Cloud API permanent system-user token
   - `WA_PHONE_NUMBER_ID` — your WhatsApp Business Phone Number ID
   - `WA_VERIFY_TOKEN` — any secret string for webhook verification
   - `WA_SHOP_PHONE` *(optional)* — shop alert number, e.g. `923396202062`
   - `WA_ORDER_TEMPLATE` *(optional)* — approved Meta template name for outside-24h window first messages (e.g. `order_confirmation_hrl`)
5. In Meta Developer Portal → WhatsApp → Configuration, set:
   - **Callback URL:** `https://<your-worker>.workers.dev/whatsapp-webhook`
   - **Verify Token:** same value as `WA_VERIFY_TOKEN`
   - Subscribe to the **`messages`** webhook field.

### What Happens Automatically Once Connected
1. Customer places an order on `hallroadlahore.com` → Worker saves order in KV and sends the customer an **Order Confirmation** message with **Confirm Order** and **Customer Support** buttons.
2. Customer taps **Confirm Order** → Worker automatically replies with:
   - `⚠️ Customer Alert – Payment Fraud Warning` (official number `0339 6202062`)
   - `⚠️ ZAROORI PAYMENT ALERT` (availability check + 100% advance rule on MPPT/Inverters/EcoFlow)
   - Advance payment prompt with **Account Details** and **Customer Support** buttons.
3. Customer taps **Account Details** → Worker replies with **EasyPaisa / JazzCash (`0313-8085023`)**.
4. Customer taps **Customer Support** → Worker replies with shop phone, address (`Shop No. 1, Sarwar Centre, Hall Road, Lahore`), and Mon–Sat hours.

---

## Customer Review Request Template (WhatsApp)

Send this after delivering an order (replace the product URL or append `#write-review` to any product page to auto-open the star rating form):

```text
Assalam o Alaikum! Thank you for shopping with G Power & Electronics (Hall Road Lahore).

Hope your product is working great! Could you please spare 30 seconds to share your star rating & honest review here?
https://hallroadlahore.com/products/simtek-mppt-plus-hybrid-85a-solar-charge-controller.html#write-review

Your review helps other buyers across Pakistan. JazakAllah!
— Team HallRoadLahore.com (0339 6202062)
```

- **Direct Q&A link:** append `#ask-question` to any product page URL to auto-open the **Ask a Question** form.
- **Automatic backend (optional):** once `functions/order-log-worker.js` is deployed, paste your Worker URL into `reviewsEndpoint` in `site.config.js`:
  - `GET /community?sku=HRL-SOL-004` — public approved reviews & answered questions
  - `POST /reviews` & `POST /questions` — saves new submissions as `pending`
  - `GET /community/pending?secret=<LIST_SECRET>` — lists pending submissions
  - `POST /community/moderate?secret=<LIST_SECRET>` — approve/reject (`{ "key": "rev:...", "action": "approve", "verified": true }`, or include `"answer": "..."` for `qa:...`)
