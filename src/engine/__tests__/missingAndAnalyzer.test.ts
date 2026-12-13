import { describe, expect, it } from 'vitest';
import { defaultAnalyzer } from '../analyzer';

describe('Missing Decisions & Analyzer', () => {
  it('produces exact Confirmed / Unclear / Missing output for main demo "Build a modern website quickly."', () => {
    const res = defaultAnalyzer.analyze('Build a modern website quickly.');
    expect(res.projectType).toBe('website');
    expect(res.rejectedCount).toBe(0);
    expect(res.notice).toBeNull();

    const confirmed = res.items.filter((i) => i.status === 'confirmed');
    const unclear = res.items.filter((i) => i.status === 'unclear');
    const missing = res.items.filter((i) => i.status === 'missing');

    expect(confirmed).toHaveLength(1);
    expect(confirmed[0].label).toBe('A website is needed');
    expect(confirmed[0].quote).toBe('Build a modern website');

    expect(unclear.map((i) => i.quote)).toEqual(['modern', 'quickly']);

    const missingIds = missing.map((i) => i.id);
    expect(missingIds).toContain('missing-pages');
    expect(missingIds).toContain('missing-features');
    expect(missingIds).toContain('missing-content-provider');
    expect(missingIds).toContain('missing-deadline');
    expect(missingIds).toContain('missing-budget');
    expect(missingIds).toContain('missing-dod');
    for (const m of missing) {
      expect(m.quote).toBeNull();
      expect(m.label).toContain('To be confirmed');
    }
  });

  it('detects mobile_app project type and reduces missing items when features/dates/budget/content are provided', () => {
    const res = defaultAnalyzer.analyze(
      'Build a mobile app for iOS and Android with 6 screens, user login, and Stripe payment in 4 weeks. Budget is $4,000. We will provide all copy and images.',
    );
    expect(res.projectType).toBe('mobile_app');
    const missingIds = res.items.filter((i) => i.status === 'missing').map((i) => i.id);
    expect(missingIds).not.toContain('missing-pages');
    expect(missingIds).not.toContain('missing-features');
    expect(missingIds).not.toContain('missing-deadline');
    expect(missingIds).not.toContain('missing-budget');
    expect(missingIds).not.toContain('missing-content-provider');
    expect(missingIds).toContain('missing-dod');
  });

  it('returns clear notices for empty and very short input without crashing', () => {
    const emptyRes = defaultAnalyzer.analyze('   ');
    expect(emptyRes.notice?.level).toBe('error');
    expect(emptyRes.items).toHaveLength(0);

    const shortRes = defaultAnalyzer.analyze('Website');
    expect(shortRes.notice?.level).toBe('warning');
    expect(shortRes.items).toHaveLength(0);
  });
});
