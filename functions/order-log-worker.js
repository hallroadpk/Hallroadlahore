/* =============================================================================
 * order-log-worker.js — Cloudflare Worker for order logging + optional
 *                       automated WhatsApp Business Cloud API messaging.
 *
 * WHY:
 *   1. Saves every website order to Cloudflare KV so no sale is ever lost.
 *   2. (Optional) When Meta WhatsApp Cloud API secrets are configured, sends
 *      automated order confirmation messages with interactive buttons
 *      ("Confirm Order", "Account Details", "Customer Support") directly to
 *      the customer's WhatsApp — including the Payment Fraud Warning and
 *      Zaroori Payment Alert. See docs/WHATSAPP-TEMPLATES.md for setup steps.
 *
 * REQUIRED KV BINDING:
 *   ORDERS  — Cloudflare KV namespace
 *
 * ENV SECRETS:
 *   LIST_SECRET         — required for GET /orders?secret=...
 *   WA_ACCESS_TOKEN     — (optional) Meta WhatsApp Cloud API permanent token
 *   WA_PHONE_NUMBER_ID  — (optional) Meta Phone Number ID
 *   WA_VERIFY_TOKEN     — (optional) Webhook verify token for GET /whatsapp-webhook
 *   WA_SHOP_PHONE       — (optional) e.g. "923396202062" to receive new-order alerts
 *   WA_ORDER_TEMPLATE   — (optional) Approved Meta utility template name
 * ========================================================================== */

const SHOP_PHONE_DISPLAY = '0339 6202062';
const SHOP_WALLET_NUMBER = '0313-8085023';
const SHOP_TITLE = 'G Power & Electronics (Hall Road Lahore)';

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);

    // CORS preflight
    if (request.method === 'OPTIONS') {
      return new Response(null, {
        status: 204,
        headers: {
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
          'Access-Control-Allow-Headers': 'Content-Type'
        }
      });
    }

    // Health check
    if (request.method === 'GET' && url.pathname === '/ping') {
      return json({
        ok: true,
        whatsappEnabled: Boolean(env && env.WA_ACCESS_TOKEN && env.WA_PHONE_NUMBER_ID),
        at: new Date().toISOString()
      });
    }

    // Meta WhatsApp Cloud API webhook verification challenge
    if (request.method === 'GET' && url.pathname === '/whatsapp-webhook') {
      const mode = url.searchParams.get('hub.mode');
      const token = url.searchParams.get('hub.verify_token');
      const challenge = url.searchParams.get('hub.challenge');
      if (mode === 'subscribe' && env && env.WA_VERIFY_TOKEN && token === env.WA_VERIFY_TOKEN) {
        return new Response(challenge || '', { status: 200, headers: { 'Content-Type': 'text/plain' } });
      }
      return json({ error: 'forbidden' }, 403);
    }

    // Meta WhatsApp Cloud API webhook: handle interactive button replies
    if (request.method === 'POST' && url.pathname === '/whatsapp-webhook') {
      let body;
      try { body = await request.json(); }
      catch { return json({ error: 'bad json' }, 400); }
      if (env && env.WA_ACCESS_TOKEN && env.WA_PHONE_NUMBER_ID) {
        const task = handleWhatsappWebhook(body, env);
        if (ctx && typeof ctx.waitUntil === 'function') ctx.waitUntil(task);
        else await task;
      }
      return json({ ok: true }, 200);
    }

    // List recent orders (protected by a shared secret so it is not public)
    if (request.method === 'GET' && (url.pathname === '/orders' || (url.pathname === '/' && url.searchParams.get('list') === '1'))) {
      const secret = url.searchParams.get('secret');
      if (!env.LIST_SECRET || secret !== env.LIST_SECRET) return json({ error: 'unauthorised' }, 401);
      const keys = await env.ORDERS.list({ prefix: 'ord:' });
      const out = [];
      for (const k of keys.keys.filter(x => x.name.startsWith('ord:')).slice(0, 100)) {
        out.push(JSON.parse(await env.ORDERS.get(k.name)));
      }
      return json(out);
    }

    // Community KV helper: uses optional COMMUNITY binding or falls back to ORDERS with rev:/qa: prefixes
    const communityKV = (env && (env.COMMUNITY || env.ORDERS)) || null;
    const cleanText = (val, maxLen) => String(val || '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim().slice(0, maxLen);

    // Public read: approved reviews & answered questions (optional ?sku=HRL-SOL-004)
    if (request.method === 'GET' && url.pathname === '/community') {
      if (!communityKV) return json({ reviews: [], questions: [] });
      const skuFilter = cleanText(url.searchParams.get('sku'), 40).toUpperCase();
      const revList = await communityKV.list({ prefix: 'rev:' });
      const qaList = await communityKV.list({ prefix: 'qa:' });
      const reviews = [];
      const questions = [];
      for (const k of revList.keys.filter(x => x.name.startsWith('rev:')).slice(0, 200)) {
        const raw = await communityKV.get(k.name);
        if (!raw) continue;
        const item = JSON.parse(raw);
        if (item.status !== 'approved') continue;
        if (skuFilter && String(item.sku || '').toUpperCase() !== skuFilter) continue;
        reviews.push({ id: item.id, sku: item.sku || '', product: item.product || '', name: item.name, city: item.city, stars: item.stars, verified: Boolean(item.verified), text: item.text, at: item.at });
      }
      for (const k of qaList.keys.filter(x => x.name.startsWith('qa:')).slice(0, 200)) {
        const raw = await communityKV.get(k.name);
        if (!raw) continue;
        const item = JSON.parse(raw);
        if (item.status !== 'approved' || !item.answer) continue;
        if (skuFilter && String(item.sku || '').toUpperCase() !== skuFilter) continue;
        questions.push({ id: item.id, sku: item.sku || '', product: item.product || '', name: item.name, question: item.question, answer: item.answer, at: item.at, answeredAt: item.answeredAt || item.at });
      }
      reviews.sort((a, b) => String(b.at).localeCompare(String(a.at)));
      questions.sort((a, b) => String(b.at).localeCompare(String(a.at)));
      return json({ reviews, questions });
    }

    // Submit a customer review (stored as pending until moderated to prevent spam)
    if (request.method === 'POST' && url.pathname === '/reviews') {
      if (!communityKV) return json({ error: 'storage not configured' }, 503);
      let body;
      try { body = await request.json(); }
      catch { return json({ error: 'bad json' }, 400); }
      const name = cleanText(body && body.name, 60);
      const city = cleanText(body && body.city, 60);
      const text = cleanText(body && body.text, 600);
      const stars = Math.max(1, Math.min(5, Math.round(Number(body && body.stars) || 0)));
      if (name.length < 2 || city.length < 2 || text.length < 10 || !Number(body && body.stars)) {
        return json({ error: 'invalid review fields' }, 400);
      }
      const at = new Date().toISOString();
      const id = 'REV-' + Date.now().toString(36).toUpperCase();
      const sku = cleanText(body.sku, 40).toUpperCase() || 'STORE';
      const record = {
        id, at, status: 'pending', verified: false,
        sku, product: cleanText(body.product, 140),
        name, city, stars,
        orderId: cleanText(body.orderId, 40),
        text
      };
      const key = 'rev:' + sku + ':' + at + ':' + id;
      await communityKV.put(key, JSON.stringify(record));
      return json({ ok: true, id, key, status: 'pending' }, 201);
    }

    // Submit a customer product question (stored as pending until answered & approved)
    if (request.method === 'POST' && url.pathname === '/questions') {
      if (!communityKV) return json({ error: 'storage not configured' }, 503);
      let body;
      try { body = await request.json(); }
      catch { return json({ error: 'bad json' }, 400); }
      const name = cleanText(body && body.name, 60);
      const question = cleanText(body && body.question, 400);
      if (name.length < 2 || question.length < 8) {
        return json({ error: 'invalid question fields' }, 400);
      }
      const at = new Date().toISOString();
      const id = 'QA-' + Date.now().toString(36).toUpperCase();
      const sku = cleanText(body.sku, 40).toUpperCase() || 'STORE';
      const record = {
        id, at, status: 'pending',
        sku, product: cleanText(body.product, 140),
        name, contact: cleanText(body.contact, 60),
        question, answer: ''
      };
      const key = 'qa:' + sku + ':' + at + ':' + id;
      await communityKV.put(key, JSON.stringify(record));
      return json({ ok: true, id, key, status: 'pending' }, 201);
    }

    // Admin: list pending reviews & questions (protected by LIST_SECRET)
    if (request.method === 'GET' && url.pathname === '/community/pending') {
      const secret = url.searchParams.get('secret');
      if (!env.LIST_SECRET || secret !== env.LIST_SECRET) return json({ error: 'unauthorised' }, 401);
      if (!communityKV) return json({ reviews: [], questions: [] });
      const revList = await communityKV.list({ prefix: 'rev:' });
      const qaList = await communityKV.list({ prefix: 'qa:' });
      const reviews = [], questions = [];
      for (const k of revList.keys.filter(x => x.name.startsWith('rev:')).slice(0, 200)) {
        const item = JSON.parse(await communityKV.get(k.name));
        if (item && item.status === 'pending') reviews.push({ key: k.name, ...item });
      }
      for (const k of qaList.keys.filter(x => x.name.startsWith('qa:')).slice(0, 200)) {
        const item = JSON.parse(await communityKV.get(k.name));
        if (item && item.status === 'pending') questions.push({ key: k.name, ...item });
      }
      return json({ reviews, questions });
    }

    // Admin: approve/reject a review or answer & approve a question (protected by LIST_SECRET)
    if (request.method === 'POST' && url.pathname === '/community/moderate') {
      const secret = url.searchParams.get('secret');
      if (!env.LIST_SECRET || secret !== env.LIST_SECRET) return json({ error: 'unauthorised' }, 401);
      if (!communityKV) return json({ error: 'storage not configured' }, 503);
      let body;
      try { body = await request.json(); }
      catch { return json({ error: 'bad json' }, 400); }
      const key = String((body && body.key) || '');
      if (!key.startsWith('rev:') && !key.startsWith('qa:')) return json({ error: 'invalid key' }, 400);
      const raw = await communityKV.get(key);
      if (!raw) return json({ error: 'not found' }, 404);
      const item = JSON.parse(raw);
      const action = String((body && body.action) || '');
      if (action === 'approve') {
        item.status = 'approved';
        if (key.startsWith('rev:') && body.verified !== undefined) item.verified = Boolean(body.verified);
        if (key.startsWith('qa:')) {
          const ans = cleanText(body.answer, 800);
          if (!ans) return json({ error: 'answer required to approve question' }, 400);
          item.answer = ans;
          item.answeredAt = new Date().toISOString();
        }
      } else if (action === 'reject') {
        item.status = 'rejected';
      } else {
        return json({ error: 'invalid action' }, 400);
      }
      await communityKV.put(key, JSON.stringify(item));
      return json({ ok: true, key, status: item.status });
    }

    // Receive an order (accepts either worker root POST / or POST /orders)
    if (request.method === 'POST' && (url.pathname === '/orders' || url.pathname === '/')) {
      let order;
      try { order = await request.json(); }
      catch { return json({ error: 'bad json' }, 400); }
      if (!order || !order.id) return json({ error: 'missing id' }, 400);

      const record = {
        id: order.id,
        at: order.at || new Date().toISOString(),
        name: order.name,
        phone: order.phone,
        city: order.city,
        address: order.address,
        notes: order.notes || '',
        shippingRegion: order.shippingRegion || '',
        shippingFee: order.shippingFee || 0,
        total: order.total,
        taxPct: order.taxPct || 0,
        taxAmount: order.taxAmount || 0,
        discountPct: order.discountPct || 0,
        discountAmount: order.discountAmount || 0,
        grandTotal: order.grandTotal || order.total,
        advanceDue: order.advanceDue !== undefined ? order.advanceDue : 0,
        codBalance: order.codBalance !== undefined ? order.codBalance : (order.grandTotal || order.total),
        requiresFullAdvance: Boolean(order.requiresFullAdvance),
        hasHeavyCargo: Boolean(order.hasHeavyCargo),
        payment: order.payment,
        items: order.items,
        source: order.source || 'site'
      };
      // Key sorts by time so /orders reads newest-first-ish.
      await env.ORDERS.put('ord:' + record.at + ':' + record.id, JSON.stringify(record));

      // Optionally trigger WhatsApp Cloud API confirmation messages (never blocks KV storage)
      if (env && env.WA_ACCESS_TOKEN && env.WA_PHONE_NUMBER_ID) {
        const task = notifyOrderViaWhatsapp(record, env).catch(() => {});
        if (ctx && typeof ctx.waitUntil === 'function') ctx.waitUntil(task);
        else await task;
      }

      return json({ ok: true, id: record.id }, 201);
    }

    return json({ error: 'not found' }, 404);
  }
};

function fmtRs(n) {
  return 'Rs. ' + Math.round(Number(n) || 0).toLocaleString('en-PK');
}

async function waSend(env, payload) {
  const endpoint = `https://graph.facebook.com/v21.0/${encodeURIComponent(env.WA_PHONE_NUMBER_ID)}/messages`;
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${env.WA_ACCESS_TOKEN}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({ messaging_product: 'whatsapp', ...payload })
  });
  return res.ok;
}

async function notifyOrderViaWhatsapp(order, env) {
  const to = String(order.phone || '').replace(/\D/g, '');
  if (!to) return;

  const qtyTotal = (order.items || []).reduce((s, i) => s + (Number(i.qty) || 1), 0);
  const itemLines = (order.items || []).map(i => `• ${i.title} (x${i.qty}) — ${fmtRs(i.lineTotal)}`).join('\n');

  if (env.WA_ORDER_TEMPLATE) {
    // Utility template approved in Meta Business Manager (works outside 24h customer window)
    await waSend(env, {
      to,
      type: 'template',
      template: {
        name: env.WA_ORDER_TEMPLATE,
        language: { code: 'en' },
        components: [{
          type: 'body',
          parameters: [
            { type: 'text', text: String(order.name || 'Customer') },
            { type: 'text', text: String(order.id) },
            { type: 'text', text: String(qtyTotal) },
            { type: 'text', text: fmtRs(order.grandTotal) },
            { type: 'text', text: `${order.address}, ${order.city}` },
            { type: 'text', text: itemLines || 'See order summary' }
          ]
        }]
      }
    });
  } else {
    // Interactive button message (works inside 24h session window)
    const bodyText = [
      `Hi ${order.name || 'Customer'},`,
      '',
      `We are glad to receive your order! Your order no is *${order.id}*. Please review your order details and confirm your order.`,
      '',
      '*Order Details:*',
      `Total Quantity: ${qtyTotal}`,
      order.taxAmount ? `Estimated Tax (${order.taxPct || 4}%): ${fmtRs(order.taxAmount)}` : '',
      order.discountAmount ? `Full Advance Discount (${order.discountPct}% OFF): -${fmtRs(order.discountAmount)}` : '',
      `Total Amount: ${fmtRs(order.grandTotal)}`,
      `Advance Required: ${fmtRs(order.advanceDue)}${order.codBalance > 0 ? ` · COD Balance: ${fmtRs(order.codBalance)}` : ' (100% Full Advance)'}`,
      `Shipping Address: ${order.address}, ${order.city}`,
      '',
      '*Items:*',
      itemLines
    ].filter(Boolean).join('\n');

    await waSend(env, {
      to,
      type: 'interactive',
      interactive: {
        type: 'button',
        body: { text: bodyText.slice(0, 1024) },
        action: {
          buttons: [
            { type: 'reply', reply: { id: `confirm_order:${order.id}:${Math.round(order.advanceDue || 0)}`, title: 'Confirm Order' } },
            { type: 'reply', reply: { id: 'customer_support', title: 'Customer Support' } }
          ]
        }
      }
    });
  }

  // Optional internal notification to shop WhatsApp number
  if (env.WA_SHOP_PHONE) {
    const shopTo = String(env.WA_SHOP_PHONE).replace(/\D/g, '');
    await waSend(env, {
      to: shopTo,
      type: 'text',
      text: {
        body: `NEW ORDER ${order.id}\n${order.name} (${order.phone})\n${order.city}: ${order.address}\n${itemLines}\nTotal: ${fmtRs(order.grandTotal)} | Advance: ${fmtRs(order.advanceDue)} | COD: ${fmtRs(order.codBalance)}`
      }
    });
  }
}

async function handleWhatsappWebhook(body, env) {
  const entries = (body && body.entry) || [];
  for (const entry of entries) {
    for (const change of entry.changes || []) {
      const messages = (change.value && change.value.messages) || [];
      for (const msg of messages) {
        const from = msg.from;
        if (!from) continue;
        const replyId =
          (msg.interactive && msg.interactive.button_reply && msg.interactive.button_reply.id) ||
          (msg.button && msg.button.payload) || '';
        const textLower = ((msg.text && msg.text.body) || '').trim().toLowerCase();

        if (replyId.startsWith('confirm_order') || textLower === 'confirm order') {
          const parts = replyId.split(':');
          const adv = Number(parts[2]) || 500;
          await waSend(env, {
            to: from,
            type: 'text',
            text: {
              body: [
                '⚠️ *Customer Alert – Payment Fraud Warning*',
                '',
                'Fraudsters customers se payment ke liye rabta kar rahe hain.',
                `Sirf *${SHOP_TITLE}* ke registered accounts mein payment karein.`,
                '',
                '❌ Kisi bhi personal ya unknown account mein payment na bhejein.',
                '',
                'Verification ke liye sirf hamare official number par rabta karein:',
                `📞 ${SHOP_PHONE_DISPLAY}`,
                '',
                'Apni payment ko mehfooz rakhein. Shukriya for choosing *hallroadlahore.com*!'
              ].join('\n')
            }
          });
          await waSend(env, {
            to: from,
            type: 'text',
            text: {
              body: [
                '⚠️ *ZAROORI PAYMENT ALERT*',
                '',
                '✅ Payment karne se pehle product ki availability zaroor confirm karein.',
                '🔴 MPPT Controllers, Inverters aur EcoFlow Power Stations / Batteries ke orders ke liye *100% advance payment* lazmi hai.',
                'Barah-e-karam payment karne se pehle in hidayaat par amal karein.'
              ].join('\n')
            }
          });
          await waSend(env, {
            to: from,
            type: 'interactive',
            interactive: {
              type: 'button',
              body: {
                text: `Dear Customer,\n\nTo secure and confirm your order, we kindly request *${fmtRs(adv)}* in advance.\n\nThis ensures smooth processing and guarantees product availability. Thank you for your understanding.`
              },
              action: {
                buttons: [
                  { type: 'reply', reply: { id: 'account_details', title: 'Account Details' } },
                  { type: 'reply', reply: { id: 'customer_support', title: 'Customer Support' } }
                ]
              }
            }
          });
        } else if (replyId === 'account_details' || textLower === 'account details') {
          await waSend(env, {
            to: from,
            type: 'text',
            text: {
              body: [
                `*Official Payment Account — ${SHOP_TITLE}*`,
                '',
                `EasyPaisa / JazzCash: *${SHOP_WALLET_NUMBER}*`,
                `Account Title: ${SHOP_TITLE}`,
                '',
                `📌 Payment slip screenshot isi WhatsApp (*${SHOP_PHONE_DISPLAY}*) par Order ID ke sath share karein.`
              ].join('\n')
            }
          });
        } else if (replyId === 'customer_support') {
          await waSend(env, {
            to: from,
            type: 'text',
            text: {
              body: [
                `*${SHOP_TITLE}*`,
                `📞 Official WhatsApp / Call: ${SHOP_PHONE_DISPLAY}`,
                '📍 Shop No. 1, Sarwar Centre, Hall Road, Lahore',
                '🕒 Mon–Sat, 9:00am to 5:00pm (PKT)',
                '',
                'Hamari team jald aap se rabta karegi. Apna sawal ya Order ID yahan likh dein.'
              ].join('\n')
            }
          });
        }
      }
    }
  }
}

function json(o, status) {
  return new Response(JSON.stringify(o), {
    status: status || 200,
    headers: {
      'Content-Type': 'application/json',
      'Access-Control-Allow-Origin': '*'   // allow the storefront to POST
    }
  });
}
