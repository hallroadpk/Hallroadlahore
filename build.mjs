#!/usr/bin/env node
/* =============================================================================
 * build.mjs — generates everything derived from products.json.
 *
 *   node build.mjs
 *
 * Emits:
 *   products.js                 window.PRODUCTS   (loaded synchronously by index.html)
 *   products/<slug>.html        one crawlable page per product, with JSON-LD
 *   images/products/*.svg       placeholder artwork for products with no photo yet
 *   sitemap.xml
 *
 * Also validates the catalog and fails loudly on data problems.
 * ========================================================================== */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const SITE = 'https://hallroadlahore.com';
const SITE_YEAR = '2026';
const today = new Date().toISOString().slice(0, 10);
const refreshDates = process.argv.includes('--refresh-sitemap');

const raw = JSON.parse(fs.readFileSync(path.join(ROOT, 'products.json'), 'utf8'));
const products = raw.products;
const categories = raw.categories;

/* Snapshot prior sitemap <lastmod> dates and prior generated product pages
   before rebuilding, so unchanged pages keep their existing <lastmod> and
   scheduled/CI runs of `npm run build` stay deterministic across dates. */
const prevLastmod = new Map();
const sitemapPath = path.join(ROOT, 'sitemap.xml');
if (fs.existsSync(sitemapPath)) {
  const prevXml = fs.readFileSync(sitemapPath, 'utf8');
  for (const m of prevXml.matchAll(/<url>\s*<loc>([^<]+)<\/loc>\s*<lastmod>([^<]+)<\/lastmod>/g)) {
    prevLastmod.set(m[1], m[2]);
  }
}
const prevProductHtml = new Map();
const productsDir = path.join(ROOT, 'products');
if (fs.existsSync(productsDir)) {
  for (const f of fs.readdirSync(productsDir)) {
    if (f.endsWith('.html')) prevProductHtml.set(f.slice(0, -5), fs.readFileSync(path.join(productsDir, f), 'utf8'));
  }
}

const warnings = [];
const errors = [];

/* ---------------------------------------------------------------- validation */
const seenSlugs = new Set();
const seenSkus = new Set();
for (const p of products) {
  if (!p.slug) errors.push(`product ${p.id}: missing slug`);
  if (seenSlugs.has(p.slug)) errors.push(`duplicate slug: ${p.slug}`);
  seenSlugs.add(p.slug);
  if (seenSkus.has(p.sku)) errors.push(`duplicate sku: ${p.sku}`);
  seenSkus.add(p.sku);
  if (!categories.some(c => c.id === p.category)) errors.push(`product ${p.id}: unknown category "${p.category}"`);
  if (!p.warranty) warnings.push(`${p.slug}: no warranty field -> falls back to shop default`);
  if (!(p.images || []).length) errors.push(`${p.slug}: no images`);
  if (p.stock === undefined) warnings.push(`${p.slug}: no stock field`);
  /* variants = the priced options (Pack, Option...). A non-numeric extraCost such as "900" would be
     string-concatenated onto the price (99 + "900" -> "99900"), so refuse it loudly. */
  (Array.isArray(p.variants) ? p.variants : []).forEach((v, i) => {
    if (!v || typeof v.name !== 'string' || !v.name.trim()) errors.push(`${p.slug}: variants[${i}] needs a non-empty "name"`);
    if (!v || !Number.isFinite(v.extraCost)) errors.push(`${p.slug}: variants[${i}].extraCost must be a number (0 for the base option)`);
  });
  /* sizes = optional price-neutral Size selector, e.g. [{ "name": "30mm" }, { "name": "35mm" }] */
  if (p.sizes !== undefined) {
    if (!Array.isArray(p.sizes) || !p.sizes.length) errors.push(`${p.slug}: "sizes" must be a non-empty array of { "name": ... }`);
    else {
      const seenSizes = new Set();
      p.sizes.forEach((sz, i) => {
        if (!sz || typeof sz.name !== 'string' || !sz.name.trim()) errors.push(`${p.slug}: sizes[${i}] needs a non-empty "name"`);
        else if (seenSizes.has(sz.name)) errors.push(`${p.slug}: duplicate size "${sz.name}"`);
        else seenSizes.add(sz.name);
      });
    }
  }
  if (p.variantLabel !== undefined && !(p.variantLabel && typeof p.variantLabel.en === 'string' && p.variantLabel.en.trim())) {
    errors.push(`${p.slug}: "variantLabel" needs an "en" text, e.g. { "en": "Pack", "ur": "..." }`);
  }
  if (p.manual !== undefined) {
    if (!p.manual || typeof p.manual.url !== 'string' || !p.manual.url.trim()) {
      errors.push(`${p.slug}: "manual" needs a non-empty "url"`);
    } else if (!/^https?:/i.test(p.manual.url) && !fs.existsSync(path.join(ROOT, p.manual.url))) {
      errors.push(`${p.slug}: manual file not found: ${p.manual.url}`);
    }
  }
  if (!p.oldPrice) warnings.push(`${p.slug}: no oldPrice - the card shows no Save badge (fine when there is no real earlier price)`);
  if (p.oldPrice && p.oldPrice <= p.price) warnings.push(`${p.slug}: oldPrice ${p.oldPrice} is not above price ${p.price}`);
  const maxDisc = Math.max(...p.variants.map(v => discount(p, v)));
  const minDisc = Math.min(...p.variants.map(v => discount(p, v)));
  if (maxDisc > 55) warnings.push(`${p.slug}: advertised discount up to ${maxDisc}% - make sure the "was" price is a price you really sold at`);
  if (maxDisc - minDisc > 12) warnings.push(`${p.slug}: discount varies ${minDisc}%-${maxDisc}% across variants - cards/PDP show the base variant (${discount(p, p.variants[0])}%), quick view recomputes per variant`);
}

/* Two different products sharing the same primary photo is almost always a
   copy-paste data error (the 2.56kWh battery shipped with the 5.12kWh
   battery's photos). Warn loudly instead of silently publishing the wrong
   product picture - the owner must supply a photo for the second model. */
{
  const photoOwners = new Map();
  for (const p of products) {
    for (const img of (p.images || []).slice(0, 1)) {
      if (!photoOwners.has(img)) photoOwners.set(img, []);
      photoOwners.get(img).push(p.slug);
    }
  }
  for (const [img, owners] of photoOwners) {
    if (owners.length > 1) {
      warnings.push(`shared primary photo ${img} used by ${owners.join(', ')} - each model needs its own photo`);
    }
  }
}

function discount(p, v) {
  const now = p.price + (v?.extraCost || 0);
  const was = p.oldPrice ? p.oldPrice + (v?.extraCost || 0) : 0; // no 'was' price -> no discount
  if (!was) return 0;
  return Math.round(((was - now) / was) * 100);
}
/* The badge must show a discount the buyer can actually get at the base variant. */
function honestDiscount(p) {
  return Math.min(...p.variants.map(v => discount(p, v)));
}
/* Discount at the base (first) variant — the price shown on cards and the
   default PDP view. Multi-pack variants dilute the % (same Rs saving on a
   larger price), so cards/PDP badges use the base rate; the quick-view
   modal recomputes honestly per selected variant. */
function baseDiscount(p) {
  return discount(p, p.variants[0]);
}

/* ------------------------------------------------------------- placeholder art */
const ART = {
  Inverters: `
    <rect x="180" y="230" width="440" height="300" rx="22" fill="#1e293b"/>
    <rect x="215" y="265" width="200" height="120" rx="10" fill="#1d1d1f"/>
    <text x="315" y="345" font-size="52" font-weight="800" fill="#25d366" text-anchor="middle" font-family="monospace">220V</text>
    <rect x="450" y="265" width="140" height="16" rx="8" fill="#3a3a3c"/>
    <rect x="450" y="297" width="140" height="16" rx="8" fill="#3a3a3c"/>
    <rect x="450" y="329" width="140" height="16" rx="8" fill="#3a3a3c"/>
    <circle cx="245" cy="450" r="26" fill="#ef4444"/><circle cx="330" cy="450" r="26" fill="#1d1d1f"/>
    <rect x="400" y="420" width="190" height="60" rx="10" fill="#1d1d1f"/>
    <text x="495" y="460" font-size="26" font-weight="800" fill="#94a3b8" text-anchor="middle" font-family="monospace">PURE SINE</text>`,
  Batteries: `
    <rect x="250" y="210" width="300" height="400" rx="26" fill="#1e293b"/>
    <rect x="278" y="238" width="244" height="90" rx="12" fill="#1d1d1f"/>
    <rect x="300" y="262" width="60" height="18" rx="9" fill="#ef4444"/>
    <rect x="300" y="292" width="130" height="14" rx="7" fill="#3a3a3c"/>
    <g fill="#3a3a3c">
      <rect x="278" y="356" width="244" height="14" rx="7"/><rect x="278" y="386" width="244" height="14" rx="7"/>
      <rect x="278" y="416" width="180" height="14" rx="7"/>
    </g>
    <text x="400" y="500" font-size="40" font-weight="800" fill="#25d366" text-anchor="middle" font-family="monospace">51.2V</text>
    <text x="400" y="546" font-size="26" font-weight="800" fill="#94a3b8" text-anchor="middle" font-family="monospace">LiFePO4</text>
    <rect x="286" y="610" width="46" height="26" rx="6" fill="#ef4444"/><rect x="468" y="610" width="46" height="26" rx="6" fill="#1d1d1f"/>`,
  Chargers: `
    <rect x="230" y="250" width="340" height="240" rx="20" fill="#1e293b"/>
    <rect x="270" y="290" width="260" height="90" rx="10" fill="#1d1d1f"/>
    <circle cx="330" cy="335" r="18" fill="#25d366"/><circle cx="400" cy="335" r="18" fill="#ffc107"/><circle cx="470" cy="335" r="18" fill="#3a3a3c"/>
    <path d="M400 490 C400 560 300 560 300 620" stroke="#1d1d1f" stroke-width="18" fill="none" stroke-linecap="round"/>
    <path d="M440 490 C440 570 540 570 540 620" stroke="#ef4444" stroke-width="18" fill="none" stroke-linecap="round"/>
    <rect x="262" y="612" width="76" height="34" rx="8" fill="#1d1d1f"/><rect x="502" y="612" width="76" height="34" rx="8" fill="#ef4444"/>`,
  Solar: `
    <g transform="rotate(-12 400 380)">
      <rect x="180" y="240" width="440" height="280" rx="10" fill="#1e3a8a"/>
      <g fill="#2563eb">
        <rect x="196" y="256" width="132" height="78" rx="4"/><rect x="336" y="256" width="132" height="78" rx="4"/><rect x="476" y="256" width="128" height="78" rx="4"/>
        <rect x="196" y="342" width="132" height="78" rx="4"/><rect x="336" y="342" width="132" height="78" rx="4"/><rect x="476" y="342" width="128" height="78" rx="4"/>
        <rect x="196" y="428" width="132" height="76" rx="4"/><rect x="336" y="428" width="132" height="76" rx="4"/><rect x="476" y="428" width="128" height="76" rx="4"/>
      </g>
      <rect x="168" y="520" width="464" height="26" rx="8" fill="#94a3b8"/>
      <rect x="240" y="508" width="54" height="52" rx="8" fill="#1d1d1f"/>
      <rect x="500" y="508" width="54" height="52" rx="8" fill="#1d1d1f"/>
    </g>`,
  Bundles: `
    <rect x="240" y="220" width="320" height="200" rx="16" fill="#1e293b"/>
    <rect x="270" y="250" width="260" height="40" rx="8" fill="#1d1d1f"/>
    <text x="400" y="275" font-size="18" font-weight="800" fill="#25d366" text-anchor="middle" font-family="monospace">BUNDLE SAVE</text>
    <rect x="270" y="300" width="120" height="90" rx="10" fill="#3a3a3c"/><rect x="410" y="300" width="120" height="90" rx="10" fill="#3a3a3c"/>
    <text x="330" y="345" font-size="12" font-weight="800" fill="#e2e8f0" text-anchor="middle">INVERTER</text>
    <text x="470" y="345" font-size="12" font-weight="800" fill="#e2e8f0" text-anchor="middle">CLIPS</text>
    <rect x="340" y="360" width="40" height="6" rx="3" fill="#25d366"/>`,
  WaterHeaters: `
    <rect x="330" y="200" width="140" height="120" rx="16" fill="#1e293b"/>
    <rect x="356" y="228" width="88" height="52" rx="8" fill="#1d1d1f"/>
    <text x="400" y="266" font-size="30" font-weight="800" fill="#ef4444" text-anchor="middle" font-family="monospace">60°C</text>
    <path d="M400 320 L400 400 Q400 440 440 440 L500 440 Q540 440 540 480 L540 520" stroke="#94a3b8" stroke-width="34" fill="none" stroke-linecap="round"/>
    <rect x="500" y="516" width="80" height="40" rx="12" fill="#6b6b70"/>
    <path d="M540 570 Q534 600 540 630" stroke="#00c6ff" stroke-width="10" fill="none" stroke-linecap="round"/>
    <circle cx="400" cy="470" r="30" fill="#1e293b"/><rect x="378" y="462" width="44" height="16" rx="8" fill="#25d366"/>`,
  EcoFlow: `
    <rect x="200" y="250" width="400" height="260" rx="26" fill="#1e293b"/>
    <rect x="228" y="278" width="344" height="120" rx="14" fill="#1d1d1f"/>
    <rect x="252" y="300" width="150" height="74" rx="8" fill="#111827" stroke="#3a3a3c" stroke-width="4"/>
    <text x="327" y="350" font-size="34" font-weight="800" fill="#25d366" text-anchor="middle" font-family="monospace">99%</text>
    <rect x="430" y="302" width="120" height="22" rx="6" fill="#3a3a3c"/><rect x="430" y="338" width="120" height="22" rx="6" fill="#3a3a3c"/>
    <circle cx="262" cy="450" r="16" fill="#ef4444"/><circle cx="318" cy="450" r="16" fill="#1d1d1f"/><circle cx="374" cy="450" r="16" fill="#1d1d1f"/>
    <rect x="430" y="432" width="130" height="36" rx="8" fill="#1d1d1f"/>
    <text x="400" y="556" font-size="22" font-weight="800" fill="#25d366" text-anchor="middle" letter-spacing="5" font-family="monospace">POWER STATION</text>`
};

function placeholderSvg(p, index) {
  const name = p.title.en;
  const words = name.split(' ');
  const lines = [];
  let line = '';
  for (const w of words) {
    if ((line + ' ' + w).trim().length > 26) { lines.push(line.trim()); line = w; }
    else line += ' ' + w;
  }
  if (line.trim()) lines.push(line.trim());
  const text = lines.slice(0, 3).map((l, i) =>
    `<text x="400" y="${600 + i * 46}" font-size="34" font-weight="800" fill="#1d1d1f" text-anchor="middle" font-family="'Inter',system-ui,sans-serif">${escapeXml(l)}</text>`
  ).join('');
  const badge = p.images.length > 1 && index > 0
    ? `<text x="400" y="${600 + Math.min(lines.length,3) * 46 + 30}" font-size="24" font-weight="700" fill="#6b6b70" text-anchor="middle" font-family="'Inter',system-ui,sans-serif">View ${index + 1}</text>` : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 800" width="800" height="800" role="img" aria-label="${escapeXml(name)}">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#f8fafc"/><stop offset="100%" stop-color="#e2e8f0"/>
    </linearGradient>
  </defs>
  <rect width="800" height="800" fill="url(#bg)"/>
  <g opacity="0.05" stroke="#1d1d1f" stroke-width="1">
    ${Array.from({length: 15}, (_, i) => `<line x1="${i*56}" y1="0" x2="${i*56}" y2="800"/><line x1="0" y1="${i*56}" x2="800" y2="${i*56}"/>`).join('')}
  </g>
  ${ART[p.category] || ART.Inverters}
  <text x="400" y="130" font-size="26" font-weight="800" fill="#25d366" text-anchor="middle" letter-spacing="4" font-family="'Inter',system-ui,sans-serif">${escapeXml(p.brand.toUpperCase())}</text>
  ${text}
  ${badge}
  <text x="400" y="760" font-size="20" font-weight="700" fill="#94a3b8" text-anchor="middle" font-family="'Inter',system-ui,sans-serif">${escapeXml(p.sku)}</text>
</svg>`;
}

const toSrc = (x) => /^https?:/i.test(x) ? x : '/' + String(x).replace(/^\/+/, '');
const thumbSrc = (x) => /\.webp$/i.test(x) ? x.replace(/\.webp$/, '-400.webp') : x;
/* Small transparent mark in the top-left of every product photo.
   - EcoFlow: compact logo (36px) with transparent background.
   - Unbranded products (water tap, drain clips, fire device): discount text instead of a
     brand, because the photo has no logo to show.
   - Energy MPPT: no mark at all — the product photo already carries the logo. */
const NO_CARD_MARK_SLUGS = new Set(['energy-mppt-80a-solar-charge-controller']);
const DISCOUNT_CARD_MARK_SLUGS = new Set([
  'instant-electric-water-heater-tap-digital-display',
  'solar-panel-water-drain-clip-stainless-steel-10pcs',
  'solar-panel-water-drain-clip-plastic-10pcs',
  'automatic-fire-extinguishing-device-distribution-box-din-rail',
]);
function brandMark(product) {
  if (NO_CARD_MARK_SLUGS.has(product.slug)) return '';
  if (DISCOUNT_CARD_MARK_SLUGS.has(product.slug)) {
    const pct = baseDiscount(product);
    return pct > 0 ? `<span class="product-discount-mark">${pct}% OFF</span>` : '';
  }
  if (product.brand === 'EcoFlow') {
    return '<span class="product-brand-mark eco"><img src="/images/brand/ecoflow-logo-white.webp" alt="EcoFlow" width="36" height="21" loading="lazy" decoding="async"></span>';
  }
  if (product.brand === 'Simtek') {
    return '<span class="product-brand-mark simtek"><img src="/images/brand/simtek-logo.webp" alt="Simtek" width="52" height="19" loading="lazy" decoding="async"></span>';
  }
  return `<span class="product-brand-mark">${escapeHtml(product.brand)}</span>`;
}
/* Keep generated product markup in sync with the single source of truth in site.config.js. */
const siteConfigText = fs.readFileSync(path.join(ROOT, 'site.config.js'), 'utf8');
const siteConfigObj = (() => {
  try { return new Function('window', siteConfigText + '; return window.SITE_CONFIG || {};')({}); }
  catch { return {}; }
})();
const siteReviews = Array.isArray(siteConfigObj.reviews) ? siteConfigObj.reviews : [];
const siteQA = Array.isArray(siteConfigObj.productQA) ? siteConfigObj.productQA : [];
const googleReviewUrl = String(siteConfigObj.googleReviewUrl || '').trim();
const shippingFee = Number((siteConfigText.match(/shipping:[\s\S]*?fee:\s*(\d+)/) || [])[1] || 499);
const fullAdvanceThreshold = Number((siteConfigText.match(/fullAdvanceThreshold:\s*(\d+)/) || [])[1] || 50000);
const advanceDiscountPct = Number((siteConfigText.match(/advanceDiscountPct:\s*(\d+)/) || [])[1] || 4);
const taxRatePct = Number((siteConfigText.match(/tax:[\s\S]*?ratePct:\s*(\d+)/) || [])[1] || 4);

function formatModelLabel(brand, model, fallback) {
  const m = String(model || '').trim();
  const b = String(brand || '').trim();
  if (!m) return fallback;
  if (b && m.toLowerCase().startsWith(b.toLowerCase() + ' ')) return m;
  return b ? `${b} ${m}` : m;
}

function isFullAdvanceProduct(p) {
  if (p.fullAdvance === true) return true;
  if (p.fullAdvance === false) return false;
  if (p.category === 'Inverters') return true;
  if (p.category === 'Batteries') return true;
  if (p.category === 'Solar' && !/drain clip/i.test(p.title.en)) return true;
  if (p.category === 'EcoFlow' && !/rapid\b.*power bank|gan charger/i.test(p.title.en)) return true;
  return (p.price || 0) >= fullAdvanceThreshold;
}
function isHeavyCargoProduct(p) {
  if (p.heavyCargo === true) return true;
  if (p.heavyCargo === false) return false;
  if (p.category === 'EcoFlow' && !/rapid\b.*power bank|gan charger/i.test(p.title.en)) return true;
  if (p.category === 'Inverters' && /(pv9000|6kw|6000w|3\.2kw)/i.test(p.title.en + ' ' + p.slug)) return true;
  return false;
}
const toAbsUrl = (x) => /^https?:/i.test(x) ? x : SITE + '/' + String(x).replace(/^\/+/, '');

function escapeXml(s) {
  return String(s).replace(/[<>&'"]/g, c => ({ '<':'&lt;', '>':'&gt;', '&':'&amp;', "'":'&apos;', '"':'&quot;' }[c]));
}
function escapeHtml(s) { return escapeXml(s); }

/* ------------------------------------------------------------ emit products.js */
fs.mkdirSync(path.join(ROOT, 'images', 'products'), { recursive: true });

let placeholderCount = 0;
for (const p of products) {
  p.images.forEach((img, i) => {
    if (/^https?:/i.test(img)) return;   // remote photo - nothing to generate
    const abs = path.join(ROOT, img);
    // Only generate artwork when the real photo is not there yet.
    if (!fs.existsSync(abs)) {
      fs.writeFileSync(abs, placeholderSvg(p, i));
      placeholderCount++;
    }
  });
}

/* Runtime products.js drops SSR-only fields (manual + guides): the manual
   button and guide tables are rendered into the static product HTML at build
   time, and app.js never reads these keys — carrying them in the browser
   bundle just burns the size budget. products.json stays the full source. */
const runtimeProducts = products.map((p) => {
  const rest = Object.assign({}, p);
  delete rest.manual;
  delete rest.guides;
  return rest;
});
fs.writeFileSync(
  path.join(ROOT, 'products.js'),
  '/* GENERATED by build.mjs from products.json — do not edit by hand. */\n' +
  'window.PRODUCTS=' + JSON.stringify(runtimeProducts) + ';\n' +
  'window.CATEGORIES=' + JSON.stringify(categories) + ';\n'
);

/* --------------------------------------------------------- shared page shell */
function assetVer(rel) {
  return crypto.createHash('sha256').update(fs.readFileSync(path.join(ROOT, rel))).digest('hex').slice(0, 8);
}
const CSS_V = assetVer('styles.css');
const CFG_V = assetVer('site.config.js');
const PROD_V = assetVer('products.js');
const APP_V = assetVer('app.js');
/* Every banner asset, keyed by filename. Stamping is driven off this map so a
   new/re-cropped banner can never ship without a cache-busting ?v= — that was
   an easy way to serve a stale tile from a CDN edge.
   The full-size originals are kept because the tiles are cropped from them;
   only the three composed files below are served. */
const BANNER_V = {
  'ecoflow-banner-tile.webp': assetVer('images/ecoflow-banner-tile.webp'),
  'must-banner-tile.webp': assetVer('images/must-banner-tile.webp'),
  'simtek-banner-hero.webp': assetVer('images/simtek-banner-hero.webp')
};
const PAGE_CSS = `<link rel="stylesheet" href="/styles.css?v=${CSS_V}">`;
const FONT = ''; /* brand font is self-hosted in styles.css */

function head({ title, description, canonical, image, jsonLd, lang = 'en', extraHead = '' }) {
  return `<!DOCTYPE html>
<html lang="${lang}">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${escapeHtml(title)}</title>
<meta name="description" content="${escapeHtml(description)}">
<link rel="canonical" href="${canonical}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Hall Road Lahore">
<meta property="og:title" content="${escapeHtml(title)}">
<meta property="og:description" content="${escapeHtml(description)}">
<meta property="og:url" content="${canonical}">
<meta property="og:image" content="${image}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:locale" content="en_PK">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${escapeHtml(title)}">
<meta name="twitter:description" content="${escapeHtml(description)}">
<meta name="twitter:image" content="${image}">
<meta name="theme-color" content="#1d1d1f">
<link rel="icon" href="/favicon.ico" sizes="48x48 32x32 16x16">
<link rel="icon" href="/images/favicon-48.png" sizes="48x48" type="image/png">
<link rel="icon" href="/images/favicon-32.png" sizes="32x32" type="image/png">
<link rel="icon" href="/images/favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/images/apple-touch-icon.png" sizes="180x180">
<link rel="preload" as="image" href="/images/logo.svg" fetchpriority="high">
<link rel="manifest" href="/site.webmanifest">
${extraHead ? extraHead + '\n' : ''}${FONT}
${PAGE_CSS}
${jsonLd ? `<script type="application/ld+json">${jsonLd}</script>` : ''}
</head>`;
}

/* Responsive wordmark. Below 480px the browser picks the compact bolt+wordmark
   (true 133px design width) instead of squeezing the full lockup into the same
   box, which is what made the old logo illegible on phones. The srcset widths
   are the real design widths, so no scaling blur is introduced. */
function brandLogo(inverse = false) {
  const full = inverse ? '/images/logo-inverse.svg' : '/images/logo.svg';
  return `<picture class="brand-logo-pic">
          <source media="(max-width: 600px)" srcset="/images/logo-compact.svg" width="253" height="48">
          <img src="${full}" alt="Hall Road Lahore" width="373" height="48" class="brand-logo-img" decoding="async" fetchpriority="high">
        </picture>`;
}

function siteHeader(active) {
  return `<a class="skip-link" href="#main">Skip to content</a>
<div class="top-ticker-wrapper"><div class="ticker-move-container"><div class="ticker-single-line" id="tickerA"></div><div class="ticker-single-line" id="tickerB" aria-hidden="true"></div></div></div>
<header class="site-header">
  <div class="header-content">
    <div class="header-top-row">
      <button class="menu-btn-head" type="button" data-action="open-sidebar" aria-label="Open menu and store information" aria-controls="infoSidebar" aria-expanded="false">
        <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M5 7h14M5 12h14M5 17h14"/></svg>
      </button>
      <a class="brand-link" href="/" aria-label="Hall Road Lahore - home">
        ${brandLogo()}
      </a>
      <div class="header-actions">
        <button class="lang-toggle" id="langToggle" type="button" aria-label="Switch language">اردو</button>
        <button class="cart-btn-head" type="button" data-action="open-cart" aria-label="Open cart">
          <svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="21" r="1"/><circle cx="20" cy="21" r="1"/><path d="M1 1h4l2.68 13.39a2 2 0 002 1.61h9.72a2 2 0 002-1.61L23 6H6"/></svg>
          <span data-i18n="cart">Cart</span> <span class="cart-count" id="cartBadge" aria-live="polite">0</span>
        </button>
      </div>
    </div>
  </div>
</header>`;
}

const FOOTER = `<footer class="site-footer">
  <div class="footer-grid">
    <div>
      <img class="footer-logo" src="/images/logo-inverse.svg" alt="Hall Road Lahore" width="300" height="39" loading="lazy" decoding="async">
      <p>G Power &amp; Electronics — Shop No. 1, Sarwar Centre, Hall Road, Lahore, Punjab, Pakistan.</p>
    </div>
    <div>
      <h3>Shop</h3>
      <ul>
        <li><a href="/">All products</a></li>
        <li><a href="/collections/ecoflow.html">EcoFlow power</a></li>
        <li><a href="/collections/inverters.html">Inverters</a></li>
        <li><a href="/collections/batteries.html">Lithium batteries</a></li>
        <li><a href="/collections/solar.html">Solar &amp; MPPT</a></li>
        <li><a href="/collections/chargers.html">Battery chargers</a></li>
        <li><a href="/#WaterHeaters">Water heaters</a></li>
        <li><a href="/tools/solar-calculator.html">Solar calculator</a></li>
      </ul>
    </div>
    <div>
      <h3>Help</h3>
      <ul>
        <li><a href="/about.html">About us</a></li>
        <li><a href="/track.html">Track your order</a></li>
        <li><a href="/blog/">Buying guides</a></li>
        <li><a href="/shipping.html">Shipping &amp; delivery</a></li>
        <li><a href="/returns.html">Returns &amp; warranty</a></li>
        <li><a href="/privacy.html">Privacy policy</a></li>
        <li><a href="/terms.html">Terms of sale</a></li>
      </ul>
    </div>
    <div>
      <h3>Contact</h3>
      <ul>
        <li><a href="tel:03396202062">0339 6202062</a></li>
        <li><a href="mailto:gpower.pk1@gmail.com">gpower.pk1@gmail.com</a></li>
        <li>Mon-Sat, 9:00am to 5:00pm</li>
      </ul>
    </div>
  </div>
  <p class="footer-legal">&copy; ${SITE_YEAR} hallroadlahore.com. Prices in PKR and subject to change. Warranty terms are listed on each product page.</p>
</footer>
<script src="/site.config.js?v=${CFG_V}" defer></script>
<script src="/products.js?v=${PROD_V}" defer></script>
<script src="/app.js?v=${APP_V}" defer></script>`;

/* Helper: dynamic MPPT comparison table built straight from products.json */
const mpptRows = products
  .filter(x => /\bmppt\b/i.test(x.title.en))
  .map(x => {
    const sp = x.specs || {};
    const ampsStr = sp['Max charge current'] || sp['Charging Current'] || '';
    const ampsNum = parseInt(ampsStr, 10) || 0;
    const voc = sp['Max PV input (VOC)'] || sp['Max PV VOC'] || '—';
    const sys = sp['Battery system'] || sp['System Voltage'] || '—';
    const type = /hybrid/i.test(sp['Type'] || x.title.en) ? 'Hybrid MPPT' : 'MPPT';
    const wShort = (x.warranty || '').replace(/\.$/, '').replace(/ official Simtek warranty/i, ' Simtek').replace(/ shop replacement warranty.*/i, ' shop');
    return { p: x, ampsNum, amps: ampsStr || '—', voc, sys, type, wShort };
  })
  .sort((a, b) => a.ampsNum - b.ampsNum);

function renderMpptCompareTable(currentSlug = '') {
  if (!mpptRows.length) return '';
  return `<div class="pdp-guide-table-wrap mppt-compare-wrap"><table class="pdp-guide-table mppt-compare-table">
        <thead>
          <tr>
            <th>Model</th>
            <th>Current</th>
            <th>Max PV (VOC)</th>
            <th>Battery</th>
            <th>Type</th>
            <th>Warranty</th>
            <th>Price</th>
          </tr>
        </thead>
        <tbody>
          ${mpptRows.map(r => {
            const active = r.p.slug === currentSlug;
            const modelName = formatModelLabel(r.p.brand, r.p.specs && r.p.specs.Model, r.p.title.en);
            const label = active
              ? `<strong>${escapeHtml(modelName)}</strong> <span class="mppt-here-pill">Viewing</span>`
              : `<a href="/products/${r.p.slug}.html">${escapeHtml(modelName)}</a>`;
            return `<tr${active ? ' class="is-current"' : ''}>
            <td>${label}</td>
            <td><strong>${escapeHtml(r.amps)}</strong></td>
            <td>${escapeHtml(r.voc)}</td>
            <td>${escapeHtml(r.sys)}</td>
            <td>${escapeHtml(r.type)}</td>
            <td>${escapeHtml(r.wShort)}</td>
            <td class="mppt-price-cell"><strong>Rs. ${r.p.price.toLocaleString('en-PK')}</strong></td>
          </tr>`;
          }).join('\n          ')}
        </tbody>
      </table></div>`;
}

/* Helper: dynamic Battery Charger comparison table built straight from products.json */
const chargerRows = products
  .filter(x => x.category === 'Chargers')
  .map(x => {
    const sp = x.specs || {};
    const out = sp['Output'] || '—';
    const inp = sp['Input'] || '—';
    const disp = sp['Display'] || '—';
    const type = sp['Type'] || '—';
    const wShort = (x.warranty || '').replace(/\.$/, '').replace(/ official Simtek warranty/i, ' Simtek');
    return { p: x, out, inp, disp, type, wShort };
  })
  .sort((a, b) => a.p.price - b.p.price);

function renderChargerCompareTable(currentSlug = '') {
  if (!chargerRows.length) return '';
  return `<div class="pdp-guide-table-wrap mppt-compare-wrap"><table class="pdp-guide-table mppt-compare-table charger-compare-table">
        <thead>
          <tr>
            <th>Model</th>
            <th>Output</th>
            <th>Display</th>
            <th>Input AC</th>
            <th>Type</th>
            <th>Warranty</th>
            <th>Price</th>
          </tr>
        </thead>
        <tbody>
          ${chargerRows.map(r => {
            const active = r.p.slug === currentSlug;
            const modelName = formatModelLabel(r.p.brand, r.p.specs && r.p.specs.Model, r.p.title.en);
            const label = active
              ? `<strong>${escapeHtml(modelName)}</strong> <span class="mppt-here-pill">Viewing</span>`
              : `<a href="/products/${r.p.slug}.html">${escapeHtml(modelName)}</a>`;
            return `<tr${active ? ' class="is-current"' : ''}>
            <td>${label}</td>
            <td><strong>${escapeHtml(r.out)}</strong></td>
            <td>${escapeHtml(r.disp)}</td>
            <td>${escapeHtml(r.inp)}</td>
            <td>${escapeHtml(r.type)}</td>
            <td>${escapeHtml(r.wShort)}</td>
            <td class="mppt-price-cell"><strong>Rs. ${r.p.price.toLocaleString('en-PK')}</strong></td>
          </tr>`;
          }).join('\n          ')}
        </tbody>
      </table></div>`;
}

function quickCollectionNav(activeSlug = '') {
  const items = [
    { slug: 'all', href: '/', label: 'All Products' },
    { slug: 'inverters', href: '/collections/inverters.html', label: 'Inverters' },
    { slug: 'batteries', href: '/collections/batteries.html', label: 'Batteries' },
    { slug: 'solar', href: '/collections/solar.html', label: 'Solar & MPPT' },
    { slug: 'chargers', href: '/collections/chargers.html', label: 'Battery Chargers' },
    { slug: 'ecoflow', href: '/collections/ecoflow.html', label: 'EcoFlow' },
    { slug: 'calc', href: '/tools/solar-calculator.html', label: 'Solar Calculator' }
  ];
  return `<nav class="quick-collection-bar" aria-label="Browse collections">${items.map(it =>
    `<a class="qc-pill${it.slug === activeSlug ? ' active' : ''}" href="${it.href}"${it.slug === activeSlug ? ' aria-current="page"' : ''}>${escapeHtml(it.label)}</a>`
  ).join('')}</nav>`;
}

/* --------------------------------------------------------- product pages */
fs.rmSync(productsDir, { recursive: true, force: true });
fs.mkdirSync(productsDir, { recursive: true });
const changedProductUrls = new Set();

for (const p of products) {
  const url = `${SITE}/products/${p.slug}.html`;
  const ogImg = toAbsUrl(p.images[0]);
  const hasSizes = Array.isArray(p.sizes) && p.sizes.length > 0;
  const variantLegend = (p.variantLabel && p.variantLabel.en) || 'Select option';
  const offers = p.variants.map(v => ({
    '@type': 'Offer',
    name: v.name,
    url,
    priceCurrency: 'PKR',
    price: p.price + v.extraCost,
    priceValidUntil: '2027-12-31',
    itemCondition: 'https://schema.org/NewCondition',
    availability: p.stock > 0 ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
    seller: { '@type': 'Organization', name: 'G Power & Electronics (Hall Road Lahore)' },
    shippingDetails: {
      '@type': 'OfferShippingDetails',
      shippingRate: { '@type': 'MonetaryAmount', value: shippingFee, currency: 'PKR' },
      shippingDestination: { '@type': 'DefinedRegion', addressCountry: 'PK' }
    },
    hasMerchantReturnPolicy: {
      '@type': 'MerchantReturnPolicy',
      applicableCountry: 'PK',
      returnPolicyCategory: 'https://schema.org/MerchantReturnFiniteReturnWindow',
      merchantReturnDays: 7,
      returnMethod: 'https://schema.org/ReturnByMail'
    }
  }));
  const exactReviews = siteReviews.filter(r => r && r.sku && String(r.sku).toUpperCase() === String(p.sku || '').toUpperCase());
  const exactAvg = exactReviews.length
    ? Number((exactReviews.reduce((acc, r) => acc + (Number(r.stars) || 5), 0) / exactReviews.length).toFixed(1))
    : 0;
  const matchedQA = siteQA
    .map((item, idx) => {
      const exact = !!(item.sku && String(item.sku).toUpperCase() === String(p.sku || '').toUpperCase());
      const catMatch = !!(item.category && item.category === p.category);
      const allMatch = item.category === 'all';
      return { item, score: exact ? 10 : (catMatch ? 4 : (allMatch ? 1 : 0)), idx };
    })
    .filter(x => x.score > 0)
    .sort((a, b) => (b.score - a.score) || (a.idx - b.idx))
    .slice(0, 4)
    .map(x => x.item);

  const productNode = {
    '@type': 'Product',
    name: p.title.en,
    sku: p.sku,
    brand: { '@type': 'Brand', name: p.brand },
    image: p.images.map(i => toAbsUrl(i)),
    description: p.summary.en,
    category: p.category,
    offers: offers.length === 1 ? offers[0] : { '@type': 'AggregateOffer', lowPrice: Math.min(...offers.map(o => o.price)), highPrice: Math.max(...offers.map(o => o.price)), priceCurrency: 'PKR', offerCount: offers.length, offers },
    additionalProperty: [
      ...Object.entries(p.specs || {}).map(([k, v]) => ({ '@type': 'PropertyValue', name: k, value: String(v) })),
      ...(hasSizes ? [{ '@type': 'PropertyValue', name: 'Available sizes', value: p.sizes.map(sz => sz.name).join(', ') }] : [])
    ]
  };
  if (exactReviews.length) {
    productNode.aggregateRating = {
      '@type': 'AggregateRating',
      ratingValue: exactAvg,
      reviewCount: exactReviews.length,
      bestRating: 5,
      worstRating: 1
    };
    productNode.review = exactReviews.map(r => ({
      '@type': 'Review',
      author: { '@type': 'Person', name: r.name },
      reviewRating: { '@type': 'Rating', ratingValue: Number(r.stars) || 5, bestRating: 5, worstRating: 1 },
      reviewBody: r.en
    }));
  }
  const graphNodes = [
    productNode,
    {
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Home', item: `${SITE}/` },
        { '@type': 'ListItem', position: 2, name: p.title.en, item: url }
      ]
    }
  ];
  if (matchedQA.length) {
    graphNodes.push({
      '@type': 'FAQPage',
      mainEntity: matchedQA.map(q => ({
        '@type': 'Question',
        name: q.q.en,
        acceptedAnswer: { '@type': 'Answer', text: q.a.en }
      }))
    });
  }
  const jsonLd = JSON.stringify({ '@context': 'https://schema.org', '@graph': graphNodes }).replace(/</g, '\\u003c');

  const payMeta = isFullAdvanceProduct(p)
    ? `${advanceDiscountPct}% OFF on full advance via EasyPaisa/JazzCash`
    : 'Cash on Delivery across Pakistan';
  const lcpPreload = `<link rel="preload" as="image" href="${toSrc(p.images[0])}" imagesrcset="${toSrc(thumbSrc(p.images[0]))} 400w, ${toSrc(p.images[0])} 800w" imagesizes="(max-width: 760px) 100vw, 620px" fetchpriority="high">`;
  const html = `${head({
    title: `${p.title.en} - Price in Pakistan | Hall Road Lahore`,
    description: `${p.summary.en} Price Rs. ${p.price.toLocaleString('en-PK')} (${payMeta}). ${p.warranty}`,
    canonical: url, image: ogImg, jsonLd, extraHead: lcpPreload
  })}
<body class="page-product">
${siteHeader('shop')}
<main id="main" class="pdp-page" data-product-id="${p.id}">
  ${quickCollectionNav(p.category === 'Inverters' ? 'inverters' : p.category === 'Batteries' ? 'batteries' : p.category === 'Solar' ? 'solar' : p.category === 'Chargers' ? 'chargers' : p.category === 'EcoFlow' ? 'ecoflow' : '')}
  <nav class="breadcrumbs" aria-label="Breadcrumb">
    <ol>
      <li><a href="/">Home</a></li>
      <li><a href="/#${p.category}">${escapeHtml((categories.find(c => c.id === p.category) || {}).en || p.category)}</a></li>
      <li aria-current="page">${escapeHtml(p.title.en)}</li>
    </ol>
  </nav>

  <div class="pdp-page-grid">
    <div class="pdp-page-media">
      <div class="pdp-img-stage">
        <div class="pdp-img-track" id="pdpImgTrack" role="region" aria-label="Product photos" tabindex="0">${p.images.map((im, i) => {
          const zSrc = (Array.isArray(p.zoomImages) && p.zoomImages[i]) ? p.zoomImages[i] : im;
          const altTxt = p.images.length > 1 ? `${p.title.en} — photo ${i + 1} of ${p.images.length}` : p.title.en;
          const loadAttr = i === 0 ? ' fetchpriority="high" decoding="async"' : ` decoding="async" loading="${i <= 1 ? 'eager' : 'lazy'}"`;
          return `<div class="pdp-img-slide" data-slide-index="${i}"><img ${i === 0 ? 'id="pdpMainImg" ' : ''}class="pdp-main-img" src="${toSrc(im)}" srcset="${toSrc(thumbSrc(im))} 400w, ${toSrc(im)} 800w" sizes="(max-width: 760px) 100vw, 620px" data-zoom-src="${toSrc(zSrc)}" alt="${escapeHtml(altTxt)}" width="800" height="800" draggable="false"${loadAttr}></div>`;
        }).join('')}</div>
        ${p.images.length > 1 ? `<button type="button" class="pdp-slide-nav prev" id="pdpSlidePrev" aria-label="Previous photo" disabled><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="15 18 9 12 15 6"/></svg></button>
        <button type="button" class="pdp-slide-nav next" id="pdpSlideNext" aria-label="Next photo"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="9 18 15 12 9 6"/></svg></button>
        <span class="pdp-img-count" id="pdpImgCount" aria-live="polite">1 / ${p.images.length}</span>` : ''}
        <button type="button" class="pdp-zoom-trigger" data-action="open-zoom" aria-label="Zoom product image">
          <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><line x1="21" y1="21" x2="16.65" y2="16.65"/><line x1="11" y1="8" x2="11" y2="14"/><line x1="8" y1="11" x2="14" y2="11"/></svg>
          <span>Zoom</span>
        </button>
      </div>
      <div class="pdp-dots" id="pdpDots" role="group" aria-label="Product image position">
        ${p.images.map((_, i) => `<button type="button" class="pdp-dot${i === 0 ? ' active' : ''}" data-dot-index="${i}" aria-label="Show image ${i + 1}" aria-current="${i === 0 ? 'true' : 'false'}"></button>`).join('\n        ')}
      </div>
      ${p.images.length > 1 ? `<div class="pdp-thumbs" role="group" aria-label="Product images">
        ${p.images.map((img, i) => `<button type="button" class="pdp-thumb${i === 0 ? ' active' : ''}" data-image-index="${i}" aria-label="Show image ${i + 1}"><img src="${toSrc(thumbSrc(img))}" alt="" width="80" height="80" loading="lazy" decoding="async"></button>`).join('\n        ')}
      </div>` : ''}
    </div>

    <div class="pdp-page-info">
      <p class="pdp-brand">${escapeHtml(p.brand)} &middot; SKU ${escapeHtml(p.sku)}</p>
      <h1 class="pdp-title">${escapeHtml(p.title.en)}</h1>
      <div class="pdp-jump-links" aria-label="Customer reviews and questions">
        <a href="#write-review" class="pdp-jump-link" data-action="jump-review"><span class="pdp-jump-stars" id="pdpJumpStars" aria-hidden="true">${exactReviews.length ? ('&#9733;'.repeat(Math.round(exactAvg)) + '&#9734;'.repeat(5 - Math.round(exactAvg))) : '&#9734;'}</span> <span id="pdpJumpReviewText">${exactReviews.length ? `${exactAvg.toFixed(1)} (${exactReviews.length}) &middot; Write a review` : 'Write a review'}</span></a>
        <span class="pdp-jump-sep" aria-hidden="true">&middot;</span>
        <a href="#ask-question" class="pdp-jump-link" data-action="jump-qa"><span id="pdpJumpQaText">Ask a question</span></a>
      </div>
      ${p.manual ? `<div class="pdp-top-actions"><a class="pdp-datasheet-pill" href="${toSrc(p.manual.url)}" target="_blank" rel="noopener"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/><path d="M12 18v-6"/><path d="m9 15 3 3 3-3"/></svg> View User Manual / Datasheet (PDF)</a></div>` : ''}
      <p class="pdp-summary">${escapeHtml(p.summary.en)}</p>

      <div class="pdp-price-row">
        <span class="pdp-price-current" id="pdpPriceCurrent">Rs. ${p.price.toLocaleString('en-PK')}</span>
        ${p.oldPrice ? `<span class="pdp-price-old">Rs. ${p.oldPrice.toLocaleString('en-PK')}</span>` : ''}
        ${p.oldPrice && p.oldPrice > p.price ? `<span class="pdp-save">Save Rs. ${(p.oldPrice - p.price).toLocaleString('en-PK')} (${baseDiscount(p)}%)</span>` : ''}
      </div>

      <p class="pdp-advance-save"><span class="pdp-advance-save-tag">${advanceDiscountPct}% OFF</span> Pay full advance via EasyPaisa / JazzCash — the ${taxRatePct}% tax is <strong>waived</strong> automatically at checkout.</p>

      <div class="stock-line" data-stock="${p.stock}">
        ${p.stock > 0 ? `<span class="stock-dot in"></span> In stock - ${p.stock} available, dispatched within 24 hours`
                      : `<span class="stock-dot out"></span> Out of stock - message us on WhatsApp for availability`}
      </div>

      <div class="pdp-buybox">
        ${hasSizes ? `<fieldset class="variant-set">
          <legend id="sizeLegend">Size</legend>
          <div class="variant-pills" id="sizePills" role="radiogroup" aria-labelledby="sizeLegend">
            ${p.sizes.map((sz, i) => `<button type="button" role="radio" aria-checked="${i === 0}" class="variant-pill${i === 0 ? ' selected' : ''}" data-size-index="${i}">${escapeHtml(sz.name)}</button>`).join('\n            ')}
          </div>
        </fieldset>

        ` : ''}<fieldset class="variant-set">
          <legend>${escapeHtml(variantLegend)}</legend>
          <div class="variant-pills" id="variantPills" role="radiogroup" aria-label="${p.variantLabel ? escapeHtml(variantLegend) : 'Product options'}">
            ${p.variants.map((v, i) => `<button type="button" role="radio" aria-checked="${i === 0}" class="variant-pill${i === 0 ? ' selected' : ''}" data-variant-index="${i}">${escapeHtml(v.name)}${v.extraCost ? ` <span class="variant-up">+Rs. ${v.extraCost.toLocaleString('en-PK')}</span>` : ''}</button>`).join('\n            ')}
          </div>
        </fieldset>

        <div class="pdp-qty-row">
          <span class="pdp-section-label" id="qtyLabel">Quantity</span>
          <div class="pdp-qty-controls">
            <div class="qty-stepper" role="group" aria-labelledby="qtyLabel">
              <button type="button" class="qty-btn" data-action="qty-dec" aria-label="Decrease quantity">&minus;</button>
              <span class="qty-display" id="qtyDisplay" aria-live="polite">1</span>
              <button type="button" class="qty-btn" data-action="qty-inc" aria-label="Increase quantity">+</button>
            </div>
            <button type="button" class="pdp-share-btn" data-action="share-product" aria-label="Share product link" title="Share product link">
              <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><line x1="8.59" y1="13.51" x2="15.42" y2="17.49"/><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"/></svg>
              <span>Share</span>
            </button>
          </div>
        </div>

        ${p.stock > 0 ? `<button type="button" class="checkout-btn add-to-cart-btn" data-action="add-from-page">Add to Cart</button>` : ''}
        <a class="whatsapp-order-link${p.stock > 0 ? '' : ' primary'}" href="#" data-action="${p.stock > 0 ? 'buy-now' : 'ask-whatsapp'}" data-product-id="${p.id}" rel="nofollow">${p.stock > 0 ? 'Order directly on WhatsApp' : 'Ask on WhatsApp for availability'}</a>
        <p class="buybox-note">${isFullAdvanceProduct(p)
          ? `100% advance via EasyPaisa / JazzCash (no COD) &middot; ${advanceDiscountPct}% OFF automatically waives ${taxRatePct}% est. tax.`
          : `COD with small EasyPaisa / JazzCash advance (from Rs. 500) &middot; Save ${advanceDiscountPct}% on full advance.`}</p>
      </div>

      <ul class="pdp-trust-strip pdp-policy-list" aria-label="Warranty, delivery and payment terms">
        <li>
          <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="m9 12 2 2 4-4"/></svg>
          <span><strong>Warranty:</strong> ${escapeHtml(p.warranty)}</span>
        </li>
        <li>
          <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>
          <span><strong>Delivery:</strong> Rs. ${shippingFee.toLocaleString('en-PK')} nationwide &middot; 2–5 business days (24h dispatch Mon–Sat)</span>
        </li>
        ${isFullAdvanceProduct(p) ? `<li class="policy-alert">
          <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>
          <span><strong>Full Advance Required (No COD):</strong> 100% advance via EasyPaisa / JazzCash for MPPTs, Inverters &amp; Power Stations.</span>
        </li>` : `<li>
          <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>
          <span><strong>Easy COD Advance:</strong> Rs. 500 (&lt;10k), Rs. 1,000 (10k–20k), Rs. 3,000 (20k–50k) via EasyPaisa / JazzCash.</span>
        </li>`}
        <li class="policy-discount">
          <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="9" cy="9" r="2"/><circle cx="15" cy="15" r="2"/><line x1="16" y1="8" x2="8" y2="16"/><rect x="3" y="3" width="18" height="18" rx="4"/></svg>
          <span>${isFullAdvanceProduct(p)
            ? `<strong>${advanceDiscountPct}% Tax Waived (${advanceDiscountPct}% OFF):</strong> Automatically applied at checkout — offsets the ${taxRatePct}% est. tax so Rs. 0 is due on delivery.`
            : `<strong>Save ${advanceDiscountPct}% OFF:</strong> Pay 100% in advance via EasyPaisa / JazzCash at checkout (offsets ${taxRatePct}% est. tax).`}</span>
        </li>
        ${isHeavyCargoProduct(p) ? `<li>
          <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="1" y="3" width="15" height="13"/><polygon points="16 8 20 8 23 11 23 16 16 16 16 8"/><circle cx="5.5" cy="18.5" r="2.5"/><circle cx="18.5" cy="18.5" r="2.5"/></svg>
          <span><strong>Heavy Parcel — Cargo Service</strong><br><small>Heavy units may dispatch via Cargo Service (customer pays cargo fee on delivery).</small></span>
        </li>` : ''}
      </ul>

      <dl class="spec-table">
        ${Object.entries(p.specs || {}).map(([k, v]) => `<div><dt>${escapeHtml(k)}</dt><dd>${escapeHtml(String(v))}</dd></div>`).join('\n        ')}
      </dl>
    </div>
  </div>

  <section class="pdp-page-details">
    <h2>Key features</h2>
    <ul class="feature-list">
      ${p.features.en.map(f => `<li>${escapeHtml(f)}</li>`).join('\n      ')}
    </ul>${p.manual ? `

    <div class="pdp-manual-card">
      <div class="pdp-manual-copy">
        <span class="pdp-manual-icon" aria-hidden="true">PDF</span>
        <div>
          <h3>${escapeHtml(p.manual.title || 'User Manual')}</h3>
          ${p.manual.subtitle ? `<p>${escapeHtml(p.manual.subtitle)}</p>` : ''}
        </div>
      </div>
      <a class="pdp-manual-btn" href="${toSrc(p.manual.url)}" target="_blank" rel="noopener">${escapeHtml(p.manual.label || 'Download Manual (PDF)')}</a>
    </div>` : ''}${Array.isArray(p.guides) && p.guides.length ? `

    <div class="pdp-guides">
      <h2>Technical manual &amp; setup guides</h2>
      ${p.guides.map(g => `<details class="pdp-guide"${g.open ? ' open' : ''}>
        <summary>${escapeHtml(g.title)}</summary>
        <div class="pdp-guide-body">
          ${g.intro ? `<p class="pdp-guide-intro">${escapeHtml(g.intro)}</p>` : ''}${Array.isArray(g.columns) && Array.isArray(g.rows) ? `<div class="pdp-guide-table-wrap"><table class="pdp-guide-table">
            <thead><tr>${g.columns.map(col => `<th>${escapeHtml(col)}</th>`).join('')}</tr></thead>
            <tbody>${g.rows.map(row => `<tr>${row.map(cell => {
              const s = String(cell);
              const isRtl = /[\u0600-\u06FF]/.test(s);
              return `<td${isRtl ? ' dir="rtl" lang="ur" class="ur-cell"' : ''}>${escapeHtml(s)}</td>`;
            }).join('')}</tr>`).join('')}</tbody>
          </table></div>` : ''}${Array.isArray(g.items) && g.items.length ? `<ul class="pdp-guide-list">
            ${g.items.map(it => `<li>${escapeHtml(it)}</li>`).join('\n            ')}
          </ul>` : ''}${g.note ? `<p class="pdp-guide-note">${escapeHtml(g.note)}</p>` : ''}
        </div>
      </details>`).join('\n      ')}
    </div>` : ''}${/\bmppt\b/i.test(p.title.en) ? `

    <div class="pdp-guides mppt-pdp-compare">
      <details class="pdp-guide">
        <summary>Compare all MPPT controllers (40A – 120A)</summary>
        <div class="pdp-guide-body">
          <p class="pdp-guide-intro">Compare live prices, max solar panel input (VOC), and warranty across all ${mpptRows.length} MPPT controllers in stock. Need help sizing? Try our <a href="/tools/solar-calculator.html">Solar Calculator</a>.</p>
          ${renderMpptCompareTable(p.slug)}
        </div>
      </details>
    </div>` : ''}${p.category === 'Chargers' ? `

    <div class="pdp-guides mppt-pdp-compare">
      <details class="pdp-guide">
        <summary>Compare all Simtek battery chargers (20A – 30A)</summary>
        <div class="pdp-guide-body">
          <p class="pdp-guide-intro">Compare output current, meter display, AC input range, and live price across all ${chargerRows.length} genuine Simtek automatic battery chargers in stock.</p>
          ${renderChargerCompareTable(p.slug)}
        </div>
      </details>
    </div>` : ''}

    <div class="detail-cards">
      <div class="detail-card">
        <h3>Warranty</h3>
        <p>${escapeHtml(p.warranty)}</p>
        <p><a href="/returns.html">Full returns &amp; warranty policy</a></p>
      </div>
      <div class="detail-card">
        <h3>Delivery</h3>
        <p>Rs. ${shippingFee.toLocaleString('en-PK')} nationwide courier (2–5 working days, dispatched in 24 hrs Mon–Sat).${isHeavyCargoProduct(p) ? ' Heavyweight parcels may dispatch via Cargo Service (charges payable on delivery).' : ''}</p>
        <p><a href="/shipping.html">Shipping &amp; cargo details</a></p>
      </div>
      <div class="detail-card">
        <h3>Payment</h3>
        <p>${isFullAdvanceProduct(p)
          ? `100% advance via EasyPaisa / JazzCash required (no COD). ${advanceDiscountPct}% OFF automatically waives the ${taxRatePct}% est. tax at checkout.`
          : `COD with partial EasyPaisa / JazzCash advance (Rs. 500–3,000), or ${advanceDiscountPct}% OFF on full advance.`}</p>
        <p><a href="/terms.html">Payment rules &amp; terms</a></p>
      </div>
    </div>

    <div class="pdp-shop-card" aria-label="Verified Hall Road shop location">
      <div class="pdp-shop-main">
        <span class="pdp-shop-pin" aria-hidden="true">
          <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg>
        </span>
        <div>
          <div class="pdp-shop-eyebrow">Verified Hall Road Shop</div>
          <h3>G Power &amp; Electronics</h3>
          <p>Shop No. 1, Sarwar Centre, Hall Road, Lahore &middot; Mon–Sat, 9:00am–5:00pm (PKT). Visit in person or verify stock on official WhatsApp before sending advance payment.</p>
        </div>
      </div>
      <div class="pdp-shop-actions">
        <a class="pdp-shop-btn primary" href="https://www.google.com/maps/search/?api=1&amp;query=Sarwar+Centre+Hall+Road+Lahore" target="_blank" rel="noopener">Open in Google Maps &rarr;</a>
        <a class="pdp-shop-btn" href="tel:03396202062">Call 0339 6202062</a>
      </div>
    </div>

    <div class="pdp-reviews-block" id="pdpReviewsBlock" hidden>
      <span id="write-review" class="anchor-offset" aria-hidden="true"></span>
      <div class="pdp-reviews-head">
        <div class="pdp-reviews-title-wrap">
          <h2 id="pdpReviewsHeading">Customer reviews</h2>
          <span class="pdp-reviews-sub" id="pdpReviewsSub"></span>
        </div>
        <div class="pdp-community-actions">
          <button type="button" class="pdp-comm-btn primary" id="openReviewFormBtn" aria-expanded="false" aria-controls="pdpReviewFormWrap">&#9733; Write a Review</button>
          <a class="pdp-comm-btn" id="googleReviewLink" href="${escapeHtml(googleReviewUrl || 'https://www.google.com/maps/search/?api=1&query=Sarwar+Centre+Hall+Road+Lahore')}" target="_blank" rel="noopener">${googleReviewUrl ? 'Review on Google' : 'Google Maps'}</a>
        </div>
      </div>
      <div class="pdp-comm-form-wrap" id="pdpReviewFormWrap" data-anchor="write-review" hidden></div>
      <div class="pdp-reviews-grid" id="pdpReviewsGrid"></div>
      <div class="pdp-pending-wrap" id="pdpPendingReviews" hidden></div>
    </div>

    <div class="pdp-qa-block" id="pdpQaBlock" hidden>
      <span id="ask-question" class="anchor-offset" aria-hidden="true"></span>
      <div class="pdp-reviews-head">
        <div class="pdp-reviews-title-wrap">
          <h2 id="pdpQaHeading">Questions &amp; Answers</h2>
          <span class="pdp-reviews-sub" id="pdpQaSub">Answered by G Power &amp; Electronics, Hall Road Lahore</span>
        </div>
        <div class="pdp-community-actions">
          <button type="button" class="pdp-comm-btn primary" id="openQaFormBtn" aria-expanded="false" aria-controls="pdpQaFormWrap">Ask a Question</button>
        </div>
      </div>
      <div class="pdp-comm-form-wrap" id="pdpQaFormWrap" data-anchor="ask-question" hidden></div>
      <div class="pdp-qa-list" id="pdpQaList"></div>
      <div class="pdp-pending-wrap" id="pdpPendingQa" hidden></div>
    </div>
  </section>

  <section class="related-section">
    <h2>You may also like</h2>
    <div class="related-grid">
      ${products.filter(x => x.category === p.category && x.id !== p.id).slice(0, 4).map(r => `
      <a class="related-card" href="/products/${r.slug}.html">
        <img src="${toSrc(thumbSrc(r.images[0]))}" srcset="${toSrc(thumbSrc(r.images[0]))} 400w, ${toSrc(r.images[0])} 800w" sizes="(max-width: 760px) 45vw, 260px" alt="${escapeHtml(r.title.en)}" width="200" height="200" loading="lazy" decoding="async">
        <div class="related-title">${escapeHtml(r.title.en)}</div>
        <div class="related-price">Rs. ${r.price.toLocaleString('en-PK')}</div>
      </a>`).join('\n      ')}
    </div>
  </section>

  <div class="pdp-mobile-cta${p.stock > 0 ? ' has-price' : ''}">
    <div class="pdp-mcta-price">
      <strong id="pdpMobilePrice">Rs. ${p.price.toLocaleString('en-PK')}</strong>
      ${p.oldPrice && p.oldPrice > p.price ? `<s id="pdpMobileOld">Rs. ${p.oldPrice.toLocaleString('en-PK')}</s>` : '<s id="pdpMobileOld" style="display:none"></s>'}
    </div>
    ${p.stock > 0 ? '<button type="button" class="checkout-btn" data-action="add-from-page">Add to Cart</button>' : ''}
    <a class="whatsapp-order-link${p.stock > 0 ? '' : ' primary'}" href="#" data-action="${p.stock > 0 ? 'buy-now' : 'ask-whatsapp'}" data-product-id="${p.id}" rel="nofollow">${p.stock > 0 ? 'WhatsApp' : 'Ask on WhatsApp'}</a>
  </div>
</main>
${FOOTER}
</body>
</html>`;
  if (prevProductHtml.get(p.slug) !== html) changedProductUrls.add(url);
  fs.writeFileSync(path.join(ROOT, 'products', `${p.slug}.html`), html);
}

/* --------------------------------------------------------- collection pages */
/* Short, crawlable buying hubs. The homepage chips are fast filters; these pages
   give each range its own title, intro copy and internal links for SEO. */
const collectionsDir = path.join(ROOT, 'collections');
fs.mkdirSync(collectionsDir, { recursive: true });
const collectionDefs = [
  {
    slug: 'ecoflow',
    category: 'EcoFlow',
    title: 'EcoFlow Power Stations & RAPID Power Banks',
    description: `Shop EcoFlow RIVER and DELTA portable power stations, extra batteries, RAPID magnetic power banks and GaN chargers in Pakistan. Rs. ${shippingFee} courier or Cargo delivery, ${advanceDiscountPct}% OFF full advance.`,
    intro: 'Portable power for Lahore, Karachi and every city in Pakistan. RIVER 2 series for phones and laptops; DELTA series for home backup and heavy appliances; RAPID magnetic power banks for everyday carry.'
  },
  {
    slug: 'solar',
    category: 'Solar',
    title: 'Solar Accessories & MPPT Controllers',
    description: `Original Simtek & Energy MPPT solar charge controllers (40A to 120A) and solar panel water drain clips from G Power & Electronics, Hall Road Lahore. Rs. ${shippingFee} delivery, ${advanceDiscountPct}% OFF full advance via EasyPaisa & JazzCash.`,
    intro: 'Bench-tested MPPT controllers and small solar accessories sourced directly from Hall Road. Not sure which controller fits your panels? Compare all 5 models below or use our free solar calculator.'
  },
  {
    slug: 'inverters',
    category: 'Inverters',
    title: 'Solar & Battery Inverters',
    description: `MUST Power LIONEX DUAL 6KW IP65, OPTIMUM DUAL 4KW & 6KW, MAGNUM-DUAL 3.5KW & 5.5KW hybrid inverters, Simtek Flux PV9000 grid-sharing solar inverter, Energy and Simko direct-solar PV inverters plus Alkaram battery inverters from Hall Road Lahore. Pair any 48V hybrid with our LiFePO4 battery bank. Rs. ${shippingFee} delivery, ${advanceDiscountPct}% OFF full advance via EasyPaisa & JazzCash.`,
    intro: 'From battery-free daytime and real-time grid-sharing solar inverters to 12V battery inverters for fans, lights and TVs. The MUST Power range runs from the compact MAGNUM-DUAL 3.5KW through the slim OPTIMUM-DUAL 4KW and 6KW up to the IP65 LIONEX DUAL 6KW with dual MPPT trackers — every one combining an inverter, MPPT solar charger and battery charger in a single wall unit. Every unit is tested before dispatch and backed by our returns policy. Running a 48V hybrid? Add a lithium battery bank from our batteries collection — the 4KW OPTIMUM is 24V, so check the voltage first.'
  },
  {
    slug: 'batteries',
    category: 'Batteries',
    title: 'Lithium Solar Batteries (48V / 51.2V LiFePO4)',
    description: `MUST Power MAXIMUS 48100 5.12kWh 51.2V LiFePO4 lithium battery for 48V hybrid solar inverters — 6000 cycles, CAN/RS485 BMS communication, up to 15 modules in parallel — from Hall Road Lahore. Rs. ${shippingFee} delivery, ${advanceDiscountPct}% OFF full advance via EasyPaisa & JazzCash.`,
    intro: 'The battery bank is the half of a hybrid system people forget to budget for — the inverter and panels are useless after sunset without one. Our lithium range starts with the MUST Power MAXIMUS 48100, a 5.12kWh 51.2V LiFePO4 module that talks to your inverter over CAN or RS485 and stacks up to 15 deep. Match the voltage to your inverter first: this module suits 48V and 51.2V hybrids such as the MUST OPTIMUM 6KW and LIONEX 6KW, not 24V units.'
  },
  {
    slug: 'chargers',
    category: 'Chargers',
    title: 'Simtek Automatic Battery Chargers (12V 20A & 30A)',
    description: `Original Simtek 12V 20A LED, 12V 20A Digital Display, and 12V 30A 3-stage fully automatic battery chargers from G Power & Electronics, Hall Road Lahore. Rs. ${shippingFee} delivery, Cash on Delivery (partial advance) or ${advanceDiscountPct}% OFF full advance.`,
    intro: 'Genuine Simtek switch-mode automatic battery chargers with full-charge auto cut-off and official 3-month Simtek warranty. Ideal for car, UPS, tubular and AGM 12V batteries — compare all 3 models below.'
  },
  /* Brand collections — one /collections page per company, fed by the homepage
     "Shop by brand" rails. Filtered by p.brand in the generation loop below. */
  {
    slug: 'tomzn',
    brand: 'TOMZN',
    title: 'TOMZN Voltage Protectors & Smart WiFi Breakers',
    description: `Original TOMZN TOVPD1-63VAE 63A voltage and current protector, plus TOB9SD-VAP 40A and TOB9S-VAP 63A WiFi models with Tuya app control and kWh metering, from Hall Road Lahore. Rs. ${shippingFee} courier delivery, COD with partial advance or ${advanceDiscountPct}% OFF full advance.`,
    intro: 'DIN-rail protectors that guard your fridge, AC and whole circuits from over-voltage, under-voltage and overcurrent, with live V/A/kWh readings. Choose a WiFi model for TuyaSmart / Smart Life app control, or the TOVPD1-63VAE for simple button settings without an app.'
  },
  {
    slug: 'simtek',
    brand: 'Simtek',
    title: 'Simtek MPPT Controllers, Inverters & Chargers',
    description: `Original Simtek Planet40 40A, DC King 70A and MPPT Plus Hybrid 85A / 120A solar charge controllers, the Flux Series PV9000 grid-sharing inverter and 12V 20A / 30A automatic battery chargers from Hall Road Lahore. Rs. ${shippingFee} courier delivery, COD with partial advance or ${advanceDiscountPct}% OFF full advance.`,
    intro: 'The full Simtek bench-tested range in one place: MPPT controllers from 40A to 120A, the battery-less Flux PV9000 grid-sharing inverter and the 3-stage automatic 12V battery chargers. Every unit is tested before dispatch.'
  },
  {
    slug: 'must-power',
    brand: 'MUST Power',
    title: 'MUST Power Hybrid Inverters & Lithium Batteries',
    description: `MUST Power MAGNUM DUAL, OPTIMUM DUAL and LIONEX DUAL hybrid solar inverters (3.5KW to 6KW) plus MAXIMUS 48100 5.12kWh and 2.56kWh LiFePO4 lithium batteries from Hall Road Lahore. Rs. ${shippingFee} courier delivery, 100% advance required.`,
    intro: 'Pure sine wave hybrid inverters with dual MPPT and built-in MPPT solar chargers, paired with the MAXIMUS LiFePO4 battery bank — 6000 cycles, CAN/RS485 BMS, up to 15 modules in parallel.'
  },
  {
    slug: 'alkaram',
    brand: 'Alkaram',
    title: 'Alkaram Power Inverters (12V DC to 220V AC)',
    description: `Alkaram 2000W, 3000W, 4000W and 6000W 12V DC to 220V AC power inverters with digital display from Hall Road Lahore. Rs. ${shippingFee} courier delivery, COD with partial advance.`,
    intro: 'Reliable 12V battery inverters for fans, lights, TVs and small appliances — four sizes from 2000W to 6000W, each with a digital display and backed by a 6-month shop replacement warranty.'
  },
  {
    slug: 'energy',
    brand: 'Energy',
    title: 'Energy PV Inverters & MPPT Controllers',
    description: `Energy 1.5KW direct-solar PV inverter (works without a battery) and Energy MPPT 80A 12V/24V solar charge controller with 98% efficiency from Hall Road Lahore. Rs. ${shippingFee} courier delivery, COD with partial advance.`,
    intro: 'Two focused products: a battery-less 1.5KW direct-solar inverter for daytime loads and a high-efficiency 80A MPPT controller for 12V/24V panels.'
  },
  {
    slug: 'g-power',
    brand: 'G Power',
    title: 'G Power Home & Solar Essentials',
    description: `G Power & Electronics store-brand essentials: instant electric water heater tap with digital display and stainless steel / plastic solar panel water drain clips from Hall Road Lahore. Rs. ${shippingFee} courier delivery.`,
    intro: 'Our own shop-brand smalls — the instant water heater tap with digital display and the stainless or plastic solar panel water drain clips that keep panel frames dry.'
  },
  {
    slug: 'simko',
    brand: 'Simko',
    title: 'Simko PV Inverters (Black Panther & PV-7200)',
    description: `Original Simko PV inverters from Hall Road Lahore — the 3.2KW Black Panther direct-solar inverter (2-4 panels) and the PV-7200 VM Series with real-time Wapda sharing (2-9 panels). Rs. ${shippingFee} courier delivery, COD with partial advance or ${advanceDiscountPct}% OFF full advance.`,
    intro: 'Made-in-Pakistan Simko PV inverters that run fans, lights, fridge and TV straight from solar — the Black Panther for small daytime setups and the PV-7200 for whole-room loads with real-time grid sharing.'
  },
  {
    slug: 'itel',
    brand: 'itel',
    title: 'itel Pro Hybrid Solar Inverters (3kW - 6kW)',
    description: `itel Pro IP54 hybrid solar inverters — 3kW, 4kW and 6kW single-phase units with MPPT charging, pure sine output and 3-year replacement warranty from Hall Road Lahore. Rs. ${shippingFee} courier delivery, COD with partial advance.`,
    intro: 'The itel Pro IP54 range: MPPT hybrid inverters sized from studios to 10-marla homes, with automatic solar/grid/battery switching and lithium or lead-acid battery support. Message us on WhatsApp for current stock before ordering.'
  }
];
for (const c of collectionDefs) {
  /* category collections filter by product type; brand collections filter by
     the manufacturer (added for the homepage "Shop by brand" rails). */
  const list = c.brand ? products.filter(x => x.brand === c.brand) : products.filter(x => x.category === c.category);
  const loc = `${SITE}/collections/${c.slug}.html`;
  const jsonLd = JSON.stringify({
    '@context': 'https://schema.org',
    '@graph': [
      { '@type': 'WebPage', name: c.title, url: loc, description: c.description },
      {
        '@type': 'ItemList', name: c.title, numberOfItems: list.length,
        itemListElement: list.map((x, i) => ({ '@type': 'ListItem', position: i + 1, name: x.title.en, url: `${SITE}/products/${x.slug}.html` }))
      }
    ]
  });
  const cards = list.map(x => {
    const cardSave = (Number(x.oldPrice) > Number(x.price)) ? Number(x.oldPrice) - Number(x.price) : 0;
    const cardSaveBadge = cardSave
      ? `<span class="card-save-badge" aria-hidden="true">Save ${shortMoney(cardSave)}</span>`
      : '';
    const cardNewBadge = x.isNew ? `<span class="card-new-badge" aria-hidden="true">NEW</span>` : '';
    return `
      <a class="product-card" href="/products/${x.slug}.html" aria-label="${escapeHtml(x.title.en)}, Rs. ${x.price.toLocaleString('en-PK')}${cardSave ? `, save Rs. ${cardSave.toLocaleString('en-PK')}` : ''}">
        ${cardSaveBadge}
        ${cardNewBadge}
        ${brandMark(x)}
        <img class="product-image" src="${toSrc(thumbSrc(x.images[0]))}" srcset="${toSrc(thumbSrc(x.images[0]))} 400w, ${toSrc(x.images[0])} 800w" sizes="(max-width: 760px) 45vw, (max-width: 1050px) 30vw, 260px" alt="${escapeHtml(x.title.en)}" width="400" height="400" loading="lazy" decoding="async">
        <h3 class="product-title">${escapeHtml(x.title.en)}</h3>
        <div class="price-box"><span class="current-price">Rs. ${x.price.toLocaleString('en-PK')}</span>${x.oldPrice && x.oldPrice > x.price ? `<span class="old-price">Rs. ${x.oldPrice.toLocaleString('en-PK')}</span>` : ''}</div>
        <span class="btn-add-cart">View Details</span>
      </a>`;
  }).join('\n      ');
  const extraSection = c.slug === 'solar' ? `
  <section class="mppt-compare-section" aria-labelledby="mpptCompareHeading">
    <div class="mppt-compare-head">
      <div>
        <h2 id="mpptCompareHeading">Compare MPPT Solar Charge Controllers</h2>
        <p>Live specs and pricing across all ${mpptRows.length} controllers in stock. All MPPT controllers require 100% full advance via EasyPaisa / JazzCash (save ${advanceDiscountPct}% OFF subtotal).</p>
      </div>
      <a class="pdp-datasheet-pill" href="/tools/solar-calculator.html">Open Solar Calculator →</a>
    </div>
    ${renderMpptCompareTable()}
  </section>` : c.slug === 'chargers' ? `
  <section class="mppt-compare-section" aria-labelledby="chargerCompareHeading">
    <div class="mppt-compare-head">
      <div>
        <h2 id="chargerCompareHeading">Compare Simtek Battery Chargers (20A – 30A)</h2>
        <p>Live specs and pricing across all ${chargerRows.length} automatic 12V chargers. Eligible for COD (with small partial EasyPaisa / JazzCash advance) or save ${advanceDiscountPct}% OFF on full advance.</p>
      </div>
      <a class="pdp-datasheet-pill" href="/shipping.html">Delivery &amp; Advance Rules →</a>
    </div>
    ${renderChargerCompareTable()}
  </section>` : '';
  const html = `${head({
    title: `${c.title} | Hall Road Lahore`,
    description: c.description,
    canonical: loc,
    image: `${SITE}/images/og-cover.png`,
    jsonLd
  })}
<body class="page-static">
${siteHeader(c.slug)}
<main id="main" class="catalog-container">
  ${quickCollectionNav(c.slug)}
  <nav class="breadcrumbs" aria-label="Breadcrumb"><ol><li><a href="/">Home</a></li><li aria-current="page">${escapeHtml(c.title)}</li></ol></nav>
  <div class="catalog-intro">
    <h1 class="catalog-seo-title">${escapeHtml(c.title)}</h1>
    <p class="catalog-seo-sub">${escapeHtml(c.intro)} <a href="/shipping.html">Flat Rs. ${shippingFee.toLocaleString('en-PK')} delivery nationwide →</a></p>
  </div>
  <div class="product-grid" id="collectionGrid">${cards}
  </div>${extraSection}
</main>
${FOOTER}
</body>
</html>`;
  fs.writeFileSync(path.join(collectionsDir, `${c.slug}.html`), html);
}

/* ------------------------------------ homepage ItemList JSON-LD & SSR grid */
/* The homepage embeds an ItemList of product URLs plus server-rendered fallback
   cards inside #productGrid so first-wave HTML crawlers and no-JS visitors see
   every product title, price and link. app.js replaces #productGrid with
   interactive cards on boot. */
const indexPath = path.join(ROOT, 'index.html');
const prevIndexHtml = fs.readFileSync(indexPath, 'utf8');
let indexHtml = prevIndexHtml;
const itemList = {
  '@context': 'https://schema.org',
  '@type': 'ItemList',
  '@id': `${SITE}/#catalog`,
  name: 'Featured catalog',
  numberOfItems: products.length,
  itemListElement: products.map((p, i) => ({
    '@type': 'ListItem', position: i + 1, name: p.title.en,
    url: `${SITE}/products/${p.slug}.html`
  }))
};
indexHtml = indexHtml.replace(
  /(<script type="application\/ld\+json" id="catalog-jsonld">)[\s\S]*?(<\/script>)/,
  (m, a, b) => a + JSON.stringify(itemList) + b
);
const ssrCards = products.map((p, i) => {
  const stockTxt = p.stock <= 0 ? 'Out of stock' : 'In stock';
  const stockCls = p.stock <= 0 ? ' out' : '';
  const cardSave = (Number(p.oldPrice) > Number(p.price)) ? Number(p.oldPrice) - Number(p.price) : 0;
  const cardSaveBadge = cardSave
    ? `<span class="card-save-badge" aria-hidden="true">Save ${shortMoney(cardSave)}</span>`
    : '';
  const cardNewBadge = p.isNew ? `<span class="card-new-badge" aria-hidden="true">NEW</span>` : '';
  return `    <a class="product-card" href="/products/${p.slug}.html">
      ${cardSaveBadge}
      ${cardNewBadge}
      ${brandMark(p)}
      <img class="product-image" src="${toSrc(thumbSrc(p.images[0]))}" srcset="${toSrc(thumbSrc(p.images[0]))} 400w, ${toSrc(p.images[0])} 800w" sizes="(max-width: 760px) 45vw, (max-width: 1050px) 30vw, 260px" alt="${escapeHtml(p.title.en)}" width="400" height="400" decoding="async"${i >= 2 ? ' loading="lazy"' : ' fetchpriority="high"'}>
      <div>
        <h3 class="product-title">${escapeHtml(p.title.en)}</h3>
        <div class="price-box">
          <span class="current-price">Rs. ${p.price.toLocaleString('en-PK')}</span>
          ${p.oldPrice ? `<span class="old-price">Rs. ${p.oldPrice.toLocaleString('en-PK')}</span>` : ''}
        </div>
        <span class="stock-chip${stockCls}">${stockTxt}</span>
      </div>
      <span class="btn-add-cart">View Details</span>
    </a>`;
}).join('\n');
indexHtml = indexHtml.replace(
  /(<div class="product-grid" id="productGrid">)[\s\S]*?(<\/div>\s*<\/main>)/,
  (m, a, b) => `${a}\n<!-- SSR_CATALOG_START -->\n${ssrCards}\n<!-- SSR_CATALOG_END -->\n  ${b}`
);
/* Short "was" price for the small card badge so the label never wraps. */
function shortMoney(n) {
  const v = Math.round(Number(n) || 0);
  if (v < 1000) return 'Rs. ' + v;
  const k = v / 1000;
  return 'Rs. ' + (k % 1 === 0 ? k : k.toFixed(1)) + 'k';
}
/* 3e. Top Deals shelf, server-rendered so it is visible without JS.
   Same rule as app.js topDeals(): largest real rupee saving first. */
const dealSaving = (p) => (Number(p.oldPrice) > Number(p.price) ? Number(p.oldPrice) - Number(p.price) : 0);
const ssrDeals = products
  .filter(p => dealSaving(p) > 0)
  .sort((a, b) => (dealSaving(b) - dealSaving(a)) || (b.price - a.price))
  .slice(0, 8)
  .map(p => `    <a class="deal-card" href="/products/${p.slug}.html" aria-label="${escapeHtml(p.title.en)}, Rs. ${p.price.toLocaleString('en-PK')}, save Rs. ${dealSaving(p).toLocaleString('en-PK')}">
      <span class="deal-save">Save Rs. ${dealSaving(p).toLocaleString('en-PK')}</span>
      <img class="deal-image" src="${toSrc(thumbSrc(p.images[0]))}" srcset="${toSrc(thumbSrc(p.images[0]))} 400w, ${toSrc(p.images[0])} 800w" sizes="(max-width: 760px) 44vw, (max-width: 1050px) 30vw, 220px" alt="${escapeHtml(p.title.en)}" width="400" height="400" loading="lazy" decoding="async">
      <h3 class="deal-title">${escapeHtml(p.title.en)}</h3>
      <div class="deal-price-box">
        <span class="deal-old">Rs. ${Number(p.oldPrice).toLocaleString('en-PK')}</span>
        <span class="deal-now">Rs. ${p.price.toLocaleString('en-PK')}</span>
      </div>
      <span class="btn-add-cart">View Details</span>
    </a>`)
  .join('\n');
indexHtml = indexHtml.replace(
  /(<div class="deals-rail" id="dealsRail">)[\s\S]*?(<\/div>\s*<\/section>)/,
  (m, a, b) => `${a}\n<!-- SSR_DEALS_START -->\n${ssrDeals}\n<!-- SSR_DEALS_END -->\n  ${b}`
);
/* 3e-ter. Brand shelves - one swipeable rail per company, server-rendered so
   the section works without JS. app.js re-renders the rails on boot / language
   switch and hides the whole block while a category filter or search is active
   (same rule as the deals shelf). Each rail links to the brand's own
   /collections page - add a brand here when its catalog reaches 2+ products. */
const BRAND_SHELVES = [
  { brand: 'TOMZN', href: '/collections/tomzn.html' },
  { brand: 'Simtek', href: '/collections/simtek.html' },
  { brand: 'Simko', href: '/collections/simko.html' },
  { brand: 'MUST Power', href: '/collections/must-power.html' },
  { brand: 'EcoFlow', href: '/collections/ecoflow.html' },
  { brand: 'itel', href: '/collections/itel.html' },
  { brand: 'Alkaram', href: '/collections/alkaram.html' },
  { brand: 'Energy', href: '/collections/energy.html' },
  { brand: 'G Power', href: '/collections/g-power.html' }
];
const ssrBrandShelves = BRAND_SHELVES.map(b => {
  const list = products.filter(p => p.brand === b.brand);
  if (!list.length) return '';
  const shown = list.slice(0, 8);
  const cards = shown.map(p => {
    const save = dealSaving(p);
    const saveLine = save ? `        <span class="deal-save">Save Rs. ${save.toLocaleString('en-PK')}</span>\n` : '';
    return `      <a class="deal-card" href="/products/${p.slug}.html" aria-label="${escapeHtml(p.title.en)}, Rs. ${p.price.toLocaleString('en-PK')}${save ? `, save Rs. ${save.toLocaleString('en-PK')}` : ''}">
${saveLine}        <img class="deal-image" src="${toSrc(thumbSrc(p.images[0]))}" srcset="${toSrc(thumbSrc(p.images[0]))} 400w, ${toSrc(p.images[0])} 800w" sizes="(max-width: 760px) 44vw, (max-width: 1050px) 30vw, 220px" alt="${escapeHtml(p.title.en)}" width="400" height="400" loading="lazy" decoding="async">
        <h3 class="deal-title">${escapeHtml(p.title.en)}</h3>
        <div class="deal-price-box">${p.oldPrice && p.oldPrice > p.price ? `<span class="deal-old">Rs. ${Number(p.oldPrice).toLocaleString('en-PK')}</span>` : ''}<span class="deal-now">Rs. ${p.price.toLocaleString('en-PK')}</span></div>
        <span class="btn-add-cart">View Details</span>
      </a>`;
  }).join('\n');
  return `  <div class="brand-shelf" data-brand="${escapeHtml(b.brand)}">
    <div class="brand-shelf-head">
      <h3 class="brand-shelf-title">${escapeHtml(b.brand)} <span class="brand-shelf-count">${list.length} items</span></h3>
      <a class="shelf-link" href="${b.href}">View all <span aria-hidden="true">&rarr;</span></a>
    </div>
    <div class="brand-rail">
${cards}
    </div>
  </div>`;
}).join('\n');
indexHtml = indexHtml.replace(
  /(<!-- SSR_BRANDS_START -->)[\s\S]*?(<!-- SSR_BRANDS_END -->)/,
  (m, a, b) => `${a}\n${ssrBrandShelves}\n${b}`
);
const CATEGORIES_PRESENT = () => {
  const counts = {};
  products.forEach(p => { counts[p.category] = (counts[p.category] || 0) + 1; });
  return categories.filter(c => c.id !== 'All' && counts[c.id]);
};

/* 3d. Category tab strip, server-rendered.
   app.js rebuilds this on load (renderCategoryTabs), but without JS the strip
   was completely empty - and it is now the most prominent navigation on the
   page, an orange tab row directly under the header. Static anchors are also
   better for crawlers. The JS render replaces these on boot.
   Anchors, not buttons: with JS off a link still works, landing on the
   collection page. */
/* Only categories with a real collection page get a link. Water Heaters has a
   single product and no /collections page, so it falls back to the on-page
   filter anchor rather than an href that would 404 with JS disabled. */
const CAT_SLUGS = { Inverters: 'inverters', Batteries: 'batteries', Chargers: 'chargers',
                    Solar: 'solar', EcoFlow: 'ecoflow' };
const ssrCatTabs = [{ id: 'All', label: 'All Products', href: '/' }]
  .concat(CATEGORIES_PRESENT().map(c => ({
    id: c.id, label: c.en,
    href: CAT_SLUGS[c.id] ? '/collections/' + CAT_SLUGS[c.id] + '.html' : '/#' + c.id
  })))
  .map((t, i) => `  <a class="cat-btn${i === 0 ? ' active' : ''}" href="${t.href}" data-category="${escapeHtml(t.id)}"${i === 0 ? ' aria-current="page"' : ''}>${escapeHtml(t.label)}</a>`)
  .join('\n');
indexHtml = indexHtml.replace(
  /(<div class="category-tabs-container" id="categoryTabs"[^>]*>)[\s\S]*?(<\/div>)/,
  (m, a, b) => `${a}\n<!-- SSR_CATTABS_START -->\n${ssrCatTabs}\n<!-- SSR_CATTABS_END -->\n${b}`
);

/* 3e-bis. Category tiles ("Shop by category"). One disc per populated
   category, using the first product photo in that category as the thumbnail -
   real merchandising photography, no icons or stock art. Each tile links to
   the matching collection page, so this doubles as the primary browse entry
   point on mobile where the tab strip scrolls off screen. */
const CAT_TILE_DEFS = [
  { id: 'Inverters', href: '/collections/inverters.html', label: 'Inverters' },
  { id: 'Batteries', href: '/collections/batteries.html', label: 'Lithium Batteries' },
  { id: 'Solar', href: '/collections/solar.html', label: 'Solar & MPPT' },
  { id: 'Chargers', href: '/collections/chargers.html', label: 'Battery Chargers' },
  { id: 'EcoFlow', href: '/collections/ecoflow.html', label: 'EcoFlow Power' },
  { id: 'WaterHeaters', href: '/#WaterHeaters', label: 'Water Heaters' },
  { id: 'VoltageProtectors', href: '/#VoltageProtectors', label: 'Voltage Protectors' }
];
const ssrCatTiles = CAT_TILE_DEFS.map(def => {
  const group = products.filter(p => p.category === def.id);
  if (!group.length) return '';
  /* Thumbnail: prefer a product whose photo reads well small (a clean product
     shot), which in practice means the first item in catalog order. */
  const hero = group[0];
  const count = group.length;
  return `    <a class="cat-tile" href="${def.href}">
      <span class="cat-tile-ring"><img src="${toSrc(thumbSrc(hero.images[0]))}" alt="" width="200" height="200" loading="lazy" decoding="async"></span>
      <span class="cat-tile-name">${escapeHtml(def.label)}</span>
      <span class="cat-tile-count" aria-hidden="true">${count} ${count === 1 ? 'item' : 'items'}</span>
    </a>`;
}).filter(Boolean).join('\n');
indexHtml = indexHtml.replace(
  /(<div class="cat-tiles" id="catTiles">)[\s\S]*?(<\/div>\s*<\/section>)/,
  (m, a, b) => `${a}\n<!-- SSR_CATTILES_START -->\n${ssrCatTiles}\n<!-- SSR_CATTILES_END -->\n  ${b}`
);

/* 3f. Menu categories, server-rendered.
   These used to be hand-written in index.html and silently drifted: the shipped
   page advertised "36" products and had no Batteries entry at all, months after
   the catalog passed 40. Generating them here means the no-JS fallback (and the
   first paint, before renderSidebar() runs) is always correct. */
const ssrSidebarCats = (() => {
  const counts = { All: products.length };
  products.forEach(p => { counts[p.category] = (counts[p.category] || 0) + 1; });
  const rows = [{ id: 'All', en: 'All Products' }]
    .concat(categories.filter(c => c.id !== 'All' && counts[c.id]).map(c => ({ id: c.id, en: c.en })));
  const home = '        <a class="sidebar-cat-item sidebar-home" href="/" data-sidebar-home><span>Home</span><span class="sidebar-cat-count" aria-hidden="true">⌂</span></a>';
  return home + '\n' + rows.map((c, i) => `        <button type="button" class="sidebar-cat-item${i === 0 ? ' active' : ''}" data-sidebar-cat="${escapeHtml(c.id)}"><span>${escapeHtml(c.en)}</span><span class="sidebar-cat-count">${counts[c.id] || 0}</span></button>`).join('\n');
})();
indexHtml = indexHtml.replace(
  /(<div class="sidebar-cat-list" id="sidebarCategories">)[\s\S]*?(<\/div>)/,
  (m, a, b) => `${a}\n<!-- SSR_SIDEBAR_CATS_START -->\n${ssrSidebarCats}\n<!-- SSR_SIDEBAR_CATS_END -->\n      </div>`
);

/* Auto-version static assets on homepage & standalone pages so repeat visitors
   always receive fresh CSS, JS & banners immediately after every deploy. */
function stampAssetVersions(src) {
  return src
    .replace(/href="\/styles\.css(?:\?v=[0-9a-f]+)?"/g, `href="/styles.css?v=${CSS_V}"`)
    .replace(/src="\/site\.config\.js(?:\?v=[0-9a-f]+)?"/g, `src="/site.config.js?v=${CFG_V}"`)
    .replace(/src="\/products\.js(?:\?v=[0-9a-f]+)?"/g, `src="/products.js?v=${PROD_V}"`)
    .replace(/src="\/app\.js(?:\?v=[0-9a-f]+)?"/g, `src="/app.js?v=${APP_V}"`)
    .replace(/((?:src|href)="\/images\/([a-z-]*banner[a-z-]*\.webp))(?:\?v=[0-9a-f]+)?"/g,
             (m, whole, file) => BANNER_V[file] ? `${whole}?v=${BANNER_V[file]}"` : m);
}
indexHtml = stampAssetVersions(indexHtml);
const indexChanged = indexHtml !== prevIndexHtml;
if (indexChanged) fs.writeFileSync(indexPath, indexHtml);

for (const relPage of [
  'about.html', 'track.html', 'shipping.html', 'returns.html', 'privacy.html', 'terms.html', '404.html',
  'tools/solar-calculator.html', 'blog/index.html',
  'blog/how-to-choose-a-solar-inverter-in-pakistan.html',
  'blog/pure-sine-wave-vs-modified-sine-wave.html'
]) {
  const absPage = path.join(ROOT, relPage);
  if (!fs.existsSync(absPage)) continue;
  const prevP = fs.readFileSync(absPage, 'utf8');
  const nextP = stampAssetVersions(prevP);
  if (nextP !== prevP) fs.writeFileSync(absPage, nextP);
}

/* --------------------------------------------------------------- sitemap.xml */
const urls = [
  { loc: `${SITE}/`, pri: '1.0', changed: indexChanged || changedProductUrls.size > 0 },
  ...products.map(p => {
    const loc = `${SITE}/products/${p.slug}.html`;
    return { loc, pri: '0.8', changed: changedProductUrls.has(loc) };
  }),
  ...collectionDefs.map(c => ({ loc: `${SITE}/collections/${c.slug}.html`, pri: '0.7' })),
  { loc: `${SITE}/track.html`, pri: '0.7' },
  { loc: `${SITE}/tools/solar-calculator.html`, pri: '0.7' },
  { loc: `${SITE}/blog/`, pri: '0.6' },
  { loc: `${SITE}/blog/how-to-choose-a-solar-inverter-in-pakistan.html`, pri: '0.6' },
  { loc: `${SITE}/blog/pure-sine-wave-vs-modified-sine-wave.html`, pri: '0.6' },
  { loc: `${SITE}/about.html`, pri: '0.5' },
  { loc: `${SITE}/shipping.html`, pri: '0.5' },
  { loc: `${SITE}/returns.html`, pri: '0.5' },
  { loc: `${SITE}/privacy.html`, pri: '0.3' },
  { loc: `${SITE}/terms.html`, pri: '0.3' }
];
const lastmodFor = (u) => (!refreshDates && !u.changed && prevLastmod.has(u.loc)) ? prevLastmod.get(u.loc) : today;
fs.writeFileSync(sitemapPath,
`<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map(u => `  <url><loc>${u.loc}</loc><lastmod>${lastmodFor(u)}</lastmod><changefreq>weekly</changefreq><priority>${u.pri}</priority></url>`).join('\n')}
</urlset>
`);

/* ------------------------------------------------------- prune orphaned art */
/* Remove generated placeholder artwork (.svg) that no product references any
   more, so the repo does not accumulate dead files when products are trimmed.
   Real photos are NEVER auto-deleted: an unreferenced photo is only reported,
   so removing a product from products.json cannot silently destroy an image. */
const referenced = new Set();
products.forEach(p => {
  (p.images || []).forEach(i => {
    referenced.add(path.join(ROOT, i));
    referenced.add(path.join(ROOT, thumbSrc(i)));
  });
  (p.zoomImages || []).forEach(i => referenced.add(path.join(ROOT, i)));
});
const artDir = path.join(ROOT, 'images', 'products');
const orphanedPhotos = [];
for (const f of fs.readdirSync(artDir)) {
  const abs = path.join(artDir, f);
  if (referenced.has(abs)) continue;
  if (f.toLowerCase().endsWith('.svg')) fs.rmSync(abs);  // generated placeholder art
  else orphanedPhotos.push(f);                           // real photo - keep it
}
if (orphanedPhotos.length) {
  console.log(`\nNote: ${orphanedPhotos.length} unreferenced photo(s) kept in images/products/:`);
  orphanedPhotos.forEach(f => console.log('   - ' + f));
  console.log('  (not used by any product - delete by hand if you are sure)');
}

/* ------------------------------------------------------------------- report */
console.log(`\nBuilt ${products.length} product pages, sitemap.xml, products.js, ${placeholderCount} placeholder image(s).\n`);
if (warnings.length) { console.log('WARNINGS:'); warnings.forEach(w => console.log('  ! ' + w)); console.log(); }
if (errors.length) { console.error('ERRORS:'); errors.forEach(e => console.error('  x ' + e)); process.exit(1); }
console.log('Catalog data OK.\n');
