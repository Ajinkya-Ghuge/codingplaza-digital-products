'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { hashToken, generateAccessToken } = require('./security');

const DEFAULT_DB_PATH = process.env.VERCEL
  ? '/tmp/codingplaza-store.sqlite'
  : path.resolve(__dirname, '..', 'data', 'store.sqlite');

function createDatabase(dbPath = process.env.DATABASE_PATH || DEFAULT_DB_PATH) {
  const resolvedPath = dbPath === ':memory:' ? ':memory:' : path.resolve(dbPath);
  if (resolvedPath !== ':memory:') {
    fs.mkdirSync(path.dirname(resolvedPath), { recursive: true });
  }

  const db = new DatabaseSync(resolvedPath);

  if (resolvedPath !== ':memory:') {
    db.exec('PRAGMA journal_mode = WAL;');
  }
  db.exec('PRAGMA busy_timeout = 5000;');
  db.exec('PRAGMA foreign_keys = ON;');

  db.exec(`
    CREATE TABLE IF NOT EXISTS orders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      receipt_id TEXT NOT NULL UNIQUE,
      razorpay_order_id TEXT NOT NULL UNIQUE,
      razorpay_payment_id TEXT UNIQUE,
      product_id TEXT NOT NULL,
      addon_ids_json TEXT NOT NULL DEFAULT '[]',
      base_amount_paise INTEGER NOT NULL,
      addon_amount_paise INTEGER NOT NULL DEFAULT 0,
      total_amount_paise INTEGER NOT NULL,
      currency TEXT NOT NULL DEFAULT 'INR',
      customer_name TEXT NOT NULL,
      customer_email TEXT NOT NULL,
      customer_phone TEXT NOT NULL,
      country_code TEXT NOT NULL DEFAULT '+91',
      whatsapp_opt_in INTEGER NOT NULL DEFAULT 0,
      mode TEXT NOT NULL DEFAULT 'live',
      status TEXT NOT NULL DEFAULT 'created',
      access_token_hash TEXT UNIQUE,
      access_token_expires_at TEXT,
      created_at TEXT NOT NULL,
      paid_at TEXT,
      updated_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_orders_email ON orders (customer_email);
    CREATE INDEX IF NOT EXISTS idx_orders_status ON orders (status);
    CREATE INDEX IF NOT EXISTS idx_orders_token_hash ON orders (access_token_hash);

    CREATE TABLE IF NOT EXISTS webhook_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      event_key TEXT NOT NULL UNIQUE,
      event_type TEXT NOT NULL,
      payload_json TEXT NOT NULL,
      processed_at TEXT NOT NULL
    );
  `);

  const insertOrderStmt = db.prepare(`
    INSERT INTO orders (
      receipt_id, razorpay_order_id, product_id, addon_ids_json,
      base_amount_paise, addon_amount_paise, total_amount_paise, currency,
      customer_name, customer_email, customer_phone, country_code, whatsapp_opt_in,
      mode, status, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'created', ?, ?)
  `);

  const findByRazorpayOrderIdStmt = db.prepare(
    'SELECT * FROM orders WHERE razorpay_order_id = ? LIMIT 1'
  );

  const findByTokenHashStmt = db.prepare(
    "SELECT * FROM orders WHERE access_token_hash = ? AND status = 'paid' LIMIT 1"
  );

  const findPaidForRecoveryStmt = db.prepare(`
    SELECT * FROM orders
    WHERE lower(customer_email) = lower(?)
      AND (razorpay_payment_id = ? OR razorpay_order_id = ? OR receipt_id = ?)
      AND status = 'paid'
    LIMIT 1
  `);

  const markPaidStmt = db.prepare(`
    UPDATE orders
    SET status = 'paid',
        razorpay_payment_id = COALESCE(razorpay_payment_id, ?),
        access_token_hash = ?,
        access_token_expires_at = ?,
        paid_at = COALESCE(paid_at, ?),
        updated_at = ?
    WHERE razorpay_order_id = ?
  `);

  const markFailedStmt = db.prepare(`
    UPDATE orders
    SET status = CASE WHEN status = 'paid' THEN 'paid' ELSE 'failed' END,
        razorpay_payment_id = COALESCE(razorpay_payment_id, ?),
        updated_at = ?
    WHERE razorpay_order_id = ?
  `);

  const insertWebhookEventStmt = db.prepare(`
    INSERT OR IGNORE INTO webhook_events (event_key, event_type, payload_json, processed_at)
    VALUES (?, ?, ?, ?)
  `);

  function hydrateOrder(row) {
    if (!row) return null;
    let addonIds = [];
    try {
      const parsed = JSON.parse(row.addon_ids_json || '[]');
      addonIds = Array.isArray(parsed) ? parsed : [];
    } catch {
      addonIds = [];
    }
    return {
      ...row,
      addon_ids: addonIds,
      whatsapp_opt_in: Boolean(row.whatsapp_opt_in),
    };
  }

  function computeExpiryIso() {
    const ttlDays = Number(process.env.ACCESS_TOKEN_TTL_DAYS || 0);
    if (!Number.isFinite(ttlDays) || ttlDays <= 0) return null;
    const expires = new Date(Date.now() + ttlDays * 24 * 60 * 60 * 1000);
    return expires.toISOString();
  }

  return {
    createOrder(order) {
      const now = new Date().toISOString();
      insertOrderStmt.run(
        order.receiptId,
        order.razorpayOrderId,
        order.productId,
        JSON.stringify(order.addonIds || []),
        order.baseAmountPaise,
        order.addonAmountPaise,
        order.totalAmountPaise,
        order.currency || 'INR',
        order.customerName,
        order.customerEmail,
        order.customerPhone,
        order.countryCode || '+91',
        order.whatsappOptIn ? 1 : 0,
        order.mode || 'live',
        now,
        now
      );
      return hydrateOrder(findByRazorpayOrderIdStmt.get(order.razorpayOrderId));
    },

    findByRazorpayOrderId(razorpayOrderId) {
      return hydrateOrder(findByRazorpayOrderIdStmt.get(razorpayOrderId));
    },

    /**
     * Marks an order paid and rotates/issues a fresh cryptographically secure access token.
     * Note: Raw token is returned ONLY to the caller so it can be delivered once to the buyer;
     * SQLite stores only the SHA-256 hash.
     */
    fulfillOrderPayment({ razorpayOrderId, razorpayPaymentId, rotateToken = false }) {
      const existing = hydrateOrder(findByRazorpayOrderIdStmt.get(razorpayOrderId));
      if (!existing) return { order: null, accessToken: null, alreadyPaid: false };

      if (existing.status === 'paid' && !rotateToken) {
        return { order: existing, accessToken: null, alreadyPaid: true };
      }

      const accessToken = generateAccessToken();
      const tokenHash = hashToken(accessToken);
      const expiresAt = computeExpiryIso();
      const now = new Date().toISOString();

      markPaidStmt.run(
        razorpayPaymentId || null,
        tokenHash,
        expiresAt,
        now,
        now,
        razorpayOrderId
      );

      const updated = hydrateOrder(findByRazorpayOrderIdStmt.get(razorpayOrderId));
      return { order: updated, accessToken, alreadyPaid: existing.status === 'paid' };
    },

    markOrderFailed({ razorpayOrderId, razorpayPaymentId }) {
      const now = new Date().toISOString();
      markFailedStmt.run(razorpayPaymentId || null, now, razorpayOrderId);
      return hydrateOrder(findByRazorpayOrderIdStmt.get(razorpayOrderId));
    },

    findPaidOrderByToken(rawToken) {
      if (!rawToken || typeof rawToken !== 'string' || rawToken.length < 20) return null;
      const order = hydrateOrder(findByTokenHashStmt.get(hashToken(rawToken)));
      if (!order) return null;
      if (order.access_token_expires_at) {
        if (new Date(order.access_token_expires_at).getTime() <= Date.now()) {
          return null;
        }
      }
      return order;
    },

    recoverPaidOrder({ email, referenceId }) {
      const cleanEmail = String(email || '').trim().toLowerCase();
      const cleanRef = String(referenceId || '').trim();
      if (!cleanEmail || !cleanRef) return null;
      const existing = hydrateOrder(
        findPaidForRecoveryStmt.get(cleanEmail, cleanRef, cleanRef, cleanRef)
      );
      if (!existing) return null;
      const accessToken = generateAccessToken();
      const tokenHash = hashToken(accessToken);
      const expiresAt = computeExpiryIso();
      const now = new Date().toISOString();
      markPaidStmt.run(
        existing.razorpay_payment_id,
        tokenHash,
        expiresAt,
        existing.paid_at || now,
        now,
        existing.razorpay_order_id
      );
      return {
        order: hydrateOrder(findByRazorpayOrderIdStmt.get(existing.razorpay_order_id)),
        accessToken,
      };
    },

    recordWebhookEvent({ eventKey, eventType, payload }) {
      const result = insertWebhookEventStmt.run(
        eventKey,
        eventType,
        JSON.stringify(payload || {}),
        new Date().toISOString()
      );
      return result.changes > 0;
    },

    close() {
      db.close();
    },
  };
}

module.exports = { createDatabase };
