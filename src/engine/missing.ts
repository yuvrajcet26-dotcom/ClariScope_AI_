import type { IndustrySuggestion, Item, ProjectType } from '../types/brief';
import { buildDomainMissingItems, buildDomainSuggestions, type AppDomain } from './domainIntelligence';

export function detectProjectType(text: string): ProjectType {
  const lower = text.toLowerCase();
  if (
    /\b(?:mobile\s+app|ios\s+app|android\s+app|iphone\s+app|ios\s+and\s+android|react\s+native|flutter)\b/.test(
      lower,
    )
  ) {
    return 'mobile_app';
  }
  if (
    /\b(?:website|web\s*site|web\s*app|landing\s+page|webpage|e-?commerce|shopify|wordpress|portal|platform|dashboard|app)\b/.test(
      lower,
    )
  ) {
    return 'website';
  }
  return 'other';
}

export function detectMissingDecisions(
  text: string,
  confirmedItems: Item[],
  projectType: ProjectType,
  domain: AppDomain = 'general',
): Item[] {
  const lower = text.toLowerCase();
  const missing: Item[] = [];

  const hasCategory = (cat: Item['category']) =>
    confirmedItems.some((i) => i.category === cat && i.status === 'confirmed');

  const hasFeature = confirmedItems.some((i) => i.kind === 'feature' || i.category === 'features');
  const hasDate = confirmedItems.some((i) => i.kind === 'date' || i.category === 'timeline');
  const hasBudget =
    hasCategory('budget') ||
    confirmedItems.some(
      (i) => i.kind === 'constraint' && i.label.toLowerCase().startsWith('budget'),
    );

  const hasContentOwner =
    hasCategory('content_assets') ||
    confirmedItems.some(
      (i) =>
        i.kind === 'responsibility' &&
        /\b(?:provide|send|supply|write|photos?|images?|copy|text|content|assets?|menu)\b/i.test(
          i.quote ?? '',
        ),
    ) ||
    /\b(?:copywriting|we have content|content ready|assets ready)\b/.test(lower);

  const hasPagesOrScreens =
    hasCategory('pages_screens') ||
    /\b(?:\d+\s*(?:\+\s*)?|one|two|three|four|five|six|seven|eight|nine|ten|single|multi)[-\s]+(?:pages?|screens?|views?|tabs?)\b/.test(
      lower,
    );

  const hasDefinitionOfDone =
    hasCategory('definition_of_done') ||
    /\b(?:definition of done|acceptance criteria|sign[- ]?off|qa tested|lighthouse|deployed to|app store submission|launched on)\b/.test(
      lower,
    );

  const hasHostingOrPlatform =
    hasCategory('hosting_deployment') ||
    (projectType === 'mobile_app'
      ? /\b(?:app store|play store|testflight|apk|ipa)\b/.test(lower)
      : /\b(?:hosting|domain|vercel|netlify|cloudflare|aws|godaddy|wordpress\.com|shopify)\b/.test(
          lower,
        ));

  const hasAudience =
    hasCategory('target_audience') ||
    /\b(?:target audience|customers are|built for|aimed at|b2b|b2c|patients|students|shoppers|small business)\b/.test(
      lower,
    );

  if (!hasPagesOrScreens) {
    missing.push({
      id: 'missing-pages',
      kind: 'decision',
      category: 'pages_screens',
      label:
        projectType === 'mobile_app'
          ? 'Number of screens: To be confirmed'
          : 'Number of pages: To be confirmed',
      status: 'missing',
      quote: null,
      start: null,
      end: null,
      source: 'request',
      priority: 'must_ask_first',
      needsClarification: true,
      reason:
        projectType === 'mobile_app'
          ? 'No screen count or navigation structure is specified.'
          : 'No page count or sitemap is specified.',
      options: ['1–3 pages', '4–7 pages', '8 or more', 'Not decided yet'],
    });
  }

  if (!hasFeature) {
    missing.push({
      id: 'missing-features',
      kind: 'decision',
      category: 'features',
      label: 'Required features: To be confirmed',
      status: 'missing',
      quote: null,
      start: null,
      end: null,
      source: 'request',
      priority: 'must_ask_first',
      needsClarification: true,
      reason: 'No specific features (e.g., contact form, booking, login, payments) were named.',
      options: [
        'Browse information only',
        'Submit enquiries through a contact form',
        'Book appointments',
        'Register and log in',
        'Make online payments',
      ],
    });
  }

  if (!hasContentOwner) {
    missing.push({
      id: 'missing-content-provider',
      kind: 'decision',
      category: 'content_assets',
      label: 'Content provider (copy & images): To be confirmed',
      status: 'missing',
      quote: null,
      start: null,
      end: null,
      source: 'request',
      priority: 'ask_this_week',
      needsClarification: true,
      reason: 'Text does not say who supplies copy, images, and brand assets.',
      options: ['Client provides all content', 'We write copy & source stock photos', 'Shared / mixed', 'Not decided yet'],
    });
  }

  if (!hasDate) {
    missing.push({
      id: 'missing-deadline',
      kind: 'decision',
      category: 'timeline',
      label: 'Target deadline: To be confirmed',
      status: 'missing',
      quote: null,
      start: null,
      end: null,
      source: 'request',
      priority: 'must_ask_first',
      needsClarification: true,
      reason: 'No concrete launch date or timeframe (e.g., exact date or week count) is given.',
      options: ['Within 2–3 days', 'Within one week', 'Within two weeks', 'Within one month', 'A specific date', 'Not decided yet'],
    });
  }

  if (!hasBudget) {
    missing.push({
      id: 'missing-budget',
      kind: 'decision',
      category: 'budget',
      label: 'Budget: To be confirmed',
      status: 'missing',
      quote: null,
      start: null,
      end: null,
      source: 'request',
      priority: 'must_ask_first',
      needsClarification: true,
      reason: 'No budget ceiling or price range was stated.',
      options: ['Under $1,000', '$1,000–$3,000', '$3,000–$10,000', '$10,000+', 'Not decided yet'],
    });
  }

  if (!hasDefinitionOfDone) {
    missing.push({
      id: 'missing-dod',
      kind: 'decision',
      category: 'definition_of_done',
      label: 'Definition of done: To be confirmed',
      status: 'missing',
      quote: null,
      start: null,
      end: null,
      source: 'request',
      priority: 'can_decide_later',
      needsClarification: true,
      reason: 'No sign-off criteria, handoff deliverable, or launch milestone is defined.',
      options: ['Deployed live + mobile tested', 'Design + source code handoff', 'Client sign-off on staging link', 'Not decided yet'],
    });
  }

  if (!hasHostingOrPlatform && projectType !== 'other') {
    missing.push({
      id: 'missing-hosting',
      kind: 'decision',
      category: 'hosting_deployment',
      label:
        projectType === 'mobile_app'
          ? 'App store release ownership: To be confirmed'
          : 'Hosting & domain ownership: To be confirmed',
      status: 'missing',
      quote: null,
      start: null,
      end: null,
      source: 'request',
      priority: 'can_decide_later',
      needsClarification: true,
      reason:
        projectType === 'mobile_app'
          ? 'Apple/Google developer account ownership is not mentioned.'
          : 'Domain registration and hosting setup ownership are not mentioned.',
      options: ['Client already owns domain & hosting', 'Set up new domain & hosting', 'Deploy on static host (Vercel/Netlify)', 'Not decided yet'],
    });
  }

  if (!hasAudience) {
    missing.push({
      id: 'missing-audience',
      kind: 'decision',
      category: 'target_audience',
      label: 'Target audience: To be confirmed',
      status: 'missing',
      quote: null,
      start: null,
      end: null,
      source: 'request',
      priority: 'ask_this_week',
      needsClarification: true,
      reason: 'Intended users or customer segment are not described.',
    });
  }

  // Domain-specific missing items (e.g., Medical vs Engineering vs Education vs Finance)
  if (domain !== 'general') {
    const domainItems = buildDomainMissingItems(domain, text);
    missing.unshift(...domainItems);
  }

  return missing;
}

export function buildIndustrySuggestions(
  projectType: ProjectType,
  confirmedItems: Item[],
  domain: AppDomain = 'general',
): IndustrySuggestion[] {
  const suggestions: IndustrySuggestion[] = [
    {
      id: 'sug-responsive',
      category: 'technical',
      title: 'Mobile-responsive layout & cross-browser check',
      rationale: 'Standard industry baseline (not confirmed by client unless explicitly stated).',
    },
    {
      id: 'sug-seo',
      category: 'technical',
      title: 'Basic on-page SEO metadata & social preview tags',
      rationale: 'Recommended practice for discoverability; confirm if included in scope.',
    },
    {
      id: 'sug-ssl',
      category: 'hosting_deployment',
      title: 'HTTPS / SSL certificate and basic spam protection on forms',
      rationale: 'Recommended baseline security practice; separate from client-stated scope.',
    },
  ];

  const hasPayments = confirmedItems.some((i) => /payment|checkout|cart/i.test(i.label));
  if (hasPayments) {
    suggestions.push({
      id: 'sug-pci',
      category: 'technical',
      title: 'Use hosted checkout (e.g., Stripe/Razorpay) to avoid PCI storage scope',
      rationale: 'Best-practice suggestion when online payments are requested.',
    });
  }

  if (projectType === 'mobile_app') {
    suggestions.push({
      id: 'sug-stores',
      category: 'hosting_deployment',
      title: 'App Store / Play Store review buffer (3–7 days)',
      rationale: 'Store approval timelines affect launch dates even after dev completion.',
    });
  }

  return [...buildDomainSuggestions(domain, projectType), ...suggestions];
}
