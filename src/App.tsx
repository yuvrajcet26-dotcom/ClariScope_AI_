import { useEffect, useMemo, useState } from 'react';
import { AdminCenter } from './components/AdminCenter';
import { AuthModal } from './components/AuthModal';
import { ClariFloatingAssistant } from './components/ClariFloatingAssistant';
import { DiscoveryChat } from './components/DiscoveryChat';
import { IntakeWorkspace } from './components/IntakeWorkspace';
import { LandingPage } from './components/LandingPage';
import { LiveStudioPanel, type StudioTab } from './components/LiveStudioPanel';
import { PathwaySelector } from './components/PathwaySelector';
import { UserDashboard } from './components/UserDashboard';
import { MAIN_DEMO_REQUEST } from './data/examples';
import { defaultAnalyzer } from './engine/analyzer';
import { buildDeliverablesChecklist, buildFullProjectBrief, type FullProjectBrief } from './engine/briefBuilder';
import { generateDiscoveryQueue, synthesizeWithClarifications } from './engine/discovery';
import { apiFetch, getAccessToken, setAuthTokens, type AuthUser } from './services/api';
import { downloadColoredWordReport, openColoredPdfReport } from './utils/reportExporter';
import type {
  AnalysisResult,
  ClarificationAnswer,
  InlineRequirementUpdate,
  PathwayContext,
  ProjectPathway,
} from './types/brief';

type AppView = 'landing' | 'studio' | 'dashboard' | 'admin';
type AppStage = 'pathway' | 'intake' | 'workspace';

export default function App() {
  const [view, setView] = useState<AppView>('landing');
  const [authModal, setAuthModal] = useState<'signin' | 'register' | null>(null);
  const [currentUser, setCurrentUser] = useState<AuthUser | null>(null);
  const [activeProjectId, setActiveProjectId] = useState<string | null>(null);
  const [savingProject, setSavingProject] = useState(false);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);

  // PWA install prompt
  const [installPrompt, setInstallPrompt] = useState<{ prompt: () => Promise<void> } | null>(null);

  // Preserved Round 2 Studio State
  const [stage, setStage] = useState<AppStage>('pathway');
  const [pathway, setPathway] = useState<ProjectPathway>('new_project');
  const [requestText, setRequestText] = useState('');
  const [pathwayContext, setPathwayContext] = useState<PathwayContext>({
    pathway: 'new_project',
    designAssets: [],
  });
  const [baseAnalysis, setBaseAnalysis] = useState<AnalysisResult | null>(null);
  const [answers, setAnswers] = useState<ClarificationAnswer[]>([]);
  const [inlineUpdates, setInlineUpdates] = useState<InlineRequirementUpdate[]>([]);
  const [activeQuestionIndex, setActiveQuestionIndex] = useState(0);
  const [clientReplyText, setClientReplyText] = useState('');
  const [activeTab, setActiveTab] = useState<StudioTab>('requirements');
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const [manualBriefOverrides, setManualBriefOverrides] = useState<Partial<FullProjectBrief>>({});

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const oa = params.get('oauthAccess');
    const or = params.get('oauthRefresh');
    const gmailOk = params.get('gmailAuthorized');
    if (oa) {
      setAuthTokens(oa, or);
      window.history.replaceState({}, '', '/');
    } else if (gmailOk) {
      window.history.replaceState({}, '', '/');
    }

    if (getAccessToken()) {
      apiFetch<{ user: AuthUser }>('/auth/me').then((r) => {
        if (r.ok && r.data.user) {
          setCurrentUser(r.data.user);
          if (oa || gmailOk) {
            setView(r.data.user.isOfficialTeam ? 'admin' : 'dashboard');
          }
        }
      });
    }

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as unknown as { prompt: () => Promise<void> });
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    return () => window.removeEventListener('beforeinstallprompt', onBeforeInstall);
  }, []);

  const handleLogout = async () => {
    await apiFetch('/auth/logout', { method: 'POST' });
    setAuthTokens(null, null);
    setCurrentUser(null);
    setView('landing');
  };

  const startAnalysis = (
    textToAnalyse: string,
    targetPathway: ProjectPathway = pathway,
    urlContextOverride?: string,
  ) => {
    const urlContext = urlContextOverride ?? pathwayContext.inspectedUrlSummary ?? pathwayContext.existingUrl ?? '';
    const result = defaultAnalyzer.analyze(textToAnalyse, { urlContext });
    setBaseAnalysis(result);
    setAnswers([]);
    setInlineUpdates([]);
    setActiveQuestionIndex(0);
    setClientReplyText('');
    setManualBriefOverrides({});
    setSelectedItemId(result.items[0]?.id ?? null);
    setActiveTab('requirements');
    setSaveNotice(null);

    if (result.items.length > 0) {
      setStage('workspace');
    } else {
      setStage('intake');
    }
    setPathway(targetPathway);
  };

  const handleSelectPathway = (nextPathway: ProjectPathway) => {
    setPathway(nextPathway);
    setPathwayContext({ pathway: nextPathway, designAssets: [] });
    setBaseAnalysis(null);
    setStage('intake');
  };

  const handleRunQuickDemo = () => {
    setPathway('new_project');
    setPathwayContext({ pathway: 'new_project', designAssets: [] });
    setRequestText(MAIN_DEMO_REQUEST);
    startAnalysis(MAIN_DEMO_REQUEST, 'new_project');
  };

  const discoveryQueue = useMemo(() => {
    if (!baseAnalysis) return [];
    return generateDiscoveryQueue(baseAnalysis, answers);
  }, [baseAnalysis, answers]);

  const liveAnalysis = useMemo(() => {
    if (!baseAnalysis) return null;
    return synthesizeWithClarifications(baseAnalysis, answers, pathwayContext, clientReplyText, inlineUpdates);
  }, [baseAnalysis, answers, pathwayContext, clientReplyText, inlineUpdates]);

  const computedBrief = useMemo(() => {
    if (!liveAnalysis) return buildFullProjectBrief([], 'website');
    return buildFullProjectBrief(liveAnalysis.items, liveAnalysis.projectType);
  }, [liveAnalysis]);

  const effectiveBrief: FullProjectBrief = useMemo(
    () => ({ ...computedBrief, ...manualBriefOverrides }),
    [computedBrief, manualBriefOverrides],
  );

  const editedBriefKeys = useMemo(
    () => new Set(Object.keys(manualBriefOverrides) as Array<keyof FullProjectBrief>),
    [manualBriefOverrides],
  );

  const handleSaveAnswer = (answer: ClarificationAnswer) => {
    const updatedAnswers = (() => {
      const idx = answers.findIndex((a) => a.questionId === answer.questionId);
      if (idx >= 0) {
        const copy = [...answers];
        copy[idx] = answer;
        return copy;
      }
      return [...answers, answer];
    })();
    setAnswers(updatedAnswers);

    if (baseAnalysis) {
      const nextQueue = generateDiscoveryQueue(baseAnalysis, updatedAnswers);
      const savedIdx = nextQueue.findIndex((q) => q.id === answer.questionId);
      setActiveQuestionIndex(savedIdx >= 0 ? savedIdx + 1 : activeQuestionIndex + 1);
    }
  };

  const handleInlineUpdate = (update: InlineRequirementUpdate) => {
    setInlineUpdates((prev) => {
      if (update.mode === 'clarify') {
        const idx = prev.findIndex((u) => u.itemId === update.itemId && u.mode === 'clarify');
        if (idx >= 0) {
          const copy = [...prev];
          copy[idx] = update;
          return copy;
        }
      }
      return [...prev, update];
    });
  };

  const handleResetAll = () => {
    setStage('pathway');
    setRequestText('');
    setBaseAnalysis(null);
    setAnswers([]);
    setInlineUpdates([]);
    setActiveQuestionIndex(0);
    setClientReplyText('');
    setManualBriefOverrides({});
    setSelectedItemId(null);
    setSaveNotice(null);
  };

  const handleSaveStudioProject = async (openBuilderAfterSave = false): Promise<string | null> => {
    if (!currentUser) {
      setAuthModal('signin');
      return null;
    }
    if (!liveAnalysis) return null;
    setSavingProject(true);
    const title =
      liveAnalysis.sourceText.trim().slice(0, 56) ||
      pathwayContext.improvementGoals?.slice(0, 56) ||
      'ClariScope Project';

    const resp = await apiFetch<{ projectId: string }>('/projects', {
      method: 'POST',
      body: JSON.stringify({
        title,
        pathway,
        projectType: liveAnalysis.projectType,
        sourceText: liveAnalysis.sourceText,
        existingUrl: pathwayContext.existingUrl,
        improvementGoals: pathwayContext.improvementGoals,
        specificProblems: pathwayContext.specificProblems,
        expectedOutcome: pathwayContext.expectedOutcome,
        items: liveAnalysis.items.map((i) => ({
          id: i.id,
          kind: i.kind,
          category: i.category || 'general',
          label: i.label,
          status: i.status,
          quote: i.quote,
          start: i.start,
          end: i.end,
          reason: i.reason,
          priority: i.priority || 'ask_this_week',
          readings: i.readings,
        })),
        designAssets: (pathwayContext.designAssets || []).map((a) => ({
          filename: a.name,
          mimeType: a.dataUrl.split(';')[0]?.replace('data:', '') || 'image/png',
          dataBase64: a.dataUrl.split(',')[1] || '',
          observedElements: a.observedElements,
        })),
      }),
    });
    setSavingProject(false);
    if (resp.ok) {
      setActiveProjectId(resp.data.projectId);
      setSaveNotice(
        openBuilderAfterSave
          ? 'Project saved! Generating full-stack architecture & preview via ClariScope AI Engine.'
          : 'Saved to your ClariScope AI workspace! Open Dashboard → Requirements to use individual resolution chatboxes.',
      );
      return resp.data.projectId;
    }
    setSaveNotice(resp.data.error || 'Could not save project.');
    return null;
  };

  return (
    <>
      {installPrompt && (
        <div className="bg-[#F3E8FF] border-b border-[#DDD6FE] px-4 py-2 text-xs flex items-center justify-between gap-2">
          <span>Install <strong>ClariScope AI</strong> as a Progressive Web App (PWA) for quick access.</span>
          <button
            type="button"
            onClick={async () => {
              await installPrompt.prompt();
              setInstallPrompt(null);
            }}
            className="px-3 py-1 rounded-lg bg-[#7C3AED] text-white font-semibold"
          >
            Install PWA
          </button>
        </div>
      )}

      {view === 'landing' && (
        <LandingPage
          onOpenAuth={(mode) => setAuthModal(mode)}
        />
      )}

      {view === 'dashboard' && currentUser && (
        <UserDashboard
          user={currentUser}
          onUserUpdated={setCurrentUser}
          onOpenRound2Studio={() => setView('studio')}
          onOpenAdmin={() => currentUser.isOfficialTeam && setView('admin')}
          onOpenLanding={() => setView('landing')}
          onLogout={handleLogout}
          onActiveProjectChange={setActiveProjectId}
        />
      )}

      {view === 'admin' && currentUser?.isOfficialTeam && (
        <AdminCenter
          user={currentUser}
          onExitToLanding={() => setView('landing')}
          onOpenUserDashboard={() => setView('dashboard')}
          onLogout={handleLogout}
        />
      )}

      {view === 'studio' && (
        <div className="app-shell">
          <header className="top-nav">
            <div className="brand-group">
              <button type="button" className="brand-button" onClick={() => setView('landing')}>
                <img
                  src="/assets/robots/clari-landing.png"
                  alt="ClariScope AI"
                  className="w-8 h-8 rounded-xl object-cover border border-[#E9E2F5]"
                />
                <span className="brand-name">ClariScope AI</span>
              </button>
              <span className="brand-tagline">Nothing Without a Quote.</span>
            </div>

            <div className="nav-actions">
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setView('landing')}>
                Home
              </button>
              {currentUser ? (
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => setView('dashboard')}>
                  Dashboard
                </button>
              ) : (
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => setAuthModal('signin')}>
                  Sign In
                </button>
              )}
              {stage === 'workspace' && (
                <>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    disabled={savingProject}
                    onClick={() => handleSaveStudioProject(false)}
                  >
                    {savingProject ? 'Saving...' : currentUser ? 'Save to Workspace' : 'Sign In to Save'}
                  </button>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => setStage('intake')}>
                    Edit request
                  </button>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={handleResetAll}>
                    New project
                  </button>
                </>
              )}
            </div>
          </header>

          <main className="app-main">
            {saveNotice && <div className="inline-alert inline-alert-info">{saveNotice}</div>}

            {baseAnalysis?.notice && (
              <div
                className={`inline-alert inline-alert-${baseAnalysis.notice.level}`}
                role={baseAnalysis.notice.level === 'error' ? 'alert' : 'status'}
              >
                {baseAnalysis.notice.message}
              </div>
            )}

            {stage === 'pathway' && (
              <PathwaySelector onSelectPathway={handleSelectPathway} onRunQuickDemo={handleRunQuickDemo} />
            )}

            {stage === 'intake' && (
              <IntakeWorkspace
                pathway={pathway}
                requestText={requestText}
                pathwayContext={pathwayContext}
                onChangeText={setRequestText}
                onChangeContext={setPathwayContext}
                onChangePathway={(next) => {
                  setPathway(next);
                  setPathwayContext({ ...pathwayContext, pathway: next });
                }}
                onAnalyse={(override, urlCtx) =>
                  startAnalysis(typeof override === 'string' ? override : requestText, pathway, urlCtx)
                }
                onBackToStart={() => {
                  setBaseAnalysis(null);
                  setStage('pathway');
                }}
              />
            )}

            {stage === 'workspace' && liveAnalysis && (
              <section className="studio-workspace" aria-label="Guided discovery and live brief studio">
                <DiscoveryChat
                  sourceText={liveAnalysis.sourceText}
                  baseItems={liveAnalysis.items}
                  queue={discoveryQueue}
                  activeIndex={activeQuestionIndex}
                  answers={answers}
                  clientReplyText={clientReplyText}
                  selectedItemId={selectedItemId}
                  onSelectItem={(id) => {
                    setSelectedItemId(id);
                    setActiveTab('requirements');
                  }}
                  onSaveAnswer={handleSaveAnswer}
                  onBack={() => setActiveQuestionIndex((i) => Math.max(0, i - 1))}
                  onJumpToQuestion={(idx) => setActiveQuestionIndex(idx)}
                  onChangeClientReply={setClientReplyText}
                  onOpenBriefTab={() => setActiveTab('brief')}
                  onOpenBuildTab={() => setActiveTab('build_app')}
                  onDownloadPdf={() =>
                    openColoredPdfReport(
                      liveAnalysis,
                      effectiveBrief,
                      buildDeliverablesChecklist(liveAnalysis.items),
                    )
                  }
                  onDownloadWord={() =>
                    downloadColoredWordReport(
                      liveAnalysis,
                      effectiveBrief,
                      buildDeliverablesChecklist(liveAnalysis.items),
                    )
                  }
                />

                <LiveStudioPanel
                  analysis={liveAnalysis}
                  pathwayContext={pathwayContext}
                  activeTab={activeTab}
                  onChangeTab={setActiveTab}
                  selectedItemId={selectedItemId}
                  onSelectItem={setSelectedItemId}
                  brief={effectiveBrief}
                  editedBriefKeys={editedBriefKeys}
                  onChangeBriefSection={(key, value) =>
                    setManualBriefOverrides((prev) => ({ ...prev, [key]: value }))
                  }
                  onRegenerateSection={(key) =>
                    setManualBriefOverrides((prev) => {
                      const next = { ...prev };
                      delete next[key];
                      return next;
                    })
                  }
                  onRegenerateAllBrief={() => setManualBriefOverrides({})}
                  onInlineUpdate={handleInlineUpdate}
                  currentUser={currentUser}
                  savedProjectId={activeProjectId}
                  onEnsureSavedProject={() => handleSaveStudioProject(true)}
                  onRequestSignIn={() => setAuthModal('signin')}
                />
              </section>
            )}
          </main>
        </div>
      )}

      {authModal && (
        <AuthModal
          initialMode={authModal}
          onClose={() => setAuthModal(null)}
          onAuthenticated={(user) => {
            setCurrentUser(user);
            setAuthModal(null);
            setView(user.isOfficialTeam ? 'admin' : 'dashboard');
          }}
        />
      )}

      {view !== 'admin' && <ClariFloatingAssistant activeProjectId={activeProjectId} />}
    </>
  );
}
