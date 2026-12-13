import { useState, type ChangeEvent } from 'react';
import { Globe, Loader2 } from 'lucide-react';
import { MAIN_DEMO_REQUEST, SAMPLE_REQUESTS } from '../data/examples';
import { useSpeechDictation } from '../hooks/useSpeechDictation';
import { apiFetch } from '../services/api';
import type { PathwayContext, ProjectPathway, UploadedDesignAsset } from '../types/brief';

interface IntakeWorkspaceProps {
  pathway: ProjectPathway;
  requestText: string;
  pathwayContext: PathwayContext;
  onChangeText: (next: string) => void;
  onChangeContext: (next: PathwayContext) => void;
  onChangePathway: (next: ProjectPathway) => void;
  onAnalyse: (textOverride?: string, urlContextOverride?: string) => void;
  onBackToStart: () => void;
}

const OBSERVABLE_UI_ELEMENTS = [
  'Top navigation / header',
  'Hero banner & CTA',
  'Product / portfolio gallery',
  'Contact / enquiry form',
  'Pricing table',
  'Login / signup screen',
  'Shopping cart / checkout',
  'Dashboard / sidebar layout',
];

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function IntakeWorkspace({
  pathway,
  requestText,
  pathwayContext,
  onChangeText,
  onChangeContext,
  onChangePathway,
  onAnalyse,
  onBackToStart,
}: IntakeWorkspaceProps) {
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [inspectingUrl, setInspectingUrl] = useState(false);
  const [urlNotice, setUrlNotice] = useState<string | null>(null);
  const { supported, listening, error: speechError, toggle } = useSpeechDictation((transcript) => {
    const joined = requestText.trim() ? `${requestText.trim()} ${transcript}` : transcript;
    onChangeText(joined);
  });

  const inspectSubmittedUrl = async (rawUrl?: string): Promise<string> => {
    const target = (rawUrl ?? pathwayContext.existingUrl ?? '').trim();
    if (!target) return pathwayContext.inspectedUrlSummary || '';
    setInspectingUrl(true);
    setUrlNotice(null);
    const resp = await apiFetch<{
      inspected: boolean;
      url?: string;
      hostname?: string;
      pathHints?: string[];
      title?: string | null;
      description?: string | null;
      headings?: string[];
      note?: string;
    }>('/public/inspect-url', {
      method: 'POST',
      body: JSON.stringify({ url: target }),
    });
    setInspectingUrl(false);

    if (!resp.ok) {
      setUrlNotice(resp.data.error || 'Could not inspect URL; using URL keywords.');
      return target;
    }

    const parts = [
      resp.data.hostname || '',
      (resp.data.pathHints || []).join(' '),
      resp.data.title || '',
      resp.data.description || '',
      ...(resp.data.headings || []),
    ]
      .filter(Boolean)
      .join(' · ');

    const nextCtx: PathwayContext = {
      ...pathwayContext,
      existingUrl: resp.data.url || target,
      inspectedUrlTitle: resp.data.title || resp.data.hostname || undefined,
      inspectedUrlHeadings: resp.data.headings || [],
      inspectedUrlSummary: parts || target,
    };
    onChangeContext(nextCtx);
    setUrlNotice(
      resp.data.title
        ? `Inspected "${resp.data.title}" (${resp.data.hostname}) — domain context synced cleanly.`
        : resp.data.note || `URL context captured from ${resp.data.hostname || target}.`,
    );
    return parts || target;
  };

  const handleImageUpload = (event: ChangeEvent<HTMLInputElement>) => {
    const files = event.target.files;
    if (!files || files.length === 0) return;
    setUploadError(null);

    const file = files[0];
    if (!file.type.startsWith('image/')) {
      setUploadError('Please upload a PNG, JPG, WebP, or SVG image file.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setUploadError('Image exceeds 5 MB. Choose a smaller screenshot or sketch.');
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      const img = new Image();
      img.onload = () => {
        const asset: UploadedDesignAsset = {
          name: file.name,
          sizeLabel: formatBytes(file.size),
          dataUrl,
          width: img.naturalWidth,
          height: img.naturalHeight,
          observedElements: [],
        };
        onChangeContext({
          ...pathwayContext,
          designAssets: [...(pathwayContext.designAssets ?? []), asset],
        });
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
    event.target.value = '';
  };

  const toggleObservedElement = (assetIndex: number, element: string) => {
    const assets = [...(pathwayContext.designAssets ?? [])];
    const target = assets[assetIndex];
    if (!target) return;
    const exists = target.observedElements.includes(element);
    assets[assetIndex] = {
      ...target,
      observedElements: exists
        ? target.observedElements.filter((e) => e !== element)
        : [...target.observedElements, element],
    };
    onChangeContext({ ...pathwayContext, designAssets: assets });
  };

  const handleDocumentUpload = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const content = typeof reader.result === 'string' ? reader.result.trim() : '';
      if (content) {
        const joined = requestText.trim() ? `${requestText.trim()}\n\n${content}` : content;
        onChangeText(joined);
      }
    };
    reader.readAsText(file);
    event.target.value = '';
  };

  const handleSubmitImprove = async () => {
    const parts: string[] = [];
    if (requestText.trim()) parts.push(requestText.trim());
    if (pathwayContext.improvementGoals?.trim()) {
      parts.push(`Improve my existing website: ${pathwayContext.improvementGoals.trim()}`);
    }
    if (pathwayContext.specificProblems?.trim()) {
      parts.push(`Specific problems: ${pathwayContext.specificProblems.trim()}`);
    }
    const urlSummary = pathwayContext.existingUrl?.trim() ? await inspectSubmittedUrl(pathwayContext.existingUrl) : '';
    const combined = parts.join('. ').trim() || (pathwayContext.existingUrl?.trim() ? `Improve existing website ${pathwayContext.existingUrl.trim()}` : '');
    onChangeText(combined);
    onAnalyse(combined, urlSummary);
  };

  const handleAnalyseClicked = async () => {
    if (pathway === 'improve_existing' && !requestText.trim()) {
      await handleSubmitImprove();
      return;
    }
    const urlSummary = pathwayContext.existingUrl?.trim() ? await inspectSubmittedUrl(pathwayContext.existingUrl) : pathwayContext.inspectedUrlSummary;
    onAnalyse(requestText, urlSummary);
  };

  return (
    <section className="intake-container" aria-labelledby="intake-heading">
      <div className="intake-top-bar">
        <button type="button" className="btn btn-ghost btn-sm" onClick={onBackToStart}>
          ← Change starting point
        </button>

        <div className="pathway-switcher" role="tablist" aria-label="Project starting point">
          <button
            type="button"
            role="tab"
            aria-selected={pathway === 'new_project'}
            className={`tab-pill ${pathway === 'new_project' ? 'tab-pill-active' : ''}`}
            onClick={() => onChangePathway('new_project')}
          >
            Build New
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={pathway === 'design_sketch'}
            className={`tab-pill ${pathway === 'design_sketch' ? 'tab-pill-active' : ''}`}
            onClick={() => onChangePathway('design_sketch')}
          >
            Design / Sketch
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={pathway === 'improve_existing'}
            className={`tab-pill ${pathway === 'improve_existing' ? 'tab-pill-active' : ''}`}
            onClick={() => onChangePathway('improve_existing')}
          >
            Improve Site
          </button>
        </div>
      </div>

      <div className="composer-card">
        <div className="composer-header">
          <h2 id="intake-heading" className="panel-title">
            {pathway === 'new_project' && 'Paste the client request'}
            {pathway === 'design_sketch' && 'Upload your design or sketch & describe the goal'}
            {pathway === 'improve_existing' && 'Describe what needs improving on your website'}
          </h2>
          <p className="panel-hint">
            {pathway === 'new_project' &&
              'ClariScope AI locks exact quotes first, then guides you through open questions one by one.'}
            {pathway === 'design_sketch' &&
              'Visible design elements are kept separate from confirmed requirements until you verify them.'}
            {pathway === 'improve_existing' &&
              'ClariScope AI builds the improvement brief strictly from your provided evidence without crawling external sites.'}
          </p>
        </div>

        {pathway === 'new_project' && (
          <div className="pathway-extra-box">
            <div className="upload-row">
              <label htmlFor="doc-upload-input" className="btn btn-secondary btn-sm">
                Upload supporting document (.txt / .md)
              </label>
              <input
                id="doc-upload-input"
                type="file"
                accept=".txt,.md,.json"
                className="sr-only"
                onChange={handleDocumentUpload}
              />
              <div className="flex flex-1 gap-2 min-w-[260px]">
                <input
                  type="url"
                  className="text-input flex-1"
                  placeholder="Optional website / reference URL (https://...)"
                  value={pathwayContext.existingUrl ?? ''}
                  onChange={(e) =>
                    onChangeContext({ ...pathwayContext, existingUrl: e.target.value })
                  }
                />
                <button
                  type="button"
                  disabled={inspectingUrl || !(pathwayContext.existingUrl || '').trim()}
                  onClick={() => inspectSubmittedUrl()}
                  className="btn btn-secondary btn-sm whitespace-nowrap inline-flex items-center gap-1"
                >
                  {inspectingUrl ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Globe className="w-3.5 h-3.5" />}
                  Inspect URL
                </button>
              </div>
            </div>
          </div>
        )}

        {pathway === 'design_sketch' && (
          <div className="pathway-extra-box">
            <div className="upload-row">
              <label htmlFor="design-upload-input" className="btn btn-secondary btn-sm">
                Upload wireframe / screenshot
              </label>
              <input
                id="design-upload-input"
                type="file"
                accept="image/png,image/jpeg,image/webp,image/svg+xml"
                className="sr-only"
                onChange={handleImageUpload}
              />
              <label htmlFor="design-camera-input" className="btn btn-secondary btn-sm">
                Camera capture (mobile)
              </label>
              <input
                id="design-camera-input"
                type="file"
                accept="image/*"
                capture="environment"
                className="sr-only"
                onChange={handleImageUpload}
              />
              <span className="micro-note">PNG, JPG, WebP, or SVG (max 5 MB)</span>
            </div>

            {uploadError && (
              <p className="inline-alert inline-alert-warning" role="status">
                {uploadError}
              </p>
            )}

            {(pathwayContext.designAssets ?? []).map((asset, idx) => (
              <div key={`${asset.name}-${idx}`} className="sketch-preview-card">
                <img src={asset.dataUrl} alt={`Uploaded sketch ${asset.name}`} className="sketch-thumb" />
                <div className="sketch-meta">
                  <div className="sketch-filename">
                    <strong>{asset.name}</strong> ({asset.sizeLabel}
                    {asset.width && asset.height ? ` · ${asset.width}×${asset.height}px` : ''})
                  </div>
                  <p className="micro-note">
                    Tag visible UI elements below (tracked as <strong>Observed — Needs Confirmation</strong>):
                  </p>
                  <div className="chip-select-wrap">
                    {OBSERVABLE_UI_ELEMENTS.map((el) => {
                      const active = asset.observedElements.includes(el);
                      return (
                        <button
                          key={el}
                          type="button"
                          className={`select-chip ${active ? 'select-chip-active' : ''}`}
                          onClick={() => toggleObservedElement(idx, el)}
                        >
                          {active ? `✓ ${el}` : el}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        {pathway === 'improve_existing' && (
          <div className="pathway-extra-grid">
            <div className="field-group">
              <label htmlFor="existing-url" className="field-label">
                Existing website URL (analyzed for domain & page context)
              </label>
              <div className="flex gap-2">
                <input
                  id="existing-url"
                  type="url"
                  className="text-input flex-1"
                  placeholder="https://example.com"
                  value={pathwayContext.existingUrl ?? ''}
                  onChange={(e) =>
                    onChangeContext({ ...pathwayContext, existingUrl: e.target.value })
                  }
                />
                <button
                  type="button"
                  disabled={inspectingUrl || !(pathwayContext.existingUrl || '').trim()}
                  onClick={() => inspectSubmittedUrl()}
                  className="btn btn-secondary btn-sm whitespace-nowrap inline-flex items-center gap-1"
                >
                  {inspectingUrl ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Globe className="w-3.5 h-3.5" />}
                  Inspect URL
                </button>
              </div>
            </div>
            <div className="field-group">
              <label htmlFor="expected-outcome" className="field-label">
                Expected outcome
              </label>
              <input
                id="expected-outcome"
                type="text"
                className="text-input"
                placeholder="e.g., Faster mobile booking flow and clearer pricing page"
                value={pathwayContext.expectedOutcome ?? ''}
                onChange={(e) =>
                  onChangeContext({ ...pathwayContext, expectedOutcome: e.target.value })
                }
              />
            </div>
            <div className="field-group">
              <label htmlFor="improve-goals" className="field-label">
                What would you like to improve?
              </label>
              <input
                id="improve-goals"
                type="text"
                className="text-input"
                placeholder="e.g., Make navigation user-friendly and update homepage layout"
                value={pathwayContext.improvementGoals ?? ''}
                onChange={(e) =>
                  onChangeContext({ ...pathwayContext, improvementGoals: e.target.value })
                }
              />
            </div>
            <div className="field-group">
              <label htmlFor="specific-problems" className="field-label">
                Specific problems or errors (optional)
              </label>
              <input
                id="specific-problems"
                type="text"
                className="text-input"
                placeholder="e.g., Contact form fails on mobile Safari"
                value={pathwayContext.specificProblems ?? ''}
                onChange={(e) =>
                  onChangeContext({ ...pathwayContext, specificProblems: e.target.value })
                }
              />
            </div>
          </div>
        )}

        <label htmlFor="client-request-input" className="field-label">
          {pathway === 'improve_existing'
            ? 'Client message or summary notes'
            : 'Client project message'}
        </label>
        <textarea
          id="client-request-input"
          className="request-textarea"
          rows={4}
          placeholder='e.g. "Build a modern website quickly."'
          value={requestText}
          onChange={(e) => onChangeText(e.target.value)}
        />

        {urlNotice && (
          <div className="inline-alert inline-alert-info" role="status">
            {urlNotice}
          </div>
        )}

        <div className="input-actions">
          <div className="action-group">
            <button
              type="button"
              className="btn btn-primary"
              disabled={inspectingUrl}
              onClick={handleAnalyseClicked}
            >
              {inspectingUrl ? 'Inspecting URL...' : 'Analyse Request →'}
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => {
                onChangeText(MAIN_DEMO_REQUEST);
                onAnalyse(MAIN_DEMO_REQUEST);
              }}
            >
              Load example
            </button>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => onChangeText('')}
            >
              Clear
            </button>
          </div>

          <button
            type="button"
            className={`btn ${listening ? 'btn-danger' : 'btn-secondary'}`}
            onClick={toggle}
            disabled={!supported}
            aria-pressed={listening}
          >
            {listening ? 'Stop mic' : 'Dictate (Mic)'}
          </button>
        </div>

        <div className="sample-row">
          <span className="sample-row-label">Test scenarios:</span>
          <div className="sample-chips">
            {SAMPLE_REQUESTS.map((sample) => (
              <button
                key={sample.id}
                type="button"
                className="sample-pill"
                onClick={() => {
                  onChangeText(sample.text);
                  onAnalyse(sample.text);
                }}
              >
                {sample.label}
              </button>
            ))}
          </div>
        </div>

        <p className="micro-note">
          {supported
            ? 'Speech dictation uses your browser’s Web Speech API (audio may be processed by your browser vendor).'
            : 'Browser dictation unavailable; paste or type the client message above.'}
        </p>

        {speechError && (
          <p className="inline-alert inline-alert-warning" role="status">
            {speechError}
          </p>
        )}
      </div>
    </section>
  );
}
