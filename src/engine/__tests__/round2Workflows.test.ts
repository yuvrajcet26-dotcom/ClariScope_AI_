import { describe, expect, it } from 'vitest';
import { defaultAnalyzer } from '../analyzer';
import { buildDeliverablesChecklist, buildFullProjectBrief } from '../briefBuilder';
import { generateDiscoveryQueue, synthesizeWithClarifications } from '../discovery';
import { applyQuoteLock } from '../quoteLock';
import type { ClarificationAnswer, Item } from '../../types/brief';

describe('Round 2 Core Scenarios & Adaptive Discovery', () => {
  it('TEST 1: "Build a modern website quickly." starts discovery on timeline & style without assuming scope', () => {
    const base = defaultAnalyzer.analyze('Build a modern website quickly.');
    const queue = generateDiscoveryQueue(base, []);

    expect(base.items.filter((i) => i.status === 'confirmed')).toHaveLength(1);
    expect(base.items.filter((i) => i.status === 'unclear').map((i) => i.quote)).toEqual([
      'modern',
      'quickly',
    ]);
    expect(queue[0].id).toBe('dq-timeline');
    expect(queue[0].prompt).toContain('quickly');
    expect(queue.some((q) => q.id === 'dq-design')).toBe(true);
    expect(queue.some((q) => q.id === 'dq-pages')).toBe(true);

    // Clarify pages and deadline -> original request remains untouched while clarifications synchronize live
    const answers: ClarificationAnswer[] = [
      {
        questionId: 'dq-timeline',
        itemId: 'request-vague-2',
        category: 'timeline',
        selectedOptions: ['A specific date'],
        dateValue: '2026-12-20',
        evidenceText: 'by 2026-12-20',
      },
      {
        questionId: 'dq-pages',
        itemId: 'missing-pages',
        category: 'pages_screens',
        selectedOptions: [],
        customText: 'Five pages',
        evidenceText: 'Five pages',
      },
    ];

    const synced = synthesizeWithClarifications(base, answers);
    const brief = buildFullProjectBrief(synced.items, synced.projectType);

    expect(synced.sourceText).toBe('Build a modern website quickly.');
    expect(brief.deliverables).toContain('Original request: "Build a modern website"');
    expect(brief.pagesAndScreens).toContain('Clarification: "Five pages"');
    expect(brief.timelineAndMilestones).toContain('Clarification: "by 2026-12-20"');
    // Unclarified "modern" stays unclear / To be confirmed in designRequirements
    expect(brief.designRequirements).toBe('To be confirmed');
  });

  it('TEST 2: Photographer portfolio skips pages, features, audience, and deadline in discovery', () => {
    const input =
      'Develop a three-page portfolio website for a photographer. Include a gallery and contact form. Complete it by 20 December 2026.';
    const base = defaultAnalyzer.analyze(input);
    const queue = generateDiscoveryQueue(base, []);

    const confirmedLabels = base.items
      .filter((i) => i.status === 'confirmed')
      .map((i) => i.label);

    expect(confirmedLabels.some((l) => l.includes('Portfolio website'))).toBe(true);
    expect(confirmedLabels.some((l) => l.includes('three-page'))).toBe(true);
    expect(confirmedLabels.some((l) => l.includes('Gallery'))).toBe(true);
    expect(confirmedLabels.some((l) => l.includes('Contact'))).toBe(true);
    expect(confirmedLabels.some((l) => l.includes('20 December 2026'))).toBe(true);
    expect(confirmedLabels.some((l) => l.includes('photographer'))).toBe(true);

    // Must NOT re-ask about pages, deadline, features, or audience
    expect(queue.some((q) => q.id === 'dq-pages')).toBe(false);
    expect(queue.some((q) => q.id === 'dq-timeline')).toBe(false);
    expect(queue.some((q) => q.id === 'dq-features')).toBe(false);
    expect(queue.some((q) => q.id === 'dq-audience')).toBe(false);
  });

  it('TEST 3: Clothing e-commerce extracts cart/listings/payments and triggers payment provider follow-up', () => {
    const input =
      'Create an e-commerce website for my clothing brand with product listings, shopping cart and online payments.';
    const base = defaultAnalyzer.analyze(input);
    const queue = generateDiscoveryQueue(base, []);

    const quotes = base.items
      .filter((i) => i.status === 'confirmed')
      .map((i) => i.quote?.toLowerCase());

    expect(quotes).toContain('product listings');
    expect(quotes).toContain('shopping cart');
    expect(quotes).toContain('online payments');
    expect(queue.some((q) => q.id === 'dq-payment-provider')).toBe(true);
    expect(queue.some((q) => q.id === 'dq-features')).toBe(false);
  });

  it('TEST 4: Coaching institute flags "simple" and captures coaching institute domain', () => {
    const base = defaultAnalyzer.analyze('Build a simple website for my coaching institute.');
    expect(base.items.some((i) => i.status === 'unclear' && i.quote === 'simple')).toBe(true);
    expect(
      base.items.some(
        (i) => i.status === 'confirmed' && i.category === 'target_audience' && i.quote?.includes('coaching institute'),
      ),
    ).toBe(true);
  });

  it('TEST 5: Existing website improvement detects improvement intent and "user friendly"', () => {
    const base = defaultAnalyzer.analyze('Improve my existing website and make it more user friendly.');
    expect(
      base.items.some(
        (i) => i.status === 'confirmed' && i.label === 'Improve existing website',
      ),
    ).toBe(true);
    expect(
      base.items.some((i) => i.status === 'unclear' && i.quote === 'user friendly'),
    ).toBe(true);
  });

  it('Quote Lock rejects unsupported clarification or AI-style login claims when absent from evidence', () => {
    const source = 'Build a modern website quickly.';
    const unsupportedLogin: Item = {
      id: 'ai-hallucination',
      kind: 'feature',
      category: 'features',
      label: 'Client requested login functionality',
      status: 'confirmed',
      quote: 'Client requested login functionality',
      start: 0,
      end: 34,
      source: 'request',
      reason: 'Unsupported claim',
    };

    const locked = applyQuoteLock(source, [unsupportedLogin]);
    expect(locked.accepted).toHaveLength(0);
    expect(locked.rejectedCount).toBe(1);
  });

  it('builds a project-specific deliverables checklist and keeps industry suggestions separate', () => {
    const base = defaultAnalyzer.analyze(
      'Create an e-commerce website for my clothing brand with product listings, shopping cart and online payments.',
    );
    const checklist = buildDeliverablesChecklist(base.items);
    expect(checklist.some((row) => row.text.includes('Shopping cart'))).toBe(true);
    expect(checklist.some((row) => row.text.includes('Online payments'))).toBe(true);
    expect((base.suggestions?.length ?? 0)).toBeGreaterThan(0);
    // Industry suggestions must never appear as confirmed items
    expect(base.items.some((i) => i.label.includes('HTTPS / SSL'))).toBe(false);
  });
});
