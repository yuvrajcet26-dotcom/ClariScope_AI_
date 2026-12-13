import { useState } from 'react';
import type { ClientQuestion, QuestionTier } from '../types/brief';

interface QuestionsPanelProps {
  questions: ClientQuestion[];
  onJumpToItem: (itemId: string) => void;
}

const TIER_META: Array<{ tier: QuestionTier; title: string; badgeClass: string }> = [
  { tier: 'must_ask_first', title: 'Must ask first', badgeClass: 'tier-badge-first' },
  { tier: 'ask_this_week', title: 'Ask this week', badgeClass: 'tier-badge-week' },
  { tier: 'can_decide_later', title: 'Can decide later', badgeClass: 'tier-badge-later' },
];

export function formatQuestionsForShare(questions: ClientQuestion[]): string {
  const lines: string[] = ['Hi! Quick questions so we can lock in the project brief:'];
  let n = 1;

  for (const meta of TIER_META) {
    const bucket = questions.filter((q) => q.tier === meta.tier);
    if (bucket.length === 0) continue;
    lines.push('', `${meta.title}:`);
    for (const q of bucket) {
      lines.push(`${n}. ${q.question}`);
      n += 1;
    }
  }

  return lines.join('\n');
}

export function QuestionsPanel({ questions, onJumpToItem }: QuestionsPanelProps) {
  const [selectedIds, setSelectedIds] = useState<Set<string> | null>(null);
  const [copied, setCopied] = useState(false);

  const isSelected = (id: string) => (selectedIds === null ? true : selectedIds.has(id));

  const toggleQuestion = (id: string) => {
    setSelectedIds((prev) => {
      const base = prev ?? new Set(questions.map((q) => q.id));
      const next = new Set(base);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const handleCopy = async () => {
    const activeQuestions = questions.filter((q) => isSelected(q.id));
    if (activeQuestions.length === 0) return;
    const text = formatQuestionsForShare(activeQuestions);
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  return (
    <section className="card" aria-labelledby="questions-heading">
      <div className="panel-header">
        <div>
          <h2 id="questions-heading" className="panel-title">
            4. Prioritised Client Questions
          </h2>
          <p className="panel-hint">
            Ranked by project risk. Uncheck any question you do not need, then copy for WhatsApp or email.
          </p>
        </div>
        <button
          type="button"
          className="btn btn-primary btn-sm"
          onClick={handleCopy}
          disabled={questions.filter((q) => isSelected(q.id)).length === 0}
        >
          {copied ? '✓ Questions copied' : 'Copy questions'}
        </button>
      </div>

      <div className="tiers-grid">
        {TIER_META.map((meta) => {
          const bucket = questions.filter((q) => q.tier === meta.tier);
          return (
            <div key={meta.tier} className="tier-column">
              <div className="tier-header">
                <span className={`tier-badge ${meta.badgeClass}`}>{meta.title}</span>
                <span className="tier-count">{bucket.length}</span>
              </div>

              {bucket.length === 0 ? (
                <p className="panel-hint">No items in this bucket.</p>
              ) : (
                <ul className="question-list">
                  {bucket.map((q) => (
                    <li key={q.id} className="question-card">
                      <label className="question-check-row">
                        <input
                          type="checkbox"
                          checked={isSelected(q.id)}
                          onChange={() => toggleQuestion(q.id)}
                        />
                        <span className="question-text">{q.question}</span>
                      </label>
                      <div className="question-meta">
                        <span className="question-reason">{q.reason}</span>
                        <button
                          type="button"
                          className="btn-link"
                          onClick={() => onJumpToItem(q.itemId)}
                        >
                          View item
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
