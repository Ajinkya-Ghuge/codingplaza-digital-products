# CodingPlaza Digital Product Payment Store

Premium, Topmate-style digital product storefront and Razorpay-secured checkout built for **CodingPlaza (`@codingplaza1`)** — featuring the **FAANG Data Analyst Interview Prep Kit**.

## Pages Included
- `/` — Clean, structured product landing page (modules, target companies, audience, trust pillars, FAQs, sticky price & CTA bar)
- `/pay` — Exact Topmate-style checkout page (`Name`, `Email`, `+91 Phone`, optional add-on bump, Razorpay Checkout modal)
- `/access` — Verified post-payment **Resource Vault**, receipt, bookmarkable private link & **Order Recovery**
- `/terms`, `/privacy`, `/refund`, `/contact` — Razorpay-ready legal & support pages

## Security & Reliability Features
- **Authoritative server-side pricing** in `config/product.js` (client-sent amounts are ignored)
- **Official Razorpay HMAC-SHA256 verification** using `crypto.timingSafeEqual`
- **Raw-body Razorpay Webhook handler** (`/api/webhooks/razorpay`) with deduplication so access still unlocks if a buyer closes their tab mid-redirect
- **SQLite persistence** using built-in `node:sqlite` (zero native build issues, zero external DB setup)
- **Protected resource vault** — files live in `protected-resources/` (never in `public/`) and only stream after verifying a paid SHA-256-hashed access token (plus HTTP-only cookie)
- **Order Recovery** requiring *both* checkout email and Razorpay Payment ID / Order ID / Receipt ID
- **Helmet CSP, rate limiting, input validation & path-traversal protection**

---

## Quick Start (Local)

1. Copy `.env.example` to `.env`:
   ```powershell
   Copy-Item .env.example .env
   ```
2. Install packages (already installed if `node_modules/` exists):
   ```powershell
   npm install
   ```
3. Run locally:
   - **To preview the full checkout → unlock → download flow immediately without Razorpay keys yet**, set `DEMO_MODE=true` in `.env` (automatically disabled in `NODE_ENV=production`).
   - **To test with real Razorpay Test Mode**, paste your `rzp_test_...` Key ID and Key Secret into `.env`.
4. Start the server:
   ```powershell
   npm start
   ```
   Open `http://localhost:3000`.

5. Run automated tests:
   ```powershell
   npm test
   ```

---

## Connecting Your Live Razorpay Account (eKYC Done)

1. Open **Razorpay Dashboard → Settings → API Keys**.
2. Generate keys in **Test Mode** first (`rzp_test_...`) and add them to `.env`:
   ```env
   RAZORPAY_KEY_ID=rzp_test_xxxxxxxxx
   RAZORPAY_KEY_SECRET=xxxxxxxxxxxxxxxx
   ```
3. Test a payment end-to-end on `/pay` → confirm `/access` unlocks and downloads work.
4. Set up a **Webhook** in **Razorpay Dashboard → Settings → Webhooks**:
   - **Webhook URL:** `https://your-domain.com/api/webhooks/razorpay`
   - **Secret:** strong random string matching `RAZORPAY_WEBHOOK_SECRET` in `.env`
   - **Active events:** `payment.captured`, `order.paid`, `payment.failed`
5. Switch to **Live Mode** keys (`rzp_live_...`) and set `NODE_ENV=production`, `DEMO_MODE=false`, and `PUBLIC_BASE_URL=https://your-domain.com` on your hosting platform (Render, Railway, Fly.io, or VPS with HTTPS).

---

## Customizing Your Content & Files

- **Product title, pricing, modules, FAQs, brand bio, or add-ons:** edit `config/product.js`.
- **Replace starter resources with your real PDFs / ZIPs:** drop files into `protected-resources/` and update `fileName` & `downloadName` inside `RESOURCES` in `config/product.js`.
- **Link private Google Drive / Notion URLs instead:** change a resource entry in `config/product.js` to:
  ```js
  { id: 'mod-01-sql-bank', addonId: null, moduleNumber: '01', title: '...', description: '...', format: 'Notion / PDF', type: 'external', url: 'https://your-private-link' }
  ```
- **Use your exact Instagram profile picture:** save your DP image to `public/assets/codingplaza-avatar.png` and set `avatarUrl: '/assets/codingplaza-avatar.png'` in `config/product.js`.
- **Support email & legal name:** update `SUPPORT_EMAIL` and `MERCHANT_LEGAL_NAME` in `.env`.
