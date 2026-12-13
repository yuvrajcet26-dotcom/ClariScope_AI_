import { useState } from 'react';
import {
  CheckCircle2,
  CloudUpload,
  Cpu,
  Download,
  Eye,
  FileCode2,
  FileText,
  GitBranch,
  Printer,
  Rocket,
  Send,
  Wrench,
} from 'lucide-react';
import { apiFetch } from '../services/api';
import { downloadZipFiles } from '../utils/zipBuilder';
import { RobotMascot } from './RobotMascot';
import type { RequirementRow } from './RequirementResolutionWorkspace';
import { VisualAppSimulator } from './VisualAppSimulator';

interface ApplicationBuilderPanelProps {
  projectId: string | null;
  projectTitle: string;
  requirements: RequirementRow[];
}

const APP_CATEGORIES = [
  'Custom Application',
  'Business Management',
  'Education & Student Portal',
  'Inventory & Stock Management',
  'Billing & Payment Management',
  'Appointment Booking',
  'Event Management',
  'E-Commerce Storefront',
  'Customer Relationship Management (CRM)',
  'Personal Productivity',
  'Task & Project Management',
  'Employee Management',
  'Healthcare Administration Workflow',
  'Food Ordering & Delivery',
  'Travel & Booking',
  'Finance & Expense Tracking',
  'Communication & Collaboration',
];

export function ApplicationBuilderPanel({
  projectId,
  projectTitle,
  requirements,
}: ApplicationBuilderPanelProps) {
  const [activeOption, setActiveOption] = useState<
    'print' | 'docs' | 'preview' | 'build_with_us' | 'github_ready' | 'deploy_ready'
  >('build_with_us');
  const [appCategory, setAppCategory] = useState(APP_CATEGORIES[0]);
  const [scopeApproved, setScopeApproved] = useState(true);
  const [proposedTimeline, setProposedTimeline] = useState('2-3 weeks');

  const [generatedMd, setGeneratedMd] = useState<string>('');
  const [archPlan, setArchPlan] = useState<string>('');
  const [maturityStage, setMaturityStage] = useState<string>('UI Preview');
  const [orchestrationInfo, setOrchestrationInfo] = useState<{
    primaryProvider: string;
    reviewProvider: string | null;
    reviewSummary: string | null;
    usedFallback: boolean;
  } | null>(null);

  const [generatedFiles, setGeneratedFiles] = useState<Array<{ path: string; content: string }>>([]);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [repoName, setRepoName] = useState('');
  const [githubTokenInput, setGithubTokenInput] = useState('');
  const [githubApproved, setGithubApproved] = useState(false);
  const [vercelApproved, setVercelApproved] = useState(false);

  const confirmed = requirements.filter((r) => r.status === 'confirmed');
  const unresolved = requirements.filter((r) => r.status !== 'confirmed');

  const downloadColoredWordSummary = () => {
    const html = `<!DOCTYPE html><html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word"><head><meta charset="utf-8"><title>${projectTitle}</title></head><body style="font-family:'Segoe UI',Arial,sans-serif;background:#FFFDF9;padding:24px;"><div style="background:#F3E8FF;padding:18px;border-radius:10px;border-left:6px solid #7C3AED;"><h1 style="color:#4C1D95;margin:0;">${projectTitle || 'ClariScope AI Project Specification'}</h1><p style="color:#9D174D;font-weight:bold;">ClariScope AI · Nothing Without a Quote. | Category: ${appCategory}</p></div><h2 style="color:#065F46;">Confirmed Requirements (${confirmed.length})</h2><ul>${confirmed.map((c) => `<li><b>${c.title}</b> — &ldquo;${c.quote}&rdquo;</li>`).join('')}</ul><h2 style="color:#92400E;">Open / To Be Confirmed (${unresolved.length})</h2><ul>${unresolved.map((u) => `<li><b>${u.title}</b> (${u.reason})</li>`).join('')}</ul>${generatedMd ? `<h2 style="color:#6D28D9;">Full Documentation</h2><pre style="background:#FAF5FF;padding:12px;">${generatedMd}</pre>` : ''}</body></html>`;
    const blob = new Blob(['\ufeff', html], { type: 'application/msword;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(projectTitle || 'clariscope-app').replace(/[^A-Za-z0-9]+/g, '-')}-Colored-Report.doc`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleGenerate = async (option: string) => {
    setStatusMsg(null);
    if (!projectId) {
      setStatusMsg('Save or select a backend project first to run the Application Builder.');
      return;
    }
    const resp = await apiFetch<{
      maturityStage: string;
      architecturePlan: string;
      orchestration: typeof orchestrationInfo;
      markdown: string;
      files: Array<{ path: string; content: string }>;
    }>(`/projects/${projectId}/builder/generate`, {
      method: 'POST',
      body: JSON.stringify({ option, appCategory, scopeApproved }),
    });
    if (resp.ok) {
      setGeneratedMd(resp.data.markdown);
      setArchPlan(resp.data.architecturePlan || '');
      setMaturityStage(resp.data.maturityStage || 'Prototype');
      setOrchestrationInfo(resp.data.orchestration || null);
      setGeneratedFiles(resp.data.files || []);
      setStatusMsg(
        `Generated ${resp.data.files?.length || 0} full-stack files (${resp.data.maturityStage}) via ${resp.data.orchestration?.primaryProvider}.`,
      );
    } else {
      setStatusMsg(resp.data.error || 'Generation failed.');
    }
  };

  const handleSubmitBuildRequest = async () => {
    if (!projectId) {
      setStatusMsg('Save or select a backend project first.');
      return;
    }
    const resp = await apiFetch<{ buildRequestId: string; status: string }>(
      `/projects/${projectId}/build-requests`,
      {
        method: 'POST',
        body: JSON.stringify({ appType: appCategory, proposedTimeline }),
      },
    );
    if (resp.ok) {
      setStatusMsg(
        `Build Request ${resp.data.buildRequestId} submitted (${resp.data.status}) to the Six-Member Owner Control Center for review & approval.`,
      );
    } else {
      setStatusMsg(resp.data.error || 'Could not submit build request.');
    }
  };

  const handlePushGitHub = async () => {
    if (!projectId) return;
    if (!repoName.trim()) {
      setStatusMsg('Enter your GitHub repository name or full URL (e.g. https://github.com/username/my-app) before pushing.');
      return;
    }
    const resp = await apiFetch<{ message: string; repoUrl: string | null }>(
      `/projects/${projectId}/builder/github`,
      {
        method: 'POST',
        body: JSON.stringify({
          repoName: repoName.trim(),
          files: generatedFiles,
          userApproved: githubApproved,
          oauthToken: githubTokenInput.trim() || undefined,
        }),
      },
    );
    setStatusMsg(resp.data.repoUrl ? `Pushed to GitHub: ${resp.data.repoUrl} — ${resp.data.message}` : resp.data.message);
  };

  const handleVercelDeploy = async () => {
    if (!projectId) return;
    const resp = await apiFetch<{ message: string; deploymentUrl: string | null }>(
      `/projects/${projectId}/builder/vercel`,
      {
        method: 'POST',
        body: JSON.stringify({
          target: 'preview',
          userApproved: vercelApproved,
          files: generatedFiles.map((f) => ({ file: f.path, data: f.content })),
        }),
      },
    );
    setStatusMsg(resp.data.deploymentUrl ? `Preview URL: ${resp.data.deploymentUrl}` : resp.data.message);
  };

  const OPTIONS = [
    { id: 'print', label: 'Print Report', icon: Printer },
    { id: 'docs', label: 'Complete Documentation', icon: FileCode2 },
    { id: 'preview', label: 'Visual UI Preview', icon: Eye },
    { id: 'build_with_us', label: 'Build App With Us', icon: Wrench },
    { id: 'github_ready', label: 'GitHub-Ready App', icon: GitBranch },
    { id: 'deploy_ready', label: 'Deploy-Ready App', icon: Rocket },
  ] as const;

  return (
    <div className="space-y-6">
      <div className="cs-card p-5 flex flex-wrap items-center justify-between gap-4 bg-gradient-to-r from-[#FFFDF9] to-[#E0F2FE]/40">
        <div className="space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <h3 className="text-xl font-bold">AI Application Builder — {projectTitle || 'Active Project'}</h3>
            <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-[#F3E8FF] text-[#6D28D9]">
              Stage: {maturityStage}
            </span>
          </div>
          <p className="text-sm text-[#4C4563]">
            {confirmed.length} Quote-Locked requirement(s) · {unresolved.length} unresolved item(s) kept separate. Multi-LLM Orchestrator routes across Gemini, Groq & Claude.
          </p>
        </div>
        <RobotMascot role="user_assist" mood="working" size="sm" caption="Builder Agent" />
      </div>

      {/* Category & Owner Approval Submission Bar */}
      <div className="cs-card p-4 flex flex-wrap items-center justify-between gap-3 bg-[#FAF5FF]/60">
        <div className="flex flex-wrap items-center gap-2">
          <label className="text-xs font-bold text-[#6D28D9]">Application Category:</label>
          <select
            value={appCategory}
            onChange={(e) => setAppCategory(e.target.value)}
            className="px-3 py-1.5 rounded-xl border border-[#E9E2F5] bg-white text-xs font-semibold"
          >
            {APP_CATEGORIES.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
          <input
            value={proposedTimeline}
            onChange={(e) => setProposedTimeline(e.target.value)}
            placeholder="Target timeline"
            className="px-3 py-1.5 rounded-xl border border-[#E9E2F5] bg-white text-xs w-32"
          />
          <label className="text-xs flex items-center gap-1.5">
            <input type="checkbox" checked={scopeApproved} onChange={(e) => setScopeApproved(e.target.checked)} />
            Approve Scope
          </label>
        </div>
        <button
          type="button"
          onClick={handleSubmitBuildRequest}
          className="px-4 py-2 rounded-xl bg-[#9D174D] text-white text-xs font-semibold inline-flex items-center gap-1.5"
        >
          <Send className="w-3.5 h-3.5" /> Submit Build Request to Owner Team
        </button>
      </div>

      {/* 6 Options Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {OPTIONS.map((opt) => (
          <button
            key={opt.id}
            type="button"
            onClick={() => setActiveOption(opt.id)}
            className={`p-3.5 rounded-2xl border flex flex-col items-center gap-2 text-center transition ${
              activeOption === opt.id
                ? 'bg-[#F3E8FF] border-[#7C3AED] text-[#6D28D9]'
                : 'bg-white border-[#E9E2F5] text-[#4C4563] hover:bg-[#FAF5FF]'
            }`}
          >
            <opt.icon className="w-5 h-5" />
            <span className="text-xs font-semibold">{opt.label}</span>
          </button>
        ))}
      </div>

      {statusMsg && (
        <div className="p-3 rounded-2xl bg-[#E0F2FE] text-[#075985] text-sm border border-[#BAE6FD]">
          {statusMsg}
        </div>
      )}

      {orchestrationInfo && (
        <div className="cs-card p-4 text-xs space-y-1 bg-[#DCFCE7]/40 border-[#BBF7D0]">
          <div className="font-bold text-[#166534] flex items-center gap-1.5">
            <Cpu className="w-4 h-4" /> Multi-LLM Orchestration Report
          </div>
          <div>
            Primary Provider: <strong>{orchestrationInfo.primaryProvider}</strong>
            {orchestrationInfo.reviewProvider ? ` · Independent Reviewer: ${orchestrationInfo.reviewProvider}` : ''}
            {orchestrationInfo.usedFallback ? ' · Deterministic fallback active (no fabricated LLM call)' : ''}
          </div>
          {orchestrationInfo.reviewSummary && (
            <div className="text-[#14532D] whitespace-pre-wrap">{orchestrationInfo.reviewSummary}</div>
          )}
        </div>
      )}

      <div className="cs-card p-6 space-y-4">
        {activeOption === 'print' && (
          <div className="space-y-4">
            <div className="flex flex-wrap justify-between items-center gap-2">
              <h4 className="font-bold">Official Colored Report (PDF &amp; Word .doc)</h4>
              <div className="flex gap-2">
                <button type="button" onClick={downloadColoredWordSummary} className="px-3.5 py-2 rounded-xl border border-[#D5C8EB] bg-white text-xs font-semibold inline-flex items-center gap-1.5">
                  <FileText className="w-3.5 h-3.5 text-[#7C3AED]" /> Download Colored Word (.doc)
                </button>
                <button type="button" onClick={() => window.print()} className="px-4 py-2 rounded-xl bg-[#7C3AED] text-white text-xs font-semibold inline-flex items-center gap-1.5">
                  <Printer className="w-3.5 h-3.5" /> Print / Save Colored PDF
                </button>
              </div>
            </div>
            <div className="p-4 rounded-2xl border border-[#E9E2F5] bg-[#FFFDF9] space-y-2 text-sm">
              <div><strong className="text-[#166534]">Confirmed Facts ({confirmed.length}):</strong></div>
              {confirmed.map((c) => <div key={c.id}>✓ {c.title} — Quote: “{c.quote}”</div>)}
              <div className="pt-2"><strong className="text-[#854D0E]">To Be Confirmed ({unresolved.length}):</strong></div>
              {unresolved.map((u) => <div key={u.id}>○ {u.title} ({u.reason})</div>)}
            </div>
          </div>
        )}

        {activeOption === 'docs' && (
          <div className="space-y-4">
            <div className="flex flex-wrap justify-between items-center gap-2">
              <h4 className="font-bold">Complete Documentation (PRD, SRS, Schema, API, Tests)</h4>
              <button type="button" onClick={() => handleGenerate('complete_documentation')} className="px-4 py-2 rounded-xl bg-[#7C3AED] text-white text-xs font-semibold">
                Generate Complete Documentation
              </button>
            </div>
            {generatedMd && (
              <pre className="p-4 rounded-2xl bg-[#1F1B2E] text-[#F3E8FF] text-xs overflow-x-auto whitespace-pre-wrap">
                {generatedMd}
              </pre>
            )}
          </div>
        )}

        {activeOption === 'preview' && (
          <VisualAppSimulator
            appTitle={projectTitle || 'Generated Application'}
            domain={
              /medical|clinic|hospital|patient/i.test(`${projectTitle} ${appCategory}`)
                ? 'medical'
                : /engineer|cad|sensor|iot/i.test(`${projectTitle} ${appCategory}`)
                  ? 'engineering'
                  : /commerce|shop|store/i.test(`${projectTitle} ${appCategory}`)
                    ? 'ecommerce'
                    : 'general'
            }
            domainLabel={appCategory}
            confirmedItems={confirmed.map((c) => ({
              id: c.id,
              kind: 'feature',
              label: c.title,
              status: 'confirmed',
              quote: c.quote,
              start: c.start_offset,
              end: c.end_offset,
              source: 'request',
              reason: c.reason,
            }))}
            unresolvedItems={unresolved.map((u) => ({
              id: u.id,
              kind: 'decision',
              label: u.title,
              status: 'missing',
              quote: u.quote,
              start: null,
              end: null,
              source: 'request',
              reason: u.reason,
            }))}
            isBuilt={generatedFiles.length > 0}
          />
        )}

        {activeOption === 'build_with_us' && (
          <div className="space-y-4">
            <div className="flex flex-wrap justify-between items-center gap-2">
              <h4 className="font-bold">Build App With Us — Multi-Provider Full-Stack Engineering</h4>
              <button type="button" onClick={() => handleGenerate('build_with_us')} className="px-4 py-2 rounded-xl bg-[#7C3AED] text-white text-xs font-semibold inline-flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5" /> Plan &amp; Generate Full-Stack App
              </button>
            </div>
            {archPlan && (
              <pre className="p-4 rounded-2xl bg-[#FAF5FF] border border-[#E9E2F5] text-xs whitespace-pre-wrap text-[#1F1B2E]">
                {archPlan}
              </pre>
            )}
            {generatedFiles.length > 0 && (
              <div className="space-y-3">
                <div className="grid sm:grid-cols-3 gap-2 text-xs">
                  {generatedFiles.map((f) => (
                    <div key={f.path} className="p-2.5 rounded-xl bg-[#F1F5F9] border border-[#E2E8F0] font-mono">
                      {f.path} ({f.content.length} chars)
                    </div>
                  ))}
                </div>
                <VisualAppSimulator
                  appTitle={projectTitle || 'Built Application'}
                  domainLabel={appCategory}
                  confirmedItems={confirmed.map((c) => ({
                    id: c.id,
                    kind: 'feature',
                    label: c.title,
                    status: 'confirmed',
                    quote: c.quote,
                    start: c.start_offset,
                    end: c.end_offset,
                    source: 'request',
                    reason: c.reason,
                  }))}
                  unresolvedItems={[]}
                  isBuilt={true}
                />
              </div>
            )}
          </div>
        )}

        {activeOption === 'github_ready' && (
          <div className="space-y-4">
            <div className="flex flex-wrap justify-between items-center gap-2">
              <h4 className="font-bold">GitHub-Ready Repository &amp; Direct Push (GitHub REST API)</h4>
              <div className="flex gap-2">
                <button type="button" onClick={() => handleGenerate('github_ready')} className="px-4 py-2 rounded-xl bg-[#F3E8FF] text-[#6D28D9] text-xs font-semibold">
                  Generate Full-Stack App Files
                </button>
                {generatedFiles.length > 0 && (
                  <button
                    type="button"
                    onClick={() => downloadZipFiles(`${(projectTitle || 'clariscope-app').replace(/[^a-z0-9]+/gi, '-')}-github-ready.zip`, generatedFiles)}
                    className="px-3.5 py-2 rounded-xl border border-[#D5C8EB] bg-white text-xs font-semibold inline-flex items-center gap-1"
                  >
                    <Download className="w-3.5 h-3.5" /> Download ZIP + .bat
                  </button>
                )}
              </div>
            </div>
            <div className="grid sm:grid-cols-2 gap-3">
              <input value={repoName} onChange={(e) => setRepoName(e.target.value)} className="px-3 py-2 rounded-xl border border-[#E9E2F5] text-sm" placeholder="Your GitHub Repo URL or owner/repo (e.g. https://github.com/you/app)" />
              <input type="password" value={githubTokenInput} onChange={(e) => setGithubTokenInput(e.target.value)} className="px-3 py-2 rounded-xl border border-[#E9E2F5] text-sm" placeholder="Optional GitHub PAT (if server token not global)" />
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <label className="text-xs flex items-center gap-1.5">
                <input type="checkbox" checked={githubApproved} onChange={(e) => setGithubApproved(e.target.checked)} />
                I explicitly authorize pushing all generated files to this GitHub repository
              </label>
              <button type="button" onClick={handlePushGitHub} disabled={generatedFiles.length === 0} className="px-4 py-2 rounded-xl bg-[#7C3AED] text-white text-xs font-semibold">
                Push Files to GitHub Repo →
              </button>
            </div>
          </div>
        )}

        {activeOption === 'deploy_ready' && (
          <div className="space-y-4">
            <h4 className="font-bold flex items-center gap-2">
              <CloudUpload className="w-4 h-4 text-[#7C3AED]" /> Vercel Deploy-Ready Folder (.zip) &amp; Live Deployment
            </h4>
            <div className="flex flex-wrap items-center gap-3">
              <button type="button" onClick={() => handleGenerate('deploy_ready')} className="px-4 py-2 rounded-xl bg-[#F3E8FF] text-[#6D28D9] text-xs font-semibold">
                1. Prepare Vercel Deploy Bundle
              </button>
              <button
                type="button"
                disabled={generatedFiles.length === 0}
                onClick={() => downloadZipFiles(`${(projectTitle || 'clariscope-app').replace(/[^a-z0-9]+/gi, '-')}-vercel-deploy-ready.zip`, generatedFiles)}
                className="px-4 py-2 rounded-xl bg-[#DCFCE7] text-[#166534] border border-[#6EE7B7] text-xs font-bold inline-flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" /> 2. Download Vercel Deploy-Ready Folder (.zip)
              </button>
              <label className="text-xs flex items-center gap-1.5">
                <input type="checkbox" checked={vercelApproved} onChange={(e) => setVercelApproved(e.target.checked)} />
                Approve Live Vercel Preview Deploy
              </label>
              <button type="button" onClick={handleVercelDeploy} disabled={generatedFiles.length === 0} className="px-4 py-2 rounded-xl bg-[#7C3AED] text-white text-xs font-semibold">
                Trigger Live Vercel Deploy
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
