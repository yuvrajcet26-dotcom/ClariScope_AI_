import type { Item, ItemSource, QuestionTier, RequirementCategory } from '../types/brief';

export interface VagueTermRule {
  term: string;
  pattern: RegExp;
  labelPrefix: string;
  category: RequirementCategory;
  priority: QuestionTier;
  reason: string;
  readings: [string, string];
}

function inferCategory(term: string): { category: RequirementCategory; priority: QuestionTier } {
  const lower = term.toLowerCase();
  if (['quickly', 'fast', 'asap', 'soon', 'urgent'].includes(lower)) {
    return { category: 'timeline', priority: 'must_ask_first' };
  }
  if (['cheap', 'affordable', 'budget-friendly'].includes(lower)) {
    return { category: 'budget', priority: 'must_ask_first' };
  }
  if (['few pages', 'basic', 'simple', 'comprehensive', 'etc', 'something like'].includes(lower)) {
    return { category: 'pages_screens', priority: 'ask_this_week' };
  }
  if (['scalable', 'robust', 'secure', 'seamless', 'responsive', 'mobile-friendly', 'lightweight', 'optimize'].includes(lower)) {
    return { category: 'technical', priority: 'ask_this_week' };
  }
  if (['high-quality', 'polished'].includes(lower)) {
    return { category: 'definition_of_done', priority: 'can_decide_later' };
  }
  return { category: 'design_style', priority: 'ask_this_week' };
}

export const VAGUE_TERM_RULES: VagueTermRule[] = (
  [
  {
    term: 'modern',
    pattern: /\bmodern\b/gi,
    labelPrefix: 'Visual style',
    reason: 'Style and visual direction are undefined.',
    readings: ['Clean minimalist layout with generous whitespace', 'Bold interactive UI with motion and dark-mode styling'],
  },
  {
    term: 'quickly',
    pattern: /\bquickly\b/gi,
    labelPrefix: 'Delivery speed',
    reason: 'Deadline and scope expectations are undefined.',
    readings: ['1-page site delivered in 2 days', '10-page custom site delivered in 2 weeks'],
  },
  {
    term: 'fast',
    pattern: /\bfast\b/gi,
    labelPrefix: 'Speed expectation',
    reason: 'Could mean delivery timeline or runtime page-load performance.',
    readings: ['Launch within a few days', 'Sub-second page load / performance target'],
  },
  {
    term: 'asap',
    pattern: /\basap\b/gi,
    labelPrefix: 'Urgent timeline',
    reason: 'No exact launch date or milestone is specified.',
    readings: ['Hard launch this week', 'Start work immediately with a 3-4 week target'],
  },
  {
    term: 'soon',
    pattern: /\bsoon\b/gi,
    labelPrefix: 'Timeline',
    reason: 'Target delivery date is unspecified.',
    readings: ['Within 1-2 weeks', 'Within the current quarter'],
  },
  {
    term: 'simple',
    pattern: /\bsimple\b/gi,
    labelPrefix: 'Scope complexity',
    reason: 'Number of pages, flows, and custom features is undefined.',
    readings: ['Static 1-3 page brochure site', 'Full app with streamlined minimal UI'],
  },
  {
    term: 'clean',
    pattern: /\bclean\b/gi,
    labelPrefix: 'Design aesthetic',
    reason: 'Visual references, palette, and layout density are unstated.',
    readings: ['Typography-first white background design', 'Card-based dashboard with subtle borders'],
  },
  {
    term: 'user-friendly',
    pattern: /\buser[- ]friendly\b/gi,
    labelPrefix: 'Usability target',
    reason: 'Target audience and accessibility/UX criteria are not defined.',
    readings: ['Large-text guided flow for non-technical users', 'Keyboard-first power UI for repeat staff users'],
  },
  {
    term: 'intuitive',
    pattern: /\bintuitive\b/gi,
    labelPrefix: 'UX clarity',
    reason: 'No concrete user journeys or onboarding needs are specified.',
    readings: ['Zero-training self-serve customer flow', 'Standard SaaS navigation pattern with tooltips'],
  },
  {
    term: 'professional',
    pattern: /\bprofessional\b/gi,
    labelPrefix: 'Brand tone',
    reason: 'Industry tone and visual polish level are subjective.',
    readings: ['Corporate enterprise look with formal copy', 'Boutique studio look with custom photography'],
  },
  {
    term: 'sleek',
    pattern: /\bsleek\b/gi,
    labelPrefix: 'Aesthetic direction',
    reason: 'Visual style lacks concrete reference examples.',
    readings: ['High-contrast editorial layout', 'Apple-style product showcase with micro-interactions'],
  },
  {
    term: 'minimalist',
    pattern: /\bminimalist\b/gi,
    labelPrefix: 'Layout density',
    reason: 'Content volume and visual elements are undefined.',
    readings: ['Single-column text & hero image only', 'Full multi-section site with muted monochrome styling'],
  },
  {
    term: 'nice',
    pattern: /\bnice\b/gi,
    labelPrefix: 'Subjective quality',
    reason: 'Does not specify functional or visual acceptance criteria.',
    readings: ['Polished template customization', 'Bespoke brand design and custom illustrations'],
  },
  {
    term: 'cool',
    pattern: /\bcool\b/gi,
    labelPrefix: 'Subjective style',
    reason: 'Creative direction is open to wide interpretation.',
    readings: ['Playful animations and vibrant colors', 'Edgy dark theme with bold typography'],
  },
  {
    term: 'cheap',
    pattern: /\bcheap\b/gi,
    labelPrefix: 'Budget expectation',
    reason: 'Exact price ceiling and scope trade-offs are not stated.',
    readings: ['Under $500 using an off-the-shelf template', 'Lower cost via phased MVP delivery'],
  },
  {
    term: 'affordable',
    pattern: /\baffordable\b/gi,
    labelPrefix: 'Budget range',
    reason: 'No numeric budget band is provided.',
    readings: ['$500–$1,500 starter scope', '$2,000–$5,000 fixed-price milestone build'],
  },
  {
    term: 'budget-friendly',
    pattern: /\bbudget[- ]friendly\b/gi,
    labelPrefix: 'Budget cap',
    reason: 'Maximum spend and feature trade-offs are unstated.',
    readings: ['Minimal viable feature set only', 'No-code / template-backed build'],
  },
  {
    term: 'scalable',
    pattern: /\bscalable\b/gi,
    labelPrefix: 'Scale target',
    reason: 'Expected traffic, user count, and data growth are undefined.',
    readings: ['Supports 1,000+ monthly visitors reliably', 'Multi-region cloud architecture for 100k+ concurrent users'],
  },
  {
    term: 'robust',
    pattern: /\brobust\b/gi,
    labelPrefix: 'Reliability level',
    reason: 'Uptime, error handling, and test coverage expectations are unclear.',
    readings: ['Form validation and clean error states', 'Automated test suite, monitoring, and failover SLA'],
  },
  {
    term: 'flexible',
    pattern: /\bflexible\b/gi,
    labelPrefix: 'Extensibility',
    reason: 'Unclear what parts must be editable or configurable later.',
    readings: ['Client can edit text/images via CMS', 'Plugin-ready architecture for future integrations'],
  },
  {
    term: 'seamless',
    pattern: /\bseamless\b/gi,
    labelPrefix: 'Integration experience',
    reason: 'Integration boundaries and failure modes are unspecified.',
    readings: ['Single sign-on with smooth redirect flow', 'Real-time two-way API sync with existing CRM'],
  },
  {
    term: 'responsive',
    pattern: /\bresponsive\b/gi,
    labelPrefix: 'Device support',
    reason: 'Target breakpoints and mobile-specific features are unstated.',
    readings: ['Desktop layout adapts cleanly to mobile browsers', 'Mobile-first design with touch-specific workflows'],
  },
  {
    term: 'mobile-friendly',
    pattern: /\bmobile[- ]friendly\b/gi,
    labelPrefix: 'Mobile support',
    reason: 'Unclear if mobile web optimization or a dedicated mobile UI is needed.',
    readings: ['Readable stacked layout on phones', 'App-like mobile navigation and thumb-friendly controls'],
  },
  {
    term: 'lightweight',
    pattern: /\blightweight\b/gi,
    labelPrefix: 'Complexity / bundle size',
    reason: 'Unclear whether it refers to fewer features or technical footprint.',
    readings: ['Small scope with minimal features', 'Zero heavy frameworks and fast mobile load'],
  },
  {
    term: 'powerful',
    pattern: /\bpowerful\b/gi,
    labelPrefix: 'Capability depth',
    reason: 'Specific workflows and advanced features are not listed.',
    readings: ['Rich filtering, search, and exports', 'Full automation rules and role-based permissions'],
  },
  {
    term: 'comprehensive',
    pattern: /\bcomprehensive\b/gi,
    labelPrefix: 'Scope breadth',
    reason: 'Exact modules and content depth are unspecified.',
    readings: ['All core company pages + FAQ + contact', 'End-to-end platform covering admin, billing, and analytics'],
  },
  {
    term: 'basic',
    pattern: /\bbasic\b/gi,
    labelPrefix: 'Minimum scope',
    reason: 'Essential vs excluded features are not listed.',
    readings: ['Home, About, Contact pages only', 'Core MVP workflow without custom styling'],
  },
  {
    term: 'standard',
    pattern: /\bstandard\b/gi,
    labelPrefix: 'Baseline expectation',
    reason: 'Assumed industry conventions vary by client.',
    readings: ['Common 5-page marketing website structure', 'Includes login, password reset, and admin CRUD'],
  },
  {
    term: 'custom',
    pattern: /\bcustom\b/gi,
    labelPrefix: 'Customization level',
    reason: 'Unclear which parts need bespoke engineering vs templates.',
    readings: ['Custom brand colors and layout on a CMS', 'Built from scratch with bespoke backend logic'],
  },
  {
    term: 'interactive',
    pattern: /\binteractive\b/gi,
    labelPrefix: 'Interactivity',
    reason: 'Type of interaction (forms, calculators, 3D/animations) is unclear.',
    readings: ['Hover states and interactive contact/quote form', 'Live data visualizations or animated scroll story'],
  },
  {
    term: 'engaging',
    pattern: /\bengaging\b/gi,
    labelPrefix: 'Content & UX hook',
    reason: 'No concrete engagement features or metrics are specified.',
    readings: ['Clear call-to-action sections and testimonials', 'Interactive quiz, video embeds, or gamified flow'],
  },
  {
    term: 'high-quality',
    pattern: /\bhigh[- ]quality\b/gi,
    labelPrefix: 'Quality standard',
    reason: 'Definition of done and review benchmarks are missing.',
    readings: ['Pixel-accurate Figma match + Lighthouse 90+', 'Includes copywriting, custom photography, and QA'],
  },
  {
    term: 'polished',
    pattern: /\bpolished\b/gi,
    labelPrefix: 'Finish level',
    reason: 'Visual polish and micro-interaction expectations are unstated.',
    readings: ['Clean spacing, consistent typography, zero broken states', 'Custom motion, dark mode, and brand illustrations'],
  },
  {
    term: 'secure',
    pattern: /\bsecure\b/gi,
    labelPrefix: 'Security requirements',
    reason: 'Compliance standards, auth rules, and threat model are unstated.',
    readings: ['HTTPS + basic form spam protection', 'OAuth/2FA, RBAC, audit logs, and compliance review'],
  },
  {
    term: 'easy to use',
    pattern: /\beasy\s+to\s+use\b/gi,
    labelPrefix: 'Ease of use',
    reason: 'Specific user personas and onboarding constraints are missing.',
    readings: ['Single-screen workflow with clear labels', 'Guided wizard with inline help and templates'],
  },
  {
    term: 'easy to manage',
    pattern: /\beasy\s+to\s+manage\b/gi,
    labelPrefix: 'Content maintenance',
    reason: 'Unclear whether client needs a CMS, spreadsheet import, or dev handoff.',
    readings: ['Visual CMS editor for non-technical staff', 'Markdown/JSON config files edited by internal team'],
  },
  {
    term: 'good looking',
    pattern: /\bgood[- ]looking\b/gi,
    labelPrefix: 'Visual taste',
    reason: 'Aesthetic preferences and reference sites are missing.',
    readings: ['Clean modern SaaS template aesthetic', 'Editorial magazine-style typography and imagery'],
  },
  {
    term: 'few pages',
    pattern: /\b(?:a\s+)?few\s+pages\b/gi,
    labelPrefix: 'Page count',
    reason: 'Exact page list and content per page are not confirmed.',
    readings: ['3 pages (Home, Services, Contact)', '5-6 pages including Pricing, About, and Legal'],
  },
  {
    term: 'etc',
    pattern: /\betc\.?\b/gi,
    labelPrefix: 'Open-ended scope',
    reason: 'Implies unstated features or pages outside the written list.',
    readings: ['Only minor standard additions (FAQ, privacy policy)', 'Multiple unmentioned workflows requiring scoping'],
  },
  {
    term: 'something like',
    pattern: /\bsomething\s+like\b/gi,
    labelPrefix: 'Unbounded reference',
    reason: 'Reference comparison leaves exact scope and differences undefined.',
    readings: ['Visual inspiration only with small feature set', 'Feature-for-feature clone of the reference'],
  },
  {
    term: 'urgent',
    pattern: /\burgent(?:ly)?\b/gi,
    labelPrefix: 'Urgency',
    reason: 'Exact cutoff date and launch blockers are not stated.',
    readings: ['Must go live within 48-72 hours', 'Needs prioritized kickoff for a near-term campaign'],
  },
  {
    term: 'optimize',
    pattern: /\boptimi[sz]e[sd]?\b/gi,
    labelPrefix: 'Optimization goal',
    reason: 'Unclear whether optimization targets SEO, speed, or conversion rate.',
    readings: ['Technical SEO meta tags and Core Web Vitals', 'Conversion funnel redesign and A/B testing'],
  },
] as Array<Omit<VagueTermRule, 'category' | 'priority'>>
).map((rule) => ({
  ...rule,
  ...inferCategory(rule.term),
}));

export function detectVagueTerms(
  text: string,
  source: ItemSource = 'request',
): Item[] {
  const items: Item[] = [];
  let seq = 1;

  for (const rule of VAGUE_TERM_RULES) {
    const regex = new RegExp(rule.pattern.source, rule.pattern.flags);
    const match = regex.exec(text);
    if (match) {
      items.push({
        id: `${source}-vague-${seq++}`,
        kind: 'decision',
        category: rule.category,
        label: `${rule.labelPrefix}: "${match[0]}"`,
        status: 'unclear',
        quote: match[0],
        start: match.index,
        end: match.index + match[0].length,
        source,
        evidenceText: text,
        reason: rule.reason,
        priority: rule.priority,
        needsClarification: true,
        readings: rule.readings,
      });
    }
  }

  return items;
}
