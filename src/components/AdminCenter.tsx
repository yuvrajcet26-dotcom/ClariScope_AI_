import { useEffect, useState } from 'react';
import {
  Activity,
  BarChart3,
  Bell,
  Briefcase,
  Building2,
  ClipboardCheck,
  CreditCard,
  FileBarChart,
  FolderKanban,
  LogOut,
  Mail,
  PlugZap,
  Shield,
  ShieldAlert,
  Users,
} from 'lucide-react';
import { apiFetch, type AuthUser } from '../services/api';
import { BiAnalyticsCharts, type BiAnalyticsPayload } from './BiAnalyticsCharts';
import { RobotMascot } from './RobotMascot';

type OwnerTab =
  | 'overview'
  | 'build_requests'
  | 'user_management'
  | 'organization_management'
  | 'project_management'
  | 'payments'
  | 'usage_analytics'
  | 'api_control_center'
  | 'email_center'
  | 'team_management'
  | 'notice_board'
  | 'reports'
  | 'audit_logs'
  | 'security_settings';

interface AdminCenterProps {
  user: AuthUser;
  onExitToLanding: () => void;
  onOpenUserDashboard: () => void;
  onLogout: () => void;
}

const BUILD_STATUSES = [
  'Submitted',
  'Under Review',
  'More Information Required',
  'Approved',
  'Payment Pending',
  'Ready to Start',
  'In Progress',
  'Paused',
  'Rejected',
  'Completed',
] as const;

export function AdminCenter({
  user,
  onExitToLanding,
  onOpenUserDashboard,
  onLogout,
}: AdminCenterProps) {
  const [section, setSection] = useState<OwnerTab>('overview');
  const [data, setData] = useState<Record<string, unknown> | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [errorNotice, setErrorNotice] = useState<string | null>(null);

  // Build Requests control state
  const [reqReasonMap, setReqReasonMap] = useState<Record<string, string>>({});
  const [reqOwnerMap, setReqOwnerMap] = useState<Record<string, string>>({});

  // User Management filters & actions
  const [userSearch, setUserSearch] = useState('');
  const [userTypeFilter, setUserTypeFilter] = useState('all');
  const [userActionReason, setUserActionReason] = useState<Record<string, string>>({});
  const [userAdminNote, setUserAdminNote] = useState<Record<string, string>>({});

  // Project Operations state
  const [projOpStatus, setProjOpStatus] = useState<Record<string, string>>({});
  const [projOpReason, setProjOpReason] = useState<Record<string, string>>({});

  // Team Availability
  const [availStatus, setAvailStatus] = useState('Available');
  const [availNotes, setAvailNotes] = useState('');

  // Notices
  const [noticeTitle, setNoticeTitle] = useState('');
  const [noticeBody, setNoticeBody] = useState('');
  const [noticePinned, setNoticePinned] = useState(true);

  // Owner API Vault & BI Analytics Filters
  const [configKey, setConfigKey] = useState('GEMINI_API_KEY');
  const [configValue, setConfigValue] = useState('');
  const [teamEmailDrafts, setTeamEmailDrafts] = useState<Record<string, string>>({});
  const [biFiltered, setBiFiltered] = useState<BiAnalyticsPayload | null>(null);
  const [daysFilter, setDaysFilter] = useState<string>('all');
  const [accountTypeFilter, setAccountTypeFilter] = useState<string>('all');
  const [showKeyVaultDrawer, setShowKeyVaultDrawer] = useState(false);

  // Email Templates
  const [templates, setTemplates] = useState<Array<Record<string, unknown>>>([]);
  const [selectedTplKey, setSelectedTplKey] = useState('registration_confirmation');
  const [tplSubject, setTplSubject] = useState('');
  const [tplHtml, setTplHtml] = useState('');
  const [tplText, setTplText] = useState('');

  const loadBiAnalytics = (days = daysFilter, accountType = accountTypeFilter) => {
    const qs = new URLSearchParams();
    if (days !== 'all') qs.set('days', days);
    if (accountType !== 'all') qs.set('accountType', accountType);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    apiFetch<BiAnalyticsPayload>(`/admin/bi-analytics${suffix}`).then((r) => {
      if (r.ok) setBiFiltered(r.data);
    });
  };

  const loadOverview = () => {
    apiFetch<Record<string, unknown>>('/admin/overview').then((r) => {
      if (r.ok) {
        setData(r.data);
        if (r.data.biAnalytics && !biFiltered) {
          setBiFiltered(r.data.biAnalytics as BiAnalyticsPayload);
        }
      }
    });
    loadBiAnalytics();
    apiFetch<{ templates: Array<Record<string, unknown>> }>('/admin/email-templates').then((r) => {
      if (r.ok && r.data.templates) {
        setTemplates(r.data.templates);
        const cur = r.data.templates.find((t) => t.template_key === selectedTplKey) || r.data.templates[0];
        if (cur) {
          setSelectedTplKey(String(cur.template_key));
          setTplSubject(String(cur.subject_template || ''));
          setTplHtml(String(cur.body_html || ''));
          setTplText(String(cur.body_text || ''));
        }
      }
    });
  };

  useEffect(() => {
    loadOverview();
  }, []);

  useEffect(() => {
    loadBiAnalytics(daysFilter, accountTypeFilter);
  }, [daysFilter, accountTypeFilter]);

  const flash = (msg: string, isErr = false) => {
    if (isErr) {
      setErrorNotice(msg);
      setStatusNotice(null);
    } else {
      setStatusNotice(msg);
      setErrorNotice(null);
    }
  };

  const apiHub = (data?.apiHub as { providers?: Array<Record<string, unknown>>; recentLogs?: Array<Record<string, unknown>> }) || {};
  const providers = apiHub.providers || [];
  const recentLogs = apiHub.recentLogs || [];
  const usersList = (data?.users as Array<Record<string, unknown>>) || [];
  const organizations = (data?.organizations as Array<Record<string, unknown>>) || [];
  const invitations = (data?.invitations as Array<Record<string, unknown>>) || [];
  const emailLogs = (data?.emailLogs as Array<Record<string, unknown>>) || [];
  const contactQueries = (data?.contactQueries as Array<Record<string, unknown>>) || [];
  const availability = (data?.availability as Array<Record<string, unknown>>) || [];
  const announcements = (data?.announcements as Array<Record<string, unknown>>) || [];
  const auditLogs = (data?.auditLogs as Array<Record<string, unknown>>) || [];
  const payments = (data?.payments as Array<Record<string, unknown>>) || [];
  const buildRequests = (data?.buildRequests as Array<Record<string, unknown>>) || [];
  const projects = (data?.projects as Array<Record<string, unknown>>) || [];
  const userAdminNotes = (data?.userAdminNotes as Array<Record<string, unknown>>) || [];
  const projectOperations = (data?.projectOperations as Array<Record<string, unknown>>) || [];
  const storageUsageBytes = Number(data?.storageUsageBytes || 0);

  const handleTransitionBuildRequest = async (id: string, nextStatus: string) => {
    const reason = (reqReasonMap[id] || '').trim() || `Status updated to ${nextStatus}`;
    const assignedOwnerId = reqOwnerMap[id] || undefined;
    const resp = await apiFetch<{ previousStatus: string; newStatus: string }>(
      `/admin/build-requests/${id}/transition`,
      {
        method: 'POST',
        body: JSON.stringify({ status: nextStatus, reason, assignedOwnerId }),
      },
    );
    if (resp.ok) {
      flash(`Build request updated: ${resp.data.previousStatus} → ${resp.data.newStatus}.`);
      loadOverview();
    } else {
      flash(resp.data.error || 'Could not update build request.', true);
    }
  };

  const handleUserStatusChange = async (userId: string, status: 'active' | 'suspended' | 'blocked') => {
    const reason = (userActionReason[userId] || '').trim();
    if (reason.length < 3) {
      flash('A reason (minimum 3 characters) is required before suspending, blocking, or restoring a user.', true);
      return;
    }
    if ((status === 'blocked' || status === 'suspended') && !window.confirm(`Confirm changing account status to ${status}?`)) {
      return;
    }
    const resp = await apiFetch(`/admin/users/${userId}/status`, {
      method: 'POST',
      body: JSON.stringify({ status, reason }),
    });
    if (resp.ok) {
      flash(`Account status changed to ${status} (existing projects preserved).`);
      loadOverview();
    } else {
      flash(resp.data.error || 'Failed to update user status.', true);
    }
  };

  const handleAddInternalUserNote = async (userId: string) => {
    const note = (userAdminNote[userId] || '').trim();
    if (!note) return;
    const resp = await apiFetch(`/admin/users/${userId}/notes`, {
      method: 'POST',
      body: JSON.stringify({ note }),
    });
    if (resp.ok) {
      setUserAdminNote({ ...userAdminNote, [userId]: '' });
      flash('Internal owner note recorded.');
      loadOverview();
    }
  };

  const handleOperateProject = async (projectId: string) => {
    const status = projOpStatus[projectId] || 'paused';
    const reason = (projOpReason[projectId] || '').trim();
    if (reason.length < 3) {
      flash('Please enter a reason (3+ chars) for pausing, resuming, holding, or rejecting project work.', true);
      return;
    }
    const resp = await apiFetch(`/admin/projects/${projectId}/operate`, {
      method: 'POST',
      body: JSON.stringify({ status, reason }),
    });
    if (resp.ok) {
      flash(`Project operation updated to ${status} and notification queued.`);
      loadOverview();
    } else {
      flash(resp.data.error || 'Project operation failed.', true);
    }
  };

  const handleUpdateAvailability = async (e: React.FormEvent) => {
    e.preventDefault();
    const resp = await apiFetch<{ status: string; reassigned: Array<unknown> }>('/admin/availability', {
      method: 'POST',
      body: JSON.stringify({ status: availStatus, notes: availNotes }),
    });
    if (resp.ok) {
      flash(`Availability updated to "${resp.data.status}".`);
      loadOverview();
    }
  };

  const handlePublishNotice = async (e: React.FormEvent) => {
    e.preventDefault();
    const resp = await apiFetch('/admin/notices', {
      method: 'POST',
      body: JSON.stringify({ title: noticeTitle, body: noticeBody, pinned: noticePinned }),
    });
    if (resp.ok) {
      setNoticeTitle('');
      setNoticeBody('');
      flash('Announcement published to Notice Board.');
      loadOverview();
    }
  };

  const handleSaveProviderConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!configValue.trim()) return;
    const resp = await apiFetch<{ updatedKeys: string[] }>('/admin/api-hub/configure', {
      method: 'POST',
      body: JSON.stringify({ entries: [{ key: configKey, value: configValue.trim() }] }),
    });
    if (resp.ok) {
      setConfigValue('');
      flash(`Encrypted and activated ${configKey} on backend.`);
      loadOverview();
    } else {
      flash(resp.data.error || 'Owner 1 or Owner 2 permission required.', true);
    }
  };

  const handleAuthorizeGmail = async () => {
    const resp = await apiFetch<{ configured: boolean; url?: string }>('/admin/gmail/auth-url');
    if (resp.ok && resp.data.url) {
      window.location.href = resp.data.url;
    } else {
      flash(resp.data.error || 'Configure GOOGLE_CLIENT_ID & GOOGLE_CLIENT_SECRET first.', true);
    }
  };

  const handleUpdateTeamEmail = async (userId: string, email: string) => {
    const resp = await apiFetch(`/admin/users/${userId}`, {
      method: 'PATCH',
      body: JSON.stringify({ email }),
    });
    if (resp.ok) {
      flash(`Updated official team member email to ${email}.`);
      loadOverview();
    }
  };

  const handleSaveTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    const resp = await apiFetch(`/admin/email-templates/${selectedTplKey}`, {
      method: 'PUT',
      body: JSON.stringify({ subjectTemplate: tplSubject, bodyHtml: tplHtml, bodyText: tplText }),
    });
    if (resp.ok) {
      flash(`Saved custom official template "${selectedTplKey}".`);
      loadOverview();
    } else {
      flash(resp.data.error || 'Could not save template.', true);
    }
  };

  const handleRetryEmail = async (logId: string) => {
    const resp = await apiFetch<{ status: string }>(`/admin/emails/${logId}/retry`, { method: 'POST' });
    flash(`Retry triggered — status: ${resp.data.status || 'checked'}`);
    loadOverview();
  };

  const filteredUsers = usersList.filter((u) => {
    const matchesSearch =
      !userSearch.trim() ||
      String(u.full_name).toLowerCase().includes(userSearch.toLowerCase()) ||
      String(u.username).toLowerCase().includes(userSearch.toLowerCase()) ||
      String(u.email || '').toLowerCase().includes(userSearch.toLowerCase());
    const matchesType =
      userTypeFilter === 'all' ||
      String(u.account_type) === userTypeFilter ||
      String(u.status) === userTypeFilter;
    return matchesSearch && matchesType;
  });

  const paidRevenue = payments
    .filter((p) => p.status === 'paid' && Boolean(p.verified_server_side))
    .reduce((acc, p) => acc + Number(p.amount_inr || 0), 0);

  // Exact 14-item Owner Control Center Navigation
  const NAV_14: Array<{ id: OwnerTab; label: string; icon: typeof Activity }> = [
    { id: 'overview', label: '1. Overview', icon: Activity },
    { id: 'build_requests', label: '2. Build Requests', icon: ClipboardCheck },
    { id: 'user_management', label: '3. User Management', icon: Users },
    { id: 'organization_management', label: '4. Organization Mgmt', icon: Building2 },
    { id: 'project_management', label: '5. Project Management', icon: FolderKanban },
    { id: 'payments', label: '6. Payments', icon: CreditCard },
    { id: 'usage_analytics', label: '7. Usage Analytics', icon: BarChart3 },
    { id: 'api_control_center', label: '8. API Control Center', icon: PlugZap },
    { id: 'email_center', label: '9. Email Center', icon: Mail },
    { id: 'team_management', label: '10. Team Management', icon: Briefcase },
    { id: 'notice_board', label: '11. Notice Board', icon: Bell },
    { id: 'reports', label: '12. Reports', icon: FileBarChart },
    { id: 'audit_logs', label: '13. Audit Logs', icon: Shield },
    { id: 'security_settings', label: '14. Security Settings', icon: ShieldAlert },
  ];

  return (
    <div className="min-h-screen cs-admin-shell text-[#1F1B2E]">
      <header className="border-b border-[#FBCFE8] bg-white/90 backdrop-blur-sm sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            {/* Pink robot strictly reserved for our internal 6-owner team pages */}
            <RobotMascot role="admin_pinky" mood="welcome" size="xs" />
            <div>
              <div className="font-bold text-base">ClariScope AI · Owner Control Center</div>
              <div className="text-xs text-[#9D174D] font-semibold">
                {user.fullName} ({user.officialRole}) · {user.username}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button type="button" onClick={onOpenUserDashboard} className="px-3 py-1.5 rounded-xl border border-[#E9E2F5] bg-white text-xs font-semibold">
              User Workspace
            </button>
            <button type="button" onClick={onExitToLanding} className="px-3 py-1.5 rounded-xl border border-[#E9E2F5] bg-white text-xs font-semibold">
              Home
            </button>
            <button type="button" onClick={onLogout} className="px-3 py-1.5 rounded-xl bg-[#FCE7F3] text-[#9D174D] text-xs font-semibold inline-flex items-center gap-1">
              <LogOut className="w-3.5 h-3.5" /> Logout
            </button>
          </div>
        </div>
      </header>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 grid lg:grid-cols-12 gap-6">
        <aside className="lg:col-span-3 space-y-4">
          <div className="cs-card p-5 text-center border-[#FBCFE8] bg-gradient-to-b from-white to-[#FCE7F3]/40">
            <RobotMascot role="admin_pinky" mood="working" size="md" caption={`Pinky · ${user.officialRole}`} />
            <p className="text-xs text-[#5B5470] mt-2">
              Owner Control Center — Build approvals, user governance, project operations & API telemetry.
            </p>
          </div>

          <nav className="cs-card p-2 space-y-1">
            {NAV_14.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setSection(item.id)}
                className={`w-full flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-semibold text-left transition ${
                  section === item.id ? 'bg-[#FCE7F3] text-[#9D174D]' : 'text-[#4C4563] hover:bg-[#FAF5FF]'
                }`}
              >
                <item.icon className="w-4 h-4 shrink-0" />
                {item.label}
              </button>
            ))}
          </nav>
        </aside>

        <main className="lg:col-span-9 space-y-6">
          {statusNotice && (
            <div className="p-3 rounded-2xl bg-[#DCFCE7] text-[#166534] text-sm border border-[#BBF7D0]">
              {statusNotice}
            </div>
          )}
          {errorNotice && (
            <div className="p-3 rounded-2xl bg-[#FEE2E2] text-[#991B1B] text-sm border border-[#FECACA]">
              {errorNotice}
            </div>
          )}

          {/* 1. OVERVIEW */}
          {section === 'overview' && (
            <div className="space-y-4">
              <div className="grid sm:grid-cols-4 gap-4">
                {[
                  ['Registered Users', usersList.length, 'bg-[#E0F2FE]/60'],
                  ['Build Requests', buildRequests.length, 'bg-[#FCE7F3]/60'],
                  ['Active Projects', projects.length, 'bg-[#F3E8FF]/60'],
                  ['Verified Revenue (INR)', `₹${paidRevenue.toLocaleString()}`, 'bg-[#DCFCE7]/60'],
                ].map(([label, val, tone]) => (
                  <div key={String(label)} className={`cs-card p-5 ${tone}`}>
                    <div className="text-xs font-semibold text-[#5B5470]">{label}</div>
                    <div className="text-2xl font-bold mt-1">{String(val)}</div>
                  </div>
                ))}
              </div>
              <div className="cs-card p-6 text-sm">
                <h3 className="font-bold mb-2">Recent Contact Queries ({contactQueries.length})</h3>
                {contactQueries.slice(0, 5).map((q) => (
                  <div key={String(q.id)} className="py-2 border-b border-[#F3E8FF] text-xs flex justify-between">
                    <span><strong>{String(q.reference_id)}</strong> — {String(q.subject)} ({String(q.email)})</span>
                    <span className="font-semibold">{String(q.status)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 2. BUILD REQUESTS */}
          {section === 'build_requests' && (
            <div className="cs-card p-6 space-y-4">
              <h2 className="text-xl font-bold">Application-Building Request Approvals ({buildRequests.length})</h2>
              <p className="text-xs text-[#5B5470]">
                Review customer build requests, inspect briefs, assign owners, and transition across all 10 official statuses. Work cannot start while payment is pending.
              </p>
              {buildRequests.length === 0 ? (
                <p className="text-sm text-[#5B5470]">No customer build requests submitted yet.</p>
              ) : (
                buildRequests.map((br) => {
                  const bid = String(br.id);
                  return (
                    <div key={bid} className="p-4 rounded-2xl border border-[#E9E2F5] bg-white space-y-3 text-xs">
                      <div className="flex flex-wrap justify-between items-start gap-2">
                        <div>
                          <div className="font-bold text-sm">{String(br.project_title)} ({String(br.app_type)})</div>
                          <div className="text-[#5B5470]">
                            Request: <code>{bid}</code> · By: {String(br.user_name)} ({String(br.user_email)})
                            {br.organization_name ? ` · Org: ${String(br.organization_name)}` : ''}
                          </div>
                          <div className="text-[#5B5470]">
                            Timeline: {String(br.proposed_timeline)} · Complexity: {String(br.estimated_complexity)} · Payment: <strong>{String(br.payment_status)}</strong>
                          </div>
                        </div>
                        <span className="px-2.5 py-1 rounded-full bg-[#F3E8FF] text-[#6D28D9] font-bold">
                          {String(br.status)}
                        </span>
                      </div>

                      <div className="p-2.5 rounded-xl bg-[#FAF5FF] text-[#4C4563]">
                        <strong>Deliverables:</strong> {String(br.expected_deliverables)}
                      </div>

                      <div className="flex flex-wrap gap-2 items-center">
                        <select
                          value={reqOwnerMap[bid] ?? String(br.assigned_owner_id || '')}
                          onChange={(e) => setReqOwnerMap({ ...reqOwnerMap, [bid]: e.target.value })}
                          className="px-2.5 py-1.5 rounded-xl border border-[#E9E2F5] bg-[#FFFDF9]"
                        >
                          <option value="">Assign Owner...</option>
                          {availability.map((m) => (
                            <option key={String(m.user_id)} value={String(m.user_id)}>
                              {String(m.full_name)} ({String(m.official_role)})
                            </option>
                          ))}
                        </select>
                        <input
                          placeholder="Reason / customer feedback"
                          value={reqReasonMap[bid] || ''}
                          onChange={(e) => setReqReasonMap({ ...reqReasonMap, [bid]: e.target.value })}
                          className="flex-1 min-w-[200px] px-2.5 py-1.5 rounded-xl border border-[#E9E2F5] bg-[#FFFDF9]"
                        />
                        <select
                          defaultValue={String(br.status)}
                          onChange={(e) => handleTransitionBuildRequest(bid, e.target.value)}
                          className="px-2.5 py-1.5 rounded-xl border border-[#7C3AED] bg-[#F3E8FF] text-[#6D28D9] font-bold"
                        >
                          {BUILD_STATUSES.map((s) => (
                            <option key={s} value={s}>{s}</option>
                          ))}
                        </select>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}

          {/* 3. USER MANAGEMENT */}
          {section === 'user_management' && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs">
                <div className="cs-card p-3 bg-white"><div>Total</div><strong className="text-lg">{usersList.length}</strong></div>
                <div className="cs-card p-3 bg-[#DCFCE7]/50"><div>Active</div><strong className="text-lg">{usersList.filter((u) => u.status === 'active').length}</strong></div>
                <div className="cs-card p-3 bg-[#E0F2FE]/50"><div>Verified Email</div><strong className="text-lg">{usersList.filter((u) => Boolean(u.email_verified)).length}</strong></div>
                <div className="cs-card p-3 bg-[#FEF9C3]/60"><div>Suspended</div><strong className="text-lg">{usersList.filter((u) => u.status === 'suspended').length}</strong></div>
                <div className="cs-card p-3 bg-[#FEE2E2]/60"><div>Blocked</div><strong className="text-lg">{usersList.filter((u) => u.status === 'blocked').length}</strong></div>
              </div>

              <div className="cs-card p-5 space-y-4">
                <div className="flex flex-wrap gap-2">
                  <input placeholder="Search name, username, email..." value={userSearch} onChange={(e) => setUserSearch(e.target.value)} className="flex-1 min-w-[200px] px-3 py-2 rounded-xl border border-[#E9E2F5] text-xs" />
                  <select value={userTypeFilter} onChange={(e) => setUserTypeFilter(e.target.value)} className="px-3 py-2 rounded-xl border border-[#E9E2F5] text-xs">
                    <option value="all">All Accounts</option>
                    <option value="personal">Personal</option>
                    <option value="organization">Organization</option>
                    <option value="team">Official Team</option>
                    <option value="suspended">Suspended</option>
                    <option value="blocked">Blocked</option>
                  </select>
                </div>

                <div className="space-y-3">
                  {filteredUsers.map((u) => {
                    const uid = String(u.id);
                    const draftEmail = teamEmailDrafts[uid] ?? String(u.email || '');
                    const notesForUser = userAdminNotes.filter((n) => n.target_user_id === uid);
                    return (
                      <div key={uid} className="p-4 rounded-2xl border border-[#E9E2F5] bg-white space-y-2 text-xs">
                        <div className="flex flex-wrap justify-between gap-2">
                          <div>
                            <strong className="text-sm">{String(u.full_name)}</strong> · <code>{String(u.username)}</code>
                            <div className="text-[#5B5470]">
                              Type: {String(u.official_role || u.account_type)} · Email: {String(u.email || 'None')} ({u.email_verified ? 'Verified' : 'Unverified'}) · Joined: {new Date(String(u.created_at)).toLocaleDateString()}
                            </div>
                          </div>
                          <span className={`px-2.5 py-0.5 rounded-full font-bold h-fit ${u.status === 'active' ? 'bg-[#DCFCE7] text-[#166534]' : 'bg-[#FEE2E2] text-[#991B1B]'}`}>
                            {String(u.status)}
                          </span>
                        </div>

                        {u.is_official_team && user.officialRole?.startsWith('Owner') ? (
                          <div className="flex gap-2 items-center">
                            <input value={draftEmail} onChange={(e) => setTeamEmailDrafts({ ...teamEmailDrafts, [uid]: e.target.value })} placeholder="Assign official team email" className="px-2.5 py-1 rounded-lg border border-[#E9E2F5]" />
                            <button type="button" onClick={() => handleUpdateTeamEmail(uid, draftEmail)} className="px-2.5 py-1 rounded-lg bg-[#F3E8FF] text-[#6D28D9] font-semibold">
                              Save Team Email
                            </button>
                          </div>
                        ) : null}

                        <div className="flex flex-wrap gap-2 items-center pt-1">
                          <input
                            placeholder="Required reason for suspend/block/restore..."
                            value={userActionReason[uid] || ''}
                            onChange={(e) => setUserActionReason({ ...userActionReason, [uid]: e.target.value })}
                            className="flex-1 min-w-[200px] px-2.5 py-1 rounded-lg border border-[#E9E2F5]"
                          />
                          {u.status === 'active' ? (
                            <>
                              <button type="button" onClick={() => handleUserStatusChange(uid, 'suspended')} className="px-2.5 py-1 rounded-lg bg-[#FEF9C3] text-[#854D0E] font-semibold">Suspend</button>
                              <button type="button" onClick={() => handleUserStatusChange(uid, 'blocked')} className="px-2.5 py-1 rounded-lg bg-[#FEE2E2] text-[#991B1B] font-semibold">Block</button>
                            </>
                          ) : (
                            <button type="button" onClick={() => handleUserStatusChange(uid, 'active')} className="px-2.5 py-1 rounded-lg bg-[#DCFCE7] text-[#166534] font-semibold">Restore / Unblock</button>
                          )}
                        </div>

                        <div className="flex gap-2">
                          <input
                            placeholder="Internal admin note (hidden from customers)..."
                            value={userAdminNote[uid] || ''}
                            onChange={(e) => setUserAdminNote({ ...userAdminNote, [uid]: e.target.value })}
                            className="flex-1 px-2.5 py-1 rounded-lg border border-[#E9E2F5]"
                          />
                          <button type="button" onClick={() => handleAddInternalUserNote(uid)} className="px-2.5 py-1 rounded-lg bg-[#F1F5F9] font-semibold">Add Note</button>
                        </div>

                        {notesForUser.length > 0 && (
                          <div className="p-2 rounded-lg bg-[#FAF5FF] space-y-0.5">
                            {notesForUser.slice(0, 3).map((n) => (
                              <div key={String(n.id)}>• [{String(n.author_role)}] {String(n.note)} {n.reason ? `(${String(n.reason)})` : ''}</div>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* 4. ORGANIZATION MANAGEMENT */}
          {section === 'organization_management' && (
            <div className="cs-card p-6 space-y-4 text-xs">
              <h2 className="text-xl font-bold">Organizations ({organizations.length}) & Invitations ({invitations.length})</h2>
              {organizations.map((org) => (
                <div key={String(org.id)} className="p-3 rounded-xl border border-[#E9E2F5] bg-white">
                  <strong className="text-sm">{String(org.name)}</strong> · {String(org.email)} · Seats: {String(org.member_limit)}
                </div>
              ))}
              {invitations.map((inv) => (
                <div key={String(inv.id)} className="p-2.5 rounded-xl border border-[#F3E8FF] flex justify-between">
                  <span><strong>{String(inv.full_name)}</strong> ({String(inv.email)}) — {String(inv.assigned_role)}</span>
                  <span className="font-bold">{String(inv.invitation_status)}</span>
                </div>
              ))}
            </div>
          )}

          {/* 5. PROJECT MANAGEMENT */}
          {section === 'project_management' && (
            <div className="cs-card p-6 space-y-4">
              <h2 className="text-xl font-bold">Project Operations (Continue, Pause, Resume, Hold, Reject, Complete)</h2>
              <p className="text-xs text-[#5B5470]">Independent from user account blocking; every status transition logs its reason and notifies the project owner.</p>
              {projects.map((p) => {
                const pid = String(p.id);
                return (
                  <div key={pid} className="p-4 rounded-2xl border border-[#E9E2F5] bg-white space-y-2 text-xs">
                    <div className="flex justify-between">
                      <strong className="text-sm">{String(p.title)}</strong>
                      <span className="px-2.5 py-0.5 rounded-full bg-[#F3E8FF] text-[#6D28D9] font-bold">{String(p.status)}</span>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <select value={projOpStatus[pid] || String(p.status)} onChange={(e) => setProjOpStatus({ ...projOpStatus, [pid]: e.target.value })} className="px-2.5 py-1.5 rounded-lg border border-[#E9E2F5]">
                        <option value="in_progress">Continue / In Progress</option>
                        <option value="paused">Pause Work</option>
                        <option value="clarification_needed">Request Clarification</option>
                        <option value="payment_hold">Hold for Payment</option>
                        <option value="rejected">Reject Project</option>
                        <option value="completed">Complete Work</option>
                      </select>
                      <input placeholder="Required operation reason..." value={projOpReason[pid] || ''} onChange={(e) => setProjOpReason({ ...projOpReason, [pid]: e.target.value })} className="flex-1 min-w-[200px] px-2.5 py-1.5 rounded-lg border border-[#E9E2F5]" />
                      <button type="button" onClick={() => handleOperateProject(pid)} className="px-3 py-1.5 rounded-lg bg-[#7C3AED] text-white font-semibold">Apply</button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* 6. PAYMENTS */}
          {section === 'payments' && (
            <div className="cs-card p-6 space-y-4 text-xs">
              <h2 className="text-xl font-bold">Payments & Financial Overview</h2>
              <div className="grid sm:grid-cols-4 gap-3">
                <div className="p-3 rounded-xl bg-[#DCFCE7]/60"><div>Verified Paid</div><strong className="text-lg">₹{paidRevenue}</strong></div>
                <div className="p-3 rounded-xl bg-[#FEF9C3]/60"><div>Pending</div><strong className="text-lg">{payments.filter((p) => p.status === 'pending').length}</strong></div>
                <div className="p-3 rounded-xl bg-[#FEE2E2]/60"><div>Failed</div><strong className="text-lg">{payments.filter((p) => p.status === 'verification_failed').length}</strong></div>
                <div className="p-3 rounded-xl bg-[#F1F5F9]"><div>Refunded</div><strong className="text-lg">{payments.filter((p) => p.refund_status === 'refunded').length}</strong></div>
              </div>
              {payments.map((p) => (
                <div key={String(p.id)} className="p-3 rounded-xl border border-[#E9E2F5] flex justify-between">
                  <span>{String(p.receipt_number)} — INR {String(p.amount_inr)} ({String(p.provider)})</span>
                  <strong>{String(p.status)}</strong>
                </div>
              ))}
            </div>
          )}

          {/* 7. USAGE ANALYTICS & EDA PLOTS */}
          {section === 'usage_analytics' && (
            <div className="space-y-4 text-xs">
              <div className="cs-card p-6 space-y-4">
                <h2 className="text-xl font-bold">Application Usage Analytics (Live Database Telemetry)</h2>
                <div className="grid sm:grid-cols-3 gap-3">
                  <div className="p-4 rounded-xl bg-[#F3E8FF]/60"><div>Total Users</div><strong className="text-xl">{usersList.length}</strong></div>
                  <div className="p-4 rounded-xl bg-[#E0F2FE]/60"><div>Organizations</div><strong className="text-xl">{organizations.length}</strong></div>
                  <div className="p-4 rounded-xl bg-[#DCFCE7]/60"><div>Total Projects</div><strong className="text-xl">{projects.length}</strong></div>
                  <div className="p-4 rounded-xl bg-[#FEF9C3]/60"><div>Build Requests</div><strong className="text-xl">{buildRequests.length}</strong></div>
                  <div className="p-4 rounded-xl bg-[#FCE7F3]/60"><div>API Gateway Calls</div><strong className="text-xl">{recentLogs.length}</strong></div>
                  <div className="p-4 rounded-xl bg-[#F1F5F9]"><div>Attachment Storage</div><strong className="text-xl">{Math.round(storageUsageBytes / 1024)} KB</strong></div>
                </div>
              </div>

              <BiAnalyticsCharts
                bi={biFiltered}
                daysFilter={daysFilter}
                accountTypeFilter={accountTypeFilter}
                onChangeDays={setDaysFilter}
                onChangeAccountType={setAccountTypeFilter}
              />
            </div>
          )}

          {/* 8. API CONTROL CENTER (ANALYTICS + ML FUTURE API INTELLIGENCE; PRE-ACTIVATED ENV HUB) */}
          {section === 'api_control_center' && (
            <div className="space-y-5">
              <div className="cs-card p-6">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                  <div>
                    <h2 className="text-xl font-bold flex items-center gap-2"><PlugZap className="w-5 h-5 text-[#7C3AED]" /> API Control &amp; Consumption Intelligence Center</h2>
                    <p className="text-xs text-[#5B5470]">
                      Pre-activated automatically via Vercel &amp; server environment variables — end users never see keys or provider routing. Only Owners &amp; CEOs view API analytics, consumer usage, and ML future API recommendations.
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {user.officialRole?.startsWith('Owner') && (
                      <>
                        <button type="button" onClick={handleAuthorizeGmail} className="px-3.5 py-2 rounded-xl bg-[#FCE7F3] text-[#9D174D] border border-[#FBCFE8] text-xs font-semibold">
                          Authorize Gmail OAuth (patilwork4@gmail.com)
                        </button>
                        <button type="button" onClick={() => setShowKeyVaultDrawer((v) => !v)} className="px-3.5 py-2 rounded-xl bg-[#F3E8FF] text-[#6D28D9] text-xs font-semibold">
                          {showKeyVaultDrawer ? 'Hide Vault Rotation' : 'Owner Vault Rotation'}
                        </button>
                      </>
                    )}
                  </div>
                </div>

                {user.officialRole?.startsWith('Owner') && showKeyVaultDrawer && (
                  <form onSubmit={handleSaveProviderConfig} className="mb-5 p-4 rounded-2xl bg-[#FAF5FF] border border-[#E9E2F5] flex flex-wrap gap-2 items-center">
                    <div className="w-full text-[11px] text-[#5B5470] mb-1">
                      Optional credential override (encrypted AES-256-GCM in backend vault &amp; synced to local <code>.env</code>; for permanent Vercel deploys also set in Vercel Environment Variables).
                    </div>
                    <select value={configKey} onChange={(e) => setConfigKey(e.target.value)} className="px-3 py-2 rounded-xl border border-[#E9E2F5] bg-white text-xs font-semibold">
                      <option value="GMAIL_APP_PASSWORD">GMAIL_APP_PASSWORD (patilwork4@gmail.com SMTP)</option>
                      <option value="GOOGLE_CLIENT_ID">GOOGLE_CLIENT_ID (Google OAuth / Gmail)</option>
                      <option value="GOOGLE_CLIENT_SECRET">GOOGLE_CLIENT_SECRET (Google OAuth / Gmail)</option>
                      <option value="GMAIL_OAUTH_REFRESH_TOKEN">GMAIL_OAUTH_REFRESH_TOKEN (Gmail API)</option>
                      <option value="GEMINI_API_KEY">GEMINI_API_KEY (Google Gemini)</option>
                      <option value="GROQ_API_KEY">GROQ_API_KEY (Groq Cloud LLMs)</option>
                      <option value="CLAUDE_API_KEY">CLAUDE_API_KEY (Anthropic Claude)</option>
                      <option value="MICROSOFT_CLIENT_ID">MICROSOFT_CLIENT_ID (Microsoft Entra / MSAL)</option>
                      <option value="MICROSOFT_CLIENT_SECRET">MICROSOFT_CLIENT_SECRET (Microsoft Entra)</option>
                      <option value="GITHUB_CLIENT_ID">GITHUB_CLIENT_ID (GitHub OAuth)</option>
                      <option value="GITHUB_CLIENT_SECRET">GITHUB_CLIENT_SECRET (GitHub OAuth)</option>
                      <option value="GITHUB_TOKEN">GITHUB_TOKEN (GitHub Repo API)</option>
                      <option value="VERCEL_TOKEN">VERCEL_TOKEN (Vercel Deployments)</option>
                      <option value="FIREBASE_PROJECT_ID">FIREBASE_PROJECT_ID (Firestore / Auth)</option>
                      <option value="FIREBASE_CLIENT_EMAIL">FIREBASE_CLIENT_EMAIL (Firestore / GCS)</option>
                      <option value="FIREBASE_PRIVATE_KEY">FIREBASE_PRIVATE_KEY (Firestore / GCS)</option>
                      <option value="GCS_BUCKET_NAME">GCS_BUCKET_NAME (Google Cloud Storage)</option>
                      <option value="PAYMENT_PROVIDER">PAYMENT_PROVIDER (stripe / razorpay)</option>
                      <option value="PAYMENT_API_KEY">PAYMENT_API_KEY</option>
                      <option value="PAYMENT_API_SECRET">PAYMENT_API_SECRET</option>
                    </select>
                    <input type="password" placeholder="Paste key/secret (encrypted AES-256-GCM)" value={configValue} onChange={(e) => setConfigValue(e.target.value)} className="flex-1 min-w-[220px] px-3 py-2 rounded-xl border border-[#E9E2F5] bg-white text-xs" />
                    <button type="submit" className="px-4 py-2 rounded-xl bg-[#7C3AED] text-white text-xs font-semibold">Save &amp; Rotate</button>
                  </form>
                )}

                <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {providers.map((p) => (
                    <div key={String(p.id)} className="p-3.5 rounded-2xl border border-[#E9E2F5] bg-[#FFFDF9] space-y-1 text-xs">
                      <div className="flex justify-between items-start gap-2">
                        <div>
                          <div className="text-[#6D28D9] font-semibold">{String(p.provider_name)}</div>
                          <strong className="text-sm">{String(p.service_name)}</strong>
                        </div>
                        <span className={`px-2 py-0.5 rounded-full font-bold text-[10px] ${String(p.api_status) === 'connected' ? 'bg-[#DCFCE7] text-[#166534]' : 'bg-[#F3E8FF] text-[#6D28D9]'}`}>
                          {String(p.api_status).replace(/_/g, ' ')}
                        </span>
                      </div>
                      <p className="text-[#4C4563] text-[11px]">{String(p.purpose)}</p>
                      <div>Requests: <strong>{String(p.request_count)}</strong> · Errors: <strong>{String(p.error_count)}</strong> · Latency: <strong>{String(p.avg_latency_ms)} ms</strong></div>
                      <div className="text-[#6E6785] text-[11px]">{String(p.cost_info)}</div>
                    </div>
                  ))}
                </div>
              </div>

              <BiAnalyticsCharts
                bi={biFiltered}
                daysFilter={daysFilter}
                accountTypeFilter={accountTypeFilter}
                onChangeDays={setDaysFilter}
                onChangeAccountType={setAccountTypeFilter}
              />
            </div>
          )}

          {/* 9. EMAIL CENTER */}
          {section === 'email_center' && (
            <div className="space-y-4">
              <div className="cs-card p-6 overflow-x-auto text-xs">
                <h2 className="text-xl font-bold mb-2">Organization Email Center (patilwork4@gmail.com)</h2>
                <table className="w-full text-left">
                  <thead>
                    <tr className="border-b border-[#E9E2F5] text-[#5B5470]">
                      <th className="py-2 pr-3">Recipient</th><th className="py-2 pr-3">Type</th><th className="py-2 pr-3">Status</th><th className="py-2 pr-3">Details</th><th className="py-2">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {emailLogs.map((l) => (
                      <tr key={String(l.id)} className="border-b border-[#F3E8FF]">
                        <td className="py-2 pr-3 font-semibold">{String(l.recipient_email)}</td>
                        <td className="py-2 pr-3">{String(l.email_type)}</td>
                        <td className="py-2 pr-3 font-bold">{String(l.status)}</td>
                        <td className="py-2 pr-3 text-[#6E6785]">{String(l.error_message || l.provider_message_id || 'OK')}</td>
                        <td className="py-2">
                          {['failed', 'awaiting_provider_auth'].includes(String(l.status)) && (
                            <button type="button" onClick={() => handleRetryEmail(String(l.id))} className="px-2 py-1 rounded bg-[#F3E8FF] text-[#6D28D9] font-semibold">Retry</button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {user.officialRole?.startsWith('Owner') && (
                <form onSubmit={handleSaveTemplate} className="cs-card p-6 space-y-3">
                  <h3 className="font-bold text-base">Official Email Template Editor</h3>
                  <select value={selectedTplKey} onChange={(e) => {
                    const k = e.target.value;
                    setSelectedTplKey(k);
                    const f = templates.find((t) => t.template_key === k);
                    if (f) { setTplSubject(String(f.subject_template || '')); setTplHtml(String(f.body_html || '')); setTplText(String(f.body_text || '')); }
                  }} className="w-full px-3 py-2 rounded-xl border border-[#E9E2F5] text-xs font-semibold">
                    {templates.map((t) => <option key={String(t.template_key)} value={String(t.template_key)}>{String(t.template_key)}</option>)}
                  </select>
                  <input value={tplSubject} onChange={(e) => setTplSubject(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-[#E9E2F5] text-xs" />
                  <textarea rows={4} value={tplHtml} onChange={(e) => setTplHtml(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-[#E9E2F5] text-xs font-mono" />
                  <textarea rows={3} value={tplText} onChange={(e) => setTplText(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-[#E9E2F5] text-xs font-mono" />
                  <button type="submit" className="px-4 py-2 rounded-xl bg-[#7C3AED] text-white text-xs font-semibold">Save Official Template</button>
                </form>
              )}
            </div>
          )}

          {/* 10. TEAM MANAGEMENT */}
          {section === 'team_management' && (
            <div className="cs-card p-6 space-y-4">
              <h2 className="text-xl font-bold">Six-Member Owner Team Collaboration & Availability</h2>
              <form onSubmit={handleUpdateAvailability} className="flex flex-wrap gap-3 items-center p-4 rounded-2xl bg-[#FCE7F3]/40 border border-[#FBCFE8]">
                <select value={availStatus} onChange={(e) => setAvailStatus(e.target.value)} className="px-3 py-2 rounded-xl border border-[#E9E2F5] bg-white text-sm">
                  <option>Available</option><option>Tea Break</option><option>Lunch Break</option><option>Short Break</option><option>On Leave</option><option>Resumed</option>
                </select>
                <input placeholder="Note..." value={availNotes} onChange={(e) => setAvailNotes(e.target.value)} className="flex-1 px-3 py-2 rounded-xl border border-[#E9E2F5] bg-white text-sm" />
                <button type="submit" className="px-4 py-2 rounded-xl bg-[#9D174D] text-white text-xs font-semibold">Update My Status</button>
              </form>
              <div className="grid sm:grid-cols-2 gap-3">
                {availability.map((m) => (
                  <div key={String(m.user_id)} className="p-4 rounded-2xl border border-[#E9E2F5] bg-white flex justify-between items-center">
                    <div><div className="font-bold text-sm">{String(m.full_name)}</div><div className="text-xs text-[#6D28D9]">{String(m.official_role)}</div></div>
                    <span className="text-xs font-bold px-2.5 py-1 rounded-full bg-[#F3E8FF] text-[#6D28D9]">{String(m.status)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 11. NOTICE BOARD */}
          {section === 'notice_board' && (
            <div className="cs-card p-6 space-y-4">
              <h2 className="text-xl font-bold">Notice Board Manager</h2>
              <form onSubmit={handlePublishNotice} className="space-y-3 p-4 rounded-2xl bg-[#FAF5FF]">
                <input required placeholder="Title" value={noticeTitle} onChange={(e) => setNoticeTitle(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-[#E9E2F5] bg-white text-sm" />
                <textarea required rows={3} placeholder="Body" value={noticeBody} onChange={(e) => setNoticeBody(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-[#E9E2F5] bg-white text-sm" />
                <div className="flex justify-between items-center">
                  <label className="text-xs flex items-center gap-1.5"><input type="checkbox" checked={noticePinned} onChange={(e) => setNoticePinned(e.target.checked)} /> Pin notice</label>
                  <button type="submit" className="px-4 py-2 rounded-xl bg-[#7C3AED] text-white text-xs font-semibold">Publish Notice</button>
                </div>
              </form>
              {announcements.map((a) => (
                <div key={String(a.id)} className="p-3 rounded-xl border border-[#E9E2F5] text-xs">
                  <strong>{a.pinned ? '📌 ' : ''}{String(a.title)}</strong>
                  <p className="text-[#4C4563] mt-1">{String(a.body)}</p>
                </div>
              ))}
            </div>
          )}

          {/* 12. REPORTS & EXPORTABLE BI SUMMARY */}
          {section === 'reports' && (
            <div className="space-y-4 text-xs">
              <div className="cs-card p-6 space-y-3">
                <div className="flex flex-wrap justify-between items-center gap-2">
                  <h2 className="text-xl font-bold">Executive BI, EDA &amp; Project Operations Reports</h2>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => window.print()}
                      className="px-3 py-1.5 rounded-xl bg-[#7C3AED] text-white font-semibold"
                    >
                      Print Executive BI Report
                    </button>
                    {biFiltered && (
                      <button
                        type="button"
                        onClick={() => {
                          const blob = new Blob([JSON.stringify(biFiltered, null, 2)], { type: 'application/json' });
                          const url = URL.createObjectURL(blob);
                          const a = document.createElement('a');
                          a.href = url;
                          a.download = `clariscope-bi-eda-${new Date().toISOString().slice(0, 10)}.json`;
                          a.click();
                          URL.revokeObjectURL(url);
                        }}
                        className="px-3 py-1.5 rounded-xl border border-[#E9E2F5] bg-white font-semibold"
                      >
                        Export BI JSON
                      </button>
                    )}
                  </div>
                </div>
                <p className="text-[#5B5470]">Project operations log ({projectOperations.length} records):</p>
                {projectOperations.map((op) => (
                  <div key={String(op.id)} className="p-3 rounded-xl border border-[#E9E2F5] bg-white">
                    <strong>[{String(op.actor_role)}]</strong> {String(op.previous_status)} → <strong>{String(op.new_status)}</strong> · Reason: {String(op.reason)}
                  </div>
                ))}
              </div>
              <BiAnalyticsCharts
                bi={biFiltered}
                daysFilter={daysFilter}
                accountTypeFilter={accountTypeFilter}
                onChangeDays={setDaysFilter}
                onChangeAccountType={setAccountTypeFilter}
              />
            </div>
          )}

          {/* 13. AUDIT LOGS */}
          {section === 'audit_logs' && (
            <div className="cs-card p-6 space-y-2 text-xs">
              <h2 className="text-xl font-bold mb-2">Owner & Security Audit Logs</h2>
              <div className="max-h-[520px] overflow-y-auto space-y-1.5">
                {auditLogs.map((a) => (
                  <div key={String(a.id)} className="p-2.5 rounded-xl bg-[#FAF5FF] border border-[#E9E2F5] flex justify-between gap-2">
                    <span><strong>{String(a.action)}</strong> by {String(a.actor_username || 'system')} ({String(a.target_type)})</span>
                    <span className="text-[#6E6785]">{new Date(String(a.created_at)).toLocaleString()}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 14. SECURITY SETTINGS */}
          {section === 'security_settings' && (
            <div className="cs-card p-6 space-y-4 text-xs">
              <h2 className="text-xl font-bold">Six-Owner Role-Based Access Policy</h2>
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#E9E2F5] text-[#5B5470]">
                    <th className="py-2 pr-3">Designation</th><th className="py-2 pr-3">Members</th><th className="py-2">Explicit Scope</th>
                  </tr>
                </thead>
                <tbody>
                  <tr className="border-b border-[#F3E8FF]">
                    <td className="py-2 pr-3 font-bold">Owner 1 & Owner 2</td>
                    <td className="py-2 pr-3">Yuvraj Nandu Patil, Sharvari Balapurkar</td>
                    <td className="py-2">Full wildcard (`*`): API Vault secrets, Gmail OAuth, Email templates, Build approvals, User suspend/block, Team emails.</td>
                  </tr>
                  <tr>
                    <td className="py-2 pr-3 font-bold">CEO 1 – CEO 4</td>
                    <td className="py-2 pr-3">Payal Patil, Vidhi Chandrashekhar Patil, Vaibhavi Borse, Aditi Ranalkar</td>
                    <td className="py-2">Read/review Build Requests, User management, Project operations, Availability, Notices, Queries, API Hub telemetry & Reports (blocked from raw secret vault mutation).</td>
                  </tr>
                </tbody>
              </table>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
