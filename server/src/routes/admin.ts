import { Router } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { z } from 'zod';
import { ORG_IDENTITY, resolveRequestBaseUrls } from '../config.js';
import { seedCoreData, writeAuditLog } from '../db/database.js';
import { requireAuth, requireOfficialTeam } from '../middleware/auth.js';
import { sendOfficialEmail } from '../providers/emailService.js';
import { listApiProvidersWithTelemetry, recordProviderCall } from '../providers/hub.js';
import { newId, signJwt, verifyJwt } from '../security/crypto.js';
import { encryptSecret } from '../security/vault.js';
import { computeBiAndMlAnalytics } from '../services/biAnalytics.js';
import { assignAvailableTeamMember } from './publicAndAi.js';

function syncLocalEnvFile(updates: Array<{ key: string; value: string }>): void {
  if (process.env.VERCEL || updates.length === 0) return;
  try {
    const envPath = path.resolve(process.cwd(), '.env');
    if (!fs.existsSync(envPath)) return;
    let lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
    for (const { key, value } of updates) {
      let replaced = false;
      lines = lines.map((line) => {
        if (line.startsWith(`${key}=`)) {
          replaced = true;
          return `${key}=${value}`;
        }
        return line;
      });
      if (!replaced) lines.push(`${key}=${value}`);
    }
    fs.writeFileSync(envPath, lines.join('\n'), 'utf8');
  } catch {
    // Non-fatal if filesystem is read-only
  }
}

const CONFIGURABLE_PROVIDER_KEYS = new Set([
  'GOOGLE_CLIENT_ID',
  'GOOGLE_CLIENT_SECRET',
  'GMAIL_OAUTH_REFRESH_TOKEN',
  'GMAIL_APP_PASSWORD',
  'GEMINI_API_KEY',
  'GEMINI_MODEL',
  'GROQ_API_KEY',
  'GROQ_MODEL',
  'CLAUDE_API_KEY',
  'CLAUDE_MODEL',
  'MICROSOFT_CLIENT_ID',
  'MICROSOFT_CLIENT_SECRET',
  'MICROSOFT_TENANT_ID',
  'GITHUB_CLIENT_ID',
  'GITHUB_CLIENT_SECRET',
  'GITHUB_TOKEN',
  'VERCEL_TOKEN',
  'VERCEL_TEAM_ID',
  'FIREBASE_PROJECT_ID',
  'FIREBASE_CLIENT_EMAIL',
  'FIREBASE_PRIVATE_KEY',
  'GCS_BUCKET_NAME',
  'PAYMENT_PROVIDER',
  'PAYMENT_API_KEY',
  'PAYMENT_API_SECRET',
  'PAYMENT_WEBHOOK_SECRET',
]);

export function createAdminRouter(db: DatabaseSync): Router {
  const router = Router();

  // OAuth callback for patilwork4@gmail.com Gmail API authorization (validated via signed JWT state)
  router.get('/gmail/callback', async (req, res) => {
    const code = String(req.query.code || '');
    const state = String(req.query.state || '');
    const statePayload = verifyJwt(state, 'access');
    if (!code || !statePayload || !statePayload.officialRole?.startsWith('Owner')) {
      res.status(403).send('Invalid or unauthorized Gmail OAuth state.');
      return;
    }

    const clientId = process.env.GOOGLE_CLIENT_ID;
    const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
    const { appBaseUrl, apiBaseUrl } = resolveRequestBaseUrls(req);
    const redirectUri = `${apiBaseUrl}/api/admin/gmail/callback`;
    if (!clientId || !clientSecret) {
      res.status(400).send('GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET must be configured first.');
      return;
    }

    const started = Date.now();
    const tokenResp = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: redirectUri,
        grant_type: 'authorization_code',
      }),
    });

    if (!tokenResp.ok) {
      const errText = await tokenResp.text();
      recordProviderCall(db, {
        providerId: 'gmail-api',
        userId: statePayload.sub,
        operation: 'gmail_oauth_callback',
        statusCode: tokenResp.status,
        latencyMs: Date.now() - started,
        success: false,
        errorMessage: errText,
      });
      res.status(400).send(`Gmail authorization failed: ${errText}`);
      return;
    }

    const json = (await tokenResp.json()) as { refresh_token?: string };
    if (json.refresh_token) {
      const now = new Date().toISOString();
      process.env.GMAIL_OAUTH_REFRESH_TOKEN = json.refresh_token;
      syncLocalEnvFile([{ key: 'GMAIL_OAUTH_REFRESH_TOKEN', value: json.refresh_token }]);
      db.prepare(`
        INSERT INTO providerVault (env_key, encrypted_value, updated_by, updated_at)
        VALUES ('GMAIL_OAUTH_REFRESH_TOKEN', ?, ?, ?)
        ON CONFLICT(env_key) DO UPDATE SET encrypted_value = excluded.encrypted_value, updated_by = excluded.updated_by, updated_at = excluded.updated_at
      `).run(encryptSecret(json.refresh_token), statePayload.sub, now);
      seedCoreData(db);
    }

    recordProviderCall(db, {
      providerId: 'gmail-api',
      userId: statePayload.sub,
      operation: 'gmail_oauth_authorized',
      statusCode: 200,
      latencyMs: Date.now() - started,
      success: true,
    });
    writeAuditLog(db, statePayload.sub, statePayload.username, 'gmail_oauth_authorized', 'apiProvider', 'gmail-api');
    res.redirect(`${appBaseUrl}/?gmailAuthorized=1`);
  });

  router.use(requireAuth(db));
  router.use(requireOfficialTeam('admin:read'));

  router.get('/overview', (_req, res) => {
    const users = db
      .prepare('SELECT id, full_name, username, email, email_verified, account_type, official_role, is_official_team, status, created_at FROM users ORDER BY created_at DESC')
      .all();
    const organizations = db.prepare('SELECT * FROM organizations ORDER BY created_at DESC').all();
    const invitations = db.prepare('SELECT * FROM organizationMembers ORDER BY invited_at DESC').all();
    const approvals = db.prepare('SELECT * FROM approvals ORDER BY created_at DESC').all();
    const payments = db.prepare('SELECT * FROM payments ORDER BY created_at DESC').all();
    const contactQueries = db.prepare('SELECT * FROM contactQueries ORDER BY created_at DESC').all();
    const emailLogs = db
      .prepare('SELECT id, recipient_email, sender_email, reply_to, email_type, subject, status, attempts, provider_message_id, error_message, created_at FROM emailLogs ORDER BY created_at DESC LIMIT 100')
      .all();
    const announcements = db.prepare('SELECT * FROM announcements ORDER BY pinned DESC, created_at DESC').all();
    const availability = db.prepare('SELECT * FROM teamAvailability ORDER BY official_role ASC').all();
    const apiHub = listApiProvidersWithTelemetry(db);
    const auditLogs = db.prepare('SELECT * FROM auditLogs ORDER BY created_at DESC LIMIT 100').all();
    const projectStats = db
      .prepare('SELECT pathway, COUNT(*) as count FROM projects GROUP BY pathway')
      .all();
    const buildRequests = db.prepare('SELECT * FROM buildRequests ORDER BY submitted_at DESC').all();
    const projects = db
      .prepare('SELECT id, owner_user_id, organization_id, title, pathway, project_type, status, created_at, updated_at FROM projects ORDER BY updated_at DESC')
      .all();
    const userAdminNotes = db.prepare('SELECT * FROM userAdminNotes ORDER BY created_at DESC LIMIT 100').all();
    const projectOperations = db.prepare('SELECT * FROM projectOperations ORDER BY created_at DESC LIMIT 100').all();
    const totalAttachmentsRow = db
      .prepare('SELECT COALESCE(SUM(size_bytes), 0) as totalBytes FROM attachments')
      .get() as { totalBytes: number };

    res.json({
      users,
      organizations,
      invitations,
      approvals,
      payments,
      contactQueries,
      emailLogs,
      announcements,
      availability,
      apiHub,
      biAnalytics: computeBiAndMlAnalytics(db),
      auditLogs,
      projectStats,
      buildRequests,
      projects,
      userAdminNotes,
      projectOperations,
      storageUsageBytes: Number(totalAttachmentsRow?.totalBytes || 0),
    });
  });

  router.get('/bi-analytics', requireOfficialTeam('admin:read'), (req, res) => {
    const daysRaw = req.query.days ? Number(req.query.days) : null;
    const days = daysRaw && Number.isFinite(daysRaw) && daysRaw > 0 ? daysRaw : null;
    const accountType = req.query.accountType ? String(req.query.accountType) : null;
    const status = req.query.status ? String(req.query.status) : null;
    res.json(computeBiAndMlAnalytics(db, { days, accountType, status }));
  });

  router.get('/api-hub', requireOfficialTeam('admin:api_hub'), (_req, res) => {
    res.json(listApiProvidersWithTelemetry(db));
  });

  router.post('/availability', requireOfficialTeam('admin:availability'), (req, res) => {
    const user = req.authUser!;
    const schema = z.object({
      status: z.enum(['Available', 'Tea Break', 'Lunch Break', 'Short Break', 'On Leave', 'Resumed']),
      notes: z.string().max(240).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid availability status.' });
      return;
    }

    const now = new Date().toISOString();
    db.prepare(`
      UPDATE teamAvailability SET status = ?, notes = ?, updated_at = ?
      WHERE user_id = ?
    `).run(parsed.data.status, parsed.data.notes || '', now, user.id);

    const reassigned: Array<{ queryId: string; newAssignee: string | null }> = [];
    if (!['Available', 'Resumed'].includes(parsed.data.status)) {
      const openQueries = db
        .prepare(`SELECT id FROM contactQueries WHERE assigned_to_user_id = ? AND status IN ('assigned', 'open')`)
        .all(user.id) as Array<{ id: string }>;

      for (const q of openQueries) {
        const nextMember = assignAvailableTeamMember(db);
        db.prepare(`
          UPDATE contactQueries SET assigned_to_user_id = ?, status = ?, updated_at = ?
          WHERE id = ?
        `).run(nextMember, nextMember ? 'assigned' : 'queued', now, q.id);
        reassigned.push({ queryId: q.id, newAssignee: nextMember });
      }
    }

    writeAuditLog(db, user.id, user.username, 'team_availability_updated', 'teamAvailability', user.id, {
      status: parsed.data.status,
      reassigned,
    });

    res.json({ status: parsed.data.status, reassigned });
  });

  router.post('/notices', requireOfficialTeam('admin:notices'), (req, res) => {
    const user = req.authUser!;
    const schema = z.object({
      title: z.string().trim().min(2).max(160),
      body: z.string().trim().min(5).max(5000),
      category: z.string().trim().default('general'),
      pinned: z.boolean().default(false),
      status: z.enum(['published', 'scheduled', 'archived']).default('published'),
      publishAt: z.string().optional(),
      expiresAt: z.string().nullable().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid announcement fields.' });
      return;
    }
    const d = parsed.data;
    const now = new Date().toISOString();
    const id = newId('ntc');
    db.prepare(`
      INSERT INTO announcements (
        id, title, body, category, pinned, status, publish_at, expires_at, author_user_id, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(id, d.title, d.body, d.category, d.pinned ? 1 : 0, d.status, d.publishAt || now, d.expiresAt ?? null, user.id, now, now);

    writeAuditLog(db, user.id, user.username, 'announcement_created', 'announcement', id, { title: d.title });
    res.status(201).json({ id });
  });

  router.patch('/notices/:id', requireOfficialTeam('admin:notices'), (req, res) => {
    const user = req.authUser!;
    const noticeId = String(req.params.id);
    const existing = db.prepare('SELECT * FROM announcements WHERE id = ?').get(noticeId) as
      | Record<string, unknown>
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Notice not found.' });
      return;
    }
    const now = new Date().toISOString();
    db.prepare(`
      UPDATE announcements
      SET title = ?, body = ?, pinned = ?, status = ?, expires_at = ?, updated_at = ?
      WHERE id = ?
    `).run(
      String(req.body?.title ?? existing.title),
      String(req.body?.body ?? existing.body),
      typeof req.body?.pinned === 'boolean' ? (req.body.pinned ? 1 : 0) : Number(existing.pinned || 0),
      String(req.body?.status ?? existing.status),
      req.body?.expiresAt !== undefined ? (req.body.expiresAt ? String(req.body.expiresAt) : null) : (existing.expires_at ? String(existing.expires_at) : null),
      now,
      noticeId,
    );
    writeAuditLog(db, user.id, user.username, 'announcement_updated', 'announcement', noticeId);
    res.json({ ok: true });
  });

  router.patch('/contact-queries/:id', requireOfficialTeam('admin:queries'), (req, res) => {
    const user = req.authUser!;
    const queryId = String(req.params.id);
    const status = String(req.body?.status || 'resolved');
    db.prepare('UPDATE contactQueries SET status = ?, updated_at = ? WHERE id = ?').run(
      status,
      new Date().toISOString(),
      queryId,
    );
    writeAuditLog(db, user.id, user.username, 'contact_query_updated', 'contactQuery', queryId, { status });
    res.json({ ok: true });
  });

  router.post('/approvals/:id/decide', requireOfficialTeam('admin:approvals'), async (req, res) => {
    const user = req.authUser!;
    const approvalId = String(req.params.id);
    const status = req.body?.status === 'approved' ? 'approved' : 'rejected';
    const notes = String(req.body?.notes || '');
    const now = new Date().toISOString();

    const appr = db.prepare('SELECT * FROM approvals WHERE id = ?').get(approvalId) as
      | Record<string, unknown>
      | undefined;
    if (!appr) {
      res.status(404).json({ error: 'Approval record not found.' });
      return;
    }

    db.prepare('UPDATE approvals SET status = ?, approver_id = ?, notes = ?, updated_at = ? WHERE id = ?').run(
      status,
      user.id,
      notes,
      now,
      approvalId,
    );

    const requester = db.prepare('SELECT email, full_name FROM users WHERE id = ?').get(String(appr.requested_by)) as
      | { email: string | null; full_name: string }
      | undefined;
    if (requester?.email) {
      await sendOfficialEmail(db, {
        recipientEmail: requester.email,
        emailType: 'admin_approval_notification',
        dedupKey: `appr:${approvalId}:${status}`,
        userId: String(appr.requested_by),
        bodyHtmlContent: `<p>Your approval request (${appr.entity_type}) was <strong>${status}</strong> by ${user.fullName} (${user.officialRole}).</p><p>${notes}</p>`,
        bodyTextContent: `Approval ${status} by ${user.fullName} (${user.officialRole}). ${notes}`,
      });
    }

    writeAuditLog(db, user.id, user.username, 'approval_decided', 'approval', approvalId, { status });
    res.json({ ok: true, status });
  });

  router.patch('/users/:userId', requireOfficialTeam('admin:users'), (req, res) => {
    const actor = req.authUser!;
    const targetUserId = String(req.params.userId);
    const target = db.prepare('SELECT * FROM users WHERE id = ?').get(targetUserId) as
      | Record<string, unknown>
      | undefined;
    if (!target) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    const nextEmail = req.body?.email !== undefined ? String(req.body.email).trim().toLowerCase() : (target.email ? String(target.email) : '');
    const nextStatus = String(req.body?.status ?? target.status);
    db.prepare('UPDATE users SET email = ?, status = ?, updated_at = ? WHERE id = ?').run(
      nextEmail || null,
      nextStatus,
      new Date().toISOString(),
      targetUserId,
    );
    writeAuditLog(db, actor.id, actor.username, 'admin_user_updated', 'user', targetUserId, { nextStatus });
    res.json({ ok: true });
  });

  // Owner-only encrypted provider secret configuration (never returns plaintext secrets)
  router.post('/api-hub/configure', requireOfficialTeam('*'), (req, res) => {
    const actor = req.authUser!;
    const schema = z.object({
      entries: z.array(
        z.object({
          key: z.string().trim(),
          value: z.string().trim(),
        }),
      ),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid provider configuration entries.' });
      return;
    }

    const now = new Date().toISOString();
    const updatedKeys: string[] = [];
    const envUpdates: Array<{ key: string; value: string }> = [];
    for (const { key, value } of parsed.data.entries) {
      if (!CONFIGURABLE_PROVIDER_KEYS.has(key)) {
        res.status(400).json({ error: `Unsupported configuration key: ${key}` });
        return;
      }
      if (!value) continue;
      const normalizedVal = key === 'GMAIL_APP_PASSWORD' ? value.replace(/\s+/g, '') : value.trim();
      process.env[key] = normalizedVal;
      envUpdates.push({ key, value: normalizedVal });
      db.prepare(`
        INSERT INTO providerVault (env_key, encrypted_value, updated_by, updated_at)
        VALUES (?, ?, ?, ?)
        ON CONFLICT(env_key) DO UPDATE SET
          encrypted_value = excluded.encrypted_value,
          updated_by = excluded.updated_by,
          updated_at = excluded.updated_at
      `).run(key, encryptSecret(normalizedVal), actor.id, now);
      updatedKeys.push(key);
    }
    syncLocalEnvFile(envUpdates);

    seedCoreData(db);
    writeAuditLog(db, actor.id, actor.username, 'api_hub_configured', 'apiProviders', null, {
      updatedKeys,
    });
    res.json({ ok: true, updatedKeys, apiHub: listApiProvidersWithTelemetry(db) });
  });

  // Generate Gmail OAuth 2.0 consent URL for patilwork4@gmail.com (Owner 1 / Owner 2 only)
  router.get('/gmail/auth-url', requireOfficialTeam('*'), (req, res) => {
    const actor = req.authUser!;
    const clientId = process.env.GOOGLE_CLIENT_ID;
    if (!clientId || !process.env.GOOGLE_CLIENT_SECRET) {
      res.status(400).json({
        configured: false,
        error: 'Configure GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in API Integration Hub first.',
      });
      return;
    }
    const state = signJwt(
      {
        sub: actor.id,
        sessionId: actor.sessionId,
        username: actor.username,
        accountType: actor.accountType,
        officialRole: actor.officialRole,
        organizationId: actor.organizationId,
        tokenVersion: 1,
        type: 'access',
      },
      600,
    );
    const { apiBaseUrl } = resolveRequestBaseUrls(req);
    const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
    url.searchParams.set('client_id', clientId);
    url.searchParams.set('redirect_uri', `${apiBaseUrl}/api/admin/gmail/callback`);
    url.searchParams.set('response_type', 'code');
    url.searchParams.set('scope', 'https://www.googleapis.com/auth/gmail.send');
    url.searchParams.set('access_type', 'offline');
    url.searchParams.set('prompt', 'consent select_account');
    url.searchParams.set('login_hint', ORG_IDENTITY.contactEmail);
    url.searchParams.set('state', state);
    res.json({ configured: true, url: url.toString() });
  });

  // Manage official email templates (preserve or upload custom approved template)
  router.get('/email-templates', (_req, res) => {
    const templates = db.prepare('SELECT * FROM emailTemplates ORDER BY template_key ASC').all();
    res.json({ templates });
  });

  router.put('/email-templates/:templateKey', requireOfficialTeam('*'), (req, res) => {
    const actor = req.authUser!;
    const templateKey = String(req.params.templateKey);
    const schema = z.object({
      subjectTemplate: z.string().trim().min(2).max(240),
      bodyHtml: z.string().trim().min(10).max(50000),
      bodyText: z.string().trim().min(10).max(20000),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Valid subject, HTML body, and text body required.' });
      return;
    }
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO emailTemplates (id, template_key, subject_template, body_html, body_text, approved_by, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(template_key) DO UPDATE SET
        subject_template = excluded.subject_template,
        body_html = excluded.body_html,
        body_text = excluded.body_text,
        approved_by = excluded.approved_by,
        updated_at = excluded.updated_at
    `).run(
      `tpl-${templateKey}`,
      templateKey,
      parsed.data.subjectTemplate,
      parsed.data.bodyHtml,
      parsed.data.bodyText,
      actor.id,
      now,
    );
    writeAuditLog(db, actor.id, actor.username, 'email_template_updated', 'emailTemplate', templateKey);
    res.json({ ok: true });
  });

  // Retry failed or awaiting_provider_auth emails
  router.post('/emails/:logId/retry', requireOfficialTeam('admin:read'), async (req, res) => {
    const actor = req.authUser!;
    const logId = String(req.params.logId);
    const row = db.prepare('SELECT * FROM emailLogs WHERE id = ?').get(logId) as
      | Record<string, unknown>
      | undefined;
    if (!row) {
      res.status(404).json({ error: 'Email log not found.' });
      return;
    }
    const outcome = await sendOfficialEmail(db, {
      recipientEmail: String(row.recipient_email),
      emailType: String(row.email_type),
      subject: String(row.subject),
      replyTo: String(row.reply_to),
      bodyHtmlContent: '<p>Retry delivery for previous ClariScope AI notification.</p>',
      bodyTextContent: 'Retry delivery for previous ClariScope AI notification.',
      userId: actor.id,
    });
    writeAuditLog(db, actor.id, actor.username, 'email_retry_triggered', 'emailLog', logId, {
      newStatus: outcome.status,
    });
    res.json(outcome);
  });

  // OWNER CONTROL CENTER: Transition Application Build Request across 10 official statuses
  router.post('/build-requests/:id/transition', requireOfficialTeam('admin:approvals'), async (req, res) => {
    const actor = req.authUser!;
    const reqId = String(req.params.id);
    const schema = z.object({
      status: z.enum([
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
      ]),
      reason: z.string().trim().min(2).max(1000),
      assignedOwnerId: z.string().nullable().optional(),
      internalNote: z.string().max(1000).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Valid status and reason are required.' });
      return;
    }

    const row = db.prepare('SELECT * FROM buildRequests WHERE id = ?').get(reqId) as
      | Record<string, unknown>
      | undefined;
    if (!row) {
      res.status(404).json({ error: 'Build request not found.' });
      return;
    }

    const prevStatus = String(row.status);
    const nextStatus = parsed.data.status;
    const now = new Date().toISOString();

    // Paid / owner-managed work gate: prevent Ready to Start / In Progress if payment_status is pending
    if (['Ready to Start', 'In Progress'].includes(nextStatus) && row.payment_status === 'pending') {
      res.status(400).json({ error: 'Cannot start build work while payment is pending.' });
      return;
    }

    db.prepare(`
      UPDATE buildRequests
      SET status = ?, status_reason = ?, assigned_owner_id = ?, updated_at = ?
      WHERE id = ?
    `).run(
      nextStatus,
      parsed.data.reason,
      parsed.data.assignedOwnerId !== undefined ? parsed.data.assignedOwnerId : (row.assigned_owner_id ? String(row.assigned_owner_id) : null),
      now,
      reqId,
    );

    db.prepare(`
      INSERT INTO projectOperations (
        id, project_id, build_request_id, actor_owner_id, actor_role, previous_status,
        new_status, assigned_owner_id, reason, internal_note, customer_notified, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      newId('pop'),
      String(row.project_id),
      reqId,
      actor.id,
      actor.officialRole || 'Owner',
      prevStatus,
      nextStatus,
      parsed.data.assignedOwnerId ?? null,
      parsed.data.reason,
      parsed.data.internalNote || '',
      row.user_email ? 1 : 0,
      now,
    );

    if (row.user_email) {
      await sendOfficialEmail(db, {
        recipientEmail: String(row.user_email),
        emailType: 'admin_approval_notification',
        dedupKey: `breq:${reqId}:${nextStatus}:${now.slice(0, 16)}`,
        userId: String(row.user_id),
        bodyHtmlContent: `<p>Build Request <strong>${String(row.project_title)}</strong> changed from <strong>${prevStatus}</strong> to <strong>${nextStatus}</strong>.</p><p>Reason: ${parsed.data.reason}</p>`,
        bodyTextContent: `Build Request ${String(row.project_title)}: ${prevStatus} -> ${nextStatus}. Reason: ${parsed.data.reason}`,
      });
    }

    writeAuditLog(db, actor.id, actor.username, 'build_request_transitioned', 'buildRequest', reqId, {
      previousStatus: prevStatus,
      newStatus: nextStatus,
      reason: parsed.data.reason,
      ownerRole: actor.officialRole,
    });

    res.json({ ok: true, previousStatus: prevStatus, newStatus: nextStatus });
  });

  // OWNER CONTROL CENTER: User Management (Suspend, Restore, Block, Unblock with required reason)
  router.post('/users/:userId/status', requireOfficialTeam('admin:users'), (req, res) => {
    const actor = req.authUser!;
    const targetUserId = String(req.params.userId);
    const schema = z.object({
      status: z.enum(['active', 'inactive', 'suspended', 'blocked']),
      reason: z.string().trim().min(3).max(500),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Valid account status and reason (3+ chars) are required.' });
      return;
    }

    const target = db.prepare('SELECT * FROM users WHERE id = ?').get(targetUserId) as
      | Record<string, unknown>
      | undefined;
    if (!target) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    if (Boolean(target.is_official_team) && targetUserId !== actor.id && !actor.officialRole?.startsWith('Owner')) {
      res.status(403).json({ error: 'Only Owner 1 or Owner 2 can change an official team account status.' });
      return;
    }

    const prevStatus = String(target.status);
    const now = new Date().toISOString();
    // Note: Blocking or suspending user NEVER deletes their project records
    db.prepare('UPDATE users SET status = ?, token_version = token_version + 1, updated_at = ? WHERE id = ?').run(
      parsed.data.status,
      now,
      targetUserId,
    );
    if (parsed.data.status !== 'active') {
      db.prepare('UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL').run(now, targetUserId);
    }

    db.prepare(`
      INSERT INTO userAdminNotes (id, target_user_id, author_owner_id, author_role, note, action_taken, reason, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      newId('unote'),
      targetUserId,
      actor.id,
      actor.officialRole || 'Owner',
      `Account status changed from ${prevStatus} to ${parsed.data.status}`,
      parsed.data.status,
      parsed.data.reason,
      now,
    );

    writeAuditLog(db, actor.id, actor.username, 'user_account_status_changed', 'user', targetUserId, {
      previousStatus: prevStatus,
      newStatus: parsed.data.status,
      reason: parsed.data.reason,
    });

    res.json({ ok: true, previousStatus: prevStatus, newStatus: parsed.data.status });
  });

  // Internal Owner Notes on User Accounts (never exposed to ordinary users)
  router.post('/users/:userId/notes', requireOfficialTeam('admin:users'), (req, res) => {
    const actor = req.authUser!;
    const targetUserId = String(req.params.userId);
    const note = String(req.body?.note || '').trim();
    if (!note) {
      res.status(400).json({ error: 'Note text is required.' });
      return;
    }
    const now = new Date().toISOString();
    const id = newId('unote');
    db.prepare(`
      INSERT INTO userAdminNotes (id, target_user_id, author_owner_id, author_role, note, created_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(id, targetUserId, actor.id, actor.officialRole || 'Owner', note, now);

    writeAuditLog(db, actor.id, actor.username, 'admin_internal_note_added', 'user', targetUserId);
    res.status(201).json({ id });
  });

  // OWNER CONTROL CENTER: Project Operations (Continue, Pause, Resume, Hold for Payment, Reject, Complete)
  router.post('/projects/:projectId/operate', requireOfficialTeam('admin:projects'), async (req, res) => {
    const actor = req.authUser!;
    const projectId = String(req.params.projectId);
    const schema = z.object({
      status: z.enum([
        'in_discovery',
        'in_progress',
        'paused',
        'payment_hold',
        'clarification_needed',
        'rejected',
        'completed',
      ]),
      reason: z.string().trim().min(3).max(800),
      assignedOwnerId: z.string().nullable().optional(),
      internalNote: z.string().max(1000).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Valid project operation status and reason required.' });
      return;
    }

    const project = db.prepare('SELECT * FROM projects WHERE id = ?').get(projectId) as
      | Record<string, unknown>
      | undefined;
    if (!project) {
      res.status(404).json({ error: 'Project not found.' });
      return;
    }

    const prevStatus = String(project.status);
    const now = new Date().toISOString();
    db.prepare('UPDATE projects SET status = ?, updated_at = ? WHERE id = ?').run(
      parsed.data.status,
      now,
      projectId,
    );

    const owner = db.prepare('SELECT email, full_name FROM users WHERE id = ?').get(String(project.owner_user_id)) as
      | { email: string | null; full_name: string }
      | undefined;

    db.prepare(`
      INSERT INTO projectOperations (
        id, project_id, actor_owner_id, actor_role, previous_status, new_status,
        assigned_owner_id, reason, internal_note, customer_notified, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      newId('pop'),
      projectId,
      actor.id,
      actor.officialRole || 'Owner',
      prevStatus,
      parsed.data.status,
      parsed.data.assignedOwnerId ?? null,
      parsed.data.reason,
      parsed.data.internalNote || '',
      owner?.email ? 1 : 0,
      now,
    );

    if (owner?.email) {
      await sendOfficialEmail(db, {
        recipientEmail: owner.email,
        emailType: 'project_notification',
        dedupKey: `prjop:${projectId}:${parsed.data.status}:${now.slice(0, 16)}`,
        userId: String(project.owner_user_id),
        bodyHtmlContent: `<p>Your project <strong>${String(project.title)}</strong> status changed from <strong>${prevStatus}</strong> to <strong>${parsed.data.status}</strong>.</p><p>Reason: ${parsed.data.reason}</p>`,
        bodyTextContent: `Project ${String(project.title)}: ${prevStatus} -> ${parsed.data.status}. Reason: ${parsed.data.reason}`,
      });
    }

    writeAuditLog(db, actor.id, actor.username, 'project_operation_updated', 'project', projectId, {
      previousStatus: prevStatus,
      newStatus: parsed.data.status,
      reason: parsed.data.reason,
    });

    res.json({ ok: true, previousStatus: prevStatus, newStatus: parsed.data.status });
  });

  return router;
}
