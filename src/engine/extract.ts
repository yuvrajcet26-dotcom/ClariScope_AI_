import type { Item, ItemSource } from '../types/brief';

const TRAILING_MODIFIERS_RE =
  /\s+(?:quickly|fast|soon|asap|urgently|immediately|right away|please|and\s+make\s+it.*)$/i;

const CLAUSE_SPLIT_RE =
  /\s+(?:with|without|by|before|after|in\s+\d|within\s+\d|budget|for\s+[\$€£\d])/i;

interface FeaturePattern {
  label: string;
  regex: RegExp;
}

const FEATURE_PATTERNS: FeaturePattern[] = [
  { label: 'User login & accounts', regex: /\b(?:user\s+)?(?:login|log\s*in|sign\s*in|sign\s*up|register|registration|authentication|auth|accounts?)\b/i },
  { label: 'Online payments / checkout', regex: /\b(?:online\s+)?(?:payments?|checkout|stripe|paypal|razorpay|billing|subscriptions?)\b/i },
  { label: 'Shopping cart', regex: /\bshopping\s+cart\b/i },
  { label: 'Product listings / catalog', regex: /\b(?:product\s+listings?|product\s+catalog(?:ue)?|storefront)\b/i },
  { label: 'Booking / appointments', regex: /\b(?:booking(?:\s+form)?|appointments?|reservations?|calendar\s+scheduling)\b/i },
  { label: 'Online ordering', regex: /\bonline\s+ordering\b/i },
  { label: 'Blog / CMS', regex: /\b(?:blog|articles?|news\s+section|cms|content\s+management)\b/i },
  { label: 'Admin panel / dashboard', regex: /\b(?:admin\s*(?:panel|dashboard|portal)|back\s*office|management\s+dashboard)\b/i },
  { label: 'Search & filtering', regex: /\b(?:search(?:\s+bar)?|filtering|filters)\b/i },
  { label: 'Gallery / media showcase', regex: /\b(?:photo\s+)?gallery\b|\bshowcase\b/i },
  { label: 'Contact / enquiry form', regex: /\b(?:contact\s+form|enquiry\s+form|inquiry\s+form|lead\s+capture|newsletter)\b/i },
  { label: 'Analytics / reporting', regex: /\b(?:analytics|reporting|metrics\s+dashboard)\b/i },
  { label: 'Notifications / email alerts', regex: /\b(?:notifications?|push\s+alerts?|email\s+alerts?)\b/i },
  { label: 'Workout / activity tracking', regex: /\b(?:workout\s+tracking|activity\s+tracking|progress\s+tracking)\b/i },
  { label: 'Chat / messaging', regex: /\b(?:live\s+chat|chat|messaging)\b/i },
];

const MONTHS =
  'Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?';

const WRITTEN_NUMBERS =
  'one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|single|multi';

function cleanDeliverablePhrase(raw: string): string {
  let phrase = raw.trim();
  const splitIdx = phrase.search(CLAUSE_SPLIT_RE);
  if (splitIdx > 0) {
    phrase = phrase.slice(0, splitIdx).trim();
  }
  while (TRAILING_MODIFIERS_RE.test(phrase)) {
    phrase = phrase.replace(TRAILING_MODIFIERS_RE, '').trim();
  }
  return phrase.replace(/[,:;]+$/, '').trim();
}

function summarizeDeliverable(phrase: string): string {
  const lower = phrase.toLowerCase();
  if (/^(?:improve|redesign|revamp|fix|update|upgrade)\b/.test(lower)) {
    if (/\bmobile\s+app\b/.test(lower)) return 'Improve existing mobile app';
    return 'Improve existing website';
  }
  if (/\bmobile\s+app\b|\bios\b|\bandroid\b/.test(lower)) {
    return 'Mobile app is needed';
  }
  if (/\be-?commerce\b/.test(lower)) {
    return 'E-commerce website is needed';
  }
  if (/\bportfolio\b/.test(lower)) {
    return 'Portfolio website is needed';
  }
  if (/\bweb\s*app\b|\bsaas\b|\bplatform\b/.test(lower)) {
    return 'Web application is needed';
  }
  if (/\blanding\s+page\b/.test(lower)) {
    return 'Landing page is needed';
  }
  if (/\bwebsite\b|\bsite\b|\bwebpage\b|\bportal\b/.test(lower)) {
    return 'A website is needed';
  }
  if (/\bdashboard\b/.test(lower)) {
    return 'Dashboard is needed';
  }
  return `Deliverable: ${phrase}`;
}

export function extractConfirmedItems(
  text: string,
  source: ItemSource = 'request',
): Item[] {
  const items: Item[] = [];
  const seen = new Set<string>();
  let seq = 1;

  const pushItem = (partial: Omit<Item, 'id'>) => {
    const key = `${partial.kind}::${partial.label.toLowerCase()}::${(partial.quote ?? '').toLowerCase()}`;
    if (seen.has(key)) return;
    seen.add(key);
    items.push({ id: `${source}-ext-${seq++}`, ...partial });
  };

  // 1. Deliverables & improvement requests
  const deliverableRe =
    /\b(?:build|create|design|develop|make|launch|redesign|improve|revamp|fix|update|upgrade|need|want)\s+(?:a|an|the|my|our|us\s+a)?\s*([^.,;\n!?]{2,90})/gi;
  let match: RegExpExecArray | null;
  while ((match = deliverableRe.exec(text)) !== null) {
    const fullMatch = match[0];
    const cleaned = cleanDeliverablePhrase(fullMatch);
    if (cleaned.length < 4) continue;
    if (/^(?:need|want)\s+(?:it|this|that|to)$/i.test(cleaned)) continue;

    const start = match.index;
    const end = start + cleaned.length;
    const exactQuote = text.slice(start, end);
    pushItem({
      kind: 'deliverable',
      category: 'deliverables',
      label: summarizeDeliverable(cleaned),
      status: 'confirmed',
      quote: exactQuote,
      start,
      end,
      source,
      evidenceText: text,
      reason: 'Explicitly requested deliverable found in the text.',
      priority: 'must_ask_first',
      needsClarification: false,
    });
  }

  // 2. Pages / screens (numeric or written-out numbers)
  const pagesRe = new RegExp(
    `\\b(?:(?:\\d+(?:\\s*-\\s*\\d+|\\s*\\+)?|${WRITTEN_NUMBERS})[-\\s]+(?:pages?|screens?|views?|tabs?))\\b`,
    'gi',
  );
  while ((match = pagesRe.exec(text)) !== null) {
    pushItem({
      kind: 'constraint',
      category: 'pages_screens',
      label: `Scope size: ${match[0].trim()}`,
      status: 'confirmed',
      quote: match[0],
      start: match.index,
      end: match.index + match[0].length,
      source,
      evidenceText: text,
      reason: 'Explicit page or screen count stated by the client.',
      priority: 'must_ask_first',
      needsClarification: false,
    });
  }

  // 3. Features by keyword/regex
  for (const fp of FEATURE_PATTERNS) {
    const m = fp.regex.exec(text);
    if (m) {
      const start = m.index;
      const end = start + m[0].length;
      pushItem({
        kind: 'feature',
        category: 'features',
        label: fp.label,
        status: 'confirmed',
        quote: m[0],
        start,
        end,
        source,
        evidenceText: text,
        reason: 'Explicit feature keyword matched in the text.',
        priority: 'ask_this_week',
        needsClarification: false,
      });
    }
  }

  // 4. Target audience / client domain context (e.g., "for a photographer", "for my clothing brand")
  const audienceRe =
    /\b(?:for\s+(?:a|an|my|our)\s+(?:[a-z]+\s+){0,3}(?:photographer|brand|clothing\s+brand|coaching\s+institute|institute|bakery|restaurant|clinic|agency|startup|studio|business|students|customers|shoppers|patients|freelancers|clients)|aimed\s+at\s+[^.,;\n!?]{3,50}|target\s+audience\s+(?:is|are)\s+[^.,;\n!?]{3,50})\b/gi;
  while ((match = audienceRe.exec(text)) !== null) {
    pushItem({
      kind: 'constraint',
      category: 'target_audience',
      label: `Target audience / domain: ${match[0].replace(/^(?:for|aimed\s+at)\s+/i, '').trim()}`,
      status: 'confirmed',
      quote: match[0],
      start: match.index,
      end: match.index + match[0].length,
      source,
      evidenceText: text,
      reason: 'Target audience or business context explicitly mentioned.',
      priority: 'ask_this_week',
      needsClarification: false,
    });
  }

  // 5. Dates & concrete timeframes (day-first, month-first, weekdays, week counts)
  const dateRe = new RegExp(
    `\\b(?:(?:by|before|on)\\s+(?:\\d{1,2}\\s+(?:${MONTHS})(?:,?\\s+\\d{4})?|(?:${MONTHS})\\s+\\d{1,2}(?:,?\\s+\\d{4})?|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday|tomorrow|next\\s+\\w+|(?:the\\s+)?end\\s+of\\s+\\w+|\\d{1,2}[/-]\\d{1,2}(?:[/-]\\d{2,4})?)|(?:in|within)\\s+\\d+\\s+(?:days?|weeks?|months?))\\b`,
    'gi',
  );
  while ((match = dateRe.exec(text)) !== null) {
    pushItem({
      kind: 'date',
      category: 'timeline',
      label: `Target timeline: ${match[0]}`,
      status: 'confirmed',
      quote: match[0],
      start: match.index,
      end: match.index + match[0].length,
      source,
      evidenceText: text,
      reason: 'Concrete date or timeframe stated by the client.',
      priority: 'must_ask_first',
      needsClarification: false,
    });
  }

  // 6. Constraints: budget amounts, must/only/without rules, target platforms
  const budgetRe =
    /(?:(?:budget(?:\s+is)?|max(?:imum)?|up\s+to|around|under)\s+[\$€£]\s*\d[\d,]*(?:\.\d{1,2})?(?:\s*[kK])?|[\$€£]\s*\d[\d,]*(?:\.\d{1,2})?(?:\s*[kK])?|\b\d+(?:,\d{3})*\s*(?:USD|EUR|GBP|INR|dollars|euros|rupees)\b)/gi;
  while ((match = budgetRe.exec(text)) !== null) {
    pushItem({
      kind: 'constraint',
      category: 'budget',
      label: `Budget constraint: ${match[0].trim()}`,
      status: 'confirmed',
      quote: match[0],
      start: match.index,
      end: match.index + match[0].length,
      source,
      evidenceText: text,
      reason: 'Explicit budget figure stated in the text.',
      priority: 'must_ask_first',
      needsClarification: false,
    });
  }

  const ruleConstraintRe =
    /\b(?:must\s+[^.,;\n!?]{3,60}|only\s+[^.,;\n!?]{3,60}|without\s+[^.,;\n!?]{2,50}|no\s+(?:ads|tracking|backend|login|cookies)[^.,;\n!?]{0,40})/gi;
  while ((match = ruleConstraintRe.exec(text)) !== null) {
    pushItem({
      kind: 'constraint',
      category: 'technical',
      label: `Constraint: ${match[0].trim()}`,
      status: 'confirmed',
      quote: match[0],
      start: match.index,
      end: match.index + match[0].length,
      source,
      evidenceText: text,
      reason: 'Explicit requirement or exclusion stated in the text.',
      priority: 'ask_this_week',
      needsClarification: false,
    });
  }

  const platformRe = /\b(?:for\s+iOS\s+and\s+Android|iOS\s+and\s+Android|iOS\s+only|Android\s+only)\b/gi;
  while ((match = platformRe.exec(text)) !== null) {
    pushItem({
      kind: 'constraint',
      category: 'technical',
      label: `Platform: ${match[0].trim()}`,
      status: 'confirmed',
      quote: match[0],
      start: match.index,
      end: match.index + match[0].length,
      source,
      evidenceText: text,
      reason: 'Target platform specified in the text.',
      priority: 'must_ask_first',
      needsClarification: false,
    });
  }

  // 7. Responsibilities
  const respRe =
    /\b(?:(?:I|we|the\s+client)\s+(?:will|can|'ll)\s+(?:provide|send|supply|share|handle|write|give)\s+[^.,;\n!?]{3,70}|(?:you|the\s+team|the\s+agency|the\s+developer)\s+(?:should|will|need\s+to|must|can)\s+[^.,;\n!?]{3,70})/gi;
  while ((match = respRe.exec(text)) !== null) {
    pushItem({
      kind: 'responsibility',
      category: 'responsibilities',
      label: `Responsibility: ${match[0].trim()}`,
      status: 'confirmed',
      quote: match[0],
      start: match.index,
      end: match.index + match[0].length,
      source,
      evidenceText: text,
      reason: 'Explicit ownership or responsibility statement.',
      priority: 'ask_this_week',
      needsClarification: false,
    });
  }

  return items;
}
