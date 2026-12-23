/* =============================================================================
 * tests/store.test.mjs — end-to-end test of the BUILT static site.
 *
 * Loads the real index.html, then executes the real site.config.js, products.js
 * and app.js inside jsdom and drives the real functions. Expected values are
 * derived from products.json, so the suite stays green as the catalog changes.
 *
 *   npm test          (or: node tests/store.test.mjs)
 * ========================================================================== */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const req = createRequire(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'noop.js'));
let JSDOM;
try { ({ JSDOM } = req('jsdom')); }
catch { ({ JSDOM } = createRequire('/home/user/tools/x.js')('jsdom')); }

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
const HTML = read('index.html');
const CATALOG = JSON.parse(read('products.json')).products;
const FIRST = CATALOG[0];
const PKR = new Intl.NumberFormat('en-PK');
const money = n => 'Rs. ' + PKR.format(Math.round(n));
function honestDiscount(p) {
  return Math.min(...p.variants.map(v => {
    const now = p.price + (v.extraCost || 0), was = p.oldPrice ? p.oldPrice + (v.extraCost || 0) : 0;
    return was > 0 ? Math.round(((was - now) / was) * 100) : 0;
  }));
}
/* Discount at the base variant — the price shown on cards and default PDP. */
function baseDiscount(p) {
  const v = p.variants[0] || {};
  const now = p.price + (v.extraCost || 0), was = p.oldPrice ? p.oldPrice + (v.extraCost || 0) : 0;
  return was > 0 ? Math.round(((was - now) / was) * 100) : 0;
}

const results = [];
const ok = (n, cond, d) => results.push({ n, pass: !!cond, d: d || '' });

function boot(html, seed, hook) {
  const errs = [];
  const dom = new JSDOM(html, {
    runScripts: 'outside-only', pretendToBeVisual: true, url: 'https://hallroadlahore.com/',
    beforeParse(w) {
      if (hook) hook(w);
      Object.defineProperty(w.HTMLElement.prototype, 'innerText', {
        get() { return this.textContent; }, set(v) { this.textContent = v; }, configurable: true
      });
      if (seed) w.localStorage.setItem('hallroad_cart_v2', seed);
    }
  });
  const w = dom.window;
  w.addEventListener('error', e => errs.push(e.message));
  for (const f of ['site.config.js', 'products.js', 'app.js']) {
    try { w.eval(read(f)); } catch (e) { errs.push(f + ': ' + e.message); }
  }
  w.document.dispatchEvent(new w.Event('DOMContentLoaded'));
  return { w, errs };
}

/* ---------------- 1. boot & catalog ---------------- */
let { w, errs } = boot(HTML);
const d = w.document;
const cards = d.querySelectorAll('#productGrid .product-card');
ok(`Catalog renders ${CATALOG.length} product card(s)`, cards.length === CATALOG.length, cards.length + ' cards');
ok('No runtime errors on load', errs.length === 0, errs.join(' | ') || 'clean');
ok('Product cards are real <a> links to dedicated product pages',
   cards.length === CATALOG.length &&
   [...cards].every(a => a.tagName === 'A' && /^\/products\/[a-z0-9-]+\.html$/.test(a.getAttribute('href') || '') &&
     fs.existsSync(path.join(ROOT, (a.getAttribute('href') || '').slice(1)))),
   cards[0] ? `${cards[0].tagName} -> ${cards[0].getAttribute('href')}` : 'none');

{
  const waBtn = cards[0].querySelector('.wa-quick');
  let openedUrl = null;
  const origOpen = w.open;
  w.open = (u) => { openedUrl = u; return {}; };
  const ev = new w.MouseEvent('click', { bubbles: true, cancelable: true });
  waBtn.dispatchEvent(ev);
  w.open = origOpen;
  ok('WhatsApp quick-order on product cards prevents link navigation and opens wa.me',
     ev.defaultPrevented && /^https:\/\/wa\.me\//.test(openedUrl || ''),
     `prevented=${ev.defaultPrevented}`);
}

{
  const steel = CATALOG.find(x => /drain clip/i.test(x.title.en) && /stainless/i.test(x.title.en));
  ok('Stainless drain clip uses its best (third) photo as the main image',
     !!steel && /solar-drain-clip-steel-3\.webp$/.test(steel.images[0]) && steel.images.length === 3,
     steel ? steel.images.join(' | ') : 'product missing');
}

{
  const eco = CATALOG.filter(p => p.category === 'EcoFlow');
  /* Out-of-stock is a real catalog state now (OPTIMUM 4KW is sold out), so the
     gate became: stock is set on every product, zero-stock items are only the
     deliberately flagged ones, and at least one flagged item is actually out. */
  const OUT_OF_STOCK = new Set([
    'must-power-optimum-dual-4kw-hybrid-solar-inverter',
    /* itel Pro inverter listings are published ahead of stock (owner request) */
    'itel-3kw-pro-ip54-hybrid-solar-inverter',
    'itel-4kw-pro-ip54-hybrid-solar-inverter',
    'itel-6kw-pro-ip54-hybrid-solar-inverter'
  ]);
  ok('Stock set everywhere; only deliberately flagged items are out of stock',
     CATALOG.every(p => Number.isFinite(p.stock) && p.stock >= 0) &&
     CATALOG.filter(p => p.stock === 0).every(p => OUT_OF_STOCK.has(p.slug)) &&
     CATALOG.some(p => p.stock === 0),
     `${CATALOG.filter(p => p.stock > 0).length}/${CATALOG.length} in stock`);
  ok('No two products share a primary photo (regression: 2.56kWh battery shipped with the 5.12kWh battery\u2019s photos)',
     new Set(CATALOG.map(p => p.images[0])).size === CATALOG.length);
  ok('Every product photo exists on disk with its 400px variant',
     CATALOG.every(p => p.images.every(img =>
       fs.existsSync(path.join(ROOT, img)) && fs.existsSync(path.join(ROOT, img.replace(/\.webp$/, '-400.webp'))))));
  ok('EcoFlow stock is set to 5 units', eco.every(p => p.stock === 5));
  ok('EcoFlow warranty matches the global 7-day policy',
     eco.every(p => p.warranty === '7 days shop replacement warranty.'));
  /* Larger discounts are allowed only where the owner confirmed the old selling price. */
  const CONFIRMED_WAS_PRICE = new Set(['tomzn-tovpd1-63vae-63a-voltage-protector',
    'automatic-fire-extinguishing-device-distribution-box-din-rail']);
  /* A "was" price is optional: leave it out when there is no real earlier price. */
  const discounted = CATALOG.filter(p => p.oldPrice !== undefined);
  const discounts = discounted.filter(p => !CONFIRMED_WAS_PRICE.has(p.slug)).map(p => baseDiscount(p));
  ok('Every "was" price is above the price, with a credible discount (10-25%)',
     discounted.every(p => Number.isFinite(p.oldPrice) && p.oldPrice > p.price) &&
     discounts.every(x => x >= 10 && x <= 25),
     [...new Set(discounts)].sort().join(', ') + '%');
  ok('Save badge shows on exactly the products with a "was" price',
     d.querySelectorAll('#productGrid .product-card .card-save-badge').length === discounted.length,
     d.querySelectorAll('#productGrid .product-card .card-save-badge').length + '/' + discounted.length);
}

/* category tabs: only categories that have products (+ All) */
const presentCats = ['All', ...new Set(CATALOG.map(p => p.category))];
ok('Category tabs only show populated categories', d.querySelectorAll('#categoryTabs .cat-btn').length === presentCats.length,
   'tabs=' + d.querySelectorAll('#categoryTabs .cat-btn').length + ' expected=' + presentCats.length);

/* ---------------- 1b. brand shelves: rails, SSR, swipe controls, OOS chips ---------------- */
{
  const shelves = [...d.querySelectorAll('#brandShelves .brand-shelf')];
  ok('Homepage renders 9 brand shelves in owner-defined order',
     shelves.length === 9 &&
     shelves.map(s => s.getAttribute('data-brand')).join('|') ===
       'TOMZN|Simtek|Simko|MUST Power|EcoFlow|itel|Alkaram|Energy|G Power',
     shelves.length + ' shelves: ' + shelves.map(s => s.getAttribute('data-brand')).join(', '));
  ok('Every brand shelf rail holds at least one product card',
     shelves.length > 0 && shelves.every(s => s.querySelectorAll('.brand-rail .deal-card').length > 0));
  ok('Every brand shelf has prev/next swipe controls with aria labels',
     shelves.every(s => {
       const arrows = s.querySelectorAll('.rail-arrow');
       return arrows.length === 2 &&
         [...arrows].every(a => (a.getAttribute('aria-label') || '').length > 5);
     }));
  /* Server-rendered by build.mjs: the section must contain brand cards even
     before app.js runs (SSR_BRANDS markers bracket the generated markup). */
  const ss = HTML.indexOf('SSR_BRANDS_START'), se = HTML.indexOf('SSR_BRANDS_END');
  ok('Brand shelves ship server-rendered between SSR_BRANDS markers',
     ss !== -1 && se > ss && HTML.slice(ss, se).includes('data-brand="TOMZN"') &&
     HTML.slice(ss, se).includes('class="deal-card"'));
  /* Out-of-stock state must be visible on the card, not just in data. */
  const oosCard = d.querySelector('#productGrid .product-card[aria-label*="itel 3kW"]');
  ok('Out-of-stock itel card shows the red Out of stock chip',
     !!oosCard && !!oosCard.querySelector('.stock-chip.out') &&
     oosCard.querySelector('.stock-chip.out').textContent.trim() === 'Out of stock');
}

/* ---------------- 2. cart add / badge / total ---------------- */
w.eval(`HRL.openProductModal(${FIRST.id}); HRL.changeQty(1); HRL.addFromModal();`);
ok('Cart badge = 2 after adding qty 2', d.getElementById('cartBadge').textContent === '2', 'badge=' + d.getElementById('cartBadge').textContent);
ok('Cart total = ' + money(FIRST.price * 2), d.getElementById('cartTotalDisplay').textContent === money(FIRST.price * 2),
   'total=' + d.getElementById('cartTotalDisplay').textContent);
const stored = JSON.parse(w.localStorage.getItem('hallroad_cart_v2') || '[]');
ok('Cart stores references {id,variant,qty}, not a price snapshot',
   stored.length === 1 && stored[0].id === FIRST.id && typeof stored[0].variant === 'number' && stored[0].price === undefined,
   JSON.stringify(stored));

/* ---------------- 3. prices recompute on load ---------------- */
{
  const r2 = boot(HTML, JSON.stringify([{ id: FIRST.id, variant: 0, qty: 1 }]));
  ok('Stored cart prices recompute from catalog on load', r2.w.document.getElementById('cartTotalDisplay').textContent === money(FIRST.price),
     'total=' + r2.w.document.getElementById('cartTotalDisplay').textContent);
}

/* ---------------- 4. pricing + honest discount ---------------- */
w.eval(`HRL.openProductModal(${FIRST.id}); HRL.selectVariant(0);`);
ok('Base price shown correctly', d.getElementById('pdpPriceCurrent').textContent === money(FIRST.price),
   d.getElementById('pdpPriceCurrent').textContent);
const firstCard = d.querySelector('#productGrid .product-card');
ok('Product cards have no loud percentage badges',
   d.querySelectorAll('#productGrid .discount-badge').length === 0);
const NO_MARK = new Set(['energy-mppt-80a-solar-charge-controller']);
const DISCOUNT_MARK = new Set([
  'instant-electric-water-heater-tap-digital-display',
  'solar-panel-water-drain-clip-stainless-steel-10pcs',
  'solar-panel-water-drain-clip-plastic-10pcs',
  'automatic-fire-extinguishing-device-distribution-box-din-rail',
]);
ok('Branded cards show a small transparent brand mark (unbranded + Energy MPPT excluded)',
   d.querySelectorAll('#productGrid .product-card .product-brand-mark').length ===
     CATALOG.filter(p => !NO_MARK.has(p.slug) && !DISCOUNT_MARK.has(p.slug)).length);
ok('EcoFlow cards use the compact EcoFlow logo mark',
   d.querySelectorAll('#productGrid .product-brand-mark.eco img[src*="ecoflow-logo"]').length === CATALOG.filter(p => p.brand === 'EcoFlow').length);
ok('EcoFlow logo mark is small (36px wide)',
   [...d.querySelectorAll('#productGrid .product-brand-mark.eco img')].every(img => img.getAttribute('width') === '36'));
ok('Unbranded cards (water tap + drain clips) show a transparent discount mark instead of a brand',
   d.querySelectorAll('#productGrid .product-discount-mark').length === DISCOUNT_MARK.size &&
   [...d.querySelectorAll('#productGrid .product-discount-mark')].every(el => /^(10|14|15|20|21|25|30)% OFF$/.test(el.textContent.trim())));
ok('Energy MPPT card has no mark (photo already carries the logo)',
   !d.querySelector('#productGrid .product-card[aria-label*="Energy MPPT"] .product-brand-mark') &&
   !d.querySelector('#productGrid .product-card[aria-label*="Energy MPPT"] .product-discount-mark'));
ok('No G Power brand mark remains on cards',
   ![...d.querySelectorAll('#productGrid .product-brand-mark')].some(el => el.textContent.trim() === 'G Power'));

/* ---------------- 4b. gallery dots + swipe ---------------- */
const galleryP = CATALOG.find(p => p.images.length === 7) || CATALOG.find(p => p.images.length > 1);
const activeDot = doc => [...doc.querySelectorAll('#pdpDots .pdp-dot')].findIndex(x => x.classList.contains('active'));
function swipe(win, img, fromX, toX) {
  const start = new win.Event('touchstart'); start.changedTouches = [{ clientX: fromX, clientY: 100 }];
  const end = new win.Event('touchend'); end.changedTouches = [{ clientX: toX, clientY: 100 }];
  img.dispatchEvent(start); img.dispatchEvent(end);
}
w.eval(`HRL.openProductModal(${galleryP.id});`);
ok('Quick view shows one dot per product photo', d.querySelectorAll('#pdpDots .pdp-dot').length === galleryP.images.length,
   `${d.querySelectorAll('#pdpDots .pdp-dot').length} dots / ${galleryP.images.length} photos`);
d.querySelectorAll('#pdpDots .pdp-dot')[3].click();
ok('Clicking a dot switches the photo and activates that dot',
   activeDot(d) === 3 && d.getElementById('pdpMainImg').src.indexOf(galleryP.images[3]) !== -1);
d.querySelectorAll('#pdpThumbs .pdp-thumb')[1].click();
ok('Thumbnail selection keeps the dots in sync', activeDot(d) === 1);
swipe(w, d.getElementById('pdpMainImg'), 300, 100);
ok('Swiping left in quick view moves to the next photo and dot', activeDot(d) === 2);
swipe(w, d.getElementById('pdpMainImg'), 100, 300);
ok('Swiping right in quick view moves to the previous photo and dot', activeDot(d) === 1);

{
  const pg = boot(read(`products/${galleryP.slug}.html`));
  const pd = pg.w.document;
  ok('Static product page shows one dot per photo', pd.querySelectorAll('#pdpDots .pdp-dot').length === galleryP.images.length,
     `${pd.querySelectorAll('#pdpDots .pdp-dot').length} dots / ${galleryP.images.length} photos`);
  pd.querySelectorAll('#pdpDots .pdp-dot')[5].click();
  ok('Static page dots switch the main photo', activeDot(pd) === 5 && pd.getElementById('pdpMainImg').src.indexOf(galleryP.images[5]) !== -1);
  swipe(pg.w, pd.getElementById('pdpMainImg'), 300, 100);
  ok('Static page swipe advances the photo and dot', activeDot(pd) === 6);
}

{
  const soloP = CATALOG.find(p => p.images.length === 1);
  if (soloP) {
    const sp = boot(read(`products/${soloP.slug}.html`));
    ok('Single-photo product still shows exactly one dot', sp.w.document.querySelectorAll('#pdpDots .pdp-dot').length === 1);
  } else {
    /* No single-photo SKUs remain: every product must ship gallery variety. */
    ok('Every catalog product ships a multi-photo gallery (min 2 images)',
       CATALOG.length > 0 && CATALOG.every(p => Array.isArray(p.images) && p.images.length >= 2),
       `min=${Math.min(...CATALOG.map(p => p.images.length))}`);
  }
}

/* ---------------- 5. phone validation + WhatsApp + cart safety ---------------- */
function fillForm(phone) {
  d.getElementById('custName').value = 'Ali Khan';
  d.getElementById('custPhone').value = phone;
  d.getElementById('custCity').value = 'Lahore';
  d.getElementById('custAddress').value = 'House 1, Street 2, Model Town';
}
let opened = null;
w.open = () => { opened = 'x'; return {}; };
w.eval(`HRL.setCart([{id:${FIRST.id},variant:0,qty:2}]); HRL.saveCart(); HRL.updateCartUI(); HRL.openCheckoutModal();`);
fillForm('abc');
d.getElementById('orderForm').dispatchEvent(new w.Event('submit', { cancelable: true, bubbles: true }));
ok('Invalid phone blocks the order', opened === null && w.eval('HRL.getCart().length') === 1, 'opened=' + (opened ? 'yes' : 'no'));

opened = null;
w.open = () => null;   // blocked popup
w.eval('HRL.openCheckoutModal();');
fillForm('0300 1234567');
d.getElementById('orderForm').dispatchEvent(new w.Event('submit', { cancelable: true, bubbles: true }));
ok('Blocked popup -> copy-order fallback, sale not lost',
   d.getElementById('confirmModal').classList.contains('open') &&
   d.getElementById('confirmBody').textContent.indexOf('Copy order') !== -1);
ok('Order logged locally', w.eval('JSON.parse(localStorage.getItem("hallroad_orders")||"[]").length') >= 1);

let waUrl = null;
w.open = (u) => { waUrl = u; return {}; };
w.eval(`HRL.setCart([{id:${FIRST.id},variant:0,qty:1}]); HRL.saveCart(); HRL.updateCartUI(); HRL.openCheckoutModal();`);
fillForm('+92 300 1234567');
d.getElementById('orderForm').dispatchEvent(new w.Event('submit', { cancelable: true, bubbles: true }));
const decoded = waUrl ? decodeURIComponent(waUrl) : '';
ok('Valid phone opens WhatsApp with order ID + items',
   !!waUrl && waUrl.indexOf('wa.me/923396202062') !== -1 && /HRL-\d{6}/.test(decoded) && decoded.indexOf(FIRST.title.en.slice(0, 12)) !== -1,
   decoded.split('\n').slice(0, 3).join(' / '));
ok('Cart cleared only after handoff', w.eval('HRL.getCart().length') === 0);

/* ---------------- 6. search ---------------- */
const word = FIRST.title.en.split(' ')[0].toLowerCase();
d.getElementById('searchInput').value = word; w.eval('HRL.onSearchInput();');
await new Promise(r => setTimeout(r, 250));
ok('Search by title word matches', d.querySelectorAll('#productGrid .product-card').length >= 1, 'count=' + d.querySelectorAll('#productGrid .product-card').length);
d.getElementById('searchInput').value = 'zzz-not-here'; w.eval('HRL.onSearchInput();');
await new Promise(r => setTimeout(r, 250));
ok('No-result search shows a message', d.getElementById('productGrid').textContent.indexOf('No products found') !== -1);
d.getElementById('searchInput').value = ''; w.eval('HRL.onSearchInput();');
await new Promise(r => setTimeout(r, 250));

/* ---------------- 7. SEO / a11y ---------------- */
ok('<link rel=canonical>', !!d.querySelector('link[rel=canonical]'));
ok('og:image', !!d.querySelector('meta[property="og:image"]'));
ok('favicon', !!d.querySelector('link[rel="icon"]'));
ok('JSON-LD present', !!d.querySelector('script[type="application/ld+json"]'));
ok('homepage ItemList matches catalog size', (JSON.parse(d.getElementById('catalog-jsonld').textContent).itemListElement || []).length === CATALOG.length);
ok('images loading=lazy', d.querySelectorAll('#productGrid img[loading="lazy"]').length > 0);
ok('pinch-zoom allowed', !d.querySelector('meta[name=viewport]').content.includes('user-scalable=no'));
ok('dialogs labelled', d.querySelectorAll('[role=dialog][aria-modal="true"]').length >= 2);
ok('logo accessible', d.querySelector('.brand-logo-img').getAttribute('alt') !== null);
ok('styles.css linked', !!d.querySelector('link[rel="stylesheet"][href^="/styles.css"]'));
w.eval(`HRL.openProductModal(${FIRST.id});`);
ok('modal opens', d.getElementById('pdpModal').classList.contains('open'));
d.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
ok('Escape closes modal', !d.getElementById('pdpModal').classList.contains('open'));

/* ---------------- 8. product page ---------------- */
{
  const pr = boot(read(`products/${FIRST.slug}.html`));
  const pd = pr.w.document;
  ok('product page <h1>', pd.querySelector('h1') && pd.querySelector('h1').textContent.indexOf(FIRST.title.en.slice(0, 10)) !== -1);
  ok('product page JSON-LD Product', pd.querySelector('script[type="application/ld+json"]').textContent.indexOf('"@type":"Product"') !== -1);
  ok('product page canonical + og:image', !!pd.querySelector('link[rel=canonical]') && !!pd.querySelector('meta[property="og:image"]'));
  ok('no runtime errors on product page', pr.errs.length === 0, pr.errs.join(' | ') || 'clean');
}

/* ---------------- 9. sorting, FAQ, order notes, breadcrumbs ---------------- */
{
  const cheapest = Math.min(...CATALOG.map(p => p.price));
  d.getElementById('sortSelect').value = 'price-asc';
  d.getElementById('sortSelect').dispatchEvent(new w.Event('change', { bubbles: true }));
  const firstLabel = d.querySelector('#productGrid .product-card')?.getAttribute('aria-label') || '';
  ok('Sort price-asc puts cheapest product first', firstLabel.includes(money(cheapest)), firstLabel);
  d.getElementById('sortSelect').value = 'featured';
  d.getElementById('sortSelect').dispatchEvent(new w.Event('change', { bubbles: true }));
}
ok('FAQ section on homepage (>=6 questions)', d.querySelectorAll('#faq details').length >= 6,
   d.querySelectorAll('#faq details').length + ' questions');
ok('Cart shipping shows the flat nationwide fee (Rs. 999)', d.getElementById('cartShippingDisplay').textContent.indexOf('Rs. 999') !== -1,
   d.getElementById('cartShippingDisplay').textContent);

{
  const rf = boot(HTML);
  const rw = rf.w, rd = rw.document;
  const COD_FIRST = CATALOG.find(p => p.id === 1) || FIRST;
  rw.eval(`HRL.setCart([{id:${COD_FIRST.id},variant:0,qty:1}]); HRL.saveCart(); HRL.updateCartUI(); HRL.openCheckoutModal();`);
  const regOpts = [...rd.querySelectorAll('#custRegion option')];
  ok('Checkout has one flat nationwide delivery option at Rs. 999',
     regOpts.length === 1 && regOpts[0].textContent.indexOf('Rs. 999') !== -1,
     regOpts.map(o => o.textContent).join(' | '));
  const firstTax = Math.round(COD_FIRST.price * 0.04);
  const firstTotal = COD_FIRST.price + firstTax + 999;
  const sumText = rd.getElementById('orderSummary').textContent;
  ok('Order summary adds Rs. 999 shipping, 4% estimated tax, thumbnail & Rs. 500 advance (<10k)',
     sumText.indexOf('Rs. 999') !== -1 &&
     sumText.indexOf('Estimated tax (4%)') !== -1 &&
     sumText.indexOf(money(firstTax)) !== -1 &&
     sumText.indexOf(money(firstTotal)) !== -1 &&
     sumText.indexOf('Rs. 500') !== -1 &&
     !!rd.querySelector('.chk-item-thumb img') &&
     rd.querySelector('.chk-item-qty')?.textContent === '1' &&
     rd.getElementById('checkoutSubmitTotal')?.textContent === money(firstTotal),
     `tax=${firstTax} total=${firstTotal}`);

  /* Tappable (?) tax tooltip opens and closes cleanly */
  const tipBtn = rd.querySelector('.chk-info-dot');
  const tipEl = rd.getElementById('taxTooltip');
  const tipStartHidden = !!tipEl && tipEl.hidden === true;
  if (tipBtn) tipBtn.click();
  const tipOpened = !!tipEl && tipEl.hidden === false;
  rd.body.click();
  const tipClosed = !!tipEl && tipEl.hidden === true;
  ok('Estimated tax (?) tooltip toggles open and closes on outside click',
     tipStartHidden && tipOpened && tipClosed);

  /* Checkout shows EasyPaisa & JazzCash ONLY (zero bank / IBAN text) */
  const chkText = rd.getElementById('checkoutModal').textContent;
  ok('Checkout shows EasyPaisa & JazzCash (0313-8085023) with zero bank/IBAN text',
     chkText.includes('EasyPaisa') && chkText.includes('JazzCash') && chkText.includes('0313-8085023') &&
     !/\bbank\b|iban/i.test(chkText));

  /* Tiered COD partial advance & mandatory 100% advance checks (with 4% tax + Rs. 499 shipping) */
  const t1 = rw.HRL.computeOrderFinancials(4499, 499, 'cod_advance', [{ id: 1, qty: 1 }]);
  const t2 = rw.HRL.computeOrderFinancials(11550, 499, 'cod_advance', [{ id: 6, qty: 1 }]);
  const t3 = rw.HRL.computeOrderFinancials(32600, 499, 'cod_advance', [{ id: 16, qty: 1 }]);
  const t4 = rw.HRL.computeOrderFinancials(52000, 499, 'cod_advance', [{ id: 6, qty: 5 }]);
  const tInv = rw.HRL.computeOrderFinancials(36000, 499, 'cod_advance', [{ id: 36, qty: 1 }]);
  const tMppt = rw.HRL.computeOrderFinancials(8000, 499, 'cod_advance', [{ id: 2, qty: 1 }]);
  const tEco = rw.HRL.computeOrderFinancials(41000, 499, 'cod_advance', [{ id: 21, qty: 1 }]);
  const tClips = rw.HRL.computeOrderFinancials(99, 499, 'cod_advance', [{ id: 16, qty: 1 }]);
  const tDisc = rw.HRL.computeOrderFinancials(36000, 499, 'full_advance', [{ id: 36, qty: 1 }]);
  ok('COD advance tiers + 4% tax: <10k=500, 10k-20k=1000, 20k-50k=3000, >=50k=full',
     t1.taxAmount === 180 && t1.grandTotal === 5178 && t1.advanceDue === 500 && t1.codBalance === 4678 &&
     t2.taxAmount === 462 && t2.grandTotal === 12511 && t2.advanceDue === 1000 && t2.codBalance === 11511 &&
     t3.taxAmount === 1304 && t3.grandTotal === 34403 && t3.advanceDue === 3000 && t3.codBalance === 31403 &&
     t4.taxAmount === 2080 && t4.grandTotal === 54579 && t4.advanceDue === 54579 && t4.codBalance === 0 &&
     tClips.taxAmount === 4 && tClips.grandTotal === 602 && tClips.advanceDue === 500 && tClips.requiresFullAdvance === false,
     `500/${t1.advanceDue} 1000/${t2.advanceDue} 3000/${t3.advanceDue} full/${t4.advanceDue}`);
  ok('100% full advance mandatory on Inverters, MPPTs & EcoFlow power stations (+ cargo flag)',
     tInv.requiresFullAdvance && tInv.grandTotal === 37939 && tInv.advanceDue === 37939 && tInv.hasHeavyCargo &&
     tMppt.requiresFullAdvance && tMppt.grandTotal === 8819 && tMppt.advanceDue === 8819 &&
     tEco.requiresFullAdvance && tEco.grandTotal === 43139 && tEco.advanceDue === 43139 && tEco.hasHeavyCargo);
  ok('Full Advance applies 4% OFF subtotal (cleanly offsetting 4% estimated tax)',
     tDisc.taxAmount === 1440 && tDisc.discountPct === 4 && tDisc.discountAmount === 1440 &&
     tDisc.grandTotal === 36499 && tDisc.advanceDue === 36499 && tDisc.codBalance === 0,
     `tax=+${tDisc.taxAmount} disc=-${tDisc.discountAmount} total=${tDisc.grandTotal}`);

  /* Interactive payment card toggle updates checkout & sticky button to 4% OFF */
  const fullCardBtn = rd.querySelector('.pay-card[data-pay-id="full_advance"] .pay-card-head');
  if (fullCardBtn) fullCardBtn.click();
  const discSum = rd.getElementById('orderSummary').textContent;
  const expectedDisc = Math.round(COD_FIRST.price * 0.04);
  const expectedNetTotal = COD_FIRST.price + firstTax - expectedDisc + 999;
  ok('Selecting Full Advance card updates Order Summary & Complete Order CTA with 4% OFF',
     rd.getElementById('paymentMethod').value === 'full_advance' &&
     discSum.includes('4% OFF') && discSum.includes(money(expectedDisc)) &&
     rd.getElementById('checkoutSubmitTotal')?.textContent === money(expectedNetTotal),
     `discount=${money(expectedDisc)} cta=${rd.getElementById('checkoutSubmitTotal')?.textContent}`);
}
ok('Product cards have WhatsApp quick-order button', d.querySelectorAll('#productGrid .product-card .wa-quick').length === CATALOG.length);

{
  const r4 = boot(HTML);
  const w4 = r4.w, d4 = r4.w.document;
  w4.eval(`HRL.setCart([{id:${FIRST.id},variant:0,qty:1}]); HRL.saveCart(); HRL.updateCartUI(); HRL.openCheckoutModal();`);
  d4.getElementById('custName').value = 'Ali Khan';
  d4.getElementById('custPhone').value = '0300 1234567';
  d4.getElementById('custCity').value = 'Lahore';
  d4.getElementById('custAddress').value = 'House 1, Street 2, Model Town';
  d4.getElementById('custNotes').value = 'Please call before delivery';
  let url4 = null;
  w4.open = (u) => { url4 = u; return {}; };
  d4.getElementById('orderForm').dispatchEvent(new w4.Event('submit', { cancelable: true, bubbles: true }));
  const dec4 = url4 ? decodeURIComponent(url4) : '';
  ok('Order notes reach the WhatsApp message', dec4.indexOf('*Notes:* Please call before delivery') !== -1,
     dec4.split('\n').filter(l => l.indexOf('Notes') !== -1).join(''));
  ok('WhatsApp order message includes estimated tax, advance & COD balance lines',
     dec4.indexOf('*Estimated Tax (4%):*') !== -1 &&
     dec4.indexOf('*Advance Required Now:*') !== -1 &&
     dec4.indexOf('*Balance on Delivery (COD):*') !== -1);
  const cfmText = d4.getElementById('confirmBody').textContent;
  ok('Order confirmation shows Zaroori Payment Alert, 0313-8085023, Fraud Warning & zero bank text',
     cfmText.includes('ZAROORI PAYMENT ALERT') &&
     cfmText.includes('0313-8085023') &&
     cfmText.includes('Payment Fraud Warning') &&
     cfmText.includes('0339 6202062') &&
     !/\bbank\b|iban/i.test(cfmText) &&
     !cfmText.includes('Alladin'));
}
{
  const pr2 = boot(read(`products/${FIRST.slug}.html`));
  const ld = pr2.w.document.querySelector('script[type="application/ld+json"]').textContent;
  ok('Product page JSON-LD has BreadcrumbList', ld.indexOf('"BreadcrumbList"') !== -1);
}

/* ---------------- 10. Info & Navigation Sidebar + Real Product Images ---------------- */
{
  const sb = d.getElementById('infoSidebar');
  const sbBtn = d.querySelector('[data-action="open-sidebar"]');
  ok('Header has Menu & Info sidebar button', !!sbBtn);
  ok('Info & Navigation Sidebar exists in DOM', !!sb);
  w.eval('HRL.toggleSidebar(true);');
  ok('Sidebar opens on toggleSidebar(true)', sb.classList.contains('open') && sbBtn.getAttribute('aria-expanded') === 'true');
  ok('Sidebar renders all present categories with product counts', d.querySelectorAll('#sidebarCategories [data-sidebar-cat]').length >= 5);
  ok('Sidebar includes complete store info cards (shipping, payment, warranty, sizing)', d.querySelectorAll('#sidebarInfoCards details').length >= 4);
  ok('Sidebar includes direct contact & WhatsApp support box', !!d.querySelector('.sidebar-contact-box'));
  w.eval('HRL.toggleSidebar(false);');
  ok('Sidebar closes on toggleSidebar(false)', !sb.classList.contains('open') && sbBtn.getAttribute('aria-expanded') === 'false');
  ok('No bundles in catalog (products only)', !CATALOG.some(p => p.category === 'Bundles') && CATALOG.length >= 17, `${CATALOG.length} products`);
  ok('Every product image is WebP with a 400px variant (0 .svg placeholders)',
     !CATALOG.some(p => p.images.some(img => !img.endsWith('.webp') || !fs.existsSync(path.join(ROOT, img.replace(/\.webp$/, '-400.webp'))))));
}

/* ---------------- 11. Size selector + pack options (products.json "sizes" / "variantLabel") ---------------- */
{
  const byId = id => CATALOG.find(p => p.id === id);
  const clips = [16, 17].map(byId);
  const SIZED = CATALOG.filter(p => Array.isArray(p.sizes) && p.sizes.length);
  const packSummary = p => p.variants.map(v => `${v.name}=${p.price + v.extraCost}`).join(' / ');

  /* The requested update, pinned on purpose: both Solar Panel Water Drain Clips. */
  ok('Drain clips (ids 16, 17): price Rs. 99 / was Rs. 124 (20% off, no fake 1% discount)',
     clips.every(p => p && /Drain Clips/.test(p.title.en) && p.price === 99 && p.oldPrice === 124 && baseDiscount(p) === 20),
     clips.map(p => p && `${p.price}/${p.oldPrice || 'none'}`).join(' '));
  ok('Drain clips: Size selector offers 30mm and 35mm',
     clips.every(p => p && JSON.stringify(p.sizes) === '[{"name":"30mm"},{"name":"35mm"}]'));
  ok('Drain clips: 1 / 10 / 20 Pcs at extraCost 0 / 800 / 1600 = Rs. 99 / 899 / 1,699',
     clips.every(p => p && JSON.stringify(p.variants.map(v => [v.name, v.extraCost])) === '[["1 Pcs",0],["10 Pcs",800],["20 Pcs",1600]]'),
     clips.map(p => p && packSummary(p)).join(' | '));
  ok('Drain clip titles/specs no longer claim a fixed "10 Pcs" pack',
     clips.every(p => p && !/10 Pcs/.test(p.title.en) && !/10 عدد/.test(p.title.ur) && p.specs.Pack !== '10 Pcs'));
  ok('Catalog: every product with sizes has unique, non-empty size names',
     SIZED.length >= 2 && SIZED.every(p => p.sizes.every(z => typeof z.name === 'string' && z.name.trim()) && new Set(p.sizes.map(z => z.name)).size === p.sizes.length),
     SIZED.map(p => p.id).join(','));

  const resetCart = () => w.eval('HRL.setCart([]); HRL.saveCart(); HRL.updateCartUI();');
  const storedCart = () => JSON.parse(w.localStorage.getItem('hallroad_cart_v2') || '[]');
  const sizeNames = () => [...d.querySelectorAll('#sizePills .variant-pill')].map(b => b.textContent.trim());

  /* Modal: Size selector + Pack group, for every product that defines sizes */
  for (const S of SIZED) {
    resetCart();
    w.eval(`HRL.openProductModal(${S.id});`);
    const legend = S.variantLabel ? S.variantLabel.en : 'Select option';
    ok(`Modal #${S.id}: Size selector shows the sizes from products.json, first one preselected`,
       !d.getElementById('sizeSet').hidden && JSON.stringify(sizeNames()) === JSON.stringify(S.sizes.map(z => z.name)) &&
       d.querySelector('#sizePills .variant-pill.selected').textContent.trim() === S.sizes[0].name &&
       d.getElementById('sizeLegend').textContent === 'Size', sizeNames().join(' | '));
    ok(`Modal #${S.id}: option group is headed "${legend}" and lists every pack`,
       d.getElementById('variantLegend').textContent === legend &&
       d.querySelectorAll('#variantPills .variant-pill').length === S.variants.length);
    const shown = S.variants.map((v, i) => { w.eval(`HRL.selectVariant(${i});`); return d.getElementById('pdpPriceCurrent').textContent; });
    ok(`Modal #${S.id}: each pack shows its own price`,
       JSON.stringify(shown) === JSON.stringify(S.variants.map(v => money(S.price + v.extraCost))), shown.join(' / '));
    w.eval('HRL.selectSize(1);');
    ok(`Modal #${S.id}: choosing a size highlights it and never changes the price`,
       d.querySelector('#sizePills .variant-pill.selected').textContent.trim() === S.sizes[1].name &&
       d.querySelectorAll('#sizePills .variant-pill[aria-checked="true"]').length === 1 &&
       d.getElementById('pdpPriceCurrent').textContent === shown[shown.length - 1]);
  }

  /* Cart: size is stored as an index next to the variant, never as a price */
  const S = clips[0];
  resetCart();
  w.eval(`HRL.openProductModal(${S.id}); HRL.selectSize(1); HRL.selectVariant(1); HRL.addFromModal();`);
  let cl = storedCart();
  ok('Cart stores {id, variant, size, qty} for a sized product - no price snapshot',
     cl.length === 1 && cl[0].id === S.id && cl[0].variant === 1 && cl[0].size === 1 && cl[0].qty === 1 && cl[0].price === undefined,
     JSON.stringify(cl));
  ok('Cart total uses the chosen pack price (' + money(S.price + S.variants[1].extraCost) + ')',
     d.getElementById('cartTotalDisplay').textContent === money(S.price + S.variants[1].extraCost),
     d.getElementById('cartTotalDisplay').textContent);
  ok('Cart line names the size and the pack',
     d.getElementById('cartDrawerItems').textContent.indexOf(`${S.title.en} — Size: ${S.sizes[1].name}, Pack: ${S.variants[1].name}`) !== -1);
  w.eval(`HRL.openProductModal(${S.id}); HRL.selectSize(1); HRL.selectVariant(1); HRL.addFromModal();`);   // same choice -> merge
  w.eval(`HRL.openProductModal(${S.id}); HRL.selectSize(0); HRL.selectVariant(1); HRL.addFromModal();`);   // other size -> own line
  cl = storedCart();
  ok('Same size + pack merges into one line; a different size is a separate line',
     cl.length === 2 && cl[0].size === 1 && cl[0].qty === 2 && cl[1].size === 0 && cl[1].qty === 1, JSON.stringify(cl));

  /* WhatsApp order text carries size + pack for every line */
  let waClip = null;
  w.open = u => { waClip = u; return {}; };
  w.eval('HRL.openCheckoutModal();');
  fillForm('+92 300 1234567');
  d.getElementById('orderForm').dispatchEvent(new w.Event('submit', { cancelable: true, bubbles: true }));
  const msgClip = waClip ? decodeURIComponent(waClip) : '';
  ok('WhatsApp order lists "Size: .., Pack: .." for each clip line',
     msgClip.indexOf(`Size: ${S.sizes[1].name}, Pack: ${S.variants[1].name}`) !== -1 && msgClip.indexOf(`Size: ${S.sizes[0].name}, Pack: ${S.variants[1].name}`) !== -1,
     msgClip.split('\n').filter(l => l.indexOf('Size:') !== -1).join(' / '));

  /* Stored carts are validated on load (prices are recomputed, bad lines are dropped) */
  const seeded = boot(HTML, JSON.stringify([
    { id: S.id, variant: 1, qty: 2 },                   // saved before the product had sizes -> stale, dropped
    { id: S.id, variant: 0, qty: 1, size: 1 },          // valid
    { id: S.id, variant: 0, qty: 1, size: 9 },          // unknown size -> dropped
    { id: FIRST.id, variant: 0, qty: 1, size: 1 }       // product without sizes -> size ignored
  ]));
  ok('Stored cart: stale/invalid sized lines dropped, size ignored for unsized products',
     seeded.w.eval('JSON.stringify(HRL.getCart())') === JSON.stringify([{ id: S.id, variant: 0, qty: 1, size: 1 }, { id: FIRST.id, variant: 0, qty: 1 }]),
     seeded.w.eval('JSON.stringify(HRL.getCart())'));

  /* Products without sizes behave exactly as before */
  resetCart();
  w.eval(`HRL.openProductModal(${FIRST.id}); HRL.addFromModal();`);
  cl = storedCart();
  ok('Product without sizes: Size selector hidden, cart line has no size, title unchanged',
     d.getElementById('sizeSet').hidden === true && cl.length === 1 && !('size' in cl[0]) &&
     d.getElementById('cartDrawerItems').textContent.indexOf(`${FIRST.title.en} — ${FIRST.variants[0].name}`) !== -1);
  resetCart();

  /* Static product page: its own Size + Pack buttons */
  const pg = boot(read(`products/${S.slug}.html`));
  const pd = pg.w.document;
  const sizeBtns = [...pd.querySelectorAll('#sizePills .variant-pill')];
  ok('Product page: Size buttons come from products.json, first preselected',
     JSON.stringify(sizeBtns.map(b => b.textContent.trim())) === JSON.stringify(S.sizes.map(z => z.name)) && sizeBtns[0].classList.contains('selected'));
  ok('Product page: option group is headed "Pack" and lists every pack',
     pd.querySelector('#variantPills').closest('fieldset').querySelector('legend').textContent === 'Pack' &&
     pd.querySelectorAll('#variantPills .variant-pill').length === S.variants.length);
  sizeBtns[1].click();
  pd.querySelectorAll('#variantPills .variant-pill')[2].click();
  ok('Product page: picking a size + pack updates selection and price',
     pd.querySelector('#sizePills .variant-pill.selected').textContent.trim() === S.sizes[1].name &&
     pd.querySelector('#variantPills .variant-pill.selected').textContent.indexOf(S.variants[2].name) === 0 &&
     pd.getElementById('pdpPriceCurrent').textContent === money(S.price + S.variants[2].extraCost),
     pd.getElementById('pdpPriceCurrent').textContent);
  pd.querySelector('[data-action="add-from-page"]').click();
  ok('Product page: Add to Cart stores the chosen size + pack',
     pg.w.localStorage.getItem('hallroad_cart_v2') === JSON.stringify([{ id: S.id, variant: 2, qty: 1, size: 1 }]),
     pg.w.localStorage.getItem('hallroad_cart_v2'));
  ok('Product page JSON-LD lists the available sizes',
     pd.querySelector('script[type="application/ld+json"]').textContent.indexOf(`"Available sizes","value":"${S.sizes.map(z => z.name).join(', ')}"`) !== -1);
  ok('Product page: no runtime errors with the size selector', pg.errs.length === 0, pg.errs.join(' | ') || 'clean');
  ok('Product page has injected Cart Drawer & Checkout Modal (ensureCartAndCheckout)',
     !!pd.getElementById('cartDrawer') && !!pd.getElementById('checkoutModal') && !!pd.getElementById('confirmModal'));
  pd.querySelector('[data-action="buy-now"]').click();
  ok('Product page: clicking "Order directly on WhatsApp" (buy-now) opens Checkout Modal without error',
     pd.getElementById('checkoutModal').classList.contains('open') && pg.errs.length === 0, pg.errs.join(' | ') || 'open');
}

/* ---------------- 12. Moving ticker, promo bar + inline critical header CSS ---------------- */
{
  const src = new JSDOM(HTML).window.document;       // raw markup, before any script has run
  const header = src.querySelector('header.site-header');
  const promo = header && header.previousElementSibling;
  const ticker = promo && promo.previousElementSibling;
  ok('Promo bar (.promo-flash) sits directly above the header', !!promo && promo.classList.contains('promo-flash'));
  const laneB = ticker && ticker.querySelector('.ticker-move-container > .ticker-single-line#tickerB');
  ok('Moving ticker sits directly above the promo bar (#tickerA + aria-hidden #tickerB)',
     !!ticker && ticker.classList.contains('top-ticker-wrapper') &&
     !!ticker.querySelector('.ticker-move-container > .ticker-single-line#tickerA') &&
     !!laneB && laneB.getAttribute('aria-hidden') === 'true');

  const live = boot(HTML);
  const ld = live.w.document, cfgUi = live.w.SITE_CONFIG.ui || {};
  const tickerItems = (cfgUi.ticker && cfgUi.ticker.en) || [];
  ok(`Both ticker lanes are filled from site.config.js (${tickerItems.length} items each)`,
     tickerItems.length > 0 && ld.querySelectorAll('#tickerA .ticker-item').length === tickerItems.length &&
     ld.querySelectorAll('#tickerB .ticker-item').length === tickerItems.length &&
     ld.querySelector('#tickerA .ticker-item').textContent === tickerItems[0]);
  const promoTxt = cfgUi.promo && cfgUi.promo.en, promoEl = ld.querySelector('.promo-flash');
  ok('Promo bar shows the configured text (and is removed when that text is empty)',
     promoTxt ? !!promoEl && promoEl.textContent.indexOf(promoTxt) !== -1 : !promoEl);
  ok('No runtime errors with ticker + promo', live.errs.length === 0, live.errs.join(' | ') || 'clean');

  /* inline critical CSS for the header */
  const styleEl = src.querySelector('head > style');
  const rules = styleEl && styleEl.sheet ? [...styleEl.sheet.cssRules] : [];
  const selectors = rules.map(r => r.selectorText);
  const need = ['.header-content', '.header-top-row', '.menu-btn-head', '.brand-link', '.brand-logo-img', '.header-actions',
                '.lang-toggle', '.cart-btn-head', '.cart-count', '.search-bar', '.search-icon'];
  const missing = need.filter(sel => selectors.indexOf(sel) === -1);
  ok('Inline critical <style> defines all 11 header components', !!styleEl && missing.length === 0, missing.length ? 'missing: ' + missing.join(', ') : need.length + '/' + need.length);
  const cssLink = src.querySelector('link[rel="stylesheet"][href^="/styles.css"]');
  ok('Critical <style> is placed BEFORE /styles.css, so the full stylesheet still wins',
     !!styleEl && !!cssLink && (styleEl.compareDocumentPosition(cssLink) & 4) !== 0);   // 4 = DOCUMENT_POSITION_FOLLOWING

  /* Shop identity, FAQPage schema, clean sitemap */
  const sitemapXml = read('sitemap.xml');
  ok('sitemap.xml contains no fragment (#) URLs', sitemapXml.indexOf('#') === -1);
  ok('Store identity includes G Power & Electronics and Shop No. 1, Sarwar Centre, Hall Road, Lahore',
     live.w.SITE_CONFIG.brand.legalName === 'G Power & Electronics' &&
     ld.body.textContent.indexOf('Shop No. 1, Sarwar Centre, Hall Road') !== -1);
  ok('Homepage has no Quick Comparison table and still has FAQPage JSON-LD',
     !ld.getElementById('compareSection') && HTML.indexOf('"@type": "FAQPage"') !== -1);
}

/* ---------------- 13. SSR catalog, JSON-LD, footers, i18n, tracking, worker ---------------- */
{
  /* Raw homepage SSR fallback (before JS executes) */
  const rawHome = new JSDOM(HTML).window.document;
  const ssrLinks = [...rawHome.querySelectorAll('#productGrid a.product-card')];
  ok(`Raw index.html pre-renders all ${CATALOG.length} crawlable SSR product cards before JS`,
     ssrLinks.length === CATALOG.length && ssrLinks.every(a => /^\/products\/.+\.html$/.test(a.getAttribute('href') || '')),
     `${ssrLinks.length} SSR cards`);
  ok('Homepage <title> is concise (<= 65 chars) and <h1> is present',
     rawHome.title.length <= 65 && !!rawHome.querySelector('main h1'),
     `title=${rawHome.title.length}ch`);
  /* Brand mosaic: Simtek leads full-width, EcoFlow + MUST split the row below. */
  const mosaicBanners = [...rawHome.querySelectorAll('.brand-mosaic .brand-banner')];
  ok('Brand mosaic leads with Simtek, then EcoFlow and MUST tiles',
     mosaicBanners.length === 3 &&
     mosaicBanners[0].getAttribute('href') === '/collections/solar.html' &&
     mosaicBanners[0].classList.contains('brand-banner-hero') &&
     mosaicBanners[1].getAttribute('href') === '/collections/ecoflow.html' &&
     mosaicBanners[2].getAttribute('href') === '/collections/inverters.html' &&
     mosaicBanners.slice(1).every(b => b.classList.contains('brand-banner-tile')),
     mosaicBanners.map(b => b.getAttribute('href')).join(' > '));

  const ecoCollection = new JSDOM(read('collections/ecoflow.html')).window.document;
  ok('EcoFlow collection page lists only EcoFlow products',
     ecoCollection.querySelectorAll('#collectionGrid a.product-card').length === CATALOG.filter(p => p.category === 'EcoFlow').length &&
     !ecoCollection.querySelector('#productGrid'));
  const pg = new JSDOM(read(`products/${FIRST.slug}.html`)).window.document;
  ok('Product page shows delivery/warranty proof under the price',
     !!pg.querySelector('.pdp-trust-strip') && pg.querySelector('.pdp-trust-strip').textContent.includes('Rs. 999'));
  ok('Product page has a sticky mobile buy bar',
     !!pg.querySelector('.pdp-mobile-cta [data-action="add-from-page"]'));

  /* Both desktop and sticky mobile WhatsApp buy-now triggers open checkout on dedicated PDPs */
  const pdBuy = boot(read(`products/${FIRST.slug}.html`));
  const buyBtns = [...pdBuy.w.document.querySelectorAll('[data-action="buy-now"]')];
  let allBuyBtnsOpenCheckout = buyBtns.length >= 2;
  for (const btn of buyBtns) {
    pdBuy.w.document.getElementById('checkoutModal').classList.remove('open');
    btn.dispatchEvent(new pdBuy.w.MouseEvent('click', { bubbles: true, cancelable: true }));
    if (!pdBuy.w.document.getElementById('checkoutModal').classList.contains('open')) {
      allBuyBtnsOpenCheckout = false;
    }
  }
  ok('Both desktop and mobile sticky buy-now buttons open checkout on product pages',
     allBuyBtnsOpenCheckout && pdBuy.errs.length === 0,
     `${buyBtns.length} triggers`);

  /* Bounded product image zoom viewer (1x to 2.5x max) */
  const zmDom = boot(read(`products/${FIRST.slug}.html`));
  const zw = zmDom.w, zd = zw.document;
  const hasStage = !!zd.querySelector('.pdp-img-stage #pdpMainImg') && !!zd.querySelector('[data-action="open-zoom"]');
  zd.getElementById('pdpMainImg').click();
  const zModal = zd.getElementById('imgZoomModal');
  const openedZoom = !!zModal && zModal.classList.contains('open');
  const inBtn = zd.getElementById('imgZoomIn');
  const outBtn = zd.getElementById('imgZoomOut');
  const lvlBtn = zd.getElementById('imgZoomLevel');
  const startDisabledOut = outBtn && outBtn.disabled === true;
  for (let k = 0; k < 8; k++) inBtn.click();   // hammer + well past max
  zw.HRL.setImageZoom(99);                     // direct call past max
  const atMax = zw.HRL.getImageZoomState();
  const maxOk = atMax.scale === 2.5 && inBtn.disabled === true && lvlBtn.textContent.includes('2.5× Max');
  zd.getElementById('imgZoomNext').click();
  const afterNext = zw.HRL.getImageZoomState();
  const nextResetOk = FIRST.images.length > 1 ? (afterNext.index === 1 && afterNext.scale === 1 && outBtn.disabled === true) : afterNext.scale === 1;
  zd.dispatchEvent(new zw.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  const closedZoom = !zModal.classList.contains('open');
  ok('Product page has borderless zoom stage & bounded lightbox (clamped 1x–2.5x, resets on next, Esc closes)',
     hasStage && openedZoom && startDisabledOut && maxOk && nextResetOk && closedZoom && zmDom.errs.length === 0,
     `max=${atMax.scale}x label="${lvlBtn?.textContent}"`);

  /* Counter badge, sticky mobile bar live price, verified shop card, store reviews & HD zoom image */
  const imgCountAfterNext = zd.getElementById('pdpImgCount')?.textContent || '';
  const hasShopCard = !!zd.querySelector('.pdp-shop-card a[href*="google.com/maps"]');
  const mobilePriceBefore = zd.getElementById('pdpMobilePrice')?.textContent || '';
  const vPills = zd.querySelectorAll('#variantPills .variant-pill');
  let mobilePriceUpdated = mobilePriceBefore === money(FIRST.price);
  if (vPills.length > 1) {
    vPills[1].click();
    mobilePriceUpdated = mobilePriceUpdated &&
      zd.getElementById('pdpMobilePrice')?.textContent === money(FIRST.price + FIRST.variants[1].extraCost);
  }
  ok('Product page renders 1/N photo counter, live sticky mobile price & Hall Road shop Map card',
     (FIRST.images.length <= 1 || imgCountAfterNext === `2 / ${FIRST.images.length}`) &&
     mobilePriceUpdated && hasShopCard,
     `count="${imgCountAfterNext}"`);

  /* PV9000 HD zoom asset check (loads 1254px -hd.webp inside zoom lightbox only) */
  const pvZoomRef = CATALOG.find(p => p.sku === 'HRL-INV-036');
  const pvZoomDom = pvZoomRef ? boot(read(`products/${pvZoomRef.slug}.html`)) : null;
  const pzd = pvZoomDom?.w.document;
  if (pzd) {
    pzd.getElementById('pdpMainImg').click();
    pzd.getElementById('imgZoomNext').click();
  }
  const hdZoomSrc = pzd?.getElementById('imgZoomImg')?.getAttribute('src') || '';
  ok('PV9000 zoom viewer loads full-resolution 1254px HD datasheet image on demand',
     hdZoomSrc === '/images/products/simtek-flux-pv9000-2-hd.webp' &&
     fs.existsSync(path.join(ROOT, 'images/products/simtek-flux-pv9000-2-hd.webp')) &&
     fs.existsSync(path.join(ROOT, 'images/products/simtek-flux-pv9000-1-hd.webp')),
     hdZoomSrc);

  /* Simtek Planet40 40A MPPT 7-photo gallery & HD zoom asset check */
  const p40Ref = CATALOG.find(p => p.sku === 'HRL-SOL-002');
  const p40Dom = p40Ref ? boot(read(`products/${p40Ref.slug}.html`)) : null;
  const p40d = p40Dom?.w.document;
  const p40AllFilesExist = [1, 2, 3, 4, 5, 6, 7].every(n =>
    ['', '-400', '-hd'].every(s => fs.existsSync(path.join(ROOT, `images/products/simtek-planet40-${n}${s}.webp`)))
  );
  if (p40d) p40d.getElementById('pdpMainImg').click();
  const p40HdSrc = p40d?.getElementById('imgZoomImg')?.getAttribute('src') || '';
  ok('Simtek Planet40 40A MPPT renders all 7 photos (1 / 7 counter) with 400/800/HD WebP assets',
     p40Ref?.images?.length === 7 &&
     p40d?.querySelectorAll('.pdp-thumb').length === 7 &&
     p40d?.querySelectorAll('.pdp-dot').length === 7 &&
     p40d?.getElementById('pdpImgCount')?.textContent === '1 / 7' &&
     p40HdSrc === '/images/products/simtek-planet40-1-hd.webp' &&
     p40AllFilesExist,
     `thumbs=${p40d?.querySelectorAll('.pdp-thumb').length} hd=${p40HdSrc}`);

  /* Simtek DC King 70A MPPT 8-photo gallery & HD zoom asset check */
  const p70Ref = CATALOG.find(p => p.sku === 'HRL-SOL-003');
  const p70Dom = p70Ref ? boot(read(`products/${p70Ref.slug}.html`)) : null;
  const p70d = p70Dom?.w.document;
  const p70AllFilesExist = [1, 2, 3, 4, 5, 6, 7, 8].every(n =>
    ['', '-400', '-hd'].every(s => fs.existsSync(path.join(ROOT, `images/products/simtek-dc-king-70a-${n}${s}.webp`)))
  );
  if (p70d) p70d.getElementById('pdpMainImg').click();
  const p70HdSrc = p70d?.getElementById('imgZoomImg')?.getAttribute('src') || '';
  ok('Simtek DC King 70A MPPT renders all 8 photos (1 / 8 counter) with 400/800/HD WebP assets',
     p70Ref?.images?.length === 8 &&
     p70d?.querySelectorAll('.pdp-thumb').length === 8 &&
     p70d?.querySelectorAll('.pdp-dot').length === 8 &&
     p70d?.getElementById('pdpImgCount')?.textContent === '1 / 8' &&
     p70HdSrc === '/images/products/simtek-dc-king-70a-1-hd.webp' &&
     p70AllFilesExist,
     `thumbs=${p70d?.querySelectorAll('.pdp-thumb').length} hd=${p70HdSrc}`);

  /* Native scroll-snap carousel sync, next/prev buttons, cache-busting & stale-cache resilience on Simtek 70A */
  if (p70d && p70Ref) {
    const p70Html = read(`products/${p70Ref.slug}.html`);
    const p70Track = p70d.getElementById('pdpImgTrack');
    const p70Slides = p70d.querySelectorAll('#pdpImgTrack .pdp-img-slide img');
    p70d.dispatchEvent(new p70Dom.w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    p70d.getElementById('pdpSlideNext').click(); // -> slide 1 (2 / 8)
    const afterNextBtn = p70d.getElementById('pdpImgCount')?.textContent;
    /* Simulate native browser horizontal scroll to slide 5 (6 / 8) */
    Object.defineProperty(p70Track, 'clientWidth', { configurable: true, value: 400 });
    Object.defineProperty(p70Track, 'scrollWidth', { configurable: true, value: 3200 });
    p70Track.scrollLeft = 2000;
    p70Track.dispatchEvent(new p70Dom.w.Event('scroll'));
    await new Promise(r => setTimeout(r, 180));
    const afterScrollCount = p70d.getElementById('pdpImgCount')?.textContent;
    const afterScrollMain = p70d.getElementById('pdpMainImg')?.getAttribute('src') || '';
    /* Simulate clicking thumbnail #8 even if PRODUCTS were stale-truncated to 3 images */
    const p70Live = p70Dom.w.PRODUCTS.find(x => x.sku === 'HRL-SOL-003');
    p70Live.images = p70Live.images.slice(0, 3);
    p70d.querySelectorAll('.pdp-thumb')[7].click();
    const countOn8 = p70d.getElementById('pdpImgCount')?.textContent;
    const mainOn8 = p70d.getElementById('pdpMainImg')?.getAttribute('src') || '';
    const nextDisabledOn8 = p70d.getElementById('pdpSlideNext')?.disabled === true;
    p70d.querySelector('[data-action="open-zoom"]').click();
    const zoomOn8 = p70d.getElementById('imgZoomImg')?.getAttribute('src') || '';
    const hasVersionedAssets = /\/styles\.css\?v=[0-9a-f]{8}/.test(p70Html) &&
      /\/products\.js\?v=[0-9a-f]{8}/.test(p70Html) &&
      /\/app\.js\?v=[0-9a-f]{8}/.test(p70Html);
    ok('Product scroll-snap carousel syncs smoothly across all 8 Simtek 70A slides (even with stale products.js) & emits ?v= cache hashes',
       p70Slides.length === 8 &&
       afterNextBtn === '2 / 8' &&
       afterScrollCount === '6 / 8' &&
       afterScrollMain === '/images/products/simtek-dc-king-70a-6.webp' &&
       countOn8 === '8 / 8' &&
       mainOn8 === '/images/products/simtek-dc-king-70a-8.webp' &&
       nextDisabledOn8 &&
       zoomOn8 === '/images/products/simtek-dc-king-70a-8-hd.webp' &&
       hasVersionedAssets,
       `next=${afterNextBtn} scroll=${afterScrollCount} on8=${countOn8} zoom=${zoomOn8}`);
  }

  /* Simtek MPPT Plus Hybrid 85A 6-photo gallery & HD zoom asset check */
  const p85Ref = CATALOG.find(p => p.sku === 'HRL-SOL-004');
  const p85Dom = p85Ref ? boot(read(`products/${p85Ref.slug}.html`)) : null;
  const p85d = p85Dom?.w.document;
  const p85AllFilesExist = [1, 2, 3, 4, 5, 6].every(n =>
    ['', '-400', '-hd'].every(s => fs.existsSync(path.join(ROOT, `images/products/simtek-mppt-plus-85a-${n}${s}.webp`)))
  );
  if (p85d) p85d.getElementById('pdpMainImg').click();
  const p85HdSrc = p85d?.getElementById('imgZoomImg')?.getAttribute('src') || '';
  ok('Simtek MPPT Plus Hybrid 85A renders all 6 scroll-snap slides (1 / 6 counter) with 400/800/HD WebP assets',
     p85Ref?.images?.length === 6 &&
     p85d?.querySelectorAll('#pdpImgTrack .pdp-img-slide').length === 6 &&
     p85d?.querySelectorAll('.pdp-thumb').length === 6 &&
     p85d?.querySelectorAll('.pdp-dot').length === 6 &&
     p85d?.getElementById('pdpImgCount')?.textContent === '1 / 6' &&
     p85HdSrc === '/images/products/simtek-mppt-plus-85a-1-hd.webp' &&
     p85AllFilesExist,
     `slides=${p85d?.querySelectorAll('#pdpImgTrack .pdp-img-slide').length} hd=${p85HdSrc}`);

  /* Simtek 12V 20A Digital (6 slides) & LED-Indicator (4 slides) charger WebP + HD zoom checks */
  const c20dRef = CATALOG.find(p => p.sku === 'HRL-CHG-005');
  const c20bRef = CATALOG.find(p => p.sku === 'HRL-CHG-008');
  const c20dDom = c20dRef ? boot(read(`products/${c20dRef.slug}.html`)) : null;
  const c20bDom = c20bRef ? boot(read(`products/${c20bRef.slug}.html`)) : null;
  const c20dDoc = c20dDom?.w.document;
  if (c20dDoc) c20dDoc.getElementById('pdpMainImg').click();
  const c20dHdSrc = c20dDoc?.getElementById('imgZoomImg')?.getAttribute('src') || '';
  const c20FilesOk =
    [1, 2, 3, 4, 5, 6].every(n => ['', '-400', '-hd'].every(s => fs.existsSync(path.join(ROOT, `images/products/simtek-digital-charger-12v-20a-${n}${s}.webp`)))) &&
    [1, 2, 3, 4].every(n => ['', '-400', '-hd'].every(s => fs.existsSync(path.join(ROOT, `images/products/simtek-charger-12v-20a-basic-${n}${s}.webp`))));
  ok('Simtek 12V 20A Digital (6 slides) & LED-Indicator (4 slides) chargers render scroll-snap galleries with HD WebPs',
     c20dRef?.images?.length === 6 &&
     c20bRef?.images?.length === 4 &&
     c20dDoc?.getElementById('pdpImgCount')?.textContent === '1 / 6' &&
     c20bDom?.w.document.getElementById('pdpImgCount')?.textContent === '1 / 4' &&
     c20dDoc?.querySelectorAll('#pdpImgTrack .pdp-img-slide').length === 6 &&
     c20dDoc?.querySelectorAll('.pdp-thumb').length === 6 &&
     c20dDoc?.querySelectorAll('.pdp-dot').length === 6 &&
     c20dHdSrc === '/images/products/simtek-digital-charger-12v-20a-1-hd.webp' &&
     c20bDom?.w.document.querySelectorAll('#pdpImgTrack .pdp-img-slide').length === 4 &&
     c20FilesOk,
     `digital=${c20dRef?.images?.length} led=${c20bRef?.images?.length} hd=${c20dHdSrc}`);

  /* Simtek 12V 30A 6-photo gallery & HD zoom asset check */
  const c30Ref = CATALOG.find(p => p.sku === 'HRL-CHG-006');
  const c30Dom = c30Ref ? boot(read(`products/${c30Ref.slug}.html`)) : null;
  const c30d = c30Dom?.w.document;
  const c30FilesOk = [1, 2, 3, 4, 5, 6].every(n =>
    ['', '-400', '-hd'].every(s => fs.existsSync(path.join(ROOT, `images/products/simtek-charger-12v-30a-${n}${s}.webp`)))
  );
  if (c30d) c30d.getElementById('pdpMainImg').click();
  const c30HdSrc = c30d?.getElementById('imgZoomImg')?.getAttribute('src') || '';
  ok('Simtek 12V 30A charger renders all 6 scroll-snap slides (1 / 6 counter) with 400/800/HD WebP assets',
     c30Ref?.images?.length === 6 &&
     c30d?.querySelectorAll('#pdpImgTrack .pdp-img-slide').length === 6 &&
     c30d?.querySelectorAll('.pdp-thumb').length === 6 &&
     c30d?.querySelectorAll('.pdp-dot').length === 6 &&
     c30d?.getElementById('pdpImgCount')?.textContent === '1 / 6' &&
     c30HdSrc === '/images/products/simtek-charger-12v-30a-1-hd.webp' &&
     c30FilesOk,
     `slides=${c30d?.querySelectorAll('#pdpImgTrack .pdp-img-slide').length} hd=${c30HdSrc}`);

  /* Simtek MPPT Plus Hybrid 120A 7-photo gallery & HD zoom asset check */
  const m120Ref = CATALOG.find(p => p.sku === 'HRL-SOL-007');
  const m120Dom = m120Ref ? boot(read(`products/${m120Ref.slug}.html`)) : null;
  const m120d = m120Dom?.w.document;
  const m120FilesOk = [1, 2, 3, 4, 5, 6, 7].every(n =>
    ['', '-400', '-hd'].every(s => fs.existsSync(path.join(ROOT, `images/products/simtek-mppt-plus-120a-${n}${s}.webp`)))
  );
  if (m120d) m120d.getElementById('pdpMainImg').click();
  const m120HdSrc = m120d?.getElementById('imgZoomImg')?.getAttribute('src') || '';
  ok('Simtek MPPT Plus Hybrid 120A renders all 7 scroll-snap slides (1 / 7 counter) with 400/800/HD WebP assets',
     m120Ref?.images?.length === 7 &&
     m120d?.querySelectorAll('#pdpImgTrack .pdp-img-slide').length === 7 &&
     m120d?.querySelectorAll('.pdp-thumb').length === 7 &&
     m120d?.querySelectorAll('.pdp-dot').length === 7 &&
     m120d?.getElementById('pdpImgCount')?.textContent === '1 / 7' &&
     m120HdSrc === '/images/products/simtek-mppt-plus-120a-1-hd.webp' &&
     m120FilesOk,
     `slides=${m120d?.querySelectorAll('#pdpImgTrack .pdp-img-slide').length} hd=${m120HdSrc}`);

  /* PV9000 official user manual PDF and structured manual guides */
  const pv9000 = CATALOG.find(p => p.sku === 'HRL-INV-036');
  const pvDoc = pv9000 ? new JSDOM(read(`products/${pv9000.slug}.html`)).window.document : null;
  const manualHref = pvDoc?.querySelector('.pdp-manual-btn')?.getAttribute('href') || '';
  ok('Simtek PV9000 page links to an existing official PDF manual and renders 5 guide sections',
     !!pv9000 && manualHref === '/docs/simtek-flux-series-user-manual.pdf' &&
     fs.existsSync(path.join(ROOT, 'docs/simtek-flux-series-user-manual.pdf')) &&
     pvDoc.querySelectorAll('.pdp-guide').length === 5 &&
     !!pvDoc.querySelector('.pdp-datasheet-pill') &&
     !!pvDoc.querySelector('[data-action="share-product"]') &&
     pvDoc.querySelector('.pdp-save')?.textContent.includes('Save Rs. 9,800') &&
     pvDoc.querySelector('.pdp-trust-strip')?.textContent.includes('Full Advance Required') &&
     pvDoc.querySelector('.pdp-trust-strip')?.textContent.includes('Cargo Service'),
     `href=${manualHref} guides=${pvDoc ? pvDoc.querySelectorAll('.pdp-guide').length : 0}`);

  /* JSON-LD, canonical URLs, and consistent footer across static/blog/tool/product pages */
  const pagesToCheck = [
    'index.html', 'about.html', 'track.html', 'shipping.html', 'returns.html',
    'privacy.html', 'terms.html', 'tools/solar-calculator.html',
    'collections/ecoflow.html', 'collections/inverters.html', 'collections/solar.html', 'collections/chargers.html',
    'blog/index.html', 'blog/how-to-choose-a-solar-inverter-in-pakistan.html',
    'blog/pure-sine-wave-vs-modified-sine-wave.html', `products/${FIRST.slug}.html`
  ];
  let allJsonLdValid = true;
  let allFootersComplete = true;
  const footerIssues = [];
  for (const rel of pagesToCheck) {
    const doc = new JSDOM(read(rel)).window.document;
    const scripts = [...doc.querySelectorAll('script[type="application/ld+json"]')];
    if (!scripts.length) { allJsonLdValid = false; footerIssues.push(rel + ': no JSON-LD'); }
    for (const s of scripts) {
      try { JSON.parse(s.textContent); } catch { allJsonLdValid = false; footerIssues.push(rel + ': bad JSON-LD'); }
    }
    const footerHrefs = new Set([...doc.querySelectorAll('footer a')].map(a => a.getAttribute('href')));
    for (const reqHref of ['/about.html', '/track.html', '/blog/', '/tools/solar-calculator.html', '/shipping.html', '/returns.html']) {
      if (!footerHrefs.has(reqHref)) { allFootersComplete = false; footerIssues.push(`${rel} missing ${reqHref}`); }
    }
  }
  ok('All core/blog/product pages have valid JSON-LD structured data', allJsonLdValid, footerIssues.join('; '));
  ok('All core/blog/product pages share consistent footer links (About, Track, Blog, Calculator, Policies)', allFootersComplete, footerIssues.join('; '));

  const blog1Ld = JSON.parse(new JSDOM(read('blog/how-to-choose-a-solar-inverter-in-pakistan.html')).window.document.querySelector('script[type="application/ld+json"]').textContent);
  const blog2Ld = JSON.parse(new JSDOM(read('blog/pure-sine-wave-vs-modified-sine-wave.html')).window.document.querySelector('script[type="application/ld+json"]').textContent);
  ok('Blog articles use own canonical URL in mainEntityOfPage',
     blog1Ld.mainEntityOfPage === 'https://hallroadlahore.com/blog/how-to-choose-a-solar-inverter-in-pakistan.html' &&
     blog2Ld.mainEntityOfPage === 'https://hallroadlahore.com/blog/pure-sine-wave-vs-modified-sine-wave.html');

  /* Sitemap integrity */
  const xml = read('sitemap.xml');
  const locs = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1]);
  const allExistOnDisk = locs.every(u => {
    const rel = u.replace('https://hallroadlahore.com/', '') || 'index.html';
    return fs.existsSync(path.join(ROOT, rel.endsWith('/') ? rel + 'index.html' : rel));
  });
  /* 24 non-product URLs = home + 5 category collection pages (ecoflow, solar,
     inverters, batteries, chargers) + 8 brand collection pages (tomzn, simtek,
     simko, must-power, itel, alkaram, energy, g-power) + track + solar
     calculator + 3 blog pages + about, shipping, returns, privacy, terms.
     Bump this when a page is added (brand pages are generated from
     collectionDefs in build.mjs). */
  ok('sitemap.xml has every product, collection and core page', locs.length === CATALOG.length + 24 && allExistOnDisk, `${locs.length} URLs`);

  /* Escape closes #confirmModal */
  const cfmLive = boot(HTML);
  const cw = cfmLive.w, cd = cw.document;
  cw.open = () => null;
  cw.eval(`HRL.setCart([{id:${FIRST.id},variant:0,qty:1}]); HRL.saveCart(); HRL.updateCartUI(); HRL.openCheckoutModal();`);
  cd.getElementById('custName').value = 'Ali Khan';
  cd.getElementById('custPhone').value = '0300 1234567';
  cd.getElementById('custCity').value = 'Lahore';
  cd.getElementById('custAddress').value = 'House 1, Street 2, Model Town';
  cd.getElementById('orderForm').dispatchEvent(new cw.Event('submit', { cancelable: true, bubbles: true }));
  const openedCfm = cd.getElementById('confirmModal').classList.contains('open');
  cd.dispatchEvent(new cw.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  ok('Escape closes #confirmModal overlay', openedCfm && !cd.getElementById('confirmModal').classList.contains('open'));

  /* Urdu / English toggle on product page preserves LTR on English specs & translates UI chrome */
  const pgUr = boot(read(`products/${FIRST.slug}.html`));
  const pdUr = pgUr.w.document;
  pdUr.getElementById('langToggle').click();
  const urActive = pdUr.documentElement.lang === 'ur' &&
    pdUr.getElementById('main').getAttribute('dir') === 'ltr' &&
    pdUr.getElementById('cartDrawerTitle').textContent !== 'Your Shopping Cart' &&
    pdUr.getElementById('checkoutTitle').textContent !== 'Complete Your Order';
  pdUr.getElementById('langToggle').click();
  const enRestored = pdUr.documentElement.lang === 'en' &&
    pdUr.getElementById('cartDrawerTitle').textContent === 'Your Shopping Cart' &&
    pdUr.getElementById('checkoutTitle').textContent === 'Complete Your Order';
  ok('Urdu toggle keeps English product specs LTR and restores English UI chrome cleanly', urActive && enRestored);

  /* track.html: no fake age-based status progression & safe text rendering */
  const oldDate = new Date(Date.now() - 10 * 24 * 3600 * 1000).toISOString();
  const trackDom = new JSDOM(read('track.html'), {
    runScripts: 'dangerously', url: 'https://hallroadlahore.com/track.html',
    beforeParse(tw) {
      tw.SITE_CONFIG = { contact: { whatsapp: '923396202062', phoneDisplay: '0339 6202062' } };
      tw.localStorage.setItem('hallroad_orders', JSON.stringify([{
        id: 'HRL-261001-9999', at: oldDate,
        items: [{ title: '<img src=x onerror=alert(1)> Solar Inverter', qty: 1 }],
        total: 10000, shippingFee: 499, grandTotal: 10499
      }]));
    }
  });
  const td = trackDom.window.document;
  td.getElementById('orderId').value = 'HRL-261001-9999';
  td.getElementById('trackForm').dispatchEvent(new trackDom.window.Event('submit', { cancelable: true, bubbles: true }));
  const activeSteps = td.querySelectorAll('#trackSteps .track-step.active').length;
  ok('track.html stays on Placed (step 1) without explicit status and escapes item text safely',
     activeSteps === 1 && !td.querySelector('#trackResult img') &&
     td.getElementById('trackResult').textContent.indexOf('<img src=x onerror=alert(1)>') !== -1,
     `activeSteps=${activeSteps}`);

  /* Cloudflare Worker accepts POST / and POST /orders */
  const workerMod = await import('../functions/order-log-worker.js');
  const kvStore = new Map();
  const mockEnv = {
    LIST_SECRET: 'sec123',
    ORDERS: {
      async put(k, v) { kvStore.set(k, v); },
      async list() { return { keys: [...kvStore.keys()].map(name => ({ name })) }; },
      async get(k) { return kvStore.get(k); }
    }
  };
  const rRoot = await workerMod.default.fetch(new Request('https://w.example/', {
    method: 'POST', body: JSON.stringify({ id: 'HRL-261110-1111', total: 5000 })
  }), mockEnv);
  const rOrders = await workerMod.default.fetch(new Request('https://w.example/orders', {
    method: 'POST', body: JSON.stringify({ id: 'HRL-261110-2222', total: 6000, taxPct: 4, taxAmount: 240, shippingFee: 499, grandTotal: 6739, advanceDue: 500, codBalance: 6239, discountPct: 0, discountAmount: 0 })
  }), mockEnv);
  const rList = await workerMod.default.fetch(new Request('https://w.example/?list=1&secret=sec123', { method: 'GET' }), mockEnv);
  const listed = await rList.json();
  const rWhOk = await workerMod.default.fetch(new Request('https://w.example/whatsapp-webhook?hub.mode=subscribe&hub.verify_token=tok99&hub.challenge=12345'), { ...mockEnv, WA_VERIFY_TOKEN: 'tok99' });
  const rWhBad = await workerMod.default.fetch(new Request('https://w.example/whatsapp-webhook?hub.mode=subscribe&hub.verify_token=wrong&hub.challenge=12345'), { ...mockEnv, WA_VERIFY_TOKEN: 'tok99' });
  ok('order-log-worker.js accepts both POST / and POST /orders and lists orders via ?list=1',
     rRoot.status === 201 && rOrders.status === 201 && Array.isArray(listed) && listed.length === 2 &&
     listed.some(x => x.id === 'HRL-261110-2222' && x.taxAmount === 240 && x.advanceDue === 500 && x.codBalance === 6239));
  ok('order-log-worker.js verifies Meta WhatsApp webhook challenge token',
     rWhOk.status === 200 && (await rWhOk.text()) === '12345' && rWhBad.status === 403);

  /* Bilingual feature count parity across all 36 catalog products */
  const featMismatches = CATALOG
    .filter(p => (p.features?.en?.length || 0) !== (p.features?.ur?.length || 0))
    .map(p => `${p.sku}:${p.features?.en?.length}/${p.features?.ur?.length}`);
  ok('Every product has matching English and Urdu feature bullet counts',
     featMismatches.length === 0,
     featMismatches.length ? featMismatches.join(', ') : `${CATALOG.length} products`);

  /* CSS health: balanced braces, zero undefined CSS variables, high-contrast .cfm-primary-btn, Liquid Glass tokens & fallbacks */
  const cssTxt = read('styles.css');
  const cssOpens = (cssTxt.match(/\{/g) || []).length;
  const cssCloses = (cssTxt.match(/\}/g) || []).length;
  const cssDefs = new Set([...cssTxt.matchAll(/(--[a-zA-Z0-9_-]+)\s*:/g)].map(m => m[1]));
  const cssUses = new Set([...cssTxt.matchAll(/var\(\s*(--[a-zA-Z0-9_-]+)/g)].map(m => m[1]));
  const undefVars = [...cssUses].filter(v => !cssDefs.has(v));
  ok('styles.css has balanced braces, zero undefined vars, high-contrast .cfm-primary-btn & Liquid Glass fallbacks',
     cssOpens === cssCloses &&
     undefVars.length === 0 &&
     /\.cfm-primary-btn\s*\{[^}]*color:\s*#ffffff/i.test(cssTxt) &&
     cssTxt.includes('-webkit-backdrop-filter:') &&
     cssTxt.includes('prefers-reduced-transparency: reduce'),
     `braces=${cssOpens}/${cssCloses} undef=${undefVars.length}`);

  /* Quick-view Buy Now button respects Full Advance policy & header toggles .is-scrolled */
  const qvLive = boot(HTML);
  const qw = qvLive.w, qd = qw.document;
  const advItem = CATALOG.find(p => p.sku === 'HRL-SOL-007');
  const codItem = CATALOG.find(p => p.sku === 'HRL-WH-001');
  qw.eval(`HRL.openProductModal(${advItem.id})`);
  const advLabel = qd.querySelector('#pdpModal [data-action="buy-from-modal"]')?.textContent || '';
  qw.eval(`HRL.openProductModal(${codItem.id})`);
  const codLabel = qd.querySelector('#pdpModal [data-action="buy-from-modal"]')?.textContent || '';
  Object.defineProperty(qw, 'scrollY', { value: 60, configurable: true });
  qw.dispatchEvent(new qw.Event('scroll'));
  const hdrScrolled = !!qd.querySelector('header.is-scrolled');
  ok('Quick-view Buy Now label omits (COD) on Full-Advance items & header toggles .is-scrolled on scroll',
     advLabel === 'Buy Now' && codLabel === 'Buy Now (COD)' && hdrScrolled,
     `adv="${advLabel}" cod="${codLabel}" scrolled=${hdrScrolled}`);

  /* Dynamic MPPT comparison table on /collections/solar.html & MPPT PDPs + accurate Full-Advance meta descriptions */
  const solarColDoc = new JSDOM(read('collections/solar.html')).window.document;
  const invColDoc = new JSDOM(read('collections/inverters.html')).window.document;
  const mpptColRows = solarColDoc.querySelectorAll('.mppt-compare-table tbody tr');
  const m120CompDoc = new JSDOM(read('products/simtek-mppt-plus-hybrid-120a-solar-charge-controller.html')).window.document;
  const m120Meta = m120CompDoc.querySelector('meta[name="description"]')?.getAttribute('content') || '';
  const invColMeta = invColDoc.querySelector('meta[name="description"]')?.getAttribute('content') || '';
  const solarColHasOldPrice = !!solarColDoc.querySelector('#collectionGrid .old-price');
  ok('Solar collection & MPPT PDPs render live 5-model MPPT comparison table with accurate meta descriptions',
     mpptColRows.length === 5 &&
     m120CompDoc.querySelectorAll('.mppt-compare-table tbody tr').length === 5 &&
     m120CompDoc.querySelector('.mppt-compare-table tr.is-current')?.textContent.includes('120A') &&
     !m120Meta.includes('Cash on Delivery') &&
     !invColMeta.includes('order on COD') &&
     solarColHasOldPrice,
     `rows=${mpptColRows.length} oldPrice=${solarColHasOldPrice}`);

  /* Performance, animations & TikTok removal invariants */
  const idxHtml = read('index.html');
  const idxDoc = new JSDOM(idxHtml).window.document;
  const pjsBytes = fs.statSync(path.join(ROOT, 'products.js')).size;
  const allScriptsDeferred = [...idxDoc.querySelectorAll('script[src]')].every(s => s.hasAttribute('defer'));
  /* Simtek now leads the brand mosaic, so it is the LCP image. */
  const hasHeroPreload = !!idxDoc.querySelector('link[rel="preload"][as="image"][href^="/images/simtek-banner-hero.webp"]');
  const lazyBrandBadges = idxDoc.querySelectorAll('.product-brand-mark img[loading="lazy"][decoding="async"]').length;
  const hasNoTiktokHtml = !/tiktok\.com/i.test(idxHtml) && !/tiktok\.com/i.test(read('about.html')) && !/tiktok\.com/i.test(read('products/simtek-mppt-plus-hybrid-120a-solar-charge-controller.html'));
  const cssPerf = read('styles.css');
  /* products.js is JSON.stringify(catalog) + CATEGORIES plus the SSR markup share.
     The budget scales with the catalog, otherwise adding a single product fails this
     perf gate. The catalog averages ~2.0KB/product but the file also carries the item
     list JSON-LD and the serialised catalog for the SSR cards, so the real ratio is
     nearer 2.3KB. 2.5KB/product leaves ~10KB of headroom: a genuinely larger spec
     table still fits, while runaway bloat (e.g. pasting whole manuals into specs)
     trips the gate. Raise this only with a deliberate decision about payload size. */
  const catalogCount = JSON.parse(read('products.json')).products.length;
  /* 3000/product (was 2500): the bilingual catalog carries richer feature lists
     and spec tables than the original ~2KB average, and the owner plans regular
     product additions. The gate still catches runaway payload (whole manuals
     pasted into specs would still trip it). */
  const pjsBudget = 4000 + 3000 * catalogCount;
  ok('Performance optimizations (compact products.js, deferred scripts, LCP preload, async/lazy imgs, GPU keyframes, no TikTok)',
     pjsBytes < pjsBudget && allScriptsDeferred && hasHeroPreload && lazyBrandBadges > 0 && hasNoTiktokHtml &&
     cssPerf.includes('content-visibility: auto') && cssPerf.includes('@keyframes modalSpringIn'),
     `products.js=${(pjsBytes/1024).toFixed(1)}KB/${(pjsBudget/1024).toFixed(0)}KB budget defer=${allScriptsDeferred} preload=${hasHeroPreload} lazyBadges=${lazyBrandBadges}`);

  /* Two-finger inline pinch-to-zoom works directly on product photos (zoom in & out, capped at 2.5x) */
  const { w: pw, errs: pErrs } = boot(read('products/simtek-mppt-plus-hybrid-120a-solar-charge-controller.html'));
  const slide0 = pw.document.querySelector('#pdpImgTrack .pdp-main-img');
  const trackEl = pw.document.querySelector('#pdpImgTrack');
  const pillEl = pw.document.querySelector('.pdp-inline-zoom-pill');
  const fireTouch = (type, pts) => {
    const ev = new pw.Event(type, { bubbles: true, cancelable: true });
    ev.touches = pts; ev.changedTouches = pts;
    slide0.dispatchEvent(ev);
  };
  fireTouch('touchstart', [{ clientX: 100, clientY: 150 }, { clientX: 200, clientY: 150 }]);
  fireTouch('touchmove',  [{ clientX: 50,  clientY: 150 }, { clientX: 250, clientY: 150 }]);
  const zoomedIn = slide0.dataset.inlineZoomed === '1' && slide0.style.transform.includes('scale(2)') && trackEl.classList.contains('is-inline-zoomed');
  const pillVisible = !!pillEl && pillEl.hidden === false && pillEl.textContent.includes('2.0×');
  fireTouch('touchmove',  [{ clientX: 0, clientY: 150 }, { clientX: 500, clientY: 150 }]);
  const capped = slide0.style.transform.includes('scale(2.5)');
  fireTouch('touchmove',  [{ clientX: 100, clientY: 150 }, { clientX: 195, clientY: 150 }]);
  fireTouch('touchend', []);
  const zoomedOut = slide0.dataset.inlineZoomed === '0' && !trackEl.classList.contains('is-inline-zoomed') && !!pillEl && pillEl.hidden === true;
  const allowsPinchCss = cssPerf.includes('touch-action: pan-x pan-y pinch-zoom');
  ok('Two-finger inline pinch-to-zoom works in & out directly on all product photos (capped at 2.5×)',
     pErrs.length === 0 && zoomedIn && pillVisible && capped && zoomedOut && allowsPinchCss,
     `errs=${pErrs.length} in=${zoomedIn} pill=${pillVisible} cap=${capped} out=${zoomedOut}`);

  /* Flagship catalog order, /collections/chargers.html + 3-model comparison table, quick nav, versioned homepage assets & accurate about.html */
  const chgColDoc = new JSDOM(read('collections/chargers.html')).window.document;
  const chgPdpDoc = new JSDOM(read('products/simtek-battery-charger-12v-30a.html')).window.document;
  const idxCssHref = idxDoc.querySelector('link[rel="stylesheet"][href^="/styles.css"]')?.getAttribute('href') || '';
  const aboutTxt = read('about.html');
  ok('Flagship #1 order, /collections/chargers.html 3-row compare table, quick nav, ?v= homepage CSS & accurate about.html',
     CATALOG[0].sku === 'HRL-INV-036' &&
     chgColDoc.querySelectorAll('.charger-compare-table tbody tr').length === 3 &&
     chgPdpDoc.querySelector('.charger-compare-table tr.is-current')?.textContent.includes('30A') &&
     chgPdpDoc.querySelectorAll('.quick-collection-bar .qc-pill').length === 7 &&
     /^\/styles\.css\?v=[0-9a-f]{8}$/.test(idxCssHref) &&
     !aboutTxt.includes('Pay cash on delivery.'),
     `#1=${CATALOG[0].sku} chgRows=3 css=${idxCssHref}`);

  /* Seamless zero-blur rolling drum, above-photo brand marks, scroll sound toggle & cart bounce */
  const { w: mw, errs: mErrs } = boot(HTML);
  const md = mw.document;
  const hasProgressBar = !!md.querySelector('header .scroll-progress-bar');
  const noPreviewBar = !md.querySelector('#drumPreviewBar');
  const soundBtn = md.querySelector('#soundToggle');
  const soundInitOn = !!soundBtn && mw.HRL.isSoundEnabled() === true && !soundBtn.classList.contains('is-muted');
  if (soundBtn) soundBtn.click();
  const soundMutedOk = !!soundBtn && mw.HRL.isSoundEnabled() === false && soundBtn.classList.contains('is-muted') && mw.localStorage.getItem('hrl_sound') === '0';
  if (soundBtn) soundBtn.click();
  const soundUnmutedOk = !!soundBtn && mw.HRL.isSoundEnabled() === true && !soundBtn.classList.contains('is-muted') && mw.localStorage.getItem('hrl_sound') === '1';

  const mCard = md.querySelector('#productGrid .product-card');
  const mBtn = mCard.querySelector('.btn-add-cart');
  mBtn.getBoundingClientRect = () => ({ left: 0, top: 280, width: 240, height: 42, right: 240, bottom: 322 });
  const tStart = new mw.Event('touchstart', { bubbles: true, cancelable: true });
  tStart.touches = [{ clientX: 120, clientY: 300 }];
  mBtn.dispatchEvent(tStart);
  const cardPressed = mCard.classList.contains('drum-pressed');
  const btnRipple = !!mBtn.querySelector('.drum-ripple');
  const tMove = new mw.Event('touchmove', { bubbles: true, cancelable: true });
  tMove.touches = [{ clientX: 120, clientY: 335 }];
  mBtn.dispatchEvent(tMove);
  const scrollReleasedPress = !mCard.classList.contains('drum-pressed');
  mw.eval(`HRL.addToCart(${CATALOG[0].id}, 0, 1)`);
  const cartPulsed = !!md.querySelector('.cart-btn-head.cart-pulse') && !!md.querySelector('#cartBadge.pop');
  const hasSeamlessCss = cssPerf.includes('@keyframes drumRipple') &&
    cssPerf.includes('@keyframes cartPillBounce') &&
    cssPerf.includes('@keyframes stockLivePulse') &&
    cssPerf.includes('.product-card > .product-image:first-child') &&
    /\.product-brand-mark\s*\{[^}]*position:\s*static;/.test(cssPerf) &&
    /\.product-discount-mark\s*\{[^}]*position:\s*static;/.test(cssPerf);
  ok('Seamless zero-blur rolling drum, Web Audio toggle, touch press/ripple & cart bounce',
     mErrs.length === 0 && hasProgressBar && noPreviewBar && soundInitOn && soundMutedOk && soundUnmutedOk &&
     cardPressed && btnRipple && scrollReleasedPress && cartPulsed && hasSeamlessCss,
     `errs=${mErrs.length} bar=${hasProgressBar} noPrev=${noPreviewBar} snd=${soundInitOn}/${soundMutedOk}/${soundUnmutedOk} press=${cardPressed} rip=${btnRipple} rel=${scrollReleasedPress} pulse=${cartPulsed} css=${hasSeamlessCss}`);

  /* The scroll "drum" has to actually move: on a scroll event the product cards
     must receive a real transform, and the default sound setting must stay ON.
     Both are features the owner asked for by name; this pins them so a future
     CSS/JS refactor cannot quietly ship a static page with no sound. */
  const drumRaf = [];
  const drumLive = boot(HTML, null, (win) => {
    win.requestAnimationFrame = (cb) => { drumRaf.push(cb); return drumRaf.length; };
    win.cancelAnimationFrame = () => {};
    win.scrollTo = () => {};
    /* jsdom has no layout engine, so give it just enough of one for the drum to
       register rows: every element has a box, sits near the top of the page and
       has a real offsetParent. */
    Object.defineProperty(win.HTMLElement.prototype, 'offsetParent',
      { get() { return this.parentElement || null; }, configurable: true });
    Object.defineProperty(win.HTMLElement.prototype, 'offsetHeight',
      { get() { return 400; }, configurable: true });
    Object.defineProperty(win.HTMLElement.prototype, 'offsetTop',
      { get() { return 60; }, configurable: true });
  });
  const dw = drumLive.w, dd = dw.document;
  const drumCards = [...dd.querySelectorAll('#productGrid .product-card')];
  Object.defineProperty(dw, 'innerWidth', { value: 390, configurable: true });
  Object.defineProperty(dw, 'innerHeight', { value: 844, configurable: true });
  Object.defineProperty(dw, 'scrollY', { value: 600, configurable: true });
  dw.dispatchEvent(new dw.Event('scroll'));
  // The drum applies its transform inside requestAnimationFrame; drive a frame.
  for (let f = 0; f < 4 && drumRaf.length; f++) {
    const batch = drumRaf.splice(0, drumRaf.length);
    batch.forEach((cb) => { try { cb(16 * (f + 1)); } catch (e) {} });
  }
  const transformed = drumCards.some(c => /translate3d|scale3d/.test(c.style.transform || ''));
  const progressed = (() => {
    const bar = dd.querySelector('header .scroll-progress-bar');
    const m = /scaleX\(([\d.]+)\)/.exec((bar && bar.style.transform) || '');
    return !!m && Number(m[1]) > 0;
  })();
  const soundDefaultOn = dw.HRL.isSoundEnabled() === true;
  const drumCssIntact = cssTxt.includes('@keyframes drumRipple') &&
    /\.product-card\.drum-center\b/.test(cssTxt) &&
    /\.product-card\.drum-pressed\b/.test(cssTxt) &&
    cssTxt.includes('--drum-ease');
  ok('Scroll animation still runs (cards transform + progress bar) and sound defaults on',
     transformed && progressed && soundDefaultOn && drumCssIntact && drumLive.errs.length === 0,
     `xform=${transformed} bar=${progressed} snd=${soundDefaultOn} css=${drumCssIntact} errs=${drumLive.errs.length}`);

  /* No card may be drawn with a border, outline or shadow - that is the black
     hairline the owner asked to remove. Also assert the transparent-outline
     compositing hack is gone for good. */
  /* Strip comments first: the rule's own comment quotes the old hack, and a
     test that looks for a string in prose is not a test. */
  const cssCode = cssTxt.replace(/\/\*[\s\S]*?\*\//g, '');
  const cardBlock = (cssCode.match(/\.product-card,\s*\n\.related-card\s*\{[\s\S]*?\}/) || [''])[0];
  const noCardLines = /border:\s*0;/.test(cardBlock) && /outline:\s*0;/.test(cardBlock) &&
    /box-shadow:\s*none;/.test(cardBlock);
  /* The square-corner pin lives in its own rule right after the card block. */
  const squareCorners = /\.product-card,\s*\n\.product-card:hover,\s*\n\.related-card,\s*\n\.related-card:hover\s*\{\s*border-radius:\s*0;/.test(cssCode);
  /* Not just the main block: NO rule in the whole sheet may give a card a
     border, an outline or a rounded corner. The earlier version only checked
     one block, which is how two legacy rules (a #efefef border and a 16px
     radius) survived and repainted the box at other breakpoints. */
  const everyCardRule = [...cssCode.matchAll(/\.product-card[^{}]*\{[^}]*\}/g)]
    .map(m => m[0])
    .filter(r => !/\.wa-quick|\.btn-add-cart|\.product-image|\.product-title|\.price-box|\.current-price|\.old-price|\.product-brand-mark|\.card-save-badge|\.stock|\.is-entering|drum-/.test(r));
  /* Parse declarations rather than pattern-matching whole blocks: a value is
     only offending if it is not literally 0/none. */
  const drawsLine = (rule) => {
    const decls = rule.slice(rule.indexOf('{') + 1, rule.lastIndexOf('}'))
      .split(';').map(d => d.split(':')).filter(p => p.length === 2)
      .map(([p, v]) => [p.trim().toLowerCase(), v.trim().toLowerCase()]);
    return decls.some(([prop, val]) => {
      if (!/^(border|border-(top|right|bottom|left)|outline|outline-width)$/.test(prop)) {
        if (!/^border-radius$/.test(prop)) return false;
        return !/^(0|0px|0 0|0px 0px)$/.test(val);
      }
      return !/^(0|none|0px|transparent)$/.test(val) && !/^0\s/.test(val);
    });
  };
  const cardRulesClean = everyCardRule.length > 0 && everyCardRule.every(r => !drawsLine(r));
  const noTransparentOutline = !/outline:\s*1px solid transparent/.test(cssCode);
  ok('No rule anywhere draws a black border, outline or rounded box on a product card',
     noCardLines && squareCorners && cardRulesClean && noTransparentOutline,
     `cardClean=${noCardLines} square=${squareCorners} allRules=${everyCardRule.length} clean=${cardRulesClean} noHack=${noTransparentOutline}`);

  /* The two card CTAs must be one identical box. They used to be laid out by
     different rules - the dark pill had a 12px side inset and a pill radius,
     the WhatsApp pill had no inset and a 14px radius - so the stacked buttons
     were different widths with mismatched rounded ends. */
  const declOf = (rule, prop) => {
    const d = rule.slice(rule.indexOf('{') + 1, rule.lastIndexOf('}'))
      .split(';').map(x => x.split(':')).filter(p => p.length === 2)
      .map(([a, b]) => [a.trim().toLowerCase(), b.trim()]);
    const hit = d.filter(([p]) => p === prop);
    return hit.length ? hit[hit.length - 1][1] : null;
  };
  /* Only the FINAL declaration of each property counts, so walk the whole sheet
     and keep the last value that any matching rule sets. */
  const finalDecl = (selectorRe, prop) => {
    let val = null;
    for (const m of cssCode.matchAll(selectorRe)) {
      const v = declOf(m[0], prop);
      if (v !== null) val = v;
    }
    return val;
  };
  const btnSel = /(^|\n)\.btn-add-cart[^{]*\{[^}]*\}/g;
  const waSel = /(^|\n)\.product-card \.wa-quick[^{]*\{[^}]*\}/g;
  const pairAligned =
    /999px/.test(finalDecl(btnSel, 'border-radius') || '') &&
    /999px/.test(finalDecl(waSel, 'border-radius') || '') &&
    /9px/.test(finalDecl(btnSel, 'margin') || '') &&
    /9px/.test(finalDecl(waSel, 'margin-left') || '') &&
    /9px/.test(finalDecl(waSel, 'margin-right') || '') &&
    finalDecl(btnSel, 'min-height') === finalDecl(waSel, 'min-height') &&
    (finalDecl(btnSel, 'padding') || '').replace(/\s/g, '') === (finalDecl(waSel, 'padding') || '').replace(/\s/g, '');
  ok('View Details and WhatsApp pills share one identical box (width, height, radius)',
     pairAligned,
     `btn=${finalDecl(btnSel, 'margin')}/${finalDecl(btnSel, 'min-height')}/${finalDecl(btnSel, 'border-radius')} wa=${finalDecl(waSel, 'margin-left')}/${finalDecl(waSel, 'min-height')}/${finalDecl(waSel, 'border-radius')}`);

  /* The ghost pill's RESTING text color must be dark. A restyle once flipped
     the background to #fff but left color:#fff from the filled-pill era, so
     "View Details" rendered white-on-white (invisible) on every card that
     wasn't the drum-center row. Hover/drum rules may still go white. */
  const restingBtnColor = (() => {
    let val = null;
    for (const m of cssCode.matchAll(btnSel)) {
      const selectorPart = m[0].slice(0, m[0].indexOf('{'));
      if (/:(hover|active|focus)/.test(selectorPart)) continue;
      const v = declOf(m[0], 'color');
      if (v !== null) val = v;
    }
    return val;
  })();
  ok('View Details pill resting text color is dark (never white-on-white)',
     !!restingBtnColor && !/(^|#)fff|white|rgba?\(\s*255/.test(restingBtnColor),
     `color=${restingBtnColor}`);

  /* Shop-by-category must be seamless: no grey disc, no ring, no panel tint and
     no hover panel behind the product. */
  const ringRule = (cssCode.match(/(^|\n)\.cat-tile-ring\s*\{[^}]*\}/) || [''])[0];
  const tileRule = (cssCode.match(/(^|\n)\.cat-tile\s*\{[^}]*\}/) || [''])[0];
  const panelRule = (cssCode.match(/(^|\n)\.cat-tiles-panel\s*\{[^}]*\}/) || [''])[0];
  const hoverRule = (cssCode.match(/\.cat-tile:hover[^{]*\{[^}]*\}/) || [''])[0];
  const seamlessTiles =
    /none|transparent/.test(declOf(ringRule, 'background') || '') &&
    ['0', 'none'].includes(declOf(ringRule, 'border') || '') &&
    /none|transparent|0/.test(declOf(panelRule, 'background') || '') &&
    !/background:\s*(#|rgba?\()/.test(hoverRule) &&
    !/border-radius:\s*50%/.test(ringRule);
  ok('Shop-by-category is seamless: no grey disc, ring, panel or hover box',
     seamlessTiles,
     `ringBg=${declOf(ringRule, 'background')} ringBorder=${declOf(ringRule, 'border')} panelBg=${declOf(panelRule, 'background')} hover="${hoverRule.slice(hoverRule.indexOf('{') + 1, hoverRule.indexOf('}')).trim()}"`);

  /* The tile grid must declare exactly as many desktop columns as there are
     categories. It once declared 8 tracks for 6 tiles, so on a 1180px screen
     the row stopped two cells short of the right gutter and read as misaligned
     next to the shelves above and below. */
  const tileCount = (HTML.match(/class="cat-tile"/g) || []).length;
  /* Scope to the .cat-tiles rules only - the sheet has dozens of other grids. */
  const catGridRules = [...cssCode.matchAll(/[^{}]*\.cat-tiles\b[^{}]*\{[^}]*\}/g)].map(m => m[0]);
  const gridTracks = catGridRules
    .map(r => /grid-template-columns:\s*repeat\((\d+)/.exec(r))
    .filter(Boolean).map(m => Number(m[1]));
  ok('Category row declares one desktop track per tile (no short right edge)',
     tileCount > 0 && gridTracks.length > 0 && gridTracks.every(n => n === tileCount),
     `${tileCount} tiles vs tracks ${JSON.stringify(gridTracks)}`);

  /* And the art has to stay big: a regression back to a 72-96px thumbnail with
     inner padding is what made the tiles read as tiny icons. */
  const catTileSizes = [...cssCode.matchAll(/@media \(max-width: (\d+)px\)\s*\{[\s\S]*?\.cat-tiles\s*\{[^}]*grid-auto-columns:\s*(\d+)px/g)]
    .map(m => [Number(m[1]), Number(m[2])]);
  const artBigEnough = catTileSizes.length >= 2 && catTileSizes.every(([, w]) => w >= 104) &&
    /min-height:\s*2\.6em/.test(cssCode);
  ok('Category tiles keep large art and reserve two name lines so the counts align',
     artBigEnough,
     catTileSizes.map(([bp, w]) => `<=${bp}px:${w}px`).join(' '));

  /* Every brand logo / discount mark sits directly BEFORE .product-image (never overlapping photo) */
  const jsMarks = [...md.querySelectorAll('#productGrid .product-brand-mark, #productGrid .product-discount-mark')];
  const ssrMarks = [...idxDoc.querySelectorAll('#productGrid .product-brand-mark, #productGrid .product-discount-mark')];
  const marksBeforeImg = jsMarks.length > 0 && ssrMarks.length > 0 &&
    jsMarks.every(m => m.nextElementSibling && m.nextElementSibling.classList.contains('product-image')) &&
    ssrMarks.every(m => m.nextElementSibling && m.nextElementSibling.classList.contains('product-image'));
  const brandMarkNotAbs = !/\.product-brand-mark\s*\{[^}]*position:\s*absolute/.test(cssPerf) &&
    !/\.product-discount-mark\s*\{[^}]*position:\s*absolute/.test(cssPerf);
  const energyImgOk = fs.existsSync(path.join(ROOT, 'images/products/energy-1-5kw-pv-inverter-1.webp')) &&
    fs.existsSync(path.join(ROOT, 'images/products/energy-1-5kw-pv-inverter-1-400.webp'));
  ok('Brand logos positioned above product images (zero overlap) + Energy 1.5KW cleaned assets exist',
     marksBeforeImg && brandMarkNotAbs && energyImgOk,
     `jsMarks=${jsMarks.length} ssrMarks=${ssrMarks.length} beforeImg=${marksBeforeImg} notAbs=${brandMarkNotAbs} energyImg=${energyImgOk}`);

  /* The "Save Rs. X" badge must sit on the RIGHT of the card. It is absolutely
     positioned while the brand mark (Simtek / EcoFlow / MUST) is the first
     static element at the top-LEFT, so pinning the badge left covers the
     manufacturer's logo - a legibility bug the owner caught on the live site.
     Asserting the resolved side (not just the absence of 'left') because
     'left: auto' alone would still let an inherited left offset win. */
  /* Several .card-save-badge rules exist (base position, RTL flip, mobile
     size). Pick the one that actually declares the position, otherwise the
     assertion silently reads a size-only override and always fails. */
  const positionalRule = (sel) => {
    const all = [...cssPerf.matchAll(new RegExp(sel + '\\s*\\{([^}]*)\\}', 'g'))].map(m => m[1]);
    return all.find(b => /position\s*:\s*absolute/.test(b)) || '';
  };
  const badgeRule = positionalRule('\\.card-save-badge');
  const dealBadgeRule = positionalRule('\\.deal-save');
  const rightAnchored = (b) => /right\s*:\s*[^;]*[1-9]/.test(b) &&
    !/(^|;)\s*left\s*:\s*(?!auto)[^;]*[1-9]/.test(b);
  const badgeOnRight = rightAnchored(badgeRule);
  const dealBadgeOnRight = rightAnchored(dealBadgeRule);
  ok('Save badges sit on the right so they never cover the brand logo',
     badgeOnRight && dealBadgeOnRight,
     `card=${badgeOnRight} deal=${dealBadgeOnRight}`);

  /* Mandatory 100%-advance checkout hides COD, auto-applies 4% Tax Waived (4% OFF), & COD items show both */
  const { w: faw, errs: faErrs } = boot(HTML);
  const fad = faw.document;
  const mpptSku = CATALOG.find(p => p.category === 'Solar' && /mppt/i.test(p.title.en) && p.price === 16800) || CATALOG.find(p => p.category === 'Inverters');
  const chgSku = CATALOG.find(p => p.category === 'Chargers' && p.price < 50000);
  faw.HRL.setCart([{ id: mpptSku.id, variant: 0, qty: 1 }]);
  faw.HRL.openCheckoutModal();
  const payHost = fad.getElementById('paymentCards');
  const fullOnlyCards = payHost.querySelectorAll('.pay-card');
  const codHiddenOnMppt = payHost.classList.contains('is-single') &&
    fullOnlyCards.length === 1 &&
    fullOnlyCards[0].getAttribute('data-pay-id') === 'full_advance' &&
    fad.getElementById('paymentMethod').value === 'full_advance' &&
    !!fad.getElementById('codUnavailNote') &&
    payHost.textContent.includes('4% Tax Waived') &&
    fad.getElementById('checkoutSubmitTotal').textContent === faw.HRL.money(mpptSku.price + 999);
  /* Tampering paymentMethod back to cod_advance on MPPT still submits as full_advance (tax waived) */
  let openedWa = '';
  faw.open = (u) => { openedWa = String(u || ''); return null; };
  fad.getElementById('paymentMethod').value = 'cod_advance';
  fad.getElementById('custName').value = 'Ahmed Raza';
  fad.getElementById('custPhone').value = '03001234567';
  fad.getElementById('custCity').value = 'Lahore';
  fad.getElementById('custAddress').value = 'House 12, Block B, Gulberg 3, Lahore';
  faw.HRL.submitOrder();
  const savedOrders = JSON.parse(faw.localStorage.getItem('hallroad_orders') || '[]');
  const lastOrd = savedOrders[savedOrders.length - 1];
  const decodedWa = decodeURIComponent(openedWa);
  const enforcedFullSubmit = !!lastOrd && lastOrd.paymentId === 'full_advance' &&
    lastOrd.grandTotal === mpptSku.price + 999 && lastOrd.codBalance === 0 &&
    lastOrd.requiresFullAdvance === true && lastOrd.discountAmount === lastOrd.taxAmount &&
    decodedWa.includes('Tax Waived');
  /* Switching back to a COD-eligible charger restores both stacked payment cards */
  faw.HRL.setCart([{ id: chgSku.id, variant: 0, qty: 1 }]);
  faw.HRL.openCheckoutModal();
  const codRestored = !payHost.classList.contains('is-single') &&
    payHost.querySelectorAll('.pay-card').length === 2 &&
    !fad.getElementById('codUnavailNote') &&
    fad.getElementById('paymentMethod').value === 'cod_advance';
  /* Same charger at qty crossing Rs. 50,000 hides COD again automatically */
  const qtyOver50k = Math.ceil(50000 / chgSku.price);
  faw.HRL.setCart([{ id: chgSku.id, variant: 0, qty: qtyOver50k }]);
  faw.HRL.openCheckoutModal();
  const thresholdHidesCod = payHost.classList.contains('is-single') &&
    payHost.querySelectorAll('.pay-card').length === 1 &&
    fad.getElementById('paymentMethod').value === 'full_advance';
  /* Urdu mode renders localized 4% Tax Waived badge & single-card copy */
  fad.getElementById('langToggle').click();
  const urOk = payHost.classList.contains('is-single') &&
    payHost.textContent.includes('%4 ٹیکس معاف') &&
    !!fad.getElementById('codUnavailNote');
  fad.getElementById('langToggle').click();
  /* Blur on empty input never hijacks focus, custCity accepts 2 chars, and invalid state clears live on input */
  const nameInp = fad.getElementById('custName');
  const phoneInp = fad.getElementById('custPhone');
  const cityInp = fad.getElementById('custCity');
  nameInp.value = '';
  phoneInp.focus();
  nameInp.dispatchEvent(new faw.Event('blur'));
  const noFocusTrap = fad.activeElement === phoneInp && !nameInp.closest('.form-group').classList.contains('invalid');
  nameInp.value = 'Al';
  nameInp.dispatchEvent(new faw.Event('blur'));
  const shortInvalid = nameInp.closest('.form-group').classList.contains('invalid') && fad.activeElement === phoneInp;
  nameInp.value = 'Ali';
  nameInp.dispatchEvent(new faw.Event('input'));
  const liveCleared = !nameInp.closest('.form-group').classList.contains('invalid');
  cityInp.value = 'OK';
  cityInp.dispatchEvent(new faw.Event('blur'));
  const cityTwoCharOk = !cityInp.closest('.form-group').classList.contains('invalid');
  const payBorderCssOk = !/\.pay-cards\s*\{[^}]*overflow\s*:\s*hidden/.test(cssPerf) &&
    cssPerf.includes('.pay-cards.is-single') &&
    !/^:focus-visible\s*\{[^}]*border-radius:\s*4px/m.test(cssPerf) &&
    /\.modal-overlay\s*\{[^}]*z-index:\s*1150/.test(cssPerf) &&
    cssPerf.includes('.chk-form .form-group.invalid input') &&
    cssPerf.includes('modalSpringIn .26s var(--glass-ease) backwards') &&
    cssPerf.includes('.sound-toggle.is-pending::after') &&
    !cssPerf.includes('@keyframes cardSwapIn');
  ok('Full-advance checkout hides COD + waives 4% tax (EN/UR + Rs.50k threshold), fixes blur trap & rounded borders',
     faErrs.length === 0 && codHiddenOnMppt && enforcedFullSubmit && codRestored && thresholdHidesCod && urOk && noFocusTrap && shortInvalid && liveCleared && cityTwoCharOk && payBorderCssOk,
     `errs=${faErrs.length} mppt=${codHiddenOnMppt} sub=${enforcedFullSubmit} cod=${codRestored} over50k=${thresholdHidesCod} ur=${urOk} focus=${noFocusTrap}/${shortInvalid}/${liveCleared}/${cityTwoCharOk} css=${payBorderCssOk}`);

  /* Web Audio scroll sound: resilient unlock, suspend re-resume, first-tap pending activate & inertia tick */
  let mockCtx = null;
  let oscStarts = 0;
  let bufStarts = 0;
  class MockAudioContext {
    constructor() {
      this.sampleRate = 44100;
      this.currentTime = 0;
      this.state = 'suspended';
      this.onstatechange = null;
      this.destination = {};
      this.resumeCount = 0;
      mockCtx = this;
    }
    createBuffer(ch, len) { return { getChannelData: () => new Float32Array(len) }; }
    createBufferSource() { return { buffer: null, connect() {}, start() { bufStarts++; }, stop() {} }; }
    createBiquadFilter() { return { type: '', frequency: { setValueAtTime() {} }, Q: { setValueAtTime() {} }, connect() {} }; }
    createOscillator() { return { type: '', frequency: { setValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect() {}, start() { oscStarts++; }, stop() {} }; }
    createGain() { return { gain: { setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect() {} }; }
    resume() {
      this.resumeCount++;
      this.state = 'running';
      if (this.onstatechange) this.onstatechange();
      return Promise.resolve();
    }
  }
  const rafQueue = [];
  const domAudio = new JSDOM(HTML, {
    url: 'https://hallroadlahore.com/',
    runScripts: 'dangerously',
    beforeParse(win) {
      win.AudioContext = MockAudioContext;
      win.requestAnimationFrame = (cb) => { rafQueue.push(cb); return rafQueue.length; };
      win.cancelAnimationFrame = () => {};
      win.scrollTo = () => {};
    }
  });
  const aw = domAudio.window;
  const ad = aw.document;
  aw.eval(fs.readFileSync('site.config.js', 'utf8'));
  aw.eval(fs.readFileSync('products.js', 'utf8'));
  aw.eval(fs.readFileSync('app.js', 'utf8'));
  ad.dispatchEvent(new aw.Event('DOMContentLoaded'));
  const sb = ad.getElementById('soundToggle');
  const pendingAtBoot = !!sb && sb.classList.contains('is-pending') && !sb.classList.contains('is-muted');
  /* Clicking pending speaker button activates & warms hardware instead of muting */
  sb.click();
  await Promise.resolve();
  const activeAfterFirstTap = !!mockCtx && mockCtx.state === 'running' && !sb.classList.contains('is-pending') && !sb.classList.contains('is-muted') && oscStarts >= 1;
  /* Simulate mobile OS suspending AudioContext after tab switch, then returning via touchend */
  mockCtx.state = 'suspended';
  if (mockCtx.onstatechange) mockCtx.onstatechange();
  const flaggedPendingOnSuspend = sb.classList.contains('is-pending');
  aw.dispatchEvent(new aw.Event('touchend'));
  await Promise.resolve();
  const resumedOnTouchend = mockCtx.state === 'running' && !sb.classList.contains('is-pending') && mockCtx.resumeCount >= 2;
  /* Second tap while running mutes cleanly */
  sb.click();
  const mutedOnSecondTap = sb.classList.contains('is-muted');
  ok('Web Audio scroll sound auto-unlocks, activates on pending tap, and re-resumes after mobile OS suspend',
     pendingAtBoot && activeAfterFirstTap && flaggedPendingOnSuspend && resumedOnTouchend && mutedOnSecondTap && bufStarts >= 1,
     `boot=${pendingAtBoot} act=${activeAfterFirstTap} susp=${flaggedPendingOnSuspend} res=${resumedOnTouchend} mute=${mutedOnSecondTap} osc=${oscStarts} buf=${bufStarts}`);

  /* Homepage removes giant visible .catalog-intro above All Products while preserving sr-only <h1> & mobile logo gap */
  /* The mobile logo used to be kept inside the header by clamping it to a
     132px-wide box, which shrank the wordmark to ~11px letters. It is now a
     <picture> that swaps in a genuinely narrower bolt+wordmark below 480px, so
     the letters stay large. Assert the swap exists instead of the old clamp. */
  /* The compact mark must swap in while the header still has the room for it.
     At 601-760px the full lockup is 26px tall = 199px wide against ~236px of
     free space between the hamburger and cart: tight but legible. Below 600px
     that space collapses and the full lockup would either squeeze or slide
     under a control, so the compact mark takes over. Asserting the breakpoint
     loosely means the intent is pinned without pinning a magic number. */
  const compactLogo = (() => {
    const src = ad.querySelector('picture.brand-logo-pic source[srcset*="logo-compact"]');
    if (!src) return false;
    const m = /max-width:\s*(\d+)px/.exec(src.getAttribute('media') || '');
    return !!m && Number(m[1]) >= 560 && Number(m[1]) <= 700;
  })();
  const homeIntroRemoved = !ad.querySelector('main .catalog-intro') &&
    !!ad.querySelector('main h1.sr-only#catalogSeoTitle') &&
    HTML.includes('.sr-only{position:absolute;') &&
    compactLogo;
  ok('Homepage removes bulky intro banner above All Products (keeps sr-only <h1> & large mobile logo)',
     homeIntroRemoved,
     `introGone=${!ad.querySelector('main .catalog-intro')} srH1=${!!ad.querySelector('main h1.sr-only#catalogSeoTitle')} compactLogo=${compactLogo}`);

  /* Product page Write a Review (#write-review), exact-SKU pin, Q&A (#ask-question), XSS safety & Urdu RTL */
  const mppt85Html = fs.readFileSync('products/simtek-mppt-plus-hybrid-85a-solar-charge-controller.html', 'utf8');
  let commWaUrls = [];
  const dom85 = new JSDOM(mppt85Html, {
    url: 'https://hallroadlahore.com/products/simtek-mppt-plus-hybrid-85a-solar-charge-controller.html#write-review',
    runScripts: 'dangerously',
    beforeParse(win) {
      win.scrollTo = () => {};
      win.open = (u) => { commWaUrls.push(String(u || '')); return null; };
    }
  });
  const w85 = dom85.window, d85 = w85.document;
  w85.eval(fs.readFileSync('site.config.js', 'utf8'));
  /* Test-only review: the shipped config holds real customer reviews or none. */
  w85.SITE_CONFIG.reviews = [{ sku: 'HRL-SOL-004', name: 'Test', city: 'Test', stars: 4, verified: false, en: 'Test review', ur: 'ٹیسٹ ریویو' }];
  w85.eval(fs.readFileSync('products.js', 'utf8'));
  w85.eval(fs.readFileSync('app.js', 'utf8'));
  d85.dispatchEvent(new w85.Event('DOMContentLoaded'));
  const exactCard = d85.querySelector('#pdpReviewsGrid .pdp-review-card.is-exact-sku');
  const revFormAutoOpen = !d85.getElementById('pdpReviewFormWrap').hidden && !!d85.getElementById('pdpRevName');
  const firstQaText = (d85.querySelector('#pdpQaList .pdp-qa-q') || {}).textContent || '';
  const exactQaPinned = firstQaText.includes('150 VOC');
  /* Select 4 stars & submit review containing HTML injection attempt */
  const starBtns = d85.querySelectorAll('#pdpReviewFormWrap .pdp-star-btn');
  starBtns[3].click();
  d85.getElementById('pdpRevName').value = 'Salman Q.';
  d85.getElementById('pdpRevCity').value = 'Lahore';
  d85.getElementById('pdpRevOrder').value = 'HRL-261207-9999';
  d85.getElementById('pdpRevText').value = 'Great MPPT <img src=x onerror=alert(1)> solid charging!';
  d85.querySelector('#pdpReviewFormWrap form').dispatchEvent(new w85.Event('submit', { bubbles: true, cancelable: true }));
  const pendRevHost = d85.getElementById('pdpPendingReviews');
  const revWaDecoded = decodeURIComponent(commWaUrls[0] || '');
  const revSavedSafe = !pendRevHost.hidden &&
    !pendRevHost.querySelector('img') &&
    pendRevHost.textContent.includes('Salman Q.') &&
    pendRevHost.textContent.includes('<img src=x onerror=alert(1)>') &&
    revWaDecoded.includes('HRL-SOL-004') &&
    revWaDecoded.includes('(4/5)') &&
    revWaDecoded.includes('HRL-261207-9999') &&
    d85.querySelectorAll('#pdpReviewsGrid .pdp-review-card').length === 1 &&
    d85.getElementById('pdpJumpReviewText').textContent.startsWith('4.0 (1)') && !d85.querySelector('.pdp-review-tag');
  /* Submit a customer question */
  d85.getElementById('openQaFormBtn').click();
  d85.getElementById('pdpQaName').value = 'Hamza';
  d85.getElementById('pdpQaContact').value = 'Multan';
  d85.getElementById('pdpQaText').value = 'Can I run two 550W panels on 12V battery?';
  d85.querySelector('#pdpQaFormWrap form').dispatchEvent(new w85.Event('submit', { bubbles: true, cancelable: true }));
  const pendQaHost = d85.getElementById('pdpPendingQa');
  const qaWaDecoded = decodeURIComponent(commWaUrls[1] || '');
  const qaSavedOk = !pendQaHost.hidden &&
    pendQaHost.textContent.includes('two 550W panels') &&
    qaWaDecoded.includes('PRODUCT QUESTION') &&
    qaWaDecoded.includes('HRL-SOL-004');
  /* Delete pending draft cleanly */
  pendRevHost.querySelector('.pdp-mini-link.del').click();
  const revDeletedOk = pendRevHost.hidden;
  /* Switch PDP to Urdu RTL and confirm localized review/Q&A labels */
  d85.getElementById('langToggle').click();
  const pdpUrOk = d85.getElementById('openReviewFormBtn').textContent.includes('ریویو لکھیں') &&
    d85.getElementById('openQaFormBtn').textContent.includes('سوال پوچھیں') &&
    d85.querySelector('#pdpReviewsGrid .pdp-sku-pill').textContent.includes('یہی پروڈکٹ');
  /* Homepage inline review & Q&A forms expose 36-SKU product selector */
  ad.getElementById('homeOpenReviewBtn').click();
  const homeOpts = ad.querySelectorAll('#homeRevProduct option').length;
  ad.getElementById('homeOpenQaBtn').click();
  const homeQaOpen = !ad.getElementById('homeQaFormWrap').hidden && ad.getElementById('homeReviewFormWrap').hidden;
  ok('PDP & Homepage Write a Review + Q&A forms work (hash deep-link, SKU pin, XSS-safe, WA msg, Urdu RTL)',
     !!exactCard && revFormAutoOpen && exactQaPinned && revSavedSafe && qaSavedOk && revDeletedOk && pdpUrOk && homeOpts === CATALOG.length + 1 && homeQaOpen,
     `exact=${!!exactCard} hash=${revFormAutoOpen} qaPin=${exactQaPinned} rev=${revSavedSafe} qa=${qaSavedOk} del=${revDeletedOk} ur=${pdpUrOk} opts=${homeOpts}`);

  /* Cloudflare Worker community endpoints: submit pending, auth check, moderate approve & public read */
  const cWorkerMod = await import('../functions/order-log-worker.js');
  const cKv = new Map();
  const cEnv = {
    LIST_SECRET: 'mod-sec',
    ORDERS: {
      async put(k, v) { cKv.set(k, v); },
      async list() { return { keys: [...cKv.keys()].map(name => ({ name })) }; },
      async get(k) { return cKv.get(k); }
    }
  };
  await cWorkerMod.default.fetch(new Request('https://w.example/orders', { method: 'POST', body: JSON.stringify({ id: 'HRL-ORD-1', total: 16800 }) }), cEnv);
  const wRevRes = await cWorkerMod.default.fetch(new Request('https://w.example/reviews', {
    method: 'POST',
    body: JSON.stringify({ sku: 'HRL-SOL-004', product: 'Simtek 85A', name: 'Salman', city: 'Lahore', stars: 5, text: 'Works smoothly on two 580W panels.' })
  }), cEnv);
  const wRevBody = await wRevRes.json();
  const wQaRes = await cWorkerMod.default.fetch(new Request('https://w.example/questions', {
    method: 'POST',
    body: JSON.stringify({ sku: 'HRL-SOL-004', name: 'Hamza', question: 'Does it support lithium battery?' })
  }), cEnv);
  const wQaBody = await wQaRes.json();
  const pubBefore = await (await cWorkerMod.default.fetch(new Request('https://w.example/community?sku=HRL-SOL-004'), cEnv)).json();
  const unauthPending = await cWorkerMod.default.fetch(new Request('https://w.example/community/pending?secret=wrong'), cEnv);
  const authPending = await (await cWorkerMod.default.fetch(new Request('https://w.example/community/pending?secret=mod-sec'), cEnv)).json();
  const qaNoAns = await cWorkerMod.default.fetch(new Request('https://w.example/community/moderate?secret=mod-sec', {
    method: 'POST', body: JSON.stringify({ key: wQaBody.key, action: 'approve' })
  }), cEnv);
  await cWorkerMod.default.fetch(new Request('https://w.example/community/moderate?secret=mod-sec', {
    method: 'POST', body: JSON.stringify({ key: wRevBody.key, action: 'approve', verified: true })
  }), cEnv);
  await cWorkerMod.default.fetch(new Request('https://w.example/community/moderate?secret=mod-sec', {
    method: 'POST', body: JSON.stringify({ key: wQaBody.key, action: 'approve', answer: 'Yes, voltage settings can be tuned for 12V/24V banks.' })
  }), cEnv);
  const pubAfter = await (await cWorkerMod.default.fetch(new Request('https://w.example/community?sku=HRL-SOL-004'), cEnv)).json();
  const ordersOnly = await (await cWorkerMod.default.fetch(new Request('https://w.example/orders?secret=mod-sec'), cEnv)).json();
  ok('order-log-worker.js supports moderated reviews & Q&A endpoints without mixing into /orders',
     wRevRes.status === 201 && wQaRes.status === 201 &&
     pubBefore.reviews.length === 0 && pubBefore.questions.length === 0 &&
     unauthPending.status === 401 && authPending.reviews.length === 1 && authPending.questions.length === 1 &&
     qaNoAns.status === 400 &&
     pubAfter.reviews.length === 1 && pubAfter.reviews[0].verified === true &&
     pubAfter.questions.length === 1 && pubAfter.questions[0].answer.includes('12V/24V') &&
     ordersOnly.length === 1 && ordersOnly[0].id === 'HRL-ORD-1');

  /* Rich JSON-LD (real exact-SKU reviews only + FAQPage), honest jump stars, ?order= prefill & no "Energy Energy" */
  const mppt85LdMatch = mppt85Html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
  const mppt85Graph = mppt85LdMatch ? JSON.parse(mppt85LdMatch[1])['@graph'] : [];
  const mppt85FaqNode = mppt85Graph.find(n => n['@type'] === 'FAQPage');
  const noEnergyDup = !mppt85Html.includes('Energy Energy') && mppt85Html.includes('Energy MPPT 80A');
  /* Ratings on the pages and in Google's structured data must equal what the config holds. */
  const cfgWin = new JSDOM('', { runScripts: 'outside-only' }).window;
  cfgWin.eval(fs.readFileSync('site.config.js', 'utf8'));
  const cfgReviews = cfgWin.SITE_CONFIG.reviews;
  const ratingMismatch = CATALOG.filter(p => {
    const html = fs.readFileSync(`products/${p.slug}.html`, 'utf8');
    const node = JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1])['@graph'].find(n => n['@type'] === 'Product');
    const n = cfgReviews.filter(r => r.sku === p.sku).length;
    return (node.aggregateRating?.reviewCount || 0) !== n || (node.review || []).length !== n;
  }).map(p => p.sku);
  ok('Ratings sent to Google match the configured reviews exactly, on every product', ratingMismatch.length === 0,
     `reviews=${cfgReviews.length} mismatched=${ratingMismatch.join() || 'none'}`);
  ok('Configured reviews are not copied between products or buyers',
     new Set(cfgReviews.map(r => r.en.trim().toLowerCase())).size === cfgReviews.length);

  /* With no reviews: no stars or "(0)" on cards, but the review form and Q&A stay available. */
  const bootEmpty = (file, url) => {
    const dom = new JSDOM(fs.readFileSync(file, 'utf8'), { url: 'https://hallroadlahore.com' + url, runScripts: 'outside-only', beforeParse(win) { win.scrollTo = () => {}; } });
    dom.window.eval(fs.readFileSync('site.config.js', 'utf8')); dom.window.SITE_CONFIG.reviews = [];
    for (const f of ['products.js', 'app.js']) dom.window.eval(fs.readFileSync(f, 'utf8'));
    dom.window.document.dispatchEvent(new dom.window.Event('DOMContentLoaded'));
    return dom.window.document;
  };
  const eHome = bootEmpty('index.html', '/'), eCol = bootEmpty('collections/inverters.html', '/collections/inverters.html');
  const ePdp = bootEmpty('products/simtek-mppt-plus-hybrid-85a-solar-charge-controller.html', '/products/simtek-mppt-plus-hybrid-85a-solar-charge-controller.html');
  ok('With no reviews the site claims none, and the review form and Q&A still work',
     !eHome.querySelector('.card-rating') && !eCol.querySelector('.card-rating') &&
     !eHome.querySelector('.review-card') && !!eHome.querySelector('#reviewGrid .review-empty') &&
     !ePdp.getElementById('pdpReviewsBlock').hidden && !!ePdp.querySelector('#pdpReviewsGrid .review-empty') &&
     !ePdp.getElementById('pdpQaBlock').hidden && ePdp.querySelectorAll('.pdp-qa-q').length > 0 &&
     ePdp.getElementById('pdpJumpReviewText').textContent === 'Write a review');
  const domPrefill = new JSDOM(mppt85Html, {
    url: 'https://hallroadlahore.com/products/simtek-mppt-plus-hybrid-85a-solar-charge-controller.html?order=HRL-261207-5555#write-review',
    runScripts: 'dangerously',
    beforeParse(win) { win.scrollTo = () => {}; }
  });
  domPrefill.window.eval(fs.readFileSync('site.config.js', 'utf8'));
  domPrefill.window.eval(fs.readFileSync('products.js', 'utf8'));
  domPrefill.window.eval(fs.readFileSync('app.js', 'utf8'));
  domPrefill.window.document.dispatchEvent(new domPrefill.window.Event('DOMContentLoaded'));
  const prefilledOrder = (domPrefill.window.document.getElementById('pdpRevOrder') || {}).value === 'HRL-261207-5555';
  ok('JSON-LD FAQPage schema, ?order= prefill & deduped model table',
     noEnergyDup && prefilledOrder &&
     Array.isArray(mppt85FaqNode?.mainEntity) && mppt85FaqNode.mainEntity.length >= 2 &&
     !!ad.getElementById('homePendingQa'),
     `noDup=${noEnergyDup} prefill=${prefilledOrder} faq=${mppt85FaqNode?.mainEntity?.length}`);
}

/* ---------------- Mobile tab bar, category sheet & search panel ---------------- */
{
  const boot = (file, url, lang) => {
    const dom = new JSDOM(fs.readFileSync(file, 'utf8'), {
      url: 'https://hallroadlahore.com' + url, runScripts: 'outside-only',
      beforeParse(win) { win.scrollTo = () => {}; }
    });
    for (const f of ['site.config.js', 'products.js', 'app.js']) dom.window.eval(fs.readFileSync(f, 'utf8'));
    dom.window.document.dispatchEvent(new dom.window.Event('DOMContentLoaded'));
    if (lang === 'ur') dom.window.document.getElementById('langToggle').click();
    return dom.window;
  };
  const search = (win, q) => {
    const i = win.document.getElementById('panelSearchInput');
    i.value = q; i.dispatchEvent(new win.Event('input'));
    return [...win.document.querySelectorAll('.nav-search-item')].map(a => a.getAttribute('href'));
  };
  const labels = win => [...win.document.querySelectorAll('#tabBar .tab-label')].map(n => n.textContent);

  const home = boot('index.html', '/');
  const coll = boot('collections/inverters.html', '/collections/inverters.html');
  const track = boot('track.html', '/track.html');
  const pdpFile = 'products/simko-3-2kw-pv-inverter-black-panther.html';
  const pdp = boot(pdpFile, '/' + pdpFile);
  const want = 'Home|Categories|Search|Track Order|Cart';
  ok('Tab bar shows Home/Categories/Search/Track Order/Cart on home, collection and static pages',
     [home, coll, track].every(x => labels(x).join('|') === want) &&
     [home, coll, track].every(x => x.document.querySelectorAll('.tab-item.active').length === 1), labels(home).join('|'));
  ok('Product pages keep the buy bar only: no tab bar, but a header search button',
     !pdp.document.getElementById('tabBar') && !!pdp.document.querySelector('.pdp-mobile-cta') &&
     !!pdp.document.getElementById('headerSearchBtn'));

  /* One search on phones: the header box is hidden in both the critical CSS and styles.css. */
  const phoneHides = src => /@media \(max-width: ?760px\) ?\{(?:[^{}]|\{[^{}]*\})*\.search-bar ?\{ ?display: ?none;? ?\}/.test(src);
  ok('Phones show a single search: header box hidden, tab bar Search present',
     phoneHides(fs.readFileSync('styles.css', 'utf8')) && phoneHides(fs.readFileSync('index.html', 'utf8').match(/<style>[\s\S]*?<\/style>/)[0]) &&
     home.document.querySelectorAll('.tab-bar [data-action="open-search"]').length === 1);

  home.document.querySelector('.tab-bar [data-action="open-categories"]').click();
  const cats = [...home.document.querySelectorAll('#categorySheetGrid a')].map(a => a.getAttribute('href'));
  ok('Category sheet opens and every link leads to a real page or a real category filter',
     home.document.getElementById('categorySheet').classList.contains('open') && cats.length === 8 &&
     cats.every(h => h === '/' || (h.startsWith('/#') ? home.CATEGORIES.some(c => '/#' + c.id === h) : fs.existsSync('.' + h))), cats.join(' '));
  home.document.querySelector('#categorySheetGrid a[href="/#WaterHeaters"]').click();
  const filtered = home.document.querySelectorAll('#productGrid .product-card').length;
  const sheetClosed = !home.document.querySelector('.nav-sheet.open');
  home.document.querySelector('[data-action="nav-home"]').click();
  ok('On the homepage a category filters in place, and Home clears the filter again',
     filtered === 1 && sheetClosed && home.document.querySelectorAll('#productGrid .product-card').length === home.PRODUCTS.length);

  const spaced = search(pdp, '6 kw'), joined = search(pdp, '6kw'), swapped = search(pdp, 'inverter simko');
  ok('Search works from a product page, in any word order, and links to real product pages',
     spaced.length > 0 && spaced.join() === joined.join() && swapped.length === 2 && swapped.every(h => h.includes('simko') && fs.existsSync('.' + h)),
     `6kw=${joined.length} simko=${swapped.length}`);
  const none = search(pdp, '<img src=x onerror=alert(1)>');
  ok('Search with no match offers WhatsApp and never injects the query as markup',
     none.length === 0 && !!pdp.document.querySelector('.nav-search-ask') && !pdp.document.querySelector('#panelSearchBody img'));

  const badge = coll.document.getElementById('tabCartCount');
  const hiddenEmpty = badge.hidden;
  coll.HRL.addToCart(coll.PRODUCTS.find(p => p.stock > 1).id, 0, 2, 0);
  ok('Tab bar cart count is hidden when empty and follows the cart', hiddenEmpty && !badge.hidden && badge.textContent === '2');

  const ur = boot('collections/inverters.html', '/collections/inverters.html', 'ur');
  ok('Tab bar and category sheet are translated in Urdu',
     labels(ur).length === 5 && labels(ur).every(x => /[\u0600-\u06ff]/.test(x)) &&
     [...ur.document.querySelectorAll('.nav-cat-name')].every(n => /[\u0600-\u06ff]/.test(n.textContent)), labels(ur).join('|'));
}

console.log('\n================ TESTS: hallroadlahore.com (built) ================\n');
let pass = 0;
for (const r of results) { if (r.pass) pass++; console.log(`${r.pass ? 'PASS' : 'FAIL'}  ${r.n}${r.d ? '  [' + r.d + ']' : ''}`); }
const fails = results.length - pass;
console.log(`\n--- ${pass} pass / ${fails} fail (of ${results.length}) ---`);
if (fails > 0) process.exitCode = 1;
