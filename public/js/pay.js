'use strict';

(function () {
  const state = {
    catalog: null,
    selectedAddonIds: new Set(),
    submitting: false,
    pendingDemoOrder: null,
  };

  function formatInr(paise) {
    const rupees = Number(paise || 0) / 100;
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: 'INR',
      maximumFractionDigits: rupees % 1 === 0 ? 0 : 2,
    }).format(rupees);
  }

  function showOverlay(title, desc) {
    document.getElementById('overlayTitle').textContent = title;
    document.getElementById('overlayDesc').textContent = desc;
    document.getElementById('loadingOverlay').classList.add('is-open');
  }

  function hideOverlay() {
    document.getElementById('loadingOverlay').classList.remove('is-open');
  }

  function showAlert(message) {
    const alertEl = document.getElementById('formAlert');
    alertEl.textContent = message;
    alertEl.classList.remove('hidden');
    alertEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  function clearAlert() {
    const alertEl = document.getElementById('formAlert');
    alertEl.textContent = '';
    alertEl.classList.add('hidden');
  }

  function setFieldError(id, inputId, message) {
    const errEl = document.getElementById(id);
    const inputEl = document.getElementById(inputId);
    if (message) {
      errEl.textContent = message;
      errEl.classList.remove('hidden');
      inputEl.classList.add('is-invalid');
    } else {
      errEl.textContent = '';
      errEl.classList.add('hidden');
      inputEl.classList.remove('is-invalid');
    }
  }

  function clearFieldErrors() {
    setFieldError('errName', 'customerName', '');
    setFieldError('errEmail', 'customerEmail', '');
    setFieldError('errPhone', 'customerPhone', '');
  }

  function updateSummary() {
    if (!state.catalog) return;
    const base = state.catalog.product.priceInPaise;
    let addonTotal = 0;
    const chosenTitles = [];

    for (const addon of state.catalog.addons || []) {
      if (state.selectedAddonIds.has(addon.id)) {
        addonTotal += addon.priceInPaise;
        chosenTitles.push(addon.title.replace(/^Add\s+/i, ''));
      }
    }

    const total = base + addonTotal;
    document.getElementById('summaryBasePrice').textContent = formatInr(base);

    const addonRow = document.getElementById('summaryAddonRow');
    if (addonTotal > 0) {
      document.getElementById('summaryAddonLabel').textContent = chosenTitles.join(', ');
      document.getElementById('summaryAddonPrice').textContent = formatInr(addonTotal);
      addonRow.classList.remove('hidden');
    } else {
      addonRow.classList.add('hidden');
    }

    document.getElementById('summaryTotalPrice').textContent = formatInr(total);
    document.getElementById('stickyTotal').textContent = formatInr(total);
  }

  function renderAddons(addons) {
    const container = document.getElementById('addonsContainer');
    container.replaceChildren();

    (addons || []).forEach((addon) => {
      const label = document.createElement('label');
      label.className = 'addon-card';
      label.setAttribute('for', `addon-${addon.id}`);

      const checkbox = document.createElement('input');
      checkbox.type = 'checkbox';
      checkbox.id = `addon-${addon.id}`;
      checkbox.value = addon.id;

      checkbox.addEventListener('change', () => {
        if (checkbox.checked) {
          state.selectedAddonIds.add(addon.id);
          label.classList.add('is-selected');
        } else {
          state.selectedAddonIds.delete(addon.id);
          label.classList.remove('is-selected');
        }
        updateSummary();
      });

      const content = document.createElement('div');
      content.className = 'addon-content';

      const top = document.createElement('div');
      top.className = 'addon-top';

      const title = document.createElement('span');
      title.className = 'addon-title';
      title.textContent = addon.title;

      const price = document.createElement('span');
      price.className = 'addon-price';
      price.textContent = `+${formatInr(addon.priceInPaise)}`;

      top.appendChild(title);
      top.appendChild(price);

      const desc = document.createElement('p');
      desc.className = 'addon-desc';
      desc.textContent = addon.subtitle;

      content.appendChild(top);
      content.appendChild(desc);

      label.appendChild(checkbox);
      label.appendChild(content);
      container.appendChild(label);
    });
  }

  function renderModeBanner(payment) {
    const banner = document.getElementById('modeBanner');
    banner.className = 'mode-banner hidden';
    if (!payment) return;

    if (payment.mode === 'demo') {
      banner.className = 'mode-banner mode-banner--demo';
      banner.textContent =
        'Local Demo Mode active: No real payment will be charged. You can simulate a full Razorpay checkout, verification, and resource unlock.';
    } else if (payment.mode === 'test') {
      banner.className = 'mode-banner mode-banner--warn';
      banner.textContent =
        'Razorpay Test Mode active: Use Razorpay test UPI/card details to verify your integration before switching to live keys.';
    } else if (payment.mode === 'unconfigured') {
      banner.className = 'mode-banner mode-banner--warn';
      banner.textContent =
        'Checkout setup pending: Add RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET in .env (or set DEMO_MODE=true for local preview).';
      document.getElementById('payBtn').disabled = true;
    }
  }

  function validateClientForm() {
    clearFieldErrors();
    const name = document.getElementById('customerName').value.trim();
    const email = document.getElementById('customerEmail').value.trim();
    const phoneDigits = document.getElementById('customerPhone').value.replace(/\D/g, '');
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
    const phoneRegex = /^[6-9]\d{9}$/;

    let ok = true;
    if (name.length < 2) {
      setFieldError('errName', 'customerName', 'Please enter your full name.');
      ok = false;
    }
    if (!emailRegex.test(email)) {
      setFieldError('errEmail', 'customerEmail', 'Please enter a valid email address.');
      ok = false;
    }
    if (!phoneRegex.test(phoneDigits)) {
      setFieldError('errPhone', 'customerPhone', 'Enter a valid 10-digit Indian mobile number.');
      ok = false;
    }

    return {
      ok,
      payload: {
        name,
        email,
        phone: phoneDigits,
        countryCode: '+91',
        whatsappOptIn: document.getElementById('whatsappOptIn').checked,
        addonIds: Array.from(state.selectedAddonIds),
      },
    };
  }

  async function verifyAndRedirect(verificationPayload) {
    showOverlay('Verifying payment…', 'Confirming your Razorpay signature and unlocking your kit.');
    try {
      const res = await fetch('/api/payments/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(verificationPayload),
      });
      const data = await res.json();
      if (!res.ok || !data.verified) {
        hideOverlay();
        showAlert(data.error || 'Could not verify payment. Please contact support if money was deducted.');
        return;
      }
      window.location.href = data.redirectUrl || '/access';
    } catch {
      hideOverlay();
      showAlert('Network error while verifying payment. Your payment is safe — use Recover Access with your email and Payment ID.');
    }
  }

  function ensureRazorpayLoaded() {
    if (typeof window.Razorpay === 'function') {
      return Promise.resolve(true);
    }
    return new Promise((resolve) => {
      const script = document.createElement('script');
      script.src = 'https://checkout.razorpay.com/v1/checkout.js';
      script.async = true;
      const timer = setTimeout(() => resolve(typeof window.Razorpay === 'function'), 6000);
      script.onload = () => {
        clearTimeout(timer);
        resolve(typeof window.Razorpay === 'function');
      };
      script.onerror = () => {
        clearTimeout(timer);
        resolve(false);
      };
      document.head.appendChild(script);
    });
  }

  async function openRazorpayModal(orderData) {
    const loaded = await ensureRazorpayLoaded();
    if (!loaded || typeof window.Razorpay !== 'function') {
      hideOverlay();
      setSubmitting(false);
      showAlert(
        'Razorpay Checkout script could not load in this browser pane. Please open http://localhost:3005/pay in Chrome/Edge (or disable ad-blockers) and try again.'
      );
      return;
    }

    hideOverlay();

    const rzp = new window.Razorpay({
      key: orderData.keyId,
      amount: orderData.amount,
      currency: orderData.currency,
      name: state.catalog?.brand?.name || 'CodingPlaza',
      description: orderData.product?.description || 'FAANG Data Analyst Interview Prep Kit',
      image: `${window.location.origin}${state.catalog?.brand?.avatarUrl || '/assets/codingplaza-avatar.svg'}`,
      order_id: orderData.orderId,
      prefill: orderData.prefill,
      notes: {
        receiptId: orderData.receiptId,
      },
      theme: {
        color: '#14161c',
      },
      handler: function (response) {
        verifyAndRedirect({
          razorpay_order_id: response.razorpay_order_id,
          razorpay_payment_id: response.razorpay_payment_id,
          razorpay_signature: response.razorpay_signature,
        });
      },
      modal: {
        ondismiss: function () {
          setSubmitting(false);
        },
      },
    });

    rzp.on('payment.failed', function (response) {
      setSubmitting(false);
      const reason = response?.error?.description || 'Payment failed or was cancelled.';
      showAlert(`${reason} No access was granted. You can safely try again.`);
    });

    rzp.open();
  }

  function openDemoModal(orderData) {
    hideOverlay();
    state.pendingDemoOrder = orderData;
    document.getElementById('demoOrderId').textContent = orderData.orderId;
    document.getElementById('demoAmount').textContent = formatInr(orderData.amount);
    document.getElementById('demoModal').classList.add('is-open');
  }

  function closeDemoModal() {
    document.getElementById('demoModal').classList.remove('is-open');
    state.pendingDemoOrder = null;
    setSubmitting(false);
  }

  function setSubmitting(active) {
    state.submitting = active;
    const btn = document.getElementById('payBtn');
    btn.disabled = active;
    btn.textContent = active ? 'Processing…' : 'Confirm & Pay →';
  }

  async function handleCheckoutSubmit(event) {
    event.preventDefault();
    if (state.submitting) return;
    clearAlert();

    const { ok, payload } = validateClientForm();
    if (!ok) return;

    setSubmitting(true);
    showOverlay('Creating secure order…', 'Connecting to Razorpay payment gateway.');

    try {
      const res = await fetch('/api/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();

      if (!res.ok) {
        hideOverlay();
        setSubmitting(false);
        if (data.fieldErrors) {
          if (data.fieldErrors.name) setFieldError('errName', 'customerName', data.fieldErrors.name);
          if (data.fieldErrors.email) setFieldError('errEmail', 'customerEmail', data.fieldErrors.email);
          if (data.fieldErrors.phone) setFieldError('errPhone', 'customerPhone', data.fieldErrors.phone);
        }
        showAlert(data.error || 'Could not start checkout. Please try again.');
        return;
      }

      if (data.mode === 'demo') {
        openDemoModal(data);
        return;
      }

      openRazorpayModal(data);
    } catch {
      hideOverlay();
      setSubmitting(false);
      showAlert('Network error while creating your order. Please check your connection and try again.');
    }
  }

  async function init() {
    try {
      const res = await fetch('/api/catalog');
      if (!res.ok) throw new Error('Catalog unavailable');
      const catalog = await res.json();
      state.catalog = catalog;

      document.getElementById('payCreatorName').textContent = catalog.brand.name;
      document.getElementById('payCreatorSub').textContent = `${catalog.brand.handle} • ${catalog.brand.communityStat}`;
      document.getElementById('payAvatar').src = catalog.brand.avatarUrl;
      document.getElementById('payProductTitle').textContent = catalog.product.title;

      const quickList = document.getElementById('payQuickList');
      quickList.replaceChildren();
      (catalog.product.quickHighlights || []).forEach((item) => {
        const li = document.createElement('li');
        li.textContent = item;
        quickList.appendChild(li);
      });

      renderAddons(catalog.addons);
      renderModeBanner(catalog.payment);
      updateSummary();
    } catch {
      showAlert('Could not load product details. Please refresh the page.');
    }

    document.getElementById('checkoutForm').addEventListener('submit', handleCheckoutSubmit);

    // Demo modal controls
    document.getElementById('demoApproveBtn').addEventListener('click', () => {
      if (!state.pendingDemoOrder) return;
      const orderId = state.pendingDemoOrder.orderId;
      document.getElementById('demoModal').classList.remove('is-open');
      verifyAndRedirect({
        razorpay_order_id: orderId,
        razorpay_payment_id: `pay_demo_${Date.now()}`,
        razorpay_signature: 'demo_verified',
      });
    });

    document.getElementById('demoCancelBtn').addEventListener('click', closeDemoModal);
  }

  document.addEventListener('DOMContentLoaded', init);
})();
