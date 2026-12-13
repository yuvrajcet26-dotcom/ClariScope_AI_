import { describe, expect, it } from 'vitest';
import { extractConfirmedItems } from '../extract';
import { applyQuoteLock, verifyQuote } from '../quoteLock';
import type { Item } from '../../types/brief';

describe('Quote Lock & Rule Extraction', () => {
  it('verifies exact quotes with whitespace and case normalization and returns accurate offsets', () => {
    const source = '  Build   a\nMODERN   website quickly. ';
    const verified = verifyQuote(source, 'build a modern website');

    expect(verified).not.toBeNull();
    expect(verified?.quote).toBe('Build   a\nMODERN   website');
    expect(source.slice(verified!.start, verified!.end)).toBe(verified?.quote);
  });

  it('rejects a hallucinated or fake quote not present in source text', () => {
    const source = 'Build a modern website quickly.';
    const fakeItem: Item = {
      id: 'fake-1',
      kind: 'constraint',
      label: 'Budget constraint: $5,000',
      status: 'confirmed',
      quote: 'Budget is $5,000',
      start: 0,
      end: 15,
      source: 'request',
      reason: 'Hallucinated test item',
    };

    const result = applyQuoteLock(source, [fakeItem]);
    expect(result.accepted).toHaveLength(0);
    expect(result.rejectedCount).toBe(1);
  });

  it('rejects an unclear item that lacks a quote', () => {
    const source = 'Build a modern website quickly.';
    const missingQuoteItem: Item = {
      id: 'bad-unclear',
      kind: 'decision',
      label: 'Unclear style',
      status: 'unclear',
      quote: null,
      start: null,
      end: null,
      source: 'request',
      reason: 'Should be rejected without a quote',
    };

    const result = applyQuoteLock(source, [missingQuoteItem]);
    expect(result.accepted).toHaveLength(0);
    expect(result.rejectedCount).toBe(1);
  });

  it('extracts confirmed website deliverable from main demo without swallowing "quickly"', () => {
    const source = 'Build a modern website quickly.';
    const extracted = extractConfirmedItems(source);
    const locked = applyQuoteLock(source, extracted);

    expect(locked.rejectedCount).toBe(0);
    expect(locked.accepted).toHaveLength(1);
    expect(locked.accepted[0].kind).toBe('deliverable');
    expect(locked.accepted[0].label).toBe('A website is needed');
    expect(locked.accepted[0].quote).toBe('Build a modern website');
    expect(source.slice(locked.accepted[0].start!, locked.accepted[0].end!)).toBe(
      'Build a modern website',
    );
  });

  it('extracts features, concrete dates, budget constraints, and responsibilities cleanly', () => {
    const source =
      'Create a bakery website with user login and Stripe payment by Friday. Budget is $1,500. I will provide photos.';
    const extracted = extractConfirmedItems(source);
    const locked = applyQuoteLock(source, extracted);

    expect(locked.rejectedCount).toBe(0);
    const kinds = locked.accepted.map((item) => item.kind);
    expect(kinds).toContain('deliverable');
    expect(kinds).toContain('feature');
    expect(kinds).toContain('date');
    expect(kinds).toContain('constraint');
    expect(kinds).toContain('responsibility');

    for (const item of locked.accepted) {
      expect(source.slice(item.start!, item.end!)).toBe(item.quote);
    }
  });
});
