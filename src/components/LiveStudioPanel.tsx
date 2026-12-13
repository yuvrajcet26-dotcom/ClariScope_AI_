import { useMemo, useState } from 'react';
import {
  Cpu,
  Download,
  FileText,
  GitBranch,
  Layers,
  Mic,
  PlusCircle,
  Printer,
  Rocket,
  Sparkles,
  Wrench,
} from 'lucide-react';
import {
  buildDeliverablesChecklist,
  formatChecklistText,
  formatFullBriefMarkdown,
  formatFullBriefText,
  FULL_BRIEF_SECTION_META,
  type FullProjectBrief,
} from '../engine/briefBuilder';
import { useSpeechDictation } from '../hooks/useSpeechDictation';
import { apiFetch, type AuthUser } from '../services/api';
import { downloadColoredWordReport, openColoredPdfReport } from '../utils/reportExporter';
import { downloadZipFiles } from '../utils/zipBuilder';
import { VisualAppSimulator } from './VisualAppSimulator';
import type {
  AnalysisResult,
  ClientQuestion,
  InlineRequirementUpdate,
  Item,
  ItemSource,
  ItemStatus,
  PathwayContext,
  QuestionTier,
} from '../types/brief';

export type StudioTab = 'requirements' | 'brief' | 'checklist' | 'questions' | 'build_app';

interface LiveStudioPanelProps {
  analysis: AnalysisResult;
  pathwayContext: PathwayContext;
  activeTab: StudioTab;
  onChangeTab: (tab: StudioTab) => void;
  selectedItemId: string | null;
  onSelectItem: (id: string) => void;
  brief: FullProjectBrief;
  editedBriefKeys: Set<keyof FullProjectBrief>;
  onChangeBriefSection: (key: keyof FullProjectBrief, value: string) => void;
  onRegenerateSection: (key: keyof FullProjectBrief) => void;
  onRegenerateAllBrief: () => void;
  onInlineUpdate?: (update: InlineRequirementUpdate) => void;
  currentUser?: AuthUser | null;
  savedProjectId?: string | null;
  onEnsureSavedProject?: () => Promise<string | null>;
  onRequestSignIn?: () => void;
}

const QUESTION_TIER_META: Array<{ tier: QuestionTier; title: string; badgeClass: string }> = [
  { tier: 'must_ask_first', title: 'Must confirm first', badgeClass: 'tier-badge-first' },
  { tier: 'ask_this_week', title: 'Helpful to decide soon', badgeClass: 'tier-badge-week' },
  { tier: 'can_decide_later', title: 'Can decide later', badgeClass: 'tier-badge-later' },
];

function formatSourceLabel(source: ItemSource): string {
  if (source === 'clarification' || source === 'answered') return 'Your Answer';
  if (source === 'client_reply') return 'Your Update';
  return 'From Your Request';
}

function getStatusBadge(status: ItemStatus): {
  icon: string;
  text: string;
  className: string;
  cardTone: string;
} {
  switch (status) {
    case 'confirmed':
      return {
        icon: '✓',
        text: 'Understood',
        className: 'badge-confirmed',
        cardTone: 'border-[#6EE7B7] bg-[#ECFDF5]/55',
      };
    case 'unclear':
      return {
        icon: '?',
        text: 'Needs Double-Check',
        className: 'badge-unclear',
        cardTone: 'border-[#FCD34D] bg-[#FFFBEB]/70',
      };
    case 'missing':
      return {
        icon: '○',
        text: 'Still Needed',
        className: 'badge-missing',
        cardTone: 'border-[#93C5FD] bg-[#EFF6FF]/60',
      };
  }
}

function formatQuestionsText(questions: ClientQuestion[]): string {
  const lines: string[] = ['Hi! Here are a few quick questions to confirm before we begin:'];
  let n = 1;
  for (const meta of QUESTION_TIER_META) {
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

export function LiveStudioPanel({
  analysis,
  pathwayContext,
  activeTab,
  onChangeTab,
  selectedItemId,
  onSelectItem,
  brief,
  editedBriefKeys,
  onChangeBriefSection,
  onRegenerateSection,
  onRegenerateAllBrief,
  onInlineUpdate,
  currentUser,
  savedProjectId,
  onEnsureSavedProject,
  onRequestSignIn,
}: LiveStudioPanelProps) {
  const [reqFilter, setReqFilter] = useState<'all' | ItemStatus>('all');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [checkedTasks, setCheckedTasks] = useState<Record<string, boolean>>({});
  const [selectedQuestionIds, setSelectedQuestionIds] = useState<Set<string> | null>(null);
  const [showSuggestions, setShowSuggestions] = useState(false);

  // In-place editing & doubt input state per card (stays right in the same box!)
  const [inlineDrafts, setInlineDrafts] = useState<Record<string, string>>({});
  const [expandedEditBoxes, setExpandedEditBoxes] = useState<Record<string, boolean>>({});
  const [savedToastItem, setSavedToastItem] = useState<string | null>(null);
  const [micTargetId, setMicTargetId] = useState<string | null>(null);

  const { supported: micSupported, listening: micListening, toggle: toggleMic } = useSpeechDictation(
    (transcript) => {
      if (!micTargetId) return;
      setInlineDrafts((prev) => ({
        ...prev,
        [micTargetId]: prev[micTargetId]?.trim()
          ? `${prev[micTargetId].trim()} ${transcript}`
          : transcript,
      }));
    },
  );

  // Studio Application Builder state
  const [builderOption, setBuilderOption] = useState<'build_with_us' | 'docs' | 'preview'>('preview');
  const [builderLoading, setBuilderLoading] = useState(false);
  const [builderNotice, setBuilderNotice] = useState<string | null>(null);
  const [archPlan, setArchPlan] = useState<string>('');
  const [generatedDocs, setGeneratedDocs] = useState<string>('');
  const [generatedFiles, setGeneratedFiles] = useState<Array<{ path: string; content: string }>>([]);
  const [studioRepoInput, setStudioRepoInput] = useState('');
  const [studioGhToken, setStudioGhToken] = useState('');
  const [studioGhApproved, setStudioGhApproved] = useState(false);

  const counts = useMemo(() => {
    let confirmed = 0;
    let unclear = 0;
    let missing = 0;
    for (const item of analysis.items) {
      if (item.status === 'confirmed') confirmed += 1;
      else if (item.status === 'unclear') unclear += 1;
      else missing += 1;
    }
    return { confirmed, unclear, missing };
  }, [analysis.items]);

  const filteredItems = useMemo(() => {
    if (reqFilter === 'all') return analysis.items;
    return analysis.items.filter((i) => i.status === reqFilter);
  }, [analysis.items, reqFilter]);

  const deliverablesChecklist = useMemo(
    () =>
      buildDeliverablesChecklist(analysis.items).map((row) => ({
        ...row,
        checked: Boolean(checkedTasks[row.id]),
      })),
    [analysis.items, checkedTasks],
  );

  const completedChecklistCount = deliverablesChecklist.filter((r) => r.checked).length;

  const isQuestionChecked = (id: string) =>
    selectedQuestionIds === null ? true : selectedQuestionIds.has(id);

  const toggleQuestionChecked = (id: string) => {
    setSelectedQuestionIds((prev) => {
      const base = prev ?? new Set(analysis.questions.map((q) => q.id));
      const next = new Set(base);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const copyText = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(key);
      window.setTimeout(() => setCopiedId(null), 1800);
    } catch {
      setCopiedId(null);
    }
  };

  const downloadBriefMarkdown = () => {
    const md = formatFullBriefMarkdown(brief);
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'clariscope-project-brief.md';
    a.click();
    URL.revokeObjectURL(url);
  };

  const submitInPlaceBox = (item: Item, overrideValue?: string) => {
    const val = (overrideValue ?? inlineDrafts[item.id] ?? '').trim();
    if (!val || !onInlineUpdate) return;
    onInlineUpdate({
      itemId: item.id,
      category: item.category ?? 'features',
      mode: item.status === 'confirmed' ? 'add_detail' : 'clarify',
      text: val,
    });
    setInlineDrafts((prev) => ({ ...prev, [item.id]: '' }));
    if (item.status === 'confirmed') {
      setExpandedEditBoxes((prev) => ({ ...prev, [item.id]: false }));
    }
    setSavedToastItem(item.id);
    window.setTimeout(() => setSavedToastItem((cur) => (cur === item.id ? null : cur)), 2000);
  };

  const handleRunStudioBuild = async (mode: 'build_with_us' | 'docs' | 'preview') => {
    setBuilderOption(mode);
    setBuilderNotice(null);
    if (!currentUser) {
      setBuilderNotice('Sign in cleanly to generate & save live full-stack code via Google Gemini, Cloud APIs & Antigravity workflow.');
      return;
    }
    setBuilderLoading(true);
    let pid = savedProjectId ?? null;
    if (!pid && onEnsureSavedProject) {
      pid = await onEnsureSavedProject();
    }
    if (!pid) {
      setBuilderLoading(false);
      setBuilderNotice('Could not save project before building. Please click "Save to Workspace" above.');
      return;
    }

    const resp = await apiFetch<{
      maturityStage: string;
      architecturePlan: string;
      markdown: string;
      files: Array<{ path: string; content: string }>;
    }>(`/projects/${pid}/builder/generate`, {
      method: 'POST',
      body: JSON.stringify({
        option: mode === 'docs' ? 'complete_documentation' : mode === 'preview' ? 'visual_ui_preview' : 'build_with_us',
        appCategory: analysis.domainLabel || 'Custom Business Application',
        scopeApproved: true,
      }),
    });
    setBuilderLoading(false);
    if (!resp.ok) {
      setBuilderNotice(resp.data.error || 'Could not generate application files right now.');
      return;
    }
    setArchPlan(resp.data.architecturePlan || '');
    setGeneratedDocs(resp.data.markdown || '');
    setGeneratedFiles(resp.data.files || []);
    setBuilderNotice(
      `Ready! Prepared ${resp.data.files?.length || 0} full-stack project files (${resp.data.maturityStage}) tailored for ${analysis.domainLabel || 'your app'}.`,
    );
  };

  const handleSubmitBuildOrderToTeam = async () => {
    if (!currentUser) {
      onRequestSignIn?.();
      return;
    }
    setBuilderLoading(true);
    let pid = savedProjectId ?? null;
    if (!pid && onEnsureSavedProject) pid = await onEnsureSavedProject();
    if (!pid) {
      setBuilderLoading(false);
      return;
    }
    const resp = await apiFetch<{ buildRequestId: string; status: string }>(
      `/projects/${pid}/build-requests`,
      {
        method: 'POST',
        body: JSON.stringify({
          appType: analysis.domainLabel || 'Custom Application',
          proposedTimeline: 'Standard Sprint',
        }),
      },
    );
    setBuilderLoading(false);
    if (resp.ok) {
      setBuilderNotice(
        `Submitted Build Request (${resp.data.buildRequestId}) to ClariScope AI Team — Status: ${resp.data.status}. Track live progress in Dashboard.`,
      );
    } else {
      setBuilderNotice(resp.data.error || 'Could not submit build request.');
    }
  };

  const observedElements = (pathwayContext.designAssets ?? []).flatMap((a) =>
    a.observedElements.map((el) => ({ assetName: a.name, element: el })),
  );

  return (
    <div className="studio-column">
      <div className="studio-header">
        {/* Friendly Domain Detection Pill + Three Clear Status Colors */}
        <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#F3E8FF] text-[#6D28D9] text-xs font-bold">
            <Sparkles className="w-3.5 h-3.5" />
            App Type Detected: {analysis.domainLabel || 'General Web Application'}
          </div>
          {pathwayContext.existingUrl && (
            <span className="text-xs px-2.5 py-1 rounded-full bg-[#E0F2FE] text-[#075985] font-medium truncate max-w-xs">
              URL: {pathwayContext.existingUrl}
            </span>
          )}
        </div>

        <div className="studio-metrics">
          <span className="status-badge badge-confirmed" title="Green: Agent clearly understood these from your words">
            ✓ {counts.confirmed} Understood
          </span>
          <span className="status-badge badge-unclear" title="Amber: Words that could mean two different things — clarify inside the card">
            ? {counts.unclear} Double-Check
          </span>
          <span className="status-badge badge-missing" title="Blue: Important items not mentioned yet — answer or ask doubts right inside the card">
            ○ {counts.missing} Still Needed
          </span>
          <span className="lock-status-pill" title="Quote Lock enforces exact substring quotes">
            Quote Lock active ({analysis.rejectedCount} rejected)
          </span>
        </div>

        <div className="studio-tabs" role="tablist" aria-label="Live brief workspace views">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'requirements'}
            className={`studio-tab ${activeTab === 'requirements' ? 'studio-tab-active' : ''}`}
            onClick={() => onChangeTab('requirements')}
          >
            Requirements ({analysis.items.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'brief'}
            className={`studio-tab ${activeTab === 'brief' ? 'studio-tab-active' : ''}`}
            onClick={() => onChangeTab('brief')}
          >
            Project Plan
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'checklist'}
            className={`studio-tab ${activeTab === 'checklist' ? 'studio-tab-active' : ''}`}
            onClick={() => onChangeTab('checklist')}
          >
            Checklist ({deliverablesChecklist.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'questions'}
            className={`studio-tab ${activeTab === 'questions' ? 'studio-tab-active' : ''}`}
            onClick={() => onChangeTab('questions')}
          >
            Questions ({analysis.questions.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'build_app'}
            className={`studio-tab ${activeTab === 'build_app' ? 'studio-tab-active bg-[#7C3AED]! text-white!' : 'text-[#6D28D9] font-bold'}`}
            onClick={() => onChangeTab('build_app')}
          >
            Print & Build App ✨
          </button>
        </div>
      </div>

      {/* TAB 1: LIVE REQUIREMENTS — EASY IN-PLACE THREE-COLOR INTERACTION */}
      {activeTab === 'requirements' && (
        <div className="studio-body" role="tabpanel" aria-label="Live requirements">
          <div className="p-3 rounded-xl bg-[#FFFDF9] border border-[#E9E2F5] text-xs text-[#4C4563] mb-3">
            <strong>Easy Guide:</strong> Review any color card below and type updates or doubts{' '}
            <strong>right inside that same box</strong> — no need to scroll back up to the top.
          </div>

          <div className="filter-bar">
            {(['all', 'confirmed', 'unclear', 'missing'] as const).map((filterKey) => (
              <button
                key={filterKey}
                type="button"
                className={`filter-pill ${reqFilter === filterKey ? 'filter-pill-active' : ''}`}
                onClick={() => setReqFilter(filterKey)}
              >
                {filterKey === 'all'
                  ? `All (${analysis.items.length})`
                  : filterKey === 'confirmed'
                    ? `Understood (${counts.confirmed})`
                    : filterKey === 'unclear'
                      ? `Double-Check (${counts.unclear})`
                      : `Still Needed (${counts.missing})`}
              </button>
            ))}
          </div>

          <ul className="item-list space-y-3">
            {filteredItems.map((item: Item) => {
              const badge = getStatusBadge(item.status);
              const isSelected = item.id === selectedItemId;
              const isQuoted = item.quote !== null && item.start !== null && item.end !== null;
              const showGreenInput = item.status === 'confirmed' ? Boolean(expandedEditBoxes[item.id]) : true;
              const draftVal = inlineDrafts[item.id] ?? '';

              return (
                <li
                  key={item.id}
                  className={`rounded-2xl border p-4 transition ${badge.cardTone} ${
                    isSelected ? 'ring-2 ring-[#7C3AED]' : ''
                  }`}
                >
                  <div className="item-card-top">
                    <span className={`status-badge ${badge.className}`}>
                      <span aria-hidden="true">{badge.icon}</span> {badge.text}
                    </span>
                    <span className="kind-tag">
                      {(item.category ?? item.kind).replace(/_/g, ' ')}
                    </span>
                    {item.status !== 'missing' && (
                      <span
                        className={`source-tag ${
                          item.source === 'request' ? 'source-request' : 'source-clarification'
                        }`}
                      >
                        {formatSourceLabel(item.source)}
                      </span>
                    )}
                    {isQuoted && (
                      <span className="quote-lock-tag" title={`Exact words from offsets ${item.start}–${item.end}`}>
                        Verified quote ({item.start}–{item.end})
                      </span>
                    )}
                  </div>

                  <div className="item-label mt-1.5 text-sm font-bold text-[#1F1B2E]">{item.label}</div>

                  {isQuoted ? (
                    <button
                      type="button"
                      className="quote-jump-btn mt-1"
                      onClick={() => onSelectItem(item.id)}
                    >
                      Your exact words: “{item.quote}”
                    </button>
                  ) : (
                    <div className="text-xs font-medium text-[#1E40AF] mt-1">
                      Not answered yet · Type your requirement or doubt directly below
                    </div>
                  )}

                  <p className="item-reason text-xs text-[#4C4563] mt-1">{item.reason}</p>

                  {item.readings && (
                    <div className="readings-grid mt-2" aria-label="Quick meanings">
                      <button
                        type="button"
                        onClick={() => submitInPlaceBox(item, item.readings![0])}
                        className="reading-box text-left hover:border-[#7C3AED] transition"
                      >
                        <span className="reading-heading">Click to choose Option A</span>
                        <span>{item.readings[0]}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => submitInPlaceBox(item, item.readings![1])}
                        className="reading-box text-left hover:border-[#7C3AED] transition"
                      >
                        <span className="reading-heading">Click to choose Option B</span>
                        <span>{item.readings[1]}</span>
                      </button>
                    </div>
                  )}

                  {item.options && item.options.length > 0 && item.status !== 'confirmed' && (
                    <div className="flex flex-wrap gap-1.5 mt-2">
                      {item.options
                        .filter((opt) => opt !== 'Not decided yet')
                        .slice(0, 4)
                        .map((opt) => (
                          <button
                            key={opt}
                            type="button"
                            onClick={() =>
                              setInlineDrafts((prev) => ({
                                ...prev,
                                [item.id]: prev[item.id]?.trim()
                                  ? `${prev[item.id].trim()}, ${opt}`
                                  : opt,
                              }))
                            }
                            className="px-2.5 py-1 rounded-full bg-white border border-[#CBD5E1] text-[11px] font-semibold text-[#1F1B2E] hover:bg-[#F3E8FF]"
                          >
                            + {opt}
                          </button>
                        ))}
                    </div>
                  )}

                  {/* Green box toggle button so users can add/update even when already understood */}
                  {item.status === 'confirmed' && onInlineUpdate && (
                    <div className="mt-2">
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedEditBoxes((prev) => ({ ...prev, [item.id]: !prev[item.id] }))
                        }
                        className="text-xs font-semibold text-[#065F46] inline-flex items-center gap-1 hover:underline"
                      >
                        <PlusCircle className="w-3.5 h-3.5" />
                        {showGreenInput
                          ? 'Hide update box'
                          : 'Got this right, want to add or update another detail here?'}
                      </button>
                    </div>
                  )}

                  {/* IN-PLACE BOX FOR UPDATING, CLARIFYING OR ASKING A DOUBT RIGHT HERE */}
                  {onInlineUpdate && showGreenInput && (
                    <div className="mt-2.5 pt-2.5 border-t border-black/10 space-y-2">
                      <div className="flex gap-2 items-start">
                        <textarea
                          rows={2}
                          placeholder={
                            item.status === 'confirmed'
                              ? 'Add another requirement detail or update for this item right here...'
                              : 'Type your clarification, decision, or doubt right inside this box...'
                          }
                          value={draftVal}
                          onChange={(e) =>
                            setInlineDrafts((prev) => ({ ...prev, [item.id]: e.target.value }))
                          }
                          className="flex-1 px-3 py-2 rounded-xl border border-[#D5C8EB] bg-white text-xs text-[#1F1B2E]"
                        />
                        <div className="flex flex-col gap-1.5">
                          <button
                            type="button"
                            disabled={!draftVal.trim()}
                            onClick={() => submitInPlaceBox(item)}
                            className="px-3.5 py-2 rounded-xl bg-[#7C3AED] text-white text-xs font-semibold hover:bg-[#6D28D9] whitespace-nowrap"
                          >
                            {item.status === 'confirmed' ? 'Add Update' : 'Save Answer'}
                          </button>
                          {micSupported && (
                            <button
                              type="button"
                              onClick={() => {
                                setMicTargetId(item.id);
                                toggleMic();
                              }}
                              title="Speak clarification directly into this box"
                              className={`px-2.5 py-1.5 rounded-xl border text-[11px] font-semibold inline-flex items-center justify-center gap-1 ${
                                micListening && micTargetId === item.id
                                  ? 'bg-[#FEE2E2] border-[#FECACA] text-[#991B1B]'
                                  : 'bg-white border-[#E9E2F5] text-[#4C4563]'
                              }`}
                            >
                              <Mic className="w-3 h-3" />
                              {micListening && micTargetId === item.id ? 'Stop' : 'Mic'}
                            </button>
                          )}
                        </div>
                      </div>
                      {savedToastItem === item.id && (
                        <div className="text-[11px] font-semibold text-[#166534]">
                          ✓ Updated directly in place and synced with your Project Plan & Checklist!
                        </div>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>

          {observedElements.length > 0 && (
            <div className="separate-drawer mt-4">
              <div className="separate-drawer-title">
                Observed Sketch Elements (Waiting for Your Confirmation)
              </div>
              <p className="micro-note">
                Tagged from uploaded design files — kept separate until you confirm them.
              </p>
              <ul className="suggestion-list">
                {observedElements.map((obs, idx) => (
                  <li key={`${obs.assetName}-${obs.element}-${idx}`} className="suggestion-row">
                    <strong>{obs.element}</strong> <span>— observed in {obs.assetName}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {(analysis.suggestions?.length ?? 0) > 0 && (
            <div className="separate-drawer mt-4">
              <button
                type="button"
                className="reply-drawer-toggle"
                onClick={() => setShowSuggestions((v) => !v)}
              >
                {showSuggestions ? '▾' : '▸'} Helpful Suggestions for {analysis.domainLabel || 'Your App'} (Optional — {analysis.suggestions?.length})
              </button>
              {showSuggestions && (
                <ul className="suggestion-list">
                  {analysis.suggestions!.map((sug) => (
                    <li key={sug.id} className="suggestion-row">
                      <strong>{sug.title}</strong>
                      <div className="micro-note">{sug.rationale}</div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: 13-SECTION PROJECT PLAN */}
      {activeTab === 'brief' && (
        <div className="studio-body" role="tabpanel" aria-label="13-section project brief">
          <div className="studio-toolbar">
            <p className="panel-hint">
              Updates automatically as you fill answers inside each card. Anything unanswered stays “To be confirmed”.
            </p>
            <div className="action-group">
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => copyText('full-brief', formatFullBriefText(brief))}
              >
                {copiedId === 'full-brief' ? '✓ Brief copied' : 'Copy entire brief'}
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={downloadBriefMarkdown}
              >
                Export .md
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm inline-flex items-center gap-1"
                onClick={() => window.print()}
              >
                <Printer className="w-3.5 h-3.5" /> Print Docs
              </button>
              {editedBriefKeys.size > 0 && (
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={onRegenerateAllBrief}
                >
                  Regenerate all
                </button>
              )}
            </div>
          </div>

          <div className="brief-sections-list">
            {FULL_BRIEF_SECTION_META.map((sec) => {
              const value = brief[sec.key];
              const isTbc = value.trim().toLowerCase() === 'to be confirmed';
              const isEdited = editedBriefKeys.has(sec.key);
              const inputId = `full-brief-${sec.key}`;

              return (
                <div key={sec.key} className="brief-section-card">
                  <div className="brief-section-head">
                    <label htmlFor={inputId} className="brief-field-label">
                      {sec.number}. {sec.label}
                      {isEdited && <span className="edited-pill">Edited</span>}
                    </label>
                    <div className="action-group">
                      {isEdited && (
                        <button
                          type="button"
                          className="btn-link"
                          onClick={() => onRegenerateSection(sec.key)}
                        >
                          Sync from confirmed
                        </button>
                      )}
                      <button
                        type="button"
                        className="btn-link"
                        onClick={() => copyText(`sec-${sec.key}`, `${sec.number}. ${sec.label}\n${value}`)}
                      >
                        {copiedId === `sec-${sec.key}` ? 'Copied' : 'Copy'}
                      </button>
                    </div>
                  </div>
                  <textarea
                    id={inputId}
                    rows={sec.rows}
                    className={`brief-input ${isTbc ? 'brief-input-tbc' : ''}`}
                    value={value}
                    onChange={(e) => onChangeBriefSection(sec.key, e.target.value)}
                  />
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 3: INTERACTIVE DELIVERABLES CHECKLIST */}
      {activeTab === 'checklist' && (
        <div className="studio-body" role="tabpanel" aria-label="Deliverables checklist">
          <div className="studio-toolbar">
            <span className="panel-hint">
              {completedChecklistCount} of {deliverablesChecklist.length} project tasks completed
            </span>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() =>
                copyText('checklist', formatChecklistText(deliverablesChecklist))
              }
            >
              {copiedId === 'checklist' ? '✓ Checklist copied' : 'Copy checklist'}
            </button>
          </div>

          <ul className="checklist-list">
            {deliverablesChecklist.map((row) => (
              <li key={row.id} className="checklist-item interactive-check">
                <label className="question-check-row">
                  <input
                    type="checkbox"
                    checked={row.checked}
                    onChange={() =>
                      setCheckedTasks((prev) => ({ ...prev, [row.id]: !prev[row.id] }))
                    }
                  />
                  <span className={row.checked ? 'task-done-text' : ''}>{row.text}</span>
                </label>
                {row.sourceLabel && (
                  <span className="kind-tag">{row.sourceLabel}</span>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* TAB 4: CLIENT QUESTION GENERATOR */}
      {activeTab === 'questions' && (
        <div className="studio-body" role="tabpanel" aria-label="Client questions">
          <div className="studio-toolbar">
            <p className="panel-hint">
              Domain-aware questions ({analysis.domainLabel || 'General'}) for any open items.
            </p>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={analysis.questions.filter((q) => isQuestionChecked(q.id)).length === 0}
              onClick={() =>
                copyText(
                  'questions',
                  formatQuestionsText(
                    analysis.questions.filter((q) => isQuestionChecked(q.id)),
                  ),
                )
              }
            >
              {copiedId === 'questions' ? '✓ Questions copied' : 'Copy selected questions'}
            </button>
          </div>

          {analysis.questions.length === 0 ? (
            <div className="done-empty-box">
              ✓ Every tracked decision is clarified! Click &ldquo;Print &amp; Build App ✨&rdquo; below to print or build.
            </div>
          ) : (
            <div className="questions-stack">
              {QUESTION_TIER_META.map((meta) => {
                const bucket = analysis.questions.filter((q) => q.tier === meta.tier);
                if (bucket.length === 0) return null;
                return (
                  <div key={meta.tier} className="tier-column">
                    <div className="tier-header">
                      <span className={`tier-badge ${meta.badgeClass}`}>{meta.title}</span>
                      <span className="tier-count">{bucket.length}</span>
                    </div>
                    <ul className="question-list">
                      {bucket.map((q) => (
                        <li key={q.id} className="question-card">
                          <label className="question-check-row">
                            <input
                              type="checkbox"
                              checked={isQuestionChecked(q.id)}
                              onChange={() => toggleQuestionChecked(q.id)}
                            />
                            <span className="question-text">{q.question}</span>
                          </label>
                          <div className="question-meta">
                            <span className="question-reason">{q.reason}</span>
                            <button
                              type="button"
                              className="btn-link"
                              onClick={() => {
                                onSelectItem(q.itemId);
                                onChangeTab('requirements');
                              }}
                            >
                              Answer right inside card →
                            </button>
                          </div>
                        </li>
                      ))}
                    </ul>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 5: PRINT REPORT (COLORED PDF/WORD) & BUILD APPLICATION WITH US (BEFORE/AFTER UI + GITHUB + VERCEL ZIP) */}
      {activeTab === 'build_app' && (() => {
        const confirmedItems = analysis.items.filter((i) => i.status === 'confirmed');
        const unresolvedItems = analysis.items.filter((i) => i.status !== 'confirmed');
        const appTitle = (brief.overview || '').slice(0, 56) || analysis.domainLabel || 'ClariScope App';
        const slug = appTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'clariscope-app';

        const effectiveExportFiles: Array<{ path: string; content: string }> =
          generatedFiles.length > 0
            ? generatedFiles
            : [
                {
                  path: 'package.json',
                  content: JSON.stringify(
                    {
                      name: slug,
                      version: '1.0.0',
                      private: true,
                      type: 'module',
                      scripts: { dev: 'vite --port 5174 --open', build: 'vite build' },
                      dependencies: { react: '^19.0.0', 'react-dom': '^19.0.0' },
                      devDependencies: { '@vitejs/plugin-react': '^4.3.4', vite: '^6.1.0' },
                    },
                    null,
                    2,
                  ),
                },
                {
                  path: 'index.html',
                  content: `<!doctype html>\n<html lang="en">\n  <head><meta charset="UTF-8" /><meta name="viewport" content="width=device-width, initial-scale=1.0" /><title>${appTitle.replace(/</g, '&lt;')}</title></head>\n  <body><div id="root"></div><script type="module" src="/src/main.tsx"></script></body>\n</html>\n`,
                },
                {
                  path: 'vite.config.ts',
                  content: `import { defineConfig } from 'vite';\nimport react from '@vitejs/plugin-react';\nexport default defineConfig({ plugins: [react()], server: { port: 5174, open: true } });\n`,
                },
                {
                  path: 'src/main.tsx',
                  content: `import { StrictMode } from 'react';\nimport { createRoot } from 'react-dom/client';\nimport App from './App';\ncreateRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);\n`,
                },
                {
                  path: 'vercel.json',
                  content: JSON.stringify(
                    {
                      version: 2,
                      buildCommand: 'npm run build',
                      outputDirectory: 'dist',
                      rewrites: [{ source: '/(.*)', destination: '/index.html' }],
                    },
                    null,
                    2,
                  ),
                },
                {
                  path: 'docs/SPECIFICATION.md',
                  content: formatFullBriefMarkdown(brief),
                },
                {
                  path: 'src/App.tsx',
                  content: `export default function App() {\n  return <main style={{fontFamily:'system-ui',padding:24}}><h1>${appTitle.replace(/`/g, '')}</h1><ul>${confirmedItems.map((c) => `<li>${c.label.replace(/</g, '&lt;')}</li>`).join('')}</ul></main>;\n}\n`,
                },
                {
                  path: 'push-to-github.bat',
                  content: `@echo off\ncd /d "%~dp0"\nset /p GH_URL="Enter GitHub Repo URL: "\ngit init\ngit branch -M main\ngit add .\ngit commit -m "Build from ClariScope AI"\ngit remote add origin "%GH_URL%"\ngit push -u origin main\npause\n`,
                },
                {
                  path: 'deploy-to-vercel.bat',
                  content: `@echo off\ncd /d "%~dp0"\ncall npm.cmd install\ncall npm.cmd run build\ncall npx.cmd vercel --prod\npause\n`,
                },
              ];

        const handleStudioGitHubPush = async () => {
          if (!studioRepoInput.trim()) {
            setBuilderNotice('Enter your GitHub repository name or full URL (e.g. https://github.com/you/my-app).');
            return;
          }
          if (!currentUser) {
            onRequestSignIn?.();
            return;
          }
          setBuilderLoading(true);
          let pid = savedProjectId ?? null;
          if (!pid && onEnsureSavedProject) pid = await onEnsureSavedProject();
          if (!pid) {
            setBuilderLoading(false);
            return;
          }
          const resp = await apiFetch<{ message: string; repoUrl: string | null }>(
            `/projects/${pid}/builder/github`,
            {
              method: 'POST',
              body: JSON.stringify({
                repoName: studioRepoInput.trim(),
                files: effectiveExportFiles,
                userApproved: studioGhApproved,
                oauthToken: studioGhToken.trim() || undefined,
              }),
            },
          );
          setBuilderLoading(false);
          setBuilderNotice(resp.data.repoUrl ? `Pushed to ${resp.data.repoUrl}: ${resp.data.message}` : resp.data.message);
        };

        return (
          <div className="studio-body space-y-4" role="tabpanel" aria-label="Print and build application">
            <div className="p-4 rounded-2xl bg-gradient-to-r from-[#F3E8FF] via-[#FCE7F3]/70 to-[#E0F2FE]/70 border border-[#DDD6FE] space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-base font-bold text-[#1F1B2E] flex items-center gap-1.5">
                    <Rocket className="w-4 h-4 text-[#7C3AED]" />
                    Official Reports, Before/After Visualization &amp; Application Builder
                  </h3>
                  <p className="text-xs text-[#4C4563]">
                    Domain: <strong>{analysis.domainLabel || 'Custom Application'}</strong> · {counts.confirmed} Understood · Antigravity-Engineered Workflow + Google Gemini + Cloud APIs
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => openColoredPdfReport(analysis, brief, deliverablesChecklist)}
                    className="px-3 py-2 rounded-xl bg-[#7C3AED] text-white text-xs font-bold inline-flex items-center gap-1.5 hover:bg-[#6D28D9]"
                  >
                    <Printer className="w-3.5 h-3.5" /> Colored PDF Report
                  </button>
                  <button
                    type="button"
                    onClick={() => downloadColoredWordReport(analysis, brief, deliverablesChecklist)}
                    className="px-3 py-2 rounded-xl bg-white border border-[#D5C8EB] text-xs font-bold text-[#1F1B2E] inline-flex items-center gap-1.5 hover:bg-[#FAF5FF]"
                  >
                    <FileText className="w-3.5 h-3.5 text-[#7C3AED]" /> Colored Word (.doc)
                  </button>
                  <button
                    type="button"
                    onClick={downloadBriefMarkdown}
                    className="px-3 py-2 rounded-xl bg-white border border-[#D5C8EB] text-xs font-semibold text-[#1F1B2E] inline-flex items-center gap-1.5 hover:bg-[#FAF5FF]"
                  >
                    <Download className="w-3.5 h-3.5 text-[#7C3AED]" /> .md
                  </button>
                </div>
              </div>
            </div>

            {/* 3 Direct Builder Mode Tiles */}
            <div className="grid sm:grid-cols-3 gap-2.5">
              <button
                type="button"
                onClick={() => setBuilderOption('preview')}
                className={`p-3.5 rounded-2xl border text-left transition ${
                  builderOption === 'preview'
                    ? 'border-[#7C3AED] bg-[#F3E8FF]/60'
                    : 'border-[#E9E2F5] bg-white hover:bg-[#FAF5FF]'
                }`}
              >
                <div className="font-bold text-xs flex items-center gap-1.5 text-[#6D28D9]">
                  <Cpu className="w-4 h-4" /> 1. UI Before / After Visualization
                </div>
                <p className="text-[11px] text-[#4C4563] mt-1">
                  Interactive Landing, Sign Up, Sign In &amp; Working App UI (Before &amp; After build).
                </p>
              </button>

              <button
                type="button"
                disabled={builderLoading}
                onClick={() => handleRunStudioBuild('build_with_us')}
                className={`p-3.5 rounded-2xl border text-left transition ${
                  builderOption === 'build_with_us'
                    ? 'border-[#7C3AED] bg-[#F3E8FF]/60'
                    : 'border-[#E9E2F5] bg-white hover:bg-[#FAF5FF]'
                }`}
              >
                <div className="font-bold text-xs flex items-center gap-1.5 text-[#6D28D9]">
                  <Wrench className="w-4 h-4" /> 2. Build Application Now
                </div>
                <p className="text-[11px] text-[#4C4563] mt-1">
                  Generate full-stack frontend, backend APIs, database schema &amp; tests cleanly.
                </p>
              </button>

              <button
                type="button"
                disabled={builderLoading}
                onClick={() => handleRunStudioBuild('docs')}
                className={`p-3.5 rounded-2xl border text-left transition ${
                  builderOption === 'docs'
                    ? 'border-[#7C3AED] bg-[#F3E8FF]/60'
                    : 'border-[#E9E2F5] bg-white hover:bg-[#FAF5FF]'
                }`}
              >
                <div className="font-bold text-xs flex items-center gap-1.5 text-[#6D28D9]">
                  <Layers className="w-4 h-4" /> 3. Full Technical Docs
                </div>
                <p className="text-[11px] text-[#4C4563] mt-1">
                  Generate PRD, SRS, API specs, SQL schema &amp; acceptance tests.
                </p>
              </button>
            </div>

            {builderNotice && (
              <div className="p-3 rounded-xl bg-[#E0F2FE] border border-[#BAE6FD] text-xs text-[#075985] flex flex-wrap items-center justify-between gap-2">
                <span>{builderNotice}</span>
                {!currentUser && onRequestSignIn && (
                  <button
                    type="button"
                    onClick={onRequestSignIn}
                    className="px-3 py-1.5 rounded-lg bg-[#7C3AED] text-white font-semibold"
                  >
                    Sign In to Build &amp; Push
                  </button>
                )}
              </div>
            )}

            {/* INTERACTIVE VISUALIZATION (UI BEFORE BUILDING vs UI AFTER BUILDING) */}
            <VisualAppSimulator
              appTitle={appTitle}
              domain={analysis.domain}
              domainLabel={analysis.domainLabel}
              confirmedItems={confirmedItems}
              unresolvedItems={unresolvedItems}
              isBuilt={generatedFiles.length > 0}
            />

            {/* DIRECT GITHUB REPO PUSH & VERCEL DEPLOY-READY FOLDER (.ZIP) */}
            <div className="p-4 rounded-2xl border border-[#DDD6FE] bg-[#FFFDF9] space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="font-bold text-sm flex items-center gap-1.5 text-[#1F1B2E]">
                    <GitBranch className="w-4 h-4 text-[#7C3AED]" />
                    Push to Your GitHub Repository &amp; Download Vercel Deploy-Ready Folder
                  </h4>
                  <p className="text-[11px] text-[#5B5470]">
                    Enter your GitHub repo URL/slug to commit &amp; push files via GitHub REST API, or download the complete Vercel Deploy-Ready ZIP folder with <code>.bat</code> launchers.
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => downloadZipFiles(`${slug}-github-ready.zip`, effectiveExportFiles)}
                    className="px-3.5 py-2 rounded-xl bg-white border border-[#D5C8EB] text-[#6D28D9] text-xs font-bold inline-flex items-center gap-1.5 hover:bg-[#FAF5FF]"
                  >
                    <Download className="w-3.5 h-3.5" /> GitHub ZIP (.bat)
                  </button>
                  <button
                    type="button"
                    onClick={() => downloadZipFiles(`${slug}-vercel-deploy-ready.zip`, effectiveExportFiles)}
                    className="px-3.5 py-2 rounded-xl bg-[#DCFCE7] text-[#166534] border border-[#6EE7B7] text-xs font-bold inline-flex items-center gap-1.5 hover:bg-[#BBF7D0]"
                  >
                    <Download className="w-3.5 h-3.5" /> Vercel Deploy ZIP (.bat)
                  </button>
                </div>
              </div>

              <div className="grid sm:grid-cols-2 gap-2 text-xs">
                <input
                  value={studioRepoInput}
                  onChange={(e) => setStudioRepoInput(e.target.value)}
                  placeholder="Enter your GitHub Repo (e.g. https://github.com/user/my-app)"
                  className="px-3 py-2 rounded-xl border border-[#E9E2F5] bg-white"
                />
                <input
                  type="password"
                  value={studioGhToken}
                  onChange={(e) => setStudioGhToken(e.target.value)}
                  placeholder="Optional GitHub Token (uses server/OAuth token if blank)"
                  className="px-3 py-2 rounded-xl border border-[#E9E2F5] bg-white"
                />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <label className="flex items-center gap-1.5 text-[#4C4563]">
                  <input
                    type="checkbox"
                    checked={studioGhApproved}
                    onChange={(e) => setStudioGhApproved(e.target.checked)}
                  />
                  I authorize ClariScope AI to push generated files to this GitHub repository
                </label>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={builderLoading}
                    onClick={handleStudioGitHubPush}
                    className="px-4 py-2 rounded-xl bg-[#7C3AED] text-white font-semibold hover:bg-[#6D28D9]"
                  >
                    Push All Files to GitHub →
                  </button>
                  <button
                    type="button"
                    disabled={builderLoading}
                    onClick={handleSubmitBuildOrderToTeam}
                    className="px-3.5 py-2 rounded-xl bg-[#9D174D] text-white font-semibold hover:bg-[#831843]"
                  >
                    {builderLoading ? 'Working...' : 'Submit Build Request to ClariScope Team'}
                  </button>
                </div>
              </div>
            </div>

            {archPlan && (
              <div className="space-y-1.5">
                <div className="text-xs font-bold text-[#6D28D9]">AI Architecture &amp; Engineering Plan</div>
                <pre className="p-3.5 rounded-2xl bg-[#FAF5FF] border border-[#E9E2F5] text-xs whitespace-pre-wrap text-[#1F1B2E]">
                  {archPlan}
                </pre>
              </div>
            )}

            {generatedDocs && (
              <div className="space-y-1.5">
                <div className="text-xs font-bold text-[#6D28D9]">Generated Specification Documentation</div>
                <pre className="p-3.5 rounded-2xl bg-[#1F1B2E] text-[#F3E8FF] text-xs overflow-x-auto whitespace-pre-wrap">
                  {generatedDocs}
                </pre>
              </div>
            )}

            {generatedFiles.length > 0 && (
              <div className="grid sm:grid-cols-3 gap-2 text-xs">
                {generatedFiles.map((f) => (
                  <div key={f.path} className="p-2.5 rounded-xl bg-[#F1F5F9] border border-[#E2E8F0] font-mono">
                    {f.path} ({f.content.length} chars)
                  </div>
                ))}
              </div>
            )}
          </div>
        );
      })()}

      {/* ALWAYS-VISIBLE ACTION BAR AFTER ANALYSIS / DOCUMENTATION */}
      {activeTab !== 'build_app' && (
        <div className="mt-4 p-4 rounded-2xl bg-gradient-to-r from-[#FFFDF9] via-[#F3E8FF]/60 to-[#FCE7F3]/50 border border-[#DDD6FE] flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-[#4C4563]">
            <strong className="text-[#1F1B2E] block text-sm">Finished reviewing requirements or conversation?</strong>
            Download Colored PDF/Word report or launch <strong>Before/After UI &amp; App Builder</strong> right here.
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => openColoredPdfReport(analysis, brief, deliverablesChecklist)}
              className="px-3 py-2 rounded-xl border border-[#D5C8EB] bg-white text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-[#FAF5FF]"
            >
              <Printer className="w-3.5 h-3.5 text-[#7C3AED]" /> Colored PDF
            </button>
            <button
              type="button"
              onClick={() => downloadColoredWordReport(analysis, brief, deliverablesChecklist)}
              className="px-3 py-2 rounded-xl border border-[#D5C8EB] bg-white text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-[#FAF5FF]"
            >
              <FileText className="w-3.5 h-3.5 text-[#7C3AED]" /> Colored Word
            </button>
            <button
              type="button"
              onClick={() => {
                onChangeTab('build_app');
                handleRunStudioBuild('build_with_us');
              }}
              className="px-4 py-2 rounded-xl bg-[#7C3AED] text-white text-xs font-bold inline-flex items-center gap-1.5 hover:bg-[#6D28D9]"
            >
              <Rocket className="w-3.5 h-3.5" /> Build Application With Us →
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
