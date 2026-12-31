'use strict';

(function () {
  function formatInr(paise) {
    const rupees = Number(paise || 0) / 100;
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: 'INR',
      maximumFractionDigits: rupees % 1 === 0 ? 0 : 2,
    }).format(rupees);
  }

  function showSection(id) {
    ['loadingState', 'vaultState', 'recoveryState'].forEach((sectionId) => {
      document.getElementById(sectionId).classList.toggle('hidden', sectionId !== id);
    });
  }

  function getTokenFromUrl() {
    const params = new URLSearchParams(window.location.search);
    return (params.get('token') || '').trim();
  }

  function renderVault(data, rawToken) {
    const { order, resources } = data;

    document.getElementById('buyerName').textContent = order.customerName;
    document.getElementById('receiptId').textContent = order.receiptId;
    document.getElementById('receiptOrderId').textContent = order.orderId;
    document.getElementById('receiptPaymentId').textContent = order.paymentId || 'Verified';
    document.getElementById('receiptEmail').textContent = order.customerEmail;
    document.getElementById('receiptAmount').textContent = formatInr(order.totalAmountPaise);
    document.getElementById('receiptDate').textContent = order.paidAt
      ? new Date(order.paidAt).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })
      : 'Confirmed';

    const modeBadge = document.getElementById('orderModeBadge');
    if (order.mode === 'demo') {
      modeBadge.textContent = 'DEMO ORDER UNLOCKED';
      modeBadge.className = 'pill pill--amber';
    } else if (order.mode === 'test') {
      modeBadge.textContent = 'TEST ORDER UNLOCKED';
      modeBadge.className = 'pill pill--amber';
    } else {
      modeBadge.textContent = 'PAYMENT CONFIRMED';
      modeBadge.className = 'pill pill--emerald';
    }

    const privateUrl = rawToken
      ? `${window.location.origin}/access?token=${encodeURIComponent(rawToken)}`
      : window.location.href;
    document.getElementById('privateLinkInput').value = privateUrl;

    const list = document.getElementById('resourceList');
    list.replaceChildren();

    (resources || []).forEach((res) => {
      const card = document.createElement('div');
      card.className = res.isBonus ? 'resource-card resource-card--bonus' : 'resource-card';

      const info = document.createElement('div');
      info.className = 'resource-info';

      const meta = document.createElement('div');
      meta.className = 'resource-meta';

      const badge = document.createElement('span');
      badge.className = res.isBonus ? 'pill pill--emerald' : 'module-num';
      badge.textContent = res.isBonus ? 'BONUS ADD-ON' : `MODULE ${res.moduleNumber}`;
      meta.appendChild(badge);

      const fmt = document.createElement('span');
      fmt.className = 'module-format';
      fmt.textContent = res.format;
      meta.appendChild(fmt);

      const title = document.createElement('h3');
      title.className = 'resource-title';
      title.textContent = res.title;

      const desc = document.createElement('p');
      desc.className = 'resource-desc';
      desc.textContent = res.description;

      info.appendChild(meta);
      info.appendChild(title);
      info.appendChild(desc);

      const btn = document.createElement('a');
      btn.href = res.downloadUrl;
      btn.className = res.isBonus
        ? 'btn btn--emerald resource-btn'
        : 'btn btn--primary resource-btn';
      btn.textContent = res.type === 'external' ? 'Open Resource ↗' : 'Download ↓';
      if (res.type === 'external') {
        btn.target = '_blank';
        btn.rel = 'noopener noreferrer';
      }

      card.appendChild(info);
      card.appendChild(btn);
      list.appendChild(card);
    });

    showSection('vaultState');
  }

  async function loadVault(token) {
    const query = token ? `?token=${encodeURIComponent(token)}` : '';
    try {
      const res = await fetch(`/api/access${query}`, { credentials: 'same-origin' });
      if (!res.ok) {
        showSection('recoveryState');
        return;
      }
      const data = await res.json();
      renderVault(data, token);
    } catch {
      showSection('recoveryState');
    }
  }

  async function handleRecovery(event) {
    event.preventDefault();
    const alertEl = document.getElementById('recoveryAlert');
    alertEl.classList.add('hidden');

    const email = document.getElementById('recoverEmail').value.trim();
    const referenceId = document.getElementById('recoverRef').value.trim();
    const btn = document.getElementById('recoverBtn');

    if (!email || !referenceId) {
      alertEl.textContent = 'Please enter both your email and Razorpay Payment ID / Order ID.';
      alertEl.classList.remove('hidden');
      return;
    }

    btn.disabled = true;
    btn.textContent = 'Checking order…';

    try {
      const res = await fetch('/api/access/recover', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, referenceId }),
      });
      const data = await res.json();
      if (!res.ok || !data.recovered) {
        alertEl.textContent = data.error || 'No matching paid order found.';
        alertEl.classList.remove('hidden');
        btn.disabled = false;
        btn.textContent = 'Unlock My Resources';
        return;
      }
      window.location.href = data.redirectUrl;
    } catch {
      alertEl.textContent = 'Network error. Please try again.';
      alertEl.classList.remove('hidden');
      btn.disabled = false;
      btn.textContent = 'Unlock My Resources';
    }
  }

  document.addEventListener('DOMContentLoaded', () => {
    const urlToken = getTokenFromUrl();
    if (window.location.pathname === '/recover' && !urlToken) {
      showSection('recoveryState');
    } else {
      loadVault(urlToken);
    }

    document.getElementById('recoveryForm').addEventListener('submit', handleRecovery);

    document.getElementById('copyLinkBtn').addEventListener('click', async () => {
      const input = document.getElementById('privateLinkInput');
      const feedback = document.getElementById('copyFeedback');
      try {
        await navigator.clipboard.writeText(input.value);
        feedback.textContent = 'Copied private link to clipboard!';
      } catch {
        input.select();
        document.execCommand('copy');
        feedback.textContent = 'Copied private link!';
      }
      setTimeout(() => {
        feedback.textContent = '';
      }, 3000);
    });

    document.getElementById('printReceiptBtn').addEventListener('click', () => {
      window.print();
    });
  });
})();
