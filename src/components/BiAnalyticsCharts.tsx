import { Activity, AlertTriangle, BarChart3, Cpu, Sparkles, TrendingUp, Users } from 'lucide-react';

export interface BiAnalyticsPayload {
  generatedAt: string;
  filters: { days?: number | null; accountType?: string | null; status?: string | null };
  kpis: {
    totalApiCalls: number;
    successRatePct: number;
    errorRatePct: number;
    fallbackRatePct: number;
    meanLatencyMs: number;
    medianLatencyMs: number;
    p95LatencyMs: number;
    maxLatencyMs: number;
    totalEstimatedCostUsd: number;
    activeConsumers: number;
  };
  providerConsumption: Array<{
    providerId: string;
    providerName: string;
    serviceName: string;
    apiStatus: string;
    requestCount: number;
    errorCount: number;
    errorRatePct: number;
    meanLatencyMs: number;
    p95LatencyMs: number;
    estimatedCostUsd: number;
    sharePct: number;
  }>;
  topUserConsumers: Array<{
    userId: string;
    fullName: string;
    username: string;
    role: string;
    accountType: string;
    apiCalls: number;
    errorCalls: number;
    avgLatencyMs: number;
    totalCostUsd: number;
    projectCount: number;
    lastActiveAt: string;
  }>;
  timeSeries: Array<{
    date: string;
    requests: number;
    errors: number;
    avgLatencyMs: number;
  }>;
  latencyDistribution: Array<{ bucket: string; count: number; pct: number }>;
  pathwayBreakdown: Array<{ pathway: string; count: number; pct: number }>;
  roleBreakdown: Array<{ role: string; users: number; apiCalls: number }>;
  mlFutureApiRecommendations: Array<{
    apiCategory: string;
    recommendedProviders: string[];
    demandCount: number;
    demandSharePct: number;
    mlConfidenceScore: number;
    matchedTerms: string[];
    sampleEvidence: string[];
    rationale: string;
    priority: 'High' | 'Medium' | 'Emerging';
  }>;
  mlMethodologyNote: string;
}

interface BiAnalyticsChartsProps {
  bi: BiAnalyticsPayload | null;
  daysFilter: string;
  accountTypeFilter: string;
  onChangeDays: (days: string) => void;
  onChangeAccountType: (accountType: string) => void;
}

export function BiAnalyticsCharts({
  bi,
  daysFilter,
  accountTypeFilter,
  onChangeDays,
  onChangeAccountType,
}: BiAnalyticsChartsProps) {
  if (!bi) {
    return (
      <div className="cs-card p-6 text-xs text-[#5B5470]">
        Loading real-time BI &amp; EDA telemetry...
      </div>
    );
  }

  const maxProviderReqs = Math.max(1, ...bi.providerConsumption.map((p) => p.requestCount));
  const maxUserCalls = Math.max(1, ...bi.topUserConsumers.map((u) => u.apiCalls));
  const maxSeriesReqs = Math.max(1, ...bi.timeSeries.map((t) => t.requests));
  const maxLatBucket = Math.max(1, ...bi.latencyDistribution.map((b) => b.count));

  // Build SVG polyline points for Time-Series Area/Line Plot (width 520 x height 140)
  const plotW = 520;
  const plotH = 130;
  const ptsReq = bi.timeSeries
    .map((pt, i) => {
      const x = bi.timeSeries.length <= 1 ? plotW / 2 : (i / (bi.timeSeries.length - 1)) * (plotW - 24) + 12;
      const y = plotH - 16 - (pt.requests / maxSeriesReqs) * (plotH - 32);
      return `${x},${y}`;
    })
    .join(' ');
  const ptsErr = bi.timeSeries
    .map((pt, i) => {
      const x = bi.timeSeries.length <= 1 ? plotW / 2 : (i / (bi.timeSeries.length - 1)) * (plotW - 24) + 12;
      const y = plotH - 16 - (pt.errors / maxSeriesReqs) * (plotH - 32);
      return `${x},${y}`;
    })
    .join(' ');

  // Outcome Donut Chart calculations
  const successCalls = Math.max(0, bi.kpis.totalApiCalls - Math.round((bi.kpis.errorRatePct / 100) * bi.kpis.totalApiCalls));
  const successDeg = bi.kpis.totalApiCalls > 0 ? Math.round((successCalls / bi.kpis.totalApiCalls) * 360) : 360;

  return (
    <div className="space-y-5 text-xs">
      {/* Filter Toolbar */}
      <div className="cs-card p-4 flex flex-wrap items-center justify-between gap-3 bg-[#FFFDF9]">
        <div>
          <h3 className="text-base font-bold flex items-center gap-1.5 text-[#1F1B2E]">
            <BarChart3 className="w-4 h-4 text-[#7C3AED]" />
            Company-Only API Consumption BI &amp; Exploratory Data Analysis (EDA)
          </h3>
          <p className="text-[11px] text-[#5B5470]">
            Restricted to our 6-member Owner &amp; CEO team · End users never see API keys, consumption, or provider telemetry.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <select
            value={daysFilter}
            onChange={(e) => onChangeDays(e.target.value)}
            aria-label="Date window filter"
            className="px-3 py-1.5 rounded-xl border border-[#E9E2F5] bg-white font-semibold"
          >
            <option value="all">All Time</option>
            <option value="7">Last 7 Days</option>
            <option value="30">Last 30 Days</option>
            <option value="90">Last 90 Days</option>
          </select>
          <select
            value={accountTypeFilter}
            onChange={(e) => onChangeAccountType(e.target.value)}
            aria-label="Account type filter"
            className="px-3 py-1.5 rounded-xl border border-[#E9E2F5] bg-white font-semibold"
          >
            <option value="all">All Account Types</option>
            <option value="personal">Personal Accounts</option>
            <option value="organization">Organizations</option>
            <option value="team">Team Owners / CEOs</option>
          </select>
        </div>
      </div>

      {/* Statistical Summary Values (EDA Summary) */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        <div className="cs-card p-3.5 bg-[#F3E8FF]/65">
          <div className="text-[#5B5470] font-semibold">Total API Calls</div>
          <strong className="text-xl text-[#1F1B2E]">{bi.kpis.totalApiCalls}</strong>
          <div className="text-[11px] text-[#6D28D9]">Active Consumers: {bi.kpis.activeConsumers}</div>
        </div>
        <div className="cs-card p-3.5 bg-[#DCFCE7]/65">
          <div className="text-[#166534] font-semibold">Success Rate</div>
          <strong className="text-xl text-[#14532D]">{bi.kpis.successRatePct}%</strong>
          <div className="text-[11px] text-[#166534]">Error Rate: {bi.kpis.errorRatePct}%</div>
        </div>
        <div className="cs-card p-3.5 bg-[#E0F2FE]/65">
          <div className="text-[#075985] font-semibold">Mean / Median Latency</div>
          <strong className="text-xl text-[#0C4A6E]">{bi.kpis.meanLatencyMs} ms</strong>
          <div className="text-[11px] text-[#075985]">Median (p50): {bi.kpis.medianLatencyMs} ms</div>
        </div>
        <div className="cs-card p-3.5 bg-[#FEF9C3]/75">
          <div className="text-[#854D0E] font-semibold">P95 / Max Latency</div>
          <strong className="text-xl text-[#713F12]">{bi.kpis.p95LatencyMs} ms</strong>
          <div className="text-[11px] text-[#854D0E]">Max: {bi.kpis.maxLatencyMs} ms</div>
        </div>
        <div className="cs-card p-3.5 bg-[#FCE7F3]/75">
          <div className="text-[#9D174D] font-semibold">Fallback &amp; Cost</div>
          <strong className="text-xl text-[#831843]">${bi.kpis.totalEstimatedCostUsd.toFixed(4)}</strong>
          <div className="text-[11px] text-[#9D174D]">Fallback: {bi.kpis.fallbackRatePct}%</div>
        </div>
      </div>

      {/* PLOT ROW 1: Time-Series Line/Area Plot + Request Outcome Donut & Latency Histogram */}
      <div className="grid lg:grid-cols-3 gap-4">
        <div className="cs-card p-5 lg:col-span-2 space-y-3 bg-white">
          <div className="flex justify-between items-center">
            <h4 className="font-bold text-sm flex items-center gap-1.5">
              <TrendingUp className="w-4 h-4 text-[#7C3AED]" /> Daily API Request &amp; Error Time-Series Plot
            </h4>
            <div className="flex gap-3 text-[11px]">
              <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-[#7C3AED]" /> Requests</span>
              <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-[#E11D48]" /> Errors</span>
            </div>
          </div>

          {bi.timeSeries.length === 0 ? (
            <div className="p-8 text-center text-[#6E6785] bg-[#FAF5FF] rounded-2xl">
              No timestamped API calls recorded in this filter window yet.
            </div>
          ) : (
            <div className="bg-[#FFFDF9] rounded-2xl border border-[#E9E2F5] p-3">
              <svg viewBox={`0 0 ${plotW} ${plotH}`} className="w-full h-36 overflow-visible" role="img" aria-label="Time-series API calls plot">
                <line x1="12" y1={plotH - 16} x2={plotW - 12} y2={plotH - 16} stroke="#E9E2F5" strokeWidth="1" />
                <line x1="12" y1="16" x2={plotW - 12} y2="16" stroke="#F3E8FF" strokeDasharray="3 3" strokeWidth="1" />
                {bi.timeSeries.length > 1 && (
                  <>
                    <polyline fill="none" stroke="#7C3AED" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" points={ptsReq} />
                    <polyline fill="none" stroke="#E11D48" strokeWidth="2" strokeDasharray="4 3" points={ptsErr} />
                  </>
                )}
                {bi.timeSeries.map((pt, i) => {
                  const x = bi.timeSeries.length <= 1 ? plotW / 2 : (i / (bi.timeSeries.length - 1)) * (plotW - 24) + 12;
                  const y = plotH - 16 - (pt.requests / maxSeriesReqs) * (plotH - 32);
                  return (
                    <g key={pt.date}>
                      <circle cx={x} cy={y} r="4" fill="#7C3AED" />
                      <text x={x} y={y - 7} textAnchor="middle" fontSize="9" fill="#4C4563">{pt.requests}</text>
                      <text x={x} y={plotH - 3} textAnchor="middle" fontSize="8" fill="#6E6785">{pt.date.slice(5)}</text>
                    </g>
                  );
                })}
              </svg>
            </div>
          )}
        </div>

        {/* EDA Donut + Latency Histogram */}
        <div className="cs-card p-5 space-y-4 bg-white">
          <h4 className="font-bold text-sm flex items-center gap-1.5">
            <Activity className="w-4 h-4 text-[#0284C7]" /> Latency Histogram &amp; Reliability
          </h4>
          <div className="flex items-center gap-4">
            <div
              className="w-16 h-16 rounded-full shrink-0 flex items-center justify-center"
              style={{
                background: `conic-gradient(#10B981 0deg ${successDeg}deg, #F43F5E ${successDeg}deg 360deg)`,
              }}
              aria-label={`Success rate ${bi.kpis.successRatePct}%`}
            >
              <div className="w-11 h-11 rounded-full bg-white flex items-center justify-center font-bold text-[11px]">
                {bi.kpis.successRatePct}%
              </div>
            </div>
            <div className="space-y-1 text-[11px]">
              <div><span className="inline-block w-2 h-2 rounded-full bg-[#10B981] mr-1" /> Healthy: <strong>{bi.kpis.successRatePct}%</strong></div>
              <div><span className="inline-block w-2 h-2 rounded-full bg-[#F43F5E] mr-1" /> Failed: <strong>{bi.kpis.errorRatePct}%</strong></div>
              <div><span className="inline-block w-2 h-2 rounded-full bg-[#F59E0B] mr-1" /> Fallback: <strong>{bi.kpis.fallbackRatePct}%</strong></div>
            </div>
          </div>

          <div className="space-y-1.5 pt-2 border-t border-[#E9E2F5]">
            <div className="text-[11px] font-semibold text-[#5B5470]">Latency Distribution (EDA Buckets)</div>
            {bi.latencyDistribution.map((b) => (
              <div key={b.bucket} className="space-y-0.5">
                <div className="flex justify-between text-[11px]">
                  <span>{b.bucket}</span>
                  <span><strong>{b.count}</strong> ({b.pct}%)</span>
                </div>
                <div className="w-full h-2 rounded-full bg-[#F3E8FF] overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-[#7C3AED] to-[#0EA5E9]"
                    style={{ width: `${Math.max(4, Math.round((b.count / maxLatBucket) * 100))}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* PLOT ROW 2: Which APIs Are Consumed Most + Which Users Consume Most */}
      <div className="grid lg:grid-cols-2 gap-4">
        <div className="cs-card p-5 space-y-3 bg-white">
          <h4 className="font-bold text-sm flex items-center gap-1.5">
            <Cpu className="w-4 h-4 text-[#7C3AED]" /> Provider Consumption Breakdown (Which APIs Used Most)
          </h4>
          <div className="space-y-2.5 max-h-72 overflow-y-auto pr-1">
            {bi.providerConsumption.map((p) => (
              <div key={p.providerId} className="space-y-1">
                <div className="flex justify-between items-center text-[11px]">
                  <span className="font-semibold text-[#1F1B2E]">
                    {p.providerName} · {p.serviceName}
                  </span>
                  <span className="text-[#4C4563]">
                    <strong>{p.requestCount}</strong> req · {p.meanLatencyMs}ms ·{' '}
                    <span className={p.errorCount > 0 ? 'text-[#BE123C] font-bold' : 'text-[#166534]'}>
                      {p.errorRatePct}% err
                    </span>
                  </span>
                </div>
                <div className="w-full h-2.5 rounded-full bg-[#F1F5F9] overflow-hidden">
                  <div
                    className={`h-full rounded-full ${
                      p.apiStatus === 'connected'
                        ? 'bg-gradient-to-r from-[#7C3AED] to-[#EC4899]'
                        : 'bg-[#94A3B8]'
                    }`}
                    style={{ width: `${Math.max(p.requestCount > 0 ? 6 : 2, Math.round((p.requestCount / maxProviderReqs) * 100))}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="cs-card p-5 space-y-3 bg-white">
          <h4 className="font-bold text-sm flex items-center gap-1.5">
            <Users className="w-4 h-4 text-[#DB2777]" /> Top Consuming Users (Which Users Consume More APIs)
          </h4>
          {bi.topUserConsumers.length === 0 ? (
            <div className="p-6 text-center text-[#6E6785] bg-[#FAF5FF] rounded-2xl">
              No per-user API telemetry yet in this window.
            </div>
          ) : (
            <div className="space-y-2.5 max-h-72 overflow-y-auto pr-1">
              {bi.topUserConsumers.map((u) => (
                <div key={u.userId} className="space-y-1">
                  <div className="flex justify-between items-center text-[11px]">
                    <span className="font-semibold text-[#1F1B2E]">
                      {u.fullName} <span className="text-[#6D28D9]">({u.role})</span>
                    </span>
                    <span className="text-[#4C4563]">
                      <strong>{u.apiCalls}</strong> calls · {u.projectCount} proj · {u.avgLatencyMs}ms
                    </span>
                  </div>
                  <div className="w-full h-2.5 rounded-full bg-[#FCE7F3]/50 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-[#EC4899] to-[#8B5CF6]"
                      style={{ width: `${Math.max(8, Math.round((u.apiCalls / maxUserCalls) * 100))}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* User Role Distribution Pills */}
          {bi.roleBreakdown.length > 0 && (
            <div className="pt-2 border-t border-[#E9E2F5] flex flex-wrap gap-1.5">
              {bi.roleBreakdown.map((rb) => (
                <span key={rb.role} className="px-2.5 py-1 rounded-full bg-[#F3E8FF] text-[#6D28D9] text-[11px] font-semibold">
                  {rb.role}: {rb.users} user(s) · {rb.apiCalls} calls
                </span>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* ML FUTURE-API DEMAND INTELLIGENCE (COMPUTED FROM REAL REQUIREMENTS) */}
      <div className="cs-card p-5 space-y-3 bg-gradient-to-br from-[#FFFDF9] to-[#F3E8FF]/60 border border-[#DDD6FE]">
        <div className="flex flex-wrap justify-between items-start gap-2">
          <div>
            <h4 className="font-bold text-sm flex items-center gap-1.5 text-[#1F1B2E]">
              <Sparkles className="w-4 h-4 text-[#7C3AED]" />
              ML Requirement Demand Forecast — Which APIs ClariScope AI Should Add Next
            </h4>
            <p className="text-[11px] text-[#5B5470] mt-0.5">{bi.mlMethodologyNote}</p>
          </div>
          <span className="px-2.5 py-1 rounded-full bg-[#DCFCE7] text-[#166534] text-[11px] font-bold">
            Live Database TF-IDF Analysis
          </span>
        </div>

        {bi.mlFutureApiRecommendations.length === 0 ? (
          <div className="p-4 rounded-xl bg-white border border-[#E9E2F5] text-[#5B5470]">
            No emerging external API gaps identified yet — create or save projects in Medical, Engineering, E-Commerce, or Billing domains to see live ML demand ranking.
          </div>
        ) : (
          <div className="grid sm:grid-cols-2 gap-3">
            {bi.mlFutureApiRecommendations.map((rec) => (
              <div key={rec.apiCategory} className="p-3.5 rounded-2xl bg-white border border-[#E9E2F5] space-y-1.5">
                <div className="flex justify-between items-start gap-2">
                  <strong className="text-xs text-[#1F1B2E]">{rec.apiCategory}</strong>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                      rec.priority === 'High'
                        ? 'bg-[#FEE2E2] text-[#991B1B]'
                        : rec.priority === 'Medium'
                          ? 'bg-[#FEF9C3] text-[#854D0E]'
                          : 'bg-[#E0F2FE] text-[#075985]'
                    }`}
                  >
                    {rec.priority} · Score {rec.mlConfidenceScore}
                  </span>
                </div>
                <p className="text-[11px] text-[#4C4563]">{rec.rationale}</p>
                <div className="text-[11px] text-[#6D28D9] font-semibold">
                  Suggested APIs: {rec.recommendedProviders.join(', ')}
                </div>
                <div className="flex flex-wrap gap-1 pt-1">
                  <span className="px-2 py-0.5 rounded bg-[#F1F5F9] text-[10px] font-semibold">
                    {rec.demandCount} matched doc(s) ({rec.demandSharePct}%)
                  </span>
                  {rec.matchedTerms.map((t) => (
                    <span key={t} className="px-2 py-0.5 rounded bg-[#FAF5FF] text-[#6D28D9] text-[10px]">
                      #{t}
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Warning if gateway has zero external AI keys configured */}
      {bi.providerConsumption.some((p) => p.apiStatus === 'awaiting_auth' && /gemini|groq|claude/i.test(p.providerName)) && (
        <div className="p-3 rounded-xl bg-[#FEF9C3] border border-[#FDE68A] text-[#854D0E] flex items-center gap-2 text-[11px]">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>
            To pre-activate external AI / OAuth providers permanently across every Vercel deployment without touching UI keys, add your credentials once inside Vercel Project Settings → Environment Variables (or run <code>setup-credentials.bat</code> + <code>deploy-github-vercel.bat</code>).
          </span>
        </div>
      )}
    </div>
  );
}
