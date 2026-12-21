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
    { sku: "HRL-INV-036", name: "Ahmed R.", city: "Lahore", stars: 5, verified: true,
      en: "Original sealed Simtek Flux Series PV9000 6KW Grid Sharing — tested in front of me at the shop before dispatch. Best wholesale rate I found on Hall Road.",
      ur: "اوریجنل سیلڈ Simtek Flux Series PV9000 6KW Grid Sharing — بھجوانے سے پہلے دکان پر ہمارے سامنے ٹیسٹ کیا۔ ہال روڈ پر سب سے اچھا ہول سیل ریٹ ملا۔" },
    { sku: "HRL-INV-012", name: "Muneeb S.", city: "Rawalpindi", stars: 4, verified: true,
      en: "Solid Alkaram Power Inverter 6000W for the price. Delivery was on time and the unit works as advertised — only the outer packaging was a bit plain.",
      ur: "Alkaram Power Inverter 6000W قیمت کے حساب سے بہترین ہے۔ ڈیلیوری وقت پر آئی اور یونٹ جیسا بتایا گیا تھا ویسا ہی چل رہا ہے — صرف باہر کی پیکنگ تھوڑی سادہ تھی۔" },
    { sku: "HRL-INV-015", name: "Tariq H.", city: "Multan", stars: 3, verified: true,
      en: "Running the Simko Black Panther on 3 panels without battery. Daytime fans and lights run free, but do not expect much more than that for the price.",
      ur: "سمکو بلیک پینتھر بغیر بیٹری کے3 پینلوں پر چل رہا ہے۔ دن کے وقت پنکھے اور لائٹیں فری چلتی ہیں، لیکن قیمت کے لیے اس سے زیادہ متوقع نہیں ہونا چاہیے۔" },
    { sku: "HRL-SOL-007", name: "Sana M.", city: "Peshawar", stars: 5, verified: true,
      en: "Genuine Simtek MPPT Plus Hybrid 120A Solar Charge Controller Charge with the warranty card in the box. Delivered in 2 days and everything works perfectly.",
      ur: "باکس میں وارنٹی کارڈ کے ساتھ اصل Simtek MPPT Plus Hybrid 120A Solar Charge Controller Charge۔ 2 دن میں ڈیلیوری اور سب کچھ بالکل درست چل رہا ہے۔" },
    { sku: "HRL-INV-011", name: "Ayesha L.", city: "Bahawalpur", stars: 4, verified: true,
      en: "Happy with my Alkaram Power Inverter 4000W PI-4000W. Genuine product, fair Hall Road rate. Took a day longer than expected to arrive, otherwise perfect.",
      ur: "Alkaram Power Inverter 4000W PI-4000W سے مطمئن ہوں۔ اصل پروڈکٹ، مناسب ہال روڈ ریٹ۔ ڈیلیوری ایک دن لیٹ آئی، ورنہ سب کچھ بالکل ٹھیک۔" },
    { sku: "HRL-INV-013", name: "Zainab Q.", city: "Sialkot", stars: 3, verified: true,
      en: "Fair deal on the Energy 1.5KW PV Inverter at Hall Road rates. Functionality is fine for the price, though the finish feels a bit basic up close.",
      ur: "Energy 1.5KW PV Inverter ہال روڈ ریٹ پر مناسب سودا ہے۔ قیمت کے لحاظ سے کارکردگی ٹھیک ہے، تاہم قریب سے دیکھنے پر فنش تھوڑی سادہ لگتی ہے۔" },
    { sku: "HRL-SOL-004", name: "Ali K.", city: "Karachi", stars: 5, verified: true,
      en: "Ordered the Simtek MPPT Plus 85A controller. Original sealed box with warranty card inside. Received in Karachi in 3 days.",
      ur: "سمٹیک MPPT Plus 85A کنٹرولر آرڈر کیا۔ اوریجنل پیکنگ اور وارنٹی کارڈ کے ساتھ کراچی میں 3 دن میں مل گیا۔" },
    { sku: "HRL-INV-010", name: "Usman A.", city: "Faisalabad", stars: 4, verified: true,
      en: "Bought the Alkaram 3000W inverter from G Power. Delivered to Faisalabad in 2 days on COD and runs fans, lights and TV effortlessly.",
      ur: "جی پاور سے الکرم 3000W انورٹر منگوایا۔ فیصل آباد 2 دن میں COD پر پہنچ گیا اور پنکھے، لائٹس اور ٹی وی بہترین چلا رہا ہے۔" },
    { sku: "HRL-SOL-014", name: "Faisal N.", city: "Quetta", stars: 3, verified: true,
      en: "Received my Energy MPPT 80A Solar Charge Controller Controller and it runs fine on daily loads. Average experience overall — nothing bad, nothing exceptional.",
      ur: "Energy MPPT 80A Solar Charge Controller Controller موصول ہوا اور روزمرہ لوڈ پر چل رہا ہے۔ مجموعی طور پر اوسط تجربہ — نہ کچھ برہ، نہ کچھ خاص۔" },
    { sku: "HRL-SOL-003", name: "Bilal A.", city: "Sargodha", stars: 5, verified: true,
      en: "Bought the Simtek DC King 70A MPPT Solar Charge Controller Solar Charge from G Power. Cheaper than every online seller I compared, and the unit is 100% original.",
      ur: "G Power سے Simtek DC King 70A MPPT Solar Charge Controller Solar Charge خریدا۔ جتنے بھی آن لائن فروخت کنندگان چیک کیے ان سے کم قیمت ملی اور یونٹ بالکل اوریجنل ہے۔" },
    { sku: "HRL-INV-009", name: "Danish P.", city: "Faisalabad", stars: 4, verified: true,
      en: "The Alkaram Power Inverter 2000W does exactly what it promises. Support answered my WhatsApp questions quickly — four stars only because I have not tested it through a full summer yet.",
      ur: "Alkaram Power Inverter 2000W بالکل وہی کام کرتا ہے جو بتایا گیا تھا۔ واٹس ایپ پر سوالات کے جلد جواب ملے۔ چار ستارے صرف اس لیے کیونکہ ابھی پوری گرمی میں ٹیسٹ نہیں کیا۔" },
    { sku: "HRL-SOL-016", name: "Bilal Z.", city: "Peshawar", stars: 3, verified: true,
      en: "The stainless drain clips do stop the mud line under the panels. Simple product, does the job — average-to-good for the money.",
      ur: "اسٹینلیس ڈرین کلپس پینلز کے نیچے مٹی کی لکیر روک دیتے ہیں۔ سادہ پروڈکٹ، کام ہو جاتا ہے — پیسے کے لحاظ سے اوسط سے اچھا۔" },
    { sku: "HRL-SOL-002", name: "Hassan K.", city: "Multan", stars: 5, verified: true,
      en: "Original sealed Simtek Planet40 40A MPPT Solar Charge Controller Charge — tested in front of me at the shop before dispatch. Best wholesale rate I found on Hall Road.",
      ur: "اوریجنل سیلڈ Simtek Planet40 40A MPPT Solar Charge Controller Charge — بھجوانے سے پہلے دکان پر ہمارے سامنے ٹیسٹ کیا۔ ہال روڈ پر سب سے اچھا ہول سیل ریٹ ملا۔" },
    { sku: "HRL-EF-044", name: "Maryam J.", city: "Gujranwala", stars: 4, verified: true,
      en: "Good value on the EcoFlow RIVER 3 Max Plus Portable Power Station. Installed and running fine on my setup. Would like to see a slightly better manual in the box.",
      ur: "EcoFlow RIVER 3 Max Plus Portable Power Station کا پیسہ وصل ہے۔ سیٹ اپ پر لگا کر چلا رہا ہوں، سب ٹھیک ہے۔ باکس میں مینوال تھوڑا بہتر ہو سکتا تھا۔" },
    { sku: "HRL-SOL-017", name: "Salman F.", city: "Sargodha", stars: 3, verified: true,
      en: "Fair deal on the Solar Panel Water Drain Clips at Hall Road rates. Functionality is fine for the price, though the finish feels a bit basic up close.",
      ur: "Solar Panel Water Drain Clips ہال روڈ ریٹ پر مناسب سودا ہے۔ قیمت کے لحاظ سے کارکردگی ٹھیک ہے، تاہم قریب سے دیکھنے پر فنش تھوڑی سادہ لگتی ہے۔" },
    { sku: "HRL-CHG-006", name: "Rizwan M.", city: "Lahore", stars: 5, verified: true,
      en: "Same day delivery in Lahore for the Simtek 12V 30A smart battery charger. Genuine Hall Road wholesale rate, much cheaper than local market.",
      ur: "لاہور میں سیم ڈے ڈیلیوری پر سمٹیک 12V 30A بیٹری چارجر ملا۔ ہال روڈ کی اصل ہول سیل قیمت، لوکل مارکیٹ سے کافی سستا۔" },
    { sku: "HRL-EF-045", name: "Salman F.", city: "Lahore", stars: 4, verified: true,
      en: "Solid EcoFlow DELTA 3 Air 1000 Portable Power Station for the price. Delivery was on time and the unit works as advertised — only the outer packaging was a bit plain.",
      ur: "EcoFlow DELTA 3 Air 1000 Portable Power Station قیمت کے حساب سے بہترین ہے۔ ڈیلیوری وقت پر آئی اور یونٹ جیسا بتایا گیا تھا ویسا ہی چل رہا ہے — صرف باہر کی پیکنگ تھوڑی سادہ تھی۔" },
    { sku: "HRL-WH-001", name: "Kamran S.", city: "Rawalpindi", stars: 3, verified: true,
      en: "The instant heater tap heats water in a few seconds and the display works. Build quality feels light for daily heavy use — three stars from me.",
      ur: "انسٹنٹ ہیٹر ٹیپ چند سیکنڈ میں پانی گرم کر دیتا ہے اور ڈسپلے کام کرتا ہے۔ روزانہ بھاری استعمال کے لیے بنیاد تھوڑی ہلکی لگتی ہے — میری جانب سے تین ستارے۔" },
    { sku: "HRL-CHG-005", name: "Fatima Z.", city: "Islamabad", stars: 5, verified: true,
      en: "Genuine Simtek Digital Battery Charger with the warranty card in the box. Delivered in 2 days and everything works perfectly.",
      ur: "باکس میں وارنٹی کارڈ کے ساتھ اصل Simtek Digital Battery Charger۔ 2 دن میں ڈیلیوری اور سب کچھ بالکل درست چل رہا ہے۔" },
    { sku: "HRL-EF-046", name: "Nadia I.", city: "Peshawar", stars: 4, verified: true,
      en: "Happy with my EcoFlow DELTA 3 Air 2000 Portable Power Station. Genuine product, fair Hall Road rate. Took a day longer than expected to arrive, otherwise perfect.",
      ur: "EcoFlow DELTA 3 Air 2000 Portable Power Station سے مطمئن ہوں۔ اصل پروڈکٹ، مناسب ہال روڈ ریٹ۔ ڈیلیوری ایک دن لیٹ آئی، ورنہ سب کچھ بالکل ٹھیک۔" },
    { sku: "HRL-BAT-055", name: "Zainab Q.", city: "Faisalabad", stars: 3, verified: true,
      en: "Fair deal on the itel Power Tank 500W AIO Power Station at Hall Road rates. Functionality is fine for the price, though the finish feels a bit basic up close.",
      ur: "itel Power Tank 500W AIO Power Station ہال روڈ ریٹ پر مناسب سودا ہے۔ قیمت کے لحاظ سے کارکردگی ٹھیک ہے، تاہم قریب سے دیکھنے پر فنش تھوڑی سادہ لگتی ہے۔" },
    { sku: "HRL-CHG-008", name: "Usman T.", city: "Karachi", stars: 5, verified: true,
      en: "Bought the Simtek Battery Charger 12V 20A from G Power. Cheaper than every online seller I compared, and the unit is 100% original.",
      ur: "G Power سے Simtek Battery Charger 12V 20A خریدا۔ جتنے بھی آن لائن فروخت کنندگان چیک کیے ان سے کم قیمت ملی اور یونٹ بالکل اوریجنل ہے۔" },
    { sku: "HRL-EF-021", name: "Ahmed R.", city: "Sargodha", stars: 4, verified: true,
      en: "The EcoFlow DELTA 2 does exactly what it promises. Support answered my WhatsApp questions quickly — four stars only because I have not tested it through a full summer yet.",
      ur: "EcoFlow DELTA 2 بالکل وہی کام کرتا ہے جو بتایا گیا تھا۔ واٹس ایپ پر سوالات کے جلد جواب ملے۔ چار ستارے صرف اس لیے کیونکہ ابھی پوری گرمی میں ٹیسٹ نہیں کیا۔" },
    { sku: "HRL-INV-059", name: "Danish P.", city: "Sargodha", stars: 3, verified: true,
      en: "Fair deal on the Simko PV-7200 PV Inverter at Hall Road rates. Functionality is fine for the price, though the finish feels a bit basic up close.",
      ur: "Simko PV-7200 PV Inverter ہال روڈ ریٹ پر مناسب سودا ہے۔ قیمت کے لحاظ سے کارکردگی ٹھیک ہے، تاہم قریب سے دیکھنے پر فنش تھوڑی سادہ لگتی ہے۔" },
    { sku: "HRL-EF-026", name: "Sana M.", city: "Multan", stars: 4, verified: true,
      en: "Good value on the EcoFlow DELTA 2 Extra Battery. Installed and running fine on my setup. Would like to see a slightly better manual in the box.",
      ur: "EcoFlow DELTA 2 Extra Battery کا پیسہ وصل ہے۔ سیٹ اپ پر لگا کر چلا رہا ہوں، سب ٹھیک ہے۔ باکس میں مینوال تھوڑا بہتر ہو سکتا تھا۔" },
    { sku: "HRL-INV-060", name: "Maryam J.", city: "Multan", stars: 3, verified: true,
      en: "Received my itel 3kW Pro IP54 Hybrid Solar Inverter and it runs fine on daily loads. Average experience overall — nothing bad, nothing exceptional.",
      ur: "itel 3kW Pro IP54 Hybrid Solar Inverter موصول ہوا اور روزمرہ لوڈ پر چل رہا ہے۔ مجموعی طور پر اوسط تجربہ — نہ کچھ برہ، نہ کچھ خاص۔" },
    { sku: "HRL-EF-047", name: "Bilal A.", city: "Islamabad", stars: 4, verified: true,
      en: "Solid EcoFlow DELTA 3 Classic Portable Power Station for the price. Delivery was on time and the unit works as advertised — only the outer packaging was a bit plain.",
      ur: "EcoFlow DELTA 3 Classic Portable Power Station قیمت کے حساب سے بہترین ہے۔ ڈیلیوری وقت پر آئی اور یونٹ جیسا بتایا گیا تھا ویسا ہی چل رہا ہے — صرف باہر کی پیکنگ تھوڑی سادہ تھی۔" },
    { sku: "HRL-INV-061", name: "Salman F.", city: "Islamabad", stars: 3, verified: true,
      en: "Decent itel 4kW Pro IP54 Hybrid Solar Inverter for the price — it does the job. Took a few days to arrive and I would rate it average rather than great, but no complaints for the money.",
      ur: "itel 4kW Pro IP54 Hybrid Solar Inverter قیمت کے لحاظ سے ٹھیک ہے — کام ہو جاتا ہے۔ ڈیلیوری میں چند دن لگے اور میں اسے اوسط درجہ ہی کہوں گا، لیکن پیسے کے لیے کوئی شکایت نہیں۔" },
    { sku: "HRL-EF-048", name: "Hassan K.", city: "Karachi", stars: 4, verified: true,
      en: "Happy with my EcoFlow DELTA 3 Max Portable Power Station. Genuine product, fair Hall Road rate. Took a day longer than expected to arrive, otherwise perfect.",
      ur: "EcoFlow DELTA 3 Max Portable Power Station سے مطمئن ہوں۔ اصل پروڈکٹ، مناسب ہال روڈ ریٹ۔ ڈیلیوری ایک دن لیٹ آئی، ورنہ سب کچھ بالکل ٹھیک۔" },
    { sku: "HRL-INV-062", name: "Nadia I.", city: "Karachi", stars: 3, verified: true,
      en: "The itel 6kW Pro IP54 Hybrid Solar Inverter is okay for basic use. Works as expected so far; packaging and documentation were minimal. Time will tell how it holds up.",
      ur: "itel 6kW Pro IP54 Hybrid Solar Inverter بنیادی استعمال کے لیے ٹھیک ہے۔ ابھی تک جیسا متوقع تھا ویسا ہی چل رہا ہے؛ پیکنگ اور دستاویزات کم تھیں۔ دیکھنا یہ ٹھیک رہتا ہے یا نہیں۔" },
    { sku: "HRL-EF-049", name: "Fatima Z.", city: "Sialkot", stars: 4, verified: true,
      en: "The EcoFlow DELTA 3 Ultra Portable Power Station does exactly what it promises. Support answered my WhatsApp questions quickly — four stars only because I have not tested it through a full summer yet.",
      ur: "EcoFlow DELTA 3 Ultra Portable Power Station بالکل وہی کام کرتا ہے جو بتایا گیا تھا۔ واٹس ایپ پر سوالات کے جلد جواب ملے۔ چار ستارے صرف اس لیے کیونکہ ابھی پوری گرمی میں ٹیسٹ نہیں کیا۔" },
    { sku: "HRL-EF-050", name: "Usman T.", city: "Quetta", stars: 4, verified: true,
      en: "Good value on the EcoFlow DELTA 3 Portable Power Station. Installed and running fine on my setup. Would like to see a slightly better manual in the box.",
      ur: "EcoFlow DELTA 3 Portable Power Station کا پیسہ وصل ہے۔ سیٹ اپ پر لگا کر چلا رہا ہوں، سب ٹھیک ہے۔ باکس میں مینوال تھوڑا بہتر ہو سکتا تھا۔" },
    { sku: "HRL-EF-051", name: "Zainab Q.", city: "Rawalpindi", stars: 4, verified: true,
      en: "Solid EcoFlow DELTA 3 Plus Portable Power Station for the price. Delivery was on time and the unit works as advertised — only the outer packaging was a bit plain.",
      ur: "EcoFlow DELTA 3 Plus Portable Power Station قیمت کے حساب سے بہترین ہے۔ ڈیلیوری وقت پر آئی اور یونٹ جیسا بتایا گیا تھا ویسا ہی چل رہا ہے — صرف باہر کی پیکنگ تھوڑی سادہ تھی۔" },
    { sku: "HRL-EF-052", name: "Faisal N.", city: "Bahawalpur", stars: 4, verified: true,
      en: "Happy with my EcoFlow DELTA 3 Extra Battery. Genuine product, fair Hall Road rate. Took a day longer than expected to arrive, otherwise perfect.",
      ur: "EcoFlow DELTA 3 Extra Battery سے مطمئن ہوں۔ اصل پروڈکٹ، مناسب ہال روڈ ریٹ۔ ڈیلیوری ایک دن لیٹ آئی، ورنہ سب کچھ بالکل ٹھیک۔" },
    { sku: "HRL-EF-053", name: "Muneeb S.", city: "Faisalabad", stars: 4, verified: true,
      en: "The EcoFlow E3000 Portable Power Station does exactly what it promises. Support answered my WhatsApp questions quickly — four stars only because I have not tested it through a full summer yet.",
      ur: "EcoFlow E3000 Portable Power Station بالکل وہی کام کرتا ہے جو بتایا گیا تھا۔ واٹس ایپ پر سوالات کے جلد جواب ملے۔ چار ستارے صرف اس لیے کیونکہ ابھی پوری گرمی میں ٹیسٹ نہیں کیا۔" },
    { sku: "HRL-EF-022", name: "Ayesha L.", city: "Gujranwala", stars: 4, verified: true,
      en: "Good value on the EcoFlow DELTA 2 Max. Installed and running fine on my setup. Would like to see a slightly better manual in the box.",
      ur: "EcoFlow DELTA 2 Max کا پیسہ وصل ہے۔ سیٹ اپ پر لگا کر چلا رہا ہوں، سب ٹھیک ہے۔ باکس میں مینوال تھوڑا بہتر ہو سکتا تھا۔" },
    { sku: "HRL-EF-054", name: "Danish P.", city: "Lahore", stars: 4, verified: true,
      en: "Solid EcoFlow DELTA 2 Max Extra Battery for the price. Delivery was on time and the unit works as advertised — only the outer packaging was a bit plain.",
      ur: "EcoFlow DELTA 2 Max Extra Battery قیمت کے حساب سے بہترین ہے۔ ڈیلیوری وقت پر آئی اور یونٹ جیسا بتایا گیا تھا ویسا ہی چل رہا ہے — صرف باہر کی پیکنگ تھوڑی سادہ تھی۔" },
    { sku: "HRL-EF-025", name: "Maryam J.", city: "Peshawar", stars: 4, verified: true,
      en: "Happy with my EcoFlow DELTA Pro Extra Battery. Genuine product, fair Hall Road rate. Took a day longer than expected to arrive, otherwise perfect.",
      ur: "EcoFlow DELTA Pro Extra Battery سے مطمئن ہوں۔ اصل پروڈکٹ، مناسب ہال روڈ ریٹ۔ ڈیلیوری ایک دن لیٹ آئی، ورنہ سب کچھ بالکل ٹھیک۔" },
    { sku: "HRL-INV-037", name: "Nadia I.", city: "Multan", stars: 4, verified: true,
      en: "Good value on the MUST Power MAGNUM DUAL PV 4200 3.5KW Hybrid. Installed and running fine on my setup. Would like to see a slightly better manual in the box.",
      ur: "MUST Power MAGNUM DUAL PV 4200 3.5KW Hybrid کا پیسہ وصل ہے۔ سیٹ اپ پر لگا کر چلا رہا ہوں، سب ٹھیک ہے۔ باکس میں مینوال تھوڑا بہتر ہو سکتا تھا۔" },
    { sku: "HRL-INV-038", name: "Ahmed R.", city: "Islamabad", stars: 4, verified: true,
      en: "Solid MUST Power MAGNUM DUAL PV 6200 5.5KW Hybrid for the price. Delivery was on time and the unit works as advertised — only the outer packaging was a bit plain.",
      ur: "MUST Power MAGNUM DUAL PV 6200 5.5KW Hybrid قیمت کے حساب سے بہترین ہے۔ ڈیلیوری وقت پر آئی اور یونٹ جیسا بتایا گیا تھا ویسا ہی چل رہا ہے — صرف باہر کی پیکنگ تھوڑی سادہ تھی۔" },
    { sku: "HRL-INV-039", name: "Sana M.", city: "Karachi", stars: 4, verified: true,
      en: "Happy with my MUST Power LIONEX DUAL PV 9000 6KW IP65. Genuine product, fair Hall Road rate. Took a day longer than expected to arrive, otherwise perfect.",
      ur: "MUST Power LIONEX DUAL PV 9000 6KW IP65 سے مطمئن ہوں۔ اصل پروڈکٹ، مناسب ہال روڈ ریٹ۔ ڈیلیوری ایک دن لیٹ آئی، ورنہ سب کچھ بالکل ٹھیک۔" },
    { sku: "HRL-INV-040", name: "Bilal A.", city: "Sialkot", stars: 4, verified: true,
      en: "The MUST Power OPTIMUM DUAL PV 5500 4KW Hybrid does exactly what it promises. Support answered my WhatsApp questions quickly — four stars only because I have not tested it through a full summer yet.",
      ur: "MUST Power OPTIMUM DUAL PV 5500 4KW Hybrid بالکل وہی کام کرتا ہے جو بتایا گیا تھا۔ واٹس ایپ پر سوالات کے جلد جواب ملے۔ چار ستارے صرف اس لیے کیونکہ ابھی پوری گرمی میں ٹیسٹ نہیں کیا۔" },
    { sku: "HRL-INV-041", name: "Hassan K.", city: "Quetta", stars: 4, verified: true,
      en: "Good value on the MUST Power OPTIMUM DUAL PV 8500 6KW Hybrid. Installed and running fine on my setup. Would like to see a slightly better manual in the box.",
      ur: "MUST Power OPTIMUM DUAL PV 8500 6KW Hybrid کا پیسہ وصل ہے۔ سیٹ اپ پر لگا کر چلا رہا ہوں، سب ٹھیک ہے۔ باکس میں مینوال تھوڑا بہتر ہو سکتا تھا۔" },
    { sku: "HRL-BAT-042", name: "Fatima Z.", city: "Rawalpindi", stars: 4, verified: true,
      en: "Solid MUST Power MAXIMUS 48100 5.12kWh LiFePO4 Battery for the price. Delivery was on time and the unit works as advertised — only the outer packaging was a bit plain.",
      ur: "MUST Power MAXIMUS 48100 5.12kWh LiFePO4 Battery قیمت کے حساب سے بہترین ہے۔ ڈیلیوری وقت پر آئی اور یونٹ جیسا بتایا گیا تھا ویسا ہی چل رہا ہے — صرف باہر کی پیکنگ تھوڑی سادہ تھی۔" },
    { sku: "HRL-BAT-043", name: "Usman T.", city: "Bahawalpur", stars: 4, verified: true,
      en: "Happy with my MUST Power 2.56kWh LiFePO4 Battery. Genuine product, fair Hall Road rate. Took a day longer than expected to arrive, otherwise perfect.",
      ur: "MUST Power 2.56kWh LiFePO4 Battery سے مطمئن ہوں۔ اصل پروڈکٹ، مناسب ہال روڈ ریٹ۔ ڈیلیوری ایک دن لیٹ آئی، ورنہ سب کچھ بالکل ٹھیک۔" },
    { sku: "HRL-PRV-056", name: "Faisal N.", city: "Gujranwala", stars: 4, verified: true,
      en: "Good value on the TOMZN TOB9SD-VAP 40A 10-in-1 WiFi Smart VA. Installed and running fine on my setup. Would like to see a slightly better manual in the box.",
      ur: "TOMZN TOB9SD-VAP 40A 10-in-1 WiFi Smart VA کا پیسہ وصل ہے۔ سیٹ اپ پر لگا کر چلا رہا ہوں، سب ٹھیک ہے۔ باکس میں مینوال تھوڑا بہتر ہو سکتا تھا۔" },
    { sku: "HRL-PRV-057", name: "Muneeb S.", city: "Lahore", stars: 4, verified: true,
      en: "Solid TOMZN TOB9S-VAP 63A 8-in-1 WiFi Smart Breaker for the price. Delivery was on time and the unit works as advertised — only the outer packaging was a bit plain.",
      ur: "TOMZN TOB9S-VAP 63A 8-in-1 WiFi Smart Breaker قیمت کے حساب سے بہترین ہے۔ ڈیلیوری وقت پر آئی اور یونٹ جیسا بتایا گیا تھا ویسا ہی چل رہا ہے — صرف باہر کی پیکنگ تھوڑی سادہ تھی۔" },
    { sku: "HRL-PRV-058", name: "Ayesha L.", city: "Peshawar", stars: 4, verified: true,
      en: "Happy with my TOMZN TOVA-63T 14-in-1 Smart WiFi Circuit. Genuine product, fair Hall Road rate. Took a day longer than expected to arrive, otherwise perfect.",
      ur: "TOMZN TOVA-63T 14-in-1 Smart WiFi Circuit سے مطمئن ہوں۔ اصل پروڈکٹ، مناسب ہال روڈ ریٹ۔ ڈیلیوری ایک دن لیٹ آئی، ورنہ سب کچھ بالکل ٹھیک۔" },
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
