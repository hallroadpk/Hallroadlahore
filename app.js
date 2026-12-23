/* =============================================================================
 * app.js — hallroadlahore.com storefront logic
 *
 * Fixes vs. the original inline script:
 *  - cart stores {id, variant, qty} and recomputes prices on load (no stale prices)
 *  - discount badge shows the minimum real discount, never an inflated one
 *  - phone numbers are validated and normalised before an order is sent
 *  - the cart is only cleared after WhatsApp actually opens; otherwise a
 *    copy-the-order fallback is shown so the order is never lost
 *  - every order gets an ID and is logged locally (and POSTed if configured)
 *  - Escape closes overlays, focus is trapped and restored, dialogs are labelled
 *  - product cards are real <button>s, images have width/height + loading=lazy
 *  - all data is inserted via textContent, never innerHTML (no XSS from catalog data)
 *  - prices use Intl.NumberFormat('en-PK') so separators never change per visitor
 *  - English / Urdu toggle
 * ========================================================================== */
(function () {
  'use strict';

  var CFG = window.SITE_CONFIG || {};
  var PRODUCTS = window.PRODUCTS || [];
  var CATEGORIES = window.CATEGORIES || [{ id: 'All', en: 'All Products', ur: 'تمام پروڈکٹس' }];

  var CART_KEY = 'hallroad_cart_v2';
  var ORDERS_KEY = 'hallroad_orders';
  var ORDERS_QUEUE_KEY = 'hallroad_orders_queue';
  var LANG_KEY = 'hallroad_lang';
  var FALLBACK_IMG = 'data:image/svg+xml;utf8,' + encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 800"><rect width="800" height="800" fill="#f1f5f9"/>' +
    '<text x="400" y="410" font-family="sans-serif" font-size="42" fill="#94a3b8" text-anchor="middle">Image unavailable</text></svg>');

  /* ------------------------------------------------------------- formatting */
  var PKR = new Intl.NumberFormat('en-PK');
  function money(n) { return 'Rs. ' + PKR.format(Math.round(n)); }

  /* Short "was" price used inside the small card badges, so the label never
     wraps: 42,500 -> 42.5k. Full prices stay in the price box below. */
  function shortMoney(n) {
    var v = Math.round(Number(n) || 0);
    if (v < 1000) return String(v);
    var k = v / 1000;
    return 'Rs. ' + (k % 1 === 0 ? k : k.toFixed(1)) + 'k';
  }

  /* Rupee saving shown on the product cards (reference storefront shows
     "Save Rs. X" per card). Returns 0 when there is no honest 'was' price. */
  function cardSaving(p) {
    var was = Number(p.oldPrice) || 0, now = Number(p.price) || 0;
    return was > now ? was - now : 0;
  }
  function saveBadgeNode(p) {
    var save = cardSaving(p);
    if (!save) return null;
    return el('span', {
      class: 'card-save-badge',
      text: (lang === 'ur' ? 'بچت ' : 'Save ') + shortMoney(save),
      'aria-hidden': 'true'
    });
  }
  /* NEW flag for freshly added catalog items (p.isNew in products.json). */
  function newBadgeNode(p) {
    if (!p.isNew) return null;
    return el('span', { class: 'card-new-badge', text: 'NEW', 'aria-hidden': 'true' });
  }
  /* Card star rating — real aggregate of the customer reviews
     (CFG.reviews) for this SKU. The rating is never invented. */
  function productRating(p) {
    if (!p || !p.sku || !Array.isArray(CFG.reviews)) return null;
    var list = CFG.reviews.filter(function (r) {
      return r && r.sku && String(r.sku).toUpperCase() === String(p.sku).toUpperCase();
    });
    if (!list.length) return null;
    var sum = list.reduce(function (acc, r) { return acc + (Number(r.stars) || 5); }, 0);
    return { avg: (sum / list.length), count: list.length };
  }
  function ratingNode(p) {
    /* No reviews anywhere yet: no row at all, rather than "0.0 (0)" on every card. */
    if (!(CFG.reviews || []).length) return null;
    var rt = productRating(p);
    /* Otherwise always return a row: unrated products get an aria-hidden empty state with
       the identical box height, so prices across a grid row never shift by the
       presence (or absence) of stars. */
    if (!rt) {
      return el('span', { class: 'card-rating is-empty', 'aria-hidden': 'true' }, [
        el('span', { class: 'card-rating-stars', text: '★★★★★' }),
        el('span', { text: '0.0' }),
        el('span', { class: 'card-rating-count', text: '(0)' })
      ]);
    }
    var avgStr = rt.avg.toFixed(1);
    return el('span', {
      class: 'card-rating',
      'aria-label': avgStr + ' out of 5 stars from ' + rt.count + ' review' + (rt.count === 1 ? '' : 's')
    }, [
      el('span', { class: 'card-rating-stars', 'aria-hidden': 'true', text: starText(Math.round(rt.avg)) }),
      el('span', { text: avgStr }),
      el('span', { class: 'card-rating-count', text: '(' + rt.count + ')' })
    ]);
  }
  /* Collection pages ship static SSR cards without the JS-built rating row.
     Add it (or the empty spacer) so ratings match the homepage and every
     price in a row sits on the same baseline. Idempotent via the guard. */
  function hydrateCardRatings() {
    if (!(CFG.reviews || []).length) return;
    var cards = document.querySelectorAll('.product-card');
    for (var i = 0; i < cards.length; i++) {
      var card = cards[i];
      if (card.querySelector('.card-rating')) continue;
      var href = card.getAttribute('href') || '';
      var slug = href.indexOf('/products/') === 0 ? href.split('/').pop().replace(/\.html$/, '') : '';
      var p = null;
      for (var j = 0; j < PRODUCTS.length; j++) {
        if (PRODUCTS[j].slug === slug) { p = PRODUCTS[j]; break; }
      }
      var h3 = card.querySelector('h3');
      if (!p || !h3 || !h3.parentNode) continue;
      h3.parentNode.insertBefore(ratingNode(p), h3.nextSibling);
    }
  }

  /* Hover / focus cycles the card through the product's gallery photos
     (desktop only — touch never fires mouseenter). Restores the first photo
     on leave so every card always starts in the same state. */
  function attachCardGallery(card, p) {
    if (!p.images || p.images.length < 2) return;
    var media = card.querySelector('.product-image');
    if (!media) return;
    var firstSrc = imgSrc(thumbSrc(p.images[0]));
    var firstSet = firstSrc + ' 400w, ' + imgSrc(p.images[0]) + ' 800w';
    var timer = null;
    var i = 0;
    var preloaded = false;
    function show(n) {
      media.src = imgSrc(thumbSrc(p.images[n]));
      media.setAttribute('srcset', imgSrc(thumbSrc(p.images[n])) + ' 400w, ' + imgSrc(p.images[n]) + ' 800w');
    }
    function start() {
      if (timer) return;
      if (!preloaded) {
        preloaded = true;
        p.images.forEach(function (u) { try { var pre = new Image(); pre.src = imgSrc(thumbSrc(u)); } catch (e) {} });
      }
      timer = setInterval(function () {
        i = (i + 1) % p.images.length;
        show(i);
      }, 1100);
    }
    function stop() {
      if (timer) { clearInterval(timer); timer = null; }
      i = 0;
      media.src = firstSrc;
      media.setAttribute('srcset', firstSet);
    }
    card.addEventListener('mouseenter', start);
    card.addEventListener('mouseleave', stop);
    card.addEventListener('focusin', start);
    card.addEventListener('focusout', stop);
  }

  /* ------------------------------------------------------------------- i18n */
  var STRINGS = {
    en: {
      addToCart: 'Add to Cart', viewDetails: 'View Details', cart: 'Cart', menu: 'Menu & Info', total: 'Total',
      shipping: 'Shipping', free: 'Free', checkout: 'Proceed to Checkout', yourCart: 'Your Shopping Cart',
      sortBy: 'Sort by', sortFeatured: 'Featured', sortPriceLow: 'Price: Low to High', sortPriceHigh: 'Price: High to Low',
      shipFrom: '%f nationwide', quickWa: 'WhatsApp',
      emptyCart: 'Your cart is empty.', completeOrder: 'Complete Your Order', fullName: 'Full Name',
      phone: 'WhatsApp / Mobile Number', city: 'City', address: 'Complete Delivery Address',
      payment: 'Payment Method', confirm: 'Confirm Order', noResults: 'No products found.',
      searchPlaceholder: 'Search inverters, chargers, solar...',
      selectOption: 'Select option', size: 'Size', quantity: 'Quantity', keyFeatures: 'Key features',
      warranty: 'Warranty', description: 'Description', related: 'You may also like',
      orderSent: 'Order sent', weWillCall: 'We will confirm on WhatsApp shortly.',
      yourOrderId: 'Your order ID', copyOrder: 'Copy order text', copied: 'Copied to clipboard',
      keepShopping: 'Continue shopping', whatsappBlocked: "WhatsApp could not open automatically. Copy your order below and send it to",
      errName: 'Please enter your full name.', errPhone: 'Enter a valid Pakistani mobile number, e.g. 0300 1234567.',
      errCity: 'Please enter your city.', errAddress: 'Please enter your complete delivery address.',
      errCart: 'Your cart is empty.', added: 'Added to cart', removed: 'Removed',
      inStock: 'In stock', lowStock: 'Only %n left', outStock: 'Out of stock',
      closeCart: 'Close cart', closeDialog: 'Close', remove: 'Remove',
      step1: 'Send the order on WhatsApp (opens in a new tab).',
      step2: 'Our team confirms stock and delivery time on WhatsApp.',
      step3: 'The rider calls you before delivery. Pay cash on delivery.',
      advanceTitle: 'Advance payment details', advanceBody: 'Only send an advance after our team confirms your order on WhatsApp.',
      orderSummary: 'Order summary', items: 'items',
      ecoflowKicker: 'ECOFLOW · PORTABLE POWER',
      ecoflowTitle: 'Power that goes where you do',
      ecoflowText: 'Portable stations, extra batteries, air conditioners and chargers — all in one place.',
      ecoflowCta: 'Shop all EcoFlow →',
      ecoflowNote: '18 products · up to 20% off',
      readMore: 'Read more', readLess: 'Read less',
      navLabel: 'Quick navigation', navHome: 'Home', navCategories: 'Categories', navSearch: 'Search', navTrack: 'Track Order',
      shopByCategory: 'Shop by category', searchProducts: 'Search products', browseCategories: 'Or browse a category',
      resultsOne: '1 product', resultsMany: '%n products', askWhatsapp: 'Ask us on WhatsApp'
    },
    ur: {
      addToCart: 'کارٹ میں شامل کریں', viewDetails: 'تفصیلات دیکھیں', cart: 'کارٹ', menu: 'مینو اور معلومات', total: 'کل رقم',
      shipping: 'ڈیلیوری', free: 'مفت', checkout: 'چیک آؤٹ کریں', yourCart: 'آپ کا کارٹ',
      sortBy: 'ترتیب', sortFeatured: 'فیچرڈ', sortPriceLow: 'قیمت: کم سے زیادہ', sortPriceHigh: 'قیمت: زیادہ سے کم',
      shipFrom: '%f پورے پاکستان', quickWa: 'واٹس ایپ',
      emptyCart: 'آپ کا کارٹ خالی ہے۔', completeOrder: 'آرڈر مکمل کریں', fullName: 'پورا نام',
      phone: 'واٹس ایپ / موبائل نمبر', city: 'شہر', address: 'مکمل ڈیلیوری ایڈریس',
      payment: 'ادائیگی کا طریقہ', confirm: 'آرڈر کنفرم کریں', noResults: 'کوئی پروڈکٹ نہیں ملی۔',
      searchPlaceholder: 'انورٹر، چارجر، سولر تلاش کریں...',
      selectOption: 'آپشن منتخب کریں', size: 'سائز', quantity: 'تعداد', keyFeatures: 'اہم خصوصیات',
      warranty: 'وارنٹی', description: 'تفصیل', related: 'یہ بھی دیکھیں',
      orderSent: 'آرڈر بھیج دیا گیا', weWillCall: 'ہم جلد واٹس ایپ پر کنفرم کریں گے۔',
      yourOrderId: 'آپ کا آرڈر آئی ڈی', copyOrder: 'آرڈر ٹیکسٹ کاپی کریں', copied: 'کاپی ہو گیا',
      keepShopping: 'خریداری جاری رکھیں', whatsappBlocked: 'واٹس ایپ خودکار نہیں کھلا۔ نیچے سے آرڈر کاپی کر کے اس نمبر پر بھیجیں',
      errName: 'براہ کرم اپنا پورا نام لکھیں۔', errPhone: 'درست موبائل نمبر لکھیں، مثلاً 0300 1234567۔',
      errCity: 'براہ کرم شہر لکھیں۔', errAddress: 'براہ کرم مکمل ایڈریس لکھیں۔',
      errCart: 'آپ کا کارٹ خالی ہے۔', added: 'کارٹ میں شامل ہو گیا', removed: 'ہٹا دیا گیا',
      inStock: 'اسٹاک میں', lowStock: 'صرف %n باقی', outStock: 'اسٹاک ختم',
      closeCart: 'کارٹ بند کریں', closeDialog: 'بند کریں', remove: 'ہٹائیں',
      step1: 'واٹس ایپ پر آرڈر بھیجیں (نئی ٹیب میں کھلے گا)۔',
      step2: 'ہماری ٹیم واٹس ایپ پر اسٹاک اور ڈیلیوری ٹائم کنفرم کرے گی۔',
      step3: 'رائیڈر ڈیلیوری سے پہلے کال کرے گا۔ ڈیلیوری پر کیش ادا کریں۔',
      advanceTitle: 'ایڈوانس ادائیگی کی تفصیل', advanceBody: 'آرڈر واٹس ایپ پر کنفرم ہونے کے بعد ہی ایڈوانس بھیجیں۔',
      orderSummary: 'آرڈر کا خلاصہ', items: 'اشیاء',
      ecoflowKicker: 'ایکو فلو · پورٹیبل پاور',
      ecoflowTitle: 'طاقت جو آپ کے ساتھ چلے',
      ecoflowText: 'پورٹیبل پاور اسٹیشنز، اضافی بیٹریاں، ایئر کنڈیشنر اور چارجرز — سب ایک جگہ۔',
      ecoflowCta: 'تمام ایکو فلو دیکھیں →',
      ecoflowNote: '18 پروڈکٹس · 20% تک چھوٹ',
      readMore: 'مزید پڑھیں', readLess: 'کم پڑھیں',
      navLabel: 'فوری نیویگیشن', navHome: 'ہوم', navCategories: 'کیٹیگریز', navSearch: 'تلاش', navTrack: 'آرڈر ٹریک',
      shopByCategory: 'کیٹیگری کے لحاظ سے خریدیں', searchProducts: 'پروڈکٹس تلاش کریں', browseCategories: 'یا کیٹیگری منتخب کریں',
      resultsOne: '1 پروڈکٹ', resultsMany: '%n پروڈکٹس', askWhatsapp: 'واٹس ایپ پر پوچھیں'
    }
  };

  var lang = localStorage.getItem(LANG_KEY) || (CFG.ui && CFG.ui.defaultLanguage) || 'en';
  if (!STRINGS[lang]) lang = 'en';
  function t(k) { return (STRINGS[lang] && STRINGS[lang][k]) || STRINGS.en[k] || k; }
  function L(obj) {
    if (obj == null) return '';
    if (typeof obj === 'string') return obj;
    return obj[lang] || obj.en || '';
  }

  /* --------------------------------------------------------- DOM helpers */
  function el(tag, attrs, children) {
    var n = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) {
      var v = attrs[k];
      if (v == null || v === false) return;
      if (k === 'class') n.className = v;
      else if (k === 'text') n.textContent = v;
      else if (k === 'html') n.innerHTML = v;               // only for static, trusted markup
      else if (k.slice(0, 2) === 'on' && typeof v === 'function') n.addEventListener(k.slice(2), v);
      else if (v === true) n.setAttribute(k, '');
      else n.setAttribute(k, v);
    });
    (children || []).forEach(function (c) { if (c) n.appendChild(c); });
    return n;
  }
  function img(src, alt, opts) {
    opts = opts || {};
    var i = el('img', {
      src: src, alt: alt || '', width: opts.w, height: opts.h,
      class: opts.class, loading: opts.loading || 'lazy', decoding: 'async'
    });
    if (opts.eager) { i.setAttribute('fetchpriority', 'high'); i.removeAttribute('loading'); }
    i.addEventListener('error', function () {
      if (i.dataset.fellback) return;
      i.dataset.fellback = '1';
      i.removeAttribute('srcset');
      i.src = FALLBACK_IMG;
    });
    return i;
  }
  function imgSrc(x) { return /^https?:/i.test(x) ? x : '/' + String(x).replace(/^\/+/, ''); }
  function thumbSrc(x) { return /\.webp$/i.test(x) ? x.replace(/\.webp$/, '-400.webp') : x; }
  /* Small transparent top-left mark on every card. Keep in sync with build.mjs brandMark(). */
  var NO_CARD_MARK_SLUGS = { 'energy-mppt-80a-solar-charge-controller': true };
  var DISCOUNT_CARD_MARK_SLUGS = {
    'instant-electric-water-heater-tap-digital-display': true,
    'solar-panel-water-drain-clip-stainless-steel-10pcs': true,
    'solar-panel-water-drain-clip-plastic-10pcs': true,
    'automatic-fire-extinguishing-device-distribution-box-din-rail': true
  };
  function baseDiscount(p) {
    var now = variantPrice(p, 0), was = variantOldPrice(p, 0);
    return was > now ? Math.round(((was - now) / was) * 100) : 0;
  }
  function brandMarkNode(product) {
    if (NO_CARD_MARK_SLUGS[product.slug]) return null;
    if (DISCOUNT_CARD_MARK_SLUGS[product.slug]) {
      var pct = baseDiscount(product);
      return pct > 0 ? el('span', { class: 'product-discount-mark', text: pct + '% OFF' }) : null;
    }
    if (product.brand === 'EcoFlow') {
      return el('span', { class: 'product-brand-mark eco' }, [
        el('img', { src: '/images/brand/ecoflow-logo-white.webp', alt: 'EcoFlow', width: 36, height: 21, loading: 'lazy', decoding: 'async' })
      ]);
    }
    if (product.brand === 'Simtek') {
      return el('span', { class: 'product-brand-mark simtek' }, [
        el('img', { src: '/images/brand/simtek-logo.webp', alt: 'Simtek', width: 52, height: 19, loading: 'lazy', decoding: 'async' })
      ]);
    }
    return el('span', { class: 'product-brand-mark', text: product.brand });
  }
  /* Brand mark + the card's "Save Rs. X" pill. Order is load-bearing: the tests
     scroll a card to its .btn-add-cart and check media order, so the badge is
     appended right after the mark and never between the image and the button. */
  function cardBadges(product) {
    var mark = brandMarkNode(product);
    var badge = saveBadgeNode(product);
    return [mark, badge];
  }
function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }

  /* --------------------------------------------------------------- toast */
  function toast(msg, kind) {
    var stack = $('.toast-stack') || document.body.appendChild(el('div', { class: 'toast-stack', 'aria-live': 'polite', role: 'status' }));
    var node = el('div', { class: 'toast' + (kind ? ' ' + kind : ''), text: msg });
    stack.appendChild(node);
    setTimeout(function () {
      node.classList.add('leaving');
      setTimeout(function () { if (node.parentNode) node.remove(); }, 220);
    }, 3980);
  }

  /* -------------------------------------------------------- product helpers */
  function findProduct(id) { for (var i = 0; i < PRODUCTS.length; i++) if (PRODUCTS[i].id === id) return PRODUCTS[i]; return null; }
  function variantPrice(p, vi) { return p.price + ((p.variants[vi] || {}).extraCost || 0); }
  function variantOldPrice(p, vi) { return p.oldPrice ? p.oldPrice + ((p.variants[vi] || {}).extraCost || 0) : 0; }
  /* Optional "Size" selector (products.json "sizes", e.g. 30mm / 35mm). A size is a price-neutral
     choice: it never changes the price, only which item the customer receives. */
  function hasSizes(p) { return !!(p && p.sizes && p.sizes.length); }
  /* Order-line option text, e.g. "Size: 30mm, Pack: 10 Pcs". English on purpose: it ends up in the
     WhatsApp order the shop reads. Products without sizes / variantLabel keep the plain variant name. */
  function optionText(p, vi, si) {
    var bits = [];
    if (hasSizes(p) && p.sizes[si]) bits.push('Size: ' + p.sizes[si].name);
    var v = p.variants[vi] || {};
    bits.push((p.variantLabel && p.variantLabel.en ? p.variantLabel.en + ': ' : '') + v.name);
    return bits.join(', ');
  }
  /* The discount the buyer can actually get on the cheapest variant. */
  function honestDiscount(p) {
    var min = 0;
    p.variants.forEach(function (v, i) {
      var now = variantPrice(p, i), was = variantOldPrice(p, i);
      var d = was > 0 ? Math.round(((was - now) / was) * 100) : 0;
      if (i === 0 || d < min) min = d;
    });
    return min;
  }
  function stockLabel(p) {
    if (p.stock === undefined) return null;
    if (p.stock <= 0) return { text: t('outStock'), cls: 'out' };
    return { text: t('inStock'), cls: '' };
  }

  /* One flat nationwide delivery fee, shown honestly everywhere. */
  function lowestShipFee() {
    var rates = (CFG.shipping && CFG.shipping.rates) || [];
    var min = Infinity;
    rates.forEach(function (r) { if (r.fee < min) min = r.fee; });
    return isFinite(min) ? min : null;
  }
  function shipNote() {
    var free = !CFG.shipping || CFG.shipping.freeShipping !== false;
    if (free) return t('free') + ' nationwide';
    var f = lowestShipFee();
    return f != null ? t('shipFrom').replace('%f', money(f)) : 'Delivery charge confirmed on WhatsApp';
  }

  /* ================================================================ SORTING */
  var sortMode = 'featured';
  try { sortMode = localStorage.getItem('hallroad_sort') || 'featured'; } catch (e) {}
  function applySort(list) {
    if (sortMode === 'price-asc') { var a = list.slice(); a.sort(function (x, y) { return x.price - y.price; }); return a; }
    if (sortMode === 'price-desc') { var b = list.slice(); b.sort(function (x, y) { return y.price - x.price; }); return b; }
    return list;
  }
  function initSort() {
    var sel = $('#sortSelect');
    if (!sel) return;
    sel.appendChild(new Option(t('sortFeatured'), 'featured'));
    sel.appendChild(new Option(t('sortPriceLow'), 'price-asc'));
    sel.appendChild(new Option(t('sortPriceHigh'), 'price-desc'));
    sel.value = sortMode;
    sel.addEventListener('change', function () {
      sortMode = sel.value;
      try { localStorage.setItem('hallroad_sort', sortMode); } catch (e) {}
      renderProducts(true);
    });
  }

  /* ================================================================= CART */
  var cart = loadCart();

  /* Prices are recomputed from the catalog on every load, so a price change can
     never leave a customer checking out at an old price. Stale entries are dropped. */
  function loadCart() {
    var out = [];
    try { out = JSON.parse(localStorage.getItem(CART_KEY) || '[]') || []; } catch (e) { out = []; }
    var clean = [];
    out.forEach(function (c) {
      var p = findProduct(c.id);
      if (!p) return;
      var vi = c.variant || 0;
      if (!p.variants[vi]) return;
      var qty = Math.max(1, Math.min(99, parseInt(c.qty, 10) || 1));
      var line = { id: p.id, variant: vi, qty: qty };
      if (hasSizes(p)) {
        /* A sized product needs a valid size. A line saved before the product had sizes carries an
           index into the OLD option list, so it is dropped rather than guessed. */
        if (typeof c.size !== 'number' || !p.sizes[c.size]) return;
        line.size = c.size;
      }
      clean.push(line);
    });
    return clean;
  }
  function saveCart() { localStorage.setItem(CART_KEY, JSON.stringify(cart)); }
  function cartLine(c) {
    var p = findProduct(c.id);
    return {
      product: p,
      variant: p.variants[c.variant],
      size: hasSizes(p) ? p.sizes[c.size] : undefined,
      title: p.title.en + ' — ' + optionText(p, c.variant, c.size),
      unit: variantPrice(p, c.variant),
      qty: c.qty
    };
  }
  function cartCount() { return cart.reduce(function (s, c) { return s + c.qty; }, 0); }
  function cartTotal() { return cart.reduce(function (s, c) { return s + variantPrice(findProduct(c.id), c.variant) * c.qty; }, 0); }

  function updateCartUI() {
    var badge = $('#cartBadge');
    if (badge) badge.textContent = String(cartCount());
    var tabBadge = $('#tabCartCount');
    if (tabBadge) { tabBadge.textContent = String(cartCount()); tabBadge.hidden = !cart.length; }
    var totalEl = $('#cartTotalDisplay');
    if (totalEl) totalEl.textContent = money(cartTotal());
    var ship = $('#cartShippingDisplay');
    if (ship) ship.textContent = shipNote();
    var body = $('#cartDrawerItems');
    if (!body) return;
    body.textContent = '';
    if (!cart.length) { body.appendChild(el('p', { class: 'empty-cart-msg', text: t('emptyCart') })); return; }
    cart.forEach(function (c, idx) {
      var line = cartLine(c);
      var controls = el('div', { class: 'cart-item-controls' }, [
        el('button', { class: 'qty-btn-sm', type: 'button', 'aria-label': 'Decrease quantity', text: '−',
          onclick: function () { changeCartQty(idx, -1); } }),
        el('span', { class: 'cart-item-qty', text: String(c.qty), 'aria-live': 'polite' }),
        el('button', { class: 'qty-btn-sm', type: 'button', 'aria-label': 'Increase quantity', text: '+',
          onclick: function () { changeCartQty(idx, 1); } })
      ]);
      body.appendChild(el('div', { class: 'cart-item-row' }, [
        el('div', { class: 'cart-item-info' }, [
          el('div', { class: 'cart-item-title', text: line.title }),
          el('div', { class: 'cart-item-price', text: money(line.unit) + ' × ' + c.qty }),
          controls
        ]),
        el('button', { class: 'icon-btn', type: 'button', 'aria-label': t('remove') + ' ' + line.title,
          html: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6"/></svg>',
          onclick: function () { cart.splice(idx, 1); saveCart(); updateCartUI(); toast(t('removed')); } })
      ]));
    });
  }
  function changeCartQty(idx, delta) {
    if (!cart[idx]) return;
    cart[idx].qty = Math.max(1, Math.min(99, cart[idx].qty + delta));
    saveCart(); updateCartUI();
  }

  /* ============================================================== OVERLAYS */
  var lastFocused = null;
  var overlayStack = [];
  function openOverlay(node) {
    if (!node) return;
    lastFocused = document.activeElement;
    overlayStack = overlayStack.filter(function (n) { return n !== node; });
    overlayStack.push(node);
    node.classList.add('open');
    node.setAttribute('aria-hidden', 'false');
    var focusable = node.querySelector('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])');
    if (focusable) focusable.focus();
    document.body.style.overflow = 'hidden';
  }
  function closeOverlay(node) {
    if (!node) return;
    if (node.id === 'pdpModal') resetAllInlineZooms();
    overlayStack = overlayStack.filter(function (n) { return n !== node; });
    node.classList.remove('open');
    node.setAttribute('aria-hidden', 'true');
    if (!anyOverlayOpen()) document.body.style.overflow = '';
    if (lastFocused && lastFocused.focus) lastFocused.focus();
  }
  function anyOverlayOpen() {
    return $$('.pdp-overlay.open, .cart-drawer.open, .info-sidebar.open, .modal-overlay.open, .nav-sheet.open, .img-zoom-overlay.open').length > 0;
  }
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') {
      var top = overlayStack[overlayStack.length - 1];
      if (top && top.classList.contains('open')) {
        if (top.id === 'cartDrawer') toggleCartDrawer(false);
        else if (top.id === 'infoSidebar') toggleSidebar(false);
        else closeOverlay(top);
        return;
      }
      var zm = $('#imgZoomModal'); if (zm && zm.classList.contains('open')) { closeOverlay(zm); return; }
      var cfm = $('#confirmModal'); if (cfm && cfm.classList.contains('open')) { closeOverlay(cfm); return; }
      var co = $('#checkoutModal'); if (co && co.classList.contains('open')) { closeOverlay(co); return; }
      var pdp = $('#pdpModal'); if (pdp && pdp.classList.contains('open')) { closeOverlay(pdp); return; }
      var dr = $('#cartDrawer'); if (dr && dr.classList.contains('open')) { toggleCartDrawer(false); return; }
      var sb = $('#infoSidebar'); if (sb && sb.classList.contains('open')) { toggleSidebar(false); return; }
    }
    if (e.key === 'Tab') {
      var open = $$('.pdp-overlay.open, .modal-overlay.open, .nav-sheet.open').pop() ||
                 ($('#cartDrawer') && $('#cartDrawer').classList.contains('open') ? $('#cartDrawer') : null) ||
                 ($('#infoSidebar') && $('#infoSidebar').classList.contains('open') ? $('#infoSidebar') : null);
      if (!open) return;
      var f = $$('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])', open)
        .filter(function (n) { return n.offsetParent !== null || n === document.activeElement; });
      if (!f.length) return;
      var first = f[0], last = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
  });

  function toggleCartDrawer(show) {
    var d = $('#cartDrawer'), o = $('#cartOverlay');
    if (!d) return;
    if (show) { openOverlay(d); if (o) o.classList.add('open'); }
    else { closeOverlay(d); if (o) o.classList.remove('open'); }
  }

  function toggleSidebar(show) {
    var sb = $('#infoSidebar'), o = $('#sidebarOverlay');
    if (!sb) return;
    var btn = $('[data-action="open-sidebar"]');
    if (show) {
      openOverlay(sb);
      if (o) o.classList.add('open');
      if (btn) btn.setAttribute('aria-expanded', 'true');
    } else {
      closeOverlay(sb);
      if (o) o.classList.remove('open');
      if (btn) btn.setAttribute('aria-expanded', 'false');
    }
  }

  /* ============================================================ PRODUCT PDP */
  var modal = { productId: null, variantIndex: 0, sizeIndex: 0, qty: 1, imageIndex: 0 };

  function openProductModal(id) {
    var p = findProduct(id);
    if (!p) return;
    modal = { productId: id, variantIndex: 0, sizeIndex: 0, qty: 1, imageIndex: 0 };
    var node = $('#pdpModal');
    var main = $('#pdpMainImg');
    main.src = imgSrc(p.images[0]);
    main.alt = p.title.en;
    $('#pdpTitle').textContent = L(p.title);
    $('#pdpBrand').textContent = p.brand + ' · SKU ' + p.sku;
    $('#pdpSummary').textContent = L(p.summary);
    var deliveryNote = $('#pdpDeliveryNote');
    if (deliveryNote) deliveryNote.textContent = shipNote() + ' delivery';

    var thumbs = $('#pdpThumbs');
    thumbs.textContent = '';
    if (p.images.length > 1) {
      thumbs.style.display = 'flex';
      p.images.forEach(function (src, i) {
        thumbs.appendChild(el('button', {
          type: 'button', class: 'pdp-thumb' + (i === 0 ? ' active' : ''),
          'aria-label': 'Show image ' + (i + 1), 'aria-pressed': i === 0 ? 'true' : 'false',
          onclick: function () { selectImage(i); }
        }, [img(imgSrc(src), '', { w: 80, h: 80 })]));
      });
    } else { thumbs.style.display = 'none'; }

    /* One dot per photo, kept in sync with thumbnails and swipes. */
    var dots = $('#pdpDots');
    if (dots) {
      dots.textContent = '';
      p.images.forEach(function (_, i) {
        dots.appendChild(el('button', {
          type: 'button', class: 'pdp-dot' + (i === 0 ? ' active' : ''),
          'aria-label': 'Show image ' + (i + 1), 'aria-current': i === 0 ? 'true' : 'false',
          onclick: function () { selectImage(i); }
        }));
      });
    }

    /* Size selector: shown only for products that define "sizes" (first size preselected). */
    var sizeSet = $('#sizeSet'), sizePills = $('#sizePills');
    if (sizeSet && sizePills) {
      sizePills.textContent = '';
      sizeSet.hidden = !hasSizes(p);
      if (hasSizes(p)) {
        var sizeLegend = $('#sizeLegend');
        if (sizeLegend) sizeLegend.textContent = t('size');
        p.sizes.forEach(function (sz, i) {
          sizePills.appendChild(el('button', {
            type: 'button', role: 'radio', 'aria-checked': i === 0 ? 'true' : 'false',
            class: 'variant-pill' + (i === 0 ? ' selected' : ''),
            onclick: function () { selectSize(i); }
          }, [document.createTextNode(L(sz) || sz.name)]));
        });
      }
    }

    /* Option / Pack selector: the heading is "Pack" when the product sets variantLabel. */
    var variantLegend = $('#variantLegend');
    if (variantLegend) variantLegend.textContent = p.variantLabel ? L(p.variantLabel) : 'Select option';
    var pills = $('#variantPills');
    pills.textContent = '';
    p.variants.forEach(function (v, i) {
      pills.appendChild(el('button', {
        type: 'button', role: 'radio', 'aria-checked': i === 0 ? 'true' : 'false',
        class: 'variant-pill' + (i === 0 ? ' selected' : ''),
        onclick: function () { selectVariant(i); }
      }, [
        document.createTextNode(L(v) || v.name),
        v.extraCost ? el('span', { class: 'variant-up', text: ' +Rs. ' + PKR.format(v.extraCost) }) : null
      ]));
    });

    var feats = $('#pdpFeatures');
    feats.textContent = '';
    (L(p.features) || []).forEach(function (f) { feats.appendChild(el('li', { text: f })); });

    var contentBox = feats.parentNode;
    var specsDl = $('#pdpSpecs');
    if (!specsDl && contentBox) {
      specsDl = el('dl', { class: 'spec-table', id: 'pdpSpecs', style: 'margin:14px 0;' });
      contentBox.insertBefore(specsDl, feats.nextSibling);
    }
    if (specsDl) {
      specsDl.textContent = '';
      var specKeys = Object.keys(p.specs || {});
      specsDl.style.display = specKeys.length ? '' : 'none';
      specKeys.forEach(function (k) {
        specsDl.appendChild(el('div', {}, [
          el('dt', { text: k }),
          el('dd', { text: String(p.specs[k]) })
        ]));
      });
    }

    var pageLinkWrap = $('#pdpPageLinkWrap');
    if (!pageLinkWrap && contentBox) {
      pageLinkWrap = el('p', { class: 'pdp-summary', id: 'pdpPageLinkWrap', style: 'margin-top:8px;' }, [
        el('a', { id: 'pdpPageLink', href: '/products/' + p.slug + '.html', style: 'color:var(--green-dark);font-weight:800;' })
      ]);
      contentBox.appendChild(pageLinkWrap);
    }
    var pageLink = $('#pdpPageLink');
    if (pageLink) {
      pageLink.href = '/products/' + p.slug + '.html';
      pageLink.textContent = lang === 'ur' ? 'مکمل پروڈکٹ پیج اور شیئر لنک دیکھیں ←' : 'View full product page & shareable link →';
    }

    var stickyBar = node ? node.querySelector('.sticky-cart-bar') : null;
    if (stickyBar) {
      stickyBar.textContent = '';
      stickyBar.style.display = 'grid';
      stickyBar.style.gap = '10px';
      if (p.stock > 0) {
        stickyBar.style.gridTemplateColumns = '1fr 1fr';
        stickyBar.appendChild(el('button', {
          class: 'checkout-btn', type: 'button', 'data-action': 'add-from-modal',
          text: t('addToCart')
        }));
        var needsAdv = isFullAdvanceProduct(p);
        stickyBar.appendChild(el('button', {
          class: 'checkout-btn', type: 'button', 'data-action': 'buy-from-modal',
          style: 'background:var(--ink);color:#fff;',
          text: needsAdv
            ? (lang === 'ur' ? 'فوری آرڈر کریں' : 'Buy Now')
            : (lang === 'ur' ? 'فوری آرڈر (COD)' : 'Buy Now (COD)')
        }));
      } else {
        stickyBar.style.gridTemplateColumns = '1fr';
        stickyBar.appendChild(el('button', {
          class: 'checkout-btn', type: 'button', 'data-action': 'ask-whatsapp', 'data-product-id': p.id,
          style: 'background:var(--ink);color:#fff;',
          text: lang === 'ur' ? 'واٹس ایپ پر پوچھیں' : 'Ask on WhatsApp'
        }));
      }
    }

    var warr = $('#pdpWarranty');
    if (warr) warr.textContent = p.warranty || (CFG.policy && CFG.policy.defaultWarranty ? L(CFG.policy.defaultWarranty) : '');

    var rel = $('#relatedProducts');
    rel.textContent = '';
    var related = PRODUCTS.filter(function (x) { return x.category === p.category && x.id !== p.id; }).slice(0, 4);
    var relSection = rel.closest('.related-section');
    if (relSection) relSection.style.display = related.length ? '' : 'none';
    related.forEach(function (r) {
      rel.appendChild(el('a', { class: 'related-card', href: '/products/' + r.slug + '.html' }, [
        img(imgSrc(r.images[0]), r.title.en, { w: 200, h: 200 }),
        el('div', { class: 'related-title', text: L(r.title) }),
        el('div', { class: 'related-price', text: money(r.price) })
      ]));
    });

    $('#qtyDisplay').textContent = '1';
    updatePriceDisplay();
    openOverlay(node);
  }

  function syncDots(i) {
    $$('#pdpDots .pdp-dot').forEach(function (d, idx) {
      d.classList.toggle('active', idx === i);
      d.setAttribute('aria-current', idx === i ? 'true' : 'false');
    });
  }

  /* Smoothly center the active thumbnail horizontally without moving page scroll. */
  function scrollThumbIntoView(btn) {
    if (!btn || !btn.parentElement) return;
    var box = btn.parentElement;
    if (box.scrollWidth <= box.clientWidth + 2) return;
    var target = btn.offsetLeft - (box.clientWidth - btn.offsetWidth) / 2;
    var maxScroll = box.scrollWidth - box.clientWidth;
    target = Math.max(0, Math.min(maxScroll, target));
    if (typeof box.scrollTo === 'function') {
      try { box.scrollTo({ left: target, behavior: 'smooth' }); }
      catch (err) { box.scrollLeft = target; }
    } else {
      box.scrollLeft = target;
    }
  }

  /* Gently animate a single-img gallery swap (Quick View & Zoom Lightbox). */
  function animateImgSwap(imgEl, dir) {
    if (!imgEl || !dir || typeof window.requestAnimationFrame !== 'function') return;
    imgEl.classList.add('is-dragging');
    imgEl.style.transition = 'none';
    imgEl.style.opacity = '0.35';
    imgEl.style.transform = 'translate3d(' + (dir > 0 ? 38 : -38) + 'px,0,0) scale(1)';
    /* Force reflow only when attached and painted */
    void imgEl.offsetWidth;
    window.requestAnimationFrame(function () {
      imgEl.classList.remove('is-dragging');
      imgEl.style.transition = '';
      imgEl.style.opacity = '';
      imgEl.style.transform = 'translate3d(0,0,0) scale(1)';
    });
  }

  function preloadUrl(url) {
    if (!url || typeof Image === 'undefined') return;
    var pre = new Image();
    pre.decoding = 'async';
    pre.src = imgSrc(url);
  }

  /* Swipe left/right on a single-img stage (Quick View) with live 1:1 finger follow. */
  function bindImageSwipe(imgEl, getCount, onStep) {
    if (!imgEl) return;
    imgEl.setAttribute('draggable', 'false');
    var startX = null, startY = null, startAt = 0, locked = null, lastDx = 0;
    function resetDrag() {
      startX = null; startY = null; locked = null; lastDx = 0;
      imgEl.classList.remove('is-dragging');
      imgEl.style.transform = '';
      imgEl.style.opacity = '';
    }
    imgEl.addEventListener('touchstart', function (e) {
      if ((e.touches && e.touches.length >= 2) || imgEl.dataset.inlineZoomed === '1') {
        resetDrag();
        return;
      }
      var t = (e.touches && e.touches[0]) || (e.changedTouches && e.changedTouches[0]);
      if (!t) return;
      startX = t.clientX; startY = t.clientY; startAt = Date.now();
      locked = null; lastDx = 0;
    }, { passive: true });
    imgEl.addEventListener('touchmove', function (e) {
      if ((e.touches && e.touches.length >= 2) || imgEl.dataset.inlineZoomed === '1') {
        resetDrag();
        return;
      }
      if (startX === null || getCount() <= 1) return;
      var t = (e.touches && e.touches[0]) || (e.changedTouches && e.changedTouches[0]);
      if (!t) return;
      var dx = t.clientX - startX, dy = t.clientY - startY;
      if (locked === null) {
        if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
        locked = Math.abs(dx) > Math.abs(dy) * 1.15 ? 'x' : 'y';
      }
      if (locked === 'x') {
        if (e.cancelable) e.preventDefault();
        lastDx = dx;
        var w = imgEl.clientWidth || 320;
        var damp = Math.max(-w * 0.45, Math.min(w * 0.45, dx));
        imgEl.classList.add('is-dragging');
        imgEl.style.transform = 'translate3d(' + damp.toFixed(1) + 'px,0,0)';
        imgEl.style.opacity = String(Math.max(0.45, 1 - Math.abs(damp) / (w * 1.4)));
      }
    }, { passive: false });
    imgEl.addEventListener('touchend', function (e) {
      if (startX === null) return;
      var t = e.changedTouches && e.changedTouches[0];
      var dx = t ? (t.clientX - startX) : lastDx;
      var dy = t ? (t.clientY - startY) : 0;
      var dt = Math.max(1, Date.now() - startAt);
      var wasX = locked === 'x' || (locked === null && Math.abs(dx) > Math.abs(dy) * 1.2);
      var vel = Math.abs(dx) / dt;
      resetDrag();
      if (wasX && (Math.abs(dx) > 36 || (Math.abs(dx) > 18 && vel > 0.35))) {
        var count = getCount();
        if (count > 1) {
          imgEl.dataset.swipedAt = String(Date.now());
          onStep(dx < 0 ? 1 : -1, count);
        }
      }
    }, { passive: true });
    imgEl.addEventListener('touchcancel', resetDrag, { passive: true });
  }

  /* Direct inline two-finger pinch-to-zoom (1x – 2.5x) on product photos
     (works across all 36 product page galleries + Quick View modal).
     1-finger swipe & vertical scroll stay 100% native when at 1x. */
  var inlineZoomResetters = [];
  function resetAllInlineZooms() {
    inlineZoomResetters.forEach(function (fn) { try { fn(); } catch (e) {} });
  }
  function bindInlinePinchZoom(imgEl, stageEl, trackEl) {
    if (!imgEl || imgEl.dataset.pinchBound === '1') return null;
    imgEl.dataset.pinchBound = '1';
    var st = { scale: 1, tx: 0, ty: 0, mode: 'none', startDist: 0, startScale: 1, smx: 0, smy: 0, sx: 0, sy: 0, bx: 0, by: 0, hdLoaded: false };
    var resetPill = stageEl ? stageEl.querySelector('.pdp-inline-zoom-pill') : null;
    if (stageEl && !resetPill) {
      resetPill = el('button', {
        type: 'button',
        class: 'pdp-inline-zoom-pill',
        hidden: true,
        'aria-label': 'Reset image zoom to 100%',
        text: '1.0× · Reset',
        onclick: function (ev) { ev.stopPropagation(); resetAllInlineZooms(); }
      });
      stageEl.appendChild(resetPill);
    }
    function dist(a, b) {
      var dx = b.clientX - a.clientX, dy = b.clientY - a.clientY;
      return Math.sqrt(dx * dx + dy * dy) || 1;
    }
    function upgradeHd() {
      if (st.hdLoaded) return;
      var z = imgEl.getAttribute('data-zoom-src');
      if (!z || imgEl.getAttribute('src') === z) { st.hdLoaded = true; return; }
      st.hdLoaded = true;
      var loader = new Image();
      loader.decoding = 'async';
      loader.onload = function () {
        imgEl.removeAttribute('srcset');
        imgEl.src = z;
      };
      loader.src = z;
    }
    function clampPan(s, tx, ty) {
      if (s <= 1.01) return { x: 0, y: 0 };
      var w = imgEl.clientWidth || (stageEl ? stageEl.clientWidth : 320) || 320;
      var h = imgEl.clientHeight || w;
      var maxX = ((s - 1) * w) / 2;
      var maxY = ((s - 1) * h) / 2;
      return {
        x: Math.max(-maxX, Math.min(maxX, tx)),
        y: Math.max(-maxY, Math.min(maxY, ty))
      };
    }
    function apply(scale, tx, ty) {
      var s = Math.max(1, Math.min(ZOOM_MAX, Math.round(scale * 100) / 100));
      var clamped = clampPan(s, tx, ty);
      st.scale = s; st.tx = clamped.x; st.ty = clamped.y;
      var zoomed = s > 1.02;
      imgEl.dataset.inlineZoomed = zoomed ? '1' : '0';
      imgEl.classList.toggle('is-inline-zoomed', zoomed);
      if (trackEl) trackEl.classList.toggle('is-inline-zoomed', zoomed);
      if (zoomed) {
        if (s >= 1.18) upgradeHd();
        imgEl.style.transform = 'translate3d(' + st.tx.toFixed(1) + 'px,' + st.ty.toFixed(1) + 'px,0) scale(' + s + ')';
        if (resetPill) {
          resetPill.textContent = s.toFixed(1) + '× · Reset';
          resetPill.hidden = false;
        }
      } else {
        imgEl.style.transform = '';
        if (resetPill) resetPill.hidden = true;
      }
    }
    function reset() {
      st.mode = 'none';
      imgEl.classList.remove('is-pinching');
      apply(1, 0, 0);
    }
    inlineZoomResetters.push(reset);

    imgEl.addEventListener('touchstart', function (e) {
      if (!e.touches) return;
      if (e.touches.length === 2) {
        if (e.cancelable) e.preventDefault();
        st.mode = 'pinch';
        st.startDist = dist(e.touches[0], e.touches[1]);
        st.startScale = st.scale;
        st.smx = (e.touches[0].clientX + e.touches[1].clientX) / 2;
        st.smy = (e.touches[0].clientY + e.touches[1].clientY) / 2;
        st.bx = st.tx; st.by = st.ty;
        imgEl.dataset.pinchedAt = String(Date.now());
        imgEl.classList.add('is-pinching');
      } else if (e.touches.length === 1 && st.scale > 1.02) {
        st.mode = 'pan';
        st.sx = e.touches[0].clientX; st.sy = e.touches[0].clientY;
        st.bx = st.tx; st.by = st.ty;
        imgEl.classList.add('is-pinching');
      }
    }, { passive: false });

    imgEl.addEventListener('touchmove', function (e) {
      if (!e.touches) return;
      if (e.touches.length === 2) {
        if (e.cancelable) e.preventDefault();
        if (st.mode !== 'pinch') {
          st.mode = 'pinch';
          st.startDist = dist(e.touches[0], e.touches[1]);
          st.startScale = st.scale;
          st.smx = (e.touches[0].clientX + e.touches[1].clientX) / 2;
          st.smy = (e.touches[0].clientY + e.touches[1].clientY) / 2;
          st.bx = st.tx; st.by = st.ty;
          imgEl.classList.add('is-pinching');
        }
        var d = dist(e.touches[0], e.touches[1]);
        var ratio = d / st.startDist;
        var nextScale = Math.max(1, Math.min(ZOOM_MAX, st.startScale * ratio));
        var mx = (e.touches[0].clientX + e.touches[1].clientX) / 2;
        var my = (e.touches[0].clientY + e.touches[1].clientY) / 2;
        var rect = imgEl.getBoundingClientRect();
        var cx = rect.left + rect.width / 2;
        var cy = rect.top + rect.height / 2;
        var k = st.startScale > 0 ? (nextScale / st.startScale) : 1;
        var ntx = st.bx * k + (mx - st.smx) - (st.smx - cx) * (k - 1);
        var nty = st.by * k + (my - st.smy) - (st.smy - cy) * (k - 1);
        imgEl.dataset.pinchedAt = String(Date.now());
        apply(nextScale, ntx, nty);
      } else if (st.mode === 'pan' && e.touches.length === 1 && st.scale > 1.02) {
        if (e.cancelable) e.preventDefault();
        var dx = e.touches[0].clientX - st.sx;
        var dy = e.touches[0].clientY - st.sy;
        if (Math.abs(dx) > 4 || Math.abs(dy) > 4) imgEl.dataset.pinchedAt = String(Date.now());
        apply(st.scale, st.bx + dx, st.by + dy);
      }
    }, { passive: false });

    imgEl.addEventListener('touchend', function (e) {
      var remaining = e.touches ? e.touches.length : 0;
      if (st.mode === 'pinch') imgEl.dataset.pinchedAt = String(Date.now());
      if (remaining === 1 && st.scale > 1.05) {
        st.mode = 'pan';
        st.sx = e.touches[0].clientX; st.sy = e.touches[0].clientY;
        st.bx = st.tx; st.by = st.ty;
        return;
      }
      if (remaining === 0) {
        st.mode = 'none';
        imgEl.classList.remove('is-pinching');
        if (st.scale < 1.06) apply(1, 0, 0);
      }
    }, { passive: true });

    imgEl.addEventListener('touchcancel', function () {
      st.mode = 'none';
      imgEl.classList.remove('is-pinching');
      if (st.scale < 1.06) apply(1, 0, 0);
    }, { passive: true });

    /* iOS Safari two-finger gesture fallback & prevent competing page jitter over image */
    imgEl.addEventListener('gesturestart', function (e) {
      if (e.cancelable) e.preventDefault();
      st.startScale = st.scale;
      imgEl.classList.add('is-pinching');
    }, { passive: false });
    imgEl.addEventListener('gesturechange', function (e) {
      if (e.cancelable) e.preventDefault();
      if (typeof e.scale === 'number') {
        imgEl.dataset.pinchedAt = String(Date.now());
        apply(st.startScale * e.scale, st.tx, st.ty);
      }
    }, { passive: false });
    imgEl.addEventListener('gestureend', function () {
      imgEl.classList.remove('is-pinching');
      if (st.scale < 1.06) apply(1, 0, 0);
    }, { passive: true });

    /* Laptop two-finger trackpad pinch (ctrlKey + wheel) */
    imgEl.addEventListener('wheel', function (e) {
      if (!e.ctrlKey) return;
      e.preventDefault();
      var delta = -e.deltaY * 0.012;
      var next = st.scale + delta;
      apply(next < 1.03 ? 1 : next, st.tx, st.ty);
    }, { passive: false });

    return reset;
  }

  /* ================================================= BOUNDED IMAGE ZOOM */
  var ZOOM_MIN = 1;
  var ZOOM_MAX = 2.5;
  var ZOOM_STEP = 0.5;
  var zoomState = { images: [], alt: '', index: 0, scale: 1, tx: 0, ty: 0, onSync: null };

  function clampPan(scale, tx, ty) {
    if (scale <= 1) return { tx: 0, ty: 0 };
    var vp = $('#imgZoomViewport');
    var vw = (vp && vp.clientWidth) ? vp.clientWidth : 400;
    var vh = (vp && vp.clientHeight) ? vp.clientHeight : 400;
    var maxX = ((scale - 1) * vw) / 2;
    var maxY = ((scale - 1) * vh) / 2;
    return {
      tx: Math.max(-maxX, Math.min(maxX, tx)),
      ty: Math.max(-maxY, Math.min(maxY, ty))
    };
  }

  function setImageZoom(nextScale, nextTx, nextTy) {
    var s = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, Number(nextScale) || 1));
    s = Math.round(s * 100) / 100;
    var pan = clampPan(s, nextTx !== undefined ? nextTx : zoomState.tx, nextTy !== undefined ? nextTy : zoomState.ty);
    zoomState.scale = s;
    zoomState.tx = pan.tx;
    zoomState.ty = pan.ty;
    var imgEl = $('#imgZoomImg');
    var vp = $('#imgZoomViewport');
    if (imgEl) {
      imgEl.style.transform = 'translate3d(' + pan.tx.toFixed(1) + 'px,' + pan.ty.toFixed(1) + 'px,0) scale(' + s + ')';
    }
    if (vp) vp.classList.toggle('is-zoomed', s > 1);
    var lvl = $('#imgZoomLevel');
    if (lvl) {
      var label = (s % 1 === 0 ? s.toFixed(0) : s.toFixed(1).replace(/\.0$/, '')) + '×';
      lvl.textContent = s >= ZOOM_MAX ? label + ' Max' : label;
      lvl.setAttribute('aria-label', 'Reset zoom, currently ' + label);
    }
    var outBtn = $('#imgZoomOut');
    var inBtn = $('#imgZoomIn');
    if (outBtn) outBtn.disabled = s <= ZOOM_MIN;
    if (inBtn) inBtn.disabled = s >= ZOOM_MAX;
  }

  function showZoomIndex(idx, dir) {
    var list = zoomState.images;
    if (!list.length) return;
    var n = list.length;
    zoomState.index = ((idx % n) + n) % n;
    var imgEl = $('#imgZoomImg');
    if (imgEl) {
      imgEl.src = imgSrc(list[zoomState.index]);
      imgEl.alt = zoomState.alt + (n > 1 ? ' (' + (zoomState.index + 1) + ' of ' + n + ')' : '');
      imgEl.style.opacity = '';
    }
    var ctr = $('#imgZoomCounter');
    if (ctr) ctr.textContent = (zoomState.index + 1) + ' / ' + n;
    var prev = $('#imgZoomPrev'), next = $('#imgZoomNext');
    if (prev) prev.hidden = n <= 1;
    if (next) next.hidden = n <= 1;
    setImageZoom(1, 0, 0);
    if (dir && n > 1) animateImgSwap(imgEl, dir);
    if (n > 1) {
      preloadUrl(list[(zoomState.index + 1) % n]);
      preloadUrl(list[(zoomState.index - 1 + n) % n]);
    }
    if (typeof zoomState.onSync === 'function') zoomState.onSync(zoomState.index);
  }

  function ensureZoomModal() {
    if ($('#imgZoomModal')) return $('#imgZoomModal');
    var prevBtn = el('button', {
      type: 'button', id: 'imgZoomPrev', class: 'img-zoom-nav prev',
      'aria-label': 'Previous image', text: '‹',
      onclick: function (e) { e.stopPropagation(); showZoomIndex(zoomState.index - 1, -1); }
    });
    var nextBtn = el('button', {
      type: 'button', id: 'imgZoomNext', class: 'img-zoom-nav next',
      'aria-label': 'Next image', text: '›',
      onclick: function (e) { e.stopPropagation(); showZoomIndex(zoomState.index + 1, 1); }
    });
    var imgEl = el('img', { id: 'imgZoomImg', class: 'img-zoom-img', alt: '', draggable: 'false' });
    var vp = el('div', { id: 'imgZoomViewport', class: 'img-zoom-viewport' }, [prevBtn, imgEl, nextBtn]);
    var overlay = el('div', {
      id: 'imgZoomModal', class: 'img-zoom-overlay', role: 'dialog',
      'aria-modal': 'true', 'aria-label': 'Product image viewer', 'aria-hidden': 'true'
    }, [
      el('div', { class: 'img-zoom-top' }, [
        el('span', { id: 'imgZoomCounter', class: 'img-zoom-counter', text: '1 / 1' }),
        el('span', { id: 'imgZoomHint', class: 'img-zoom-hint', text: 'Tap or pinch to zoom (max 2.5×)' }),
        el('button', {
          type: 'button', class: 'img-zoom-close', 'aria-label': 'Close image viewer', text: '✕',
          onclick: function () { closeOverlay(overlay); }
        })
      ]),
      vp,
      el('div', { class: 'img-zoom-bar' }, [
        el('div', { class: 'img-zoom-pill', role: 'group', 'aria-label': 'Zoom controls' }, [
          el('button', {
            type: 'button', id: 'imgZoomOut', class: 'img-zoom-btn', 'aria-label': 'Zoom out', text: '−',
            onclick: function () { setImageZoom(zoomState.scale - ZOOM_STEP); }
          }),
          el('button', {
            type: 'button', id: 'imgZoomLevel', class: 'img-zoom-level', text: '1×',
            onclick: function () { setImageZoom(1, 0, 0); }
          }),
          el('button', {
            type: 'button', id: 'imgZoomIn', class: 'img-zoom-btn', 'aria-label': 'Zoom in (max 2.5x)', text: '+',
            onclick: function () { setImageZoom(zoomState.scale + ZOOM_STEP); }
          })
        ])
      ])
    ]);

    /* Mouse wheel zoom (bounded 1x–2.5x) */
    vp.addEventListener('wheel', function (e) {
      e.preventDefault();
      var delta = e.deltaY < 0 ? 0.25 : -0.25;
      setImageZoom(zoomState.scale + delta);
    }, { passive: false });

    /* Mouse drag-to-pan (when zoomed) or drag-to-swipe (at 1x) + click to toggle 1x <-> 2x */
    var drag = { active: false, moved: false, sx: 0, sy: 0, bx: 0, by: 0, mode: 'none', lastDx: 0, t0: 0 };
    vp.addEventListener('mousedown', function (e) {
      if (e.button !== 0 || e.target.closest('button')) return;
      drag.active = true; drag.moved = false; drag.lastDx = 0; drag.t0 = Date.now();
      drag.sx = e.clientX; drag.sy = e.clientY;
      drag.bx = zoomState.tx; drag.by = zoomState.ty;
      drag.mode = zoomState.scale > 1 ? 'pan' : (zoomState.images.length > 1 ? 'swipe' : 'none');
      if (drag.mode !== 'none') vp.classList.add('is-dragging');
    });
    window.addEventListener('mousemove', function (e) {
      if (!drag.active) return;
      var dx = e.clientX - drag.sx, dy = e.clientY - drag.sy;
      if (drag.mode === 'pan' && zoomState.scale > 1) {
        if (Math.abs(dx) > 4 || Math.abs(dy) > 4) drag.moved = true;
        setImageZoom(zoomState.scale, drag.bx + dx, drag.by + dy);
      } else if (drag.mode === 'swipe' && Math.abs(dx) > 6) {
        drag.moved = true; drag.lastDx = dx;
        var vw = vp.clientWidth || 400;
        imgEl.style.transform = 'translate3d(' + dx.toFixed(1) + 'px,0,0) scale(1)';
        imgEl.style.opacity = String(Math.max(0.45, 1 - Math.abs(dx) / (vw * 1.4)));
      }
    });
    window.addEventListener('mouseup', function () {
      if (!drag.active) return;
      var mode = drag.mode, dx = drag.lastDx, dt = Math.max(1, Date.now() - drag.t0);
      drag.active = false; drag.mode = 'none'; drag.lastDx = 0;
      vp.classList.remove('is-dragging');
      if (mode === 'swipe') {
        imgEl.style.opacity = '';
        if (Math.abs(dx) > 45 || (Math.abs(dx) > 20 && Math.abs(dx) / dt > 0.35)) {
          showZoomIndex(zoomState.index + (dx < 0 ? 1 : -1), dx < 0 ? 1 : -1);
        } else {
          setImageZoom(1, 0, 0);
        }
      }
    });
    vp.addEventListener('click', function (e) {
      if (e.target.closest('button')) return;
      if (drag.moved) { drag.moved = false; return; }
      setImageZoom(zoomState.scale > 1 ? 1 : 2, 0, 0);
    });

    /* Touch pinch-to-zoom (capped at 2.5x) with two-finger focal midpoint & smooth 2->1 finger handoff */
    var touch = { mode: 'none', startDist: 0, startScale: 1, smx: 0, smy: 0, sx: 0, sy: 0, bx: 0, by: 0, moved: false, lastDx: 0, t0: 0 };
    function touchDist(t1, t2) {
      var dx = t2.clientX - t1.clientX, dy = t2.clientY - t1.clientY;
      return Math.sqrt(dx * dx + dy * dy);
    }
    function resetTouchZoom() {
      touch.mode = 'none'; touch.lastDx = 0;
      vp.classList.remove('is-pinching');
      vp.classList.remove('is-dragging');
      imgEl.style.opacity = '';
      if (zoomState.scale <= 1) setImageZoom(1, 0, 0);
    }
    vp.addEventListener('touchstart', function (e) {
      if (e.target.closest('button')) return;
      if (e.touches.length === 2) {
        if (e.cancelable) e.preventDefault();
        touch.mode = 'pinch';
        touch.startDist = touchDist(e.touches[0], e.touches[1]) || 1;
        touch.startScale = zoomState.scale;
        touch.smx = (e.touches[0].clientX + e.touches[1].clientX) / 2;
        touch.smy = (e.touches[0].clientY + e.touches[1].clientY) / 2;
        touch.bx = zoomState.tx; touch.by = zoomState.ty;
        touch.moved = true; touch.lastDx = 0;
        imgEl.style.opacity = '';
        vp.classList.add('is-pinching');
      } else if (e.touches.length === 1) {
        touch.mode = zoomState.scale > 1 ? 'pan' : 'swipe';
        touch.sx = e.touches[0].clientX; touch.sy = e.touches[0].clientY;
        touch.bx = zoomState.tx; touch.by = zoomState.ty;
        touch.moved = false; touch.lastDx = 0; touch.t0 = Date.now();
        if (touch.mode === 'pan') vp.classList.add('is-dragging');
      }
    }, { passive: false });
    vp.addEventListener('touchmove', function (e) {
      if (touch.mode === 'pinch' && e.touches.length === 2) {
        if (e.cancelable) e.preventDefault();
        var ratio = touchDist(e.touches[0], e.touches[1]) / touch.startDist;
        var nextScale = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, touch.startScale * ratio));
        var mx = (e.touches[0].clientX + e.touches[1].clientX) / 2;
        var my = (e.touches[0].clientY + e.touches[1].clientY) / 2;
        var rect = vp.getBoundingClientRect();
        var cx = rect.left + rect.width / 2;
        var cy = rect.top + rect.height / 2;
        var k = touch.startScale > 0 ? (nextScale / touch.startScale) : 1;
        var ntx = touch.bx * k + (mx - touch.smx) - (touch.smx - cx) * (k - 1);
        var nty = touch.by * k + (my - touch.smy) - (touch.smy - cy) * (k - 1);
        setImageZoom(nextScale, ntx, nty);
      } else if (touch.mode === 'pan' && e.touches.length === 1) {
        if (e.cancelable) e.preventDefault();
        var dx = e.touches[0].clientX - touch.sx, dy = e.touches[0].clientY - touch.sy;
        if (Math.abs(dx) > 4 || Math.abs(dy) > 4) touch.moved = true;
        setImageZoom(zoomState.scale, touch.bx + dx, touch.by + dy);
      } else if (touch.mode === 'swipe' && e.touches.length === 1 && zoomState.images.length > 1) {
        var sdx = e.touches[0].clientX - touch.sx, sdy = e.touches[0].clientY - touch.sy;
        if (Math.abs(sdx) > 8 && Math.abs(sdx) > Math.abs(sdy) * 1.1) {
          if (e.cancelable) e.preventDefault();
          touch.moved = true; touch.lastDx = sdx;
          vp.classList.add('is-dragging');
          var vw = vp.clientWidth || 360;
          imgEl.style.transform = 'translate3d(' + sdx.toFixed(1) + 'px,0,0) scale(1)';
          imgEl.style.opacity = String(Math.max(0.45, 1 - Math.abs(sdx) / (vw * 1.35)));
        }
      }
    }, { passive: false });
    vp.addEventListener('touchend', function (e) {
      if (touch.mode === 'pinch' && e.touches.length === 1 && zoomState.scale > 1.05) {
        touch.mode = 'pan';
        touch.sx = e.touches[0].clientX; touch.sy = e.touches[0].clientY;
        touch.bx = zoomState.tx; touch.by = zoomState.ty;
        vp.classList.remove('is-pinching');
        vp.classList.add('is-dragging');
        return;
      }
      if (touch.mode === 'swipe' && e.changedTouches.length === 1 && zoomState.images.length > 1) {
        var dx = e.changedTouches[0].clientX - touch.sx;
        var dy = e.changedTouches[0].clientY - touch.sy;
        var dt = Math.max(1, Date.now() - touch.t0);
        vp.classList.remove('is-dragging');
        imgEl.style.opacity = '';
        if ((Math.abs(dx) > 38 || (Math.abs(dx) > 18 && Math.abs(dx) / dt > 0.35)) && Math.abs(dx) > Math.abs(dy) * 1.15) {
          drag.moved = true;
          showZoomIndex(zoomState.index + (dx < 0 ? 1 : -1), dx < 0 ? 1 : -1);
        } else if (touch.moved) {
          drag.moved = true;
          setImageZoom(1, 0, 0);
        }
      } else if (touch.moved) {
        drag.moved = true;
      }
      if (e.touches.length === 0) {
        touch.mode = 'none'; touch.lastDx = 0;
        vp.classList.remove('is-pinching');
        vp.classList.remove('is-dragging');
        if (zoomState.scale < 1.05) setImageZoom(1, 0, 0);
      }
    }, { passive: true });
    vp.addEventListener('gesturestart', function (e) { if (e.cancelable) e.preventDefault(); touch.startScale = zoomState.scale; vp.classList.add('is-pinching'); }, { passive: false });
    vp.addEventListener('gesturechange', function (e) { if (e.cancelable) e.preventDefault(); if (typeof e.scale === 'number') setImageZoom(touch.startScale * e.scale); }, { passive: false });
    vp.addEventListener('gestureend', function () { vp.classList.remove('is-pinching'); if (zoomState.scale < 1.05) setImageZoom(1, 0, 0); }, { passive: true });
    vp.addEventListener('wheel', function (e) {
      if (!e.ctrlKey) return;
      e.preventDefault();
      setImageZoom(zoomState.scale + (-e.deltaY * 0.012));
    }, { passive: false });
    vp.addEventListener('touchcancel', resetTouchZoom, { passive: true });

    /* Keyboard navigation inside lightbox */
    document.addEventListener('keydown', function (e) {
      if (!overlay.classList.contains('open')) return;
      if (e.key === 'ArrowRight' && zoomState.images.length > 1) { e.preventDefault(); showZoomIndex(zoomState.index + 1, 1); }
      else if (e.key === 'ArrowLeft' && zoomState.images.length > 1) { e.preventDefault(); showZoomIndex(zoomState.index - 1, -1); }
      else if (e.key === '+' || e.key === '=') { e.preventDefault(); setImageZoom(zoomState.scale + ZOOM_STEP); }
      else if (e.key === '-') { e.preventDefault(); setImageZoom(zoomState.scale - ZOOM_STEP); }
      else if (e.key === '0') { e.preventDefault(); setImageZoom(1, 0, 0); }
    });

    document.body.appendChild(overlay);
    return overlay;
  }

  function openImageZoom(product, startIndex, onSync, overrideImages) {
    var p = product || findProduct(modal.productId);
    var imgs = (Array.isArray(overrideImages) && overrideImages.length)
      ? overrideImages.slice()
      : (p && Array.isArray(p.images) ? p.images.map(function (im, i) {
          return (Array.isArray(p.zoomImages) && p.zoomImages[i]) ? p.zoomImages[i] : im;
        }) : []);
    if (!imgs.length) return;
    var overlay = ensureZoomModal();
    zoomState.images = imgs;
    zoomState.alt = (p && p.title && p.title.en) || 'Product image';
    zoomState.onSync = onSync || null;
    var hint = $('#imgZoomHint');
    if (hint) hint.textContent = lang === 'ur' ? 'زوم کے لیے ٹیپ یا پنچ کریں (زیادہ سے زیادہ 2.5×)' : 'Tap or pinch to zoom (max 2.5×)';
    showZoomIndex(typeof startIndex === 'number' ? startIndex : (modal.imageIndex || 0), 0);
    openOverlay(overlay);
  }

  var staticGallery = { targetIdx: null, lockTimer: null, lastScrollAt: 0 };

  function getStaticSlideImgs() {
    return $$('#pdpImgTrack .pdp-img-slide img');
  }

  function getStaticZoomList(p) {
    var slides = getStaticSlideImgs();
    if (slides.length) {
      return slides.map(function (im) {
        return im.getAttribute('data-zoom-src') || im.getAttribute('src') || '';
      }).filter(Boolean);
    }
    if (!p || !Array.isArray(p.images)) return [];
    return p.images.map(function (im, idx) {
      return (Array.isArray(p.zoomImages) && p.zoomImages[idx]) ? p.zoomImages[idx] : im;
    });
  }

  function preloadAdjacentSlides(slides, idx) {
    var total = slides.length;
    if (total <= 1) return;
    [idx - 1, idx, idx + 1, idx + 2].forEach(function (k) {
      if (k >= 0 && k < total && slides[k].getAttribute('loading') === 'lazy') {
        slides[k].setAttribute('loading', 'eager');
      }
    });
  }

  function syncStaticGalleryUI(i, count) {
    if (count < 1) return;
    resetAllInlineZooms();
    var idx = Math.max(0, Math.min(count - 1, i));
    modal.imageIndex = idx;
    var slides = getStaticSlideImgs();
    if (slides.length && slides[idx]) {
      slides.forEach(function (im, k) {
        if (k === idx) im.id = 'pdpMainImg';
        else if (im.id === 'pdpMainImg') im.removeAttribute('id');
      });
      preloadAdjacentSlides(slides, idx);
    }
    var activeThumb = null;
    $$('.pdp-thumb').forEach(function (b, k) {
      var on = k === idx;
      b.classList.toggle('active', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
      if (on) activeThumb = b;
    });
    if (activeThumb) scrollThumbIntoView(activeThumb);
    var countBadge = $('#pdpImgCount');
    if (countBadge && count > 1) countBadge.textContent = (idx + 1) + ' / ' + count;
    var prevBtn = $('#pdpSlidePrev'), nextBtn = $('#pdpSlideNext');
    if (prevBtn) prevBtn.disabled = idx <= 0;
    if (nextBtn) nextBtn.disabled = idx >= count - 1;
    syncDots(idx);
  }

  function selectImage(i, dir) {
    var p = findProduct(modal.productId);
    if (!p || !p.images[i]) return;
    resetAllInlineZooms();
    var prev = modal.imageIndex;
    modal.imageIndex = i;
    var main = $('#pdpMainImg');
    main.src = imgSrc(p.images[i]);
    var zList = Array.isArray(p.zoomImages) && p.zoomImages[i] ? p.zoomImages[i] : p.images[i];
    main.setAttribute('data-zoom-src', imgSrc(zList));
    var slideDir = dir || (i === prev ? 0 : (i > prev ? 1 : -1));
    if (slideDir) animateImgSwap(main, slideDir);
    if (p.images.length > 1) {
      preloadUrl(p.images[(i + 1) % p.images.length]);
      preloadUrl(p.images[(i - 1 + p.images.length) % p.images.length]);
    }
    var activeThumb = null;
    $$('#pdpThumbs .pdp-thumb').forEach(function (b, idx) {
      var on = idx === i;
      b.classList.toggle('active', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
      if (on) activeThumb = b;
    });
    if (activeThumb) scrollThumbIntoView(activeThumb);
    syncDots(i);
  }

  function selectStaticImage(i, p, instant) {
    p = p || findProduct(modal.productId);
    var slides = getStaticSlideImgs();
    var count = slides.length || (p && p.images ? p.images.length : 0);
    if (!count) return;
    var idx = ((i % count) + count) % count;

    var track = $('#pdpImgTrack');
    if (track && slides.length) {
      syncStaticGalleryUI(idx, count);
      var w = track.clientWidth;
      if (w > 0) {
        var targetLeft = idx * w;
        if (Math.abs(track.scrollLeft - targetLeft) > 2) {
          staticGallery.targetIdx = idx;
          clearTimeout(staticGallery.lockTimer);
          staticGallery.lockTimer = setTimeout(function () { staticGallery.targetIdx = null; }, instant ? 40 : 520);
          if (typeof track.scrollTo === 'function') {
            try { track.scrollTo({ left: targetLeft, behavior: instant ? 'auto' : 'smooth' }); }
            catch (err) { track.scrollLeft = targetLeft; }
          } else {
            track.scrollLeft = targetLeft;
          }
        }
      }
      return;
    }

    if (!p || !p.images[idx]) return;
    modal.imageIndex = idx;
    var main = $('#pdpMainImg');
    var src = imgSrc(p.images[idx]);
    main.src = src;
    if (main.hasAttribute('srcset')) {
      main.setAttribute('srcset', imgSrc(thumbSrc(p.images[idx])) + ' 400w, ' + src + ' 800w');
    }
    syncStaticGalleryUI(idx, count);
  }
  /* Highlight pill i inside one selector group (#sizePills / #variantPills). */
  function markSelected(groupSelector, i) {
    $$(groupSelector + ' .variant-pill').forEach(function (b, idx) {
      b.classList.toggle('selected', idx === i);
      b.setAttribute('aria-checked', idx === i ? 'true' : 'false');
    });
  }
  function selectVariant(i) {
    modal.variantIndex = i;
    markSelected('#variantPills', i);
    updatePriceDisplay();
  }
  function selectSize(i) {
    modal.sizeIndex = i;
    markSelected('#sizePills', i);
  }
  function updatePriceDisplay() {
    var p = findProduct(modal.productId);
    if (!p) return;
    var now = variantPrice(p, modal.variantIndex), was = variantOldPrice(p, modal.variantIndex);
    $('#pdpPriceCurrent').textContent = money(now);
    var oldEl = $('#pdpPriceOld');
    oldEl.textContent = was > now ? money(was) : '';
    oldEl.style.display = was > now ? '' : 'none';
    var saveEl = $('#pdpSave');
    var pct = was > now ? Math.round(((was - now) / was) * 100) : 0;
    saveEl.textContent = pct > 0 ? 'Save ' + pct + '% · ' + money(was - now) : '';
    saveEl.style.display = pct > 0 ? '' : 'none';
  }
  function changeQty(delta) {
    modal.qty = Math.max(1, Math.min(99, modal.qty + delta));
    $('#qtyDisplay').textContent = String(modal.qty);
  }
  function addFromModal() {
    var p = findProduct(modal.productId);
    if (!p) return;
    addToCart(p.id, modal.variantIndex, modal.qty, modal.sizeIndex);
    closeOverlay($('#pdpModal'));
    toggleCartDrawer(true);
  }
  function buyFromModal() {
    var p = findProduct(modal.productId);
    if (!p) return;
    addToCart(p.id, modal.variantIndex, modal.qty, modal.sizeIndex);
    closeOverlay($('#pdpModal'));
    openCheckoutModal();
  }
  /* si = size index; only meaningful (and only stored) for products that define sizes. */
  function addToCart(id, vi, qty, si) {
    var p = findProduct(id);
    var size = hasSizes(p) ? (p.sizes[si] ? si : 0) : undefined;
    var existing = null;
    for (var i = 0; i < cart.length; i++) {
      if (cart[i].id === id && cart[i].variant === vi && cart[i].size === size) existing = cart[i];
    }
    if (existing) existing.qty = Math.min(99, existing.qty + qty);
    else {
      var line = { id: id, variant: vi, qty: qty };
      if (size !== undefined) line.size = size;
      cart.push(line);
    }
    saveCart(); updateCartUI(); toast(t('added'), 'success');
    var cartBadge = $('#cartBadge');
    if (cartBadge) {
      cartBadge.classList.remove('pop');
      void cartBadge.offsetWidth;
      cartBadge.classList.add('pop');
    }
    pulseCartButton();
    playCartChord();
    trackEvent('add_to_cart', {
      currency: 'PKR', value: cartTotal(),
      items: cart.map(function (c) { var l = cartLine(c); return { item_id: l.product.sku, item_name: l.title, quantity: c.qty, price: l.unit }; })
    });
  }

  /* =============================================================== CATALOG */
  var currentCategory = 'All';
  var searchTerm = '';
  var searchTimer = null;

  /* One matcher for the homepage grid and the search panel. Every word must
     match somewhere, in any order, and "6 kw" is treated the same as "6kw". */
  function searchNorm(x) {
    return String(x || '').toLowerCase().replace(/(\d)\s+(?=(?:kwh|kw|kva|va|ah|w|v|a)\b)/g, '$1').trim();
  }
  function matchesSearch(p, query) {
    var words = searchNorm(query).split(/\s+/).filter(Boolean);
    if (!words.length) return true;
    var cat = CATEGORIES.filter(function (c) { return c.id === p.category; })[0] || {};
    var hay = searchNorm([p.title.en, p.title.ur || '', p.brand, p.sku, cat.en || '', cat.ur || '', L(p.summary),
               (L(p.features) || []).join(' '),
               Object.keys(p.specs || {}).join(' '),
               Object.values(p.specs || {}).join(' ')].join(' '));
    return words.every(function (w) { return hay.indexOf(w) !== -1; });
  }

  function renderProducts(animate) {
    var grid = $('#productGrid');
    if (!grid) return;
    var list = applySort(PRODUCTS.filter(function (p) {
      if (currentCategory !== 'All' && p.category !== currentCategory) return false;
      return matchesSearch(p, searchTerm);
    }));
    grid.textContent = '';
    if (!list.length) { grid.appendChild(el('p', { class: 'empty-state', text: t('noResults') })); return; }
    var frag = document.createDocumentFragment();
    list.forEach(function (p, idx) {
      var st = stockLabel(p);
      var waMsg = (p.stock > 0 ? 'Assalam o Alaikum! I want to order: ' : 'Assalam o Alaikum! Is this available: ') +
                  (lang === 'ur' && p.title.ur ? p.title.ur : p.title.en) +
                  ' - ' + money(p.price) + ' (hallroadlahore.com)';
      var cardImg = img(imgSrc(thumbSrc(p.images[0])), p.title.en, { class: 'product-image', w: 400, h: 400, eager: idx < 2 });
      cardImg.setAttribute('srcset', imgSrc(thumbSrc(p.images[0])) + ' 400w, ' + imgSrc(p.images[0]) + ' 800w');
      cardImg.setAttribute('sizes', '(max-width: 760px) 45vw, (max-width: 1050px) 30vw, 260px');
      var card = el('a', {
        class: 'product-card' + (animate && idx < 12 ? ' is-entering' : ''),
        href: '/products/' + p.slug + '.html',
        'aria-label': p.title.en + ', ' + money(p.price)
      }, [
        saveBadgeNode(p),
        newBadgeNode(p),
        brandMarkNode(p),
        cardImg,
        el('div', { class: 'product-card-meta' }, [
          el('h3', { class: 'product-title', text: lang === 'ur' && p.title.ur ? p.title.ur : p.title.en }),
          ratingNode(p),
          el('div', { class: 'price-box' }, [
            el('span', { class: 'current-price', text: money(p.price) }),
            p.oldPrice ? el('span', { class: 'old-price', text: money(p.oldPrice) }) : null
          ]),
          st ? el('span', { class: 'stock-chip ' + st.cls, text: st.text }) : null
        ]),
        el('span', { class: 'btn-add-cart', text: t('viewDetails'), 'aria-hidden': 'true' }),
        el('span', {
          class: 'wa-quick', text: p.stock > 0 ? t('quickWa') : 'Ask', 'aria-hidden': 'true', title: p.stock > 0 ? 'Order on WhatsApp' : 'Ask on WhatsApp',
          onclick: function (ev) {
            ev.preventDefault();
            ev.stopPropagation();
            var num = (CFG.contact && CFG.contact.whatsapp) || '923396202062';
            window.open('https://wa.me/' + num + '?text=' + encodeURIComponent(waMsg), '_blank', 'noopener');
          }
        })
      ]);
      if (animate && idx < 12) card.style.animationDelay = Math.min(idx * 18, 140) + 'ms';
      attachCardGallery(card, p);
      frag.appendChild(card);
    });
    grid.appendChild(frag);
    if (animate) {
      setTimeout(function () {
        var entering = grid.querySelectorAll('.product-card.is-entering');
        for (var eIdx = 0; eIdx < entering.length; eIdx++) {
          entering[eIdx].classList.remove('is-entering');
          entering[eIdx].style.animationDelay = '';
        }
      }, 380);
    }
  }

  /* ---------- 3e. Top Deals shelf ----------
     The N products with the largest real rupee saving, shown as their own
     merchandised shelf above the catalog (the pattern the reference store uses:
     a short labelled rail before the full grid). It is always computed from the
     live catalog so a price edit can never leave a stale deal on the homepage,
     and it disappears whenever the shopper filters a category or searches —
     otherwise the same product would appear twice on screen. */
  function dealSaving(p) {
    var was = Number(p.oldPrice) || 0, now = Number(p.price) || 0;
    return was > now ? was - now : 0;
  }
  function topDeals(n) {
    return PRODUCTS.filter(function (p) { return dealSaving(p) > 0; })
      .sort(function (a, b) {
        var d = dealSaving(b) - dealSaving(a);
        return d !== 0 ? d : b.price - a.price;
      })
      .slice(0, n);
  }
  function renderDealsShelf() {
    var shelf = $('#dealsShelf');
    var rail = $('#dealsRail');
    if (!shelf || !rail) return;
    var filtered = currentCategory !== 'All' || !!searchTerm;
    shelf.hidden = filtered;
    if (filtered) return;
    var h = $('#dealsHeading');
    if (h) h.textContent = lang === 'ur' ? 'آج کی بہترین ڈیلز' : "Today's Top Deals";
    var sub = shelf.querySelector('.shelf-sub');
    if (sub) sub.textContent = lang === 'ur' ? 'پورے اسٹور پر سب سے بڑی حقیقی بچت' : 'Biggest genuine savings across the store';
    var viewAll = shelf.querySelector('.shelf-link');
    if (viewAll) viewAll.innerHTML = (lang === 'ur' ? 'سب دیکھیں' : 'View all') + ' <span aria-hidden="true">→</span>';
    rail.textContent = '';
    var frag = document.createDocumentFragment();
    topDeals(8).forEach(function (p) {
      var save = dealSaving(p);
      var cardImg = img(imgSrc(thumbSrc(p.images[0])), p.title.en, { class: 'deal-image', w: 400, h: 400 });
      cardImg.setAttribute('srcset', imgSrc(thumbSrc(p.images[0])) + ' 400w, ' + imgSrc(p.images[0]) + ' 800w');
      cardImg.setAttribute('sizes', '(max-width: 760px) 44vw, (max-width: 1050px) 30vw, 220px');
      frag.appendChild(el('a', {
        class: 'deal-card',
        href: '/products/' + p.slug + '.html',
        'aria-label': p.title.en + ', ' + money(p.price) + ', save ' + money(save)
      }, [
        el('span', { class: 'deal-save', text: (lang === 'ur' ? 'بچت ' : 'Save ') + money(save) }),
        cardImg,
        el('h3', { class: 'deal-title', text: lang === 'ur' && p.title.ur ? p.title.ur : p.title.en }),
        el('div', { class: 'deal-price-box' }, [
          el('span', { class: 'deal-old', text: money(p.oldPrice) }),
          el('span', { class: 'deal-now', text: money(p.price) })
        ]),
        el('span', { class: 'btn-add-cart', text: lang === 'ur' ? 'تفصیل دیکھیں' : 'View Details' })
      ]));
    });
    rail.appendChild(frag);
  }

  /* Circular prev/next controls for the brand rails. The rails already swipe
     with a finger or trackpad; desktop pointer users get explicit buttons that
     appear only when the rail overflows, and the chevrons pulse once the first
     time a shelf scrolls into view so the rail reads as "more this way". */
  function ensureRailArrows(shelf) {
    var reduced = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    var labels = {
      prev: lang === 'ur' ? 'پچھلے پروڈکٹس کی طرف سکرول کریں' : 'Scroll to previous products',
      next: lang === 'ur' ? 'اگلے پروڈکٹس کی طرف سکرول کریں' : 'Scroll to next products'
    };
    ['prev', 'next'].forEach(function (side) {
      var b = shelf.querySelector('.rail-arrow.' + side);
      if (!b) {
        b = el('button', {
          type: 'button', class: 'rail-arrow ' + side,
          html: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="' + (side === 'prev' ? '15 18 9 12 15 6' : '9 18 15 12 9 6') + '"/></svg>'
        });
        b.addEventListener('click', function () {
          var rail = shelf.querySelector('.brand-rail');
          if (!rail) return;
          var dist = Math.max(220, Math.round((rail.clientWidth || 320) * 0.85));
          var sign = document.documentElement.dir === 'rtl' ? -1 : 1;
          var step = (side === 'prev' ? -dist : dist) * sign;
          if (!reduced && typeof rail.scrollBy === 'function') {
            try { rail.scrollBy({ left: step, behavior: 'smooth' }); return; } catch (e) { /* fall through */ }
          }
          rail.scrollLeft += step;
        });
        shelf.appendChild(b);
      }
      b.setAttribute('aria-label', labels[side]);
    });
    var sync = function () {
      var rail = shelf.querySelector('.brand-rail');
      shelf.classList.toggle('can-scroll', !!rail && (rail.scrollWidth - rail.clientWidth) > 8);
    };
    shelf._railSync = sync;
    sync();
    /* Bind observers once per shelf: renderBrandShelves re-runs on filter,
       search and language switch, and stacking a fresh ResizeObserver on every
       pass would leak observers against the same element. */
    if (shelf._railObserved) return;
    shelf._railObserved = true;
    if (window.ResizeObserver) {
      try { new ResizeObserver(sync).observe(shelf); } catch (e) { /* older DOM */ }
    }
    if (!reduced && 'IntersectionObserver' in window) {
      try {
        var io = new IntersectionObserver(function (entries) {
          for (var i = 0; i < entries.length; i++) {
            if (entries[i].isIntersecting) { shelf.classList.add('is-hinted'); io.disconnect(); break; }
          }
        }, { threshold: 0.3 });
        io.observe(shelf);
      } catch (e) { /* hint is decorative only */ }
    }
  }

  function renderBrandShelves() {
    var sec = $('#brandShelves');
    if (!sec) return;
    var filtered = currentCategory !== 'All' || !!searchTerm;
    sec.hidden = filtered;
    if (filtered) return;
    var h = $('#brandShelvesHeading');
    if (h) h.textContent = lang === 'ur' ? 'برانڈ کے حساب سے خریدیں' : 'Shop by brand';
    var sub = sec.querySelector('.shelf-sub');
    if (sub) sub.textContent = lang === 'ur' ? 'ہر کمپنی کی اصل اسٹاک جو ہم لاتے ہیں' : 'Original stock from every company we carry';
    $$('.brand-shelf', sec).forEach(function (shelf) {
      var brand = shelf.getAttribute('data-brand');
      var list = PRODUCTS.filter(function (p) { return p.brand === brand; });
      var count = shelf.querySelector('.brand-shelf-count');
      if (count) count.textContent = list.length + (lang === 'ur' ? ' آئٹمز' : (list.length === 1 ? ' item' : ' items'));
      var viewAll = shelf.querySelector('.shelf-link');
      if (viewAll) viewAll.innerHTML = (lang === 'ur' ? 'سب دیکھیں' : 'View all') + ' <span aria-hidden="true">→</span>';
      var rail = shelf.querySelector('.brand-rail');
      if (!rail) return;
      rail.textContent = '';
      var frag = document.createDocumentFragment();
      list.slice(0, 8).forEach(function (p) {
        var save = dealSaving(p);
        var cardImg = img(imgSrc(thumbSrc(p.images[0])), p.title.en, { class: 'deal-image', w: 400, h: 400 });
        cardImg.setAttribute('srcset', imgSrc(thumbSrc(p.images[0])) + ' 400w, ' + imgSrc(p.images[0]) + ' 800w');
        cardImg.setAttribute('sizes', '(max-width: 760px) 44vw, (max-width: 1050px) 30vw, 220px');
        var priceBox = el('div', { class: 'deal-price-box' }, []);
        if (p.oldPrice && p.oldPrice > p.price) priceBox.appendChild(el('span', { class: 'deal-old', text: money(p.oldPrice) }));
        priceBox.appendChild(el('span', { class: 'deal-now', text: money(p.price) }));
        var kids = [];
        if (save) kids.push(el('span', { class: 'deal-save', text: (lang === 'ur' ? 'بچت ' : 'Save ') + money(save) }));
        kids.push(cardImg);
        kids.push(el('h3', { class: 'deal-title', text: lang === 'ur' && p.title.ur ? p.title.ur : p.title.en }));
        kids.push(priceBox);
        kids.push(el('span', { class: 'btn-add-cart', text: lang === 'ur' ? 'تفصیل دیکھیں' : 'View Details' }));
        frag.appendChild(el('a', {
          class: 'deal-card', href: '/products/' + p.slug + '.html',
          'aria-label': p.title.en + ', ' + money(p.price) + (save ? ', save ' + money(save) : '')
        }, kids));
      });
      rail.appendChild(frag);
      ensureRailArrows(shelf);
      if (shelf._railSync) shelf._railSync();
    });
  }

  function filterCategory(cat, btn) {
    currentCategory = cat;
    $$('.cat-btn').forEach(function (b) {
      var on = b.dataset.category === cat;
      b.classList.toggle('active', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    $$('[data-sidebar-cat]').forEach(function (b) {
      b.classList.toggle('active', b.dataset.sidebarCat === cat);
    });
    var h = $('#catalogHeading');
    if (h) {
      var c = CATEGORIES.filter(function (x) { return x.id === cat; })[0];
      h.textContent = cat === 'All' ? (lang === 'ur' ? 'تمام پروڈکٹس' : 'All Products') : L(c);
    }
    renderProducts(true);
    renderDealsShelf(); renderBrandShelves();
    try {
      if ($('#productGrid') && window.history && history.replaceState) {
        history.replaceState(null, '', cat === 'All' ? location.pathname + location.search : '#' + cat);
      }
    } catch (e) {}
  }
  function onSearchInput() {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(function () {
      searchTerm = ($('#searchInput') || {}).value || '';
      renderProducts();
      renderDealsShelf(); renderBrandShelves();
    }, 180);
  }

  /* ============================================================== CHECKOUT */
  function isFullAdvanceProduct(p) {
    if (!p) return false;
    if (p.fullAdvance === true) return true;
    if (p.fullAdvance === false) return false;
    if (p.category === 'Inverters') return true;
    if (p.category === 'Solar' && !/drain clip/i.test((p.title && p.title.en) || '')) return true;
    if (p.category === 'EcoFlow' && !/rapid\b.*power bank|gan charger/i.test((p.title && p.title.en) || '')) return true;
    return false;
  }
  function isHeavyCargoProduct(p) {
    if (!p) return false;
    if (p.heavyCargo === true) return true;
    if (p.heavyCargo === false) return false;
    var label = ((p.title && p.title.en) || '') + ' ' + (p.slug || '');
    if (p.category === 'EcoFlow' && !/rapid\b.*power bank|gan charger/i.test(label)) return true;
    if (p.category === 'Inverters' && /(pv9000|6kw|6000w|3\.2kw)/i.test(label)) return true;
    return false;
  }
  function selectedPaymentId() {
    var sel = $('#paymentMethod');
    return (sel && sel.value) ? sel.value : 'cod_advance';
  }
  function computeOrderFinancials(subTotal, shippingFee, paymentId, itemsOrCart) {
    var payCfg = CFG.payment || {};
    var taxCfg = CFG.tax || {};
    var threshold = Number(payCfg.fullAdvanceThreshold || 50000);
    var discRate = Number(payCfg.advanceDiscountPct !== undefined ? payCfg.advanceDiscountPct : (payCfg.bankTransferDiscountPct || 0));
    var taxPct = Number(taxCfg.ratePct !== undefined ? taxCfg.ratePct : 4);
    var list = itemsOrCart || cart;
    var hasFullAdvItem = false;
    var hasHeavyCargo = false;
    list.forEach(function (entry) {
      var p = entry && entry.product ? entry.product : findProduct(entry && entry.id);
      if (isFullAdvanceProduct(p)) hasFullAdvItem = true;
      if (isHeavyCargoProduct(p)) hasHeavyCargo = true;
    });
    var aboveThreshold = subTotal >= threshold;
    var requiresFullAdvance = hasFullAdvItem || aboveThreshold;
    var isFullTransfer = paymentId === 'full_advance';
    var taxAmount = taxPct > 0 ? Math.round((subTotal * taxPct) / 100) : 0;
    var discountPct = isFullTransfer && discRate > 0 ? discRate : 0;
    var discountAmount = discountPct > 0 ? Math.round((subTotal * discountPct) / 100) : 0;
    var netSubTotal = Math.max(0, subTotal - discountAmount);
    var fee = Number(shippingFee || 0);
    var grandTotal = netSubTotal + taxAmount + fee;
    var advanceDue = grandTotal;
    if (!isFullTransfer && !requiresFullAdvance) {
      var tiers = Array.isArray(payCfg.codTiers) && payCfg.codTiers.length ? payCfg.codTiers : [
        { maxExclusive: 10000, advance: 500 },
        { maxExclusive: 20000, advance: 1000 },
        { maxExclusive: 50000, advance: 3000 },
        { maxExclusive: null, advance: 'full' }
      ];
      for (var i = 0; i < tiers.length; i++) {
        var tier = tiers[i];
        if (tier.maxExclusive === null || tier.maxExclusive === undefined || subTotal < tier.maxExclusive) {
          advanceDue = tier.advance === 'full' ? grandTotal : Math.min(Number(tier.advance) || 0, grandTotal);
          break;
        }
      }
    }
    var codBalance = Math.max(0, grandTotal - advanceDue);
    var fullAdvanceReason = hasFullAdvItem
      ? (lang === 'ur' ? 'انورٹر / MPPT / پاور اسٹیشن شامل ہے' : 'Includes MPPT / Inverter / Power Station')
      : (aboveThreshold ? (lang === 'ur' ? 'آرڈر Rs. 50,000 یا زائد ہے' : 'Order is Rs. 50,000 or above') : '');
    return {
      subTotal: subTotal, shippingFee: fee, paymentId: paymentId,
      taxPct: taxPct, taxAmount: taxAmount,
      isFullTransfer: isFullTransfer, discountPct: discountPct, discountAmount: discountAmount,
      netSubTotal: netSubTotal, grandTotal: grandTotal,
      requiresFullAdvance: requiresFullAdvance, hasFullAdvItem: hasFullAdvItem,
      aboveThreshold: aboveThreshold, fullAdvanceReason: fullAdvanceReason,
      hasHeavyCargo: hasHeavyCargo, advanceDue: advanceDue, codBalance: codBalance
    };
  }
  function officialAccountBlock(includeCopyBtn) {
    var payCfg = CFG.payment || {};
    var acc = payCfg.advanceAccount || { label: 'EasyPaisa / JazzCash', number: '0313-8085023', title: 'G Power & Electronics' };
    var wrap = el('div', { class: 'pay-account-box' });
    var badges = el('div', { class: 'wallet-badges' }, [
      el('span', { class: 'wallet-badge ep', text: 'EasyPaisa' }),
      el('span', { class: 'wallet-badge jc', text: 'JazzCash' })
    ]);
    var left = el('div', { class: 'pay-acc-info' }, [
      badges,
      el('div', { class: 'pay-acc-num', text: acc.number }),
      el('div', { class: 'pay-acc-title', text: acc.title })
    ]);
    var row = el('div', { class: 'pay-account-row' }, [left]);
    if (includeCopyBtn) {
      row.appendChild(el('button', {
        type: 'button', class: 'btn-copy-mini',
        text: lang === 'ur' ? 'کاپی' : 'Copy',
        onclick: function () { copyText(String(acc.number).replace(/\s+/g, '')); }
      }));
    }
    wrap.appendChild(row);
    return wrap;
  }

  function selectedShippingRate() {
    var rates = (CFG.shipping && CFG.shipping.rates) || [];
    if (!rates.length) return { label: shipNote(), fee: 0 };
    var sel = $('#custRegion');
    var idx = sel ? parseInt(sel.value, 10) : 0;
    var r = rates[idx] || rates[0];
    return { label: L(r), fee: r.fee || 0 };
  }

  function autoDetectRegionFromCity(cityVal) {
    var sel = $('#custRegion');
    /* One flat nationwide rate: there is no region to guess any more. */
    if (!sel || sel.options.length < 2 || sel.dataset.userTouched === '1') return;
    var c = String(cityVal || '').toLowerCase().trim();
    if (!c) return;
    var idx = 0;
    if (c.indexOf('lahore') !== -1 || c === 'lhr') idx = 0;
    else if (/karachi|hyderabad|sukkur|larkana|peshawar|mardan|abbottabad|swat|kohat|quetta|gwadar|sindh|kpk|baloch/.test(c)) idx = 2;
    else if (/muzaffarabad|mirpur|rawalakot|kotli|gilgit|skardu|hunza|chitral|ajk|kashmir/.test(c)) idx = 3;
    if (sel.options[idx]) {
      sel.value = String(idx);
      renderOrderSummary();
    }
  }

  function openCheckoutModal() {
    if (!cart.length) { toast(t('errCart'), 'error'); return; }
    trackEvent('begin_checkout', { currency: 'PKR', value: cartTotal() });
    toggleCartDrawer(false);
    ensureCartAndCheckout();
    ['custName', 'custPhone', 'custCity', 'custAddress'].forEach(function (id) {
      var inp = $('#' + id);
      if (inp && !inp.value.trim()) setFieldError(id, '', false);
    });
    renderPaymentOptions();
    var m = $('#checkoutModal');
    renderOrderSummary();
    openOverlay(m);
    if (m) m.scrollTop = 0;
  }
  function closeCheckoutModal() { closeOverlay($('#checkoutModal')); }

  function cartRequiresFullAdvance() {
    var payCfg = CFG.payment || {};
    var threshold = Number(payCfg.fullAdvanceThreshold || 50000);
    if (cartTotal() >= threshold) return true;
    for (var i = 0; i < cart.length; i++) {
      var p = findProduct(cart[i] && cart[i].id);
      if (isFullAdvanceProduct(p)) return true;
    }
    return false;
  }

  function renderOrderSummary() {
    var box = $('#orderSummary');
    if (!box) return;
    box.textContent = '';
    var ship = selectedShippingRate();
    var sub = cartTotal();
    var paySel = $('#paymentMethod');
    var mustFull = cartRequiresFullAdvance();
    if (paySel && mustFull && paySel.value !== 'full_advance') {
      paySel.value = 'full_advance';
    }
    var fin = computeOrderFinancials(sub, ship.fee, mustFull ? 'full_advance' : selectedPaymentId(), cart);
    var totalQty = cartCount();

    /* Clean Shopify-style summary header */
    box.appendChild(el('div', { class: 'chk-sum-head' }, [
      el('span', { class: 'chk-sum-label', text: (lang === 'ur' ? 'آرڈر کی تفصیل' : 'Order summary') + ' (' + totalQty + ')' }),
      el('strong', { class: 'chk-sum-top-total', text: money(fin.grandTotal) })
    ]));

    /* Product thumbnail rows with circular qty badge */
    var itemsWrap = el('div', { class: 'chk-items' });
    cart.forEach(function (c) {
      var line = cartLine(c);
      var p = line.product;
      var photo = (p && p.images && p.images[0]) ? imgSrc(thumbSrc(p.images[0])) : '';
      var opt = optionText(p, c.variant, c.size);
      var thumbBox = el('div', { class: 'chk-item-thumb' }, [
        photo ? el('img', { src: photo, alt: p.title.en, width: '50', height: '50' }) : null,
        el('span', { class: 'chk-item-qty', text: String(c.qty) })
      ]);
      itemsWrap.appendChild(el('div', { class: 'chk-item' }, [
        thumbBox,
        el('div', { class: 'chk-item-meta' }, [
          el('div', { class: 'chk-item-name', text: lang === 'ur' && p.title.ur ? p.title.ur : p.title.en }),
          opt ? el('div', { class: 'chk-item-opt', text: opt }) : null
        ]),
        el('div', { class: 'chk-item-price', text: money(line.unit * c.qty) })
      ]));
    });
    box.appendChild(itemsWrap);

    /* Clean hairline math breakdown */
    var lines = el('div', { class: 'chk-math' });
    lines.appendChild(el('div', { class: 'chk-math-row' }, [
      el('span', { text: lang === 'ur' ? 'سب ٹوٹل' : 'Subtotal' }),
      el('span', { text: money(fin.subTotal) })
    ]));
    lines.appendChild(el('div', { class: 'chk-math-row' }, [
      el('span', { text: lang === 'ur' ? 'ڈیلیوری' : 'Shipping' }),
      el('span', { text: ship.fee ? money(ship.fee) : shipNote() })
    ]));

    if (fin.taxPct > 0) {
      var taxNoteTxt = (CFG.tax && CFG.tax.note) ? L(CFG.tax.note) : 'The final tax and total will be confirmed on WhatsApp after you place your order.';
      var tipEl = el('div', { class: 'chk-tax-tip', id: 'taxTooltip', role: 'tooltip', hidden: true, text: taxNoteTxt });
      var tipBtn = el('button', {
        type: 'button',
        class: 'chk-info-dot',
        'aria-label': lang === 'ur' ? 'ٹیکس کی تفصیل' : 'About estimated tax',
        'aria-expanded': 'false',
        'aria-describedby': 'taxTooltip',
        text: '?',
        onclick: function (ev) {
          ev.stopPropagation();
          var open = tipEl.hidden;
          tipEl.hidden = !open;
          tipBtn.setAttribute('aria-expanded', String(open));
        }
      });
      var taxLabelWrap = el('span', { class: 'chk-tax-label' }, [
        document.createTextNode((lang === 'ur' ? 'متوقع ٹیکس (' : 'Estimated tax (') + fin.taxPct + '%) '),
        tipBtn,
        tipEl
      ]);
      lines.appendChild(el('div', { class: 'chk-math-row' }, [
        taxLabelWrap,
        el('span', { text: money(fin.taxAmount) })
      ]));
    }

    if (fin.discountAmount > 0) {
      var waivesTax = fin.taxPct > 0 && fin.discountAmount === fin.taxAmount;
      lines.appendChild(el('div', { class: 'chk-math-row is-discount' }, [
        el('span', { text: lang === 'ur'
          ? (waivesTax ? 'مکمل ایڈوانس بچت (%' + fin.discountPct + ' OFF — ٹیکس معاف)' : 'مکمل ایڈوانس بچت (%' + fin.discountPct + ' OFF)')
          : (waivesTax ? 'Full advance discount (' + fin.discountPct + '% OFF — tax waived)' : 'Full advance discount (' + fin.discountPct + '% OFF)') }),
        el('strong', { text: '−' + money(fin.discountAmount) })
      ]));
    }

    lines.appendChild(el('div', { class: 'chk-total-row' }, [
      el('span', { text: lang === 'ur' ? 'کل رقم' : 'Total' }),
      el('span', { class: 'chk-total-val' }, [
        el('small', { class: 'chk-currency', text: 'PKR' }),
        el('strong', { text: money(fin.grandTotal) })
      ])
    ]));
    box.appendChild(lines);

    /* Instant 2-column Pay Now vs Pay on Delivery strip */
    box.appendChild(el('div', { class: 'chk-pay-split' }, [
      el('div', { class: 'chk-split-cell is-now' }, [
        el('span', { text: fin.codBalance === 0
          ? (lang === 'ur' ? 'ابھی ادا کریں (100%)' : 'Pay now (100% advance)')
          : (lang === 'ur' ? 'ابھی ایڈوانس' : 'Pay now (advance)') }),
        el('strong', { text: money(fin.advanceDue) })
      ]),
      el('div', { class: 'chk-split-cell' }, [
        el('span', { text: lang === 'ur' ? 'ڈیلیوری پر (COD)' : 'Pay on delivery' }),
        el('strong', { text: fin.codBalance > 0 ? money(fin.codBalance) : 'Rs. 0' })
      ])
    ]));

    /* Update Shipping Method card (clean single card like reference screenshot) */
    var shipBox = $('#shippingMethodBox');
    if (shipBox) {
      shipBox.textContent = '';
      var shipLeft = el('div', {}, [
        el('div', { class: 'chk-ship-name', text: lang === 'ur' ? 'اسٹینڈرڈ ڈیلیوری (پورے پاکستان)' : 'Standard Delivery · ' + (ship.label || 'All Pakistan') }),
        el('div', { class: 'chk-ship-sub', text: lang === 'ur' ? '2–5 کاروباری دن · 24 گھنٹوں میں ڈسپیچ (پیر تا ہفتہ)' : '2–5 business days · 24h dispatch (Mon–Sat)' }),
        fin.hasHeavyCargo ? el('div', {
          class: 'chk-ship-cargo',
          text: lang === 'ur'
            ? 'نوٹ: بھاری پارسل کارگو سروس سے بھیجا جا سکتا ہے (کارگو چارجز ڈیلیوری پر)۔'
            : 'Heavy item: may ship via Cargo Service (cargo fee payable on delivery).'
        }) : null
      ]);
      shipBox.appendChild(shipLeft);
      shipBox.appendChild(el('strong', { class: 'chk-ship-fee', text: ship.fee ? money(ship.fee) : shipNote() }));
    }

    /* Keep sticky bottom dark CTA synced with live total */
    var subTotalSpan = $('#checkoutSubmitTotal');
    if (subTotalSpan) subTotalSpan.textContent = money(fin.grandTotal);
    var subLabelSpan = $('.chk-submit-label');
    if (subLabelSpan) subLabelSpan.textContent = lang === 'ur' ? 'آرڈر مکمل کریں' : 'Complete order';

    renderPaymentCards(fin);
  }

  function normalizePhone(raw) {
    var d = String(raw || '').replace(/\D/g, '');
    if (d.indexOf('0092') === 0) d = d.slice(4);
    else if (d.indexOf('92') === 0 && d.length >= 12) d = d.slice(2);
    else if (d.indexOf('0') === 0) d = d.slice(1);
    return d;
  }
  function isValidPhone(raw) { return /^3\d{9}$/.test(normalizePhone(raw)); }

  function setFieldError(inputId, msg, shouldFocus) {
    var input = $('#' + inputId);
    if (!input) return false;
    var group = input.closest('.form-group');
    var err = group ? group.querySelector('.field-error') : null;
    if (msg) {
      if (group) group.classList.add('invalid');
      if (err) { err.textContent = msg; err.classList.add('show'); }
      input.setAttribute('aria-invalid', 'true');
      if (shouldFocus) input.focus();
      return true;
    }
    if (group) group.classList.remove('invalid');
    if (err) err.classList.remove('show');
    input.removeAttribute('aria-invalid');
    return false;
  }

  function buildOrderMessage(order) {
    var lines = [
      '*NEW ORDER — ' + (CFG.brand ? CFG.brand.domain : 'hallroadlahore.com') + '*',
      '*Order ID:* ' + order.id,
      '',
      '*Customer:* ' + order.name,
      '*Phone:* ' + order.phoneDisplay,
      '*City:* ' + order.city,
      '*Address:* ' + order.address,
      '*Payment:* ' + order.payment,
      '',
      '*Items:*'
    ];
    order.items.forEach(function (i) { lines.push('• ' + i.title + ' (x' + i.qty + ') - ' + money(i.lineTotal)); });
    lines.push('', '*Subtotal:* ' + money(order.total));
    if (order.taxAmount > 0) {
      lines.push('*Estimated Tax (' + (order.taxPct || 4) + '%):* ' + money(order.taxAmount));
    }
    if (order.discountAmount > 0) {
      var waWaivesTax = order.taxAmount > 0 && order.discountAmount === order.taxAmount;
      lines.push('*Full Advance Discount (' + order.discountPct + '% OFF' + (waWaivesTax ? ' — Tax Waived' : '') + '):* -' + money(order.discountAmount));
    }
    if (order.shippingFee) {
      lines.push('*Delivery (' + (order.shippingRegion || order.city) + '):* ' + money(order.shippingFee));
    }
    lines.push('*Total:* ' + money(order.grandTotal || (order.total + (order.taxAmount || 0) + (order.shippingFee || 0))));
    if (order.advanceDue !== undefined) {
      lines.push('*Advance Required Now:* ' + money(order.advanceDue) + (order.codBalance === 0 ? ' (100% Full Advance)' : ' (EasyPaisa / JazzCash)'));
      lines.push('*Balance on Delivery (COD):* ' + money(order.codBalance || 0));
    }
    if (order.hasHeavyCargo) {
      lines.push('_Note: Heavy parcel — if dispatched via Cargo Service, cargo fee is payable on delivery._');
    }
    if (order.notes) lines.push('', '*Notes:* ' + order.notes);
    lines.push('', 'Please confirm availability and final total before I send payment via EasyPaisa / JazzCash.');
    lines.push('Sent from ' + (CFG.brand ? CFG.brand.url : location.origin));
    return lines.join('\n');
  }

  function submitOrder(e) {
    if (e) e.preventDefault();
    if (!cart.length) { toast(t('errCart'), 'error'); return; }

    var name = ($('#custName').value || '').trim();
    var phoneRaw = ($('#custPhone').value || '').trim();
    var city = ($('#custCity').value || '').trim();
    var address = ($('#custAddress').value || '').trim();
    var paySel = $('#paymentMethod');
    var mustFullAdv = cartRequiresFullAdvance();
    if (paySel && mustFullAdv) paySel.value = 'full_advance';
    var paymentId = mustFullAdv ? 'full_advance' : selectedPaymentId();
    var payment = paySel && paySel.options[paySel.selectedIndex] ? paySel.options[paySel.selectedIndex].textContent.trim() : 'Cash on Delivery (COD) with Advance Partial Payment';
    var notes = (($('#custNotes') || {}).value || '').trim().slice(0, 300);

    /* Validate — an order you cannot call back is worse than no order. */
    if (setFieldError('custName', name.length < 3 ? t('errName') : '', true)) return;
    if (setFieldError('custPhone', isValidPhone(phoneRaw) ? '' : t('errPhone'), true)) return;
    if (setFieldError('custCity', city.length < 2 ? t('errCity') : '', true)) return;
    if (setFieldError('custAddress', address.length < 10 ? t('errAddress') : '', true)) return;

    autoDetectRegionFromCity(city);
    var ship = selectedShippingRate();

    var digits = normalizePhone(phoneRaw);
    var phoneDisplay = '0' + digits.slice(0, 3) + ' ' + digits.slice(3);

    var items = cart.map(function (c) {
      var line = cartLine(c);
      return { sku: line.product.sku, title: line.title, qty: c.qty, unit: line.unit, lineTotal: line.unit * c.qty };
    });

    var subTotal = cartTotal();
    var fin = computeOrderFinancials(subTotal, ship.fee, paymentId, cart);
    var order = {
      id: 'HRL-' + new Date().toISOString().slice(2, 10).replace(/-/g, '') + '-' + String(Date.now()).slice(-4),
      at: new Date().toISOString(),
      name: name, phone: '92' + digits, phoneDisplay: phoneDisplay, city: city, address: address,
      paymentId: paymentId, payment: payment, notes: notes, items: items, total: subTotal,
      taxPct: fin.taxPct, taxAmount: fin.taxAmount,
      discountPct: fin.discountPct, discountAmount: fin.discountAmount,
      shippingRegion: ship.label, shippingFee: ship.fee, grandTotal: fin.grandTotal,
      advanceDue: fin.advanceDue, codBalance: fin.codBalance,
      requiresFullAdvance: fin.requiresFullAdvance, hasHeavyCargo: fin.hasHeavyCargo,
      source: location.pathname
    };
    order.message = buildOrderMessage(order);

    var waUrl = 'https://wa.me/' + (CFG.contact ? CFG.contact.whatsapp : '923396202062') + '?text=' + encodeURIComponent(order.message);

    logOrder(order);
    closeCheckoutModal();
    showConfirmation(order, waUrl);
  }

  /* Orders are always recorded locally. If the worker is configured, we also POST
     them and keep a small retry queue so an offline moment never loses an order. */
  function logOrder(order) {
    try {
      var all = JSON.parse(localStorage.getItem(ORDERS_KEY) || '[]');
      all.push(order);
      localStorage.setItem(ORDERS_KEY, JSON.stringify(all.slice(-100)));
    } catch (e) { /* storage full / private mode — non-fatal */ }

    var endpoint = CFG.orderEndpoint;
    if (!endpoint) return;
    postOrder(order, endpoint, false);
  }

  function postOrder(order, endpoint, queued) {
    try {
      fetch(endpoint, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(order), mode: 'cors', keepalive: true
      }).then(function (res) {
        if (queued && res && res.ok) removeFromOrderQueue(order.id);
      }).catch(function () { if (!queued) pushToOrderQueue(order); });
    } catch (e) { if (!queued) pushToOrderQueue(order); }
  }

  function pushToOrderQueue(order) {
    try {
      var q = JSON.parse(localStorage.getItem(ORDERS_QUEUE_KEY) || '[]');
      if (!q.some(function (o) { return o.id === order.id; })) q.push(order);
      localStorage.setItem(ORDERS_QUEUE_KEY, JSON.stringify(q.slice(-20)));
    } catch (e) {}
  }

  function removeFromOrderQueue(id) {
    try {
      var q = JSON.parse(localStorage.getItem(ORDERS_QUEUE_KEY) || '[]');
      localStorage.setItem(ORDERS_QUEUE_KEY, JSON.stringify(q.filter(function (o) { return o.id !== id; })));
    } catch (e) {}
  }

  function flushOrderQueue() {
    var endpoint = CFG.orderEndpoint;
    if (!endpoint) return;
    var q = [];
    try { q = JSON.parse(localStorage.getItem(ORDERS_QUEUE_KEY) || '[]'); } catch (e) {}
    if (!q.length) return;
    q.forEach(function (order) { postOrder(order, endpoint, true); });
  }

  function showConfirmation(order, waUrl) {
    var m = $('#confirmModal');
    if (!m) { window.open(waUrl, '_blank', 'noopener'); return; }

    var win = window.open(waUrl, '_blank', 'noopener');
    var opened = !!win;

    var box = $('#confirmBody');
    box.textContent = '';
    box.appendChild(el('div', { class: 'confirm-hero' }, [
      el('div', { class: 'confirm-tick', 'aria-hidden': 'true', text: '✓' }),
      el('h2', { text: t('orderSent') }),
      el('p', { class: 'payment-note', text: t('weWillCall') })
    ]));
    box.appendChild(el('div', { class: 'order-id-box' }, [
      el('div', { class: 'order-id-label', text: t('yourOrderId') }),
      el('div', { class: 'order-id-row' }, [
        el('div', { class: 'order-id-value', text: order.id }),
        el('button', {
          type: 'button', class: 'btn-copy-mini',
          text: lang === 'ur' ? 'کاپی' : 'Copy ID',
          onclick: function () { copyText(order.id); }
        })
      ])
    ]));

    /* Clear 3-column receipt summary */
    box.appendChild(el('div', { class: 'confirm-split' }, [
      el('div', {}, [
        el('span', { text: lang === 'ur' ? 'کل رقم' : 'Total' }),
        el('strong', { text: money(order.grandTotal) })
      ]),
      el('div', { class: 'highlight' }, [
        el('span', { text: order.codBalance === 0
          ? (lang === 'ur' ? 'ابھی ادا کریں (100%)' : 'Pay Now (100%)')
          : (lang === 'ur' ? 'ابھی ایڈوانس' : 'Pay Now') }),
        el('strong', { text: money(order.advanceDue) })
      ]),
      el('div', {}, [
        el('span', { text: lang === 'ur' ? 'ڈیلیوری پر' : 'On Delivery' }),
        el('strong', { text: money(order.codBalance) })
      ])
    ]));

    /* Official EasyPaisa / JazzCash account (with one-tap copy) */
    var accSection = el('div', { class: 'advance-box cfm-wallet-card' }, [
      el('div', { class: 'cfm-wallet-heading', text: lang === 'ur' ? 'ایزی پیسا / جاز کیش اکاؤنٹ (اسٹاک کنفرم کرنے کے بعد بھیجیں)' : 'Send advance via EasyPaisa / JazzCash (after stock confirmation)' })
    ]);
    accSection.appendChild(officialAccountBlock(true));
    box.appendChild(accSection);

    /* Single calm combined Payment & Safety Guide (ZAROORI PAYMENT ALERT + Fraud Warning) */
    var officialList = (CFG.contact && Array.isArray(CFG.contact.officialPhones) && CFG.contact.officialPhones.length)
      ? CFG.contact.officialPhones
      : [(CFG.contact && CFG.contact.phoneDisplay) || '0339 6202062'];
    box.appendChild(el('div', { class: 'cfm-safety-card' }, [
      el('div', { class: 'cfm-safety-title', text: 'ZAROORI PAYMENT ALERT' }),
      el('ul', { class: 'cfm-safety-list' }, [
        el('li', { text: 'Payment karne se pehle WhatsApp par stock aur final total zaroor confirm karein.' }),
        el('li', { text: 'MPPT, Inverters & EcoFlow Power Stations par 100% advance payment lazmi hai.' }),
        el('li', { text: 'Screenshot share karte waqt apna Order ID (' + order.id + ') zaroor likhein.' })
      ]),
      el('div', { class: 'cfm-fraud-footer' }, [
        el('strong', { text: 'Payment Fraud Warning: ' }),
        document.createTextNode('Sirf hamare official number (' + officialList.join(' · ') + ') se verify karein aur sirf EasyPaisa / JazzCash 0313-8085023 (G Power & Electronics) par payment karein.')
      ])
    ]));

    var supportNum = (CFG.contact && CFG.contact.whatsapp) || '923396202062';
    var supportUrl = 'https://wa.me/' + supportNum + '?text=' + encodeURIComponent('Assalam o Alaikum! I need help regarding Order ID ' + order.id + '.');

    if (!opened) {
      /* Popup blocked or no WhatsApp — hand the customer the text instead. */
      var ta = el('textarea', { readonly: true, 'aria-label': 'Order text' });
      ta.value = order.message;
      box.appendChild(el('div', { class: 'fallback-box' }, [
        el('p', { class: 'payment-note', text: t('whatsappBlocked') + ' ' + (CFG.contact ? CFG.contact.phoneDisplay : '') }),
        ta,
        el('button', { type: 'button', class: 'btn-secondary', text: t('copyOrder'), onclick: function () { copyText(order.message); } })
      ]));
    } else {
      box.appendChild(el('a', { class: 'checkout-btn cfm-primary-btn', href: waUrl, target: '_blank', rel: 'noopener',
        text: lang === 'ur' ? 'واٹس ایپ پر آرڈر کنفرم کریں' : 'Confirm Order on WhatsApp' }));
    }
    box.appendChild(el('div', { class: 'cfm-action-row' }, [
      el('a', { class: 'btn-secondary', href: supportUrl, target: '_blank', rel: 'noopener',
        style: 'text-align:center;text-decoration:none;margin-top:0;', text: lang === 'ur' ? 'واٹس ایپ سپورٹ' : 'WhatsApp Support' }),
      el('button', { type: 'button', class: 'btn-secondary', style: 'margin-top:0;', text: t('copyOrder'),
        onclick: function () { copyText(order.message); } })
    ]));
    box.appendChild(el('button', { type: 'button', class: 'cfm-link-btn', text: t('keepShopping'),
      onclick: function () { closeOverlay(m); } }));

    openOverlay(m);

    /* Only now is the sale safely handed over — clear the cart. */
    cart = []; saveCart(); updateCartUI();
    trackEvent('purchase', { order_id: order.id, value: order.grandTotal || order.total, currency: 'PKR', items: order.items });
  }

  function copyText(text) {
    var done = function () { toast(t('copied'), 'success'); };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, function () { legacyCopy(text); done(); });
    } else { legacyCopy(text); done(); }
  }
  function legacyCopy(text) {
    var ta = el('textarea'); ta.value = text;
    ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select();
    try { document.execCommand('copy'); } catch (e) {}
    ta.remove();
  }

  /* ============================================================ ANALYTICS */
  function trackEvent(name, data) {
    try { if (window.gtag) window.gtag('event', name, data); } catch (e) {}
    try { if (window.fbq) window.fbq('track', name === 'purchase' ? 'Purchase' : name, data); } catch (e) {}
    try { if (window.ttq) window.ttq.track(name === 'purchase' ? 'CompleteRegistration' : name, data); } catch (e) {}
  }
  function initAnalytics() {
    var a = CFG.analytics || {};
    if (a.googleAnalytics4) {
      var s = el('script', { async: true, src: 'https://www.googletagmanager.com/gtag/js?id=' + encodeURIComponent(a.googleAnalytics4) });
      document.head.appendChild(s);
      window.dataLayer = window.dataLayer || [];
      window.gtag = function () { window.dataLayer.push(arguments); };
      window.gtag('js', new Date());
      window.gtag('config', a.googleAnalytics4, { send_page_view: true });
    }
    if (a.metaPixel) {
      !function (f, b, e, v, n, t, s) {
        if (f.fbq) return; n = f.fbq = function () { n.callMethod ? n.callMethod.apply(n, arguments) : n.queue.push(arguments); };
        if (!f._fbq) f._fbq = n; n.push = n; n.loaded = true; n.version = '2.0'; n.queue = [];
        t = b.createElement(e); t.async = true; t.src = v; s = b.getElementsByTagName(e)[0]; s.parentNode.insertBefore(t, s);
      }(window, document, 'script', 'https://connect.facebook.net/en_US/fbevents.js');
      window.fbq('init', a.metaPixel); window.fbq('track', 'PageView');
    }
    if (a.tiktokPixel) {
      !function (t, e) {
        if (t.ttq) return; t.TiktokAnalyticsObject = 'ttq';
        var q = t.ttq = function () { (q.q = q.q || []).push(arguments); }; q.load = function (id) { q._i = id; };
        q.load(a.tiktokPixel);
        var s = e.createElement('script'); s.async = true; s.src = 'https://analytics.tiktok.com/i18n/pixel/events.js';
        e.getElementsByTagName('head')[0].appendChild(s);
      }(window, document);
      window.ttq.page();
    }
  }

  /* ================================================================ RENDER */
  function renderTicker() {
    var host = $('#tickerA'), host2 = $('#tickerB');
    if (!host) return;
    var items = (CFG.ui && CFG.ui.ticker ? L(CFG.ui.ticker) : []);
    [host, host2].forEach(function (h) {
      if (!h) return;
      h.textContent = '';
      items.forEach(function (txt, i) {
        h.appendChild(el('span', { class: 'ticker-item', text: txt }));
        if (i < items.length - 1) h.appendChild(el('span', { class: 'ticker-dot', text: '•', 'aria-hidden': 'true' }));
      });
    });
  }
  function renderPromo() {
    var p = $('.promo-flash');
    var txt = CFG.ui && CFG.ui.promo ? L(CFG.ui.promo) : '';
    if (!p) return;
    if (!txt) { p.remove(); return; }
    p.textContent = '🔥 ' + txt;
  }
  /* Only show tabs for categories that actually have products (plus All). */
  function presentCategories() {
    var present = {};
    PRODUCTS.forEach(function (p) { present[p.category] = 1; });
    return CATEGORIES.filter(function (c) { return c.id === 'All' || present[c.id]; });
  }
  function renderCategoryTabs() {
    var host = $('#categoryTabs');
    if (!host) return;
    host.textContent = '';
    presentCategories().forEach(function (c) {
      host.appendChild(el('button', {
        class: 'cat-btn' + (c.id === 'All' ? ' active' : ''), type: 'button',
        'data-category': c.id, 'aria-pressed': c.id === 'All' ? 'true' : 'false',
        text: L(c), onclick: function (e) { filterCategory(c.id, e.currentTarget); }
      }));
    });
  }
  /* ---------- CUSTOMER REVIEWS & Q&A (WhatsApp-verified + optional Worker API) ---------- */
  var PENDING_REV_KEY = 'hallroad_pending_reviews_v1';
  var PENDING_QA_KEY = 'hallroad_pending_qa_v1';
  var remoteCommunityCache = {};

  function readLocalList(key) {
    try {
      var raw = localStorage.getItem(key);
      var parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch (e) { return []; }
  }
  function saveLocalList(key, list) {
    try {
      localStorage.setItem(key, JSON.stringify((list || []).slice(0, 30)));
      return true;
    } catch (e) { return false; }
  }
  /* ---------------------------------------------------------- recently viewed */
  var RECENT_KEY = 'hallroad_recent_v1';
  function trackRecentViewed(p) {
    if (!p || !p.slug) return;
    var list = readLocalList(RECENT_KEY).filter(function (x) { return typeof x === 'string' && x !== p.slug; });
    list.unshift(p.slug);
    saveLocalList(RECENT_KEY, list.slice(0, 8));
  }
  function renderRecentRail() {
    var section = $('#recentSection');
    var track = $('#recentTrack');
    if (!section || !track) return;
    var slugs = readLocalList(RECENT_KEY).filter(function (s) { return typeof s === 'string'; });
    var items = slugs
      .map(function (s) { return PRODUCTS.filter(function (x) { return x.slug === s; })[0]; })
      .filter(Boolean);
    if (items.length < 2) { section.hidden = true; return; }
    var heading = $('#recentHeading');
    if (heading) heading.textContent = lang === 'ur' ? 'حال ہی میں دیکھے گئے' : 'Recently viewed';
    track.textContent = '';
    items.forEach(function (p) {
      track.appendChild(el('a', { class: 'recent-card', href: '/products/' + p.slug + '.html' }, [
        img(imgSrc(thumbSrc(p.images[0])), p.title.en, { w: 400, h: 400, loading: 'lazy' }),
        el('span', { class: 'recent-card-title', text: lang === 'ur' && p.title.ur ? p.title.ur : p.title.en }),
        el('span', { class: 'recent-card-price', text: money(p.price) })
      ]));
    });
    section.hidden = false;
    var clearBtn = $('#recentClear');
    if (clearBtn) {
      clearBtn.hidden = false;
      clearBtn.textContent = lang === 'ur' ? 'صاف کریں' : 'Clear';
      if (!clearBtn.dataset.bound) {
        clearBtn.dataset.bound = '1';
        clearBtn.addEventListener('click', function () {
          saveLocalList(RECENT_KEY, []);
          section.hidden = true;
        });
      }
    }
  }
  function communityWaUrl(text) {
    var num = (CFG.contact && CFG.contact.whatsapp) || '923396202062';
    return 'https://wa.me/' + num + '?text=' + encodeURIComponent(text);
  }
  function communityEndpoint() {
    var ep = (CFG.reviewsEndpoint || '').trim();
    return ep ? ep.replace(/\/+$/, '') : '';
  }
  function starText(n) {
    var count = Math.max(1, Math.min(5, parseInt(n, 10) || 5));
    return '★★★★★'.slice(0, count) + '☆☆☆☆☆'.slice(0, 5 - count);
  }
  function starWord(n) {
    var en = ['', 'Poor', 'Fair', 'Good', 'Very Good', 'Excellent'];
    var ur = ['', 'ناقص', 'مناسب', 'اچھا', 'بہت اچھا', 'شاندار'];
    var idx = Math.max(1, Math.min(5, parseInt(n, 10) || 5));
    return (lang === 'ur' ? ur : en)[idx];
  }
  function fetchRemoteCommunity(sku, onDone) {
    var ep = communityEndpoint();
    if (!ep || typeof window.fetch !== 'function') return;
    var cacheKey = sku || 'ALL';
    if (remoteCommunityCache[cacheKey]) {
      if (remoteCommunityCache[cacheKey].loaded && onDone) onDone(remoteCommunityCache[cacheKey]);
      return;
    }
    remoteCommunityCache[cacheKey] = { loaded: false, reviews: [], questions: [] };
    var url = ep + '/community' + (sku ? ('?sku=' + encodeURIComponent(sku)) : '');
    try {
      window.fetch(url, { method: 'GET' }).then(function (r) {
        if (!r.ok) return null;
        return r.json();
      }).then(function (data) {
        if (!data) return;
        remoteCommunityCache[cacheKey] = {
          loaded: true,
          reviews: Array.isArray(data.reviews) ? data.reviews : [],
          questions: Array.isArray(data.questions) ? data.questions : []
        };
        if (onDone) onDone(remoteCommunityCache[cacheKey]);
      }).catch(function () {});
    } catch (e) {}
  }
  function postToCommunityEndpoint(path, payload) {
    var ep = communityEndpoint();
    if (!ep || typeof window.fetch !== 'function') return false;
    try {
      window.fetch(ep + path, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      }).catch(function () {});
      return true;
    } catch (e) { return false; }
  }
  function buildReviewWaMessage(entry) {
    var lines = [
      '★ NEW PRODUCT REVIEW — HallRoadLahore.com',
      'Product: ' + (entry.product || 'General Store'),
      'SKU: ' + (entry.sku || 'STORE'),
      'Rating: ' + starText(entry.stars) + ' (' + entry.stars + '/5)',
      'Name: ' + entry.name,
      'City: ' + entry.city
    ];
    if (entry.orderId) lines.push('Order ID: ' + entry.orderId);
    lines.push('Review: "' + entry.text + '"');
    if (entry.photo) lines.push('Photo: attached with the online review form');
    if (entry.url) lines.push('Page: ' + entry.url);
    return lines.join('\n');
  }
  function buildQaWaMessage(entry) {
    var lines = [
      '❓ PRODUCT QUESTION — HallRoadLahore.com',
      'Product: ' + (entry.product || 'General Store'),
      'SKU: ' + (entry.sku || 'STORE'),
      'Name: ' + entry.name
    ];
    if (entry.contact) lines.push('City / Contact: ' + entry.contact);
    lines.push('Question: ' + entry.question);
    if (entry.url) lines.push('Page: ' + entry.url);
    return lines.join('\n');
  }
  function renderPendingReviews(hostId, skuFilter) {
    var host = $('#' + hostId);
    if (!host) return;
    var all = readLocalList(PENDING_REV_KEY);
    var items = skuFilter
      ? all.filter(function (x) { return x.sku === skuFilter; })
      : all;
    host.textContent = '';
    if (!items.length) { host.hidden = true; return; }
    host.hidden = false;
    host.appendChild(el('p', {
      class: 'pdp-pending-label',
      text: lang === 'ur'
        ? 'آپ کے جمع کردہ ریویوز (تصدیق کے بعد سب کو نظر آئیں گے):'
        : 'Your submitted reviews (visible only to you until verified & published):'
    }));
    var grid = el('div', { class: 'pdp-pending-grid' });
    items.forEach(function (entry) {
      var waMsg = buildReviewWaMessage(entry);
      grid.appendChild(el('article', { class: 'pdp-pending-card' }, [
        el('div', { class: 'pdp-pending-top' }, [
          el('span', { class: 'review-stars', 'aria-label': entry.stars + ' out of 5 stars', text: starText(entry.stars) }),
          el('span', { class: 'pdp-pending-badge', text: lang === 'ur' ? 'تصدیق زیر التوا' : 'Pending verification' })
        ]),
        (!skuFilter && entry.product) ? el('p', { class: 'pdp-pending-prod', text: entry.product + (entry.sku && entry.sku !== 'STORE' ? ' (' + entry.sku + ')' : '') }) : null,
        el('p', { class: 'pdp-review-quote', text: '“' + entry.text + '”' }),
        entry.photo ? el('img', { class: 'pdp-review-photo', src: entry.photo, alt: lang === 'ur' ? 'ریویو کی تصویر' : 'Review photo', loading: 'lazy' }) : null,
        el('div', { class: 'pdp-review-foot' }, [
          el('strong', { text: entry.name + ' · ' + entry.city + (entry.orderId ? ' · #' + entry.orderId : '') }),
          el('div', { class: 'pdp-pending-acts' }, [
            el('a', {
              class: 'pdp-mini-link wa',
              href: communityWaUrl(waMsg),
              target: '_blank', rel: 'noopener',
              text: lang === 'ur' ? 'واٹس ایپ پر بھیجیں' : 'Send on WhatsApp'
            }),
            el('button', {
              type: 'button', class: 'pdp-mini-link',
              text: lang === 'ur' ? 'کاپی' : 'Copy',
              onclick: function () { copyText(waMsg); }
            }),
            el('button', {
              type: 'button', class: 'pdp-mini-link del',
              'aria-label': lang === 'ur' ? 'ڈرافٹ حذف کریں' : 'Remove draft',
              text: '×',
              onclick: function () {
                var next = readLocalList(PENDING_REV_KEY).filter(function (x) { return x.id !== entry.id; });
                saveLocalList(PENDING_REV_KEY, next);
                renderPendingReviews(hostId, skuFilter);
              }
            })
          ])
        ])
      ]));
    });
    host.appendChild(grid);
  }
  function renderPendingQa(hostId, skuFilter) {
    var host = $('#' + hostId);
    if (!host) return;
    var all = readLocalList(PENDING_QA_KEY);
    var items = skuFilter
      ? all.filter(function (x) { return x.sku === skuFilter; })
      : all;
    host.textContent = '';
    if (!items.length) { host.hidden = true; return; }
    host.hidden = false;
    host.appendChild(el('p', {
      class: 'pdp-pending-label',
      text: lang === 'ur'
        ? 'آپ کے پوچھے گئے سوالات (شاپ کے جواب کا انتظار):'
        : 'Your submitted questions (awaiting store reply):'
    }));
    var list = el('div', { class: 'pdp-pending-grid' });
    items.forEach(function (entry) {
      var waMsg = buildQaWaMessage(entry);
      list.appendChild(el('article', { class: 'pdp-pending-card' }, [
        el('div', { class: 'pdp-pending-top' }, [
          el('strong', { class: 'pdp-qa-qlabel', text: (lang === 'ur' ? 'سوال: ' : 'Q: ') + entry.question }),
          el('span', { class: 'pdp-pending-badge', text: lang === 'ur' ? 'جواب زیر التوا' : 'Awaiting reply' })
        ]),
        el('div', { class: 'pdp-review-foot' }, [
          el('span', { text: entry.name + (entry.contact ? ' · ' + entry.contact : '') }),
          el('div', { class: 'pdp-pending-acts' }, [
            el('a', {
              class: 'pdp-mini-link wa',
              href: communityWaUrl(waMsg),
              target: '_blank', rel: 'noopener',
              text: lang === 'ur' ? 'واٹس ایپ پر بھیجیں' : 'Send on WhatsApp'
            }),
            el('button', {
              type: 'button', class: 'pdp-mini-link',
              text: lang === 'ur' ? 'کاپی' : 'Copy',
              onclick: function () { copyText(waMsg); }
            }),
            el('button', {
              type: 'button', class: 'pdp-mini-link del',
              'aria-label': lang === 'ur' ? 'سوال حذف کریں' : 'Remove draft',
              text: '×',
              onclick: function () {
                var next = readLocalList(PENDING_QA_KEY).filter(function (x) { return x.id !== entry.id; });
                saveLocalList(PENDING_QA_KEY, next);
                renderPendingQa(hostId, skuFilter);
              }
            })
          ])
        ])
      ]));
    });
    host.appendChild(list);
  }
  function buildReviewForm(wrap, prod, pendingHostId, onClose) {
    if (!wrap) return;
    wrap.textContent = '';
    var prefix = prod ? 'pdpRev' : 'homeRev';
    var chosenStars = 5;
    var hasEp = !!communityEndpoint();

    var statusBox = el('div', { class: 'pdp-comm-status', hidden: true, role: 'status', 'aria-live': 'polite' });
    var starCaption = el('span', { class: 'pdp-star-caption', text: '5/5 · ' + starWord(5) });
    var starBtns = [];
    var starGroup = el('div', {
      class: 'pdp-star-picker', role: 'radiogroup',
      'aria-label': lang === 'ur' ? 'اسٹار ریٹنگ منتخب کریں' : 'Select star rating'
    });
    function paintStars(val) {
      starBtns.forEach(function (b, idx) {
        var active = (idx + 1) <= val;
        b.classList.toggle('is-lit', active);
        b.setAttribute('aria-checked', String((idx + 1) === chosenStars));
      });
      starCaption.textContent = val + '/5 · ' + starWord(val);
    }
    for (var s = 1; s <= 5; s++) {
      (function (val) {
        var b = el('button', {
          type: 'button', role: 'radio', 'aria-checked': String(val === 5),
          'aria-label': val + (lang === 'ur' ? ' اسٹار' : (val === 1 ? ' star' : ' stars')),
          class: 'pdp-star-btn is-lit',
          text: '★',
          onclick: function () { chosenStars = val; paintStars(chosenStars); },
          onmouseenter: function () { paintStars(val); },
          onkeydown: function (ev) {
            if (ev.key === 'ArrowRight' || ev.key === 'ArrowUp') {
              ev.preventDefault(); chosenStars = Math.min(5, chosenStars + 1); paintStars(chosenStars); starBtns[chosenStars - 1].focus();
            } else if (ev.key === 'ArrowLeft' || ev.key === 'ArrowDown') {
              ev.preventDefault(); chosenStars = Math.max(1, chosenStars - 1); paintStars(chosenStars); starBtns[chosenStars - 1].focus();
            }
          }
        });
        starBtns.push(b);
        starGroup.appendChild(b);
      })(s);
    }
    starGroup.addEventListener('mouseleave', function () { paintStars(chosenStars); });

    var prodSelect = null;
    var prodRow = null;
    if (!prod) {
      prodSelect = el('select', { id: prefix + 'Product', class: 'pdp-comm-input' });
      prodSelect.appendChild(el('option', { value: 'STORE', text: lang === 'ur' ? 'عمومی اسٹور کا تجربہ (Hall Road Lahore)' : 'General Store Experience (Hall Road Lahore)' }));
      PRODUCTS.forEach(function (item) {
        prodSelect.appendChild(el('option', { value: item.sku, text: L(item.title) + ' (' + item.sku + ')' }));
      });
      prodRow = el('div', { class: 'pdp-comm-field full' }, [
        el('label', { for: prefix + 'Product', text: lang === 'ur' ? 'پروڈکٹ منتخب کریں' : 'Product purchased' }),
        prodSelect
      ]);
    }

    var nameInp = el('input', { id: prefix + 'Name', type: 'text', class: 'pdp-comm-input', maxlength: '60', placeholder: lang === 'ur' ? 'مثلاً: بلال احمد' : 'e.g. Bilal A.', autocomplete: 'name' });
    var cityInp = el('input', { id: prefix + 'City', type: 'text', class: 'pdp-comm-input', maxlength: '60', placeholder: lang === 'ur' ? 'مثلاً: لاہور' : 'e.g. Lahore', autocomplete: 'address-level2' });
    var orderInp = el('input', { id: prefix + 'Order', type: 'text', class: 'pdp-comm-input', maxlength: '40', placeholder: lang === 'ur' ? 'اختیاری (مثلاً HRL-261207-1234)' : 'Optional (e.g. HRL-261207-1234)' });
    try {
      var qpMatch = (location.search || '').match(/[?&]order=([^&]+)/i);
      if (qpMatch && qpMatch[1]) {
        var preOrder = decodeURIComponent(qpMatch[1]).replace(/[^a-zA-Z0-9-]/g, '').slice(0, 40).toUpperCase();
        if (preOrder) orderInp.value = preOrder;
      }
    } catch (e) {}
    var textInp = el('textarea', { id: prefix + 'Text', class: 'pdp-comm-input pdp-comm-textarea', rows: '3', maxlength: '600', placeholder: lang === 'ur' ? 'پروڈکٹ کی کوالٹی، پیکنگ اور ڈیلیوری کے بارے میں اپنا تجربہ لکھیں...' : 'Share how the product performs, packaging quality, delivery time...' });
    var counter = el('span', { class: 'pdp-comm-count', text: '0 / 600' });
    var errName = el('span', { class: 'pdp-comm-err' });
    var errCity = el('span', { class: 'pdp-comm-err' });
    var errText = el('span', { class: 'pdp-comm-err' });
    /* Optional review photo: downscaled on-device to a JPEG data URL so it
       fits the localStorage draft and travels with the submission payload. */
    var photoData = '';
    var photoInp = el('input', { id: prefix + 'Photo', type: 'file', accept: 'image/*', class: 'pdp-comm-input pdp-photo-input' });
    var photoPreview = el('img', { class: 'pdp-photo-preview', alt: lang === 'ur' ? 'ریویو کی تصویر' : 'Review photo preview', hidden: true });
    photoInp.addEventListener('change', function () {
      var file = photoInp.files && photoInp.files[0];
      photoData = '';
      photoPreview.hidden = true;
      photoPreview.removeAttribute('src');
      if (!file) return;
      if (file.type && file.type.indexOf('image/') !== 0) {
        photoInp.value = '';
        toast(lang === 'ur' ? 'براہ کرم ایک تصویر منتخب کریں۔' : 'Please choose an image file.');
        return;
      }
      function adopt(url) {
        photoData = url;
        try { photoPreview.src = url; photoPreview.hidden = false; } catch (e) {}
      }
      try {
        var reader = new FileReader();
        reader.onload = function (ev) {
          var src = String((ev.target && ev.target.result) || '');
          try {
            var im = new Image();
            im.onload = function () {
              try {
                var maxSide = 900;
                var scale = Math.min(1, maxSide / Math.max(im.width || 1, im.height || 1));
                var c = document.createElement('canvas');
                c.width = Math.max(1, Math.round((im.width || 1) * scale));
                c.height = Math.max(1, Math.round((im.height || 1) * scale));
                var ctx = c.getContext && c.getContext('2d');
                if (!ctx) { adopt(src); return; }
                ctx.drawImage(im, 0, 0, c.width, c.height);
                adopt(c.toDataURL('image/jpeg', 0.75));
              } catch (e) { adopt(src); }
            };
            im.onerror = function () { adopt(src); };
            im.src = src;
          } catch (e) { adopt(src); }
        };
        reader.readAsDataURL(file);
      } catch (e) {}
    });

    textInp.addEventListener('input', function () {
      counter.textContent = textInp.value.length + ' / 600';
      if (textInp.value.trim().length >= 10) { textInp.classList.remove('invalid'); errText.textContent = ''; }
    });
    nameInp.addEventListener('input', function () {
      if (nameInp.value.trim().length >= 2) { nameInp.classList.remove('invalid'); errName.textContent = ''; }
    });
    cityInp.addEventListener('input', function () {
      if (cityInp.value.trim().length >= 2) { cityInp.classList.remove('invalid'); errCity.textContent = ''; }
    });

    var form = el('form', { class: 'pdp-comm-form', novalidate: 'novalidate' }, [
      el('div', { class: 'pdp-comm-form-head' }, [
        el('strong', { text: prod
          ? (lang === 'ur' ? 'اس پروڈکٹ پر ریویو لکھیں' : 'Write a review for ' + prod.title.en)
          : (lang === 'ur' ? 'اپنا تجربہ شیئر کریں' : 'Write a Review') }),
        el('button', {
          type: 'button', class: 'pdp-comm-close',
          'aria-label': lang === 'ur' ? 'بند کریں' : 'Close form',
          text: '×',
          onclick: function () { if (onClose) onClose(); }
        })
      ]),
      el('p', { class: 'pdp-comm-hint', text: hasEp
        ? (lang === 'ur' ? 'آپ کا ریویو براہ راست ہماری ٹیم کو تصدیق کے لیے بھیجا جائے گا تاکہ جعلی ریویوز سے بچا جا سکے۔' : 'Your review is submitted for quick verification so every review stays 100% authentic.')
        : (lang === 'ur' ? 'جمع کرانے پر آپ کا ریویو واٹس ایپ (0339 6202062) پر تصدیق کے لیے کھلے گا — تصدیق کے بعد صفحے پر شائع کر دیا جائے گا۔' : 'Submitting opens a pre-filled WhatsApp message (0339 6202062) so we can verify your purchase and publish your review permanently.') }),
      el('div', { class: 'pdp-star-row' }, [
        el('span', { class: 'pdp-star-label', text: lang === 'ur' ? 'آپ کی ریٹنگ:' : 'Your rating:' }),
        starGroup,
        starCaption
      ]),
      el('div', { class: 'pdp-comm-grid' }, [
        prodRow,
        el('div', { class: 'pdp-comm-field' }, [
          el('label', { for: prefix + 'Name', text: (lang === 'ur' ? 'آپ کا نام' : 'Your name') + ' *' }),
          nameInp, errName
        ]),
        el('div', { class: 'pdp-comm-field' }, [
          el('label', { for: prefix + 'City', text: (lang === 'ur' ? 'شہر' : 'City') + ' *' }),
          cityInp, errCity
        ]),
        el('div', { class: 'pdp-comm-field full' }, [
          el('label', { for: prefix + 'Order', text: lang === 'ur' ? 'آرڈر آئی ڈی (تصدیق شدہ خریدار بیج کے لیے)' : 'Order ID (optional — for Verified buyer badge)' }),
          orderInp
        ]),
        el('div', { class: 'pdp-comm-field full' }, [
          el('div', { class: 'pdp-comm-label-row' }, [
            el('label', { for: prefix + 'Text', text: (lang === 'ur' ? 'آپ کا ریویو' : 'Your review') + ' *' }),
            counter
          ]),
          textInp, errText
        ]),
        el('div', { class: 'pdp-comm-field full pdp-photo-field' }, [
          el('label', { for: prefix + 'Photo', text: lang === 'ur' ? 'تصویر شامل کریں (اختیاری)' : 'Add a photo (optional)' }),
          photoInp,
          el('span', { class: 'pdp-photo-hint', text: lang === 'ur' ? 'پروڈکٹ یا ڈلیوری کی تصویر — جے پی ای جے / پی این جی' : 'Of the product or delivery — JPG or PNG' }),
          photoPreview
        ])
      ]),
      el('div', { class: 'pdp-comm-submit-row' }, [
        el('button', { type: 'submit', class: 'pdp-comm-submit', text: hasEp
          ? (lang === 'ur' ? 'ریویو جمع کرائیں' : 'Submit Review')
          : (lang === 'ur' ? 'واٹس ایپ کے ذریعے ریویو بھیجیں' : 'Submit Review via WhatsApp') }),
        el('button', { type: 'button', class: 'pdp-comm-cancel', text: lang === 'ur' ? 'منسوخ' : 'Cancel', onclick: function () { if (onClose) onClose(); } })
      ]),
      statusBox
    ]);

    form.addEventListener('submit', function (ev) {
      ev.preventDefault();
      var nm = nameInp.value.trim();
      var ct = cityInp.value.trim();
      var od = orderInp.value.trim();
      var tx = textInp.value.trim();
      var badEl = null;
      if (nm.length < 2) {
        nameInp.classList.add('invalid');
        errName.textContent = lang === 'ur' ? 'کم از کم 2 حروف کا نام لکھیں۔' : 'Please enter your name (at least 2 characters).';
        badEl = badEl || nameInp;
      } else { nameInp.classList.remove('invalid'); errName.textContent = ''; }
      if (ct.length < 2) {
        cityInp.classList.add('invalid');
        errCity.textContent = lang === 'ur' ? 'اپنے شہر کا نام لکھیں۔' : 'Please enter your city.';
        badEl = badEl || cityInp;
      } else { cityInp.classList.remove('invalid'); errCity.textContent = ''; }
      if (tx.length < 10) {
        textInp.classList.add('invalid');
        errText.textContent = lang === 'ur' ? 'کم از کم 10 حروف کا ریویو لکھیں۔' : 'Please write at least 10 characters.';
        badEl = badEl || textInp;
      } else { textInp.classList.remove('invalid'); errText.textContent = ''; }
      if (badEl) { try { badEl.focus(); } catch (e) {} return; }

      var targetSku = prod ? prod.sku : (prodSelect ? prodSelect.value : 'STORE');
      var matchedProd = prod || PRODUCTS.filter(function (x) { return x.sku === targetSku; })[0] || null;
      var entry = {
        id: 'REV-' + Date.now().toString(36).toUpperCase(),
        at: new Date().toISOString(),
        sku: targetSku,
        product: matchedProd ? matchedProd.title.en : 'General Store Experience',
        name: nm,
        city: ct,
        orderId: od,
        stars: chosenStars,
        text: tx,
        photo: photoData || '',
        url: matchedProd ? ('https://hallroadlahore.com/products/' + matchedProd.slug + '.html') : 'https://hallroadlahore.com/'
      };
      var list = readLocalList(PENDING_REV_KEY);
      list.unshift(entry);
      if (!saveLocalList(PENDING_REV_KEY, list) && entry.photo) {
        /* Photo blew the storage quota — keep the text review, drop the image. */
        entry.photo = '';
        list[0] = entry;
        saveLocalList(PENDING_REV_KEY, list);
      }
      renderPendingReviews(pendingHostId, prod ? prod.sku : '');

      var posted = postToCommunityEndpoint('/reviews', entry);
      var waMsg = buildReviewWaMessage(entry);
      var waUrl = communityWaUrl(waMsg);

      statusBox.textContent = '';
      statusBox.hidden = false;
      statusBox.appendChild(el('span', {
        text: posted
          ? (lang === 'ur' ? 'شکریہ! آپ کا ریویو تصدیق کے لیے موصول ہو گیا ہے اور نیچے محفوظ ہے۔ ' : 'Thank you! Your review was submitted for verification and saved below. ')
          : (lang === 'ur' ? 'ریویو تیار ہے! تصدیق کے لیے نیچے واٹس ایپ پر Send دبائیں۔ ' : 'Review ready! Tap Send in WhatsApp to complete verification. ')
      }));
      statusBox.appendChild(el('a', { href: waUrl, target: '_blank', rel: 'noopener', text: lang === 'ur' ? 'واٹس ایپ کھولیں →' : 'Open WhatsApp →' }));

      if (!posted) {
        try { window.open(waUrl, '_blank', 'noopener'); } catch (e) {}
      }
      toast(lang === 'ur' ? 'شکریہ! آپ کا ریویو محفوظ ہو گیا ہے۔' : 'Thank you! Review saved & ready to verify.');
      nameInp.value = ''; cityInp.value = ''; orderInp.value = ''; textInp.value = '';
      photoData = '';
      photoInp.value = '';
      photoPreview.hidden = true;
      photoPreview.removeAttribute('src');
      counter.textContent = '0 / 600';
      chosenStars = 5; paintStars(5);
    });

    wrap.appendChild(form);
  }
  function buildQaForm(wrap, prod, pendingHostId, onClose) {
    if (!wrap) return;
    wrap.textContent = '';
    var prefix = prod ? 'pdpQa' : 'homeQa';
    var hasEp = !!communityEndpoint();

    var statusBox = el('div', { class: 'pdp-comm-status', hidden: true, role: 'status', 'aria-live': 'polite' });
    var prodSelect = null;
    var prodRow = null;
    if (!prod) {
      prodSelect = el('select', { id: prefix + 'Product', class: 'pdp-comm-input' });
      prodSelect.appendChild(el('option', { value: 'STORE', text: lang === 'ur' ? 'عمومی سوال (ڈیلیوری / ادائیگی / وارنٹی)' : 'General Question (Delivery / Payment / Warranty)' }));
      PRODUCTS.forEach(function (item) {
        prodSelect.appendChild(el('option', { value: item.sku, text: L(item.title) + ' (' + item.sku + ')' }));
      });
      prodRow = el('div', { class: 'pdp-comm-field full' }, [
        el('label', { for: prefix + 'Product', text: lang === 'ur' ? 'پروڈکٹ (اختیاری)' : 'Product (optional)' }),
        prodSelect
      ]);
    }

    var nameInp = el('input', { id: prefix + 'Name', type: 'text', class: 'pdp-comm-input', maxlength: '60', placeholder: lang === 'ur' ? 'مثلاً: حمزہ' : 'e.g. Hamza', autocomplete: 'name' });
    var contactInp = el('input', { id: prefix + 'Contact', type: 'text', class: 'pdp-comm-input', maxlength: '60', placeholder: lang === 'ur' ? 'اختیاری (شہر یا واٹس ایپ نمبر)' : 'Optional (city or WhatsApp number)' });
    var qInp = el('textarea', { id: prefix + 'Text', class: 'pdp-comm-input pdp-comm-textarea', rows: '3', maxlength: '400', placeholder: lang === 'ur' ? 'اپنا سوال لکھیں (مثلاً پینل کی تعداد، بیٹری، وارنٹی، ڈیلیوری)...' : 'Ask about panel sizing, battery compatibility, warranty, or delivery...' });
    var counter = el('span', { class: 'pdp-comm-count', text: '0 / 400' });
    var errName = el('span', { class: 'pdp-comm-err' });
    var errQ = el('span', { class: 'pdp-comm-err' });

    nameInp.addEventListener('input', function () {
      if (nameInp.value.trim().length >= 2) { nameInp.classList.remove('invalid'); errName.textContent = ''; }
    });
    qInp.addEventListener('input', function () {
      counter.textContent = qInp.value.length + ' / 400';
      if (qInp.value.trim().length >= 8) { qInp.classList.remove('invalid'); errQ.textContent = ''; }
    });

    var form = el('form', { class: 'pdp-comm-form', novalidate: 'novalidate' }, [
      el('div', { class: 'pdp-comm-form-head' }, [
        el('strong', { text: prod
          ? (lang === 'ur' ? 'اس پروڈکٹ کے بارے میں سوال پوچھیں' : 'Ask a question about ' + prod.title.en)
          : (lang === 'ur' ? 'کوئی بھی سوال پوچھیں' : 'Ask G Power & Electronics a Question') }),
        el('button', {
          type: 'button', class: 'pdp-comm-close',
          'aria-label': lang === 'ur' ? 'بند کریں' : 'Close form',
          text: '×',
          onclick: function () { if (onClose) onClose(); }
        })
      ]),
      el('p', { class: 'pdp-comm-hint', text: hasEp
        ? (lang === 'ur' ? 'ہمارے ٹیکنیشن جلد جواب دیں گے اور مفید سوالات یہاں شائع کیے جائیں گے۔' : 'Our Hall Road team answers promptly and helpful answers are published right on this page.')
        : (lang === 'ur' ? 'پیر تا ہفتہ صبح 9 سے شام 5 تک ہمارے واٹس ایپ (0339 6202062) سے براہ راست جواب حاصل کریں۔' : 'Sends your question straight to our team on WhatsApp (0339 6202062 · Mon–Sat 9am–5pm) for a fast answer.') }),
      el('div', { class: 'pdp-comm-grid' }, [
        prodRow,
        el('div', { class: 'pdp-comm-field' }, [
          el('label', { for: prefix + 'Name', text: (lang === 'ur' ? 'آپ کا نام' : 'Your name') + ' *' }),
          nameInp, errName
        ]),
        el('div', { class: 'pdp-comm-field' }, [
          el('label', { for: prefix + 'Contact', text: lang === 'ur' ? 'شہر / واٹس ایپ (اختیاری)' : 'City / WhatsApp (optional)' }),
          contactInp
        ]),
        el('div', { class: 'pdp-comm-field full' }, [
          el('div', { class: 'pdp-comm-label-row' }, [
            el('label', { for: prefix + 'Text', text: (lang === 'ur' ? 'آپ کا سوال' : 'Your question') + ' *' }),
            counter
          ]),
          qInp, errQ
        ])
      ]),
      el('div', { class: 'pdp-comm-submit-row' }, [
        el('button', { type: 'submit', class: 'pdp-comm-submit', text: hasEp
          ? (lang === 'ur' ? 'سوال بھیجیں' : 'Submit Question')
          : (lang === 'ur' ? 'واٹس ایپ پر سوال پوچھیں' : 'Ask on WhatsApp') }),
        el('button', { type: 'button', class: 'pdp-comm-cancel', text: lang === 'ur' ? 'منسوخ' : 'Cancel', onclick: function () { if (onClose) onClose(); } })
      ]),
      statusBox
    ]);

    form.addEventListener('submit', function (ev) {
      ev.preventDefault();
      var nm = nameInp.value.trim();
      var ct = contactInp.value.trim();
      var qt = qInp.value.trim();
      var badEl = null;
      if (nm.length < 2) {
        nameInp.classList.add('invalid');
        errName.textContent = lang === 'ur' ? 'کم از کم 2 حروف کا نام لکھیں۔' : 'Please enter your name.';
        badEl = badEl || nameInp;
      } else { nameInp.classList.remove('invalid'); errName.textContent = ''; }
      if (qt.length < 8) {
        qInp.classList.add('invalid');
        errQ.textContent = lang === 'ur' ? 'براہ کرم اپنا مکمل سوال لکھیں۔' : 'Please write at least 8 characters.';
        badEl = badEl || qInp;
      } else { qInp.classList.remove('invalid'); errQ.textContent = ''; }
      if (badEl) { try { badEl.focus(); } catch (e) {} return; }

      var targetSku = prod ? prod.sku : (prodSelect ? prodSelect.value : 'STORE');
      var matchedProd = prod || PRODUCTS.filter(function (x) { return x.sku === targetSku; })[0] || null;
      var entry = {
        id: 'QA-' + Date.now().toString(36).toUpperCase(),
        at: new Date().toISOString(),
        sku: targetSku,
        product: matchedProd ? matchedProd.title.en : 'General Store Inquiry',
        name: nm,
        contact: ct,
        question: qt,
        url: matchedProd ? ('https://hallroadlahore.com/products/' + matchedProd.slug + '.html') : 'https://hallroadlahore.com/'
      };
      var list = readLocalList(PENDING_QA_KEY);
      list.unshift(entry);
      saveLocalList(PENDING_QA_KEY, list);
      if (pendingHostId) renderPendingQa(pendingHostId, prod ? prod.sku : '');

      var posted = postToCommunityEndpoint('/questions', entry);
      var waMsg = buildQaWaMessage(entry);
      var waUrl = communityWaUrl(waMsg);

      statusBox.textContent = '';
      statusBox.hidden = false;
      statusBox.appendChild(el('span', {
        text: posted
          ? (lang === 'ur' ? 'آپ کا سوال موصول ہو گیا ہے! فوری جواب کے لیے: ' : 'Question submitted! Want an instant reply? ')
          : (lang === 'ur' ? 'سوال تیار ہے! فوری جواب کے لیے واٹس ایپ پر Send دبائیں۔ ' : 'Question ready! Tap Send in WhatsApp for a fast reply. ')
      }));
      statusBox.appendChild(el('a', { href: waUrl, target: '_blank', rel: 'noopener', text: lang === 'ur' ? 'واٹس ایپ کھولیں →' : 'Open WhatsApp →' }));

      if (!posted) {
        try { window.open(waUrl, '_blank', 'noopener'); } catch (e) {}
      }
      toast(lang === 'ur' ? 'آپ کا سوال محفوظ ہو گیا ہے۔' : 'Question ready to send!');
      nameInp.value = ''; contactInp.value = ''; qInp.value = '';
      counter.textContent = '0 / 400';
    });

    wrap.appendChild(form);
  }
  function openReviewForm(shouldScroll) {
    var p = findProduct(modal.productId);
    var isPdp = !!$('#pdpReviewFormWrap');
    var wrap = isPdp ? $('#pdpReviewFormWrap') : $('#homeReviewFormWrap');
    var btn = isPdp ? $('#openReviewFormBtn') : $('#homeOpenReviewBtn');
    if (!wrap) return;
    if (!isPdp && $('#homeQaFormWrap')) {
      $('#homeQaFormWrap').hidden = true;
      if ($('#homeOpenQaBtn')) $('#homeOpenQaBtn').setAttribute('aria-expanded', 'false');
    }
    if (!wrap.firstChild) {
      buildReviewForm(wrap, isPdp ? p : null, isPdp ? 'pdpPendingReviews' : 'homePendingReviews', function () {
        wrap.hidden = true;
        if (btn) btn.setAttribute('aria-expanded', 'false');
      });
    }
    wrap.hidden = false;
    if (btn) btn.setAttribute('aria-expanded', 'true');
    if (shouldScroll) {
      var target = isPdp ? ($('#pdpReviewsBlock') || wrap) : ($('#reviews') || wrap);
      try { if (target && typeof target.scrollIntoView === 'function') target.scrollIntoView({ behavior: 'smooth', block: 'start' }); } catch (e) {}
    }
    var focusEl = wrap.querySelector('.pdp-star-btn, input');
    if (focusEl && shouldScroll) { try { focusEl.focus(); } catch (e) {} }
  }
  function openQaForm(shouldScroll) {
    var p = findProduct(modal.productId);
    var isPdp = !!$('#pdpQaFormWrap');
    var wrap = isPdp ? $('#pdpQaFormWrap') : $('#homeQaFormWrap');
    var btn = isPdp ? $('#openQaFormBtn') : $('#homeOpenQaBtn');
    if (!wrap) return;
    if (!isPdp && $('#homeReviewFormWrap')) {
      $('#homeReviewFormWrap').hidden = true;
      if ($('#homeOpenReviewBtn')) $('#homeOpenReviewBtn').setAttribute('aria-expanded', 'false');
    }
    if (!wrap.firstChild) {
      buildQaForm(wrap, isPdp ? p : null, isPdp ? 'pdpPendingQa' : 'homePendingQa', function () {
        wrap.hidden = true;
        if (btn) btn.setAttribute('aria-expanded', 'false');
      });
    }
    wrap.hidden = false;
    if (btn) btn.setAttribute('aria-expanded', 'true');
    if (shouldScroll) {
      var target = isPdp ? ($('#pdpQaBlock') || wrap) : ($('#reviews') || wrap);
      try { if (target && typeof target.scrollIntoView === 'function') target.scrollIntoView({ behavior: 'smooth', block: 'start' }); } catch (e) {}
    }
    var focusEl = wrap.querySelector('input, textarea');
    if (focusEl && shouldScroll) { try { focusEl.focus(); } catch (e) {} }
  }
  function initCommunityControls() {
    var pdpRevBtn = $('#openReviewFormBtn');
    if (pdpRevBtn && !pdpRevBtn.dataset.bound) {
      pdpRevBtn.dataset.bound = '1';
      pdpRevBtn.addEventListener('click', function () {
        var wrap = $('#pdpReviewFormWrap');
        if (wrap && !wrap.hidden) { wrap.hidden = true; pdpRevBtn.setAttribute('aria-expanded', 'false'); }
        else openReviewForm(false);
      });
    }
    var pdpQaBtn = $('#openQaFormBtn');
    if (pdpQaBtn && !pdpQaBtn.dataset.bound) {
      pdpQaBtn.dataset.bound = '1';
      pdpQaBtn.addEventListener('click', function () {
        var wrap = $('#pdpQaFormWrap');
        if (wrap && !wrap.hidden) { wrap.hidden = true; pdpQaBtn.setAttribute('aria-expanded', 'false'); }
        else openQaForm(false);
      });
    }
    var homeRevBtn = $('#homeOpenReviewBtn');
    if (homeRevBtn && !homeRevBtn.dataset.bound) {
      homeRevBtn.dataset.bound = '1';
      homeRevBtn.addEventListener('click', function () {
        var wrap = $('#homeReviewFormWrap');
        if (wrap && !wrap.hidden) { wrap.hidden = true; homeRevBtn.setAttribute('aria-expanded', 'false'); }
        else openReviewForm(false);
      });
    }
    var homeQaBtn = $('#homeOpenQaBtn');
    if (homeQaBtn && !homeQaBtn.dataset.bound) {
      homeQaBtn.dataset.bound = '1';
      homeQaBtn.addEventListener('click', function () {
        var wrap = $('#homeQaFormWrap');
        if (wrap && !wrap.hidden) { wrap.hidden = true; homeQaBtn.setAttribute('aria-expanded', 'false'); }
        else openQaForm(false);
      });
    }
  }
  function handleCommunityHash() {
    var h = (location.hash || '').toLowerCase();
    if (h === '#write-review') openReviewForm(true);
    else if (h === '#ask-question') openQaForm(true);
  }
  function renderReviews() {
    var host = $('#reviewGrid');
    if (!host) return;
    host.textContent = '';
    var remote = (remoteCommunityCache.ALL && remoteCommunityCache.ALL.reviews) || [];
    var combined = remote.map(function (r) {
      return { sku: r.sku, name: r.name, city: r.city, stars: r.stars, verified: r.verified, en: r.text, ur: r.text };
    }).concat(CFG.reviews || []);
    var head = $('#reviewsHeading');
    if (head) {
      head.textContent = combined.length
        ? (lang === 'ur' ? 'کسٹمرز کی رائے' : 'What Our Customers Say')
        : (lang === 'ur' ? 'اپنا تجربہ بتائیں' : 'Share Your Experience');
    }
    if (!combined.length) {
      host.appendChild(el('p', { class: 'review-empty', text: lang === 'ur'
        ? 'کیا آپ نے ہم سے خریداری کی ہے؟ سب سے پہلا ریویو لکھیں یا کوئی سوال پوچھیں۔'
        : 'Bought from us? Be the first to write a review, or ask us a question.' }));
    }
    /* Cap the homepage wall so reviews never bury the rest of the page.
       Product pages keep their own exact-SKU top-3 selection. */
    combined.slice(0, 9).forEach(function (r) {
      host.appendChild(el('div', { class: 'review-card' }, [
        el('div', { class: 'stars', 'aria-label': r.stars + ' out of 5', text: starText(r.stars) }),
        el('p', { class: 'review-text', text: '“' + L(r) + '”' }),
        r.photo ? el('img', { class: 'pdp-review-photo', src: r.photo, alt: 'Review photo', loading: 'lazy' }) : null,
        el('p', { class: 'review-author', text: '— ' + r.name + ', ' + r.city }),
        el('span', { class: 'review-verify', text: r.verified
          ? (lang === 'ur' ? 'تصدیق شدہ خریدار' : 'Verified purchase')
          : (lang === 'ur' ? 'کسٹمر کی رائے' : 'Customer feedback') })
      ]));
    });
    var hRevBtn = $('#homeOpenReviewBtn');
    if (hRevBtn) hRevBtn.textContent = lang === 'ur' ? '★ ریویو لکھیں' : '★ Write a Review';
    var hQaBtn = $('#homeOpenQaBtn');
    if (hQaBtn) hQaBtn.textContent = lang === 'ur' ? 'سوال پوچھیں' : 'Ask a Question';
    var hRevWrap = $('#homeReviewFormWrap');
    if (hRevWrap && !hRevWrap.hidden) {
      buildReviewForm(hRevWrap, null, 'homePendingReviews', function () {
        hRevWrap.hidden = true;
        if (hRevBtn) hRevBtn.setAttribute('aria-expanded', 'false');
      });
    } else if (hRevWrap) { hRevWrap.textContent = ''; }
    var hQaWrap = $('#homeQaFormWrap');
    if (hQaWrap && !hQaWrap.hidden) {
      buildQaForm(hQaWrap, null, 'homePendingQa', function () {
        hQaWrap.hidden = true;
        if (hQaBtn) hQaBtn.setAttribute('aria-expanded', 'false');
      });
    } else if (hQaWrap) { hQaWrap.textContent = ''; }
    renderPendingReviews('homePendingReviews', '');
    renderPendingQa('homePendingQa', '');
    fetchRemoteCommunity('', function () { renderReviews(); });
  }
  function renderPdpReviews(prodArg) {
    var block = $('#pdpReviewsBlock');
    var grid = $('#pdpReviewsGrid');
    var all = (CFG.reviews || []);
    if (!block || !grid) return;
    var p = prodArg || findProduct(modal.productId);
    var pSku = (p && p.sku) ? String(p.sku).toUpperCase() : '';
    var cat = (p && p.category) ? p.category.toLowerCase() : '';
    var brand = (p && p.brand) ? p.brand.toLowerCase() : '';

    var remote = (pSku && remoteCommunityCache[pSku] && remoteCommunityCache[pSku].reviews) || [];
    var pool = remote.map(function (r) {
      return { sku: r.sku || pSku, name: r.name, city: r.city, stars: r.stars, verified: r.verified, en: r.text, ur: r.text, isRemote: true };
    }).concat(all);

    var scored = pool.map(function (r, idx) {
      var txt = (r.en || '').toLowerCase();
      var exact = !!(pSku && r.sku && String(r.sku).toUpperCase() === pSku);
      var score = exact ? 10 : 0;
      if (r.isRemote) score += 2;
      if (brand && txt.indexOf(brand) !== -1) score += 2;
      if (cat === 'inverters' && /inverter/.test(txt)) score += 2;
      else if (cat === 'solar' && /mppt|drain clip|solar/.test(txt)) score += 2;
      else if (cat === 'chargers' && /charger/.test(txt)) score += 2;
      else if (cat === 'waterheaters' && /water heater/.test(txt)) score += 2;
      return { r: r, exact: exact, score: score, idx: idx };
    });
    scored.sort(function (a, b) { return (b.score - a.score) || (a.idx - b.idx); });
    var showCount = Math.max(3, scored.filter(function (x) { return x.exact; }).length);
    var pick = scored.slice(0, Math.min(showCount, 6));
    grid.textContent = '';
    pick.forEach(function (entry) {
      var r = entry.r;
      grid.appendChild(el('article', { class: 'pdp-review-card' + (entry.exact ? ' is-exact-sku' : '') }, [
        el('div', { class: 'pdp-review-top' }, [
          el('div', { class: 'review-stars', 'aria-label': r.stars + ' out of 5 stars', text: starText(r.stars) }),
          entry.exact ? el('span', { class: 'pdp-sku-pill', text: lang === 'ur' ? 'یہی پروڈکٹ' : 'This product' }) : null
        ]),
        el('p', { class: 'pdp-review-quote', text: '“' + L(r) + '”' }),
        r.photo ? el('img', { class: 'pdp-review-photo', src: r.photo, alt: lang === 'ur' ? 'ریویو کی تصویر' : 'Review photo', loading: 'lazy' }) : null,
        el('div', { class: 'pdp-review-foot' }, [
          el('strong', { text: r.name + ' · ' + r.city }),
          r.verified ? el('span', { class: 'pdp-review-tag', text: lang === 'ur' ? 'تصدیق شدہ خریدار' : 'Verified buyer' }) : null
        ])
      ]));
    });
    if (!pick.length) {
      grid.appendChild(el('p', { class: 'review-empty', text: lang === 'ur'
        ? 'ابھی کوئی ریویو نہیں۔ اگر آپ نے یہ خریدا ہے تو سب سے پہلا ریویو لکھیں۔'
        : 'No reviews yet. If you bought this, be the first to write one.' }));
    }
    var hd = $('#pdpReviewsHeading');
    if (hd) hd.textContent = lang === 'ur' ? 'کسٹمرز کی رائے' : 'Customer reviews';
    var exactEntries = scored.filter(function (x) { return x.exact; });
    var exactCount = exactEntries.length;
    var sub = $('#pdpReviewsSub');
    if (sub) {
      sub.textContent = exactCount > 0
        ? (lang === 'ur' ? 'اس پروڈکٹ کے ریویوز: ' + exactCount : exactCount + ' for this product')
        : '';
    }
    var revBtn = $('#openReviewFormBtn');
    if (revBtn) revBtn.textContent = lang === 'ur' ? '★ ریویو لکھیں' : '★ Write a Review';
    var gLink = $('#googleReviewLink');
    if (gLink) {
      var gUrl = (CFG.googleReviewUrl || '').trim() || (CFG.brand && CFG.brand.mapUrl) || '';
      if (gUrl) gLink.href = gUrl;
      gLink.textContent = (CFG.googleReviewUrl || '').trim()
        ? (lang === 'ur' ? 'گوگل پر ریویو دیں' : 'Review on Google')
        : (lang === 'ur' ? 'گوگل میپس' : 'Google Maps');
    }
    var jsEl = $('#pdpJumpStars');
    var jr = $('#pdpJumpReviewText');
    if (exactCount > 0) {
      var sumStars = exactEntries.reduce(function (acc, x) { return acc + (Number(x.r.stars) || 5); }, 0);
      var avgStr = (sumStars / exactCount).toFixed(1);
      if (jsEl) jsEl.textContent = starText(Math.round(sumStars / exactCount));
      if (jr) jr.textContent = lang === 'ur'
        ? (avgStr + ' (' + exactCount + ') · ریویو لکھیں')
        : (avgStr + ' (' + exactCount + ') · Write a review');
    } else {
      if (jsEl) jsEl.textContent = '☆';
      if (jr) jr.textContent = lang === 'ur' ? 'ریویو لکھیں' : 'Write a review';
    }
    var jq = $('#pdpJumpQaText');
    if (jq) jq.textContent = lang === 'ur' ? 'سوال پوچھیں' : 'Ask a question';

    var revWrap = $('#pdpReviewFormWrap');
    if (revWrap && !revWrap.hidden) {
      buildReviewForm(revWrap, p, 'pdpPendingReviews', function () {
        revWrap.hidden = true;
        if (revBtn) revBtn.setAttribute('aria-expanded', 'false');
      });
    } else if (revWrap) { revWrap.textContent = ''; }
    renderPendingReviews('pdpPendingReviews', pSku);
    block.hidden = false;

    renderPdpQA(p);
    if (pSku) {
      fetchRemoteCommunity(pSku, function () { renderPdpReviews(p); });
    }
  }
  function renderPdpQA(prodArg) {
    var block = $('#pdpQaBlock');
    var listEl = $('#pdpQaList');
    if (!block || !listEl) return;
    var p = prodArg || findProduct(modal.productId);
    var pSku = (p && p.sku) ? String(p.sku).toUpperCase() : '';
    var pCat = (p && p.category) ? p.category : '';

    var remote = (pSku && remoteCommunityCache[pSku] && remoteCommunityCache[pSku].questions) || [];
    var local = (CFG.productQA || []).slice();
    var scored = local.map(function (item, idx) {
      var exact = !!(pSku && item.sku && String(item.sku).toUpperCase() === pSku);
      var catMatch = !!(pCat && item.category && item.category === pCat);
      var allMatch = item.category === 'all';
      var score = exact ? 10 : (catMatch ? 4 : (allMatch ? 1 : 0));
      return { item: item, exact: exact, score: score, idx: idx };
    }).filter(function (x) { return x.score > 0; });
    scored.sort(function (a, b) { return (b.score - a.score) || (a.idx - b.idx); });

    listEl.textContent = '';
    remote.forEach(function (rq) {
      listEl.appendChild(el('details', { class: 'pdp-qa-item', open: 'open' }, [
        el('summary', { class: 'pdp-qa-q' }, [
          el('span', { class: 'pdp-qa-tag q', text: lang === 'ur' ? 'س' : 'Q' }),
          el('span', { text: rq.question })
        ]),
        el('div', { class: 'pdp-qa-a' }, [
          el('span', { class: 'pdp-qa-tag a', text: lang === 'ur' ? 'ج' : 'A' }),
          el('div', {}, [
            el('p', { text: rq.answer }),
            el('small', { class: 'pdp-qa-meta', text: (rq.name ? (lang === 'ur' ? 'پوچھا: ' : 'Asked by ') + rq.name + ' · ' : '') + (lang === 'ur' ? 'جواب: جی پاور اینڈ الیکٹرانکس' : 'Answered by G Power & Electronics') })
          ])
        ])
      ]));
    });
    scored.slice(0, 4).forEach(function (entry, i) {
      var it = entry.item;
      var det = el('details', { class: 'pdp-qa-item' }, [
        el('summary', { class: 'pdp-qa-q' }, [
          el('span', { class: 'pdp-qa-tag q', text: lang === 'ur' ? 'س' : 'Q' }),
          el('span', { text: L(it.q) })
        ]),
        el('div', { class: 'pdp-qa-a' }, [
          el('span', { class: 'pdp-qa-tag a', text: lang === 'ur' ? 'ج' : 'A' }),
          el('div', {}, [
            el('p', { text: L(it.a) }),
            el('small', { class: 'pdp-qa-meta', text: lang === 'ur' ? 'جی پاور اینڈ الیکٹرانکس · آفیشل جواب' : 'G Power & Electronics · Official store answer' })
          ])
        ])
      ]);
      if (i === 0 && remote.length === 0) det.setAttribute('open', '');
      listEl.appendChild(det);
    });

    var hd = $('#pdpQaHeading');
    if (hd) hd.textContent = lang === 'ur' ? 'سوالات و جوابات (Q&A)' : 'Questions & Answers';
    var sub = $('#pdpQaSub');
    if (sub) sub.textContent = lang === 'ur' ? 'جی پاور اینڈ الیکٹرانکس، ہال روڈ لاہور کے جوابات' : 'Answered by G Power & Electronics, Hall Road Lahore';
    var qaBtn = $('#openQaFormBtn');
    if (qaBtn) qaBtn.textContent = lang === 'ur' ? 'سوال پوچھیں' : 'Ask a Question';

    var qaWrap = $('#pdpQaFormWrap');
    if (qaWrap && !qaWrap.hidden) {
      buildQaForm(qaWrap, p, 'pdpPendingQa', function () {
        qaWrap.hidden = true;
        if (qaBtn) qaBtn.setAttribute('aria-expanded', 'false');
      });
    } else if (qaWrap) { qaWrap.textContent = ''; }
    renderPendingQa('pdpPendingQa', pSku);
    block.hidden = false;
  }
  function renderTrust() {
    var host = $('#trustGrid');
    if (!host) return;
    host.textContent = '';
    var icons = {
      truck: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M1 3h15v13H1zM16 8h4l3 3v5h-7z"/><circle cx="5.5" cy="18.5" r="2.5"/><circle cx="18.5" cy="18.5" r="2.5"/></svg>',
      shield: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="M9 12l2 2 4-4"/></svg>',
      bolt: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M13 2L3 14h7l-1 8 10-12h-7z"/></svg>',
      chat: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M21 11.5a8.4 8.4 0 01-9 8.4 8.6 8.6 0 01-3.8-.9L3 20l1-4.9A8.4 8.4 0 0112 3.1a8.4 8.4 0 019 8.4z"/></svg>'
    };
    (CFG.ui && CFG.ui.trust ? L(CFG.ui.trust) : []).forEach(function (b) {
      host.appendChild(el('div', {}, [
        el('div', { class: 'trust-icon', html: icons[b.icon] || icons.shield }),
        el('div', { class: 'trust-title', text: b.title }),
        el('div', { class: 'trust-desc', text: b.desc })
      ]));
    });
  }
  function buildAdvanceTiersDisclosure(payCfg) {
    var tiersUl = el('ul', { class: 'pay-tier-list' });
    (payCfg.codTiers || []).forEach(function (tier) {
      var amt = tier.advance === 'full' ? (lang === 'ur' ? '100% مکمل' : '100% full') : money(tier.advance);
      tiersUl.appendChild(el('li', {}, [
        el('span', { text: L(tier) }),
        el('strong', { text: amt })
      ]));
    });
    return el('details', { class: 'pay-tiers-disclosure' }, [
      el('summary', { text: lang === 'ur' ? 'تمام ایڈوانس ریٹس دیکھیں' : 'View advance payment rates' }),
      tiersUl,
      payCfg.fullAdvanceNote ? el('p', { class: 'pay-tiers-note', text: L(payCfg.fullAdvanceNote) }) : null
    ]);
  }
  function renderPaymentOptions() {
    var sel = $('#paymentMethod');
    if (!sel) return;
    var mustFull = cartRequiresFullAdvance();
    var userPicked = sel.dataset.userPicked || '';
    sel.textContent = '';
    ((CFG.payment && CFG.payment.methods) || []).forEach(function (m) {
      sel.appendChild(el('option', { value: m.id, text: L(m) }));
    });
    if (mustFull) {
      sel.value = 'full_advance';
    } else if (userPicked && Array.prototype.slice.call(sel.options).some(function (o) { return o.value === userPicked; })) {
      sel.value = userPicked;
    } else {
      sel.value = 'cod_advance';
    }
    if (!sel.dataset.boundChange) {
      sel.dataset.boundChange = '1';
      sel.addEventListener('change', function () {
        if (!cartRequiresFullAdvance()) sel.dataset.userPicked = sel.value;
        renderOrderSummary();
      });
    }
    renderPaymentCards();
  }
  function renderPaymentCards(finArg) {
    var host = $('#paymentCards');
    var sel = $('#paymentMethod');
    if (!host || !sel) return;
    var payCfg = CFG.payment || {};
    var discPct = Number(payCfg.advanceDiscountPct !== undefined ? payCfg.advanceDiscountPct : (payCfg.bankTransferDiscountPct || 4));
    var ship = selectedShippingRate();
    var sub = cartTotal();
    var mustFull = finArg ? !!finArg.requiresFullAdvance : cartRequiresFullAdvance();
    if (mustFull && sel.value !== 'full_advance') sel.value = 'full_advance';
    var activeId = mustFull ? 'full_advance' : (sel.value || 'cod_advance');
    var fin = finArg || computeOrderFinancials(sub, ship.fee, activeId, cart);
    var estSaving = Math.round((sub * discPct) / 100);
    var phoneDisp = (CFG.contact && CFG.contact.phoneDisplay) || '0339 6202062';

    /* For mandatory 100%-advance items (MPPT, Inverters, EcoFlow stations & Rs. 50,000+ orders),
       hide COD completely so shoppers get ONE clean card with 4% Tax Waived (4% OFF) applied! */
    var methods = (payCfg.methods || []).filter(function (m) {
      return !fin.requiresFullAdvance || m.id === 'full_advance';
    });
    var isSingle = methods.length === 1;
    host.classList.toggle('is-single', isSingle);
    host.textContent = '';

    var oldNote = $('#codUnavailNote');
    if (oldNote && oldNote.parentNode) oldNote.parentNode.removeChild(oldNote);

    methods.forEach(function (m) {
      var isSelected = isSingle || m.id === activeId;
      var isFull = m.id === 'full_advance';
      var card = el('div', {
        class: 'pay-card' + (isSelected ? ' selected has-body' : ''),
        'data-pay-id': m.id
      });
      var badgeTxt = isFull
        ? (fin.requiresFullAdvance && fin.taxPct === discPct
            ? (lang === 'ur' ? '%' + discPct + ' ٹیکس معاف' : discPct + '% Tax Waived')
            : (discPct + '% OFF'))
        : '';
      var head = el('button', {
        type: 'button', role: 'radio', 'aria-checked': String(isSelected),
        class: 'pay-card-head',
        onclick: function () {
          if (fin.requiresFullAdvance) return;
          sel.value = m.id;
          sel.dataset.userPicked = m.id;
          renderOrderSummary();
        }
      }, [
        el('span', { class: 'pay-radio-dot', 'aria-hidden': 'true' }),
        el('span', { class: 'pay-card-title', text: isFull
          ? (lang === 'ur' ? 'مکمل ایڈوانس — ایزی پیسا / جاز کیش' : 'Full Advance — EasyPaisa / JazzCash')
          : (lang === 'ur' ? 'کیش آن ڈیلیوری (جزوی ایڈوانس)' : 'Cash on Delivery (with Advance)') }),
        isFull ? el('span', { class: 'pay-save-badge', text: badgeTxt }) : null
      ]);
      card.appendChild(head);

      if (isSelected) {
        var body = el('div', { class: 'pay-card-body' });
        if (!isFull) {
          body.appendChild(el('p', { class: 'pay-summary-line' }, [
            document.createTextNode(lang === 'ur' ? 'آرڈر کنفرم کرنے کے لیے ابھی ' : 'Send '),
            el('strong', { text: money(fin.advanceDue) }),
            document.createTextNode(lang === 'ur' ? ' ایڈوانس بھیجیں اور باقی ' : ' advance now via EasyPaisa / JazzCash. Pay '),
            el('strong', { text: money(fin.codBalance) }),
            document.createTextNode(lang === 'ur' ? ' ڈیلیوری پر ادا کریں۔' : ' cash on delivery.')
          ]));
          body.appendChild(officialAccountBlock(true));
          body.appendChild(el('p', {
            class: 'pay-how-line',
            text: lang === 'ur'
              ? '1. واٹس ایپ (' + phoneDisp + ') پر اسٹاک کنفرم کریں · 2. ایڈوانس بھیجیں · 3. آرڈر آئی ڈی کے ساتھ اسکرین شاٹ شیئر کریں'
              : '1. Confirm stock on WhatsApp · 2. Send advance · 3. Share screenshot with Order ID'
          }));
          body.appendChild(buildAdvanceTiersDisclosure(payCfg));
        } else {
          if (fin.requiresFullAdvance) {
            body.appendChild(el('p', {
              class: 'pay-summary-line is-full-req',
              text: lang === 'ur'
                ? '100% ایڈوانس لازمی (' + (fin.fullAdvanceReason || 'انورٹر / MPPT / پاور اسٹیشن') + ') — اس آرڈر پر کیش آن ڈیلیوری دستیاب نہیں۔'
                : '100% advance required (' + (fin.fullAdvanceReason || 'Includes MPPT / Inverter / Power Station') + ') — Cash on Delivery is unavailable for this item.'
            }));
          }
          body.appendChild(el('p', { class: 'pay-discount-line' }, [
            el('strong', { text: estSaving > 0
              ? (lang === 'ur'
                  ? money(estSaving) + ' فوری بچت (%' + discPct + ' OFF)'
                  : (fin.requiresFullAdvance ? discPct + '% OFF — Save ' + money(estSaving) : 'Save ' + money(estSaving) + ' (' + discPct + '% OFF)'))
              : (discPct + '% OFF subtotal') }),
            document.createTextNode(lang === 'ur'
              ? ' — %' + fin.taxPct + ' متوقع ٹیکس خودکار طور پر معاف! ڈیلیوری پر Rs. 0 ادا کرنا ہوگا۔'
              : (fin.taxPct === discPct && estSaving > 0
                  ? (fin.requiresFullAdvance
                      ? ' — automatically waives the ' + fin.taxPct + '% estimated tax. Rs. 0 due on delivery.'
                      : ' — offsets the ' + fin.taxPct + '% estimated tax. Rs. 0 due on delivery.')
                  : ' — pay ' + money(fin.grandTotal) + ' upfront, Rs. 0 on delivery.'))
          ]));
          body.appendChild(officialAccountBlock(true));
          body.appendChild(el('p', {
            class: 'pay-how-line',
            text: lang === 'ur'
              ? '1. واٹس ایپ (' + phoneDisp + ') پر اسٹاک کنفرم کریں · 2. ' + money(fin.grandTotal) + ' بھیجیں · 3. آرڈر آئی ڈی کے ساتھ اسکرین شاٹ شیئر کریں'
              : '1. Confirm stock on WhatsApp · 2. Send ' + money(fin.grandTotal) + ' · 3. Share screenshot with Order ID'
          }));
        }
        card.appendChild(body);
      }
      host.appendChild(card);
    });

    if (fin.requiresFullAdvance && host.parentNode) {
      var noteWrap = el('div', { id: 'codUnavailNote', class: 'pay-cod-unavail-note' }, [
        el('div', {
          text: lang === 'ur'
            ? 'کیش آن ڈیلیوری (COD) صرف Rs. 50,000 سے کم چارجرز، اسیسریز اور چھوٹے پاور بینکس پر دستیاب ہے۔'
            : 'Cash on Delivery is only available on eligible battery chargers, accessories & small power banks under Rs. 50,000.'
        }),
        buildAdvanceTiersDisclosure(payCfg)
      ]);
      host.parentNode.insertBefore(noteWrap, host.nextSibling);
    }
  }
  /* Message for the floating WhatsApp bubble: on a product page it is about
     THAT product (title + live URL, so the shop knows exactly what is being
     asked); every other page gets the localized store greeting. */
  function waFloatMessage() {
    var h = document.body.classList.contains('page-product') ? document.querySelector('h1.pdp-title') : null;
    var nm = h ? (h.textContent || '').trim() : '';
    if (nm) {
      return lang === 'ur'
        ? 'السلام علیکم! میں "' + nm + '" کے بارے میں معلومات چاہتا ہوں۔ کیا یہ موجود ہے؟ ' + location.href
        : 'Hi! I am interested in "' + nm + '". Is it in stock? ' + location.href;
    }
    return lang === 'ur'
      ? 'السلام علیکم! آپ کے پروڈکٹس کے بارے میں معلومات چاہیے۔'
      : 'Hello HallRoadLahore.com, I have a question about your products.';
  }
  function renderWhatsappLinks() {
    var num = (CFG.contact && CFG.contact.whatsapp) || '923396202062';
    $$('[data-whatsapp]').forEach(function (a) {
      var isFab = a.classList.contains('whatsapp-float-btn');
      var msg = isFab ? waFloatMessage() : a.dataset.whatsapp;
      if (isFab) {
        a.dataset.whatsapp = msg;
        a.setAttribute('aria-label', lang === 'ur' ? 'واٹس ایپ پر ہم سے بات کریں' : 'Chat with us on WhatsApp');
      }
      a.href = 'https://wa.me/' + num + '?text=' + encodeURIComponent(msg);
    });
  }
  function renderPhoneLinks() {
    $$('[data-phone-display]').forEach(function (n) { n.textContent = (CFG.contact && CFG.contact.phoneDisplay) || ''; });
  }

  /* Ensure Cart Drawer, Checkout Modal, Confirmation Modal, Delivery Region selector,
     and Floating WhatsApp button exist on EVERY page (including /products/*.html,
     track.html, solar-calculator.html, blog/*, about.html, shipping.html, etc.). */
  function ensureCartAndCheckout() {
    if (!$('#cartOverlay')) {
      document.body.appendChild(el('div', { class: 'cart-drawer-overlay', id: 'cartOverlay' }));
    }
    if (!$('#cartDrawer')) {
      var dr = el('aside', {
        class: 'cart-drawer', id: 'cartDrawer', role: 'dialog',
        'aria-modal': 'true', 'aria-labelledby': 'cartDrawerTitle', 'aria-hidden': 'true'
      }, [
        el('div', { class: 'cart-drawer-header' }, [
          el('h2', { id: 'cartDrawerTitle', style: 'font-size:16px;font-weight:800;', text: t('yourCart') }),
          el('button', {
            type: 'button', 'data-action': 'close-cart', 'aria-label': t('closeCart'),
            style: 'background:none;border:none;color:inherit;font-size:22px;cursor:pointer;line-height:1;', text: '✕'
          })
        ]),
        el('div', { class: 'cart-drawer-body', id: 'cartDrawerItems' }),
        el('div', { class: 'cart-drawer-footer' }, [
          el('div', { class: 'cart-shipping-row' }, [
            el('span', { text: t('shipping') }),
            el('span', { id: 'cartShippingDisplay', text: shipNote() })
          ]),
          el('div', { class: 'cart-total-row' }, [
            el('span', { text: t('total') }),
            el('span', { id: 'cartTotalDisplay', text: 'Rs. 0' })
          ]),
          el('button', { class: 'checkout-btn', type: 'button', 'data-action': 'open-checkout', text: t('checkout') })
        ])
      ]);
      document.body.appendChild(dr);
    }

    if (!$('#checkoutModal')) {
      var phoneD = (CFG.contact && CFG.contact.phoneDisplay) || '0339 6202062';
      var cm = el('div', {
        class: 'modal-overlay', id: 'checkoutModal', role: 'dialog',
        'aria-modal': 'true', 'aria-labelledby': 'checkoutTitle', 'aria-hidden': 'true'
      }, [
        el('div', { class: 'modal-card chk-modal-card' }, [
          el('div', { class: 'modal-head chk-head' }, [
            el('div', {}, [
              el('h2', { id: 'checkoutTitle', text: t('completeOrder') }),
              el('p', { class: 'chk-head-sub', text: 'Fast checkout · Confirmed on WhatsApp' })
            ]),
            el('button', {
              type: 'button', class: 'chk-close-btn', 'data-action': 'close-checkout', 'aria-label': 'Close checkout',
              text: '✕'
            })
          ]),
          el('div', { class: 'order-summary-box chk-summary', id: 'orderSummary' }),
          el('form', { id: 'orderForm', class: 'chk-form', novalidate: true }, [
            el('div', { class: 'chk-section' }, [
              el('div', { class: 'chk-section-title', text: 'Delivery' }),
              el('div', { class: 'form-group' }, [
                el('label', { for: 'custName', text: 'Full name *' }),
                el('input', { type: 'text', id: 'custName', name: 'name', required: true, autocomplete: 'name', placeholder: 'e.g. Ali Khan' }),
                el('p', { class: 'field-error', id: 'err-custName' })
              ]),
              el('div', { class: 'chk-row-2' }, [
                el('div', { class: 'form-group' }, [
                  el('label', { for: 'custPhone', text: 'WhatsApp / Phone *' }),
                  el('input', {
                    type: 'tel', id: 'custPhone', name: 'phone', required: true, inputmode: 'numeric', autocomplete: 'tel',
                    pattern: '(03[0-9]{2}[\\s\\-]?[0-9]{7}|\\+?92\\s?3[0-9]{2}[\\s\\-]?[0-9]{7})',
                    placeholder: '0300 1234567', title: 'Pakistani mobile number, e.g. 0300 1234567'
                  }),
                  el('p', { class: 'field-error', id: 'err-custPhone' })
                ]),
                el('div', { class: 'form-group' }, [
                  el('label', { for: 'custCity', text: 'City *' }),
                  el('input', { type: 'text', id: 'custCity', name: 'city', required: true, autocomplete: 'address-level2', placeholder: 'e.g. Lahore' }),
                  el('p', { class: 'field-error', id: 'err-custCity' })
                ])
              ]),
              el('div', { class: 'form-group' }, [
                el('label', { for: 'custAddress', text: 'Complete address *' }),
                el('textarea', { id: 'custAddress', name: 'address', rows: '2', required: true, autocomplete: 'street-address', placeholder: 'House no., street, sector / area' }),
                el('p', { class: 'field-error', id: 'err-custAddress' })
              ]),
              el('details', { class: 'chk-notes-toggle' }, [
                el('summary', { text: '+ Add delivery note (optional)' }),
                el('div', { class: 'form-group', style: 'margin:8px 0 0;' }, [
                  el('label', { for: 'custNotes', class: 'sr-only', text: 'Order notes (optional)' }),
                  el('textarea', { id: 'custNotes', name: 'notes', rows: '2', maxlength: '300', placeholder: 'Landmark, preferred delivery time, or note...' })
                ])
              ])
            ]),
            el('div', { class: 'chk-section' }, [
              el('div', { class: 'chk-section-title', text: 'Shipping method' }),
              el('div', { class: 'sr-only-select', id: 'regionFormGroup' }, [
                el('label', { for: 'custRegion', text: 'Delivery Region' }),
                el('select', { id: 'custRegion', name: 'region' })
              ]),
              el('div', { id: 'shippingMethodBox', class: 'chk-ship-card' })
            ]),
            el('div', { class: 'chk-section' }, [
              el('div', { class: 'chk-section-head' }, [
                el('div', { class: 'chk-section-title', text: 'Payment' }),
                el('span', { class: 'chk-section-hint', text: 'EasyPaisa & JazzCash only' })
              ]),
              el('label', { for: 'paymentMethod', class: 'sr-only', text: 'Payment method' }),
              el('select', { id: 'paymentMethod', name: 'payment', class: 'sr-only-select' }),
              el('div', { id: 'paymentCards', class: 'pay-cards', role: 'radiogroup', 'aria-label': 'Payment method' })
            ]),
            el('p', { class: 'chk-trust-line', role: 'note' }, [
              el('span', { html: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="m9 12 2 2 4-4"/></svg>' }),
              el('span', {}, [
                document.createTextNode('Confirm stock on official WhatsApp '),
                el('strong', { text: phoneD }),
                document.createTextNode(' before paying. Only pay '),
                el('strong', { text: '0313-8085023' }),
                document.createTextNode('.')
              ])
            ]),
            el('div', { class: 'chk-submit-wrap' }, [
              el('button', { type: 'submit', class: 'checkout-btn chk-submit-btn', id: 'checkoutSubmitBtn' }, [
                el('span', { class: 'chk-submit-label', text: 'Complete order' }),
                el('span', { class: 'chk-submit-total', id: 'checkoutSubmitTotal', text: 'Rs. 0' })
              ])
            ])
          ])
        ])
      ]);
      document.body.appendChild(cm);
    } else if (!$('#custRegion')) {
      var cityGroup = $('#custCity') ? $('#custCity').closest('.form-group') : null;
      if (cityGroup && cityGroup.parentNode) {
        var rg = el('div', { class: 'sr-only-select', id: 'regionFormGroup' }, [
          el('label', { for: 'custRegion', text: 'Delivery Region' }),
          el('select', { id: 'custRegion', name: 'region' })
        ]);
        cityGroup.parentNode.insertBefore(rg, cityGroup.nextSibling);
      }
    }

    var regSel = $('#custRegion');
    if (regSel && !regSel.options.length) {
      var rates = (CFG.shipping && CFG.shipping.rates) || [];
      rates.forEach(function (r, idx) {
        regSel.appendChild(el('option', { value: String(idx), text: L(r) + ' — ' + money(r.fee) }));
      });
      regSel.addEventListener('change', function () {
        regSel.dataset.userTouched = '1';
        renderOrderSummary();
      });
    }

    if (!$('#confirmModal')) {
      var cfm = el('div', {
        class: 'modal-overlay', id: 'confirmModal', role: 'dialog',
        'aria-modal': 'true', 'aria-labelledby': 'confirmTitle', 'aria-hidden': 'true'
      }, [
        el('div', { class: 'modal-card' }, [
          el('h2', { id: 'confirmTitle', class: 'sr-only', text: 'Order confirmation' }),
          el('div', { id: 'confirmBody' })
        ])
      ]);
      document.body.appendChild(cfm);
    }

    if (!$('.whatsapp-float-btn')) {
      var num = (CFG.contact && CFG.contact.whatsapp) || '923396202062';
      var waMsg = waFloatMessage();
      var waBtn = el('a', {
        class: 'whatsapp-float-btn',
        href: 'https://wa.me/' + num + '?text=' + encodeURIComponent(waMsg),
        'data-whatsapp': waMsg,
        target: '_blank', rel: 'noopener', 'aria-label': 'Chat with us on WhatsApp',
        html: '<svg viewBox="0 0 24 24" width="28" height="28" aria-hidden="true"><path fill="#ffffff" d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.521.151-.172.2-.296.3-.495.099-.198.05-.372-.025-.521-.075-.148-.669-1.611-.916-2.206-.242-.579-.487-.501-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.99c-.002 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413Z"/></svg>'
      });
      document.body.appendChild(waBtn);
    }
  }

  function ensureSidebar() {
    var hc = $('.header-top-row') || $('.header-content');
    if (hc && !hc.querySelector('[data-action="open-sidebar"]')) {
      var mbtn = el('button', {
        class: 'menu-btn-head', type: 'button', 'data-action': 'open-sidebar',
        'aria-label': 'Open menu and store information', 'aria-controls': 'infoSidebar', 'aria-expanded': 'false',
        html: '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M4 6h16M4 12h16M4 18h16"/></svg>'
      });
      hc.insertBefore(mbtn, hc.firstChild);
    }
    if (!$('#sidebarOverlay')) {
      document.body.appendChild(el('div', { class: 'info-sidebar-overlay', id: 'sidebarOverlay' }));
    }
    if (!$('#infoSidebar')) {
      var sb = el('aside', {
        class: 'info-sidebar', id: 'infoSidebar', role: 'dialog',
        'aria-modal': 'true', 'aria-labelledby': 'infoSidebarTitle', 'aria-hidden': 'true'
      }, [
        el('div', { class: 'info-sidebar-header' }, [
          el('div', { class: 'info-sidebar-top' }, [
            el('div', {}, [
              el('h2', { id: 'infoSidebarTitle', class: 'info-sidebar-brand', text: (CFG.brand && CFG.brand.name) || 'Hall Road Lahore' }),
              el('p', { id: 'infoSidebarSub', class: 'info-sidebar-sub', text: 'All Store Information, Categories & Policies' })
            ]),
            el('button', { type: 'button', class: 'info-sidebar-close', 'data-action': 'close-sidebar', 'aria-label': 'Close menu', text: '✕' })
          ]),
          el('div', { class: 'info-sidebar-status', id: 'infoSidebarStatus' }, [
            el('span', { class: 'dot', 'aria-hidden': 'true' }),
            el('span', { text: 'Mon–Sat 9:00am–5:00pm • 24h Dispatch Nationwide' })
          ]),
          el('div', { class: 'info-sidebar-quick' }, [
            el('a', { class: 'info-quick-btn', href: '/track.html', text: 'Track Order' }),
            el('a', { class: 'info-quick-btn', href: '/tools/solar-calculator.html', text: 'Solar Calc' }),
            el('button', { type: 'button', class: 'info-quick-btn', 'data-action': 'toggle-lang', text: 'اردو / EN' })
          ])
        ]),
        el('div', { class: 'info-sidebar-body', id: 'infoSidebarBody' }, [
          el('div', {}, [
            el('div', { class: 'sidebar-section-title', text: 'Shop by Category' }),
            el('div', { class: 'sidebar-cat-list', id: 'sidebarCategories' })
          ]),
          el('div', {
            html: '<div class="sidebar-section-title">Complete Store Information</div>' +
              '<div class="sidebar-info-cards" id="sidebarInfoCards">' +
                '<details class="sidebar-info-card" open><summary>Shipping &amp; Delivery Charges</summary>' +
                '<div class="sidebar-info-card-body"><p>Dispatched within 24 hours (Mon–Sat). Delivered in 2–5 business days nationwide.</p>' +
                '<div class="sidebar-rate-row"><span>All Pakistan</span><strong>Rs. 999</strong></div>' +
                '<p style="font-size:12px;margin-top:6px;">4% estimated tax shown at checkout. Heavyweight parcels (large inverters &amp; EcoFlow power stations) may ship via Cargo Service (cargo fee on delivery).</p>' +
                '<p><a href="/shipping.html">Full shipping details →</a></p></div></details>' +
                '<details class="sidebar-info-card"><summary>Payment Methods &amp; Advance Rules</summary>' +
                '<div class="sidebar-info-card-body"><ul>' +
                '<li><strong>EasyPaisa / JazzCash:</strong> 0313-8085023 (confirm stock on 0339 6202062 first).</li>' +
                '<li><strong>COD Partial Advance:</strong> Rs. 500 (&lt;10k), Rs. 1,000 (10k–19,999), Rs. 3,000 (20k–49,999); Full Rs. 50,000+.</li>' +
                '<li><strong>100% Full Advance:</strong> Required on all MPPT controllers, Inverters &amp; EcoFlow Power Stations / Batteries.</li>' +
                '<li><strong>4% OFF Full Advance:</strong> Pay 100% via EasyPaisa / JazzCash at checkout to save 4%.</li>' +
                '</ul></div></details>' +
                '<details class="sidebar-info-card"><summary>Warranty &amp; 7-Day Returns</summary>' +
                '<div class="sidebar-info-card-body"><ul>' +
                '<li><strong>Simtek Flux PV9000 (6KW):</strong> Official Simtek warranty (per box warranty card)</li>' +
                '<li><strong>Simtek MPPT 85A &amp; 120A:</strong> 12 months official warranty</li>' +
                '<li><strong>Simtek DC King 70A:</strong> 6 months official warranty</li>' +
                '<li><strong>Simtek Planet40 &amp; Chargers:</strong> 3 months official warranty</li>' +
                '<li><strong>Alkaram Inverters (2000W–6000W):</strong> 6 months shop warranty</li>' +
                '<li><strong>Direct PV Inverters (Energy 1.5KW &amp; Simko 3.2KW):</strong> 7 days shop replacement warranty</li>' +
                '<li><strong>Instant Water Heater Tap:</strong> 12 months manufacturer replacement warranty</li>' +
                '<li><strong>7-Day Returns:</strong> We pay return shipping on manufacturing defects.</li>' +
                '</ul><p><a href="/returns.html">Full returns &amp; warranty policy →</a></p></div></details>' +
                '<details class="sidebar-info-card"><summary>Solar &amp; Inverter Sizing Guide</summary>' +
                '<div class="sidebar-info-card-body"><ul>' +
                '<li><strong>Direct Solar (No Battery):</strong> Simtek Flux PV9000 6KW (grid sharing, 90–430 VDC), Energy 1.5KW (1–3 × 585W panels) or Simko 3.2KW Black Panther (2–4 × 585W panels).</li>' +
                '<li><strong>MPPT Controllers:</strong> 40A (70 VOC), 70A (110 VOC), 80A (100 VOC), 85A (150 VOC), 120A (170 VOC).</li>' +
                '<li><strong>12V Battery Inverters:</strong> Alkaram 2000W, 3000W, 4000W &amp; 6000W.</li>' +
                '</ul><p><a href="/tools/solar-calculator.html">Open Solar Size Calculator →</a></p></div></details>' +
              '</div>'
          }),
          el('div', {}, [
            el('div', { class: 'sidebar-section-title', text: 'All Pages & Buying Guides' }),
            el('nav', { class: 'sidebar-nav-grid', 'aria-label': 'All site pages' }, [
              el('a', { class: 'sidebar-nav-link', href: '/', text: 'Shop Catalog' }),
              el('a', { class: 'sidebar-nav-link', href: '/collections/ecoflow.html', text: 'EcoFlow Power' }),
              el('a', { class: 'sidebar-nav-link', href: '/collections/inverters.html', text: 'Inverters' }),
              el('a', { class: 'sidebar-nav-link', href: '/collections/solar.html', text: 'Solar & MPPT' }),
              el('a', { class: 'sidebar-nav-link', href: '/collections/chargers.html', text: 'Battery Chargers' }),
              el('a', { class: 'sidebar-nav-link', href: '/track.html', text: 'Track Order' }),
              el('a', { class: 'sidebar-nav-link', href: '/tools/solar-calculator.html', text: 'Solar Calculator' }),
              el('a', { class: 'sidebar-nav-link', href: '/blog/', text: 'Buying Guides' }),
              el('a', { class: 'sidebar-nav-link', href: '/blog/how-to-choose-a-solar-inverter-in-pakistan.html', text: 'Inverter Guide' }),
              el('a', { class: 'sidebar-nav-link', href: '/blog/pure-sine-wave-vs-modified-sine-wave.html', text: 'Sine Wave Guide' }),
              el('a', { class: 'sidebar-nav-link', href: '/about.html', text: 'About Us' }),
              el('a', { class: 'sidebar-nav-link', href: '/#faq', text: 'FAQ' }),
              el('a', { class: 'sidebar-nav-link', href: '/shipping.html', text: 'Shipping Policy' }),
              el('a', { class: 'sidebar-nav-link', href: '/returns.html', text: 'Returns Policy' }),
              el('a', { class: 'sidebar-nav-link', href: '/privacy.html', text: 'Privacy Policy' }),
              el('a', { class: 'sidebar-nav-link', href: '/terms.html', text: 'Terms of Sale' })
            ])
          ]),
          el('div', {
            html: '<div class="sidebar-section-title">Direct Contact &amp; Support</div>' +
              '<div class="sidebar-contact-box">' +
                '<div class="sidebar-contact-row"><span class="k">Shop Name</span><span class="v">G Power &amp; Electronics</span></div>' +
                '<div class="sidebar-contact-row"><span class="k">WhatsApp / Phone</span><a class="v" href="tel:03396202062">0339 6202062</a></div>' +
                '<div class="sidebar-contact-row"><span class="k">Email</span><a class="v" href="mailto:gpower.pk1@gmail.com">gpower.pk1@gmail.com</a></div>' +
                '<div class="sidebar-contact-row"><span class="k">Working Hours</span><span class="v">Mon–Sat, 9am–5pm</span></div>' +
                '<div class="sidebar-contact-row"><span class="k">Location</span><span class="v">Shop No. 1, Sarwar Centre, Hall Road, Lahore</span></div>' +
                '<a class="sidebar-wa-cta" href="https://wa.me/923396202062?text=Assalam%20o%20Alaikum!%20I%20have%20a%20question%20about%20hallroadlahore.com." target="_blank" rel="noopener">Chat on WhatsApp Now</a>' +
              '</div>'
          })
        ])
      ]);
      document.body.appendChild(sb);
    }
  }

  /* =========================================================================
   * MOBILE TAB BAR (Home / Categories / Search / Track Order / Cart), plus the
   * category sheet and search panel it opens. Built here so every page gets
   * the same bar. Product pages are the exception: they already carry the
   * sticky Add to Cart bar, so there Search lives in the header instead.
   * ========================================================================= */
  var CATEGORY_PAGES = {
    Inverters: '/collections/inverters.html', Batteries: '/collections/batteries.html', Chargers: '/collections/chargers.html',
    Solar: '/collections/solar.html', EcoFlow: '/collections/ecoflow.html'
  };
  function navIcon(paths, size) {
    return '<svg viewBox="0 0 24 24" width="' + (size || 22) + '" height="' + (size || 22) + '" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + paths + '</svg>';
  }
  var NAV_ICONS = {
    home: '<path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
    categories: '<rect x="3.5" y="3.5" width="7" height="7" rx="1.5"/><rect x="13.5" y="3.5" width="7" height="7" rx="1.5"/><rect x="3.5" y="13.5" width="7" height="7" rx="1.5"/><rect x="13.5" y="13.5" width="7" height="7" rx="1.5"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.8-4.8"/>',
    track: '<path d="M1.5 5h13v11h-13zM14.5 9h4l4 4v3h-8z"/><circle cx="6" cy="18.5" r="2"/><circle cx="18" cy="18.5" r="2"/>',
    cart: '<circle cx="9" cy="20.5" r="1.2"/><circle cx="19" cy="20.5" r="1.2"/><path d="M1.5 2h3.6l2.6 12.6a2 2 0 0 0 2 1.6h8.9a2 2 0 0 0 2-1.6L22 7H6.2"/>'
  };
  function isHomePage() { return !!$('#productGrid'); }

  function navSheet(id, titleId, card) {
    return el('div', {
      class: 'nav-sheet', id: id, role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': titleId, 'aria-hidden': 'true'
    }, [card]);
  }
  function navSheetClose(labelKey) {
    return el('button', { type: 'button', class: 'nav-sheet-close', 'data-action': 'close-nav-sheet', 'data-i18n': labelKey, text: '✕' });
  }

  function ensureMobileNav() {
    if ($('#searchPanel')) return;

    document.body.appendChild(navSheet('categorySheet', 'categorySheetTitle', el('div', { class: 'nav-sheet-card' }, [
      el('div', { class: 'nav-sheet-head' }, [
        el('h2', { id: 'categorySheetTitle', class: 'nav-sheet-title', 'data-i18n': 'shopByCategory' }),
        navSheetClose()
      ]),
      el('div', { class: 'nav-cat-grid', id: 'categorySheetGrid' })
    ])));

    var input = el('input', {
      type: 'search', id: 'panelSearchInput', autocomplete: 'off', enterkeyhint: 'search', maxlength: '80',
      oninput: renderSearchPanel
    });
    var results = el('div', { class: 'nav-search-body', id: 'panelSearchBody' });
    /* Scrolling the results puts the phone keyboard away so they can be seen. */
    results.addEventListener('touchmove', function () { input.blur(); }, { passive: true });
    document.body.appendChild(navSheet('searchPanel', 'searchPanelTitle', el('div', { class: 'nav-sheet-card' }, [
      el('h2', { id: 'searchPanelTitle', class: 'sr-only', 'data-i18n': 'searchProducts' }),
      el('form', {
        class: 'nav-search-form', role: 'search',
        onsubmit: function (e) { e.preventDefault(); input.blur(); }
      }, [
        el('label', { class: 'nav-search-field' }, [el('span', { html: navIcon(NAV_ICONS.search, 18) }), input]),
        navSheetClose('closeDialog')
      ]),
      el('p', { class: 'nav-search-status', id: 'panelSearchStatus', role: 'status' }),
      results
    ])));

    var actions = $('.header-actions');
    if (actions && !$('#searchInput')) {
      actions.insertBefore(el('button', {
        type: 'button', class: 'search-btn-head', id: 'headerSearchBtn', 'data-action': 'open-search', html: navIcon(NAV_ICONS.search, 19)
      }), actions.firstChild);
    }

    if (document.body.classList.contains('page-product')) return;
    var path = location.pathname;
    var tab = function (tag, icon, key, current, attrs) {
      attrs.class = 'tab-item' + (current ? ' active' : '');
      if (tag === 'button') attrs.type = 'button';
      if (current && tag === 'a') attrs['aria-current'] = 'page';
      return el(tag, attrs, [
        el('span', { class: 'tab-icon', html: navIcon(NAV_ICONS[icon]) }),
        el('span', { class: 'tab-label', 'data-i18n': key })
      ]);
    };
    var cartTab = tab('button', 'cart', 'cart', false, { 'data-action': 'open-cart' });
    cartTab.firstChild.appendChild(el('span', { class: 'tab-count', id: 'tabCartCount', hidden: true }));
    document.body.appendChild(el('nav', { class: 'tab-bar', id: 'tabBar' }, [
      tab('a', 'home', 'navHome', isHomePage(), { href: '/', 'data-action': 'nav-home' }),
      tab('button', 'categories', 'navCategories', path.indexOf('/collections/') === 0, { 'data-action': 'open-categories' }),
      tab('button', 'search', 'navSearch', false, { 'data-action': 'open-search' }),
      tab('a', 'track', 'navTrack', path === '/track.html' || path === '/track', { href: '/track.html' }),
      cartTab
    ]));
    document.body.classList.add('has-tab-bar');
  }

  /* On the homepage, categories without a page of their own filter the grid in place. */
  function categoryLink(c, cls, children) {
    var page = c.id === 'All' ? null : CATEGORY_PAGES[c.id];
    return el('a', {
      class: cls, href: page || (c.id === 'All' ? '/' : '/#' + c.id),
      onclick: function (e) {
        $$('.nav-sheet.open').forEach(closeOverlay);
        if (page || !isHomePage()) return;
        e.preventDefault();
        clearHomeSearch();
        filterCategory(c.id);
        var target = $('#catalogHeading') || $('#main');
        if (target && target.scrollIntoView) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }, children);
  }
  function clearHomeSearch() {
    clearTimeout(searchTimer);
    searchTerm = '';
    var box = $('#searchInput'); if (box) box.value = '';
  }
  function goHomeTop() {
    if (currentCategory !== 'All' || searchTerm) { clearHomeSearch(); filterCategory('All'); }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function renderSearchPanel() {
    var input = $('#panelSearchInput'), body = $('#panelSearchBody'), status = $('#panelSearchStatus');
    if (!input || !body) return;
    var q = input.value.trim();
    body.textContent = '';
    body.scrollTop = 0;
    if (!q) {
      status.textContent = t('browseCategories');
      body.appendChild(el('div', { class: 'nav-search-chips' }, presentCategories().map(function (c) {
        return categoryLink(c, 'nav-search-chip', [el('span', { text: L(c) })]);
      })));
      return;
    }
    /* Products named after the query come before ones that only mention it in their specs. */
    var words = searchNorm(q).split(/\s+/);
    var named = [], mentioned = [];
    PRODUCTS.forEach(function (p) {
      if (!matchesSearch(p, q)) return;
      var name = searchNorm(p.title.en + ' ' + (p.title.ur || '') + ' ' + p.brand);
      (words.every(function (w) { return name.indexOf(w) !== -1; }) ? named : mentioned).push(p);
    });
    var list = named.concat(mentioned);
    status.textContent = !list.length ? t('noResults') : list.length === 1 ? t('resultsOne') : t('resultsMany').replace('%n', list.length);
    if (!list.length) {
      var num = (CFG.contact && CFG.contact.whatsapp) || '923396202062';
      body.appendChild(el('a', {
        class: 'nav-search-ask', target: '_blank', rel: 'noopener', text: t('askWhatsapp'),
        href: 'https://wa.me/' + num + '?text=' + encodeURIComponent('Assalam o Alaikum! Do you have this: ' + q + ' (hallroadlahore.com)')
      }));
      return;
    }
    list.forEach(function (p) {
      body.appendChild(el('a', { class: 'nav-search-item', href: '/products/' + p.slug + '.html' }, [
        img(imgSrc(thumbSrc(p.images[0])), '', { w: 60, h: 60 }),
        el('span', { class: 'nav-search-text' }, [
          el('span', { class: 'nav-search-name', text: lang === 'ur' && p.title.ur ? p.title.ur : p.title.en }),
          el('span', { class: 'nav-search-price' }, [
            el('strong', { text: money(p.price) }),
            p.stock > 0 ? null : el('span', { class: 'nav-search-out', text: t('outStock') })
          ])
        ])
      ]));
    });
  }

  /* Text and lists that depend on the language; data-i18n labels are filled by applyLanguage. */
  function renderMobileNav() {
    var bar = $('#tabBar'); if (bar) bar.setAttribute('aria-label', t('navLabel'));
    var sBtn = $('#headerSearchBtn'); if (sBtn) sBtn.setAttribute('aria-label', t('searchProducts'));
    $$('.nav-sheet-close').forEach(function (b) { b.setAttribute('aria-label', t('closeDialog')); });
    var input = $('#panelSearchInput');
    if (input) { input.placeholder = t('searchPlaceholder'); input.setAttribute('aria-label', t('searchProducts')); }
    var grid = $('#categorySheetGrid');
    if (grid) {
      grid.textContent = '';
      presentCategories().forEach(function (c) {
        var group = PRODUCTS.filter(function (p) { return c.id === 'All' || p.category === c.id; });
        grid.appendChild(categoryLink(c, 'nav-cat', [
          c.id === 'All'
            ? el('span', { class: 'nav-cat-all', html: navIcon(NAV_ICONS.categories, 30) })
            : img(imgSrc(thumbSrc(group[0].images[0])), '', { w: 72, h: 72 }),
          el('span', { class: 'nav-cat-name', text: L(c) }),
          el('span', { class: 'nav-cat-count', text: group.length === 1 ? t('resultsOne') : t('resultsMany').replace('%n', group.length) })
        ]));
      });
    }
    renderSearchPanel();
  }

  function renderSidebar() {
    ensureSidebar();
    var catHost = $('#sidebarCategories');
    if (catHost) {
      catHost.textContent = '';
      var counts = { All: PRODUCTS.length };
      PRODUCTS.forEach(function (p) { counts[p.category] = (counts[p.category] || 0) + 1; });
      /* Home first: a way back to the top from any collection view. */
      catHost.appendChild(el('a', {
        class: 'sidebar-cat-item sidebar-home',
        href: '/',
        'data-sidebar-home': '',
        onclick: function () { toggleSidebar(false); }
      }, [
        el('span', { text: lang === 'ur' ? 'ہوم' : 'Home' }),
        el('span', { class: 'sidebar-cat-count', 'aria-hidden': 'true', text: '\u2302' })
      ]));
      presentCategories().forEach(function (c) {
        var isActive = currentCategory === c.id;
        catHost.appendChild(el('button', {
          type: 'button',
          class: 'sidebar-cat-item' + (isActive ? ' active' : ''),
          'data-sidebar-cat': c.id,
          onclick: function () {
            toggleSidebar(false);
            if ($('#productGrid')) {
              filterCategory(c.id);
              var m = $('#main');
              if (m && m.scrollIntoView) m.scrollIntoView({ behavior: 'smooth' });
            } else {
              location.href = c.id === 'All' ? '/' : '/#' + c.id;
            }
          }
        }, [
          el('span', { text: L(c) }),
          el('span', { class: 'sidebar-cat-count', text: String(counts[c.id] || 0) })
        ]));
      });
    }
    var sub = $('#infoSidebarSub');
    if (sub) {
      sub.textContent = lang === 'ur'
        ? 'تمام اسٹور معلومات، کیٹیگریز، ڈیلیوری اور وارنٹی پالیسی'
        : 'All Store Information, Categories & Policies';
    }
  }

  function applyLanguage(next) {
    lang = STRINGS[next] ? next : 'en';
    localStorage.setItem(LANG_KEY, lang);
    document.documentElement.lang = lang === 'ur' ? 'ur' : 'en';
    document.documentElement.dir = lang === 'ur' ? 'rtl' : 'ltr';
    /* Keep English-only static policy/guide/product pages left-to-right inside <main> so English
       paragraphs and spec tables do not flip when Urdu is toggled in the header. */
    var staticMain = (document.body.classList.contains('page-static') || document.body.classList.contains('page-product')) ? $('#main') : null;
    if (staticMain) staticMain.setAttribute('dir', 'ltr');
    var faqSec = $('#faq');
    if (faqSec) faqSec.setAttribute('dir', 'ltr');
    var btn = $('#langToggle');
    if (btn) btn.textContent = lang === 'ur' ? 'English' : 'اردو';
    var ph = $('#searchInput'); if (ph) ph.placeholder = t('searchPlaceholder');
    $$('[data-i18n]').forEach(function (n) { n.textContent = t(n.dataset.i18n); });
    var cartTitle = $('#cartDrawerTitle'); if (cartTitle) cartTitle.textContent = t('yourCart');
    var coBtn = $('[data-action="open-checkout"]'); if (coBtn) coBtn.textContent = t('checkout');
    var coTitle = $('#checkoutTitle'); if (coTitle) coTitle.textContent = t('completeOrder');
    var seoTitle = $('#catalogSeoTitle');
    if (seoTitle) seoTitle.textContent = lang === 'ur'
      ? 'سولر انورٹرز، MPPT کنٹرولرز اور بیٹری چارجرز — ہال روڈ لاہور'
      : 'Solar Inverters, MPPT Controllers & Battery Chargers — Hall Road Lahore';
    var submitLabel = $('#orderForm .chk-submit-label');
    if (submitLabel) submitLabel.textContent = lang === 'ur' ? 'آرڈر مکمل کریں' : 'Complete order';
    else {
      var submitBtn = $('#orderForm button[type="submit"]');
      if (submitBtn) submitBtn.textContent = lang === 'ur' ? 'آرڈر مکمل کریں' : 'Complete order';
    }
    var regSel = $('#custRegion');
    if (regSel && CFG.shipping && CFG.shipping.rates) {
      CFG.shipping.rates.forEach(function (r, idx) {
        if (regSel.options[idx]) regSel.options[idx].textContent = L(r) + ' — ' + money(r.fee);
      });
    }
    renderPaymentOptions();
    if ($('#checkoutModal') && $('#checkoutModal').classList.contains('open')) renderOrderSummary();
    renderTicker(); renderPromo(); renderCategoryTabs(); renderProducts(); renderDealsShelf(); renderBrandShelves();
    renderReviews(); renderPdpReviews(); renderTrust(); renderSidebar(); renderMobileNav(); renderRecentRail();
    hydrateCardRatings();
    var h = $('#catalogHeading');
    if (h) {
      var c = CATEGORIES.filter(function (x) { return x.id === currentCategory; })[0];
      h.textContent = currentCategory === 'All' ? (lang === 'ur' ? 'تمام پروڈکٹس' : 'All Products') : (c ? L(c) : h.textContent);
    }
  }

  /* Long collection intros push the product grid ~400px down on a phone.
     When the copy really overflows, collapse it behind a Read more control
     (scoped to ≤760px by CSS; desktop never shows the control). */
  function initCatalogIntro() {
    var intros = document.querySelectorAll('.catalog-intro');
    for (var i = 0; i < intros.length; i++) {
      (function (box) {
        if (box.dataset.introBound) return;
        var sub = box.querySelector('.catalog-seo-sub');
        if (!sub) return;
        box.dataset.introBound = '1';
        if (sub.scrollHeight <= 160) return;
        box.classList.add('is-collapsible');
        var btn = el('button', { type: 'button', class: 'intro-more' });
        btn.textContent = t('readMore');
        btn.addEventListener('click', function () {
          var open = box.classList.toggle('is-expanded');
          btn.textContent = open ? t('readLess') : t('readMore');
        });
        box.appendChild(btn);
      })(intros[i]);
    }
  }

  /* The trust strip scrolls horizontally on phones; fade its trailing edge
     until the user reaches the end so the overflow reads as "swipe me". */
  function initTrustScrollHint() {
    var row = document.querySelector('.hero-trust-row');
    if (!row || row.dataset.hintBound) return;
    row.dataset.hintBound = '1';
    var sec = row.closest('.hero-trust') || row;
    var update = function () {
      var more = row.scrollWidth - row.scrollLeft - row.clientWidth > 4;
      sec.classList.toggle('has-more', more);
    };
    row.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update);
    update();
    /* Re-check once the page and web fonts settle: at init the row can still
       be wider than its final laid-out width (or vice versa), which would
       leave the fade stuck on or off. */
    window.addEventListener('load', update);
    if (document.fonts && document.fonts.ready && document.fonts.ready.then) {
      document.fonts.ready.then(update).catch(function () {});
    }
  }

  function initStaticPage() {
    var page = $('.pdp-page');
    if (!page) return false;
    var id = parseInt(page.dataset.productId, 10);
    var p = findProduct(id);
    if (!p) return false;
    modal = { productId: id, variantIndex: 0, sizeIndex: 0, qty: 1, imageIndex: 0 };
    trackRecentViewed(p);

    $$('.pdp-thumb').forEach(function (b) {
      b.addEventListener('click', function () {
        selectStaticImage(parseInt(b.dataset.imageIndex, 10), p);
      });
    });
    $$('#pdpDots .pdp-dot').forEach(function (d) {
      d.addEventListener('click', function () {
        selectStaticImage(parseInt(d.dataset.dotIndex, 10), p);
      });
    });
    var track = $('#pdpImgTrack');
    var slideImgs = getStaticSlideImgs();
    var slideCount = slideImgs.length || (p.images ? p.images.length : 0);

    function openStaticZoom() {
      resetAllInlineZooms();
      openImageZoom(p, modal.imageIndex, function (idx) {
        selectStaticImage(idx, p, true);
      }, getStaticZoomList(p));
    }

    if (track && slideImgs.length) {
      var scrollRaf = null;
      var settleTimer = null;
      var lastLeft = 0;

      function syncFromScroll() {
        scrollRaf = null;
        var w = track.clientWidth;
        if (!w) return;
        var cur = Math.round(track.scrollLeft / w);
        cur = Math.max(0, Math.min(slideImgs.length - 1, cur));
        if (staticGallery.targetIdx !== null) {
          if (Math.abs(track.scrollLeft - staticGallery.targetIdx * w) <= 3) {
            staticGallery.targetIdx = null;
            clearTimeout(staticGallery.lockTimer);
          } else {
            return;
          }
        }
        if (cur !== modal.imageIndex) syncStaticGalleryUI(cur, slideImgs.length);
      }

      track.addEventListener('scroll', function () {
        if (Math.abs(track.scrollLeft - lastLeft) > 3) {
          staticGallery.lastScrollAt = Date.now();
          lastLeft = track.scrollLeft;
        }
        if (!scrollRaf) {
          if (typeof window.requestAnimationFrame === 'function') {
            scrollRaf = window.requestAnimationFrame(syncFromScroll);
          } else {
            syncFromScroll();
          }
        }
        clearTimeout(settleTimer);
        settleTimer = setTimeout(function () {
          staticGallery.targetIdx = null;
          syncFromScroll();
        }, 140);
      }, { passive: true });

      if ('onscrollend' in window) {
        track.addEventListener('scrollend', function () {
          staticGallery.targetIdx = null;
          clearTimeout(staticGallery.lockTimer);
          syncFromScroll();
        }, { passive: true });
      }

      /* Desktop mouse drag-to-swipe (smooth 1:1 tracking + snap on release). */
      var md = { active: false, moved: false, sx: 0, startLeft: 0, t0: 0 };
      track.addEventListener('mousedown', function (e) {
        if (e.button !== 0 || slideImgs.length <= 1 || track.classList.contains('is-inline-zoomed')) return;
        md.active = true; md.moved = false; md.sx = e.clientX;
        md.startLeft = track.scrollLeft; md.t0 = Date.now();
        staticGallery.targetIdx = null;
        track.classList.add('is-dragging');
      });
      window.addEventListener('mousemove', function (e) {
        if (!md.active) return;
        var dx = e.clientX - md.sx;
        if (Math.abs(dx) > 5) md.moved = true;
        if (md.moved) track.scrollLeft = md.startLeft - dx;
      });
      window.addEventListener('mouseup', function (e) {
        if (!md.active) return;
        md.active = false;
        track.classList.remove('is-dragging');
        if (!md.moved) return;
        staticGallery.lastScrollAt = Date.now();
        var w = track.clientWidth || 1;
        var dx = e.clientX - md.sx;
        var dt = Math.max(1, Date.now() - md.t0);
        var vel = Math.abs(dx) / dt;
        var base = Math.round(md.startLeft / w);
        var next = Math.round(track.scrollLeft / w);
        if (next === base && (Math.abs(dx) > w * 0.14 || (Math.abs(dx) > 20 && vel > 0.3))) {
          next = base + (dx < 0 ? 1 : -1);
        }
        next = Math.max(0, Math.min(slideImgs.length - 1, next));
        selectStaticImage(next, p);
      });

      /* Keep current slide aligned on viewport resize / phone rotation. */
      var resizeTimer = null;
      window.addEventListener('resize', function () {
        clearTimeout(resizeTimer);
        resizeTimer = setTimeout(function () {
          var w = track.clientWidth;
          if (w > 0) track.scrollLeft = modal.imageIndex * w;
        }, 80);
      });

      /* Keyboard Left / Right arrow support on focused carousel. */
      track.addEventListener('keydown', function (e) {
        if (slideImgs.length <= 1) return;
        if (e.key === 'ArrowRight' && modal.imageIndex < slideImgs.length - 1) {
          e.preventDefault(); selectStaticImage(modal.imageIndex + 1, p);
        } else if (e.key === 'ArrowLeft' && modal.imageIndex > 0) {
          e.preventDefault(); selectStaticImage(modal.imageIndex - 1, p);
        }
      });

      /* Prev / Next arrow pills on desktop. */
      var prevNav = $('#pdpSlidePrev'), nextNav = $('#pdpSlideNext');
      if (prevNav) prevNav.addEventListener('click', function () {
        if (modal.imageIndex > 0) selectStaticImage(modal.imageIndex - 1, p);
      });
      if (nextNav) nextNav.addEventListener('click', function () {
        if (modal.imageIndex < slideImgs.length - 1) selectStaticImage(modal.imageIndex + 1, p);
      });

      /* Direct 2-finger pinch-to-zoom (1x-2.5x), tap-to-zoom lightbox & zero-width swipe fallback. */
      var pdpStage = track.closest('.pdp-img-stage') || track.parentElement;
      slideImgs.forEach(function (im) {
        bindInlinePinchZoom(im, pdpStage, track);
        var tStartX = null, tStartY = null, tMoved = false;
        im.addEventListener('touchstart', function (e) {
          if ((e.touches && e.touches.length >= 2) || im.dataset.inlineZoomed === '1') {
            tStartX = null; tStartY = null; tMoved = true;
            return;
          }
          var t = (e.touches && e.touches[0]) || (e.changedTouches && e.changedTouches[0]);
          if (!t) return;
          tStartX = t.clientX; tStartY = t.clientY; tMoved = false;
        }, { passive: true });
        im.addEventListener('touchmove', function (e) {
          if ((e.touches && e.touches.length >= 2) || im.dataset.inlineZoomed === '1') {
            tStartX = null; tStartY = null; tMoved = true;
            return;
          }
          if (tStartX === null) return;
          var t = e.touches && e.touches[0];
          if (t && (Math.abs(t.clientX - tStartX) > 10 || Math.abs(t.clientY - tStartY) > 10)) tMoved = true;
        }, { passive: true });
        im.addEventListener('touchend', function (e) {
          if (tStartX === null) return;
          var t = e.changedTouches && e.changedTouches[0];
          var dx = t ? (t.clientX - tStartX) : 0;
          var dy = t ? (t.clientY - tStartY) : 0;
          tStartX = null; tStartY = null;
          if (Math.abs(dx) > 10 || Math.abs(dy) > 10) tMoved = true;
          /* Only synthesize step when native scroll-snap has no scrollable width (e.g. jsdom). */
          if (track.scrollWidth <= track.clientWidth + 2 && slideCount > 1 &&
              Math.abs(dx) > 36 && Math.abs(dx) > Math.abs(dy) * 1.2) {
            im.dataset.swipedAt = String(Date.now());
            selectStaticImage((modal.imageIndex + (dx < 0 ? 1 : -1) + slideCount) % slideCount, p);
          }
        }, { passive: true });
        im.addEventListener('click', function () {
          var sw = parseInt(im.dataset.swipedAt || '0', 10);
          var pn = parseInt(im.dataset.pinchedAt || '0', 10);
          if (im.dataset.inlineZoomed === '1') { resetAllInlineZooms(); return; }
          if (tMoved || Date.now() - sw < 350 || Date.now() - pn < 380 || Date.now() - staticGallery.lastScrollAt < 320) {
            tMoved = false;
            return;
          }
          openStaticZoom();
        });
      });

      syncStaticGalleryUI(0, slideImgs.length);
    } else {
      bindImageSwipe($('#pdpMainImg'), function () { return p.images.length; }, function (step, count) {
        selectStaticImage((modal.imageIndex + step + count) % count, p);
      });
      var mainImgEl = $('#pdpMainImg');
      if (mainImgEl) {
        mainImgEl.addEventListener('click', function () {
          var sw = parseInt(mainImgEl.dataset.swipedAt || '0', 10);
          if (Date.now() - sw < 350) return;
          openStaticZoom();
        });
      }
    }
    var zoomBtn = $('[data-action="open-zoom"]');
    if (zoomBtn) {
      zoomBtn.addEventListener('click', function (e) {
        e.preventDefault();
        openStaticZoom();
      });
    }
    $$('#sizePills .variant-pill').forEach(function (b) {
      b.addEventListener('click', function () {
        modal.sizeIndex = parseInt(b.dataset.sizeIndex, 10);
        markSelected('#sizePills', modal.sizeIndex);
      });
    });
    $$('#variantPills .variant-pill').forEach(function (b) {
      b.addEventListener('click', function () {
        modal.variantIndex = parseInt(b.dataset.variantIndex, 10);
        markSelected('#variantPills', modal.variantIndex);
        var now = variantPrice(p, modal.variantIndex), was = variantOldPrice(p, modal.variantIndex);
        $('#pdpPriceCurrent').textContent = money(now);
        var oldEl = $('.pdp-price-old');
        if (oldEl) { oldEl.textContent = was > now ? money(was) : ''; oldEl.style.display = was > now ? '' : 'none'; }
        var save = $('.pdp-save');
        var pct = was > now ? Math.round(((was - now) / was) * 100) : 0;
        if (save) {
          save.textContent = was > now ? 'Save ' + money(was - now) + (pct > 0 ? ' (' + pct + '%)' : '') : '';
          save.style.display = was > now ? '' : 'none';
        }
        var mPrice = $('#pdpMobilePrice');
        if (mPrice) mPrice.textContent = money(now);
        var mOld = $('#pdpMobileOld');
        if (mOld) { mOld.textContent = was > now ? money(was) : ''; mOld.style.display = was > now ? '' : 'none'; }
      });
    });
    var shareBtn = $('[data-action="share-product"]');
    if (shareBtn) {
      shareBtn.addEventListener('click', function () {
        var shareUrl = location.href;
        if (navigator.share) {
          navigator.share({ title: p.title.en, text: p.title.en + ' — ' + money(variantPrice(p, modal.variantIndex)), url: shareUrl }).catch(function () {});
        } else {
          copyText(shareUrl);
        }
      });
    }
    $$('[data-action="buy-now"]').forEach(function (buyNow) {
      buyNow.addEventListener('click', function (e) {
        e.preventDefault();
        addToCart(id, modal.variantIndex, parseInt($('#qtyDisplay').textContent, 10) || 1, modal.sizeIndex);
        openCheckoutModal();
      });
    });
    return true;
  }

  function bindActions() {
    document.addEventListener('click', function (e) {
      var tip = $('#taxTooltip');
      if (tip && !tip.hidden && !e.target.closest('.chk-tax-label')) {
        tip.hidden = true;
        var tipBtn = $('.chk-info-dot');
        if (tipBtn) tipBtn.setAttribute('aria-expanded', 'false');
      }
      var trigger = e.target.closest('[data-action]');
      if (!trigger) return;
      if (trigger.dataset.action === 'jump-review') {
        e.preventDefault();
        openReviewForm(true);
        return;
      }
      if (trigger.dataset.action === 'jump-qa') {
        e.preventDefault();
        openQaForm(true);
        return;
      }
      var a = trigger.dataset.action;
      if (a === 'open-cart') { e.preventDefault(); toggleCartDrawer(true); }
      else if (a === 'close-cart') { e.preventDefault(); toggleCartDrawer(false); }
      else if (a === 'open-search') { e.preventDefault(); openOverlay($('#searchPanel')); }
      else if (a === 'open-categories') { e.preventDefault(); openOverlay($('#categorySheet')); }
      else if (a === 'close-nav-sheet') { e.preventDefault(); closeOverlay(trigger.closest('.nav-sheet')); }
      else if (a === 'nav-home') { if (isHomePage()) { e.preventDefault(); goHomeTop(); } }
      else if (a === 'open-sidebar') { e.preventDefault(); toggleSidebar(true); }
      else if (a === 'close-sidebar') { e.preventDefault(); toggleSidebar(false); }
      else if (a === 'toggle-lang') { e.preventDefault(); applyLanguage(lang === 'ur' ? 'en' : 'ur'); }
      else if (a === 'deals-view-all') {
        e.preventDefault();
        var grid = $('#productGrid');
        if (grid && grid.scrollIntoView) grid.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
      else if (a === 'qty-inc') { e.preventDefault(); changeQty(1); }
      else if (a === 'qty-dec') { e.preventDefault(); changeQty(-1); }
      else if (a === 'close-pdp') { e.preventDefault(); closeOverlay($('#pdpModal')); }
      else if (a === 'add-from-modal') { e.preventDefault(); addFromModal(); }
      else if (a === 'buy-from-modal') { e.preventDefault(); buyFromModal(); }
      else if (a === 'ask-whatsapp') {
        e.preventDefault();
        var pid = parseInt(trigger.dataset.productId, 10) || modal.productId;
        var ap = findProduct(pid);
        if (!ap) return;
        var num = (CFG.contact && CFG.contact.whatsapp) || '923396202062';
        var msg = 'Assalam o Alaikum! Is ' + ap.title.en + ' (SKU ' + ap.sku + ') available?';
        window.open('https://wa.me/' + num + '?text=' + encodeURIComponent(msg), '_blank', 'noopener');
      }
      else if (a === 'quick-view') {
        e.preventDefault();
        var pid = parseInt(trigger.dataset.productId, 10);
        if (pid) openProductModal(pid);
      }
      else if (a === 'add-from-page') {
        e.preventDefault();
        addToCart(modal.productId, modal.variantIndex, parseInt(($('#qtyDisplay') || {}).textContent, 10) || 1, modal.sizeIndex);
        toggleCartDrawer(true);
      }
      else if (a === 'filter-ecoflow') {
        e.preventDefault();
        filterCategory('EcoFlow');
        var main = $('#main');
        if (main && main.scrollIntoView) main.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
      else if (a === 'open-checkout') { e.preventDefault(); openCheckoutModal(); }
      else if (a === 'close-checkout') { e.preventDefault(); closeCheckoutModal(); }
      else if (a === 'scroll-top') { e.preventDefault(); window.scrollTo({ top: 0, behavior: 'smooth' }); }
    });

    var search = $('#searchInput');
    if (search) search.addEventListener('input', onSearchInput);

    var langBtn = $('#langToggle');
    if (langBtn) langBtn.addEventListener('click', function () { applyLanguage(lang === 'ur' ? 'en' : 'ur'); });

    var overlay = $('#cartOverlay');
    if (overlay) overlay.addEventListener('click', function () { toggleCartDrawer(false); });

    var sbOverlay = $('#sidebarOverlay');
    if (sbOverlay) sbOverlay.addEventListener('click', function () { toggleSidebar(false); });

    /* Close a modal when the backdrop itself is clicked. */
    $$('.pdp-overlay, .modal-overlay, .nav-sheet').forEach(function (o) {
      o.addEventListener('mousedown', function (e) { if (e.target === o) closeOverlay(o); });
    });

    /* Gentle inline validation: never hijack focus on blur, and clear errors immediately while typing. */
    ['custName', 'custPhone', 'custCity', 'custAddress'].forEach(function (id) {
      var input = $('#' + id);
      if (!input) return;
      var checkMsg = function (val) {
        if (id === 'custPhone') return isValidPhone(val) ? '' : t('errPhone');
        var minLen = id === 'custAddress' ? 10 : (id === 'custCity' ? 2 : 3);
        return val.trim().length >= minLen ? '' : t(id === 'custName' ? 'errName' : id === 'custCity' ? 'errCity' : 'errAddress');
      };
      input.addEventListener('blur', function () {
        var group = input.closest('.form-group');
        var wasInvalid = !!(group && group.classList.contains('invalid'));
        if (input.value.trim().length > 0 || wasInvalid) {
          setFieldError(id, checkMsg(input.value), false);
        }
        if (id === 'custCity') autoDetectRegionFromCity(input.value);
      });
      input.addEventListener('input', function () {
        var group = input.closest('.form-group');
        if (group && group.classList.contains('invalid') && !checkMsg(input.value)) {
          setFieldError(id, '', false);
        }
        if (id === 'custCity') autoDetectRegionFromCity(input.value);
      });
    });

    var form = $('#orderForm');
    if (form) form.addEventListener('submit', submitOrder);

    var scrollBtn = $('#backToTop');
    var siteHeader = $('header.site-header') || $('header');
    if (scrollBtn || siteHeader) {
      var lastBtn = null, lastHdr = null;
      var onScroll = function () {
        var y = window.scrollY || window.pageYOffset || 0;
        var showBtn = y > 400;
        var isHdr = y > 10;
        if (scrollBtn && showBtn !== lastBtn) { scrollBtn.classList.toggle('visible', showBtn); lastBtn = showBtn; }
        if (siteHeader && isHdr !== lastHdr) { siteHeader.classList.toggle('is-scrolled', isHdr); lastHdr = isHdr; }
      };
      onScroll();
      window.addEventListener('scroll', onScroll, { passive: true });
    }
  }

  /* =========================================================================
   * SEAMLESS 3D ROLLING DRUM SCROLL, CART FEEDBACK & WEB AUDIO SOUND ENGINE
   * - Zero blur, zero opacity fade: every product stays razor-sharp (opacity 1).
   * - Frame-rate-independent exponential smoothing (60/90/120Hz silky glide).
   * - Per-card interpolated hover straightening (never snaps on mouseover/out).
   * - Built-in Web Audio "iOS Wheel" detent + tap pop + Add-to-Cart chime with
   *   a clean header mute button (auto-unlocks on first user gesture).
   * ========================================================================= */
  var SOUND_KEY = 'hrl_sound';
  var soundEnabled = true;
  try {
    var savedSound = localStorage.getItem(SOUND_KEY);
    if (savedSound === '0') soundEnabled = false;
  } catch (e) {}

  var audioCtx = null;
  var noiseBuf = null;
  var audioUnlocked = false;
  var lastTickAt = 0;
  var soundBtnEl = null;
  var soundTickTimer = null;
  var cartPulseTimer = null;
  var lastPointerXY = null;

  var SVG_SOUND_ON = '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/></svg>';
  var SVG_SOUND_OFF = '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/></svg>';

  function nowMs() {
    return (typeof window.performance !== 'undefined' && typeof window.performance.now === 'function')
      ? window.performance.now()
      : Date.now();
  }

  function isReducedMotion() {
    try {
      return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    } catch (e) { return false; }
  }

  function syncSoundButton() {
    if (!soundBtnEl) return;
    var hasAC = !!(window.AudioContext || window.webkitAudioContext);
    var isRunning = !!(audioCtx && audioCtx.state === 'running');
    var isPending = soundEnabled && hasAC && !isRunning;
    soundBtnEl.classList.toggle('is-muted', !soundEnabled);
    soundBtnEl.classList.toggle('is-pending', isPending);
    soundBtnEl.setAttribute('aria-pressed', soundEnabled ? 'true' : 'false');
    soundBtnEl.setAttribute('aria-label', !soundEnabled
      ? 'Enable scroll sound'
      : (isPending ? 'Tap to activate scroll sound' : 'Mute scroll sound'));
    soundBtnEl.setAttribute('title', !soundEnabled
      ? 'Scroll sound: Off (click to enable)'
      : (isPending ? 'Scroll sound: Ready (tap once to activate)' : 'Scroll sound: On (click to mute)'));
    soundBtnEl.innerHTML = soundEnabled ? SVG_SOUND_ON : SVG_SOUND_OFF;
  }

  function flashSoundButton() {
    if (!soundBtnEl || !soundEnabled) return;
    soundBtnEl.classList.add('is-ticking');
    if (soundTickTimer) clearTimeout(soundTickTimer);
    soundTickTimer = setTimeout(function () {
      if (soundBtnEl) soundBtnEl.classList.remove('is-ticking');
    }, 120);
  }

  function warmUpAudioHardware(ctx) {
    try {
      var silent = ctx.createBuffer(1, 1, ctx.sampleRate);
      var s = ctx.createBufferSource();
      s.buffer = silent;
      s.connect(ctx.destination);
      if (typeof s.start === 'function') s.start(0);
    } catch (e) {}
  }

  function ensureAudio() {
    if (!audioCtx) {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      try {
        audioCtx = new AC();
        var len = Math.floor(audioCtx.sampleRate * 0.036);
        noiseBuf = audioCtx.createBuffer(1, len, audioCtx.sampleRate);
        var data = noiseBuf.getChannelData(0);
        for (var i = 0; i < len; i++) {
          data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len * 0.24));
        }
        if ('onstatechange' in audioCtx) {
          audioCtx.onstatechange = function () {
            audioUnlocked = !!(audioCtx && audioCtx.state === 'running');
            syncSoundButton();
          };
        }
      } catch (e) {
        audioCtx = null;
        return null;
      }
    }
    if (audioCtx.state === 'running') {
      if (!audioUnlocked) { audioUnlocked = true; syncSoundButton(); }
    } else {
      audioUnlocked = false;
    }
    return audioCtx;
  }

  function unlockAudio(playConfirm) {
    var ctx = ensureAudio();
    if (!ctx) return;
    if (ctx.state !== 'running' && typeof ctx.resume === 'function') {
      try {
        var p = ctx.resume();
        warmUpAudioHardware(ctx);
        if (p && typeof p.then === 'function') {
          p.then(function () {
            audioUnlocked = (ctx.state === 'running');
            syncSoundButton();
            if (playConfirm && soundEnabled && audioUnlocked) playWheelDetent(1, 0.85, true);
          }, function () {});
        } else if (ctx.state === 'running') {
          audioUnlocked = true;
          syncSoundButton();
          if (playConfirm && soundEnabled) playWheelDetent(1, 0.85, true);
        }
      } catch (e) {}
    } else if (ctx.state === 'running') {
      audioUnlocked = true;
      syncSoundButton();
      if (playConfirm && soundEnabled) playWheelDetent(1, 0.85, true);
    }
  }

  function playWheelDetent(dir, velocityNorm, force) {
    if (!soundEnabled) return;
    var ts = nowMs();
    if (!force && ts - lastTickAt < 42) return;
    var ctx = ensureAudio();
    if (!ctx) return;
    if (ctx.state !== 'running') {
      try { if (typeof ctx.resume === 'function') ctx.resume(); } catch (e) {}
      if (ctx.state !== 'running') { syncSoundButton(); return; }
      audioUnlocked = true;
      syncSoundButton();
    }
    lastTickAt = ts;
    flashSoundButton();

    try {
      var t = ctx.currentTime;
      var v = Math.max(0.55, Math.min(1.15, velocityNorm || 0.82));
      var isUp = dir < 0;

      if (noiseBuf) {
        var src = ctx.createBufferSource();
        src.buffer = noiseBuf;
        var bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(isUp ? 2650 : 2150, t);
        bp.Q.setValueAtTime(2.4, t);
        var ng = ctx.createGain();
        ng.gain.setValueAtTime(0.0001, t);
        ng.gain.linearRampToValueAtTime(0.26 * v, t + 0.0014);
        ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.022);
        src.connect(bp); bp.connect(ng); ng.connect(ctx.destination);
        src.start(t); src.stop(t + 0.028);
      }

      var osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(isUp ? 440 : 350, t);
      osc.frequency.exponentialRampToValueAtTime(isUp ? 185 : 145, t + 0.026);
      var og = ctx.createGain();
      og.gain.setValueAtTime(0.0001, t);
      og.gain.linearRampToValueAtTime(0.20 * v, t + 0.0018);
      og.gain.exponentialRampToValueAtTime(0.0001, t + 0.032);
      osc.connect(og); og.connect(ctx.destination);
      osc.start(t); osc.stop(t + 0.036);
    } catch (e) {}
  }

  function playTapPop() {
    if (!soundEnabled || !audioUnlocked) return;
    var ctx = ensureAudio();
    if (!ctx || ctx.state !== 'running') return;
    try {
      var t = ctx.currentTime;
      var o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.setValueAtTime(680, t);
      o.frequency.exponentialRampToValueAtTime(980, t + 0.026);
      var g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.065, t + 0.002);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.042);
      o.connect(g); g.connect(ctx.destination);
      o.start(t); o.stop(t + 0.048);
    } catch (e) {}
  }

  function playCartChord() {
    if (!soundEnabled || !audioUnlocked) return;
    var ctx = ensureAudio();
    if (!ctx || ctx.state !== 'running') return;
    try {
      var notes = [659.25, 987.77];
      for (var i = 0; i < notes.length; i++) {
        var t = ctx.currentTime + i * 0.055;
        var o = ctx.createOscillator();
        o.type = 'sine';
        o.frequency.setValueAtTime(notes[i], t);
        var g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(0.08, t + 0.004);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
        o.connect(g); g.connect(ctx.destination);
        o.start(t); o.stop(t + 0.2);
      }
    } catch (e) {}
  }

  function toggleSound(forceState) {
    soundEnabled = (typeof forceState === 'boolean') ? forceState : !soundEnabled;
    try { localStorage.setItem(SOUND_KEY, soundEnabled ? '1' : '0'); } catch (e) {}
    syncSoundButton();
    if (soundEnabled) unlockAudio(true);
    return soundEnabled;
  }

  function pulseCartButton() {
    var cartBtn = $('.cart-btn-head');
    if (!cartBtn) return;
    cartBtn.classList.remove('cart-pulse');
    void cartBtn.offsetWidth;
    cartBtn.classList.add('cart-pulse');
    if (cartPulseTimer) clearTimeout(cartPulseTimer);
    cartPulseTimer = setTimeout(function () {
      if (cartBtn) cartBtn.classList.remove('cart-pulse');
    }, 480);

    if (lastPointerXY && !isReducedMotion() && typeof window.requestAnimationFrame === 'function') {
      try {
        var rect = cartBtn.getBoundingClientRect();
        if (rect && rect.width > 0) {
          var sx = lastPointerXY.x;
          var sy = lastPointerXY.y;
          var tx = rect.left + rect.width * 0.5;
          var ty = rect.top + rect.height * 0.5;
          if (Math.abs(tx - sx) + Math.abs(ty - sy) > 40) {
            var orb = document.createElement('span');
            orb.className = 'fly-cart-orb';
            orb.setAttribute('aria-hidden', 'true');
            orb.style.left = sx + 'px';
            orb.style.top = sy + 'px';
            orb.style.transform = 'translate3d(0,0,0) scale(1)';
            orb.style.opacity = '0.95';
            document.body.appendChild(orb);
            window.requestAnimationFrame(function () {
              orb.style.transform = 'translate3d(' + (tx - sx).toFixed(1) + 'px,' + (ty - sy).toFixed(1) + 'px,0) scale(0.35)';
              orb.style.opacity = '0';
            });
            setTimeout(function () {
              if (orb.parentNode) orb.parentNode.removeChild(orb);
            }, 560);
          }
        }
      } catch (e) {}
    }
  }

  function spawnDrumRipple(host, cx, cy) {
    if (!host || isReducedMotion()) return;
    var r = host.getBoundingClientRect();
    if (!r || r.width < 12) return;
    var size = Math.max(r.width, r.height) * 1.4;
    var dot = document.createElement('span');
    dot.className = 'drum-ripple';
    dot.setAttribute('aria-hidden', 'true');
    dot.style.width = size + 'px';
    dot.style.height = size + 'px';
    dot.style.left = (cx - r.left) + 'px';
    dot.style.top = (cy - r.top) + 'px';
    host.appendChild(dot);
    setTimeout(function () {
      if (dot.parentNode) dot.parentNode.removeChild(dot);
    }, 520);
  }

  function initSeamlessRollingDrum() {
    var hdr = $('header.site-header') || $('header');
    var progressEl = null;
    if (hdr) {
      progressEl = hdr.querySelector('.scroll-progress-bar');
      if (!progressEl) {
        progressEl = document.createElement('div');
        progressEl.className = 'scroll-progress-bar';
        progressEl.setAttribute('aria-hidden', 'true');
        hdr.appendChild(progressEl);
      }
      var actions = hdr.querySelector('.header-actions');
      if (actions && !$('#soundToggle')) {
        soundBtnEl = document.createElement('button');
        soundBtnEl.id = 'soundToggle';
        soundBtnEl.type = 'button';
        soundBtnEl.className = 'sound-toggle';
        syncSoundButton();
        soundBtnEl.addEventListener('click', function () {
          var hasAC = !!(window.AudioContext || window.webkitAudioContext);
          if (soundEnabled && hasAC && (!audioCtx || audioCtx.state !== 'running')) {
            unlockAudio(true);
            syncSoundButton();
            return;
          }
          toggleSound();
        });
        var langToggle = actions.querySelector('#langToggle');
        if (langToggle) actions.insertBefore(soundBtnEl, langToggle);
        else actions.insertBefore(soundBtnEl, actions.firstChild);
      }
    }

    /* Unlock & automatically re-resume Web Audio across Android Chrome & iOS Safari.
       Mobile Chrome honors touchend/pointerup/click user activations reliably (unlike
       passive drag-scroll alone) and may suspend audioCtx after screen sleep or tab switch. */
    var onUserGesture = function (ev) {
      if (ev && ev.target && ev.target.closest && ev.target.closest('#soundToggle')) return;
      if (soundEnabled && (!audioCtx || audioCtx.state !== 'running')) {
        unlockAudio(false);
      }
    };
    window.addEventListener('pointerdown', onUserGesture, { passive: true });
    window.addEventListener('pointerup', onUserGesture, { passive: true });
    window.addEventListener('touchstart', onUserGesture, { passive: true });
    window.addEventListener('touchend', onUserGesture, { passive: true });
    window.addEventListener('click', onUserGesture, { passive: true });
    window.addEventListener('keydown', onUserGesture, { passive: true });
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden && soundEnabled && audioCtx && audioCtx.state !== 'running') {
        unlockAudio(false);
      }
    });
    window.addEventListener('focus', function () {
      if (soundEnabled && audioCtx && audioCtx.state !== 'running') {
        unlockAudio(false);
      }
    }, { passive: true });

    /* Track pointer coordinates for fly-to-cart orb + subtle tap sound/ripple */
    document.addEventListener('click', function (ev) {
      if (typeof ev.clientX === 'number' && typeof ev.clientY === 'number' && (ev.clientX || ev.clientY)) {
        lastPointerXY = { x: ev.clientX, y: ev.clientY };
      }
      var target = ev.target;
      if (!target || !target.closest) return;
      if (target.closest('#soundToggle')) return;
      var addBtn = target.closest('[data-action="add-from-page"], [data-action="add-from-modal"]');
      if (addBtn) return; /* addToCart plays the chord + pulse */
      var pill = target.closest('.cat-btn, .qc-pill, .variant-pill, .btn-add-cart, .wa-quick');
      if (pill) {
        if (typeof ev.clientX === 'number') spawnDrumRipple(pill, ev.clientX, ev.clientY);
        playTapPop();
      }
    }, { passive: true });

    /* Crisp touch squeeze that yields cleanly when the user scrolls */
    var pressedCard = null;
    var touchOriginY = 0;
    document.addEventListener('touchstart', function (ev) {
      if (!ev.touches || ev.touches.length !== 1) return;
      var pt = ev.touches[0];
      touchOriginY = pt.clientY;
      lastPointerXY = { x: pt.clientX, y: pt.clientY };
      var card = ev.target && ev.target.closest ? ev.target.closest('.product-card, .related-card') : null;
      if (card) {
        pressedCard = card;
        card.classList.add('drum-pressed');
        var btn = ev.target.closest('.btn-add-cart, .wa-quick');
        if (btn) spawnDrumRipple(btn, pt.clientX, pt.clientY);
      }
    }, { passive: true });

    document.addEventListener('touchmove', function (ev) {
      if (!pressedCard || !ev.touches || !ev.touches.length) return;
      if (Math.abs(ev.touches[0].clientY - touchOriginY) > 10) {
        pressedCard.classList.remove('drum-pressed');
        pressedCard = null;
      }
    }, { passive: true });

    var clearPress = function () {
      if (pressedCard) {
        pressedCard.classList.remove('drum-pressed');
        pressedCard = null;
      }
    };
    document.addEventListener('touchend', clearPress, { passive: true });
    document.addEventListener('touchcancel', clearPress, { passive: true });

    if (isReducedMotion()) return;

    var PERSP = 1350;
    var CENTER_SCALE = 1.015;
    var MIN_SCALE = 0.84;
    var MAX_DEG = 8.5;
    var TUCK_PX = 24;
    var LIFT_Y = -7;

    var rows = [];
    var focusedEl = null;
    var activeCenterRowIdx = -1;
    var lastScrollY = window.scrollY || window.pageYOffset || 0;
    var curProg = 0;
    var scrollVel = 0;
    var lastFrameTime = nowMs();
    var rafId = 0;
    var idleTimer = null;
    var layerActive = false;

    function getDocTop(node) {
      var top = 0;
      var cur = node;
      while (cur && cur !== document.body && cur !== document.documentElement) {
        top += cur.offsetTop || 0;
        cur = cur.offsetParent;
      }
      return top;
    }

    function setLayersActive(on) {
      if (layerActive === on) return;
      layerActive = on;
      for (var i = 0; i < rows.length; i++) {
        var row = rows[i];
        var shouldPromote = on && row.inView;
        for (var k = 0; k < row.items.length; k++) {
          row.items[k].el.classList.toggle('drum-active', shouldPromote);
        }
      }
    }

    function computeRowTargets(row, rowIdx, totalRows, vpCenter, radius, maxDeg, tuck, topBias, botBias) {
      var distPx = row.centerY - vpCenter;
      var rawT = Math.max(-1.12, Math.min(1.12, distPx / radius));
      var damp = 1;
      if (rowIdx === 0 && topBias > 0 && row.isProduct) damp = 1 - topBias * 0.68;
      if (rowIdx === totalRows - 1 && botBias > 0) damp = 1 - botBias * 0.68;

      var t = rawT * damp;
      var a = Math.min(1, Math.abs(t));
      var arc = Math.pow(Math.sin(a * Math.PI * 0.5), 1.3);
      var sign = t < 0 ? -1 : 1;

      var mult = row.isProduct ? 1 : 0.64;
      var cScale = row.isProduct ? CENTER_SCALE : 1.0;
      var mScale = 1 - (1 - MIN_SCALE) * mult;
      return {
        distPx: distPx,
        a: a,
        cScale: cScale,
        s: cScale - (cScale - mScale) * arc,
        /* Keep bordered secondary tables/accordions flat (rx=0) so thin lines never shimmer or vanish on mobile */
        rx: row.isProduct ? (-sign * maxDeg * Math.pow(a, 1.15)) : 0,
        ty: (row.isProduct ? LIFT_Y * (1 - arc) : 0) + (-sign * tuck * mult * arc * a)
      };
    }

    function applyCardTransform(el, ty, rx, s) {
      if (Math.abs(rx) < 0.005) {
        el.style.transform = 'translate3d(0,' + ty.toFixed(2) + 'px,0) scale3d(' +
          s.toFixed(4) + ',' + s.toFixed(4) + ',1)';
      } else {
        el.style.transform = 'perspective(' + PERSP + 'px) translate3d(0,' +
          ty.toFixed(2) + 'px,0) rotateX(' + rx.toFixed(3) + 'deg) scale3d(' +
          s.toFixed(4) + ',' + s.toFixed(4) + ',1)';
      }
    }

    function rebuildRows(snap) {
      var prevMap = [];
      for (var p = 0; p < rows.length; p++) {
        for (var q = 0; q < rows[p].items.length; q++) {
          prevMap.push({
            el: rows[p].items[q].el,
            curS: rows[p].curS,
            curRx: rows[p].curRx,
            curTy: rows[p].curTy,
            curFocus: rows[p].items[q].curFocus
          });
        }
      }

      var findPrev = function (node) {
        for (var idx = 0; idx < prevMap.length; idx++) {
          if (prevMap[idx].el === node) return prevMap[idx];
        }
        return null;
      };

      var nextRows = [];
      var allNodes = [];
      var pushGroup = function (selector, isProduct) {
        var list = document.querySelectorAll(selector);
        for (var i = 0; i < list.length; i++) {
          var node = list[i];
          if (!node.offsetHeight || node.offsetParent === null) continue;
          if (!isProduct) node.classList.add('drum-item');
          allNodes.push({
            el: node,
            top: getDocTop(node),
            h: node.offsetHeight,
            isProduct: isProduct
          });
        }
      };

      pushGroup('.product-card', true);
      pushGroup('.related-card', true);
      pushGroup('.review-card, .pdp-review-card, .trust-grid > div', false);
      pushGroup('.pdp-shop-card, .pdp-manual-card, .mppt-compare-section, .pdp-guide, .faq-list details', false);

      allNodes.sort(function (a, b) { return a.top - b.top; });

      for (var i = 0; i < allNodes.length; i++) {
        var item = allNodes[i];
        var prev = findPrev(item.el);
        var entry = { el: item.el, curFocus: prev ? prev.curFocus : 0 };
        var last = nextRows[nextRows.length - 1];
        if (last && last.isProduct === item.isProduct && Math.abs(last.top - item.top) <= 26) {
          last.items.push(entry);
          last.maxH = Math.max(last.maxH, item.h);
          last.centerY = last.top + last.maxH * 0.5;
        } else {
          nextRows.push({
            top: item.top,
            maxH: item.h,
            centerY: item.top + item.h * 0.5,
            isProduct: item.isProduct,
            items: [entry],
            inView: false,
            seeded: !!prev && !snap,
            curS: prev && !snap ? prev.curS : 1,
            curRx: prev && !snap ? prev.curRx : 0,
            curTy: prev && !snap ? prev.curTy : 0
          });
        }
      }
      rows = nextRows;

      if (snap) {
        var y = window.scrollY || window.pageYOffset || 0;
        var vh = window.innerHeight || 800;
        var docH = Math.max(document.documentElement.scrollHeight || 0, document.body.scrollHeight || 0);
        var maxScroll = Math.max(1, docH - vh);
        var isMobile = (window.innerWidth || 1024) <= 760;
        var maxDeg = isMobile ? MAX_DEG * 0.82 : MAX_DEG;
        var tuck = isMobile ? TUCK_PX * 0.80 : TUCK_PX;
        var vpCenter = y + vh * 0.50;
        var radius = vh * (isMobile ? 0.52 : 0.56);
        var topBias = Math.max(0, 1 - y / 140);
        var botBias = Math.max(0, 1 - (maxScroll - y) / 140);
        curProg = Math.max(0, Math.min(1, y / maxScroll));
        if (progressEl) progressEl.style.transform = 'scaleX(' + curProg.toFixed(4) + ')';

        for (var r = 0; r < rows.length; r++) {
          var rw = rows[r];
          var tg = computeRowTargets(rw, r, rows.length, vpCenter, radius, maxDeg, tuck, topBias, botBias);
          rw.curS = tg.s;
          rw.curRx = tg.rx;
          rw.curTy = tg.ty;
          rw.seeded = true;
          rw.inView = Math.abs(tg.distPx) <= vh * 1.45;
          if (rw.inView) {
            for (var c = 0; c < rw.items.length; c++) {
              applyCardTransform(rw.items[c].el, rw.curTy, rw.curRx, rw.curS);
              if (rw.isProduct) rw.items[c].el.classList.toggle('drum-center', tg.a < 0.28);
            }
          }
        }
      }
      scheduleTick();
    }

    function updateDrumFrame(ts) {
      rafId = 0;
      var dtSec = Math.max(0.004, Math.min(0.045, (ts - lastFrameTime) / 1000));
      lastFrameTime = ts;

      /* Smooth frame-rate-independent exponential damping (identical feel on 60/90/120/144Hz) */
      var rowLerp = 1 - Math.exp(-11.5 * dtSec);
      var focusLerp = 1 - Math.exp(-14.0 * dtSec);
      var progLerp = 1 - Math.exp(-16.0 * dtSec);

      var y = window.scrollY || window.pageYOffset || 0;
      var vh = window.innerHeight || 800;
      var docH = Math.max(document.documentElement.scrollHeight || 0, document.body.scrollHeight || 0);
      var maxScroll = Math.max(1, docH - vh);

      var targetProg = Math.max(0, Math.min(1, y / maxScroll));
      curProg += (targetProg - curProg) * progLerp;
      var needsMore = Math.abs(targetProg - curProg) > 0.0005;
      if (progressEl) {
        progressEl.style.transform = 'scaleX(' + curProg.toFixed(4) + ')';
      }

      var dy = y - lastScrollY;
      scrollVel = scrollVel * 0.74 + Math.abs(dy) * 0.26;
      lastScrollY = y;

      var isMobile = (window.innerWidth || 1024) <= 760;
      var maxDeg = isMobile ? MAX_DEG * 0.82 : MAX_DEG;
      var tuck = isMobile ? TUCK_PX * 0.80 : TUCK_PX;
      var vpCenter = y + vh * 0.50;
      var radius = vh * (isMobile ? 0.52 : 0.56);
      var topBias = Math.max(0, 1 - y / 140);
      var botBias = Math.max(0, 1 - (maxScroll - y) / 140);

      var bestIdx = -1;
      var bestDist = Infinity;

      for (var i = 0; i < rows.length; i++) {
        var row = rows[i];
        var distPx = row.centerY - vpCenter;
        var absDist = Math.abs(distPx);
        var inView = absDist <= vh * 1.45;

        if (!inView) {
          if (row.inView) {
            row.inView = false;
            var edgeTg = computeRowTargets(row, i, rows.length, vpCenter, radius, maxDeg, tuck, topBias, botBias);
            row.curS = edgeTg.s;
            row.curRx = edgeTg.rx;
            row.curTy = edgeTg.ty;
            for (var off = 0; off < row.items.length; off++) {
              row.items[off].curFocus = 0;
              row.items[off].el.classList.remove('drum-active', 'drum-center');
              applyCardTransform(row.items[off].el, row.curTy, row.curRx, row.curS);
            }
          }
          continue;
        }

        if (!row.inView) {
          row.inView = true;
          if (!row.seeded) {
            var seedTg = computeRowTargets(row, i, rows.length, vpCenter, radius, maxDeg, tuck, topBias, botBias);
            row.curS = seedTg.s;
            row.curRx = seedTg.rx;
            row.curTy = seedTg.ty;
            row.seeded = true;
          }
        }

        if (absDist < bestDist && absDist < vh * 0.42) {
          bestDist = absDist;
          bestIdx = i;
        }

        var tg = computeRowTargets(row, i, rows.length, vpCenter, radius, maxDeg, tuck, topBias, botBias);
        row.curS += (tg.s - row.curS) * rowLerp;
        row.curRx += (tg.rx - row.curRx) * rowLerp;
        row.curTy += (tg.ty - row.curTy) * rowLerp;

        if (Math.abs(tg.s - row.curS) > 0.0004 ||
            Math.abs(tg.rx - row.curRx) > 0.025 ||
            Math.abs(tg.ty - row.curTy) > 0.04) {
          needsMore = true;
        }

        var isCenterRow = tg.a < 0.28;
        var focusTy = LIFT_Y - 3;
        var focusS = tg.cScale + 0.014;

        for (var k = 0; k < row.items.length; k++) {
          var item = row.items[k];
          var elNode = item.el;
          if (layerActive) elNode.classList.add('drum-active');
          var targetFocus = (elNode === focusedEl) ? 1 : 0;
          if (Math.abs(targetFocus - item.curFocus) > 0.002) {
            item.curFocus += (targetFocus - item.curFocus) * focusLerp;
            needsMore = true;
          } else {
            item.curFocus = targetFocus;
          }

          var f = item.curFocus;
          var outTy = f > 0 ? row.curTy + (focusTy - row.curTy) * f : row.curTy;
          var outRx = f > 0 ? row.curRx * (1 - f) : row.curRx;
          var outS = f > 0 ? row.curS + (focusS - row.curS) * f : row.curS;
          applyCardTransform(elNode, outTy, outRx, outS);

          if (row.isProduct) {
            elNode.classList.toggle('drum-center', isCenterRow);
          }
        }
      }

      if (bestIdx !== -1 && bestIdx !== activeCenterRowIdx) {
        var prevIdx = activeCenterRowIdx;
        activeCenterRowIdx = bestIdx;
        if (prevIdx !== -1) {
          var rowDelta = Math.abs(bestIdx - prevIdx);
          var stepDir = bestIdx > prevIdx ? 1 : -1;
          var velNorm = 0.62 + Math.min(0.5, scrollVel / 60);
          playWheelDetent(stepDir, velNorm, false);
          if (rowDelta >= 2) {
            (function (sd, vn) {
              setTimeout(function () { playWheelDetent(sd, Math.max(0.52, vn * 0.84), false); }, 46);
            })(stepDir, velNorm);
          }
          var cRow = rows[bestIdx];
          if (cRow && cRow.isProduct) {
            for (var j = 0; j < cRow.items.length; j++) {
              (function (cardEl) {
                if (cardEl.classList.contains('drum-center-flash')) return;
                cardEl.classList.add('drum-center-flash');
                setTimeout(function () { cardEl.classList.remove('drum-center-flash'); }, 680);
              })(cRow.items[j].el);
            }
          }
        }
      }

      if (needsMore && typeof window.requestAnimationFrame === 'function') {
        rafId = window.requestAnimationFrame(updateDrumFrame);
      } else {
        if (idleTimer) clearTimeout(idleTimer);
        idleTimer = setTimeout(function () { setLayersActive(false); }, 300);
      }
    }

    function scheduleTick() {
      if (idleTimer) { clearTimeout(idleTimer); idleTimer = null; }
      setLayersActive(true);
      if (!rafId && typeof window.requestAnimationFrame === 'function') {
        lastFrameTime = nowMs();
        rafId = window.requestAnimationFrame(updateDrumFrame);
      }
    }

    window.addEventListener('scroll', scheduleTick, { passive: true });

    var resizeTimer = null;
    var scheduleRebuild = function () {
      if (resizeTimer) clearTimeout(resizeTimer);
      resizeTimer = setTimeout(function () { rebuildRows(false); }, 140);
    };
    window.addEventListener('resize', scheduleRebuild, { passive: true });

    if (typeof window.ResizeObserver === 'function' && document.body) {
      var lastBodyH = document.body.scrollHeight || 0;
      try {
        new window.ResizeObserver(function () {
          var curH = document.body.scrollHeight || 0;
          if (Math.abs(curH - lastBodyH) > 24) {
            lastBodyH = curH;
            scheduleRebuild();
          }
        }).observe(document.body);
      } catch (e) {}
    }

    var grid = $('#productGrid');
    if (grid) {
      if (typeof window.MutationObserver === 'function') {
        new window.MutationObserver(function () {
          activeCenterRowIdx = -1;
          setTimeout(function () { rebuildRows(true); }, 25);
        }).observe(grid, { childList: true });
      }
      grid.addEventListener('load', function (ev) {
        if (ev && ev.target && ev.target.tagName === 'IMG') scheduleRebuild();
      }, true);
    }

    document.addEventListener('mouseover', function (ev) {
      var card = ev.target && ev.target.closest ? ev.target.closest('.product-card, .related-card') : null;
      if (card && card !== focusedEl) {
        if (focusedEl) focusedEl.classList.remove('drum-focus');
        focusedEl = card;
        focusedEl.classList.add('drum-focus');
        scheduleTick();
      }
    }, { passive: true });

    document.addEventListener('mouseout', function (ev) {
      var card = ev.target && ev.target.closest ? ev.target.closest('.product-card, .related-card') : null;
      if (card && card === focusedEl && (!ev.relatedTarget || !card.contains(ev.relatedTarget))) {
        focusedEl.classList.remove('drum-focus');
        focusedEl = null;
        scheduleTick();
      }
    }, { passive: true });

    rebuildRows(true);
    setTimeout(function () { rebuildRows(false); }, 220);
    window.addEventListener('load', function () { rebuildRows(false); }, { once: true });
    window.addEventListener('pageshow', function (ev) {
      clearPress();
      if (focusedEl) { focusedEl.classList.remove('drum-focus'); focusedEl = null; }
      if (ev && ev.persisted) rebuildRows(true);
    }, { passive: true });
  }

  function init() {
    /* Resolve deep-link category hash (e.g. /#Inverters) BEFORE the single initial render pass. */
    var hash = (location.hash || '').replace('#', '');
    if (hash && CATEGORIES.some(function (c) { return c.id === hash; })) currentCategory = hash;

    var langBtn = $('#langToggle');
    if (langBtn) langBtn.hidden = !(CFG.ui && CFG.ui.enableLanguageToggle);

    ensureCartAndCheckout();
    ensureSidebar();
    ensureMobileNav();
    initSort();
    renderWhatsappLinks(); renderPhoneLinks();
    updateCartUI();
    bindActions();
    if ($('#pdpModal')) {
      var modalImg = $('#pdpMainImg');
      var modalStage = modalImg ? (modalImg.closest('.pdp-img-stage') || modalImg.parentElement) : null;
      bindInlinePinchZoom(modalImg, modalStage, null);
      bindImageSwipe(modalImg, function () {
        var p = findProduct(modal.productId);
        return p ? p.images.length : 0;
      }, function (step, count) {
        selectImage((modal.imageIndex + step + count) % count, step);
      });
    }
    initStaticPage();
    initCatalogIntro();
    initTrustScrollHint();
    initCommunityControls();
    /* Single unified render pass (avoids rebuilding all 36 cards & 8 sections twice on boot). */
    applyLanguage(lang);
    handleCommunityHash();
    window.addEventListener('hashchange', handleCommunityHash);
    try {
      initSeamlessRollingDrum();
    } catch (drumErr) {
      /* Progressive 3-D flourish, not a requirement: if anything in the drum
         path fails on a specific device/browser pairing, the rest of the
         store (grid, cart, checkout, sound toggle) must still boot. */
      if (window.console && console.warn) console.warn('Rolling-drum init failed; continuing without it.', drumErr);
    }
    flushOrderQueue();
    initAnalytics();
  }

  /* Expose a small, deliberate API. Used by the browser console for debugging
     and by tests/store.test.mjs. It is NOT required for the UI (all UI wiring
     goes through data-action attributes and event listeners). */
  window.HRL = {
    openProductModal: openProductModal, selectVariant: selectVariant, selectSize: selectSize, changeQty: changeQty,
    addFromModal: addFromModal, addToCart: addToCart, onSearchInput: onSearchInput,
    filterCategory: filterCategory, submitOrder: submitOrder,
    openCheckoutModal: openCheckoutModal, closeCheckoutModal: closeCheckoutModal,
    openReviewForm: openReviewForm, openQaForm: openQaForm,
    openImageZoom: openImageZoom, setImageZoom: setImageZoom,
    getImageZoomState: function () { return { index: zoomState.index, scale: zoomState.scale, min: ZOOM_MIN, max: ZOOM_MAX }; },
    toggleSound: toggleSound, isSoundEnabled: function () { return soundEnabled; },
    toggleCartDrawer: toggleCartDrawer, toggleSidebar: toggleSidebar, saveCart: saveCart, updateCartUI: updateCartUI,
    getCart: function () { return cart; }, setCart: function (c) { cart = c; },
    money: money, normalizePhone: normalizePhone, isValidPhone: isValidPhone,
    computeOrderFinancials: computeOrderFinancials,
    isFullAdvanceProduct: isFullAdvanceProduct, isHeavyCargoProduct: isHeavyCargoProduct,
    honestDiscount: honestDiscount, t: t, lang: function () { return lang; }
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
