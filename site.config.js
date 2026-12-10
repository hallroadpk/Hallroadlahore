/* =============================================================================
 * SITE CONFIG — Business settings for G Power & Electronics (hallroadlahore.com)
 * ========================================================================== */
window.SITE_CONFIG = {

  /* ---------- BUSINESS ---------- */
  brand: {
    name: "Hall Road Lahore",
    domain: "hallroadlahore.com",
    url: "https://hallroadlahore.com",
    tagline: {
      en: "G Power & Electronics — Direct from Hall Road, Lahore",
      ur: "جی پاور اینڈ الیکٹرانکس — براہ راست ہال روڈ، لاہور سے"
    },
    legalName: "G Power & Electronics",
    shopAddress: "Shop No. 1, Sarwar Centre, Hall Road, Lahore",
    mapUrl: "https://www.google.com/maps/search/?api=1&query=Sarwar+Centre+Hall+Road+Lahore",
    registration: "",
    address: {
      en: "G Power & Electronics, Shop No. 1, Sarwar Centre, Hall Road, Lahore, Punjab, Pakistan",
      ur: "جی پاور اینڈ الیکٹرانکس، شاپ نمبر 1، سرور سینٹر، ہال روڈ، لاہور، پنجاب، پاکستان"
    }
  },

  /* ---------- CONTACT ---------- */
  contact: {
    whatsapp: "923396202062",
    phoneDisplay: "0339 6202062",
    /* Only official numbers shown inside the Payment Fraud Warning box */
    officialPhones: ["0339 6202062"],
    email: "gpower.pk1@gmail.com",
    tiktok: "",
    hours: {
      en: "Mon-Sat, 9:00am to 5:00pm",
      ur: "پیر تا ہفتہ، صبح 9:00 سے شام 5:00"
    }
  },

  /* ---------- PAYMENTS ---------- */
  payment: {
    methods: [
      { id: "cod_advance",  en: "Cash on Delivery (with EasyPaisa / JazzCash Advance)", ur: "کیش آن ڈیلیوری (ایزی پیسا / جاز کیش ایڈوانس)" },
      { id: "full_advance", en: "Full Advance — EasyPaisa / JazzCash (4% OFF)",          ur: "مکمل ایڈوانس — ایزی پیسا / جاز کیش (%4 بچت)" }
    ],
    advanceDiscountPct: 4,
    fullAdvanceThreshold: 50000,
    codTiers: [
      { maxExclusive: 10000, advance: 500,    en: "Orders below Rs. 10,000",          ur: "10,000 روپے سے کم آرڈرز" },
      { maxExclusive: 20000, advance: 1000,   en: "Orders Rs. 10,000 – Rs. 19,999",   ur: "10,000 تا 19,999 روپے آرڈرز" },
      { maxExclusive: 50000, advance: 3000,   en: "Orders Rs. 20,000 – Rs. 49,999",   ur: "20,000 تا 49,999 روپے آرڈرز" },
      { maxExclusive: null,  advance: "full", en: "Orders Rs. 50,000 & above",        ur: "50,000 روپے اور زائد آرڈرز" }
    ],
    fullAdvanceNote: {
      en: "100% advance via EasyPaisa / JazzCash is required for MPPT Controllers, Inverters, EcoFlow Power Stations / Batteries, and orders Rs. 50,000+.",
      ur: "MPPT کنٹرولرز، انورٹرز، EcoFlow پاور اسٹیشنز/بیٹریز اور 50,000 روپے یا زائد آرڈرز پر ایزی پیسا / جاز کیش سے 100% مکمل ایڈوانس لازمی ہے۔"
    },
    advanceAccount: {
      label: "EasyPaisa / JazzCash",
      number: "0313-8085023",
      title: "G Power & Electronics"
    },
    advanceRule: {
      en: "Confirm availability on WhatsApp first, then share your payment screenshot with Order ID.",
      ur: "ادائیگی سے پہلے واٹس ایپ پر اسٹاک کنفرم کریں اور آرڈر آئی ڈی کے ساتھ اسکرین شاٹ شیئر کریں۔"
    }
  },

  /* ---------- TAX ---------- */
  tax: {
    ratePct: 4,
    label: { en: "Estimated tax (4%)", ur: "متوقع ٹیکس (%4)" },
    note: {
      en: "The final tax and total will be confirmed on WhatsApp after you place your order.",
      ur: "حتمی ٹیکس اور کل رقم آرڈر دینے کے بعد واٹس ایپ پر کنفرم کی جائے گی۔"
    }
  },

  /* ---------- SHIPPING ---------- */
  shipping: {
    freeShipping: false,
    rates: [
      { id: "pakistan", en: "All Pakistan", ur: "پورے پاکستان", fee: 999 }
    ],
    processing: { en: "Dispatched within 24 hours (Mon-Sat)", ur: "24 گھنٹوں میں ڈسپیچ" },
    delivery:   { en: "2-5 business days nationwide",         ur: "2-5 کاروباری دن" },
    cargoNote:  {
      en: "Heavy parcels (large inverters & EcoFlow power stations/batteries) may ship via Cargo Service — cargo fee payable on delivery.",
      ur: "بھاری پارسل (بڑے انورٹرز اور EcoFlow پاور اسٹیشنز/بیٹریز) کارگو سروس سے بھیجے جاتے ہیں — کارگو چارجز ڈیلیوری پر ادا ہوں گے۔"
    }
  },

  /* ---------- POLICIES ---------- */
  policy: {
    defaultWarranty: { en: "14 days shop replacement warranty", ur: "14 دن شاپ ریپلیسمنٹ وارنٹی" },
    returnWindowDays: 7,
    returnShipping: {
      defective: { en: "We pay return shipping on manufacturing defects.", ur: "مینوفیکچرنگ نقص پر واپسی کی ڈیلیوری ہم ادا کرتے ہیں۔" },
      changeOfMind: { en: "Customer pays return shipping for change of mind. Item must be unused and in original packaging.",
                      ur: "پسند نہ آنے کی صورت میں واپسی کی ڈیلیوری کسٹمر ادا کرے گا۔ آئٹم استعمال شدہ نہ ہو۔" }
    },
    refundMethod: { en: "Refunds are sent via EasyPaisa or JazzCash within 7 working days of receiving the returned item.",
                    ur: "رقم واپسی آئٹم موصول ہونے کے 7 کاروباری دنوں میں ایزی پیسا یا جاز کیش سے کی جاتی ہے۔" }
  },

  /* ---------- ORDER & COMMUNITY PIPELINE ----------
     Paste your Cloudflare Worker base URL here when ready (e.g.
     "https://hallroad-orders.yourname.workers.dev"). Until then every order,
     review & customer question works immediately via WhatsApp + local preview. */
  orderEndpoint: "",
  orderEmail: "",
  reviewsEndpoint: "",
  /* Optional direct Google Business Profile review link (e.g. "https://g.page/r/.../review").
     Falls back to brand.mapUrl when blank. */
  googleReviewUrl: "",

  /* ---------- ANALYTICS ----------
     Paste IDs here when ready, e.g. googleAnalytics4: "G-ABC1234567".
     Empty values load zero third-party scripts. Events already wired:
     add_to_cart, begin_checkout, purchase. */
  analytics: {
    googleAnalytics4: "",
    metaPixel: "",
    tiktokPixel: ""
  },

  /* ---------- UI ---------- */
  ui: {
    themeColor: "#242424",
    defaultLanguage: "en",
    enableLanguageToggle: true,
    promo: {
      en: "HALL ROAD WHOLESALE SALE - Save up to 35% on MPPT Controllers, Inverters & Battery Chargers",
      ur: "ہال روڈ ہول سیل سیل - انورٹرز، ایم پی پی ٹی کنٹرولرز اور بیٹری چارجرز پر %35 تک بچت"
    },
    ticker: {
      en: ["🔥 Hall Road Wholesale Sale — up to 35% off MPPT controllers, inverters & chargers", "G Power & Electronics — Shop No. 1, Sarwar Centre, Hall Road Lahore", "24-hour dispatch · 2-5 working days delivery (Rs. 999)", "4% OFF on Full Advance via EasyPaisa / JazzCash", "Mon-Sat 9:00am to 5:00pm", "Easy COD + partial advance · 100% advance on Inverters & MPPT", "Official WhatsApp: 0339 6202062"],
      ur: ["🔥 ہال روڈ ہول سیل سیل — MPPT کنٹرولرز، انورٹرز اور چارجرز پر %35 تک بچت", "جی پاور اینڈ الیکٹرانکس — شاپ نمبر 1، سرور سینٹر، ہال روڈ لاہور", "24 گھنٹے میں ڈسپیچ · 2-5 کاروباری دن ڈیلیوری (Rs. 999)", "ایزی پیسا / جاز کیش مکمل ایڈوانس پر %4 ڈسکاؤنٹ", "پیر تا ہفتہ صبح 9 سے شام 5", "جزوی ایڈوانس کے ساتھ COD · انورٹرز اور MPPT پر مکمل ایڈوانس", "آفیشل واٹس ایپ: 0339 6202062"]
    },
    trust: {
      en: [
        { icon: "truck",   title: "Rs. 999 Nationwide",  desc: "Flat courier fee across Pakistan + Cargo for heavy units." },
        { icon: "shield",  title: "Real Hall Road Shop", desc: "G Power & Electronics, Shop No. 1, Sarwar Centre." },
        { icon: "bolt",    title: "4% OFF Full Advance", desc: "Save 4% when paying 100% via EasyPaisa or JazzCash." },
        { icon: "chat",    title: "WhatsApp Support",    desc: "Verify stock & payment on 0339 6202062 before paying." }
      ],
      ur: [
        { icon: "truck",  title: "Rs. 499 ملک بھر میں", desc: "پورے پاکستان میں کوریئر + بھاری آلات کے لیے کارگو سروس۔" },
        { icon: "shield", title: "اصلی ہال روڈ شاپ",      desc: "جی پاور اینڈ الیکٹرانکس، شاپ نمبر 1، سرور سینٹر۔" },
        { icon: "bolt",   title: "ایڈوانس پر %4 بچت",    desc: "ایزی پیسا یا جاز کیش سے مکمل ایڈوانس پر %4 ڈسکاؤنٹ۔" },
        { icon: "chat",   title: "واٹس ایپ سپورٹ",       desc: "اسٹاک اور ادائیگی کی تصدیق صرف 0339 6202062 پر کریں۔" }
      ]
    }
  },

  /* ---------- REVIEWS ----------
     Tag each review with `sku` (e.g. "HRL-SOL-004") so it pins first on that
     exact product page with a "This product" badge. */
  reviews: [
    { sku: "HRL-INV-010", name: "Usman A.", city: "Faisalabad", stars: 5, verified: true,
      en: "Bought the Alkaram 3000W inverter from G Power. Delivered to Faisalabad in 2 days on COD and runs fans, lights and TV effortlessly.",
      ur: "جی پاور سے الکرم 3000W انورٹر منگوایا۔ فیصل آباد 2 دن میں COD پر پہنچ گیا اور پنکھے، لائٹس اور ٹی وی بہترین چلا رہا ہے۔" },
    { sku: "HRL-SOL-004", name: "Ali K.", city: "Karachi", stars: 5, verified: true,
      en: "Ordered the Simtek MPPT Plus 85A controller. Original sealed box with warranty card inside. Received in Karachi in 3 days.",
      ur: "سمٹیک MPPT Plus 85A کنٹرولر آرڈر کیا۔ اوریجنل پیکنگ اور وارنٹی کارڈ کے ساتھ کراچی میں 3 دن میں مل گیا۔" },
    { sku: "HRL-CHG-006", name: "Rizwan M.", city: "Lahore", stars: 5, verified: true,
      en: "Same day delivery in Lahore for the Simtek 12V 30A smart battery charger. Genuine Hall Road wholesale rate, much cheaper than local market.",
      ur: "لاہور میں سیم ڈے ڈیلیوری پر سمٹیک 12V 30A بیٹری چارجر ملا۔ ہال روڈ کی اصل ہول سیل قیمت، لوکل مارکیٹ سے کافی سستا۔" },
    { sku: "HRL-INV-015", name: "Tariq H.", city: "Multan", stars: 5, verified: true,
      en: "Running 3 solar panels directly on the Simko 3.2KW Black Panther PV inverter without battery. Daytime load runs free of cost!",
      ur: "سمکو 3.2KW بلیک پینتھر انورٹر پر بغیر بیٹری کے 3 سولر پینل چلا رہا ہوں۔ دن کا سارا لوڈ بالکل فری چل رہا ہے!" },
    { sku: "HRL-WH-001", name: "Kamran S.", city: "Rawalpindi", stars: 5, verified: true,
      en: "The 3000W instant electric water heater tap with shower set is a lifesaver. Heats water in 3 seconds and temperature display is accurate.",
      ur: "3000W انسٹنٹ واٹر ہیٹر ٹیپ بہترین چیز ہے۔ 3 سیکنڈ میں پانی گرم کر دیتا ہے اور ڈسپلے بالکل درست ٹمپریچر دکھاتا ہے۔" },
    { sku: "HRL-SOL-016", name: "Bilal Z.", city: "Peshawar", stars: 4, verified: true,
      en: "Ordered 20pcs stainless steel solar drain clips (35mm). Snapped onto my Longi panels in 5 minutes—no more mud line at the bottom edge.",
      ur: "اسٹینلیس اسٹیل سولر ڈرین کلپس (35mm) منگوائے۔ 5 منٹ میں پینلز پر لگ گئے، اب بارش کے بعد مٹی جمع نہیں ہوتی۔" }
  ],

  /* ---------- PRODUCT Q&A ----------
     Published buyer questions & official store answers. Add `sku` to target
     one exact product, or `category` ("Solar", "Inverters", "Chargers",
     "EcoFlow", "WaterHeaters", "all") to match a product group. */
  productQA: [
    { category: "Solar",
      q: { en: "Is this an original sealed-box MPPT controller with warranty?",
           ur: "کیا یہ اوریجنل سیل پیک MPPT کنٹرولر وارنٹی کے ساتھ آتا ہے؟" },
      a: { en: "Yes. Every unit ships directly from G Power & Electronics (Shop No. 1, Sarwar Centre, Hall Road, Lahore) in original packaging with the warranty listed on this page.",
           ur: "جی ہاں۔ ہر یونٹ براہ راست جی پاور اینڈ الیکٹرانکس (شاپ نمبر 1، سرور سینٹر، ہال روڈ لاہور) سے اصل پیکنگ اور اس صفحے پر درج وارنٹی کے ساتھ بھیجا جاتا ہے۔" } },
    { sku: "HRL-SOL-004", category: "Solar",
      q: { en: "How many solar panels can I connect to the Simtek MPPT Plus 85A (150 VOC)?",
           ur: "Simtek MPPT Plus 85A (150 VOC) پر کتنے سولر پینل لگ سکتے ہیں؟" },
      a: { en: "Stay under 150V open-circuit voltage (VOC) total across series panels. Message us your panel wattage and battery voltage (12V or 24V) on WhatsApp (0339 6202062) for a free wiring recommendation.",
           ur: "سیریز میں لگے پینلز کا کل اوپن سرکٹ وولٹیج (VOC) 150V سے کم رکھیں۔ مفت وائرنگ مشورے کے لیے واٹس ایپ (0339 6202062) پر اپنے پینلز اور بیٹری (12V یا 24V) کی تفصیل بھیج دیں۔" } },
    { category: "Solar",
      q: { en: "Why is 100% advance required on MPPT controllers, and do I get 4% OFF?",
           ur: "MPPT کنٹرولرز پر 100% ایڈوانس کیوں لازمی ہے اور کیا 4% ڈسکاؤنٹ ملتا ہے؟" },
      a: { en: "To protect sensitive high-value units against courier returns, MPPT controllers require 100% advance via EasyPaisa / JazzCash (0313-8085023). Checkout automatically applies 4% OFF, waiving the 4% estimated tax so Rs. 0 is due on delivery.",
           ur: "قیمتی اور حساس آلات کو کوریئر ریٹرن سے بچانے کے لیے MPPT کنٹرولرز پر ایزی پیسا / جاز کیش (0313-8085023) سے 100% ایڈوانس لازمی ہے۔ چیک آؤٹ پر خودکار %4 ڈسکاؤنٹ ملتا ہے جو %4 متوقع ٹیکس معاف کر دیتا ہے اور ڈیلیوری پر Rs. 0 ادا کرنا ہوتا ہے۔" } },
    { category: "Inverters",
      q: { en: "Are inverters tested before dispatch and shipped nationwide?",
           ur: "کیا انورٹر بھیجنے سے پہلے ٹیسٹ کیے جاتے ہیں اور پورے پاکستان میں ڈیلیوری ہوتی ہے؟" },
      a: { en: "Yes. Every inverter is verified before packing and dispatched within 24 hours (Mon–Sat). Heavy inverters (3KW–6KW) may dispatch via Cargo Service where cargo charges are paid on delivery.",
           ur: "جی ہاں۔ ہر انورٹر پیکنگ سے پہلے چیک کیا جاتا ہے اور 24 گھنٹے (پیر تا ہفتہ) میں ڈسپیچ ہوتا ہے۔ بھاری انورٹرز (3KW–6KW) کارگو سروس سے بھیجے جا سکتے ہیں جہاں کارگو کرایہ ڈیلیوری پر ادا ہوتا ہے۔" } },
    { category: "Inverters",
      q: { en: "Is Cash on Delivery available on solar inverters?",
           ur: "کیا سولر انورٹرز پر کیش آن ڈیلیوری (COD) دستیاب ہے؟" },
      a: { en: "No — inverters require 100% advance via EasyPaisa / JazzCash (0313-8085023) after confirming stock on WhatsApp (0339 6202062). Checkout automatically gives 4% OFF, waiving the 4% estimated tax.",
           ur: "نہیں — واٹس ایپ (0339 6202062) پر اسٹاک کنفرم کرنے کے بعد انورٹرز پر ایزی پیسا / جاز کیش (0313-8085023) سے 100% ایڈوانس لازمی ہے۔ چیک آؤٹ پر %4 ڈسکاؤنٹ خودکار لگتا ہے جس سے %4 متوقع ٹیکس معاف ہو جاتا ہے۔" } },
    { category: "Chargers",
      q: { en: "Can I order battery chargers on Cash on Delivery (COD)?",
           ur: "کیا بیٹری چارجرز کیش آن ڈیلیوری (COD) پر منگوائے جا سکتے ہیں؟" },
      a: { en: "Yes! Orders under Rs. 50,000 qualify for COD with a small EasyPaisa / JazzCash booking advance (Rs. 500 under 10k, Rs. 1,000 for 10k–19.9k, Rs. 3,000 for 20k–49.9k). Or choose Full Advance to get 4% OFF.",
           ur: "جی ہاں! Rs. 50,000 سے کم آرڈرز پر معمولی ایڈوانس (10 ہزار سے کم پر Rs. 500، 10 تا 19.9 ہزار پر Rs. 1,000، 20 تا 49.9 ہزار پر Rs. 3,000) کے ساتھ COD دستیاب ہے، یا مکمل ایڈوانس پر %4 بچت حاصل کریں۔" } },
    { category: "EcoFlow",
      q: { en: "How does payment and delivery work for EcoFlow power stations vs RAPID power banks?",
           ur: "EcoFlow پاور اسٹیشنز اور RAPID پاور بینکس کی ادائیگی اور ڈیلیوری کیسے ہوتی ہے؟" },
      a: { en: "EcoFlow power stations, batteries, GLACIER & WAVE 2 require 100% advance (with 4% OFF waiving the 4% tax) and may ship via Cargo Service. RAPID power banks & 65W GaN chargers under Rs. 50,000 support COD with partial advance.",
           ur: "EcoFlow پاور اسٹیشنز، بیٹریز، GLACIER اور WAVE 2 پر 100% ایڈوانس لازمی ہے (%4 ڈسکاؤنٹ کے ساتھ ٹیکس معاف)۔ Rs. 50,000 سے کم RAPID پاور بینکس اور 65W GaN چارجر جزوی ایڈوانس کے ساتھ COD پر دستیاب ہیں۔" } },
    { category: "all",
      q: { en: "How long does delivery take across Pakistan?",
           ur: "پورے پاکستان میں ڈیلیوری میں کتنا وقت لگتا ہے؟" },
      a: { en: "Lahore: same day or next working day. Punjab: 1–3 working days. Sindh, KPK & Balochistan: 3–5 working days. AJK & Gilgit-Baltistan: 4–5 working days. Flat Rs. 999 standard courier fee.",
           ur: "لاہور: سیم ڈے یا اگلا کاروباری دن۔ پنجاب: 1–3 دن۔ سندھ، کے پی کے اور بلوچستان: 3–5 دن۔ آزاد کشمیر اور گلگت بلتستان: 4–5 دن۔ اسٹینڈرڈ کوریئر فیس صرف Rs. 999۔" } }
  ]
};
