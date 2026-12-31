'use strict';

/**
 * Single source of truth for CodingPlaza product data, pricing, and protected resources.
 *
 * SECURITY NOTE:
 * - Prices here are authoritative (in INR paise: 100 paise = ₹1).
 * - Never expose `resources` (file paths or external URLs) via public API routes.
 *   They are only sent to verified paid orders through `/api/access/:token`.
 */

const BRAND = {
  name: 'CodingPlaza',
  handle: '@codingplaza1',
  instagramUrl: process.env.SUPPORT_INSTAGRAM || 'https://instagram.com/codingplaza1',
  tagline: 'Your Plaza for Tech & Career Growth',
  bio: 'AI | Tech Tools | Latest Updates • Jobs | Internships | DSA | Placements',
  communityStat: '22.8K+ followers',
  postsStat: '144+ posts',
  avatarUrl: '/assets/codingplaza-avatar.svg',
  verified: true,
  supportEmail: process.env.SUPPORT_EMAIL || 'ajinkyabusiness95@gmail.com',
  legalName: process.env.MERCHANT_LEGAL_NAME || 'Ajinkya Ghuge (CodingPlaza)',
};

const PRODUCT = {
  id: 'faang-data-analyst-kit',
  slug: 'faang-data-analyst-kit',
  category: 'Digital Product',
  title: 'FAANG Data Analyst Interview Prep Kit',
  subtitle:
    'A structured, no-fluff preparation bundle with SQL & Python interview banks, real FAANG-style case studies, ATS resume templates, and a 30-day roadmap.',
  heroHeadline: 'Crack Data Analyst Interviews at FAANG & Top Product Companies',
  heroSummary:
    'Everything you actually need for Data Analyst, Business Analyst, and Analytics Engineer interviews — organized cleanly so you stop wasting weeks jumping across random playlists.',
  badges: ['Best Value', 'Updated 2026', 'Instant Access'],
  priceInPaise: 29900, // ₹299 (all taxes inclusive)
  compareAtPriceInPaise: 149900, // ₹1,499 crossed-out launch reference
  currency: 'INR',
  metaHighlights: [
    { label: 'Format', value: 'Digital Kit' },
    { label: 'Delivery', value: 'Instant Access' },
    { label: 'Updates', value: 'Lifetime' },
  ],
  quickHighlights: [
    'Includes the official CodingPlaza "AI ke Zamane ka Fresher Roadmap" PDF (with clickable playlist & course links)',
    '700+ curated interview questions across SQL, Python, Excel, Stats & Product Sense',
    'FAANG-style case studies covering funnels, retention, A/B testing & KPI debugging',
    'ATS-friendly Data Analyst resume templates + portfolio project blueprints',
    '30-day structured study plan tailored for Google, Amazon, Meta, Microsoft & Deloitte',
    'Bonus AI workflows & prompts to run realistic mock interviews faster',
  ],
  modules: [
    {
      number: '01',
      title: 'SQL Interview Question Bank',
      tag: 'Core',
      format: 'Structured Guide',
      description:
        'High-frequency interview patterns covering joins, CTEs, window functions, cohorts, rolling averages, and query optimization with clean solution walkthroughs.',
      items: ['Easy → Hard progression', 'Edge-case traps highlighted', 'PostgreSQL / MySQL notes'],
    },
    {
      number: '02',
      title: 'FAANG Case Study & Product Sense Playbook',
      tag: 'FAANG Focus',
      format: 'Frameworks + Examples',
      description:
        'Step-by-step frameworks for metric drop investigations, A/B test readouts, north-star metrics, and business stakeholder questions asked in final rounds.',
      items: ['Metric drop RCA template', 'Experimentation checklist', 'Business framing scripts'],
    },
    {
      number: '03',
      title: 'Python, Pandas & Statistics Cheatsheet',
      tag: 'Quick Revision',
      format: 'Revision Sheet',
      description:
        'One-stop revision guide for groupby/merge transforms, handling nulls, distributions, p-values, confidence intervals, and hypothesis testing without textbook bloat.',
      items: ['Top 40 Pandas patterns', 'Stats formulas made visual', 'Common viva follow-ups'],
    },
    {
      number: '04',
      title: 'ATS Resume & Portfolio Blueprint',
      tag: 'Job Ready',
      format: 'Templates',
      description:
        'Impact-driven bullet formulas, 3 end-to-end portfolio project ideas that stand out to recruiters, and proven LinkedIn / referral DM templates.',
      items: ['Quantified bullet bank', 'GitHub README layout', 'Cold outreach templates'],
    },
    {
      number: '05',
      title: '30-Day Interview Prep Roadmap',
      tag: 'Action Plan',
      format: 'Daily Schedule',
      description:
        'A realistic daily checklist designed for busy students and working professionals preparing for Google, Amazon, Meta, Microsoft, Deloitte, and top startups.',
      items: ['Week-by-week milestones', 'Revision checkpoints', 'Interview-day checklist'],
    },
    {
      number: '06',
      title: 'Bonus: AI Tools & Mock Interview Prompts',
      tag: 'Bonus',
      format: 'Prompt Pack',
      description:
        'Copy-paste prompt templates to turn AI into a strict FAANG interviewer, review SQL queries, critique resume bullets, and speed up project documentation.',
      items: ['SQL grill prompts', 'Case study simulator', 'Resume ATS reviewer'],
    },
  ],
  audience: [
    {
      title: 'Students & Freshers',
      description: 'Preparing for campus placements, internships, or off-campus analyst roles.',
    },
    {
      title: 'Career Switchers',
      description: 'Moving into Data or Business Analytics from non-CS, ops, or finance backgrounds.',
    },
    {
      title: 'Working Analysts',
      description: 'Targeting FAANG, MAANG, Big 4 (Deloitte, EY, PwC), or high-growth product startups.',
    },
    {
      title: 'Last-Minute Revisers',
      description: 'Need structured cheatsheets and high-yield patterns before an interview this week.',
    },
  ],
  trustPillars: [
    { value: '22.8K+', label: 'Instagram Learners' },
    { value: '144+', label: 'Free Tech Posts Shared' },
    { value: 'eKYC', label: 'Razorpay Verified' },
    { value: '100%', label: 'One-Time Payment' },
  ],
  targetCompanies: ['Google', 'Amazon', 'Meta', 'Microsoft', 'Apple', 'Netflix', 'Deloitte', 'Flipkart', 'Swiggy'],
  faqs: [
    {
      question: 'How do I receive the kit after paying?',
      answer:
        'Right after your Razorpay payment succeeds, you are automatically redirected to your private CodingPlaza Access Vault where you can download every module immediately. You also get a bookmarkable access link and receipt.',
    },
    {
      question: 'What payment methods are supported?',
      answer:
        'All major Indian payment methods via Razorpay: UPI (Google Pay, PhonePe, Paytm, BHIM), Debit/Credit Cards, Netbanking, and supported Wallets.',
    },
    {
      question: 'Is this a subscription or a one-time payment?',
      answer:
        'Strictly a one-time payment with no hidden fees or auto-renewal. You get lifetime access to the kit and future updates in your vault.',
    },
    {
      question: 'What if money is deducted and I close the tab before seeing the resources?',
      answer:
        'No worries. Our backend records your Razorpay order and verifies payment webhooks independently. Use the "Recover Access" tab on the access page with your email and Razorpay Payment ID (or Order ID) to unlock your vault instantly.',
    },
    {
      question: 'Is this suitable for beginners or only experienced analysts?',
      answer:
        'It starts from clear fundamentals and progresses cleanly into FAANG-level SQL, case studies, and experimentation questions — so both freshers and working analysts can follow it comfortably.',
    },
    {
      question: 'What is the refund policy?',
      answer:
        'Because this is an instant-download digital product, completed orders are generally non-refundable once accessed. However, if you face duplicate charges or a technical access issue, reach out within 7 days and we will resolve or refund it promptly.',
    },
  ],
};

// Optional add-on bump shown on `/pay` (unchecked by default)
const ADDONS = [
  {
    id: 'faang-sql-mock-pack',
    title: 'Add FAANG SQL Mock Interview Pack',
    subtitle: '50 timed SQL drill prompts + interview scoring rubric & approach notes.',
    priceInPaise: 9900, // ₹99
    badge: 'Recommended',
  },
];

// Protected resources — NEVER sent to public endpoints.
// `type: 'file'` serves securely from `protected-resources/` (path-traversal guarded).
// To link a private PDF/Notion/Drive URL later, switch an entry to:
//   { id: '...', type: 'external', url: 'https://...', title: '...', ... }
const RESOURCES = [
  {
    id: 'mod-00-fresher-roadmap-pdf',
    addonId: null,
    moduleNumber: 'PDF',
    title: 'AI ke Zamane ka Fresher Roadmap (Official PDF)',
    description:
      'Complete 3-page CodingPlaza roadmap with clickable links (DSA, Core CS, SQL 50, AI/ML, Full-Stack Projects & 8-Week Plan).',
    format: 'PDF • 3 Pages',
    type: 'file',
    fileName: 'ai-ke-zamane-ka-fresher-roadmap.pdf',
    downloadName: 'CodingPlaza-AI-ke-Zamane-ka-Fresher-Roadmap.pdf',
  },
  {
    id: 'mod-01-sql-bank',
    addonId: null,
    moduleNumber: '01',
    title: 'SQL Interview Question Bank',
    description: 'Joins, CTEs, window functions, cohort retention, and query optimization patterns.',
    format: 'Markdown Guide',
    type: 'file',
    fileName: '01-sql-interview-bank.md',
    downloadName: 'CodingPlaza-01-SQL-Interview-Bank.md',
  },
  {
    id: 'mod-02-case-studies',
    addonId: null,
    moduleNumber: '02',
    title: 'FAANG Case Study & Product Sense Playbook',
    description: 'Metric drop RCA, A/B testing readouts, funnel diagnostics & stakeholder framing.',
    format: 'Playbook',
    type: 'file',
    fileName: '02-faang-case-studies.md',
    downloadName: 'CodingPlaza-02-FAANG-Case-Studies.md',
  },
  {
    id: 'mod-03-python-stats',
    addonId: null,
    moduleNumber: '03',
    title: 'Python, Pandas & Statistics Cheatsheet',
    description: 'Essential Pandas transforms, distributions, hypothesis tests, and quick interview formulas.',
    format: 'Cheatsheet',
    type: 'file',
    fileName: '03-python-pandas-cheatsheet.md',
    downloadName: 'CodingPlaza-03-Python-Pandas-Stats-Cheatsheet.md',
  },
  {
    id: 'mod-04-resume-portfolio',
    addonId: null,
    moduleNumber: '04',
    title: 'ATS Resume & Portfolio Blueprint',
    description: 'Impact bullet formulas, 3 portfolio project blueprints & referral outreach templates.',
    format: 'Templates',
    type: 'file',
    fileName: '04-resume-portfolio-blueprint.md',
    downloadName: 'CodingPlaza-04-Resume-Portfolio-Blueprint.md',
  },
  {
    id: 'mod-05-roadmap',
    addonId: null,
    moduleNumber: '05',
    title: '30-Day Interview Prep Roadmap',
    description: 'Week-by-week plan covering core skills, mock practice & final-week revision.',
    format: 'Roadmap',
    type: 'file',
    fileName: '05-30-day-prep-roadmap.md',
    downloadName: 'CodingPlaza-05-30-Day-Prep-Roadmap.md',
  },
  {
    id: 'mod-06-ai-prompts',
    addonId: null,
    moduleNumber: '06',
    title: 'Bonus: AI Tools & Mock Interview Prompts',
    description: 'Structured prompts for SQL drills, case simulations & ATS resume reviews.',
    format: 'Prompt Pack',
    type: 'file',
    fileName: '06-ai-tools-prompts.md',
    downloadName: 'CodingPlaza-06-AI-Mock-Interview-Prompts.md',
  },
  {
    id: 'addon-sql-mock-pack',
    addonId: 'faang-sql-mock-pack',
    moduleNumber: 'BONUS',
    title: 'FAANG SQL Mock Interview Pack',
    description: 'Timed SQL interview simulation drills with rubric & optimal approach checklist.',
    format: 'Mock Pack',
    type: 'file',
    fileName: 'bonus-sql-mock-pack.md',
    downloadName: 'CodingPlaza-Bonus-FAANG-SQL-Mock-Pack.md',
  },
];

function getPublicCatalog() {
  return {
    brand: BRAND,
    product: PRODUCT,
    addons: ADDONS,
  };
}

/**
 * Authoritative server-side price calculation.
 * Ignores any price or total submitted by the client.
 */
function calculateOrderAmount(addonIds = []) {
  const validAddonMap = new Map(ADDONS.map((a) => [a.id, a]));
  const selectedAddons = [];
  const seen = new Set();

  if (Array.isArray(addonIds)) {
    for (const rawId of addonIds) {
      if (typeof rawId !== 'string') continue;
      const id = rawId.trim();
      if (seen.has(id)) continue;
      const addon = validAddonMap.get(id);
      if (addon) {
        seen.add(id);
        selectedAddons.push(addon);
      }
    }
  }

  const addonTotal = selectedAddons.reduce((sum, a) => sum + a.priceInPaise, 0);
  return {
    baseAmountPaise: PRODUCT.priceInPaise,
    addonAmountPaise: addonTotal,
    totalAmountPaise: PRODUCT.priceInPaise + addonTotal,
    currency: PRODUCT.currency,
    selectedAddonIds: selectedAddons.map((a) => a.id),
    selectedAddons: selectedAddons.map(({ id, title, priceInPaise }) => ({
      id,
      title,
      priceInPaise,
    })),
  };
}

function getUnlockedResources(addonIds = []) {
  const addonSet = new Set(Array.isArray(addonIds) ? addonIds : []);
  return RESOURCES.filter((res) => res.addonId === null || addonSet.has(res.addonId));
}

function findUnlockedResource(resourceId, addonIds = []) {
  return getUnlockedResources(addonIds).find((res) => res.id === resourceId) || null;
}

module.exports = {
  BRAND,
  PRODUCT,
  ADDONS,
  RESOURCES,
  getPublicCatalog,
  calculateOrderAmount,
  getUnlockedResources,
  findUnlockedResource,
};
