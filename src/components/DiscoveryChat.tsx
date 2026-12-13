import { useEffect, useMemo, useState } from 'react';
import { buildAnswerEvidenceText } from '../engine/discovery';
import type {
  ClarificationAnswer,
  DiscoveryQuestion,
  Item,
} from '../types/brief';

interface DiscoveryChatProps {
  sourceText: string;
  baseItems: Item[];
  queue: DiscoveryQuestion[];
  activeIndex: number;
  answers: ClarificationAnswer[];
  clientReplyText: string;
  selectedItemId: string | null;
  onSelectItem: (itemId: string) => void;
  onSaveAnswer: (answer: ClarificationAnswer) => void;
  onBack: () => void;
  onJumpToQuestion: (index: number) => void;
  onChangeClientReply: (reply: string) => void;
  onOpenBriefTab: () => void;
  onOpenBuildTab?: () => void;
  onDownloadPdf?: () => void;
  onDownloadWord?: () => void;
}

interface TextSegment {
  start: number;
  end: number;
  text: string;
  covering: Item[];
}

function buildSourceSegments(sourceText: string, items: Item[]): TextSegment[] {
  const quoted = items.filter(
    (item): item is Item & { start: number; end: number } =>
      item.source === 'request' &&
      typeof item.start === 'number' &&
      typeof item.end === 'number' &&
      item.end > item.start,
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
    segments.push({ start, end, text: sourceText.slice(start, end), covering });
  }
  return segments;
}

export function DiscoveryChat({
  sourceText,
  baseItems,
  queue,
  activeIndex,
  answers,
  clientReplyText,
  selectedItemId,
  onSelectItem,
  onSaveAnswer,
  onBack,
  onJumpToQuestion,
  onChangeClientReply,
  onOpenBriefTab,
  onOpenBuildTab,
  onDownloadPdf,
  onDownloadWord,
}: DiscoveryChatProps) {
  const activeQuestion = queue[activeIndex] ?? null;
  const existingAnswer = activeQuestion
    ? answers.find((a) => a.questionId === activeQuestion.id)
    : undefined;

  const [selectedOptions, setSelectedOptions] = useState<string[]>([]);
  const [customText, setCustomText] = useState('');
  const [dateValue, setDateValue] = useState('');
  const [urlValue, setUrlValue] = useState('');
  const [showReplyBox, setShowReplyBox] = useState(false);

  useEffect(() => {
    if (!activeQuestion) return;
    setSelectedOptions(existingAnswer?.selectedOptions ?? []);
    setCustomText(existingAnswer?.customText ?? '');
    setDateValue(existingAnswer?.dateValue ?? '');
    setUrlValue(existingAnswer?.urlValue ?? '');
  }, [activeQuestion?.id, existingAnswer]);

  const segments = useMemo(
    () => buildSourceSegments(sourceText, baseItems),
    [sourceText, baseItems],
  );

  const answeredCount = answers.filter((a) => !a.skipped).length;
  const totalCount = queue.length;
  const progressPct = totalCount > 0 ? Math.min(100, Math.round((Math.min(activeIndex, totalCount) / totalCount) * 100)) : 100;

  const toggleOption = (opt: string) => {
    if (!activeQuestion) return;
    if (activeQuestion.mode === 'single') {
      setSelectedOptions([opt]);
      return;
    }
    if (opt === 'Not decided yet') {
      setSelectedOptions(['Not decided yet']);
      return;
    }
    setSelectedOptions((prev) => {
      const cleaned = prev.filter((p) => p !== 'Not decided yet');
      return cleaned.includes(opt) ? cleaned.filter((p) => p !== opt) : [...cleaned, opt];
    });
  };

  const handleSubmitCurrent = (skip = false) => {
    if (!activeQuestion) return;
    const isNotDecided =
      !skip &&
      selectedOptions.length === 1 &&
      selectedOptions[0] === 'Not decided yet' &&
      !customText.trim();

    const draftAnswer = {
      questionId: activeQuestion.id,
      itemId: activeQuestion.itemId,
      category: activeQuestion.category,
      selectedOptions: skip ? [] : selectedOptions,
      customText: skip ? '' : customText,
      dateValue: skip ? '' : dateValue,
      urlValue: skip ? '' : urlValue,
      skipped: skip,
      notDecided: isNotDecided,
    };

    const evidenceText = skip ? '' : buildAnswerEvidenceText(draftAnswer);
    onSaveAnswer({
      ...draftAnswer,
      evidenceText,
    });
  };

  const canContinue =
    selectedOptions.length > 0 ||
    customText.trim().length > 0 ||
    dateValue.trim().length > 0 ||
    urlValue.trim().length > 0;

  return (
    <div className="discovery-column">
      {/* Preserved Original Request Strip */}
      <div className="evidence-strip" aria-label="Original client request">
        <div className="evidence-strip-header">
          <span className="evidence-strip-title">Original Client Request (Preserved)</span>
          <span className="legend-mini">
            <span className="dot-confirmed" /> Confirmed
            <span className="dot-unclear" /> Unclear
          </span>
        </div>
        <div className="highlighted-source compact-source">
          {segments.map((seg) => {
            if (seg.covering.length === 0) {
              return <span key={`${seg.start}-${seg.end}`}>{seg.text}</span>;
            }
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
                className={classes.join(' ')}
                onClick={() => onSelectItem(primary.id)}
                title={seg.covering.map((c) => c.label).join(' · ')}
              >
                {seg.text}
              </button>
            );
          })}
        </div>
      </div>

      {/* Conversational One-Question-at-a-Time Card */}
      {activeQuestion ? (
        <div className="question-stage-card" aria-live="polite">
          <div className="progress-row">
            <span className="progress-label">
              Question {activeIndex + 1} of {totalCount}
            </span>
            <span className="progress-stats">
              {answeredCount} answered
            </span>
          </div>
          <div className="progress-track" aria-hidden="true">
            <div className="progress-fill" style={{ width: `${progressPct}%` }} />
          </div>

          {activeQuestion.quoteContext && (
            <div className="quote-context-chip">
              From original request: “{activeQuestion.quoteContext}”
            </div>
          )}

          <h3 className="discovery-prompt">{activeQuestion.prompt}</h3>
          <p className="discovery-helper">{activeQuestion.helperText}</p>

          <div
            className="option-list"
            role={activeQuestion.mode === 'multi' ? 'group' : 'radiogroup'}
            aria-label={activeQuestion.prompt}
          >
            {activeQuestion.options.map((opt) => {
              const checked = selectedOptions.includes(opt);
              return (
                <button
                  key={opt}
                  type="button"
                  className={`option-card ${checked ? 'option-card-selected' : ''}`}
                  aria-pressed={checked}
                  onClick={() => toggleOption(opt)}
                >
                  <span className="option-indicator" aria-hidden="true">
                    {activeQuestion.mode === 'multi'
                      ? checked ? '☑' : '☐'
                      : checked ? '●' : '○'}
                  </span>
                  <span>{opt}</span>
                </button>
              );
            })}
          </div>

          {activeQuestion.allowsDatePicker && selectedOptions.includes('A specific date') && (
            <div className="conditional-input-box">
              <label htmlFor="discovery-date-picker" className="field-label">
                Select target date
              </label>
              <input
                id="discovery-date-picker"
                type="date"
                className="text-input"
                value={dateValue}
                onChange={(e) => setDateValue(e.target.value)}
              />
            </div>
          )}

          {activeQuestion.allowsUrlInput && selectedOptions.includes('Reference website available') && (
            <div className="conditional-input-box">
              <label htmlFor="discovery-url-input" className="field-label">
                Reference website URL
              </label>
              <input
                id="discovery-url-input"
                type="url"
                className="text-input"
                placeholder="https://example.com"
                value={urlValue}
                onChange={(e) => setUrlValue(e.target.value)}
              />
            </div>
          )}

          {activeQuestion.allowsCustomInput && (
            <div className="custom-answer-box">
              <label htmlFor="discovery-custom-input" className="field-label">
                Or add exact client words / custom detail
              </label>
              <input
                id="discovery-custom-input"
                type="text"
                className="text-input"
                placeholder="e.g., Five pages, deadline 20 December 2026"
                value={customText}
                onChange={(e) => setCustomText(e.target.value)}
              />
            </div>
          )}

          <div className="discovery-nav">
            <div className="action-group">
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={onBack}
                disabled={activeIndex === 0}
              >
                ← Back
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => handleSubmitCurrent(true)}
              >
                Skip
              </button>
            </div>

            <button
              type="button"
              className="btn btn-primary"
              onClick={() => handleSubmitCurrent(false)}
              disabled={!canContinue}
            >
              {activeIndex === totalCount - 1 ? 'Finish Discovery →' : 'Continue →'}
            </button>
          </div>
        </div>
      ) : (
        <div className="question-stage-card discovery-done-card">
          <div className="done-badge">✓ Conversation complete</div>
          <h3 className="discovery-prompt">All questions answered — Ready to Export &amp; Build!</h3>
          <p className="discovery-helper">
            Download your styled Colored Report (PDF or Word) with headings &amp; charts, visualize Before/After UI, or launch your app build directly below.
          </p>
          <div className="flex flex-wrap gap-2 pt-2">
            {onDownloadPdf && (
              <button type="button" className="btn btn-secondary btn-sm" onClick={onDownloadPdf}>
                Download Colored PDF
              </button>
            )}
            {onDownloadWord && (
              <button type="button" className="btn btn-secondary btn-sm" onClick={onDownloadWord}>
                Download Colored Word (.doc)
              </button>
            )}
            <button type="button" className="btn btn-secondary btn-sm" onClick={onOpenBriefTab}>
              View 13-Section Brief
            </button>
            {onOpenBuildTab && (
              <button type="button" className="btn btn-primary btn-sm" onClick={onOpenBuildTab}>
                Visualize &amp; Build App Now →
              </button>
            )}
          </div>
          {totalCount > 0 && (
            <div className="mt-3">
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => onJumpToQuestion(totalCount - 1)}
              >
                ← Edit last answer
              </button>
            </div>
          )}
        </div>
      )}

      {/* Answered History Chips */}
      {answers.length > 0 && (
        <div className="history-card">
          <div className="history-header">Clarification Timeline (click any to edit)</div>
          <ul className="history-list">
            {answers.map((ans) => {
              const qIdx = queue.findIndex((q) => q.id === ans.questionId);
              const qObj = qIdx >= 0 ? queue[qIdx] : null;
              if (!qObj) return null;
              return (
                <li key={ans.questionId}>
                  <button
                    type="button"
                    className={`history-chip ${qIdx === activeIndex ? 'history-chip-active' : ''}`}
                    onClick={() => onJumpToQuestion(qIdx)}
                  >
                    <span className="history-q">{qObj.category.replace(/_/g, ' ')}:</span>{' '}
                    <span className="history-a">
                      {ans.skipped
                        ? 'Skipped'
                        : ans.notDecided
                          ? 'Not decided yet'
                          : ans.evidenceText}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {/* Optional Follow-up Client Reply Merge */}
      <div className="reply-drawer">
        <button
          type="button"
          className="reply-drawer-toggle"
          onClick={() => setShowReplyBox((v) => !v)}
          aria-expanded={showReplyBox}
        >
          <span>{showReplyBox ? '▾' : '▸'} Paste a follow-up client reply (WhatsApp / email)</span>
        </button>
        {showReplyBox && (
          <div className="reply-drawer-body">
            <label htmlFor="client-reply-input" className="field-label">
              Client reply text (verified separately via Quote Lock)
            </label>
            <textarea
              id="client-reply-input"
              className="request-textarea"
              rows={3}
              placeholder='e.g. "We need 5 pages with contact form by 20 December 2026. Budget is $2,000."'
              value={clientReplyText}
              onChange={(e) => onChangeClientReply(e.target.value)}
            />
            <p className="micro-note">
              Facts extracted from the reply are marked <strong>Client reply</strong> and never mixed with the original request.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
