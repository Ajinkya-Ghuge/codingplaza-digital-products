'use strict';

require('dotenv').config();

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const express = require('express');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');

const {
  BRAND,
  PRODUCT,
  getPublicCatalog,
  calculateOrderAmount,
  getUnlockedResources,
  findUnlockedResource,
} = require('./config/product');
const { createDatabase } = require('./lib/db');
const {
  getRazorpayConfig,
  createRazorpayClient,
  verifyPaymentSignature,
  verifyWebhookSignature,
} = require('./lib/razorpay');
const {
  validateCustomerInput,
  generateReceiptId,
  resolveSafeResourcePath,
  parseCookies,
  sanitizeText,
  normalizeEmail,
  signStatelessAccessToken,
  verifyStatelessAccessToken,
} = require('./lib/security');

const PUBLIC_DIR = path.resolve(__dirname, 'public');
const PROTECTED_RESOURCES_DIR = path.resolve(__dirname, 'protected-resources');
const ACCESS_COOKIE_NAME = 'cp_access';

function createApp(options = {}) {
  const db = options.db || createDatabase(options.dbPath);
  const rzpConfig = options.rzpConfig || getRazorpayConfig();
  const razorpayClient =
    options.razorpayClient !== undefined
      ? options.razorpayClient
      : createRazorpayClient(rzpConfig);

  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  // Security headers with CSP tailored for Razorpay Checkout + Google Fonts
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'", 'https://checkout.razorpay.com', 'https://*.razorpay.com'],
          styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
          fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
          imgSrc: ["'self'", 'data:', 'https:'],
          connectSrc: [
            "'self'",
            'https://api.razorpay.com',
            'https://lumberjack.razorpay.com',
            'https://checkout.razorpay.com',
            'https://*.razorpay.com',
          ],
          frameSrc: ["'self'", 'https://api.razorpay.com', 'https://checkout.razorpay.com', 'https://*.razorpay.com'],
          objectSrc: ["'none'"],
          baseUri: ["'self'"],
          formAction: ["'self'"],
        },
      },
      crossOriginEmbedderPolicy: false,
    })
  );

  // Health check endpoint (useful for Render / Railway / uptime monitors)
  app.get('/health', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'codingplaza-payment-store',
      paymentMode: rzpConfig.configured
        ? rzpConfig.isLiveKey
          ? 'live'
          : 'test'
        : rzpConfig.demoModeAllowed
          ? 'demo'
          : 'unconfigured',
    });
  });

  // Razorpay Webhook MUST receive the raw body buffer before express.json()
  app.post(
    '/api/webhooks/razorpay',
    express.raw({ type: 'application/json', limit: '1mb' }),
    (req, res) => {
      try {
        if (!rzpConfig.webhookSecret) {
          return res.status(503).json({ error: 'Webhook secret is not configured.' });
        }

        const signature = req.get('x-razorpay-signature');
        const rawBody = req.body;

        if (!Buffer.isBuffer(rawBody) || !verifyWebhookSignature({
          rawBody,
          signature,
          webhookSecret: rzpConfig.webhookSecret,
        })) {
          return res.status(401).json({ error: 'Invalid webhook signature.' });
        }

        const event = JSON.parse(rawBody.toString('utf8'));
        const eventType = sanitizeText(event.event || 'unknown', 64);
        const paymentEntity = event.payload?.payment?.entity;
        const orderEntity = event.payload?.order?.entity;
        const eventKey =
          req.get('x-razorpay-event-id') ||
          crypto.createHash('sha256').update(rawBody).digest('hex');

        const isNew = db.recordWebhookEvent({
          eventKey,
          eventType,
          payload: {
            orderId: paymentEntity?.order_id || orderEntity?.id || null,
            paymentId: paymentEntity?.id || null,
            status: paymentEntity?.status || orderEntity?.status || null,
          },
        });

        if (!isNew) {
          return res.status(200).json({ status: 'duplicate_ignored' });
        }

        const razorpayOrderId = paymentEntity?.order_id || orderEntity?.id;
        const razorpayPaymentId = paymentEntity?.id || null;

        if (razorpayOrderId && (eventType === 'payment.captured' || eventType === 'order.paid')) {
          const existing = db.findByRazorpayOrderId(razorpayOrderId);
          if (existing) {
            const expectedAmount = existing.total_amount_paise;
            const paidAmount = paymentEntity?.amount ?? orderEntity?.amount_paid;
            if (paidAmount !== undefined && Number(paidAmount) !== Number(expectedAmount)) {
              console.error(
                `[webhook] Amount mismatch for ${razorpayOrderId}: expected ${expectedAmount}, got ${paidAmount}`
              );
              return res.status(400).json({ error: 'Amount mismatch detected.' });
            }
            if (existing.status !== 'paid') {
              db.fulfillOrderPayment({ razorpayOrderId, razorpayPaymentId });
            }
          }
        } else if (razorpayOrderId && eventType === 'payment.failed') {
          db.markOrderFailed({ razorpayOrderId, razorpayPaymentId });
        }

        return res.status(200).json({ status: 'processed' });
      } catch (err) {
        console.error('[webhook] Error processing Razorpay webhook:', err);
        return res.status(500).json({ error: 'Webhook processing error.' });
      }
    }
  );

  // Standard JSON parser for all remaining routes
  app.use(express.json({ limit: '64kb' }));

  // Rate limiters
  const apiLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 120,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many requests. Please try again in a few minutes.' },
  });

  const checkoutLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 25,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many checkout attempts. Please wait a few minutes and try again.' },
  });

  const recoverLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 15,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many recovery attempts. Please wait a few minutes.' },
  });

  app.use('/api', apiLimiter);

  function setAccessCookie(res, rawToken) {
    const cookieParts = [
      `${ACCESS_COOKIE_NAME}=${encodeURIComponent(rawToken)}`,
      'Path=/',
      'HttpOnly',
      'SameSite=Lax',
      `Max-Age=${60 * 60 * 24 * 180}`,
    ];
    if (rzpConfig.isProd) {
      cookieParts.push('Secure');
    }
    res.setHeader('Set-Cookie', cookieParts.join('; '));
  }

  function extractAccessToken(req) {
    const authHeader = req.get('authorization');
    if (authHeader && authHeader.toLowerCase().startsWith('bearer ')) {
      return authHeader.slice(7).trim();
    }
    const headerToken = req.get('x-access-token');
    if (headerToken) return headerToken.trim();
    if (typeof req.query.token === 'string' && req.query.token.trim()) {
      return req.query.token.trim();
    }
    const cookies = parseCookies(req.headers.cookie);
    if (cookies[ACCESS_COOKIE_NAME]) {
      return cookies[ACCESS_COOKIE_NAME];
    }
    return '';
  }

  function formatPublicOrder(order) {
    return {
      receiptId: order.receipt_id,
      orderId: order.razorpay_order_id,
      paymentId: order.razorpay_payment_id,
      productTitle: PRODUCT.title,
      addonIds: order.addon_ids,
      baseAmountPaise: order.base_amount_paise,
      addonAmountPaise: order.addon_amount_paise,
      totalAmountPaise: order.total_amount_paise,
      currency: order.currency,
      customerName: order.customer_name,
      customerEmail: order.customer_email,
      status: order.status,
      mode: order.mode,
      paidAt: order.paid_at,
    };
  }

  function getPaymentModeInfo() {
    if (rzpConfig.configured) {
      return {
        mode: rzpConfig.isLiveKey ? 'live' : 'test',
        configured: true,
        demoMode: false,
      };
    }
    if (rzpConfig.demoModeAllowed) {
      return {
        mode: 'demo',
        configured: false,
        demoMode: true,
      };
    }
    return {
      mode: 'unconfigured',
      configured: false,
      demoMode: false,
    };
  }

  // Public catalog metadata (never includes protected resource paths or URLs)
  app.get('/api/catalog', (_req, res) => {
    res.json({
      ...getPublicCatalog(),
      payment: getPaymentModeInfo(),
    });
  });

  // Server-authoritative quote calculation
  app.post('/api/orders/quote', (req, res) => {
    const quote = calculateOrderAmount(req.body?.addonIds);
    res.json(quote);
  });

  // Create Razorpay order (or explicit local demo order if DEMO_MODE=true & non-prod)
  app.post('/api/orders', checkoutLimiter, async (req, res) => {
    try {
      const validation = validateCustomerInput(req.body);
      if (!validation.valid) {
        return res.status(400).json({
          error: 'Please check your checkout details.',
          fieldErrors: validation.errors,
        });
      }

      const customer = validation.data;
      // Price is ALWAYS computed server-side from config/product.js
      const quote = calculateOrderAmount(req.body?.addonIds);
      const receiptId = generateReceiptId();

      // Mode 1: Real Razorpay (test or live keys configured)
      if (rzpConfig.configured && razorpayClient) {
        const rzpOrder = await razorpayClient.orders.create({
          amount: quote.totalAmountPaise,
          currency: quote.currency,
          receipt: receiptId,
          notes: {
            productId: PRODUCT.id,
            customerEmail: customer.email,
            customerName: customer.name,
            addons: quote.selectedAddonIds.join(','),
          },
        });

        const mode = rzpConfig.isLiveKey ? 'live' : 'test';
        db.createOrder({
          receiptId,
          razorpayOrderId: rzpOrder.id,
          productId: PRODUCT.id,
          addonIds: quote.selectedAddonIds,
          baseAmountPaise: quote.baseAmountPaise,
          addonAmountPaise: quote.addonAmountPaise,
          totalAmountPaise: quote.totalAmountPaise,
          currency: quote.currency,
          customerName: customer.name,
          customerEmail: customer.email,
          customerPhone: customer.phone,
          countryCode: customer.countryCode,
          whatsappOptIn: customer.whatsappOptIn,
          mode,
        });

        return res.status(201).json({
          mode,
          keyId: rzpConfig.keyId,
          receiptId,
          orderId: rzpOrder.id,
          amount: rzpOrder.amount,
          currency: rzpOrder.currency,
          product: {
            title: PRODUCT.title,
            description: 'Instant access digital kit by CodingPlaza',
          },
          prefill: {
            name: customer.name,
            email: customer.email,
            contact: `${customer.countryCode}${customer.phone}`,
          },
        });
      }

      // Mode 2: Explicit local DEMO_MODE (never allowed when NODE_ENV=production)
      if (rzpConfig.demoModeAllowed) {
        const demoOrderId = `order_demo_${crypto.randomBytes(8).toString('hex')}`;
        db.createOrder({
          receiptId,
          razorpayOrderId: demoOrderId,
          productId: PRODUCT.id,
          addonIds: quote.selectedAddonIds,
          baseAmountPaise: quote.baseAmountPaise,
          addonAmountPaise: quote.addonAmountPaise,
          totalAmountPaise: quote.totalAmountPaise,
          currency: quote.currency,
          customerName: customer.name,
          customerEmail: customer.email,
          customerPhone: customer.phone,
          countryCode: customer.countryCode,
          whatsappOptIn: customer.whatsappOptIn,
          mode: 'demo',
        });

        return res.status(201).json({
          mode: 'demo',
          receiptId,
          orderId: demoOrderId,
          amount: quote.totalAmountPaise,
          currency: quote.currency,
          product: {
            title: PRODUCT.title,
            description: 'DEMO checkout — no real money charged',
          },
          prefill: {
            name: customer.name,
            email: customer.email,
            contact: `${customer.countryCode}${customer.phone}`,
          },
        });
      }

      return res.status(503).json({
        error:
          'Razorpay is not configured yet. Add RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET in .env (or set DEMO_MODE=true for local testing).',
      });
    } catch (err) {
      console.error('[orders] Error creating order:', err);
      return res.status(502).json({
        error: 'Could not start checkout right now. Please try again in a moment.',
      });
    }
  });

  // Verify Razorpay payment signature & unlock resource vault
  function getTokenSigningSecret() {
    return (process.env.ACCESS_SECRET || rzpConfig.keySecret || '').trim();
  }

  function mintAccessToken(paidOrder, dbToken) {
    const signingSecret = getTokenSigningSecret();
    if (!signingSecret) return dbToken;
    const ttlDays = Number(process.env.ACCESS_TOKEN_TTL_DAYS || 0);
    const expiresAt =
      Number.isFinite(ttlDays) && ttlDays > 0
        ? new Date(Date.now() + ttlDays * 24 * 60 * 60 * 1000).toISOString()
        : null;
    return signStatelessAccessToken(
      {
        receiptId: paidOrder.receipt_id,
        orderId: paidOrder.razorpay_order_id,
        paymentId: paidOrder.razorpay_payment_id,
        addonIds: paidOrder.addon_ids || [],
        baseAmountPaise: paidOrder.base_amount_paise,
        addonAmountPaise: paidOrder.addon_amount_paise,
        totalAmountPaise: paidOrder.total_amount_paise,
        currency: paidOrder.currency || 'INR',
        customerName: paidOrder.customer_name,
        customerEmail: paidOrder.customer_email,
        status: 'paid',
        mode: paidOrder.mode || 'live',
        paidAt: paidOrder.paid_at || new Date().toISOString(),
        expiresAt,
      },
      signingSecret
    );
  }

  function resolvePaidOrderFromToken(token) {
    const dbOrder = db.findPaidOrderByToken(token);
    if (dbOrder) return dbOrder;
    const stateless = verifyStatelessAccessToken(token, getTokenSigningSecret());
    if (!stateless) return null;
    return {
      receipt_id: stateless.receiptId,
      razorpay_order_id: stateless.orderId,
      razorpay_payment_id: stateless.paymentId,
      addon_ids: stateless.addonIds || [],
      base_amount_paise: stateless.baseAmountPaise,
      addon_amount_paise: stateless.addonAmountPaise,
      total_amount_paise: stateless.totalAmountPaise,
      currency: stateless.currency || 'INR',
      customer_name: stateless.customerName,
      customer_email: stateless.customerEmail,
      status: 'paid',
      mode: stateless.mode || 'live',
      paid_at: stateless.paidAt,
    };
  }

  app.post('/api/payments/verify', checkoutLimiter, async (req, res) => {
    try {
      const razorpayOrderId = sanitizeText(req.body?.razorpay_order_id, 80);
      const razorpayPaymentId = sanitizeText(req.body?.razorpay_payment_id, 80);
      const razorpaySignature = sanitizeText(req.body?.razorpay_signature, 200);

      if (!razorpayOrderId || !razorpayPaymentId) {
        return res.status(400).json({ error: 'Missing payment verification details.' });
      }

      let order = db.findByRazorpayOrderId(razorpayOrderId);

      if (order && order.mode === 'demo') {
        if (!rzpConfig.demoModeAllowed || razorpaySignature !== 'demo_verified') {
          return res.status(403).json({ error: 'Demo verification is disabled.' });
        }
      } else {
        if (!rzpConfig.configured) {
          return res.status(503).json({ error: 'Payment gateway is not configured.' });
        }
        const isValid = verifyPaymentSignature({
          orderId: razorpayOrderId,
          paymentId: razorpayPaymentId,
          signature: razorpaySignature,
          keySecret: rzpConfig.keySecret,
        });
        if (!isValid) {
          if (order) db.markOrderFailed({ razorpayOrderId, razorpayPaymentId });
          return res.status(400).json({
            error: 'Payment signature verification failed. Please contact support if money was deducted.',
          });
        }

        // Serverless cold-start fallback: hydrate order from Razorpay if not in local /tmp SQLite
        if (!order && razorpayClient) {
          const rzpOrder = await razorpayClient.orders.fetch(razorpayOrderId);
          if (!rzpOrder) {
            return res.status(404).json({ error: 'Order not found.' });
          }
          const addonIds = (rzpOrder.notes?.addons || '')
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean);
          const quote = calculateOrderAmount(addonIds);
          order = db.createOrder({
            receiptId: rzpOrder.receipt || generateReceiptId(),
            razorpayOrderId: rzpOrder.id,
            productId: PRODUCT.id,
            addonIds: quote.selectedAddonIds,
            baseAmountPaise: quote.baseAmountPaise,
            addonAmountPaise: quote.addonAmountPaise,
            totalAmountPaise: Number(rzpOrder.amount || quote.totalAmountPaise),
            currency: rzpOrder.currency || 'INR',
            customerName: sanitizeText(rzpOrder.notes?.customerName || 'CodingPlaza Learner', 100),
            customerEmail: normalizeEmail(rzpOrder.notes?.customerEmail || ''),
            customerPhone: '',
            countryCode: '+91',
            whatsappOptIn: false,
            mode: rzpConfig.isLiveKey ? 'live' : 'test',
          });
        }
      }

      if (!order) {
        return res.status(404).json({ error: 'Order not found.' });
      }

      // Idempotent fulfillment: even if webhook already marked it paid first,
      // issue a fresh browser token because the caller just proved possession of the valid signature.
      const { order: paidOrder, accessToken: dbToken } = db.fulfillOrderPayment({
        razorpayOrderId,
        razorpayPaymentId,
        rotateToken: true,
      });

      const accessToken = mintAccessToken(paidOrder, dbToken);
      setAccessCookie(res, accessToken);

      return res.json({
        verified: true,
        accessToken,
        redirectUrl: `/access?token=${encodeURIComponent(accessToken)}`,
        order: formatPublicOrder(paidOrder),
      });
    } catch (err) {
      console.error('[payments/verify] Verification error:', err);
      return res.status(500).json({ error: 'Could not verify payment right now.' });
    }
  });

  // Retrieve unlocked vault data for a verified paid order
  app.get('/api/access', (req, res) => {
    const token = extractAccessToken(req);
    const order = resolvePaidOrderFromToken(token);
    if (!order) {
      return res.status(401).json({
        error: 'No active paid session found. Complete checkout or recover your order below.',
      });
    }

    // Keep HTTP-only cookie synced so refreshes and downloads work cleanly
    setAccessCookie(res, token);

    const resources = getUnlockedResources(order.addon_ids).map((r) => ({
      id: r.id,
      moduleNumber: r.moduleNumber,
      title: r.title,
      description: r.description,
      format: r.format,
      type: r.type,
      isBonus: Boolean(r.addonId),
      downloadUrl: `/api/access/download/${encodeURIComponent(r.id)}?token=${encodeURIComponent(token)}`,
    }));

    res.json({
      brand: BRAND,
      order: formatPublicOrder(order),
      resources,
    });
  });

  // Protected download endpoint (streams from protected-resources/ or redirects external link)
  app.get('/api/access/download/:resourceId', (req, res) => {
    const token = extractAccessToken(req);
    const order = resolvePaidOrderFromToken(token);
    if (!order) {
      return res.status(401).send('Access denied. Please verify your purchase to download this resource.');
    }

    const resourceId = sanitizeText(req.params.resourceId, 80);
    const resource = findUnlockedResource(resourceId, order.addon_ids);
    if (!resource) {
      return res.status(404).send('Resource not found or not included in your order.');
    }

    if (resource.type === 'external' && resource.url) {
      return res.redirect(302, resource.url);
    }

    try {
      const safePath = resolveSafeResourcePath(PROTECTED_RESOURCES_DIR, resource.fileName);
      if (!fs.existsSync(safePath)) {
        return res.status(404).send('Resource file is temporarily unavailable. Contact support.');
      }
      return res.download(safePath, resource.downloadName || resource.fileName);
    } catch {
      return res.status(400).send('Invalid resource request.');
    }
  });

  // Order access recovery (requires BOTH email AND payment/order/receipt ID)
  app.post('/api/access/recover', recoverLimiter, async (req, res) => {
    try {
      const email = normalizeEmail(req.body?.email);
      const referenceId = sanitizeText(req.body?.referenceId, 100);

      if (!email || !referenceId) {
        return res.status(400).json({
          error: 'Please enter both your email address and Razorpay Payment ID (or Order ID).',
        });
      }

      const result = db.recoverPaidOrder({ email, referenceId });
      if (result) {
        const accessToken = mintAccessToken(result.order, result.accessToken);
        setAccessCookie(res, accessToken);
        return res.json({
          recovered: true,
          accessToken,
          redirectUrl: `/access?token=${encodeURIComponent(accessToken)}`,
          order: formatPublicOrder(result.order),
        });
      }

      // Serverless fallback: verify directly against Razorpay API if not in local /tmp SQLite
      if (rzpConfig.configured && razorpayClient) {
        let payment = null;
        let rzpOrder = null;
        if (referenceId.startsWith('pay_') && razorpayClient.payments?.fetch) {
          payment = await razorpayClient.payments.fetch(referenceId);
          if (payment?.order_id && razorpayClient.orders?.fetch) {
            rzpOrder = await razorpayClient.orders.fetch(payment.order_id);
          }
        } else if (referenceId.startsWith('order_') && razorpayClient.orders?.fetch) {
          rzpOrder = await razorpayClient.orders.fetch(referenceId);
          if (razorpayClient.orders?.fetchPayments) {
            const list = await razorpayClient.orders.fetchPayments(referenceId);
            payment = (list?.items || []).find((p) => p.status === 'captured') || null;
          }
        }

        const paymentEmail = normalizeEmail(payment?.email || '');
        const notesEmail = normalizeEmail(rzpOrder?.notes?.customerEmail || '');
        const emailMatches = email && (paymentEmail === email || notesEmail === email);

        if (payment && payment.status === 'captured' && emailMatches) {
          const addonIds = (rzpOrder?.notes?.addons || '')
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean);
          const quote = calculateOrderAmount(addonIds);
          const paidOrder = {
            receipt_id: rzpOrder?.receipt || `CP-${payment.id.slice(-6).toUpperCase()}`,
            razorpay_order_id: payment.order_id || rzpOrder?.id || referenceId,
            razorpay_payment_id: payment.id,
            addon_ids: quote.selectedAddonIds,
            base_amount_paise: quote.baseAmountPaise,
            addon_amount_paise: quote.addonAmountPaise,
            total_amount_paise: Number(payment.amount || quote.totalAmountPaise),
            currency: payment.currency || 'INR',
            customer_name: sanitizeText(rzpOrder?.notes?.customerName || 'CodingPlaza Learner', 100),
            customer_email: email,
            status: 'paid',
            mode: rzpConfig.isLiveKey ? 'live' : 'test',
            paid_at: new Date((payment.created_at || Math.floor(Date.now() / 1000)) * 1000).toISOString(),
          };
          const accessToken = mintAccessToken(paidOrder, null);
          setAccessCookie(res, accessToken);
          return res.json({
            recovered: true,
            accessToken,
            redirectUrl: `/access?token=${encodeURIComponent(accessToken)}`,
            order: formatPublicOrder(paidOrder),
          });
        }
      }

      return res.status(404).json({
        error:
          'No paid order matched that email and reference ID. Double-check your Razorpay receipt email or DM @codingplaza1 for help.',
      });
    } catch (err) {
      console.error('[access/recover] Error:', err);
      return res.status(404).json({
        error:
          'No paid order matched that email and reference ID. Double-check your Razorpay receipt email or DM @codingplaza1 for help.',
      });
    }
  });

  // Static frontend assets (public/ ONLY — never protected-resources/ or data/)
  app.use(express.static(PUBLIC_DIR, { extensions: ['html'] }));

  // Clean page routes
  app.get('/', (_req, res) => res.sendFile(path.join(PUBLIC_DIR, 'index.html')));
  app.get('/pay', (_req, res) => res.sendFile(path.join(PUBLIC_DIR, 'pay.html')));
  app.get('/access', (_req, res) => res.sendFile(path.join(PUBLIC_DIR, 'access.html')));
  app.get('/recover', (_req, res) => res.sendFile(path.join(PUBLIC_DIR, 'access.html')));
  app.get('/policies', (_req, res) => res.sendFile(path.join(PUBLIC_DIR, 'policies.html')));
  app.get('/terms', (_req, res) => res.sendFile(path.join(PUBLIC_DIR, 'policies.html')));
  app.get('/privacy', (_req, res) => res.sendFile(path.join(PUBLIC_DIR, 'policies.html')));
  app.get('/refund', (_req, res) => res.sendFile(path.join(PUBLIC_DIR, 'policies.html')));
  app.get('/contact', (_req, res) => res.sendFile(path.join(PUBLIC_DIR, 'policies.html')));

  // 404 fallback
  app.use((req, res) => {
    if (req.path.startsWith('/api/')) {
      return res.status(404).json({ error: 'API endpoint not found.' });
    }
    return res.status(404).sendFile(path.join(PUBLIC_DIR, 'index.html'));
  });

  // Error handler (never leak stack traces in production)
  app.use((err, _req, res, _next) => {
    console.error('[server] Unhandled error:', err);
    if (res.headersSent) return;
    res.status(500).json({ error: 'Something went wrong. Please try again.' });
  });

  return { app, db, rzpConfig };
}

if (require.main === module) {
  const port = Number(process.env.PORT || 3000);
  const { app, db, rzpConfig } = createApp();

  const server = app.listen(port, () => {
    const modeLabel = rzpConfig.configured
      ? rzpConfig.isLiveKey
        ? 'RAZORPAY LIVE'
        : 'RAZORPAY TEST'
      : rzpConfig.demoModeAllowed
        ? 'LOCAL DEMO MODE (no real charges)'
        : 'UNCONFIGURED (add Razorpay keys in .env)';
    console.log(`\n  CodingPlaza Payment Store running at http://localhost:${port}`);
    console.log(`  Payment mode: ${modeLabel}\n`);
  });

  const shutdown = () => {
    server.close(() => {
      db.close();
      process.exit(0);
    });
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

let lazyDefaultApp = null;
function vercelHandler(req, res) {
  if (!lazyDefaultApp) {
    lazyDefaultApp = createApp().app;
  }
  return lazyDefaultApp(req, res);
}
vercelHandler.createApp = createApp;

module.exports = vercelHandler;
