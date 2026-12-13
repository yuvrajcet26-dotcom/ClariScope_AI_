import { buildDomainQuestions, type AppDomain } from './domainIntelligence';
import { extractConfirmedItems } from './extract';
import { applyQuoteLock } from './quoteLock';
import type {
  AnalysisResult,
  ClarificationAnswer,
  DiscoveryQuestion,
  InlineRequirementUpdate,
  Item,
  ItemKind,
  PathwayContext,
  ProjectType,
  RequirementCategory,
} from '../types/brief';

function formatProjectNoun(projectType: ProjectType): string {
  if (projectType === 'mobile_app') return 'mobile app';
  if (projectType === 'website') return 'website';
  return 'project';
}

export function buildAnswerEvidenceText(answer: Omit<ClarificationAnswer, 'evidenceText'>): string {
  const parts: string[] = [];
  const filteredOptions = answer.selectedOptions.filter((opt) => opt !== 'A specific date' && opt !== 'Reference website available');
  if (filteredOptions.length > 0) {
    parts.push(filteredOptions.join(', '));
  }
  if (answer.dateValue?.trim()) {
    parts.push(`by ${answer.dateValue.trim()}`);
  }
  if (answer.urlValue?.trim()) {
    parts.push(`Reference: ${answer.urlValue.trim()}`);
  }
  if (answer.customText?.trim()) {
    parts.push(answer.customText.trim());
  }
  return parts.join(' — ');
}

function categoryKind(category: RequirementCategory): ItemKind {
  switch (category) {
    case 'deliverables':
      return 'deliverable';
    case 'features':
      return 'feature';
    case 'timeline':
      return 'date';
    case 'responsibilities':
    case 'content_assets':
      return 'responsibility';
    case 'budget':
    case 'pages_screens':
    case 'target_audience':
    case 'technical':
    case 'hosting_deployment':
      return 'constraint';
    default:
      return 'decision';
  }
}

export function generateDiscoveryQueue(
  baseAnalysis: AnalysisResult,
  answers: ClarificationAnswer[],
): DiscoveryQuestion[] {
  const items = baseAnalysis.items;
  const projectType = baseAnalysis.projectType;
  const noun = formatProjectNoun(projectType);
  const isMobile = projectType === 'mobile_app';

  const hasConfirmed = (cat: RequirementCategory) =>
    items.some((i) => i.category === cat && i.status === 'confirmed');

  const findUnclear = (cat: RequirementCategory) =>
    items.find((i) => i.category === cat && i.status === 'unclear');

  const answeredMap = new Map(answers.map((a) => [a.questionId, a]));

  const queue: DiscoveryQuestion[] = [];

  // 1. Timeline (if missing OR unclear like "quickly" / "ASAP")
  const unclearTimeline = findUnclear('timeline');
  if (!hasConfirmed('timeline')) {
    queue.push({
      id: 'dq-timeline',
      itemId: unclearTimeline?.id ?? 'missing-deadline',
      category: 'timeline',
      tier: 'must_ask_first',
      prompt: unclearTimeline?.quote
        ? `You mentioned "${unclearTimeline.quote}". What timeline does the client actually expect?`
        : 'What launch timeline or deadline does the client expect?',
      helperText: 'Picking a real timeframe prevents unrealistic scope promises.',
      quoteContext: unclearTimeline?.quote ?? undefined,
      mode: 'single',
      options: [
        'Within 2–3 days',
        'Within one week',
        'Within two weeks',
        'Within one month',
        'A specific date',
        'Not decided yet',
      ],
      allowsDatePicker: true,
      allowsCustomInput: true,
    });
  }

  // 1b. Domain-specific discovery questions (different for Medical vs Engineering vs Education vs Finance)
  const detectedDomain = (baseAnalysis.domain || 'general') as AppDomain;
  const domainQs = buildDomainQuestions(detectedDomain, items);
  for (const dq of domainQs) {
    queue.push({
      ...dq,
      allowsCustomInput: true,
    });
  }

  // 2. Core features (if not already confirmed)
  if (!hasConfirmed('features')) {
    queue.push({
      id: 'dq-features',
      itemId: 'missing-features',
      category: 'features',
      tier: 'must_ask_first',
      prompt: `What should visitors be able to do on this ${noun}?`,
      helperText: 'Select all actions visitors need — you can also type custom features.',
      mode: 'multi',
      options: [
        'Browse information only',
        'Submit enquiries through a contact form',
        'Book appointments',
        'Register and log in',
        'Make online payments',
        'Not decided yet',
      ],
      allowsCustomInput: true,
    });
  }

  // Conditional follow-up: Payments provider if payments requested or selected
  const featuresAnswer = answeredMap.get('dq-features');
  const wantsPayments =
    items.some((i) => i.status === 'confirmed' && /payment|checkout/i.test(i.label)) ||
    Boolean(featuresAnswer?.selectedOptions.some((o) => /payment/i.test(o))) ||
    Boolean(featuresAnswer?.customText && /payment|stripe|paypal|razorpay/i.test(featuresAnswer.customText));
  const alreadyHasProvider =
    /\b(?:stripe|paypal|razorpay|square|cash on delivery)\b/i.test(baseAnalysis.sourceText);

  if (wantsPayments && !alreadyHasProvider) {
    queue.push({
      id: 'dq-payment-provider',
      itemId: 'followup-payment-provider',
      category: 'technical',
      tier: 'must_ask_first',
      prompt: 'Which payment method or provider does the client prefer?',
      helperText: 'Conditional follow-up triggered because online payments are in scope.',
      mode: 'single',
      options: ['Stripe', 'Razorpay', 'PayPal', 'Cash on delivery / bank transfer', 'Not decided yet'],
      allowsCustomInput: true,
    });
  }

  // Conditional follow-up: Login roles if login selected
  const wantsLogin = Boolean(
    featuresAnswer?.selectedOptions.some((o) => /log\s*in|register/i.test(o)),
  );
  if (wantsLogin) {
    queue.push({
      id: 'dq-auth-roles',
      itemId: 'followup-auth-roles',
      category: 'technical',
      tier: 'ask_this_week',
      prompt: 'Who needs to register and log in?',
      helperText: 'Conditional follow-up triggered because user accounts were selected.',
      mode: 'single',
      options: [
        'Customers / visitors only',
        'Admin / team members only',
        'Both customers and admins',
        'Not decided yet',
      ],
      allowsCustomInput: true,
    });
  }

  // 3. Number of pages / screens (if missing)
  const unclearScope = findUnclear('pages_screens');
  if (!hasConfirmed('pages_screens')) {
    queue.push({
      id: 'dq-pages',
      itemId: unclearScope?.id ?? 'missing-pages',
      category: 'pages_screens',
      tier: 'must_ask_first',
      prompt: isMobile
        ? 'Roughly how many screens does the client need?'
        : 'How many pages does the client need?',
      helperText: unclearScope?.quote
        ? `Clarifies "${unclearScope.quote}" into a concrete page count.`
        : 'Page count drives design effort, copywriting, and timeline.',
      quoteContext: unclearScope?.quote ?? undefined,
      mode: 'single',
      options: isMobile
        ? ['1–3 screens', '4–7 screens', '8 or more', 'Not decided yet']
        : ['1–3 pages', '4–7 pages', '8 or more', 'Not decided yet'],
      allowsCustomInput: true,
    });
  }

  // 4. Visual direction (especially if vague style like "modern" / "simple" / "user friendly" was used)
  const unclearStyle = findUnclear('design_style');
  if (unclearStyle || !hasConfirmed('design_style')) {
    queue.push({
      id: 'dq-design',
      itemId: unclearStyle?.id ?? 'missing-design',
      category: 'design_style',
      tier: 'ask_this_week',
      prompt: unclearStyle?.quote
        ? `You mentioned "${unclearStyle.quote}". What kind of visual style does the client prefer?`
        : 'What visual style and direction does the client prefer?',
      helperText: 'Aligning on style early prevents costly redesigns.',
      quoteContext: unclearStyle?.quote ?? undefined,
      mode: 'single',
      options: [
        'Minimal and clean',
        'Professional and corporate',
        'Creative and colourful',
        'Premium and elegant',
        'Bold and interactive',
        'Reference website available',
        'Not decided yet',
      ],
      allowsUrlInput: true,
      allowsCustomInput: true,
    });
  }

  // 5. Target audience (if missing)
  if (!hasConfirmed('target_audience')) {
    queue.push({
      id: 'dq-audience',
      itemId: 'missing-audience',
      category: 'target_audience',
      tier: 'ask_this_week',
      prompt: `Who is the primary target audience for this ${noun}?`,
      helperText: 'Knowing who visits shapes tone, navigation, and mobile priority.',
      mode: 'single',
      options: [
        'Local customers / walk-in clients',
        'Online consumers (B2C)',
        'Business buyers (B2B)',
        'Students / community members',
        'Not decided yet',
      ],
      allowsCustomInput: true,
    });
  }

  // 6. Content & images
  if (!hasConfirmed('content_assets')) {
    queue.push({
      id: 'dq-content',
      itemId: 'missing-content-provider',
      category: 'content_assets',
      tier: 'ask_this_week',
      prompt: 'Who will provide the text copy, photos, and branding assets?',
      helperText: 'Waiting on client copy is the #1 cause of launch delays.',
      mode: 'single',
      options: [
        'Client provides all copy and images',
        'We write copy and source images',
        'Shared — client provides brand assets, we draft copy',
        'Not decided yet',
      ],
      allowsCustomInput: true,
    });
  }

  // 7. Budget
  const unclearBudget = findUnclear('budget');
  if (!hasConfirmed('budget')) {
    queue.push({
      id: 'dq-budget',
      itemId: unclearBudget?.id ?? 'missing-budget',
      category: 'budget',
      tier: 'must_ask_first',
      prompt: unclearBudget?.quote
        ? `You mentioned "${unclearBudget.quote}". What budget range fits this project?`
        : 'What budget range is the client working with?',
      helperText: 'Sets realistic expectations on custom work vs templates.',
      quoteContext: unclearBudget?.quote ?? undefined,
      mode: 'single',
      options: [
        'Under ₹10,000',
        '₹10,000–₹25,000',
        '₹25,000–₹50,000',
        '₹50,000–₹1,00,000',
        '₹1,00,000–₹3,00,000',
        'Above ₹3,00,000',
        'Not decided yet',
      ], allowsCustomInput: true,
    });
  }

  // 8. Hosting & domain
  if (!hasConfirmed('hosting_deployment') && projectType !== 'other') {
    queue.push({
      id: 'dq-hosting',
      itemId: 'missing-hosting',
      category: 'hosting_deployment',
      tier: 'can_decide_later',
      prompt: isMobile
        ? 'Does the client already have Apple / Google Play developer accounts?'
        : 'Does the client already have a domain name and hosting?',
      helperText: 'Avoids last-minute launch surprises.',
      mode: 'single',
      options: isMobile
        ? ['Client already has store accounts', 'We help set up store accounts', 'Not decided yet']
        : [
          'Client already owns domain & hosting',
          'We purchase domain & set up hosting',
          'Deploy on static host (Vercel / Netlify)',
          'Not decided yet',
        ],
      allowsCustomInput: true,
    });
  }

  // 9. Definition of done
  if (!hasConfirmed('definition_of_done')) {
    queue.push({
      id: 'dq-dod',
      itemId: 'missing-dod',
      category: 'definition_of_done',
      tier: 'can_decide_later',
      prompt: 'What does "done" look like so the client can sign off?',
      helperText: 'Clear acceptance criteria protect both freelancer and client.',
      mode: 'single',
      options: [
        'Deployed live + tested on mobile & desktop',
        'Design + source code handed over',
        'Staging review + 1 revision round complete',
        'Not decided yet',
      ],
      allowsCustomInput: true,
    });
  }

  return queue;
}

export function synthesizeWithClarifications(
  baseAnalysis: AnalysisResult,
  answers: ClarificationAnswer[],
  pathwayContext?: PathwayContext,
  clientReplyText?: string,
  inlineUpdates: InlineRequirementUpdate[] = [],
): AnalysisResult {
  const resolvedCategories = new Set<RequirementCategory>();
  const resolvedItemIds = new Set<string>();
  const deferredItemIds = new Set<string>();
  const clarificationItems: Item[] = [];
  let rejectedCount = baseAnalysis.rejectedCount;

  // 1. Convert guided clarification answers into Quote-Locked clarification items
  for (const ans of answers) {
    if (ans.skipped) continue;
    if (ans.notDecided || (ans.selectedOptions.length === 1 && ans.selectedOptions[0] === 'Not decided yet' && !ans.customText?.trim())) {
      deferredItemIds.add(ans.itemId);
      continue;
    }

    const evidenceText = ans.evidenceText.trim();
    if (!evidenceText) continue;

    const rawClarificationItem: Item = {
      id: `clar-${ans.questionId}`,
      kind: categoryKind(ans.category),
      category: ans.category,
      label: buildClarificationLabel(ans),
      status: 'confirmed',
      quote: evidenceText,
      start: 0,
      end: evidenceText.length,
      source: 'clarification',
      evidenceText,
      reason: 'Confirmed through guided discovery clarification (distinct from original request).',
      priority: 'must_ask_first',
      needsClarification: false,
    };

    const locked = applyQuoteLock(baseAnalysis.sourceText, [rawClarificationItem]);
    rejectedCount += locked.rejectedCount;

    if (locked.accepted.length > 0) {
      clarificationItems.push(...locked.accepted);
      resolvedCategories.add(ans.category);
      resolvedItemIds.add(ans.itemId);
    }
  }

  // 2. Pathway C (Improve existing website) explicit fields
  if (pathwayContext?.pathway === 'improve_existing') {
    const addPathwayFact = (id: string, category: RequirementCategory, labelPrefix: string, rawVal?: string) => {
      const val = rawVal?.trim();
      if (!val) return;
      const item: Item = {
        id,
        kind: categoryKind(category),
        category,
        label: `${labelPrefix}: ${val}`,
        status: 'confirmed',
        quote: val,
        start: 0,
        end: val.length,
        source: 'clarification',
        evidenceText: val,
        reason: 'Provided directly in the Improve Existing Website intake.',
        needsClarification: false,
      };
      const locked = applyQuoteLock(baseAnalysis.sourceText, [item]);
      rejectedCount += locked.rejectedCount;
      if (locked.accepted.length > 0) {
        clarificationItems.push(...locked.accepted);
        resolvedCategories.add(category);
      }
    };

    addPathwayFact('path-url', 'technical', 'Existing site URL', pathwayContext.existingUrl);
    addPathwayFact('path-outcome', 'definition_of_done', 'Expected outcome', pathwayContext.expectedOutcome);
  }

  // 2b. Reference URL observation for Build New or Improve Site (kept honest as context quote)
  if (pathwayContext?.inspectedUrlTitle?.trim()) {
    const urlTitle = pathwayContext.inspectedUrlTitle.trim();
    const lockedUrlItem: Item = {
      id: 'path-inspected-site',
      kind: 'constraint',
      category: 'technical',
      label: `Inspected website reference: ${urlTitle}`,
      status: 'confirmed',
      quote: urlTitle,
      start: 0,
      end: urlTitle.length,
      source: 'clarification',
      evidenceText: urlTitle,
      reason: 'Observed from submitted website metadata and accepted into project context.',
      needsClarification: false,
    };
    const locked = applyQuoteLock(baseAnalysis.sourceText, [lockedUrlItem]);
    rejectedCount += locked.rejectedCount;
    if (locked.accepted.length > 0) clarificationItems.push(...locked.accepted);
  }

  // 2c. In-place updates / clarifications / doubts entered directly inside any requirement card box
  inlineUpdates.forEach((upd, idx) => {
    const cleanText = upd.text.trim();
    if (!cleanText) return;
    const isAdd = upd.mode === 'add_detail';
    const rawItem: Item = {
      id: isAdd ? `addon-${upd.itemId}-${idx + 1}` : `clar-inline-${upd.itemId}`,
      kind: categoryKind(upd.category),
      category: upd.category,
      label: isAdd ? `Updated requirement note: ${cleanText}` : `Confirmed update: ${cleanText}`,
      status: 'confirmed',
      quote: cleanText,
      start: 0,
      end: cleanText.length,
      source: 'client_reply',
      evidenceText: cleanText,
      reason: isAdd
        ? 'Additional requirement or refinement entered directly inside the confirmed card.'
        : 'Clarification or doubt resolved directly in-place by user without leaving the card.',
      priority: 'must_ask_first',
      needsClarification: false,
    };
    const locked = applyQuoteLock(baseAnalysis.sourceText, [rawItem]);
    rejectedCount += locked.rejectedCount;
    if (locked.accepted.length > 0) {
      clarificationItems.push(...locked.accepted);
      if (!isAdd) {
        resolvedItemIds.add(upd.itemId);
        resolvedCategories.add(upd.category);
      }
    }
  });

  // 3. Optional pasted follow-up client reply (Quote-Locked against clientReplyText)
  if (clientReplyText && clientReplyText.trim().length > 0) {
    const replyExtracted = extractConfirmedItems(clientReplyText, 'client_reply').map((item) => ({
      ...item,
      evidenceText: clientReplyText,
      reason: 'Extracted and Quote-Locked from pasted client reply.',
    }));
    const lockedReply = applyQuoteLock(clientReplyText, replyExtracted);
    rejectedCount += lockedReply.rejectedCount;
    for (const item of lockedReply.accepted) {
      clarificationItems.push(item);
      if (item.category) resolvedCategories.add(item.category);
    }
  }

  // 4. Keep base confirmed items untouched, filter out unclear/missing items that were clarified
  const baseRetained: Item[] = [];
  for (const item of baseAnalysis.items) {
    if (item.status === 'confirmed') {
      baseRetained.push(item);
      continue;
    }

    const isResolved =
      resolvedItemIds.has(item.id) ||
      (item.category ? resolvedCategories.has(item.category) : false);

    if (isResolved) {
      // Do not drop if unclear had a different specific term in same category unless it's the clarified category
      continue;
    }

    if (deferredItemIds.has(item.id)) {
      baseRetained.push({
        ...item,
        reason: `${item.reason} (Marked "Not decided yet" during discovery — stays To be confirmed.)`,
      });
      continue;
    }

    baseRetained.push(item);
  }

  const mergedItems = [...baseRetained, ...clarificationItems];

  const remainingQuestions = baseAnalysis.questions.filter((q) => {
    const stillUnresolved = mergedItems.some(
      (i) => i.id === q.itemId && i.status !== 'confirmed',
    );
    return stillUnresolved;
  });

  return {
    ...baseAnalysis,
    pathway: pathwayContext?.pathway ?? baseAnalysis.pathway,
    items: mergedItems,
    questions: remainingQuestions,
    rejectedCount,
  };
}

function buildClarificationLabel(ans: ClarificationAnswer): string {
  const value = ans.evidenceText.trim();
  switch (ans.category) {
    case 'timeline':
      return `Deadline: ${value}`;
    case 'features':
      return `Features: ${value}`;
    case 'pages_screens':
      return `Pages / screens: ${value}`;
    case 'design_style':
      return `Visual direction: ${value}`;
    case 'target_audience':
      return `Target audience: ${value}`;
    case 'content_assets':
      return `Content & assets: ${value}`;
    case 'budget':
      return `Budget: ${value}`;
    case 'hosting_deployment':
      return `Hosting & domain: ${value}`;
    case 'definition_of_done':
      return `Definition of done: ${value}`;
    case 'technical':
      return `Technical detail: ${value}`;
    default:
      return value;
  }
}
