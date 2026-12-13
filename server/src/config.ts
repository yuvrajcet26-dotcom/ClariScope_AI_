import path from 'node:path';
import fs from 'node:fs';

// Load local .env if present (Node 24 supports process.loadEnvFile, keep safe fallback)
const envPath = path.resolve(process.cwd(), '.env');
if (fs.existsSync(envPath)) {
  const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    const val = trimmed.slice(eq + 1).trim().replace(/^["']|["']$/g, '');
    if (!(key in process.env)) {
      process.env[key] = val;
    }
  }
}

export const ORG_IDENTITY = {
  appName: 'ClariScope AI',
  tagline: 'Nothing Without a Quote.',
  promise: 'Turn Ideas Into Clarity. Build Better. Define Better. Deliver Better.',
  contactEmail: process.env.ORG_EMAIL_SENDER || 'patilwork4@gmail.com',
  senderName: process.env.ORG_EMAIL_SENDER_NAME || 'ClariScope AI',
  contactPhone: process.env.ORG_CONTACT_PHONE || '+91 7262039577',
} as const;

export interface OfficialTeamMemberSeed {
  id: string;
  fullName: string;
  officialRole: 'Owner 1' | 'Owner 2' | 'CEO 1' | 'CEO 2' | 'CEO 3' | 'CEO 4';
  username: string;
  email: string | null;
  rbacLevel: 'owner' | 'ceo';
  permissions: string[];
  responsibility: string;
}

export const OFFICIAL_TEAM_MEMBERS: readonly OfficialTeamMemberSeed[] = [
  {
    id: 'team-yuvraj',
    fullName: 'Yuvraj Nandu Patil',
    officialRole: 'Owner 1',
    username: 'Yuvraj001@ClariScopeAI',
    email: 'yuvrajcet26@gmail.com',
    rbacLevel: 'owner',
    permissions: ['*'],
    responsibility: 'Product architecture, coordination, integration',
  },
  {
    id: 'team-payal',
    fullName: 'Payal Patil',
    officialRole: 'CEO 1',
    username: 'Payal001@ClariScopeAI',
    email: null,
    rbacLevel: 'ceo',
    permissions: ['admin:read', 'admin:approvals', 'admin:projects', 'admin:users', 'admin:notices', 'admin:queries', 'admin:reports', 'admin:availability', 'admin:api_hub'],
    responsibility: 'Research, industry requirement suggestions',
  },
  {
    id: 'team-vidhi',
    fullName: 'Vidhi Chandrashekhar Patil',
    officialRole: 'CEO 2',
    username: 'Vidhi001@ClariScopeAI',
    email: null,
    rbacLevel: 'ceo',
    permissions: ['admin:read', 'admin:approvals', 'admin:projects', 'admin:users', 'admin:notices', 'admin:queries', 'admin:reports', 'admin:availability', 'admin:api_hub'],
    responsibility: 'Adaptive questionnaire logic',
  },
  {
    id: 'team-sharvari',
    fullName: 'Sharvari Balapurkar',
    officialRole: 'Owner 2',
    username: 'Sharvari001@ClariScopeAI',
    email: null,
    rbacLevel: 'owner',
    permissions: ['*'],
    responsibility: 'Classification, Quote Lock, traceability',
  },
  {
    id: 'team-vaibhavi',
    fullName: 'Vaibhavi Borse',
    officialRole: 'CEO 3',
    username: 'Vaibhavi001@ClariScopeAI',
    email: null,
    rbacLevel: 'ceo',
    permissions: ['admin:read', 'admin:approvals', 'admin:projects', 'admin:users', 'admin:notices', 'admin:queries', 'admin:reports', 'admin:availability', 'admin:api_hub'],
    responsibility: 'Frontend and user experience',
  },
  {
    id: 'team-aditi',
    fullName: 'Aditi Ranalkar',
    officialRole: 'CEO 4',
    username: 'Aditi001@ClariScopeAI',
    email: null,
    rbacLevel: 'ceo',
    permissions: ['admin:read', 'admin:approvals', 'admin:projects', 'admin:users', 'admin:notices', 'admin:queries', 'admin:reports', 'admin:availability', 'admin:api_hub'],
    responsibility: 'Testing, validation, documentation',
  },
] as const;

export const SERVER_CONFIG = {
  port: Number(process.env.PORT || 4000),
  nodeEnv: process.env.NODE_ENV || 'development',
  appBaseUrl: process.env.APP_BASE_URL || 'http://localhost:5173',
  apiBaseUrl: process.env.API_BASE_URL || 'http://localhost:4000',
  jwtSecret: process.env.JWT_SECRET || 'clariscope-dev-jwt-secret-change-in-prod',
  refreshSecret: process.env.SESSION_REFRESH_SECRET || 'clariscope-dev-refresh-secret-change-in-prod',
  sqliteDbPath:
    process.env.SQLITE_DB_PATH ||
    (process.env.VERCEL
      ? '/tmp/clariscope.db'
      : path.resolve(process.cwd(), 'server', 'data', 'clariscope.db')),
  otpTtlMinutes: 10,
  otpMaxAttempts: 5,
  otpResendCooldownSeconds: 60,
  mlServiceUrl: process.env.ML_SERVICE_URL || 'http://localhost:8000',
  mlTimeoutMs: Number(process.env.ML_SERVICE_TIMEOUT_MS || 8000),
} as const;

export function resolveRequestBaseUrls(req?: {
  headers?: Record<string, string | string[] | undefined>;
  protocol?: string;
}): { appBaseUrl: string; apiBaseUrl: string } {
  const rawHost = String(req?.headers?.['x-forwarded-host'] || req?.headers?.host || '').split(',')[0].trim();
  const rawProto = String(req?.headers?.['x-forwarded-proto'] || req?.protocol || 'https').split(',')[0].trim();
  const isLocalHost = !rawHost || /^(localhost|127\.0\.0\.1)(:\d+)?$/i.test(rawHost);

  if (!isLocalHost) {
    const origin = `${rawProto}://${rawHost}`;
    const envApp = process.env.APP_BASE_URL && !/localhost/i.test(process.env.APP_BASE_URL) ? process.env.APP_BASE_URL : origin;
    const envApi = process.env.API_BASE_URL && !/localhost/i.test(process.env.API_BASE_URL) ? process.env.API_BASE_URL : origin;
    return { appBaseUrl: envApp, apiBaseUrl: envApi };
  }
  return {
    appBaseUrl: SERVER_CONFIG.appBaseUrl,
    apiBaseUrl: SERVER_CONFIG.apiBaseUrl,
  };
}
