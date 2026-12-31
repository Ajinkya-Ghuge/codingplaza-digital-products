'use strict';

(function () {
  const ROUTE_MAP = {
    '/terms': 'terms',
    '/privacy': 'privacy',
    '/refund': 'refund',
    '/contact': 'contact',
  };

  function highlightTab(tabName, shouldScroll) {
    const valid = ['terms', 'privacy', 'refund', 'contact'].includes(tabName) ? tabName : 'terms';
    document.querySelectorAll('.policy-tab').forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.tab === valid);
    });
    if (shouldScroll) {
      const target = document.getElementById(`policy-${valid}`);
      if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  document.addEventListener('DOMContentLoaded', async () => {
    const initial = ROUTE_MAP[window.location.pathname];
    highlightTab(initial || 'terms', Boolean(initial));

    document.querySelectorAll('.policy-tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        highlightTab(btn.dataset.tab, true);
      });
    });

    try {
      const res = await fetch('/api/catalog');
      if (!res.ok) return;
      const { brand } = await res.json();
      document.getElementById('contactBrand').textContent = `${brand.legalName || brand.name} (${brand.handle})`;
      const emailEl = document.getElementById('contactEmail');
      emailEl.textContent = brand.supportEmail;
      emailEl.href = `mailto:${brand.supportEmail}`;
      const instaEl = document.getElementById('contactInsta');
      instaEl.href = brand.instagramUrl;
      instaEl.textContent = `${brand.handle} ↗`;
    } catch {
      // Keep clean static defaults
    }
  });
})();
