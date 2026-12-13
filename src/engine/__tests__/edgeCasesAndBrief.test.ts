import { describe, expect, it } from 'vitest';
import { defaultAnalyzer } from '../analyzer';
import { buildBriefDraft, buildChecklistRows } from '../briefBuilder';
import { formatQuestionsForShare } from '../../components/QuestionsPanel';

describe('Edge Cases, Brief Builder & Question Ranking', () => {
  it('handles empty, whitespace, and very short inputs gracefully', () => {
    for (const badInput of ['', '   \n\t  ', 'hi', 'Site']) {
      const result = defaultAnalyzer.analyze(badInput);
      expect(result.notice).not.toBeNull();
      expect(result.items).toHaveLength(0);
    }
  });

  it('handles 5,000+ character inputs cleanly without crashing', () => {
    const filler = 'We need reliable mobile performance and clear copy on every section. '.repeat(90);
    const longInput = `Build a website with user login and Stripe payment by Friday. ${filler}`;
    expect(longInput.length).toBeGreaterThan(5000);

    const result = defaultAnalyzer.analyze(longInput);
    expect(result.notice?.level).toBe('info');
    expect(result.items.some((i) => i.status === 'confirmed')).toBe(true);
    expect(result.rejectedCount).toBe(0);
  });

  it('handles non-English text with a clear warning notice', () => {
    const result = defaultAnalyzer.analyze('Necesitamos diseñar una aplicación móvil con pagos en línea.');
    expect(result.notice?.level).toBe('warning');
    expect(result.notice?.message).toContain('non-English');
  });

  it('builds draft brief strictly from Confirmed items and defaults rest to "To be confirmed"', () => {
    const result = defaultAnalyzer.analyze('Build a modern website quickly.');
    const draft = buildBriefDraft(result.items);

    expect(draft.deliverables).toContain('A website is needed');
    expect(draft.deliverables).toContain('Build a modern website');
    expect(draft.features).toBe('To be confirmed');
    expect(draft.timeline).toBe('To be confirmed');
    expect(draft.budgetAndConstraints).toBe('To be confirmed');
    expect(draft.responsibilities).toBe('To be confirmed');
    expect(draft.pagesAndScope).toBe('To be confirmed');
    expect(draft.definitionOfDone).toBe('To be confirmed');

    const checklist = buildChecklistRows(result.items);
    expect(checklist.some((row) => row.checked && row.text.includes('Build a modern website'))).toBe(true);
    expect(checklist.some((row) => !row.checked && row.text.includes('To be confirmed'))).toBe(true);
  });

  it('ranks client questions into Must ask first / Ask this week / Can decide later and formats cleanly', () => {
    const result = defaultAnalyzer.analyze('Build a modern website quickly.');
    const tiers = new Set(result.questions.map((q) => q.tier));
    expect(tiers.has('must_ask_first')).toBe(true);
    expect(tiers.has('ask_this_week')).toBe(true);
    expect(tiers.has('can_decide_later')).toBe(true);

    const formatted = formatQuestionsForShare(result.questions);
    expect(formatted).toContain('Must ask first:');
    expect(formatted).toContain('Ask this week:');
    expect(formatted).toContain('Can decide later:');
  });
});
