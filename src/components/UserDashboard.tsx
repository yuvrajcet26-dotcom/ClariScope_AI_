import { useEffect, useState } from 'react';
import {
  BarChart3,
  BookOpen,
  CheckSquare,
  Compass,
  FilePlus2,
  FolderKanban,
  HelpCircle,
  History,
  LayoutDashboard,
  LifeBuoy,
  ListChecks,
  LogOut,
  MessageSquare,
  Rocket,
  SearchCheck,
  Settings,
  UserCircle,
} from 'lucide-react';
import { apiFetch, type AuthUser } from '../services/api';
import { ApplicationBuilderPanel } from './ApplicationBuilderPanel';
import { ProfileSecurityPanel } from './ProfileSecurityPanel';
import { RequirementResolutionWorkspace, type RequirementRow } from './RequirementResolutionWorkspace';
import { RobotMascot } from './RobotMascot';

export type DashboardSection =
  | 'dashboard'
  | 'my_projects'
  | 'new_project'
  | 'requirements'
  | 'discovery_studio'
  | 'evidence_explorer'
  | 'brief_studio'
  | 'checklist'
  | 'client_questions'
  | 'app_builder'
  | 'reports'
  | 'history'
  | 'profile'
  | 'settings'
  | 'support';

interface UserDashboardProps {
  user: AuthUser;
  onUserUpdated: (user: AuthUser) => void;
  onOpenRound2Studio: () => void;
  onOpenAdmin: () => void;
  onOpenLanding: () => void;
  onLogout: () => void;
  onActiveProjectChange?: (projectId: string | null) => void;
}

const BRIEF_13_LABELS: Array<{ key: string; title: string }> = [
  { key: 'projectOverview', title: '1. Project Overview' },
  { key: 'problemStatement', title: '2. Problem Statement' },
  { key: 'businessObjectives', title: '3. Business Objectives' },
  { key: 'targetUsers', title: '4. Target Users' },
  { key: 'scope', title: '5. Scope' },
  { key: 'functionalRequirements', title: '6. Functional Requirements' },
  { key: 'nonFunctionalRequirements', title: '7. Non-Functional Requirements' },
  { key: 'userWorkflows', title: '8. User Workflows' },
  { key: 'technicalRequirements', title: '9. Technical Requirements' },
  { key: 'integrations', title: '10. Integrations' },
  { key: 'constraints', title: '11. Constraints' },
  { key: 'acceptanceCriteria', title: '12. Acceptance Criteria' },
  { key: 'openQuestionsAndAssumptions', title: '13. Open Questions & Assumptions' },
];

export function UserDashboard({
  user,
  onUserUpdated,
  onOpenRound2Studio,
  onOpenAdmin,
  onOpenLanding,
  onLogout,
  onActiveProjectChange,
}: UserDashboardProps) {
  const [section, setSection] = useState<DashboardSection>('dashboard');
  const [analytics, setAnalytics] = useState<{
    projectCount: number;
    requirements: { total: number; confirmed: number; unclear: number; missing: number };
    recentProjects: Array<Record<string, unknown>>;
    history: Array<Record<string, unknown>>;
  } | null>(null);
  const [projects, setProjects] = useState<Array<Record<string, unknown>>>([]);
  const [activeProjectId, setActiveProjectId] = useState<string | null>(null);
  const [projectDetail, setProjectDetail] = useState<Record<string, unknown> | null>(null);
  const [openChatReqId, setOpenChatReqId] = useState<string | null>(null);
  const [briefDraft, setBriefDraft] = useState<Record<string, string>>({});
  const [briefSavedMsg, setBriefSavedMsg] = useState<string | null>(null);

  const loadDashboard = async () => {
    const [an, pr] = await Promise.all([
      apiFetch<NonNullable<typeof analytics>>('/dashboard/analytics'),
      apiFetch<{ projects: Array<Record<string, unknown>> }>('/projects'),
    ]);
    if (an.ok) setAnalytics(an.data);
    if (pr.ok) {
      setProjects(pr.data.projects || []);
      if (!activeProjectId && pr.data.projects?.length > 0) {
        const firstId = String(pr.data.projects[0].id);
        setActiveProjectId(firstId);
        onActiveProjectChange?.(firstId);
      }
    }
  };

  const loadProjectDetail = async (id: string) => {
    const resp = await apiFetch<Record<string, unknown>>(`/projects/${id}`);
    if (resp.ok) {
      setProjectDetail(resp.data);
      const briefRow = resp.data.brief as { sections_json?: string } | undefined;
      if (briefRow?.sections_json) {
        try {
          setBriefDraft(JSON.parse(briefRow.sections_json));
        } catch {
          setBriefDraft({});
        }
      }
    }
  };

  useEffect(() => {
    loadDashboard();
  }, []);

  useEffect(() => {
    if (activeProjectId) {
      loadProjectDetail(activeProjectId);
      onActiveProjectChange?.(activeProjectId);
    }
  }, [activeProjectId]);

  const requirements = ((projectDetail?.requirements as RequirementRow[]) || []);
  const evidenceSources = ((projectDetail?.evidenceSources as Array<Record<string, unknown>>) || []);
  const checklistRow = projectDetail?.checklist as { items_json?: string } | undefined;
  const checklistItems: Array<{ id: string; text: string; checked: boolean; status: string }> = (() => {
    try {
      return JSON.parse(checklistRow?.items_json || '[]');
    } catch {
      return [];
    }
  })();
  const clientQuestions = ((projectDetail?.questions as Array<Record<string, unknown>>) || []);
  const activeProjectObj = projectDetail?.project as Record<string, unknown> | undefined;

  const MENU_16: Array<{ id: DashboardSection | 'logout'; label: string; icon: typeof LayoutDashboard }> = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'my_projects', label: 'My Projects', icon: FolderKanban },
    { id: 'new_project', label: 'New Project', icon: FilePlus2 },
    { id: 'requirements', label: 'Requirements', icon: ListChecks },
    { id: 'discovery_studio', label: 'Discovery Studio', icon: Compass },
    { id: 'evidence_explorer', label: 'Evidence Explorer', icon: SearchCheck },
    { id: 'brief_studio', label: 'Brief Studio', icon: BookOpen },
    { id: 'checklist', label: 'Checklist', icon: CheckSquare },
    { id: 'client_questions', label: 'Client Questions', icon: HelpCircle },
    { id: 'app_builder', label: 'Application Builder', icon: Rocket },
    { id: 'reports', label: 'Reports', icon: BarChart3 },
    { id: 'history', label: 'History', icon: History },
    { id: 'profile', label: 'Profile', icon: UserCircle },
    { id: 'settings', label: 'Settings', icon: Settings },
    { id: 'support', label: 'Support', icon: LifeBuoy },
    { id: 'logout', label: 'Logout', icon: LogOut },
  ];

  const handleSaveBrief = async () => {
    if (!activeProjectId) return;
    const resp = await apiFetch(`/projects/${activeProjectId}/brief`, {
      method: 'PATCH',
      body: JSON.stringify({ sections: briefDraft }),
    });
    if (resp.ok) {
      setBriefSavedMsg('13-section Project Brief saved & versioned.');
      loadProjectDetail(activeProjectId);
    }
  };

  return (
    <div className="min-h-screen bg-[#FFFDF9] text-[#1F1B2E]">
      <header className="border-b border-[#E9E2F5] bg-white/95 sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <RobotMascot role="user_glow" mood="welcome" size="xs" />
            <div>
              <div className="font-bold text-base">ClariScope AI · Workspace</div>
              <div className="text-xs text-[#5B5470]">
                {user.fullName} · <code>{user.username}</code>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {projects.length > 0 && (
              <select
                aria-label="Active project selector"
                value={activeProjectId || ''}
                onChange={(e) => setActiveProjectId(e.target.value)}
                className="px-3 py-1.5 rounded-xl border border-[#E9E2F5] bg-[#FAF5FF] text-xs font-semibold"
              >
                {projects.map((p) => (
                  <option key={String(p.id)} value={String(p.id)}>
                    {String(p.title)}
                  </option>
                ))}
              </select>
            )}
            <button type="button" onClick={onOpenRound2Studio} className="px-3 py-1.5 rounded-xl bg-[#7C3AED] text-white text-xs font-semibold">
              + New Quote-Locked Project
            </button>
            {user.isOfficialTeam && (
              <button type="button" onClick={onOpenAdmin} className="px-3 py-1.5 rounded-xl bg-[#FCE7F3] text-[#9D174D] text-xs font-semibold">
                Team Admin Center
              </button>
            )}
            <button type="button" onClick={onOpenLanding} className="px-3 py-1.5 rounded-xl border border-[#E9E2F5] text-xs font-semibold">
              Landing Page
            </button>
          </div>
        </div>
      </header>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 grid lg:grid-cols-12 gap-6">
        {/* Sidebar */}
        <aside className="lg:col-span-3 space-y-4">
          <div className="cs-card p-4 text-center bg-gradient-to-b from-white to-[#FAF5FF]">
            <RobotMascot role="user_glow" mood="idle" size="md" caption="ClariScope Companion" />
            <p className="text-xs text-[#5B5470] mt-2">
              Real database-backed requirements, Quote Lock verification & live brief sync.
            </p>
          </div>

          <nav className="cs-card p-2 grid grid-cols-2 lg:grid-cols-1 gap-1" aria-label="Dashboard sections">
            {MENU_16.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  if (item.id === 'logout') {
                    onLogout();
                  } else if (item.id === 'new_project' || item.id === 'discovery_studio') {
                    onOpenRound2Studio();
                  } else {
                    setSection(item.id);
                  }
                }}
                className={`flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold transition ${
                  section === item.id
                    ? 'bg-[#F3E8FF] text-[#6D28D9]'
                    : 'text-[#4C4563] hover:bg-[#FAF5FF]'
                }`}
              >
                <item.icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            ))}
          </nav>
        </aside>

        {/* Main Panel */}
        <main className="lg:col-span-9 space-y-6">
          {section === 'dashboard' && (
            <div className="space-y-6">
              {/* Real DB-backed KPIs */}
              <div className="grid sm:grid-cols-4 gap-4">
                <div className="cs-card p-4 bg-[#F3E8FF]/60">
                  <div className="text-xs font-semibold text-[#5B5470]">My Projects</div>
                  <div className="text-2xl font-bold mt-1">{analytics?.projectCount ?? 0}</div>
                </div>
                <div className="cs-card p-4 bg-[#DCFCE7]/60">
                  <div className="text-xs font-semibold text-[#166534]">Confirmed (Quote-Locked)</div>
                  <div className="text-2xl font-bold mt-1 text-[#14532D]">{analytics?.requirements.confirmed ?? 0}</div>
                </div>
                <div className="cs-card p-4 bg-[#FEF9C3]/70">
                  <div className="text-xs font-semibold text-[#854D0E]">Unclear</div>
                  <div className="text-2xl font-bold mt-1 text-[#713F12]">{analytics?.requirements.unclear ?? 0}</div>
                </div>
                <div className="cs-card p-4 bg-[#E0F2FE]/60">
                  <div className="text-xs font-semibold text-[#075985]">Missing</div>
                  <div className="text-2xl font-bold mt-1 text-[#0C4A6E]">{analytics?.requirements.missing ?? 0}</div>
                </div>
              </div>

              {/* 16-item Labeled Icon Grid (feature name below icon) */}
              <div className="cs-card p-5">
                <h2 className="font-bold text-base mb-4">Quick Workspace Navigation</h2>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  {MENU_16.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        if (item.id === 'logout') onLogout();
                        else if (item.id === 'new_project' || item.id === 'discovery_studio') onOpenRound2Studio();
                        else setSection(item.id);
                      }}
                      className="p-3.5 rounded-2xl border border-[#E9E2F5] bg-[#FFFDF9] hover:bg-[#F3E8FF]/50 flex flex-col items-center gap-2 text-center transition"
                    >
                      <item.icon className="w-5 h-5 text-[#7C3AED]" />
                      <span className="text-xs font-semibold text-[#1F1B2E]">{item.label}</span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {section === 'my_projects' && (
            <div className="cs-card p-6 space-y-4">
              <div className="flex justify-between items-center">
                <h2 className="text-xl font-bold">My Projects</h2>
                <button type="button" onClick={onOpenRound2Studio} className="px-3.5 py-2 rounded-xl bg-[#7C3AED] text-white text-xs font-semibold">
                  + Start New Project
                </button>
              </div>
              {projects.length === 0 ? (
                <p className="text-sm text-[#5B5470]">No saved database projects yet. Launch Quote-Locked Studio to analyse and save your first project.</p>
              ) : (
                <div className="grid sm:grid-cols-2 gap-4">
                  {projects.map((p) => (
                    <div key={String(p.id)} className="p-4 rounded-2xl border border-[#E9E2F5] bg-white space-y-2">
                      <div className="flex justify-between items-start gap-2">
                        <h3 className="font-bold text-base">{String(p.title)}</h3>
                        <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-[#F3E8FF] text-[#6D28D9]">
                          {String(p.pathway).replace(/_/g, ' ')}
                        </span>
                      </div>
                      <p className="text-xs text-[#4C4563] line-clamp-2">{String(p.source_text || 'Pathway intake')}</p>
                      <div className="flex gap-2 pt-2">
                        <button
                          type="button"
                          onClick={() => {
                            setActiveProjectId(String(p.id));
                            setSection('requirements');
                          }}
                          className="px-3 py-1.5 rounded-xl bg-[#7C3AED] text-white text-xs font-semibold"
                        >
                          Open Requirements
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setActiveProjectId(String(p.id));
                            setSection('brief_studio');
                          }}
                          className="px-3 py-1.5 rounded-xl border border-[#E9E2F5] text-xs font-semibold"
                        >
                          13-Section Brief
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* REQUIREMENTS + INDIVIDUAL REQUIREMENT RESOLUTION CHATBOXES */}
          {section === 'requirements' && (
            <div className="space-y-4">
              <div className="cs-card p-5 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-xl font-bold">Requirements & Individual Resolution Chatboxes</h2>
                  <p className="text-xs text-[#5B5470]">
                    Click <strong>Resolve Requirement</strong> on any requirement card to open its own isolated chatbox (text, voice, image, camera, documents).
                  </p>
                </div>
                <RobotMascot role="user_tech" mood="thinking" size="xs" />
              </div>

              {requirements.length === 0 ? (
                <div className="cs-card p-6 text-sm text-[#5B5470]">
                  Select or create a project to inspect and resolve requirements.
                </div>
              ) : (
                <div className="space-y-4">
                  {requirements.map((req) => {
                    const isOpen = openChatReqId === req.id;
                    return (
                      <div key={req.id} className="cs-card p-5">
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div className="space-y-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span
                                className={`text-xs font-bold px-2.5 py-0.5 rounded-full ${
                                  req.status === 'confirmed'
                                    ? 'bg-[#DCFCE7] text-[#166534]'
                                    : req.status === 'unclear'
                                      ? 'bg-[#FEF9C3] text-[#854D0E]'
                                      : 'bg-[#F1F5F9] text-[#334155]'
                                }`}
                              >
                                {req.status.toUpperCase()}
                              </span>
                              <span className="text-xs font-mono text-[#6E6785]">{req.id}</span>
                              <span className="text-xs px-2 py-0.5 rounded-full bg-[#F3E8FF] text-[#6D28D9]">
                                {req.evidence_source_type.replace(/_/g, ' ')}
                              </span>
                            </div>
                            <h3 className="font-bold text-base">{req.title}</h3>
                            <div className="text-xs text-[#4C4563]">
                              Original: “{req.original_statement}” · {req.reason}
                            </div>
                            {req.quote && (
                              <div className="text-xs font-semibold text-[#166534]">
                                Quote Lock: “{req.quote}” ({req.start_offset}–{req.end_offset})
                              </div>
                            )}
                          </div>

                          <button
                            type="button"
                            onClick={() => setOpenChatReqId(isOpen ? null : req.id)}
                            className="px-4 py-2 rounded-xl bg-[#7C3AED] text-white text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-[#6D28D9]"
                          >
                            <MessageSquare className="w-3.5 h-3.5" />
                            {isOpen ? 'Hide Workspace' : 'Resolve Requirement'}
                          </button>
                        </div>

                        {isOpen && activeProjectId && (
                          <RequirementResolutionWorkspace
                            projectId={activeProjectId}
                            requirement={req}
                            onClose={() => setOpenChatReqId(null)}
                            onRequirementUpdated={() => {
                              loadProjectDetail(activeProjectId);
                              loadDashboard();
                            }}
                          />
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {section === 'evidence_explorer' && (
            <div className="cs-card p-6 space-y-4">
              <h2 className="text-xl font-bold">Evidence Explorer (Quote Lock Ledger)</h2>
              <p className="text-xs text-[#5B5470]">
                Original Request, Guided Clarification, Client Reply, Uploaded Documents, and Visual Evidence are stored separately and never mixed.
              </p>
              {evidenceSources.map((ev) => (
                <div key={String(ev.id)} className="p-4 rounded-2xl border border-[#E9E2F5] bg-white space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="font-bold text-[#6D28D9] uppercase">{String(ev.source_type).replace(/_/g, ' ')}</span>
                    <span className="text-[#6E6785]">{new Date(String(ev.created_at)).toLocaleString()}</span>
                  </div>
                  <div className="font-semibold text-sm">{String(ev.label)}</div>
                  <div className="text-xs text-[#4C4563] whitespace-pre-wrap">{String(ev.content)}</div>
                </div>
              ))}
            </div>
          )}

          {section === 'brief_studio' && (
            <div className="cs-card p-6 space-y-4">
              <div className="flex flex-wrap justify-between items-center gap-2">
                <h2 className="text-xl font-bold">Live Brief Studio (13 Structured Sections)</h2>
                <button type="button" onClick={handleSaveBrief} className="px-4 py-2 rounded-xl bg-[#7C3AED] text-white text-xs font-semibold">
                  Save Brief Changes
                </button>
              </div>
              {briefSavedMsg && (
                <div className="p-3 rounded-xl bg-[#DCFCE7] text-[#166534] text-xs">{briefSavedMsg}</div>
              )}
              <div className="space-y-3">
                {BRIEF_13_LABELS.map((sec) => (
                  <div key={sec.key} className="p-3 rounded-2xl border border-[#E9E2F5] bg-white">
                    <label className="block text-xs font-bold text-[#6D28D9] mb-1">{sec.title}</label>
                    <textarea
                      rows={2}
                      value={briefDraft[sec.key] ?? 'To be confirmed'}
                      onChange={(e) => setBriefDraft({ ...briefDraft, [sec.key]: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl border border-[#E9E2F5] text-sm bg-[#FFFDF9]"
                    />
                  </div>
                ))}
              </div>
            </div>
          )}

          {section === 'checklist' && (
            <div className="cs-card p-6 space-y-3">
              <h2 className="text-xl font-bold">Project Checklist</h2>
              {checklistItems.map((item) => (
                <div key={item.id} className="p-3 rounded-xl border border-[#E9E2F5] bg-white flex items-center justify-between text-sm">
                  <span>{item.checked ? '☑' : '☐'} {item.text}</span>
                  <span className="text-xs font-semibold text-[#5B5470]">{item.status}</span>
                </div>
              ))}
            </div>
          )}

          {section === 'client_questions' && (
            <div className="cs-card p-6 space-y-3">
              <h2 className="text-xl font-bold">Prioritised Client Questions</h2>
              {clientQuestions.map((q) => (
                <div key={String(q.id)} className="p-3 rounded-xl border border-[#E9E2F5] bg-white text-sm">
                  <span className="text-[11px] font-bold uppercase px-2 py-0.5 rounded-full bg-[#FEF9C3] text-[#854D0E] mr-2">
                    {String(q.tier).replace(/_/g, ' ')}
                  </span>
                  <strong>{String(q.question)}</strong>
                  <div className="text-xs text-[#5B5470] mt-1">{String(q.reason)}</div>
                </div>
              ))}
            </div>
          )}

          {section === 'app_builder' && (
            <ApplicationBuilderPanel
              projectId={activeProjectId}
              projectTitle={String(activeProjectObj?.title || '')}
              requirements={requirements}
            />
          )}

          {section === 'reports' && (
            <div className="cs-card p-6 space-y-3">
              <h2 className="text-xl font-bold">Project & Clarity Reports</h2>
              <p className="text-sm text-[#4C4563]">
                Real database totals: {analytics?.requirements.confirmed ?? 0} confirmed, {analytics?.requirements.unclear ?? 0} unclear, {analytics?.requirements.missing ?? 0} missing across {analytics?.projectCount ?? 0} project(s).
              </p>
            </div>
          )}

          {section === 'history' && (
            <div className="cs-card p-6 space-y-2">
              <h2 className="text-xl font-bold mb-2">Project & Security History</h2>
              {(analytics?.history || []).map((h) => (
                <div key={String(h.id)} className="p-2.5 rounded-xl bg-[#FAF5FF] border border-[#E9E2F5] text-xs flex justify-between">
                  <span><strong>{String(h.action)}</strong> ({String(h.target_type)})</span>
                  <span className="text-[#6E6785]">{new Date(String(h.created_at)).toLocaleString()}</span>
                </div>
              ))}
            </div>
          )}

          {(section === 'profile' || section === 'settings') && (
            <ProfileSecurityPanel user={user} onUserUpdated={onUserUpdated} />
          )}

          {section === 'support' && (
            <div className="cs-card p-6 space-y-2 text-sm">
              <h2 className="text-xl font-bold">ClariScope AI Support</h2>
              <p>Official Email: <strong>patilwork4@gmail.com</strong></p>
              <p>Official Mobile: <strong>+91 7262039577</strong></p>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
