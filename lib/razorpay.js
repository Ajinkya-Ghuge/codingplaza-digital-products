'use strict';

const crypto = require('node:crypto');
const Razorpay = require('razorpay');
const { timingSafeEqualHex } = require('./security');

function getRazorpayConfig() {
  const keyId = (process.env.RAZORPAY_KEY_ID || '').trim();
  const keySecret = (process.env.RAZORPAY_KEY_SECRET || '').trim();
  const webhookSecret = (process.env.RAZORPAY_WEBHOOK_SECRET || '').trim();
  const isProd = process.env.NODE_ENV === 'production';
  const configured = Boolean(keyId && keySecret);
  const demoModeAllowed = !isProd && !configured && process.env.DEMO_MODE === 'true';

  return {
    keyId,
    keySecret,
    webhookSecret,
    configured,
    isTestKey: keyId.startsWith('rzp_test_'),
    isLiveKey: keyId.startsWith('rzp_live_'),
    demoModeAllowed,
    isProd,
  };
}

function createRazorpayClient(config = getRazorpayConfig()) {
  if (!config.configured) return null;
  return new Razorpay({
    key_id: config.keyId,
    key_secret: config.keySecret,
  });
}

/**
 * Verifies Razorpay Checkout callback signature:
 * HMAC_SHA256(razorpay_order_id + "|" + razorpay_payment_id, RAZORPAY_KEY_SECRET)
 */
function verifyPaymentSignature({ orderId, paymentId, signature, keySecret }) {
  if (!orderId || !paymentId || !signature || !keySecret) return false;
  const expected = crypto
    .createHmac('sha256', keySecret)
    .update(`${orderId}|${paymentId}`)
    .digest('hex');
  return timingSafeEqualHex(expected, signature);
}

/**
 * Verifies Razorpay Webhook signature using the raw request body buffer.
 */
function verifyWebhookSignature({ rawBody, signature, webhookSecret }) {
  if (!rawBody || !signature || !webhookSecret) return false;
  const expected = crypto
    .createHmac('sha256', webhookSecret)
    .update(rawBody)
    .digest('hex');
  return timingSafeEqualHex(expected, signature);
}

module.exports = {
  getRazorpayConfig,
  createRazorpayClient,
  verifyPaymentSignature,
  verifyWebhookSignature,
};
