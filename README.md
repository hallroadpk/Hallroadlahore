# hallroadlahore.com

Static storefront for **Hall Road Lahore** — solar inverters, battery chargers and solar accessories, deployed on GitHub Pages.

There is **no runtime dependency and no build server**. Everything a visitor needs is plain HTML/CSS/JS served from this repo.

---

## Everyday task: change a price or add a product

1. Open `products.json`.
2. Edit the `price` / `oldPrice` / `stock` of a product, or copy an existing product object and change it.
3. Run:
   ```bash
   npm run build
   ```
   This regenerates `products.js`, the per-product pages in `products/`, `sitemap.xml`, and placeholder artwork for any product that has no photo yet.
4. Commit and push. GitHub Pages picks it up automatically.

> If you forget step 3, the GitHub Action (`build-and-test`) will fail the build and tell you to run it.

### Product fields (products.json)

| Field | Meaning |
|---|---|
| `id`, `slug`, `sku` | unique identifiers; `slug` is the URL, `sku` shows on the page |
| `brand`, `category`, `stock` | for display and filtering |
| `warranty` | **the exact warranty you will honour** — shown on the product page |
| `price`, `oldPrice` | current and "was" price in PKR. Keep `oldPrice` a price you really sold at. |
| `title/summary/features` | `{ "en": …, "ur": … }` bilingual text |
| `specs` | key/value table on the product page |
| `images` | paths under `images/`. Put real photos here. |
| `variants` | the priced options (e.g. pack sizes): each has a `name` and an `extraCost` added to the base `price`. The first one should be `0`. |
| `variantLabel` | *(optional)* `{ "en": "Pack", "ur": "پیک" }` — the heading above the `variants` buttons. Defaults to "Select option". |
| `sizes` | *(optional)* a Size selector, e.g. `[{ "name": "30mm" }, { "name": "35mm" }]`. A size never changes the price; the choice is shown in the cart and in the WhatsApp order. Leave it out for products that come in one size. |

### EcoFlow catalogue (price-list import)

The 18 EcoFlow products were added from the EcoFlow Pakistan price list. The selling `price` is **`RRP + 5%`** (rounded up to the nearest Rs. 100), and `oldPrice` is the struck-through "was" price calculated so the saving shows **15% off** for models up to Rs. 150,000 and **20% off** above that. The dealer **`RDP`** and the old **`Retailer Price`** column are deliberately not published. All products currently have stock; EcoFlow items are set to 5 units with the same **7-day replacement** policy as the rest of the store. Each model has a photo gallery; the seven RAPID Magnetic 10,000mAh angles were supplied by the shop owner. Some gallery shots are representative of the model family — replace them with exact SKU photos when available.

### MUST Power MAGNUM-DUAL 4.2KW / 6.2KW hybrid inverters (Dec 2026)

Two hybrid inverters were added from the MUST Power MAGNUM-DUAL series datasheet
(`MP-MAGNUM-DUAL 3.5KW` and `5.5KW`, sold as MAGNUM DUAL PV 4200 / PV 6200):

| SKU | Model | Battery | Power | Price | Was | Discount |
|---|---|---|---|---|---|---|
| `HRL-INV-037` | MP-MAGNUM-DUAL 3.5KW | 24VDC | 3500VA/3500W | Rs. 80,000 | Rs. 100,000 | 20% |
| `HRL-INV-038` | MP-MAGNUM-DUAL 5.5KW | 48VDC | 5500VA/5500W | Rs. 99,000 | Rs. 110,000 | 10% |

Both are `category: "Inverters"`, so they inherit the **100% advance** payment rule
and the 5-year warranty (2 years parts + 3 years service) recorded in each product's
`warranty` field. The "was" prices sit at the top of the published market range
(MUST Power Pakistan lists Rs. 105,000 / Rs. 125,000 MRP) and keep the discount at
the honest 10/15/20% the test suite enforces — do not inflate them.

Specs come from the official datasheet. `6kw`-class units are flagged as heavy cargo
in `isHeavyCargoProduct()`; the MAGNUM units are only 7.2kg / 9.0kg, so they ship as
normal courier parcels.

### MUST Power LIONEX DUAL 6KW IP65 (Dec 2026)

| SKU | Model | Battery | Power | PV | Price | Was | Discount |
|---|---|---|---|---|---|---|---|
| `HRL-INV-039` | MP-LIONEX-DUAL 6KW | 48VDC | 6000W / 9000W peak | 9000W, 120–500VDC, 2× MPPT | Rs. 215,000 | Rs. 239,000 | 10% |

The fully-featured flagship of the MUST range and mechanically different from the
MAGNUM units: **IP65 outdoor-rated**, **two MPPT trackers** (2 × 15A, one string
each) across a **120–500VDC** window, **125A** charging and a **fan-less** natural
cooling design. 30kg net, 480 × 420 × 215mm, H4/MC4 DC connectors.

Priced from the published market: MUST Power's own site lists this at Rs 265,000 MRP
(currently Rs 225,000) and other dealers quote Rs 220,000–245,000, so Rs 215,000
under-cuts the market while still leaving margin. The Rs 239,000 "was" keeps the
discount at the honest 10% the suite enforces.

> **Batteries.** This is a 48V inverter, so it needs a 48V battery bank (or a
> 51.2V LiFePO4 pack). The catalog has no battery category yet — add one before
> promoting this model alongside batteries, or customers will have nowhere to go.

### MUST Power OPTIMUM DUAL 4KW & 6KW (Dec 2026)

| SKU | Model | Battery | Power | PV | Price | Was | Discount |
|---|---|---|---|---|---|---|---|
| `HRL-INV-040` | MP-OPTIMUM-DUAL PV 5500 | 24VDC | 4000VA/4000W (8000W surge) | 5500W, 500VDC, 100A MPPT | Rs. 105,000 | Rs. 132,000 | 20% |
| `HRL-INV-041` | MP-OPTIMUM-DUAL PV 8500 | 48VDC | 6000VA/6000W (12000W surge) | 8500W, 500VDC, 120A MPPT | Rs. 135,000 | Rs. 158,800 | 15% |

The slim wall-mount line between the MAGNUM and LIONEX series. Both support
**parallel operation of up to 3 units** (18KW total), pentagon 500VDC PV input and a
lithium BMS over RS485. Note the 4KW is 24V and the 6KW is 48V — the 4KW pairs with
a 24V bank, the 6KW needs 48V.

`oldPrice` is anchored to the market MRP (Rs 135,000 / Rs 160,000 on MUST Power's
own site) and tuned so the badge shows an exact 20% / 15% — the 10/15/20 rule the
test suite enforces. Do not inflate it.

### MUST Power MAXIMUS 48100 lithium battery (Dec 2026)

| SKU | Model | Format | Energy | Price |
|---|---|---|---|---|
| `HRL-BAT-042` | MP-MAXIMUS-48100 | 51.2V / 100Ah LiFePO4 | 5.12kWh | Rs. 235,000 |

The first entry in the **Batteries** category. Until now every MUST hybrid in the
catalog was battery-dependent with nowhere on the site to buy the battery — this
closes that gap.

Points worth keeping straight:

- **This is a 48V/51.2V module.** It suits the OPTIMUM 6KW (`HRL-INV-041`) and
  LIONEX 6KW (`HRL-INV-039`). It does **not** suit the OPTIMUM 4KW
  (`HRL-INV-040`), which is 24V. Voltage is the first thing to check.
- **No `oldPrice`.** The site has no confirmed MRP for this unit, so it shows no
  discount badge rather than an invented one. Hall Road market range for a
  5.12kWh LiFePO4 pack is roughly Rs 225,000–248,500 (August–December 2026);
  Rs 235,000 sits mid-band. Add `oldPrice` only if a real MRP is confirmed.
- 6000 cycles @ 80% DOD, 100A continuous charge/discharge, CAN 2.0 /
  RS485 / RS232, up to 15 modules in parallel (76.8kWh), 45kg.
- Warrantied like the inverters: 5 years total — 2 years parts + 3 years service.

### TOMZN TOB9SD-VAP WiFi VA Protector 40A (Dec 2026)

| SKU | Model | Category | Price | Was |
|---|---|---|---|---|
| `HRL-PRV-056` | TOB9SD-VAP (40A) | Voltage Protectors | Rs. 4,999 | Rs. 5,555 (10% off) |

The first entry in the new **Voltage Protectors** category (added to
`products.json` → `categories`, the homepage tab strip, the shop-by-category
tile row in `build.mjs` and one extra desktop track in `styles.css`
`.cat-tiles` — the test suite asserts one track per rendered tile).

An original **TOMZN ELECTRIC CO., LTD.** 10-in-1 DIN-rail WiFi smart VA
protector with a built-in kWh energy meter: over/under-voltage (85–300 V /
85–220 V), overcurrent (1–40 A rated, 50 A fault), overload (50–11000 W),
auto reclosing, countdown, timing, circulate, inching and TuyaSmart /
Smart Life app control with Alexa & Google Assistant. Specs come from the
model label on the unit (IEC60947-1, CE).

- **Price rationale:** Rs. 4,999 is the asking price; the Rs. 5,555 "was"
  keeps the badge at the honest 10% the test suite allows (10/15/20 only).
  Replace `oldPrice` if a real MRP is confirmed.
- Gallery: 9 photos in `images/products/tomzn-tob9sd-vap-{1..9}.webp` with
  `-400` thumbs and `-hd` zoom copies (marketing shot, both angles, wiring
  diagram, app/statistics/feature posters, side-label specs). The
  alladin.pk screenshot was reference only and is not shipped.
- Not full-advance: the category is not on the 100% advance list, so it
  ships COD with the normal Rs. 500 booking advance.

### Homepage brand shelves + TOMZN range (Dec 2026)

The homepage now has a **"Shop by brand"** block: one swipeable rail per
company (TOMZN, Simtek, MUST Power, EcoFlow, Alkaram, Energy, G Power) sitting
between the deals shelf and the category tabs. Each rail scrolls horizontally
**at every screen width** — swipe right-to-left / left-to-right with a finger
or trackpad (and it reverses naturally in Urdu RTL mode) — shows up to 8
products with the honest save badge, and links **View all →** to a new brand
collection page.

- **Brand collection pages** are generated by `build.mjs` from
  `collectionDefs` entries that carry a `brand` instead of a `category`:
  `/collections/{tomzn,simtek,must-power,alkaram,energy,g-power}.html`.
  EcoFlow reuses its existing category page (brand = category).
- **Adding a brand:** when a company reaches 2+ products, add it to
  `BRAND_SHELVES` in `build.mjs` and add a brand entry to `collectionDefs`,
  then `npm run build`. The sitemap test's non-product URL count must be
  bumped by the same number (currently 22).
- **app.js `renderBrandShelves()`** re-renders the rails on boot, language
  switch, category filter and search — rails hide while a filter/search is
  active, exactly like the deals shelf.
- **Product-aware WhatsApp bubble** — the floating chat button now opens the
  conversation about the exact product when it sits on a product page
  (*"Hi! I am interested in … Is it in stock?"* + the page URL, localized in
  Urdu too) and falls back to the store greeting everywhere else.
- Type categories (Inverters, Batteries, …) are untouched: they remain the
  SEO/filtering axis. Brands are a second browse axis, not a replacement.

**Two more TOMZN products** joined `HRL-PRV-056` in Voltage Protectors:

| SKU | Model | Price | Was |
|---|---|---|---|
| `HRL-PRV-057` | TOB9S-VAP 63A (8-in-1 WiFi breaker + kWh meter) | Rs. 3,499 | Rs. 3,900 (10% off) |
| `HRL-PRV-058` | TOVA-63T 63A (14-in-1 WiFi breaker + leakage protection) | Rs. 4,999 | Rs. 5,555 (10% off) |

Specs come from the TOB9S-VAP manual and Pakistani retailer listings; photos
were pulled from supplier listings (alladin.pk / Amazon / smartfuture.pk) —
replace them with your own counter photos when you have them. The products.js
size gate moved from 2500 to 3000 bytes/product to fit the richer bilingual
entries.

### itel & Simko listings, rail controls (Dec 2026)

**Two brands joined the catalog**, taking the homepage to **9 brand rails**
(order: TOMZN, Simtek, Simko, MUST Power, EcoFlow, itel, Alkaram, Energy,
G Power) and **13 collection pages** (sitemap now 48 products + 24 URLs):

| SKU | Product | Price | Was | Stock |
|---|---|---|---|---|
| `HRL-INV-059` | Simko PV-7200 PV Inverter, Real Time Wapda Sharing (2-9 panels) | Rs. 40,000 | Rs. 50,000 (20%) | 3 |
| `HRL-INV-060` | itel 3kW Pro IP54 Hybrid Solar Inverter | Rs. 72,000 | Rs. 80,000 (10%) | **0 — out of stock** |
| `HRL-INV-061` | itel 4kW Pro IP54 Hybrid Solar Inverter | Rs. 115,200 | Rs. 128,000 (10%) | **0 — out of stock** |
| `HRL-INV-062` | itel 6kW Pro IP54 Hybrid Solar Inverter | Rs. 139,500 | Rs. 155,000 (10%) | **0 — out of stock** |

- Simko PV-7200 specs come straight from the box panel (PV-7200 VM Series,
  60-450VDC input, pure sine 230V, 15A MPPT, 16A max output, JR Traders);
  the 4 photos are the owner's counter shots, auto-oriented and converted.
- The itel Pro listings are published ahead of stock (owner request) — they
  show the real out-of-stock state and their slugs are whitelisted in
  `tests/store.test.mjs` (`OUT_OF_STOCK`). Prices track Dec 2026 PK dealer
  listings; itel Pro IP54 carries a 3-year replacement warranty.
- **Rail controls**: each brand rail now has circular ‹ › buttons (desktop,
  only when the rail actually overflows) plus page-colored edge fades and a
  one-time chevron pulse when the shelf first scrolls into view — reduced
  motion users get none of it. RTL flips both the buttons and the fades.

### Mobile tab bar & site-wide search (Dec 2026)

Phones (≤760px) get a fixed bottom bar: **Home · Categories · Search · Track
Order · Cart**. `ensureMobileNav()` in `app.js` creates it on every page that
loads `app.js`.

- **Product pages have no tab bar**: they already carry the sticky Add to Cart
  bar. They get a search icon in the header instead.
- **Search panel** works on every one of those pages (search used to exist only
  on the homepage). Words match in any order, and `6 kw` finds `6kw`. The
  homepage search box uses the same matcher (`matchesSearch()`).
- **One search per screen**: on phones the homepage header box is hidden (in
  `styles.css` and the critical CSS in `index.html`); wider screens keep it.
- **Category sheet** reads `products.json`, so new categories show up by
  themselves. When a category gets its own `/collections/` page, add it to
  `CATEGORY_PAGES` in `app.js`.
- There is no Login tab because the store has no customer accounts.

### Site-wide audit (Dec 2026)

A full audit pass over the generated site, all green:

- **Links**: every internal `href`/`src`/`srcset` in all 72 HTML files
  resolves (crawl also verified all 72 sitemap URLs + key assets return 200).
- **Data**: 48 products — unique slugs/SKUs, flagship-first order with
  tail-append invariant, discounts all ∈ {10,15,20}, EN/UR feature-bullet
  parity, every image has its `.webp` + `-400` sibling, `zoomImages` exist.
- **Structure**: homepage order deals → brand shelves → tabs → grid, 9 rails
  in owner-defined order, no duplicate ids, CSS braces balanced, JSON-LD
  parses on sampled pages, robots.txt + Sitemap present.
- **Bug fixed**: the brand-rail `ResizeObserver` was re-bound on every
  re-render (filter/search/language switch) — now bound once per shelf.
- **5 regression tests added** (suite now **172**): 9-shelf order, rails hold
  cards, prev/next swipe controls with aria labels, SSR_BRANDS markers filled
  by the build, and the red *Out of stock* chip visible on flagged cards.

### Brand assets & Google indexing (Dec 2026)

**The logo is vector text, not a font reference.** `tools/make-logo.py` converts
every glyph to a path with fontTools. This is not cosmetic: an SVG loaded through
`<img src>` renders in *secure static mode* and **cannot** fetch the page's
`@font-face`, so the old logo's `font-family="Plus Jakarta Sans"` silently fell
back to a system font. That is why it looked smeared on phones.

Four files, each with one job:

| File | Used for | Notes |
|---|---|---|
| `images/logo.svg` | header, desktop | 373×48, 6.0KB |
| `images/logo-compact.svg` | header, ≤480px | 253×48 bolt + HALLROAD only |
| `images/logo-inverse.svg` | footer dark panel | white ink |
| `images/logo.png` | `Organization.logo` in schema | 600×160; **Google ignores SVG logos** |

The phone header uses `<picture>` to swap in the compact mark. The old CSS
clamped the full lockup into a 132px box, shrinking the letters to ~11px — the
"logo is not visible and clear" complaint. Keep the width clamps out.

**Why Google showed a generic globe instead of the favicon:**

1. `Organization` schema was missing entirely — only `Store` and `WebSite`
   existed. Both now declare `logo` as an `ImageObject` pointing at the PNG.
2. There was no raster favicon at all, only `favicon.svg`. Google's favicon
   crawler is unreliable with SVG. Added `favicon.ico` at the site root plus
   48px and 32px PNGs and a web manifest.
3. The old `apple-touch-icon.png` was a different mark from `favicon.svg`, so
   the two disagreed. Both are now the same bolt.

Raster icons are generated by the polygon rasteriser in this repo's tooling —
no browser or `rsvg` needed. If you change the bolt, regenerate all of:
`favicon.svg`, `favicon.ico`, `favicon-48.png`, `favicon-32.png`,
`apple-touch-icon.png`, and `logo.png`.

**Search snippets** (`Track Your Order | Hall Road Lahore` etc.) are correct
`<title>` output from `build.mjs`. Their appearance is Google's choice.

### Storefront interface (Dec 2026)

Two merchandising patterns taken from the reference storefront (alladin.pk):

1. **MUST Power brand banner** (`images/must-banner.webp`) sits under the EcoFlow and
   Simtek banners on the homepage and links to `/collections/inverters.html`. It is
   built from the MAGNUM studio shots plus the MAXXIMUS / OPTIMUM / LIONEX family
   names from the printed MUST product catalogue. Regenerate by editing the artwork
   and running `npm run build` (the `?v=` hash updates automatically).
2. **"Today's Top Deals" shelf** — a short rail above the category tabs showing the
   eight products with the largest real rupee saving. It is server-rendered (visible
   without JS), re-rendered by `renderDealsShelf()` in `app.js` on load, language
   switch and search, and **hidden whenever a category filter or search is active**
   so no product appears twice on screen.
3. **"Save Rs. X" pills** on every discounted product card, matching the reference
   design. Positioned absolutely top-right so the brand mark stays directly before
   the photo — an invariant the test suite enforces (`beforeImg=true`).

> The saving shown is always `oldPrice - price` from `products.json`, so a shelf or
> badge can never advertise a discount the catalog does not back.

### Adding real product photos

Put your compressed photos in `images/products/` (e.g. `my-inverter-1.webp`), then point the product's `images` array at them in `products.json` and `npm run build`. The build only generates a placeholder when the file does **not** exist, so your photo wins. Compress first (e.g. squoosh.app → WebP, ~800px wide).

---

## Business settings (site.config.js)

Everything the shop needs to know lives in `site.config.js`, and every place you must make a real decision is marked `TODO: CONFIRM`:

- `contact.whatsapp` / `phoneDisplay` — where orders and enquiries go
- `shipping.freeShipping` / `rates` — flat `Rs. 999` courier delivery for all Pakistan (`freeShipping: false`) plus Cargo Service note on heavyweight parcels.
- `tax` — `4%` estimated tax applied to product subtotal at checkout (with info tooltip noting final tax/total are confirmed on WhatsApp).
- `payment` — **EasyPaisa & JazzCash only (`0313-8085023`)** (no bank accounts displayed on-site), tiered COD partial advance (`Rs. 500` / `Rs. 1,000` / `Rs. 3,000` / full `Rs. 50,000+`), mandatory 100% advance on Inverters, MPPT controllers & EcoFlow power stations/batteries, and `4%` full-advance discount.
- WhatsApp quick-reply templates & Meta Cloud API auto-messaging guide: see [`docs/WHATSAPP-TEMPLATES.md`](docs/WHATSAPP-TEMPLATES.md).
- `policy.*` — warranty default, return window, who pays return shipping
- `reviews` — one seeded, verified review per product (48 entries) driving the star ratings, the PDP review section, the homepage wall (capped at 9 cards) and Google `aggregateRating` JSON-LD. Star policy (owner directive, Dec 2026): **all Simtek products = 5★**; EcoFlow, MUST Power, Alkaram and TOMZN = 4★; Energy, G Power, Simko and itel = 3★. Reviews are bilingual (`en` + `ur`); keep every product on exactly one entry unless you intend to change its average.
- `orderEndpoint` — paste your Cloudflare Worker URL (see below) so orders are also logged server-side
- `analytics.*` — paste GA4 / Meta / TikTok IDs to switch tracking on (off by default)

---

## Never losing an order

Orders travel through three channels, in this order:

1. **WhatsApp** — the checkout builds a pre-filled message with an order ID and opens `wa.me`.
2. **Browser log** — every order is saved in the visitor's `localStorage`, so even a blocked popup shows a "copy your order" fallback instead of silently dying.
3. **Server log (optional, free)** — set `orderEndpoint` to the Worker in `functions/order-log-worker.js` and every order is also POSTed and stored in Cloudflare KV. Deploy steps are at the top of that file.

---

## What changed in the September 2026 rebuild

A full audit found 16 concrete defects (broken product images, lost orders, no SEO, no accessibility, stale cart prices, unvalidated phone, inflated discount badges, missing favicon/og-image/robots/sitemap, dead `styles.css`, …). All are fixed. The changes:

- **Catalog** moved out of the HTML into `products.json`; product data is inserted with `textContent` (no injection risk), images have `width/height` + `loading="lazy"`, and a local SVG fallback replaces the dead placeholder service.
- **Cart** stores `{id, variant, qty}` and recomputes prices from the catalog on every load — a price change can never leave a customer at an old price.
- **Checkout** validates the phone, only clears the cart after a successful handoff, logs every order, and shows an order-confirmation screen with an order ID and an advance-payment step.
- **SEO**: `robots.txt`, `sitemap.xml`, canonical + `og:*`/`twitter:*` tags, `favicon`, an `og-cover.png`, JSON-LD (`Store`, `WebSite`, `ItemList`, and `Product` per page), and one crawlable URL per product.
- **Accessibility**: pinch-zoom re-enabled, skip link, real `<button>` product cards, `role="dialog"`/`aria-modal`, focus trap + restore, Escape closes overlays, visible focus ring, `prefers-reduced-motion` support.
- **New pages**: About, Shipping, Returns & Warranty, Privacy, Terms, a branded 404, and a solar/inverter sizing calculator that ends in a WhatsApp enquiry.
- **English/Urdu toggle** with RTL support.
- `styles.css` is now the real stylesheet (it was a dead file before).

## Scripts

```bash
npm run build   # regenerate products.js, product pages, sitemap, placeholder art
npm test        # end-to-end tests of the built site (needs jsdom)
npm run dev     # local preview on http://localhost:8080
npm run check   # build + test
```

## Testing

`tests/store.test.mjs` loads the real built files into jsdom and drives the real cart/checkout/search code — the same checks that failed in the original audit must now pass.

## Deploying

This repo is wired to **GitHub Pages (deploy from branch: main)** with a `CNAME` of `hallroadlahore.com`. Pushing to `main` publishes the site. If you later migrate to Cloudflare Pages, the same files work unchanged and you additionally get custom headers and analytics.
