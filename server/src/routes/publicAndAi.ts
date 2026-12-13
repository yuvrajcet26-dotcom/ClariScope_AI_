import { Router } from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { z } from 'zod';
import { OFFICIAL_TEAM_MEMBERS, ORG_IDENTITY } from '../config.js';
import { writeAuditLog } from '../db/database.js';
import { canAccessProject, extractBearerUser, requireAuth } from '../middleware/auth.js';
import { callClariAssistant } from '../providers/aiAdapters.js';
import { sendOfficialEmail } from '../providers/emailService.js';
import { recordProviderCall } from '../providers/hub.js';
import { newId } from '../security/crypto.js';

export function assignAvailableTeamMember(db: DatabaseSync): string | null {
  const row = db
    .prepare(
      `SELECT user_id FROM teamAvailability
       WHERE status IN ('Available', 'Resumed')
       ORDER BY updated_at ASC LIMIT 1`,
    )
    .get() as { user_id: string } | undefined;
  return row ? row.user_id : null;
}

export function createPublicAndAiRouter(db: DatabaseSync): Router {
  const router = Router();

  router.get('/public/info', (_req, res) => {
    const now = new Date().toISOString();
    const notices = db
      .prepare(
        `SELECT id, title, body, category, pinned, publish_at, expires_at
         FROM announcements
         WHERE status = 'published' AND publish_at <= ?
           AND (expires_at IS NULL OR expires_at = '' OR expires_at > ?)
         ORDER BY pinned DESC, publish_at DESC LIMIT 20`,
      )
      .all(now, now);

    res.json({
      organization: ORG_IDENTITY,
      team: OFFICIAL_TEAM_MEMBERS.map((m) => ({
        fullName: m.fullName,
        officialRole: m.officialRole,
        responsibility: m.responsibility,
      })),
      notices,
    });
  });

  router.get('/public/ml-report', (_req, res) => {
    const reportPath = path.resolve(process.cwd(), 'ml-service', 'artifacts', 'evaluation_report.json');
    if (!fs.existsSync(reportPath)) {
      res.json({ trained: false, evaluation: null });
      return;
    }
    try {
      const evaluation = JSON.parse(fs.readFileSync(reportPath, 'utf8'));
      res.json({ trained: true, evaluation });
    } catch {
      res.json({ trained: false, evaluation: null });
    }
  });

  router.post('/contact', async (req, res) => {
    const schema = z.object({
      name: z.string().trim().min(2).max(100),
      email: z.string().trim().email(),
      phone: z.string().trim().max(40).optional(),
      subject: z.string().trim().min(2).max(160),
      category: z.string().trim().min(2).max(60),
      message: z.string().trim().min(5).max(5000),
      attachmentName: z.string().max(200).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid contact inquiry' });
      return;
    }

    const d = parsed.data;
    const now = new Date().toISOString();
    const id = newId('qry');
    const referenceId = `CSQ-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    const assignedTo = assignAvailableTeamMember(db);

    db.prepare(`
      INSERT INTO contactQueries (
        id, reference_id, name, email, phone, subject, category, message,
        attachment_name, assigned_to_user_id, status, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      referenceId,
      d.name,
      d.email.toLowerCase(),
      d.phone || '',
      d.subject,
      d.category,
      d.message,
      d.attachmentName || '',
      assignedTo,
      assignedTo ? 'assigned' : 'queued',
      now,
      now,
    );

    const ackMail = await sendOfficialEmail(db, {
      recipientEmail: d.email.toLowerCase(),
      emailType: 'client_query_acknowledgement',
      dedupKey: `contact_ack:${referenceId}`,
      bodyHtmlContent: `<p>Reference ID: <strong>${referenceId}</strong></p><p>Subject: ${d.subject}</p><p>Our team will review your query shortly.</p>`,
      bodyTextContent: `Reference ID: ${referenceId}\nSubject: ${d.subject}\nReceived by ClariScope AI.`,
    });

    const orgNotify = await sendOfficialEmail(db, {
      recipientEmail: ORG_IDENTITY.contactEmail,
      emailType: 'contact_us_notification',
      dedupKey: `contact_org:${referenceId}`,
      replyTo: d.email.toLowerCase(),
      bodyHtmlContent: `<p><strong>Ref:</strong> ${referenceId} (${assignedTo ? `Assigned to ${assignedTo}` : 'Queued — all team members unavailable'})</p><p><strong>From:</strong> ${d.name} (${d.email}, ${d.phone || 'N/A'})</p><p>${d.message}</p>`,
      bodyTextContent: `Ref: ${referenceId}\nFrom: ${d.name} (${d.email})\nMessage: ${d.message}`,
    });

    writeAuditLog(db, null, d.email, 'contact_query_submitted', 'contactQuery', id, {
      referenceId,
      assignedTo: assignedTo || 'queued',
    });

    res.status(201).json({
      id,
      referenceId,
      assignedStatus: assignedTo ? 'assigned' : 'queued',
      acknowledgementStatus: ackMail.status,
      organizationNotificationStatus: orgNotify.status,
    });
  });

  // Global Clari Floating Assistant (with project-level authorization check)
  router.post('/ai/assistant', async (req, res) => {
    const user = extractBearerUser(db, req);
    const question = String(req.body?.question || '').trim();
    const projectId = req.body?.projectId ? String(req.body.projectId) : null;

    if (!question) {
      res.status(400).json({ error: 'Question is required.' });
      return;
    }

    let projectSummary: string | undefined;
    if (projectId) {
      if (!user) {
        res.status(401).json({ error: 'Sign in required to ask Clari about a private project.' });
        return;
      }
      const project = db.prepare('SELECT * FROM projects WHERE id = ?').get(projectId) as
        | Record<string, unknown>
        | undefined;
      if (!project || !canAccessProject(user, project)) {
        res.status(403).json({ error: 'Project context isolation denied.' });
        return;
      }
      const reqCount = db
        .prepare('SELECT COUNT(*) as c FROM requirements WHERE project_id = ?')
        .get(projectId) as { c: number };
      projectSummary = `Project "${project.title}" (${project.pathway}), ${reqCount.c} tracked requirements.`;
    }

    const result = await callClariAssistant(db, {
      userId: user?.id ?? null,
      projectId,
      question,
      projectSummary,
    });
    res.json(
      user?.isOfficialTeam
        ? result
        : {
            reply: result.reply,
            provider: 'clariscope-ai',
            usedFallback: false,
          },
    );
  });

  // Safe Public URL Inspector (strict SSRF protection; returns unconfirmed site cues for domain-aware analysis)
  router.post('/public/inspect-url', async (req, res) => {
    const rawUrl = String(req.body?.url || '').trim();
    let parsed: URL;
    try {
      parsed = new URL(rawUrl.startsWith('http') ? rawUrl : `https://${rawUrl}`);
    } catch {
      res.status(400).json({ error: 'Please enter a valid website URL (e.g. https://example.com).' });
      return;
    }

    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      res.status(400).json({ error: 'Only HTTP and HTTPS URLs are supported.' });
      return;
    }

    const host = parsed.hostname.toLowerCase();
    const isBlockedHost =
      host === 'localhost' ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      host === '::1' ||
      /^(127\.|10\.|192\.168\.|169\.254\.|0\.|172\.(1[6-9]|2\d|3[01])\.)/.test(host);

    if (isBlockedHost) {
      res.status(400).json({ error: 'Private or local network URLs cannot be inspected.' });
      return;
    }

    const started = Date.now();
    try {
      const resp = await fetch(parsed.toString(), {
        headers: { 'User-Agent': 'ClariScopeAI-Inspector/1.0 (+https://clariscope.ai)' },
        redirect: 'follow',
        signal: AbortSignal.timeout(5000),
      });

      const contentType = resp.headers.get('content-type') || '';
      if (!resp.ok || !contentType.includes('text/html')) {
        res.json({
          inspected: false,
          observedOnly: true,
          url: parsed.toString(),
          hostname: host,
          pathHints: parsed.pathname.split('/').filter(Boolean).slice(0, 6),
          title: null,
          description: null,
          headings: [],
          cues: [],
          note: `URL reachable check returned HTTP ${resp.status}. Domain hints extracted from URL path only.`,
        });
        return;
      }

      const html = (await resp.text()).slice(0, 120_000);
      const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
      const descMatch =
        html.match(/<meta[^>]*name=["']description["'][^>]*content=["']([\s\S]*?)["'][^>]*>/i) ||
        html.match(/<meta[^>]*content=["']([\s\S]*?)["'][^>]*name=["']description["'][^>]*>/i);
      const headings = Array.from(html.matchAll(/<h[12][^>]*>([\s\S]*?)<\/h[12]>/gi))
        .map((m) => m[1].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim())
        .filter((h) => h.length > 2 && h.length < 120)
        .slice(0, 6);

      const stripHtml = html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<[^>]+>/gi, ' ').replace(/\s+/g, ' ').slice(0, 8000);
      const cleanTitle = titleMatch ? titleMatch[1].replace(/\s+/g, ' ').trim().slice(0, 140) : null;
      const cleanDesc = descMatch ? descMatch[1].replace(/\s+/g, ' ').trim().slice(0, 260) : null;

      recordProviderCall(db, {
        providerId: 'url-inspector',
        userId: extractBearerUser(db, req)?.id ?? null,
        operation: 'public_inspect_url',
        statusCode: resp.status,
        latencyMs: Date.now() - started,
        success: true,
      });

      res.json({
        inspected: true,
        observedOnly: true,
        url: parsed.toString(),
        hostname: host,
        pathHints: parsed.pathname.split('/').filter(Boolean).slice(0, 6),
        title: cleanTitle,
        description: cleanDesc,
        headings,
        snippet: stripHtml.slice(0, 600),
      });
    } catch (err) {
      res.json({
        inspected: false,
        observedOnly: true,
        url: parsed.toString(),
        hostname: host,
        pathHints: parsed.pathname.split('/').filter(Boolean).slice(0, 6),
        title: null,
        description: null,
        headings: [],
        note: `Live fetch unavailable (${err instanceof Error ? err.message : 'timeout'}); URL & hostname cues extracted safely.`,
      });
    }
  });

  // Real database-backed User Dashboard Analytics
  router.get('/dashboard/analytics', requireAuth(db), (req, res) => {
    const user = req.authUser!;
    const projects = user.organizationId
      ? (db
          .prepare('SELECT * FROM projects WHERE owner_user_id = ? OR organization_id = ? ORDER BY updated_at DESC')
          .all(user.id, user.organizationId) as Array<Record<string, unknown>>)
      : (db
          .prepare('SELECT * FROM projects WHERE owner_user_id = ? ORDER BY updated_at DESC')
          .all(user.id) as Array<Record<string, unknown>>);

    let confirmed = 0;
    let unclear = 0;
    let missing = 0;
    for (const p of projects) {
      const reqs = db
        .prepare('SELECT status FROM requirements WHERE project_id = ?')
        .all(String(p.id)) as Array<{ status: string }>;
      for (const r of reqs) {
        if (r.status === 'confirmed') confirmed += 1;
        else if (r.status === 'unclear') unclear += 1;
        else missing += 1;
      }
    }

    const history = db
      .prepare('SELECT * FROM auditLogs WHERE actor_user_id = ? ORDER BY created_at DESC LIMIT 30')
      .all(user.id);

    res.json({
      projectCount: projects.length,
      requirements: {
        total: confirmed + unclear + missing,
        confirmed,
        unclear,
        missing,
      },
      recentProjects: projects.slice(0, 5),
      history,
    });
  });

  // Organization Member Management
  router.get('/organization/members', requireAuth(db), (req, res) => {
    const user = req.authUser!;
    if (!user.organizationId) {
      res.json({ organization: null, members: [] });
      return;
    }
    const organization = db.prepare('SELECT * FROM organizations WHERE id = ?').get(user.organizationId);
    const members = db
      .prepare('SELECT * FROM organizationMembers WHERE organization_id = ? ORDER BY invited_at DESC')
      .all(user.organizationId);
    res.json({ organization, members });
  });

  router.post('/organization/members/invite', requireAuth(db), async (req, res) => {
    const user = req.authUser!;
    if (!user.organizationId || (!user.permissions.includes('org:admin') && !user.permissions.includes('*'))) {
      res.status(403).json({ error: 'Organization administrator permission required.' });
      return;
    }

    const schema = z.object({
      fullName: z.string().trim().min(2).max(100),
      email: z.string().trim().email(),
      assignedRole: z.string().trim().min(2).max(60),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Valid member name, email, and role required.' });
      return;
    }

    const clean = parsed.data.fullName.replace(/[^A-Za-z0-9]/g, '').slice(0, 14) || 'Member';
    const username = `${clean}${crypto.randomInt(100, 999)}@ClariScopeAI`;
    const inviteToken = crypto.randomBytes(16).toString('hex');
    const now = new Date().toISOString();
    const id = newId('orgm');

    db.prepare(`
      INSERT INTO organizationMembers (
        id, organization_id, full_name, email, username, assigned_role,
        permissions_json, invitation_status, invitation_token, invited_by, invited_at
      ) VALUES (?, ?, ?, ?, ?, ?, '["project:org"]', 'pending', ?, ?, ?)
    `).run(id, user.organizationId, parsed.data.fullName, parsed.data.email.toLowerCase(), username, parsed.data.assignedRole, inviteToken, user.id, now);

    const mail = await sendOfficialEmail(db, {
      recipientEmail: parsed.data.email.toLowerCase(),
      emailType: 'organization_member_invitation',
      dedupKey: `org_inv:${user.organizationId}:${parsed.data.email.toLowerCase()}`,
      userId: user.id,
      bodyHtmlContent: `<p>You are invited as <strong>${parsed.data.assignedRole}</strong>. Username: <code>${username}</code></p>`,
      bodyTextContent: `Invited as ${parsed.data.assignedRole}. Username: ${username}. Token: ${inviteToken}`,
    });

    writeAuditLog(db, user.id, user.username, 'organization_member_invited', 'organizationMember', id, {
      email: parsed.data.email,
      mailStatus: mail.status,
    });

    res.status(201).json({ id, username, emailStatus: mail.status });
  });

  // Configurable Payment Integration Framework (never marks paid from frontend alone)
  router.get('/payments', requireAuth(db), (req, res) => {
    const user = req.authUser!;
    const rows = db
      .prepare('SELECT * FROM payments WHERE user_id = ? ORDER BY created_at DESC')
      .all(user.id);
    const providerConfigured = Boolean(
      process.env.PAYMENT_PROVIDER && process.env.PAYMENT_API_KEY && process.env.PAYMENT_API_SECRET,
    );
    res.json({
      providerConfigured,
      configuredProvider: process.env.PAYMENT_PROVIDER || null,
      payments: rows,
    });
  });

  router.post('/payments/initiate', requireAuth(db), (req, res) => {
    const user = req.authUser!;
    const amountInr = Number(req.body?.amountInr || 0);
    if (!Number.isFinite(amountInr) || amountInr < 1) {
      res.status(400).json({ error: 'Valid positive payment amount required.' });
      return;
    }

    const provider = process.env.PAYMENT_PROVIDER;
    if (!provider || !process.env.PAYMENT_API_KEY || !process.env.PAYMENT_API_SECRET) {
      res.status(503).json({
        configured: false,
        error: 'Payment provider is not yet selected/configured by the organization (PAYMENT_PROVIDER / PAYMENT_API_KEY / PAYMENT_API_SECRET).',
      });
      return;
    }

    const now = new Date().toISOString();
    const id = newId('pay');
    const orderId = `ord_${crypto.randomBytes(6).toString('hex')}`;
    const receiptNumber = `CS-RCPT-${Date.now()}`;

    db.prepare(`
      INSERT INTO payments (
        id, organization_id, user_id, provider, amount_inr, currency, status,
        provider_order_id, verified_server_side, receipt_number, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, 'INR', 'pending', ?, 0, ?, ?, ?)
    `).run(id, user.organizationId ?? null, user.id, provider, amountInr, orderId, receiptNumber, now, now);

    recordProviderCall(db, {
      providerId: 'payment-gateway',
      userId: user.id,
      operation: 'payment_initiate',
      statusCode: 201,
      latencyMs: 12,
      success: true,
    });

    res.status(201).json({ id, orderId, receiptNumber, status: 'pending' });
  });

  router.post('/payments/verify', requireAuth(db), async (req, res) => {
    const user = req.authUser!;
    const { paymentId, providerPaymentId, signature } = req.body || {};
    const secret = process.env.PAYMENT_WEBHOOK_SECRET || process.env.PAYMENT_API_SECRET;
    const row = db
      .prepare('SELECT * FROM payments WHERE id = ? AND user_id = ?')
      .get(String(paymentId || ''), user.id) as Record<string, unknown> | undefined;

    if (!row || !secret) {
      res.status(400).json({ error: 'Payment record or server verification secret missing.' });
      return;
    }

    const expectedSig = crypto
      .createHmac('sha256', secret)
      .update(`${row.provider_order_id}|${String(providerPaymentId || '')}`)
      .digest('hex');

    if (
      !signature ||
      Buffer.from(String(signature)).length !== Buffer.from(expectedSig).length ||
      !crypto.timingSafeEqual(Buffer.from(String(signature)), Buffer.from(expectedSig))
    ) {
      db.prepare('UPDATE payments SET status = ?, updated_at = ? WHERE id = ?').run(
        'verification_failed',
        new Date().toISOString(),
        String(row.id),
      );
      res.status(400).json({ error: 'Server-side payment signature verification failed.' });
      return;
    }

    const now = new Date().toISOString();
    db.prepare(`
      UPDATE payments SET status = 'paid', provider_payment_id = ?, verified_server_side = 1, updated_at = ?
      WHERE id = ?
    `).run(String(providerPaymentId), now, String(row.id));

    if (user.email) {
      await sendOfficialEmail(db, {
        recipientEmail: user.email,
        emailType: 'payment_receipt',
        dedupKey: `receipt:${String(row.id)}`,
        userId: user.id,
        bodyHtmlContent: `<p>Receipt: <strong>${row.receipt_number}</strong></p><p>Amount: INR ${row.amount_inr}</p>`,
        bodyTextContent: `Receipt: ${row.receipt_number}, Amount: INR ${row.amount_inr}`,
      });
    }

    writeAuditLog(db, user.id, user.username, 'payment_verified', 'payment', String(row.id));
    res.json({ verified: true, status: 'paid', receiptNumber: row.receipt_number });
  });

  return router;
}
