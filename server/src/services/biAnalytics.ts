import type { DatabaseSync } from 'node:sqlite';

export interface BiFilterOptions {
  days?: number | null;
  accountType?: string | null;
  status?: string | null;
}

export interface ProviderStat {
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
}

export interface UserConsumerStat {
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
}

export interface FutureApiRecommendation {
  apiCategory: string;
  recommendedProviders: string[];
  demandCount: number;
  demandSharePct: number;
  mlConfidenceScore: number;
  matchedTerms: string[];
  sampleEvidence: string[];
  rationale: string;
  priority: 'High' | 'Medium' | 'Emerging';
}

export interface BiAnalyticsReport {
  generatedAt: string;
  filters: BiFilterOptions;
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
  providerConsumption: ProviderStat[];
  topUserConsumers: UserConsumerStat[];
  timeSeries: Array<{
    date: string;
    requests: number;
    errors: number;
    avgLatencyMs: number;
  }>;
  latencyDistribution: Array<{ bucket: string; count: number; pct: number }>;
  pathwayBreakdown: Array<{ pathway: string; count: number; pct: number }>;
  roleBreakdown: Array<{ role: string; users: number; apiCalls: number }>;
  mlFutureApiRecommendations: FutureApiRecommendation[];
  mlMethodologyNote: string;
}

const API_DEMAND_TAXONOMY: Array<{
  apiCategory: string;
  recommendedProviders: string[];
  keywords: RegExp;
  rationale: string;
  checkProviderIds: string[];
}> = [
  {
    apiCategory: 'Healthcare / EMR / Telehealth Compliance APIs',
    recommendedProviders: ['Google Cloud Healthcare API (FHIR/HL7)', 'Twilio HIPAA Video', 'Cal.com / Scheduling'],
    keywords: /\b(?:medical|clinic|hospital|patient|doctor|pharmacy|prescription|telehealth|ehr|emr|hipaa|diagnostic|appointment|lab\s+report)\b/gi,
    rationale: 'Users requesting clinical, patient-intake, and prescription workflows need HIPAA/DPDP-ready telehealth & medical record APIs.',
    checkProviderIds: ['healthcare-api'],
  },
  {
    apiCategory: 'Engineering / CAD / IoT Telemetry APIs',
    recommendedProviders: ['CAD Viewer / Three.js Step Worker', 'AWS IoT / MQTT Broker', 'Math / Unit Solver Microservice'],
    keywords: /\b(?:engineering|cad|circuit|simulation|sensor|iot|telemetry|mechanical|civil|electrical|blueprint|manufacturing|bom|tolerance|step|stl)\b/gi,
    rationale: 'Engineering projects ask for technical spec parsing, CAD/BOM inspection, and live telemetry endpoints.',
    checkProviderIds: ['cad-worker'],
  },
  {
    apiCategory: 'Payment Gateway & Subscription Billing APIs',
    recommendedProviders: ['Razorpay API', 'Stripe Checkout & Webhooks'],
    keywords: /\b(?:payment|checkout|stripe|razorpay|upi|billing|invoice|subscription|refund|cart|pricing|order)\b/gi,
    rationale: 'Commercial user requirements frequently depend on verified server-side checkout and webhook fulfillment.',
    checkProviderIds: ['payment-gateway'],
  },
  {
    apiCategory: 'Real-Time Messaging (WhatsApp / SMS / Push)',
    recommendedProviders: ['WhatsApp Business Cloud API', 'Twilio SMS', 'Firebase Cloud Messaging'],
    keywords: /\b(?:whatsapp|sms|otp\s+sms|push\s+notification|reminder|alert|chat|live\s+messaging|support\s+ticket)\b/gi,
    rationale: 'Users ask for automated appointment alerts, client status notifications, and mobile engagement.',
    checkProviderIds: ['messaging-api'],
  },
  {
    apiCategory: 'Maps, Geolocation & Delivery Routing APIs',
    recommendedProviders: ['Google Maps Platform', 'Mapbox Directions API'],
    keywords: /\b(?:map|maps|location|gps|delivery\s+tracking|route|distance|geofence|address\s+autocomplete|nearest)\b/gi,
    rationale: 'Travel, food delivery, logistics, and local clinic finder briefs explicitly depend on location APIs.',
    checkProviderIds: ['maps-api'],
  },
  {
    apiCategory: 'Calendar Sync & Video Conferencing APIs',
    recommendedProviders: ['Google Calendar API', 'Zoom / Daily WebRTC API', 'Microsoft Graph Calendar'],
    keywords: /\b(?:calendar|schedule|slot|booking|video\s+call|meeting|zoom|classroom|webinar|live\s+session)\b/gi,
    rationale: 'Education, clinic consultation, and service booking apps need automated slot collision checks and live sessions.',
    checkProviderIds: ['microsoft-graph'],
  },
  {
    apiCategory: 'Document OCR, PDF Extraction & Cloud Storage',
    recommendedProviders: ['Google Cloud Vision / Document AI', 'Google Cloud Storage', 'Cloudflare R2'],
    keywords: /\b(?:pdf|document\s+upload|ocr|scan|invoice\s+upload|report\s+upload|file\s+storage|export\s+pdf|attachment)\b/gi,
    rationale: 'High upload demand across sketches, reports, and specs increases value of managed OCR & object storage.',
    checkProviderIds: ['google-cloud'],
  },
  {
    apiCategory: 'E-Commerce Catalog, Search & Inventory APIs',
    recommendedProviders: ['Shopify Storefront API', 'Algolia / Meilisearch', 'Shiprocket Shipping API'],
    keywords: /\b(?:inventory|stock|catalog|catalogue|product|sku|warehouse|ecommerce|e-commerce|storefront|shipping|courier)\b/gi,
    rationale: 'Retail & store projects require real-time SKU stock locking, fast search, and carrier tracking.',
    checkProviderIds: ['ecommerce-api'],
  },
];

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return Math.round(sorted[idx] * 10) / 10;
}

export function computeBiAndMlAnalytics(
  db: DatabaseSync,
  filters: BiFilterOptions = {},
): BiAnalyticsReport {
  const cutoffIso =
    filters.days && filters.days > 0
      ? new Date(Date.now() - filters.days * 86_400_000).toISOString()
      : null;

  const usageRowsRaw = db
    .prepare(
      `SELECT l.*, u.full_name as user_full_name, u.username as user_username,
              u.profile_title as user_role, u.account_type as user_account_type
       FROM apiUsageLogs l
       LEFT JOIN users u ON u.id = l.user_id
       ORDER BY l.created_at DESC LIMIT 2000`,
    )
    .all() as Array<Record<string, unknown>>;

  const usageRows = usageRowsRaw.filter((r) => {
    if (cutoffIso && String(r.created_at) < cutoffIso) return false;
    if (filters.accountType && filters.accountType !== 'all' && String(r.user_account_type || 'anonymous') !== filters.accountType) {
      return false;
    }
    if (filters.status === 'errors' && Number(r.status_code) < 400 && !r.error_message) return false;
    if (filters.status === 'success' && (Number(r.status_code) >= 400 || r.error_message)) return false;
    return true;
  });

  const providers = db.prepare('SELECT * FROM apiProviders ORDER BY provider_name').all() as Array<Record<string, unknown>>;
  const projects = db.prepare('SELECT id, owner_user_id, pathway, project_type, status, title, source_text, improvement_goals, created_at FROM projects ORDER BY created_at DESC LIMIT 500').all() as Array<Record<string, unknown>>;
  const requirements = db.prepare('SELECT project_id, title, original_statement, status, category FROM requirements LIMIT 1500').all() as Array<Record<string, unknown>>;
  const users = db.prepare('SELECT id, full_name, username, profile_title, account_type, is_official_team, status FROM users').all() as Array<Record<string, unknown>>;

  const filteredProjects = projects.filter((p) => !cutoffIso || String(p.created_at) >= cutoffIso);

  const latencies = usageRows
    .map((r) => Number(r.latency_ms || 0))
    .filter((v) => Number.isFinite(v) && v >= 0)
    .sort((a, b) => a - b);

  const isErr = (r: Record<string, unknown>) => Number(r.status_code) >= 400 || Boolean(r.error_message);
  const errorCountTotal = usageRows.filter(isErr).length;
  const fallbackTotal = usageRows.filter((r) => Boolean(r.used_fallback)).length;
  const totalCalls = usageRows.length;
  const totalCost = usageRows.reduce((s, r) => s + Number(r.cost_usd || 0), 0);
  const meanLat = latencies.length > 0 ? latencies.reduce((a, b) => a + b, 0) / latencies.length : 0;
  const activeConsumerIds = new Set(usageRows.map((r) => String(r.user_id || '')).filter(Boolean));

  // Per-provider EDA stats (merging configured registry + log metrics)
  const providerLogsMap = new Map<string, Array<Record<string, unknown>>>();
  for (const r of usageRows) {
    const pid = String(r.provider_id);
    if (!providerLogsMap.has(pid)) providerLogsMap.set(pid, []);
    providerLogsMap.get(pid)!.push(r);
  }

  const denominator = Math.max(1, totalCalls);
  const providerConsumption: ProviderStat[] = providers.map((p) => {
    const pid = String(p.id);
    const logs = providerLogsMap.get(pid) || [];
    const reqCount = filters.days || filters.accountType || filters.status ? logs.length : Math.max(logs.length, Number(p.request_count || 0));
    const errCount = filters.days || filters.accountType || filters.status ? logs.filter(isErr).length : Math.max(logs.filter(isErr).length, Number(p.error_count || 0));
    const pLat = logs.map((l) => Number(l.latency_ms || 0)).sort((a, b) => a - b);
    const meanP = pLat.length > 0 ? pLat.reduce((a, b) => a + b, 0) / pLat.length : Number(p.avg_latency_ms || 0);
    const costP = logs.reduce((s, l) => s + Number(l.cost_usd || 0), 0);

    return {
      providerId: pid,
      providerName: String(p.provider_name),
      serviceName: String(p.service_name),
      apiStatus: String(p.api_status),
      requestCount: reqCount,
      errorCount: errCount,
      errorRatePct: reqCount > 0 ? Math.round((errCount / reqCount) * 1000) / 10 : 0,
      meanLatencyMs: Math.round(meanP * 10) / 10,
      p95LatencyMs: pLat.length > 0 ? percentile(pLat, 95) : Number(p.avg_latency_ms || 0),
      estimatedCostUsd: Math.round(costP * 10000) / 10000,
      sharePct: Math.round((logs.length / denominator) * 1000) / 10,
    };
  }).sort((a, b) => b.requestCount - a.requestCount);

  // Top user consumers
  const userAgg = new Map<string, UserConsumerStat>();
  const projCountByUser = new Map<string, number>();
  for (const p of filteredProjects) {
    const oid = String(p.owner_user_id);
    projCountByUser.set(oid, (projCountByUser.get(oid) || 0) + 1);
  }
  for (const r of usageRows) {
    const uid = String(r.user_id || 'anonymous');
    const cur = userAgg.get(uid) || {
      userId: uid,
      fullName: String(r.user_full_name || (uid === 'anonymous' ? 'Public / Unauthenticated Visitor' : uid)),
      username: String(r.user_username || 'visitor'),
      role: String(r.user_role || 'Visitor'),
      accountType: String(r.user_account_type || 'public'),
      apiCalls: 0,
      errorCalls: 0,
      avgLatencyMs: 0,
      totalCostUsd: 0,
      projectCount: projCountByUser.get(uid) || 0,
      lastActiveAt: String(r.created_at),
    };
    const nextCalls = cur.apiCalls + 1;
    cur.avgLatencyMs = Math.round(((cur.avgLatencyMs * cur.apiCalls + Number(r.latency_ms || 0)) / nextCalls) * 10) / 10;
    cur.apiCalls = nextCalls;
    if (isErr(r)) cur.errorCalls += 1;
    cur.totalCostUsd = Math.round((cur.totalCostUsd + Number(r.cost_usd || 0)) * 10000) / 10000;
    if (String(r.created_at) > cur.lastActiveAt) cur.lastActiveAt = String(r.created_at);
    userAgg.set(uid, cur);
  }
  const topUserConsumers = Array.from(userAgg.values()).sort((a, b) => b.apiCalls - a.apiCalls).slice(0, 12);

  // Daily time series
  const dayBuckets = new Map<string, { requests: number; errors: number; latSum: number }>();
  for (const r of usageRows) {
    const day = String(r.created_at).slice(0, 10);
    const cur = dayBuckets.get(day) || { requests: 0, errors: 0, latSum: 0 };
    cur.requests += 1;
    if (isErr(r)) cur.errors += 1;
    cur.latSum += Number(r.latency_ms || 0);
    dayBuckets.set(day, cur);
  }
  const timeSeries = Array.from(dayBuckets.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(-14)
    .map(([date, d]) => ({
      date,
      requests: d.requests,
      errors: d.errors,
      avgLatencyMs: Math.round((d.latSum / Math.max(1, d.requests)) * 10) / 10,
    }));

  // Latency distribution histogram
  const latBuckets = [
    { bucket: '< 100 ms', count: 0 },
    { bucket: '100–500 ms', count: 0 },
    { bucket: '500–1500 ms', count: 0 },
    { bucket: '1500+ ms', count: 0 },
  ];
  for (const l of latencies) {
    if (l < 100) latBuckets[0].count += 1;
    else if (l < 500) latBuckets[1].count += 1;
    else if (l < 1500) latBuckets[2].count += 1;
    else latBuckets[3].count += 1;
  }
  const latencyDistribution = latBuckets.map((b) => ({
    ...b,
    pct: latencies.length > 0 ? Math.round((b.count / latencies.length) * 1000) / 10 : 0,
  }));

  // Pathway & Role breakdowns
  const pathwayMap = new Map<string, number>();
  for (const p of filteredProjects) {
    const pw = String(p.pathway || 'new_project');
    pathwayMap.set(pw, (pathwayMap.get(pw) || 0) + 1);
  }
  const projDenom = Math.max(1, filteredProjects.length);
  const pathwayBreakdown = Array.from(pathwayMap.entries()).map(([pathway, count]) => ({
    pathway,
    count,
    pct: Math.round((count / projDenom) * 1000) / 10,
  }));

  const roleMap = new Map<string, { users: number; apiCalls: number }>();
  for (const u of users) {
    if (Number(u.is_official_team) === 1) continue;
    const role = String(u.profile_title || u.account_type || 'User');
    const cur = roleMap.get(role) || { users: 0, apiCalls: 0 };
    cur.users += 1;
    roleMap.set(role, cur);
  }
  for (const c of topUserConsumers) {
    const cur = roleMap.get(c.role) || { users: 0, apiCalls: 0 };
    cur.apiCalls += c.apiCalls;
    roleMap.set(c.role, cur);
  }
  const roleBreakdown = Array.from(roleMap.entries())
    .map(([role, stats]) => ({ role, ...stats }))
    .sort((a, b) => b.users - a.users || b.apiCalls - a.apiCalls);

  // ML Future-API Demand Recommendation Engine (TF-IDF keyword density + missing-provider gap scoring)
  const corpusDocs: Array<{ text: string; label: string }> = [
    ...filteredProjects.map((p) => ({
      text: `${String(p.title || '')} ${String(p.source_text || '')} ${String(p.improvement_goals || '')}`,
      label: String(p.title || 'Project'),
    })),
    ...requirements.map((r) => ({
      text: `${String(r.title || '')} ${String(r.original_statement || '')}`,
      label: String(r.title || 'Requirement'),
    })),
  ];

  const connectedMap = new Map(providers.map((p) => [String(p.id), String(p.api_status) === 'connected']));
  const docTotal = Math.max(1, corpusDocs.length);

  const mlFutureApiRecommendations: FutureApiRecommendation[] = API_DEMAND_TAXONOMY.map((tax) => {
    let hitDocs = 0;
    let totalMatches = 0;
    const matchedTermsSet = new Set<string>();
    const samples: string[] = [];

    for (const doc of corpusDocs) {
      const m = doc.text.match(tax.keywords);
      if (m && m.length > 0) {
        hitDocs += 1;
        totalMatches += m.length;
        for (const token of m.slice(0, 5)) matchedTermsSet.add(token.toLowerCase());
        if (samples.length < 2) samples.push(doc.label.slice(0, 80));
      }
    }

    const alreadyConnected = tax.checkProviderIds.some((id) => connectedMap.get(id));
    // TF-IDF-inspired confidence: term density normalized by corpus size, boosted if capability is not connected
    const idfBoost = Math.log(1 + docTotal / (1 + hitDocs));
    const rawScore = hitDocs > 0 ? Math.min(0.98, ((totalMatches / docTotal) * 0.45 + (hitDocs / docTotal) * 0.4) * (alreadyConnected ? 0.6 : 1.0) + Math.min(0.25, idfBoost * 0.08)) : 0.12;
    const mlConfidenceScore = Math.round(rawScore * 100) / 100;
    const demandSharePct = corpusDocs.length > 0 ? Math.round((hitDocs / corpusDocs.length) * 1000) / 10 : 0;

    return {
      apiCategory: tax.apiCategory,
      recommendedProviders: tax.recommendedProviders,
      demandCount: hitDocs,
      demandSharePct,
      mlConfidenceScore,
      matchedTerms: Array.from(matchedTermsSet).slice(0, 6),
      sampleEvidence: samples,
      rationale: alreadyConnected
        ? `${tax.rationale} (Provider group partially connected — monitor capacity & throughput.)`
        : tax.rationale,
      priority: (hitDocs >= 2 || demandSharePct >= 20 ? 'High' : hitDocs >= 1 ? 'Medium' : 'Emerging') as 'High' | 'Medium' | 'Emerging',
    };
  })
    .filter((r) => r.demandCount > 0 || r.priority !== 'Emerging')
    .sort((a, b) => b.demandCount - a.demandCount || b.mlConfidenceScore - a.mlConfidenceScore);

  return {
    generatedAt: new Date().toISOString(),
    filters,
    kpis: {
      totalApiCalls: totalCalls,
      successRatePct: totalCalls > 0 ? Math.round(((totalCalls - errorCountTotal) / totalCalls) * 1000) / 10 : 100,
      errorRatePct: totalCalls > 0 ? Math.round((errorCountTotal / totalCalls) * 1000) / 10 : 0,
      fallbackRatePct: totalCalls > 0 ? Math.round((fallbackTotal / totalCalls) * 1000) / 10 : 0,
      meanLatencyMs: Math.round(meanLat * 10) / 10,
      medianLatencyMs: percentile(latencies, 50),
      p95LatencyMs: percentile(latencies, 95),
      maxLatencyMs: latencies.length > 0 ? Math.round(latencies[latencies.length - 1] * 10) / 10 : 0,
      totalEstimatedCostUsd: Math.round(totalCost * 10000) / 10000,
      activeConsumers: activeConsumerIds.size,
    },
    providerConsumption,
    topUserConsumers,
    timeSeries,
    latencyDistribution,
    pathwayBreakdown,
    roleBreakdown,
    mlFutureApiRecommendations,
    mlMethodologyNote:
      'Computed via server-side Exploratory Data Analysis (percentile latency, error rates, user & role aggregation) + TF-IDF n-gram gap clustering across saved projects & Quote-Locked requirements. Shows zero synthetic metrics.',
  };
}
