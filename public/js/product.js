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

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function makeCheckIcon() {
    const wrap = el('span', 'check-icon');
    wrap.innerHTML =
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12 5 5L20 7"/></svg>';
    return wrap;
  }

  async function init() {
    const yearEl = document.getElementById('yearNow');
    if (yearEl) yearEl.textContent = String(new Date().getFullYear());

    try {
      const res = await fetch('/api/catalog');
      if (!res.ok) return;
      const { brand, product } = await res.json();

      document.title = `${product.title} — ${brand.name}`;
      document.getElementById('topbarBrandName').textContent = brand.name;
      document.getElementById('creatorName').textContent = brand.name;
      document.getElementById('creatorHandlePill').textContent = `${brand.handle} ↗`;
      document.getElementById('creatorInstaLink').href = brand.instagramUrl;
      document.getElementById('creatorHandlePill').href = brand.instagramUrl;
      document.getElementById('creatorAvatar').src = brand.avatarUrl;
      document.getElementById('communityStat').textContent = brand.communityStat;
      document.getElementById('creatorTagline').textContent = brand.tagline;

      document.getElementById('productTitle').textContent = product.title;
      document.getElementById('productSubtitle').textContent = product.subtitle;
      document.getElementById('heroHeadline').textContent = product.heroHeadline;
      document.getElementById('heroSummary').textContent = product.heroSummary;

      // Badges
      const badgesEl = document.getElementById('heroBadges');
      badgesEl.replaceChildren();
      badgesEl.appendChild(el('span', 'pill pill--white', product.category));
      (product.badges || []).forEach((label, idx) => {
        badgesEl.appendChild(el('span', idx === 0 ? 'pill pill--lime' : 'pill pill--white', label));
      });

      // Meta highlights
      const metaBar = document.getElementById('metaBar');
      metaBar.replaceChildren();
      (product.metaHighlights || []).forEach((item) => {
        const cell = el('div', 'meta-cell');
        cell.appendChild(el('span', 'meta-label', item.label));
        cell.appendChild(el('span', 'meta-value', item.value));
        metaBar.appendChild(cell);
      });

      // Quick Highlights checklist
      const quickList = document.getElementById('quickHighlights');
      quickList.replaceChildren();
      (product.quickHighlights || []).forEach((point) => {
        const li = document.createElement('li');
        li.appendChild(makeCheckIcon());
        li.appendChild(el('span', '', point));
        quickList.appendChild(li);
      });

      // Target companies chips
      const companiesEl = document.getElementById('targetCompanies');
      companiesEl.replaceChildren();
      (product.targetCompanies || []).forEach((company) => {
        companiesEl.appendChild(el('span', 'company-chip', company));
      });

      // Structured Modules
      const moduleList = document.getElementById('moduleList');
      moduleList.replaceChildren();
      (product.modules || []).forEach((mod) => {
        const card = el('article', 'module-card');

        const top = el('div', 'module-top');
        top.appendChild(el('span', 'module-num', `MODULE ${mod.number}`));
        top.appendChild(el('span', 'module-format', `${mod.tag} • ${mod.format}`));
        card.appendChild(top);

        card.appendChild(el('h3', 'module-title', mod.title));
        card.appendChild(el('p', 'module-desc', mod.description));

        const tagsWrap = el('div', 'module-tags');
        (mod.items || []).forEach((tagText) => {
          tagsWrap.appendChild(el('span', 'module-tag', tagText));
        });
        card.appendChild(tagsWrap);

        moduleList.appendChild(card);
      });

      // Audience
      const audienceGrid = document.getElementById('audienceGrid');
      audienceGrid.replaceChildren();
      (product.audience || []).forEach((item) => {
        const card = el('div', 'audience-card');
        card.appendChild(el('h3', 'audience-title', item.title));
        card.appendChild(el('p', 'audience-desc', item.description));
        audienceGrid.appendChild(card);
      });

      // Trust Pillars
      const trustGrid = document.getElementById('trustGrid');
      trustGrid.replaceChildren();
      (product.trustPillars || []).forEach((item) => {
        const stat = el('div', 'trust-stat');
        stat.appendChild(el('div', 'trust-stat-value', item.value));
        stat.appendChild(el('div', 'trust-stat-label', item.label));
        trustGrid.appendChild(stat);
      });

      // FAQs
      const faqList = document.getElementById('faqList');
      faqList.replaceChildren();
      (product.faqs || []).forEach((faq, idx) => {
        const details = el('details', 'faq-item');
        if (idx === 0) details.open = true;
        details.appendChild(el('summary', '', faq.question));
        details.appendChild(el('div', 'faq-answer', faq.answer));
        faqList.appendChild(details);
      });

      // Sticky CTA pricing
      document.getElementById('stickyPrice').textContent = formatInr(product.priceInPaise);
      const compareEl = document.getElementById('stickyCompare');
      if (product.compareAtPriceInPaise && product.compareAtPriceInPaise > product.priceInPaise) {
        compareEl.textContent = formatInr(product.compareAtPriceInPaise);
        compareEl.classList.remove('hidden');
        const discountPct = Math.round(
          ((product.compareAtPriceInPaise - product.priceInPaise) / product.compareAtPriceInPaise) * 100
        );
        document.getElementById('stickyNote').textContent = `Save ${discountPct}% • Instant access`;
      } else {
        compareEl.classList.add('hidden');
      }
    } catch (err) {
      console.error('Failed to load catalog:', err);
    }
  }

  document.addEventListener('DOMContentLoaded', init);
})();
