'use strict';

const crypto = require('node:crypto');
const path = require('node:path');

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const INDIAN_PHONE_REGEX = /^[6-9]\d{9}$/;
const INTL_PHONE_REGEX = /^\d{8,15}$/;

function sanitizeText(value, maxLen = 120) {
  if (typeof value !== 'string') return '';
  return value.replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, maxLen);
}

function normalizeEmail(value) {
  return sanitizeText(value, 160).toLowerCase();
}

function normalizePhone(value) {
  if (typeof value !== 'string') return '';
  const digits = value.replace(/\D/g, '');
  // Strip leading country code 91 if user typed +91 XXXXXXXXXX
  if (digits.length === 12 && digits.startsWith('91')) {
    return digits.slice(2);
  }
  return digits.slice(0, 15);
}

function validateCustomerInput(body = {}) {
  const name = sanitizeText(body.name, 100);
  const email = normalizeEmail(body.email);
  const phone = normalizePhone(body.phone);
  const countryCode = sanitizeText(body.countryCode || '+91', 6).replace(/[^+\d]/g, '') || '+91';
  const whatsappOptIn = Boolean(body.whatsappOptIn);

  const errors = {};

  if (!name || name.length < 2) {
    errors.name = 'Please enter your full name (at least 2 characters).';
  }

  if (!email || !EMAIL_REGEX.test(email)) {
    errors.email = 'Please enter a valid email address for your receipt and access link.';
  }

  if (countryCode === '+91') {
    if (!INDIAN_PHONE_REGEX.test(phone)) {
      errors.phone = 'Please enter a valid 10-digit Indian mobile number.';
    }
  } else if (!INTL_PHONE_REGEX.test(phone)) {
    errors.phone = 'Please enter a valid phone number.';
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
    data: {
      name,
      email,
      phone,
      countryCode,
      whatsappOptIn,
    },
  };
}

function generateReceiptId() {
  const stamp = Date.now().toString(36).toUpperCase();
  const rand = crypto.randomBytes(4).toString('hex').toUpperCase();
  return `CP-${stamp}-${rand}`;
}

function generateAccessToken() {
  // 256-bit cryptographically secure random token
  return crypto.randomBytes(32).toString('base64url');
}

function hashToken(token) {
  return crypto.createHash('sha256').update(String(token)).digest('hex');
}

function timingSafeEqualHex(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Ensures resolved resource path strictly remains inside `baseDir`.
 */
function resolveSafeResourcePath(baseDir, fileName) {
  const resolvedBase = path.resolve(baseDir);
  const resolvedTarget = path.resolve(resolvedBase, fileName);
  if (!resolvedTarget.startsWith(resolvedBase + path.sep)) {
    throw new Error('Invalid resource path');
  }
  return resolvedTarget;
}

function formatInr(paise) {
  const rupees = Number(paise || 0) / 100;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: rupees % 1 === 0 ? 0 : 2,
  }).format(rupees);
}

function parseCookies(headerValue) {
  const cookies = {};
  if (!headerValue || typeof headerValue !== 'string') return cookies;
  const parts = headerValue.split(';');
  for (const part of parts) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    try {
      cookies[key] = decodeURIComponent(val);
    } catch {
      cookies[key] = val;
    }
  }
  return cookies;
}

function signStatelessAccessToken(payload, secret) {
  if (!secret) return null;
  const body = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', secret).update(body).digest('base64url');
  return `v1.${body}.${sig}`;
}

function verifyStatelessAccessToken(token, secret) {
  if (!token || !secret || typeof token !== 'string') return null;
  if (!token.startsWith('v1.')) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [, body, sig] = parts;
  if (!body || !sig) return null;
  const expectedSig = crypto.createHmac('sha256', secret).update(body).digest('base64url');
  if (!timingSafeEqualHex(expectedSig, sig)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    if (!parsed || !parsed.orderId || parsed.status !== 'paid') return null;
    if (parsed.expiresAt && new Date(parsed.expiresAt).getTime() <= Date.now()) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

module.exports = {
  sanitizeText,
  normalizeEmail,
  normalizePhone,
  validateCustomerInput,
  generateReceiptId,
  generateAccessToken,
  hashToken,
  timingSafeEqualHex,
  resolveSafeResourcePath,
  formatInr,
  parseCookies,
  signStatelessAccessToken,
  verifyStatelessAccessToken,
};
