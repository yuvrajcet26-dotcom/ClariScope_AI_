import { useState } from 'react';
import {
  BRIEF_FIELD_META,
  buildChecklistRows,
  formatBriefText,
  formatChecklistText,
  type BriefDraft,
} from '../engine/briefBuilder';
import type { Item } from '../types/brief';

interface BriefPanelProps {
  items: Item[];
  draft: BriefDraft;
  onChangeField: (key: keyof BriefDraft, value: string) => void;
}

export function BriefPanel({ items, draft, onChangeField }: BriefPanelProps) {
  const [copiedTarget, setCopiedTarget] = useState<'brief' | 'checklist' | null>(null);
  const checklistRows = buildChecklistRows(items);

  const handleCopy = async (kind: 'brief' | 'checklist') => {
    const text =
      kind === 'brief' ? formatBriefText(draft) : formatChecklistText(checklistRows);
    try {
      await navigator.clipboard.writeText(text);
      setCopiedTarget(kind);
      window.setTimeout(() => setCopiedTarget(null), 1800);
    } catch {
      setCopiedTarget(null);
    }
  };

  return (
    <section className="card" aria-labelledby="brief-heading">
      <div className="panel-header">
        <div>
          <h2 id="brief-heading" className="panel-title">
            3. Editable Draft Brief &amp; Checklist
          </h2>
          <p className="panel-hint">
            Populated strictly from Confirmed quotes. Unsettled fields remain “To be confirmed” until answered.
          </p>
        </div>
        <div className="action-group">
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => handleCopy('brief')}
          >
            {copiedTarget === 'brief' ? '✓ Brief copied' : 'Copy brief'}
          </button>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => handleCopy('checklist')}
          >
            {copiedTarget === 'checklist' ? '✓ Checklist copied' : 'Copy checklist'}
          </button>
        </div>
      </div>

      <div className="brief-two-col">
        <div className="brief-fields">
          {BRIEF_FIELD_META.map((field) => {
            const inputId = `brief-field-${field.key}`;
            const val = draft[field.key];
            const isTbc = val.trim().toLowerCase() === 'to be confirmed';

            return (
              <div key={field.key} className="brief-field-row">
                <label htmlFor={inputId} className="brief-field-label">
                  {field.label}
                </label>
                {field.rows && field.rows > 1 ? (
                  <textarea
                    id={inputId}
                    rows={field.rows}
                    className={`brief-input ${isTbc ? 'brief-input-tbc' : ''}`}
                    value={val}
                    onChange={(e) => onChangeField(field.key, e.target.value)}
                  />
                ) : (
                  <input
                    id={inputId}
                    type="text"
                    className={`brief-input ${isTbc ? 'brief-input-tbc' : ''}`}
                    value={val}
                    onChange={(e) => onChangeField(field.key, e.target.value)}
                  />
                )}
              </div>
            );
          })}
        </div>

        <div className="checklist-box" aria-label="Scope verification checklist">
          <h3 className="subpanel-title">Verification Checklist</h3>
          <ul className="checklist-list">
            {checklistRows.map((row) => (
              <li key={row.id} className="checklist-item">
                <span
                  className={`check-marker ${row.checked ? 'check-done' : 'check-open'}`}
                  aria-hidden="true"
                >
                  {row.checked ? '✓' : '☐'}
                </span>
                <span>{row.text}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}
