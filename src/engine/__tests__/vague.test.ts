import { describe, expect, it } from 'vitest';
import { applyQuoteLock } from '../quoteLock';
import { detectVagueTerms, VAGUE_TERM_RULES } from '../vague';

describe('Vague-Term Detector', () => {
  it('defines at least 30 vague terms with reasons and two readings each', () => {
    expect(VAGUE_TERM_RULES.length).toBeGreaterThanOrEqual(30);
    for (const rule of VAGUE_TERM_RULES) {
      expect(rule.reason.trim().length).toBeGreaterThan(0);
      expect(rule.readings).toHaveLength(2);
      expect(rule.readings[0].trim().length).toBeGreaterThan(0);
      expect(rule.readings[1].trim().length).toBeGreaterThan(0);
    }
  });

  it('flags "modern" and "quickly" in the main demo with exact Quote-Locked spans', () => {
    const source = 'Build a modern website quickly.';
    const raw = detectVagueTerms(source);
    const locked = applyQuoteLock(source, raw);

    expect(locked.rejectedCount).toBe(0);
    expect(locked.accepted.map((item) => item.quote)).toEqual(['modern', 'quickly']);
    for (const item of locked.accepted) {
      expect(item.status).toBe('unclear');
      expect(item.readings).toHaveLength(2);
      expect(source.slice(item.start!, item.end!)).toBe(item.quote);
    }
  });
});
