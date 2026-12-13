import { useEffect, useMemo, useRef } from 'react';
import type { Item, ItemStatus } from '../types/brief';

interface ReviewPanelProps {
  sourceText: string;
  items: Item[];
  rejectedCount: number;
  selectedItemId: string | null;
  onSelectItem: (itemId: string) => void;
}

interface TextSegment {
  start: number;
  end: number;
  text: string;
  covering: Item[];
}

function buildSegments(sourceText: string, items: Item[]): TextSegment[] {
  const quoted = items.filter(
    (item): item is Item & { start: number; end: number } =>
      typeof item.start === 'number' && typeof item.end === 'number' && item.end > item.start,
  );

  const points = new Set<number>([0, sourceText.length]);
  for (const item of quoted) {
    points.add(Math.max(0, Math.min(sourceText.length, item.start)));
    points.add(Math.max(0, Math.min(sourceText.length, item.end)));
  }

  const sorted = Array.from(points).sort((a, b) => a - b);
  const segments: TextSegment[] = [];

  for (let i = 0; i < sorted.length - 1; i += 1) {
    const start = sorted[i];
    const end = sorted[i + 1];
    if (end <= start) continue;

    const covering = quoted.filter((item) => item.start <= start && item.end >= end);
    segments.push({
      start,
      end,
      text: sourceText.slice(start, end),
      covering,
    });
  }

  return segments;
}

function getStatusBadge(status: ItemStatus): { icon: string; text: string; className: string } {
  switch (status) {
    case 'confirmed':
      return { icon: '✓', text: 'Confirmed', className: 'badge-confirmed' };
    case 'unclear':
      return { icon: '?', text: 'Unclear', className: 'badge-unclear' };
    case 'missing':
      return { icon: '○', text: 'Missing', className: 'badge-missing' };
  }
}

export function ReviewPanel({
  sourceText,
  items,
  rejectedCount,
  selectedItemId,
  onSelectItem,
}: ReviewPanelProps) {
  const spanRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  const segments = useMemo(() => buildSegments(sourceText, items), [sourceText, items]);

  const counts = useMemo(() => {
    let confirmed = 0;
    let unclear = 0;
    let missing = 0;
    for (const item of items) {
      if (item.status === 'confirmed') confirmed += 1;
      else if (item.status === 'unclear') unclear += 1;
      else missing += 1;
    }
    return { confirmed, unclear, missing };
  }, [items]);

  useEffect(() => {
    if (!selectedItemId) return;
    const targetEl = spanRefs.current[selectedItemId];
    if (targetEl) {
      targetEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [selectedItemId]);

  return (
    <section className="card" aria-labelledby="review-heading">
      <div className="panel-header">
        <div>
          <h2 id="review-heading" className="panel-title">
            2. Quote-Locked Evidence Review
          </h2>
          <p className="panel-hint">
            Click any item to jump to its verified quote. Unverified phrases are automatically rejected ({rejectedCount} rejected).
          </p>
        </div>
        <div className="summary-pills" aria-label="Analysis counts">
          <span className="status-badge badge-confirmed">✓ Confirmed: {counts.confirmed}</span>
          <span className="status-badge badge-unclear">? Unclear: {counts.unclear}</span>
          <span className="status-badge badge-missing">○ Missing: {counts.missing}</span>
        </div>
      </div>

      <div className="two-panel-grid">
        <div className="source-pane" aria-label="Original request with highlighted quotes">
          <h3 className="subpanel-title">Original Client Text</h3>
          <div className="highlighted-source">
            {segments.map((seg) => {
              if (seg.covering.length === 0) {
                return <span key={`${seg.start}-${seg.end}`}>{seg.text}</span>;
              }

              // Most specific covering item (shortest span)
              const primary = [...seg.covering].sort(
                (a, b) => (a.end! - a.start!) - (b.end! - b.start!),
              )[0];
              const isSelected = seg.covering.some((c) => c.id === selectedItemId);
              const hasUnclear = seg.covering.some((c) => c.status === 'unclear');
              const hasConfirmed = seg.covering.some((c) => c.status === 'confirmed');

              const classes = ['quote-span'];
              if (hasConfirmed) classes.push('quote-span-confirmed');
              if (hasUnclear) classes.push('quote-span-unclear');
              if (isSelected) classes.push('quote-span-active');

              return (
                <button
                  key={`${seg.start}-${seg.end}`}
                  type="button"
                  ref={(el) => {
                    for (const item of seg.covering) {
                      if (!spanRefs.current[item.id] || item.id === primary.id) {
                        spanRefs.current[item.id] = el;
                      }
                    }
                  }}
                  className={classes.join(' ')}
                  onClick={() => onSelectItem(primary.id)}
                  title={seg.covering.map((c) => `${c.status.toUpperCase()}: ${c.label}`).join(' | ')}
                >
                  {seg.text}
                </button>
              );
            })}
          </div>
          <div className="legend-row" aria-label="Highlight legend">
            <span className="legend-item">
              <span className="legend-swatch swatch-confirmed" aria-hidden="true">✓</span>
              Confirmed quote
            </span>
            <span className="legend-item">
              <span className="legend-swatch swatch-unclear" aria-hidden="true">?</span>
              Unclear / vague wording
            </span>
          </div>
        </div>

        <div className="items-pane" aria-label="Detected items">
          <h3 className="subpanel-title">Extracted Items &amp; Gaps</h3>
          <ul className="item-list">
            {items.map((item) => {
              const badge = getStatusBadge(item.status);
              const isSelected = item.id === selectedItemId;
              const isQuoted = item.quote !== null && item.start !== null && item.end !== null;

              return (
                <li
                  key={item.id}
                  className={`item-card ${isSelected ? 'item-card-selected' : ''}`}
                >
                  <div className="item-card-top">
                    <span className={`status-badge ${badge.className}`}>
                      <span aria-hidden="true">{badge.icon}</span> {badge.text}
                    </span>
                    <span className="kind-tag">{item.kind}</span>
                    {isQuoted && (
                      <span className="quote-lock-tag" title={`Verified offsets ${item.start}–${item.end}`}>
                        Quote-Locked ({item.start}–{item.end})
                      </span>
                    )}
                  </div>

                  <div className="item-label">{item.label}</div>

                  {isQuoted ? (
                    <button
                      type="button"
                      className="quote-jump-btn"
                      onClick={() => onSelectItem(item.id)}
                    >
                      Quote: “{item.quote}”
                    </button>
                  ) : (
                    <div className="missing-value">To be confirmed · Not stated in request</div>
                  )}

                  <p className="item-reason">{item.reason}</p>

                  {item.readings && (
                    <div className="readings-grid" aria-label="Possible interpretations">
                      <div className="reading-box">
                        <span className="reading-heading">Reading A</span>
                        <span>{item.readings[0]}</span>
                      </div>
                      <div className="reading-box">
                        <span className="reading-heading">Reading B</span>
                        <span>{item.readings[1]}</span>
                      </div>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      </div>
    </section>
  );
}
