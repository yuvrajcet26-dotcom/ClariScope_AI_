import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { OFFICIAL_TEAM_MEMBERS, ORG_IDENTITY, SERVER_CONFIG } from '../config.js';
import { hashPassword, newId } from '../security/crypto.js';
import { decryptSecret } from '../security/vault.js';
import { SCHEMA_SQL } from './schema.js';

export type SqlDb = DatabaseSync;

let singletonDb: DatabaseSync | null = null;

export function createDatabase(dbPath: string = SERVER_CONFIG.sqliteDbPath): DatabaseSync {
  if (dbPath !== ':memory:') {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }
  const db = new DatabaseSync(dbPath);
  db.exec(SCHEMA_SQL);
  hydrateVaultSecrets(db);
  seedCoreData(db);
  return db;
}

export function hydrateVaultSecrets(db: DatabaseSync): void {
  try {
    const rows = db.prepare('SELECT env_key, encrypted_value FROM providerVault').all() as Array<{
      env_key: string;
      encrypted_value: string;
    }>;
    for (const r of rows) {
      try {
        if (!process.env[r.env_key]) {
          let dec = decryptSecret(r.encrypted_value);
          if (r.env_key === 'GMAIL_APP_PASSWORD') {
            dec = dec.replace(/\s+/g, '');
          }
          if (dec) process.env[r.env_key] = dec;
        }
      } catch {
        // Ignore individual row if JWT_SECRET rotated; continue loading remaining secrets
      }
    }
  } catch {
    // Ignore if providerVault is unavailable
  }
}

export function getDb(): DatabaseSync {
  if (!singletonDb) {
    singletonDb = createDatabase();
  }
  return singletonDb;
}

export function resetDbForTests(db: DatabaseSync): void {
  singletonDb = db;
}

function nowIso(): string {
  return new Date().toISOString();
}

export function seedCoreData(db: DatabaseSync): void {
  const now = nowIso();
  const bootstrapPass = process.env.TEAM_BOOTSTRAP_PASSWORD || 'ClariScope@Team2026';

  const insertUser = db.prepare(`
    INSERT OR IGNORE INTO users (
      id, full_name, username, email, email_verified, password_hash,
      account_type, official_role, is_official_team, rbac_level, permissions_json,
      organization_id, profile_bio, profile_title, status, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, 'team', ?, 1, ?, ?, 'org-clariscope-official', ?, ?, 'active', ?, ?)
  `);

  const insertAvail = db.prepare(`
    INSERT OR IGNORE INTO teamAvailability (
      user_id, full_name, official_role, status, notes, updated_at
    ) VALUES (?, ?, ?, 'Available', '', ?)
  `);

  // Official ClariScope AI internal team organization
  db.prepare(`
    INSERT OR IGNORE INTO organizations (
      id, name, email, contact_phone, contact_details, owner_user_id, member_limit, status, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, 'team-yuvraj', 6, 'active', ?, ?)
  `).run(
    'org-clariscope-official',
    ORG_IDENTITY.appName,
    ORG_IDENTITY.contactEmail,
    ORG_IDENTITY.contactPhone,
    'Official ClariScope AI Core Team Organization',
    now,
    now,
  );

  for (const member of OFFICIAL_TEAM_MEMBERS) {
    insertUser.run(
      member.id,
      member.fullName,
      member.username,
      member.email,
      member.email ? 1 : 0,
      hashPassword(bootstrapPass),
      member.officialRole,
      member.rbacLevel,
      JSON.stringify(member.permissions),
      member.responsibility,
      member.officialRole,
      now,
      now,
    );
    insertAvail.run(member.id, member.fullName, member.officialRole, now);
  }

  // Official Email Templates (12 transactional & lifecycle email types)
  const templates: Array<{ key: string; subject: string; heading: string; intro: string }> = [
    {
      key: 'registration_confirmation',
      subject: 'Welcome to ClariScope AI — Account Created',
      heading: 'Welcome to ClariScope AI',
      intro: 'Your ClariScope AI account has been registered. Nothing Without a Quote.',
    },
    {
      key: 'email_verification',
      subject: 'Verify your ClariScope AI email address',
      heading: 'Confirm Your Email Address',
      intro: 'Please verify your registered email address using the secure verification code below.',
    },
    {
      key: 'password_change_otp',
      subject: 'ClariScope AI — Security Verification OTP for Password Change',
      heading: 'Password Change Verification Code',
      intro: 'Use this single-use verification code to authorize your password change. Never share this code.',
    },
    {
      key: 'password_reset',
      subject: 'ClariScope AI — Password Reset & Account Recovery',
      heading: 'Account Recovery Request',
      intro: 'A password recovery request was initiated for your ClariScope AI account.',
    },
    {
      key: 'organization_registration_ack',
      subject: 'ClariScope AI — Organization Registration Acknowledgement',
      heading: 'Organization Workspace Registered',
      intro: 'Your organization workspace has been created on ClariScope AI.',
    },
    {
      key: 'organization_member_invitation',
      subject: 'You are invited to join an organization on ClariScope AI',
      heading: 'Organization Member Invitation',
      intro: 'You have been invited to collaborate inside a ClariScope AI organization workspace.',
    },
    {
      key: 'project_notification',
      subject: 'ClariScope AI — Project Update Notification',
      heading: 'Project Scope & Quote Lock Update',
      intro: 'A requirement, clarification, or brief status was updated in your ClariScope AI project.',
    },
    {
      key: 'client_query_acknowledgement',
      subject: 'ClariScope AI — We received your inquiry',
      heading: 'Client Query Acknowledgement',
      intro: 'Thank you for contacting ClariScope AI. Your reference ID and details have been logged.',
    },
    {
      key: 'contact_us_notification',
      subject: 'ClariScope AI Admin Alert — New Contact Us Query',
      heading: 'New Contact Us Submission',
      intro: 'A new visitor or client inquiry was submitted through the ClariScope AI Contact Us form.',
    },
    {
      key: 'payment_receipt',
      subject: 'ClariScope AI — Payment Receipt & Status',
      heading: 'Payment Receipt',
      intro: 'Here is the verified transaction status and receipt summary for your ClariScope AI payment.',
    },
    {
      key: 'admin_approval_notification',
      subject: 'ClariScope AI — Admin Approval Status Update',
      heading: 'Approval Status Updated',
      intro: 'An administrator has reviewed and updated your request status.',
    },
    {
      key: 'application_announcement',
      subject: 'ClariScope AI — Official Platform Announcement',
      heading: 'ClariScope AI Announcement',
      intro: 'Important platform update from the ClariScope AI team.',
    },
  ];

  const insertTemplate = db.prepare(`
    INSERT OR IGNORE INTO emailTemplates (
      id, template_key, subject_template, body_html, body_text, approved_by, updated_at
    ) VALUES (?, ?, ?, ?, ?, 'team-yuvraj', ?)
  `);

  for (const tpl of templates) {
    const html = `
<div style="font-family:Inter,Segoe UI,Arial,sans-serif;max-width:600px;margin:0 auto;background:#FFFDF9;border:1px solid #E9E2F5;border-radius:16px;overflow:hidden;">
  <div style="background:linear-gradient(135deg,#F3E8FF,#FCE7F3,#E0F2FE);padding:24px 28px;border-bottom:1px solid #E9E2F5;">
    <div style="font-size:13px;font-weight:700;color:#6D28D9;letter-spacing:0.06em;text-transform:uppercase;">ClariScope AI · Nothing Without a Quote.</div>
    <h2 style="margin:8px 0 0;color:#1F1B2E;font-size:20px;">${tpl.heading}</h2>
  </div>
  <div style="padding:24px 28px;color:#332E47;font-size:15px;line-height:1.6;">
    <p>${tpl.intro}</p>
    <div>{{BODY_CONTENT}}</div>
  </div>
  <div style="padding:16px 28px;background:#F9F7FC;border-top:1px solid #E9E2F5;font-size:12px;color:#6B6580;">
    Sent by <strong>ClariScope AI</strong> (${ORG_IDENTITY.contactEmail}) · Support: ${ORG_IDENTITY.contactPhone}
  </div>
</div>`.trim();

    const text = `ClariScope AI — ${tpl.heading}\n\n${tpl.intro}\n\n{{BODY_CONTENT}}\n\n--\nClariScope AI (${ORG_IDENTITY.contactEmail}) | ${ORG_IDENTITY.contactPhone}`;
    insertTemplate.run(`tpl-${tpl.key}`, tpl.key, tpl.subject, html, text, now);
  }

  // Seed API Integration Hub Registry (reflects real env state)
  const providerSeeds = [
    {
      id: 'google-oauth',
      providerName: 'Google',
      serviceName: 'Google OAuth 2.0 & Identity',
      purpose: 'Real Google Sign-In, account chooser, and backend ID token verification',
      configured: Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET),
      capabilities: ['oauth_signin', 'token_verification', 'profile_lookup'],
      costInfo: 'Free tier (Google Identity)',
      configSummary: 'Requires GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REDIRECT_URI',
    },
    {
      id: 'gmail-api',
      providerName: 'Google',
      serviceName: 'Gmail API / SMTP (Organization Email)',
      purpose: `Official transactional email sender (${ORG_IDENTITY.contactEmail}) for OTPs, credentials, invites, receipts, and notifications`,
      configured: Boolean(
        (process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET && process.env.GMAIL_OAUTH_REFRESH_TOKEN) ||
          process.env.GMAIL_APP_PASSWORD,
      ),
      capabilities: ['send_email', 'delivery_status', 'oauth2_or_smtp_sender'],
      costInfo: 'Included with authorized Google account',
      configSummary: 'Requires Gmail OAuth 2.0 OR GMAIL_APP_PASSWORD for patilwork4@gmail.com',
    },
    {
      id: 'google-cloud',
      providerName: 'Google Cloud',
      serviceName: 'Firebase Auth, Firestore & GCS',
      purpose: 'Managed authentication, cloud database sync, and protected attachment storage',
      configured: Boolean(process.env.FIREBASE_PROJECT_ID && process.env.FIREBASE_CLIENT_EMAIL),
      capabilities: ['firestore_sync', 'gcs_storage', 'firebase_auth'],
      costInfo: 'Usage-based GCP billing (local SQLite active when unconfigured)',
      configSummary: 'Requires FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, FIREBASE_PRIVATE_KEY, GCS_BUCKET_NAME',
    },
    {
      id: 'gemini-api',
      providerName: 'Google Gemini',
      serviceName: 'Gemini Multimodal & Reasoning API',
      purpose: 'Requirement clarification, architecture planning, visual sketch analysis & app engineering',
      configured: Boolean(process.env.GEMINI_API_KEY),
      capabilities: ['text_reasoning', 'vision_ocr', 'requirement_chat', 'doc_generation'],
      costInfo: 'Token-based per Gemini API tier',
      configSummary: 'Requires GEMINI_API_KEY (backend only)',
    },
    {
      id: 'groq-api',
      providerName: 'Groq',
      serviceName: 'Groq High-Speed LLM Inference API',
      purpose: 'Fast code generation, component scaffolding, and test generation in Application Builder',
      configured: Boolean(process.env.GROQ_API_KEY),
      capabilities: ['code_generation', 'fast_inference', 'test_authoring'],
      costInfo: 'Token-based per Groq Cloud tier',
      configSummary: 'Requires GROQ_API_KEY (backend only)',
    },
    {
      id: 'claude-api',
      providerName: 'Anthropic Claude',
      serviceName: 'Claude Messages API',
      purpose: 'Long-document review, quality comparison, and structured specification critique (with user consent)',
      configured: Boolean(process.env.CLAUDE_API_KEY),
      capabilities: ['long_doc_review', 'quality_critique', 'fallback_reasoning'],
      costInfo: 'Token-based per Anthropic API tier',
      configSummary: 'Requires CLAUDE_API_KEY (backend only)',
    },
    {
      id: 'microsoft-graph',
      providerName: 'Microsoft',
      serviceName: 'Microsoft Identity & Graph API',
      purpose: 'Optional enterprise Microsoft SSO and authorized productivity/document integration',
      configured: Boolean(process.env.MICROSOFT_CLIENT_ID && process.env.MICROSOFT_CLIENT_SECRET),
      capabilities: ['microsoft_oauth', 'graph_profile'],
      costInfo: 'Microsoft Entra / Graph API',
      configSummary: 'Requires MICROSOFT_CLIENT_ID, MICROSOFT_CLIENT_SECRET, MICROSOFT_TENANT_ID',
    },
    {
      id: 'github-api',
      providerName: 'GitHub',
      serviceName: 'GitHub REST API & OAuth',
      purpose: 'Authorized repository creation, commits, README generation, and release workflows',
      configured: Boolean(process.env.GITHUB_TOKEN || (process.env.GITHUB_CLIENT_ID && process.env.GITHUB_CLIENT_SECRET)),
      capabilities: ['repo_create', 'file_commit', 'oauth_connect'],
      costInfo: 'Free / GitHub plan',
      configSummary: 'Requires user-authorized OAuth token or GITHUB_TOKEN',
    },
    {
      id: 'vercel-api',
      providerName: 'Vercel',
      serviceName: 'Vercel Deployments API',
      purpose: 'Authorized project setup, build status checks, preview links, and production deployment workflows',
      configured: Boolean(process.env.VERCEL_TOKEN),
      capabilities: ['project_create', 'deploy_preview', 'deploy_status', 'env_manage'],
      costInfo: 'Vercel Hobby / Pro plan',
      configSummary: 'Requires VERCEL_TOKEN (never exposed to browser)',
    },
    {
      id: 'payment-gateway',
      providerName: 'Payment Gateway',
      serviceName: 'Configurable Payment Adapter',
      purpose: 'Server-verified checkout initiation, receipts, refunds, and organization subscriptions',
      configured: Boolean(process.env.PAYMENT_PROVIDER && process.env.PAYMENT_API_KEY && process.env.PAYMENT_API_SECRET),
      capabilities: ['checkout_init', 'server_verify', 'receipts', 'refunds'],
      costInfo: 'Per-transaction gateway fee after provider selection',
      configSummary: 'Requires PAYMENT_PROVIDER, PAYMENT_API_KEY, PAYMENT_API_SECRET',
    },
    {
      id: 'ml-fastapi',
      providerName: 'ClariScope ML',
      serviceName: 'Python FastAPI ML & CV Pipeline',
      purpose: 'RNN, GRU, Bidirectional LSTM tagger, Autoencoder anomaly warnings, and CV preprocessing',
      configured: true,
      capabilities: ['rnn_tagger', 'gru_tagger', 'bilstm_tagger', 'autoencoder_gap', 'cv_preprocess'],
      costInfo: 'Self-hosted Python FastAPI / Cloud Run',
      configSummary: `Configured endpoint: ${SERVER_CONFIG.mlServiceUrl}`,
    },
    {
      id: 'antigravity-dev',
      providerName: 'Google Antigravity',
      serviceName: 'Development & Agent Engineering Workflow',
      purpose: 'IDE development, testing, and deployment preparation (build-time tool; no fabricated runtime API)',
      configured: true,
      capabilities: ['dev_workflow_only'],
      costInfo: 'Development environment',
      configSummary: 'Used during engineering & verification; not exposed as a fake runtime REST endpoint',
    },
  ];

  const insertProvider = db.prepare(`
    INSERT INTO apiProviders (
      id, provider_name, service_name, purpose, api_status, auth_status,
      capabilities_json, config_summary, cost_info
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      api_status = excluded.api_status,
      auth_status = excluded.auth_status,
      config_summary = excluded.config_summary
  `);

  for (const p of providerSeeds) {
    const apiStatus = p.id === 'antigravity-dev'
      ? 'dev_workflow'
      : p.configured
        ? 'configured'
        : 'awaiting_authorization';
    const authStatus = p.id === 'antigravity-dev'
      ? 'local_ide'
      : p.configured
        ? 'authorized'
        : 'not_connected';
    insertProvider.run(
      p.id,
      p.providerName,
      p.serviceName,
      p.purpose,
      apiStatus,
      authStatus,
      JSON.stringify(p.capabilities),
      p.configSummary,
      p.costInfo,
    );
  }

  // Seed default Notice Board announcement
  db.prepare(`
    INSERT OR IGNORE INTO announcements (
      id, title, body, category, pinned, status, publish_at, author_user_id, created_at, updated_at
    ) VALUES (?, ?, ?, 'release', 1, 'published', ?, 'team-yuvraj', ?, ?)
  `).run(
    'notice-clariscope-launch',
    'Welcome to ClariScope AI — Quote-Locked Requirement Engineering',
    'ClariScope AI preserves BriefReady’s deterministic Quote Lock ("Nothing Without a Quote.") and adds per-requirement resolution chatboxes, organization workspaces, and multi-provider AI orchestration.',
    now,
    now,
    now,
  );
}

export function writeAuditLog(
  db: DatabaseSync,
  actorUserId: string | null,
  actorUsername: string | null,
  action: string,
  targetType: string,
  targetId: string | null,
  details: Record<string, unknown> = {},
): void {
  db.prepare(`
    INSERT INTO auditLogs (id, actor_user_id, actor_username, action, target_type, target_id, details_json, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    newId('aud'),
    actorUserId,
    actorUsername,
    action,
    targetType,
    targetId,
    JSON.stringify(details),
    new Date().toISOString(),
  );
}
