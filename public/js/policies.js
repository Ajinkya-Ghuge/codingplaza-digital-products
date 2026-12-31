'use strict';

(function () {
  const ROUTE_MAP = {
    '/terms': 'terms',
    '/privacy': 'privacy',
    '/refund': 'refund',
    '/contact': 'contact',
  };

  function activateTab(tabName) {
    const valid = ['terms', 'privacy', 'refund', 'contact'].includes(tabName) ? tabName : 'terms';
    document.querySelectorAll('.policy-tab').forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.tab === valid);
    });
    ['terms', 'privacy', 'refund', 'contact'].forEach((name) => {
      document.getElementById(`policy-${name}`).classList.toggle('hidden', name !== valid);
    });
  }

  document.addEventListener('DOMContentLoaded', async () => {
    const initial = ROUTE_MAP[window.location.pathname] || 'terms';
    activateTab(initial);

    document.querySelectorAll('.policy-tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        activateTab(btn.dataset.tab);
      });
    });

    try {
      const res = await fetch('/api/catalog');
      if (!res.ok) return;
      const { brand } = await res.json();
      document.getElementById('contactBrand').textContent = `${brand.name} (${brand.handle})`;
      document.getElementById('contactEmail').textContent = brand.supportEmail;
      const instaEl = document.getElementById('contactInsta');
      instaEl.href = brand.instagramUrl;
      instaEl.textContent = `${brand.handle} ↗`;
    } catch {
      // Keep clean static defaults
    }
  });
})();
