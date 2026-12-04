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
    tiktok: "https://www.tiktok.com/@gpower.pk",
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
      { id: "pakistan", en: "All Pakistan", ur: "پورے پاکستان", fee: 499 }
    ],
    processing: { en: "Dispatched within 24 hours (Mon-Sat)", ur: "24 گھنٹوں میں ڈسپیچ" },
    delivery:   { en: "3-5 business days nationwide",         ur: "3-5 کاروباری دن" },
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

  /* ---------- ORDER PIPELINE ----------
     Paste the Cloudflare Worker URL here when ready. Until then every order is
     still stored locally and sent via WhatsApp; failed POSTs are queued for retry. */
  orderEndpoint: "",
  orderEmail: "",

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
    themeColor: "#0f172a",
    defaultLanguage: "en",
    enableLanguageToggle: true,
    promo: {
      en: "HALL ROAD WHOLESALE SALE - Save up to 35% on MPPT Controllers, Inverters & Battery Chargers",
      ur: "ہال روڈ ہول سیل سیل - انورٹرز، ایم پی پی ٹی کنٹرولرز اور بیٹری چارجرز پر %35 تک بچت"
    },
    ticker: {
      en: ["G Power & Electronics — Shop No. 1, Sarwar Centre, Hall Road Lahore", "4% OFF on Full Advance via EasyPaisa / JazzCash", "24-Hour dispatch · 3-5 working days delivery (Rs. 499)", "Mon-Sat 9:00am to 5:00pm", "Easy COD + partial advance · 100% advance on Inverters & MPPT", "Official WhatsApp: 0339 6202062"],
      ur: ["جی پاور اینڈ الیکٹرانکس — شاپ نمبر 1، سرور سینٹر، ہال روڈ لاہور", "ایزی پیسا / جاز کیش مکمل ایڈوانس پر %4 ڈسکاؤنٹ", "24 گھنٹے میں ڈسپیچ · 3-5 کاروباری دن ڈیلیوری (Rs. 499)", "پیر تا ہفتہ صبح 9 سے شام 5", "جزوی ایڈوانس کے ساتھ COD · انورٹرز اور MPPT پر مکمل ایڈوانس", "آفیشل واٹس ایپ: 0339 6202062"]
    },
    trust: {
      en: [
        { icon: "truck",   title: "Rs. 499 Nationwide",  desc: "Flat courier fee across Pakistan + Cargo for heavy units." },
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

  /* ---------- REVIEWS ---------- */
  reviews: [
    { name: "Usman A.", city: "Faisalabad", stars: 5, verified: true,
      en: "Bought the Alkaram 3000W inverter from G Power. Delivered to Faisalabad in 2 days on COD and runs fans, lights and TV effortlessly.",
      ur: "جی پاور سے الکرم 3000W انورٹر منگوایا۔ فیصل آباد 2 دن میں COD پر پہنچ گیا اور پنکھے، لائٹس اور ٹی وی بہترین چلا رہا ہے۔" },
    { name: "Ali K.", city: "Karachi", stars: 5, verified: true,
      en: "Ordered the Simtek MPPT Plus 85A controller. Original sealed box with warranty card inside. Received in Karachi in 3 days.",
      ur: "سمٹیک MPPT Plus 85A کنٹرولر آرڈر کیا۔ اوریجنل پیکنگ اور وارنٹی کارڈ کے ساتھ کراچی میں 3 دن میں مل گیا۔" },
    { name: "Rizwan M.", city: "Lahore", stars: 5, verified: true,
      en: "Same day delivery in Lahore for the Simtek 12V 30A smart battery charger. Genuine Hall Road wholesale rate, much cheaper than local market.",
      ur: "لاہور میں سیم ڈے ڈیلیوری پر سمٹیک 12V 30A بیٹری چارجر ملا۔ ہال روڈ کی اصل ہول سیل قیمت، لوکل مارکیٹ سے کافی سستا۔" },
    { name: "Tariq H.", city: "Multan", stars: 5, verified: true,
      en: "Running 3 solar panels directly on the Simko 3.2KW Black Panther PV inverter without battery. Daytime load runs free of cost!",
      ur: "سمکو 3.2KW بلیک پینتھر انورٹر پر بغیر بیٹری کے 3 سولر پینل چلا رہا ہوں۔ دن کا سارا لوڈ بالکل فری چل رہا ہے!" },
    { name: "Kamran S.", city: "Rawalpindi", stars: 5, verified: true,
      en: "The 3000W instant electric water heater tap with shower set is a lifesaver. Heats water in 3 seconds and temperature display is accurate.",
      ur: "3000W انسٹنٹ واٹر ہیٹر ٹیپ بہترین چیز ہے۔ 3 سیکنڈ میں پانی گرم کر دیتا ہے اور ڈسپلے بالکل درست ٹمپریچر دکھاتا ہے۔" },
    { name: "Bilal Z.", city: "Peshawar", stars: 4, verified: true,
      en: "Ordered 20pcs stainless steel solar drain clips (35mm). Snapped onto my Longi panels in 5 minutes—no more mud line at the bottom edge.",
      ur: "اسٹینلیس اسٹیل سولر ڈرین کلپس (35mm) منگوائے۔ 5 منٹ میں پینلز پر لگ گئے، اب بارش کے بعد مٹی جمع نہیں ہوتی۔" }
  ]
};
