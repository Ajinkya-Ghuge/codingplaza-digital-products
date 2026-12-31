'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const http = require('node:http');

const { createApp } = require('../server');
const { createDatabase } = require('../lib/db');

function signPayment(orderId, paymentId, secret) {
  return crypto.createHmac('sha256', secret).update(`${orderId}|${paymentId}`).digest('hex');
}

function signWebhook(rawBody, secret) {
  return crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
}

async function startTestServer(options = {}) {
  const db = createDatabase(':memory:');
  const keySecret = 'test_secret_key_12345';
  const webhookSecret = 'test_webhook_secret_67890';
  let orderCounter = 0;

  const mockRazorpayClient = {
    orders: {
      async create(params) {
        orderCounter += 1;
        return {
          id: `order_rzp_mock_${orderCounter}`,
          amount: params.amount,
          currency: params.currency,
          receipt: params.receipt,
          status: 'created',
        };
      },
    },
  };

  const rzpConfig = options.rzpConfig || {
    keyId: 'rzp_test_mockkey',
    keySecret,
    webhookSecret,
    configured: true,
    isTestKey: true,
    isLiveKey: false,
    demoModeAllowed: false,
    isProd: false,
  };

  const { app } = createApp({
    db,
    rzpConfig,
    razorpayClient: options.razorpayClient !== undefined ? options.razorpayClient : mockRazorpayClient,
  });

  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  return {
    baseUrl,
    db,
    keySecret,
    webhookSecret,
    close: () =>
      new Promise((resolve) => {
        server.close(() => {
          db.close();
          resolve();
        });
      }),
  };
}

test('health and public catalog do not expose protected resource paths or secrets', async () => {
  const ctx = await startTestServer();
  try {
    const healthRes = await fetch(`${ctx.baseUrl}/health`);
    assert.equal(healthRes.status, 200);
    const health = await healthRes.json();
    assert.equal(health.status, 'ok');
    assert.equal(health.paymentMode, 'test');

    const catRes = await fetch(`${ctx.baseUrl}/api/catalog`);
    assert.equal(catRes.status, 200);
    const bodyText = await catRes.text();
    assert.ok(!bodyText.includes('01-sql-interview-bank.md'));
    assert.ok(!bodyText.includes('test_secret_key_12345'));
    assert.ok(!bodyText.includes('test_webhook_secret_67890'));

    const catalog = JSON.parse(bodyText);
    assert.equal(catalog.brand.handle, '@codingplaza1');
    assert.equal(catalog.product.priceInPaise, 29900);
  } finally {
    await ctx.close();
  }
});

test('server ignores client-tampered price and enforces authoritative INR pricing', async () => {
  const ctx = await startTestServer();
  try {
    const res = await fetch(`${ctx.baseUrl}/api/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Aarav Sharma',
        email: 'aarav@example.com',
        phone: '9876543210',
        amount: 100, // tampered client price — must be ignored!
        priceInPaise: 1, // tampered client price — must be ignored!
        addonIds: ['faang-sql-mock-pack', 'fake-addon'],
      }),
    });

    assert.equal(res.status, 201);
    const data = await res.json();
    // 29900 (base) + 9900 (valid add-on) = 39800 paise (₹398)
    assert.equal(data.amount, 39800);
    assert.equal(data.currency, 'INR');
    assert.equal(data.keyId, 'rzp_test_mockkey');
  } finally {
    await ctx.close();
  }
});

test('order validation rejects invalid name, email, and phone cleanly', async () => {
  const ctx = await startTestServer();
  try {
    const res = await fetch(`${ctx.baseUrl}/api/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'A', email: 'not-an-email', phone: '123' }),
    });
    assert.equal(res.status, 400);
    const data = await res.json();
    assert.ok(data.fieldErrors.name);
    assert.ok(data.fieldErrors.email);
    assert.ok(data.fieldErrors.phone);
  } finally {
    await ctx.close();
  }
});

test('full payment flow: rejects bad signature, unlocks vault & bonus only with valid HMAC', async () => {
  const ctx = await startTestServer();
  try {
    // 1. Unauthenticated access must be blocked
    const denied = await fetch(`${ctx.baseUrl}/api/access`);
    assert.equal(denied.status, 401);

    const deniedDownload = await fetch(`${ctx.baseUrl}/api/access/download/mod-01-sql-bank`);
    assert.equal(deniedDownload.status, 401);

    // 2. Create base order (NO add-on)
    const createRes = await fetch(`${ctx.baseUrl}/api/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Priya Verma',
        email: 'priya@example.com',
        phone: '9876501234',
        addonIds: [],
      }),
    });
    assert.equal(createRes.status, 201);
    const created = await createRes.json();
    assert.equal(created.amount, 29900);

    // 3. Bad signature must fail and NOT unlock access
    const badVerify = await fetch(`${ctx.baseUrl}/api/payments/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        razorpay_order_id: created.orderId,
        razorpay_payment_id: 'pay_test_1',
        razorpay_signature: 'deadbeefbadsignature',
      }),
    });
    assert.equal(badVerify.status, 400);

    // 4. Valid HMAC signature unlocks access & sets cookie
    const validSig = signPayment(created.orderId, 'pay_test_1', ctx.keySecret);
    const verifyRes = await fetch(`${ctx.baseUrl}/api/payments/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        razorpay_order_id: created.orderId,
        razorpay_payment_id: 'pay_test_1',
        razorpay_signature: validSig,
      }),
    });
    assert.equal(verifyRes.status, 200);
    const verified = await verifyRes.json();
    assert.equal(verified.verified, true);
    assert.ok(verified.accessToken.length >= 32);
    assert.ok(verifyRes.headers.get('set-cookie').includes('HttpOnly'));

    // 5. Vault returns 7 core modules including official PDF (NOT bonus add-on)
    const accessRes = await fetch(`${ctx.baseUrl}/api/access?token=${encodeURIComponent(verified.accessToken)}`);
    assert.equal(accessRes.status, 200);
    const vault = await accessRes.json();
    assert.equal(vault.resources.length, 7);
    assert.ok(vault.resources.some((r) => r.id === 'mod-00-fresher-roadmap-pdf'));
    assert.ok(!vault.resources.some((r) => r.id === 'addon-sql-mock-pack'));

    // 6. Official PDF & core module downloads succeed
    const pdfRes = await fetch(`${ctx.baseUrl}/api/access/download/mod-00-fresher-roadmap-pdf?token=${encodeURIComponent(verified.accessToken)}`);
    assert.equal(pdfRes.status, 200);
    const pdfHeader = Buffer.from(await pdfRes.arrayBuffer()).subarray(0, 4).toString('utf8');
    assert.equal(pdfHeader, '%PDF');

    const dlRes = await fetch(`${ctx.baseUrl}/api/access/download/mod-01-sql-bank?token=${encodeURIComponent(verified.accessToken)}`);
    assert.equal(dlRes.status, 200);
    const dlContent = await dlRes.text();
    assert.ok(dlContent.includes('SQL Interview Question Bank'));

    // 7. Unpurchased add-on download is strictly blocked (404)
    const addonDl = await fetch(`${ctx.baseUrl}/api/access/download/addon-sql-mock-pack?token=${encodeURIComponent(verified.accessToken)}`);
    assert.equal(addonDl.status, 404);

    // 8. Order recovery requires BOTH email and matching payment/order ID
    const badRecover = await fetch(`${ctx.baseUrl}/api/access/recover`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'wrong@example.com', referenceId: 'pay_test_1' }),
    });
    assert.equal(badRecover.status, 404);

    const goodRecover = await fetch(`${ctx.baseUrl}/api/access/recover`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'priya@example.com', referenceId: 'pay_test_1' }),
    });
    assert.equal(goodRecover.status, 200);
    const recovered = await goodRecover.json();
    assert.equal(recovered.recovered, true);
    assert.ok(recovered.accessToken);
  } finally {
    await ctx.close();
  }
});

test('webhook verifies raw HMAC signature, ignores duplicates, and fulfills paid orders safely', async () => {
  const ctx = await startTestServer();
  try {
    const createRes = await fetch(`${ctx.baseUrl}/api/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Rohan Mehta',
        email: 'rohan@example.com',
        phone: '9988776655',
        addonIds: ['faang-sql-mock-pack'],
      }),
    });
    const created = await createRes.json();

    const payload = JSON.stringify({
      event: 'payment.captured',
      payload: {
        payment: {
          entity: {
            id: 'pay_wh_999',
            order_id: created.orderId,
            amount: 39800,
            status: 'captured',
          },
        },
      },
    });

    // Reject forged webhook
    const forged = await fetch(`${ctx.baseUrl}/api/webhooks/razorpay`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-razorpay-signature': 'invalid_hmac',
      },
      body: payload,
    });
    assert.equal(forged.status, 401);

    // Accept valid webhook
    const validWhSig = signWebhook(payload, ctx.webhookSecret);
    const whRes1 = await fetch(`${ctx.baseUrl}/api/webhooks/razorpay`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-razorpay-signature': validWhSig,
        'x-razorpay-event-id': 'evt_unique_1',
      },
      body: payload,
    });
    assert.equal(whRes1.status, 200);
    const orderAfterWh = ctx.db.findByRazorpayOrderId(created.orderId);
    assert.equal(orderAfterWh.status, 'paid');
    assert.equal(orderAfterWh.razorpay_payment_id, 'pay_wh_999');

    // Duplicate webhook event is safely ignored
    const whRes2 = await fetch(`${ctx.baseUrl}/api/webhooks/razorpay`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-razorpay-signature': validWhSig,
        'x-razorpay-event-id': 'evt_unique_1',
      },
      body: payload,
    });
    assert.equal(whRes2.status, 200);
    const dupJson = await whRes2.json();
    assert.equal(dupJson.status, 'duplicate_ignored');

    // User can recover access even if they closed their browser after paying
    const recoverRes = await fetch(`${ctx.baseUrl}/api/access/recover`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'rohan@example.com', referenceId: 'pay_wh_999' }),
    });
    assert.equal(recoverRes.status, 200);
    const recovered = await recoverRes.json();

    // Bonus add-on is unlocked because they paid ₹398
    const vaultRes = await fetch(`${ctx.baseUrl}/api/access?token=${encodeURIComponent(recovered.accessToken)}`);
    const vault = await vaultRes.json();
    assert.equal(vault.resources.length, 8);
    assert.ok(vault.resources.some((r) => r.id === 'addon-sql-mock-pack'));
  } finally {
    await ctx.close();
  }
});

test('protected-resources directory is never served statically', async () => {
  const ctx = await startTestServer();
  try {
    const res = await fetch(`${ctx.baseUrl}/protected-resources/01-sql-interview-bank.md`);
    // Falls back to SPA/index HTML, NOT raw markdown content
    const text = await res.text();
    assert.ok(!text.includes('Second Highest / Nth Highest Salary'));
  } finally {
    await ctx.close();
  }
});

test('stateless signed token works across cold-started serverless instances and rejects tampering', async () => {
  const ctx1 = await startTestServer();
  let tokenFromInstance1 = '';
  try {
    const createRes = await fetch(`${ctx1.baseUrl}/api/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Serverless Buyer',
        email: 'vercel@example.com',
        phone: '9876543210',
        addonIds: [],
      }),
    });
    const created = await createRes.json();
    const sig = signPayment(created.orderId, 'pay_serverless_1', ctx1.keySecret);
    const verifyRes = await fetch(`${ctx1.baseUrl}/api/payments/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        razorpay_order_id: created.orderId,
        razorpay_payment_id: 'pay_serverless_1',
        razorpay_signature: sig,
      }),
    });
    const verified = await verifyRes.json();
    tokenFromInstance1 = verified.accessToken;
    assert.ok(tokenFromInstance1.startsWith('v1.'));
  } finally {
    await ctx1.close();
  }

  // Brand-new instance with empty DB simulates Vercel cold start
  const ctx2 = await startTestServer();
  try {
    const accessRes = await fetch(`${ctx2.baseUrl}/api/access?token=${encodeURIComponent(tokenFromInstance1)}`);
    assert.equal(accessRes.status, 200);
    const vault = await accessRes.json();
    assert.equal(vault.order.customerEmail, 'vercel@example.com');
    assert.equal(vault.resources.length, 7);

    // Tampered token must be rejected
    const tampered = `${tokenFromInstance1.slice(0, -4)}XXXX`;
    const badRes = await fetch(`${ctx2.baseUrl}/api/access?token=${encodeURIComponent(tampered)}`);
    assert.equal(badRes.status, 401);
  } finally {
    await ctx2.close();
  }
});
