import type { Item } from '../types/brief';

export interface VerifiedQuote {
  quote: string;
  start: number;
  end: number;
}

interface NormalizedMap {
  normalized: string;
  toOrigStart: number[];
  toOrigEnd: number[];
}

function buildNormalizedMap(sourceText: string): NormalizedMap {
  const chars: string[] = [];
  const toOrigStart: number[] = [];
  const toOrigEnd: number[] = [];

  for (let i = 0; i < sourceText.length; i += 1) {
    const ch = sourceText[i];
    if (/\s/.test(ch)) {
      if (chars.length === 0) {
        continue;
      }
      if (chars[chars.length - 1] === ' ') {
        toOrigEnd[toOrigEnd.length - 1] = i + 1;
      } else {
        chars.push(' ');
        toOrigStart.push(i);
        toOrigEnd.push(i + 1);
      }
    } else {
      chars.push(ch.toLowerCase());
      toOrigStart.push(i);
      toOrigEnd.push(i + 1);
    }
  }

  if (chars.length > 0 && chars[chars.length - 1] === ' ') {
    chars.pop();
    toOrigStart.pop();
    toOrigEnd.pop();
  }

  return {
    normalized: chars.join(''),
    toOrigStart,
    toOrigEnd,
  };
}

function normalizeQuery(text: string): string {
  return text.trim().replace(/\s+/g, ' ').toLowerCase();
}

export function verifyQuote(
  sourceText: string,
  candidateQuote: string | null | undefined,
  preferredStart?: number | null,
): VerifiedQuote | null {
  if (!sourceText || !candidateQuote) return null;

  const normQuery = normalizeQuery(candidateQuote);
  if (!normQuery) return null;

  const map = buildNormalizedMap(sourceText);
  if (!map.normalized) return null;

  const matches: number[] = [];
  let fromIndex = 0;
  while (fromIndex <= map.normalized.length - normQuery.length) {
    const foundAt = map.normalized.indexOf(normQuery, fromIndex);
    if (foundAt === -1) break;
    matches.push(foundAt);
    fromIndex = foundAt + 1;
  }

  if (matches.length === 0) return null;

  let chosenNormIdx = matches[0];
  if (typeof preferredStart === 'number' && matches.length > 1) {
    let bestDist = Infinity;
    for (const m of matches) {
      const dist = Math.abs(map.toOrigStart[m] - preferredStart);
      if (dist < bestDist) {
        bestDist = dist;
        chosenNormIdx = m;
      }
    }
  }

  const start = map.toOrigStart[chosenNormIdx];
  const end = map.toOrigEnd[chosenNormIdx + normQuery.length - 1];

  if (start < 0 || end <= start || end > sourceText.length) {
    return null;
  }

  return {
    quote: sourceText.slice(start, end),
    start,
    end,
  };
}

export interface QuoteLockResult {
  accepted: Item[];
  rejected: Item[];
  rejectedCount: number;
}

export function applyQuoteLock(sourceText: string, items: Item[]): QuoteLockResult {
  const accepted: Item[] = [];
  const rejected: Item[] = [];

  for (const item of items) {
    if (item.status === 'missing') {
      accepted.push({
        ...item,
        quote: null,
        start: null,
        end: null,
      });
      continue;
    }

    const verificationCorpus =
      item.source === 'request'
        ? sourceText
        : item.evidenceText ?? '';

    const verified = verifyQuote(verificationCorpus, item.quote, item.start);
    if (!verified) {
      rejected.push(item);
      continue;
    }

    accepted.push({
      ...item,
      quote: verified.quote,
      start: verified.start,
      end: verified.end,
      evidenceText: verificationCorpus,
    });
  }

  return {
    accepted,
    rejected,
    rejectedCount: rejected.length,
  };
}
