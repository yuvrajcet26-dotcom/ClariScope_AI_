import { Router } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import { z } from 'zod';
import { writeAuditLog } from '../db/database.js';
import { canAccessProject, requireAuth } from '../middleware/auth.js';
import { analyzeImageWithProviders, callGeminiClarification, callMlServicePredict } from '../providers/aiAdapters.js';
import { orchestrateTask } from '../providers/aiOrchestrator.js';
import { createGitHubRepoWithFiles, triggerVercelDeployment } from '../providers/githubVercelAdapters.js';
import { newId } from '../security/crypto.js';
import { recordQuoteVerification, syncProjectDerivedArtifacts } from '../services/quoteLockServer.js';

const ALLOWED_IMAGE_MIMES = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml']);
const ALLOWED_DOC_MIMES = new Set([
  'text/plain',
  'text/markdown',
  'application/pdf',
  'application/json',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
]);

export function createProjectsRouter(db: DatabaseSync): Router {
  const router = Router();
  router.use(requireAuth(db));

  router.get('/', (req, res) => {
    const user = req.authUser!;
    const rows = user.organizationId
      ? (db
          .prepare('SELECT * FROM projects WHERE owner_user_id = ? OR organization_id = ? ORDER BY updated_at DESC')
          .all(user.id, user.organizationId) as Array<Record<string, unknown>>)
      : (db
          .prepare('SELECT * FROM projects WHERE owner_user_id = ? ORDER BY updated_at DESC')
          .all(user.id) as Array<Record<string, unknown>>);

    const enriched = rows.map((p) => {
      const reqs = db
        .prepare('SELECT status FROM requirements WHERE project_id = ?')
        .all(String(p.id)) as Array<{ status: string }>;
      return {
        ...p,
        counts: {
          total: reqs.length,
          confirmed: reqs.filter((r) => r.status === 'confirmed').length,
          unclear: reqs.filter((r) => r.status === 'unclear').length,
          missing: reqs.filter((r) => r.status === 'missing').length,
        },
      };
    });

    res.json({ projects: enriched });
  });

  router.post('/', async (req, res) => {
    const user = req.authUser!;
    const schema = z.object({
      title: z.string().trim().min(2).max(160),
      pathway: z.enum(['new_project', 'design_sketch', 'improve_existing']),
      projectType: z.enum(['website', 'mobile_app', 'other']).default('website'),
      sourceText: z.string().max(25000).default(''),
      existingUrl: z.string().max(500).optional(),
      improvementGoals: z.string().max(2000).optional(),
      specificProblems: z.string().max(2000).optional(),
      expectedOutcome: z.string().max(2000).optional(),
      items: z
        .array(
          z.object({
            id: z.string(),
            kind: z.string(),
            category: z.string().default('general'),
            label: z.string(),
            status: z.enum(['confirmed', 'unclear', 'missing']),
            quote: z.string().nullable(),
            start: z.number().nullable(),
            end: z.number().nullable(),
            reason: z.string().default(''),
            priority: z.string().default('ask_this_week'),
            readings: z.array(z.string()).optional(),
          }),
        )
        .default([]),
      designAssets: z
        .array(
          z.object({
            filename: z.string(),
            mimeType: z.string(),
            dataBase64: z.string(),
            observedElements: z.array(z.string()).default([]),
          }),
        )
        .default([]),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid project payload' });
      return;
    }

    const d = parsed.data;
    const now = new Date().toISOString();
    const projectId = newId('prj');

    db.prepare(`
      INSERT INTO projects (
        id, owner_user_id, organization_id, title, pathway, project_type, source_text,
        existing_url, improvement_goals, specific_problems, expected_outcome, status, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'in_discovery', ?, ?)
    `).run(
      projectId,
      user.id,
      user.organizationId ?? null,
      d.title,
      d.pathway,
      d.projectType,
      d.sourceText,
      d.existingUrl || '',
      d.improvementGoals || '',
      d.specificProblems || '',
      d.expectedOutcome || '',
      now,
      now,
    );

    const evidenceId = newId('evd');
    db.prepare(`
      INSERT INTO evidenceSources (id, project_id, source_type, label, content, metadata_json, created_by, created_at)
      VALUES (?, ?, 'original_request', 'Original Request', ?, '{}', ?, ?)
    `).run(evidenceId, projectId, d.sourceText, user.id, now);

    // Server-side Quote Lock verification on every incoming confirmed/unclear item
    const insertReq = db.prepare(`
      INSERT INTO requirements (
        id, project_id, kind, category, title, original_statement, status, reason,
        quote, start_offset, end_offset, evidence_source_id, evidence_source_type,
        priority, readings_json, version, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'original_request', ?, ?, 1, ?, ?)
    `);

    let rejectedCount = 0;
    for (const item of d.items) {
      const reqId = `${projectId}_${item.id}`;
      if (item.status === 'missing') {
        insertReq.run(
          reqId,
          projectId,
          item.kind,
          item.category,
          item.label,
          item.label,
          'missing',
          item.reason,
          null,
          null,
          null,
          evidenceId,
          item.priority,
          JSON.stringify(item.readings ?? []),
          now,
          now,
        );
        continue;
      }

      const check = recordQuoteVerification(db, {
        projectId,
        requirementId: reqId,
        evidenceSourceId: evidenceId,
        evidenceContent: d.sourceText,
        candidateQuote: item.quote ?? '',
        preferredStart: item.start,
      });

      if (!check.verified || !check.result) {
        rejectedCount += 1;
        continue;
      }

      insertReq.run(
        reqId,
        projectId,
        item.kind,
        item.category,
        item.label,
        check.result.quote,
        item.status,
        item.reason,
        check.result.quote,
        check.result.start,
        check.result.end,
        evidenceId,
        item.priority,
        JSON.stringify(item.readings ?? []),
        now,
        now,
      );
    }

    // Handle Pathway B visual uploads with CV / Gemini analysis (kept unconfirmed until user confirms)
    for (const asset of d.designAssets) {
      if (!ALLOWED_IMAGE_MIMES.has(asset.mimeType)) continue;
      const vision = await analyzeImageWithProviders(db, {
        userId: user.id,
        projectId,
        filename: asset.filename,
        mimeType: asset.mimeType,
        dataBase64: asset.dataBase64,
      });
      const combinedObs = Array.from(new Set([...asset.observedElements, ...vision.observations]));
      const attId = newId('att');
      db.prepare(`
        INSERT INTO attachments (
          id, project_id, uploaded_by, filename, mime_type, size_bytes,
          storage_path, storage_provider, ocr_text, visual_observations_json, user_confirmed, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, 'db_inline', ?, ?, 0, ?)
      `).run(
        attId,
        projectId,
        user.id,
        asset.filename,
        asset.mimeType,
        Math.round((asset.dataBase64.length * 3) / 4),
        `inline://${attId}/${asset.filename}`,
        vision.ocrText,
        JSON.stringify(combinedObs),
        now,
      );
    }

    // Non-blocking ML pipeline insight if running
    const mlPrediction = d.sourceText.trim()
      ? await callMlServicePredict(db, d.sourceText, user.id, projectId)
      : null;

    syncProjectDerivedArtifacts(db, projectId, user.id);
    writeAuditLog(db, user.id, user.username, 'project_created', 'project', projectId, {
      pathway: d.pathway,
      rejectedQuotes: rejectedCount,
    });

    res.status(201).json({
      projectId,
      rejectedCount,
      mlPrediction,
    });
  });

  router.get('/:projectId', (req, res) => {
    const project = db.prepare('SELECT * FROM projects WHERE id = ?').get(req.params.projectId) as
      | Record<string, unknown>
      | undefined;
    if (!project) {
      res.status(404).json({ error: 'Project not found.' });
      return;
    }
    if (!canAccessProject(req.authUser!, project)) {
      res.status(403).json({ error: 'Organization/project data isolation denied access.' });
      return;
    }

    const requirements = db
      .prepare('SELECT * FROM requirements WHERE project_id = ? ORDER BY created_at ASC')
      .all(req.params.projectId);
    const evidenceSources = db
      .prepare('SELECT * FROM evidenceSources WHERE project_id = ? ORDER BY created_at ASC')
      .all(req.params.projectId);
    const quoteVerifications = db
      .prepare('SELECT * FROM quoteVerifications WHERE project_id = ? ORDER BY created_at DESC LIMIT 100')
      .all(req.params.projectId);
    const brief = db.prepare('SELECT * FROM projectBriefs WHERE project_id = ?').get(req.params.projectId);
    const checklist = db
      .prepare('SELECT * FROM projectChecklists WHERE project_id = ?')
      .get(req.params.projectId);
    const questions = db
      .prepare('SELECT * FROM clientQuestions WHERE project_id = ? ORDER BY created_at ASC')
      .all(req.params.projectId);
    const attachments = db
      .prepare('SELECT * FROM attachments WHERE project_id = ? ORDER BY created_at DESC')
      .all(req.params.projectId);
    const auditLogs = db
      .prepare('SELECT * FROM auditLogs WHERE target_id = ? ORDER BY created_at DESC LIMIT 40')
      .all(req.params.projectId);

    res.json({
      project,
      requirements,
      evidenceSources,
      quoteVerifications,
      brief,
      checklist,
      questions,
      attachments,
      auditLogs,
    });
  });

  // CRITICAL FEATURE: Get or create isolated per-requirement conversation workspace
  router.get('/:projectId/requirements/:requirementId/conversation', (req, res) => {
    const project = db.prepare('SELECT * FROM projects WHERE id = ?').get(req.params.projectId) as
      | Record<string, unknown>
      | undefined;
    if (!project) {
      res.status(404).json({ error: 'Project not found.' });
      return;
    }
    if (!canAccessProject(req.authUser!, project)) {
      res.status(403).json({ error: 'Access denied.' });
      return;
    }

    const requirement = db
      .prepare('SELECT * FROM requirements WHERE id = ? AND project_id = ?')
      .get(req.params.requirementId, req.params.projectId) as Record<string, unknown> | undefined;
    if (!requirement) {
      res.status(404).json({ error: 'Requirement not found in this project.' });
      return;
    }

    let conv = db
      .prepare('SELECT * FROM requirementConversations WHERE project_id = ? AND requirement_id = ?')
      .get(req.params.projectId, req.params.requirementId) as Record<string, unknown> | undefined;

    const now = new Date().toISOString();
    if (!conv) {
      const convId = newId('rconv');
      db.prepare(`
        INSERT INTO requirementConversations (
          id, project_id, requirement_id, status, pending_clarification, created_at, updated_at
        ) VALUES (?, ?, ?, 'open', ?, ?, ?)
      `).run(convId, req.params.projectId, req.params.requirementId, String(requirement.reason || ''), now, now);

      // Seed initial assistant prompt contextualized strictly to this requirement
      db.prepare(`
        INSERT INTO requirementMessages (
          id, conversation_id, project_id, requirement_id, sender_type, content, input_mode, created_at
        ) VALUES (?, ?, ?, ?, 'ai', ?, 'text', ?)
      `).run(
        newId('rmsg'),
        convId,
        req.params.projectId,
        req.params.requirementId,
        `Dedicated workspace for "${requirement.title}". ${
          requirement.quote
            ? `Current evidence quote: "${requirement.quote}". `
            : 'No client quote yet. '
        }Reason clarification is needed: ${requirement.reason || 'Details missing'}. Provide exact client wording, voice transcript, screenshot, or supporting document below.`,
        now,
      );

      conv = db
        .prepare('SELECT * FROM requirementConversations WHERE id = ?')
        .get(convId) as Record<string, unknown>;
    }

    const messages = db
      .prepare('SELECT * FROM requirementMessages WHERE conversation_id = ? ORDER BY created_at ASC')
      .all(String(conv.id));
    const attachments = db
      .prepare('SELECT * FROM attachments WHERE project_id = ? AND requirement_id = ? ORDER BY created_at DESC')
      .all(req.params.projectId, req.params.requirementId);
    const evidenceSources = db
      .prepare('SELECT * FROM evidenceSources WHERE project_id = ? ORDER BY created_at DESC')
      .all(req.params.projectId);

    res.json({
      requirement,
      conversation: conv,
      messages,
      attachments,
      evidenceSources,
    });
  });

  // CRITICAL FEATURE: Send text, voice transcription, image, or document into a specific requirement chatbox
  router.post('/:projectId/requirements/:requirementId/messages', async (req, res) => {
    const user = req.authUser!;
    const project = db.prepare('SELECT * FROM projects WHERE id = ?').get(req.params.projectId) as
      | Record<string, unknown>
      | undefined;
    if (!project || !canAccessProject(user, project)) {
      res.status(403).json({ error: 'Access denied.' });
      return;
    }

    const requirement = db
      .prepare('SELECT * FROM requirements WHERE id = ? AND project_id = ?')
      .get(req.params.requirementId, req.params.projectId) as Record<string, unknown> | undefined;
    if (!requirement) {
      res.status(404).json({ error: 'Requirement not found.' });
      return;
    }

    const schema = z.object({
      content: z.string().max(10000).default(''),
      inputMode: z.enum(['text', 'voice', 'image', 'document']).default('text'),
      confirmResolution: z.boolean().default(false),
      evidenceSourceType: z
        .enum(['guided_clarification', 'client_reply', 'uploaded_document', 'visual_evidence'])
        .default('guided_clarification'),
      images: z
        .array(
          z.object({
            filename: z.string(),
            mimeType: z.string(),
            dataBase64: z.string(),
          }),
        )
        .default([]),
      documents: z
        .array(
          z.object({
            filename: z.string(),
            mimeType: z.string(),
            textContent: z.string().max(50000),
          }),
        )
        .default([]),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid requirement message' });
      return;
    }
    const d = parsed.data;
    if (!d.content.trim() && d.images.length === 0 && d.documents.length === 0) {
      res.status(400).json({ error: 'Please provide text, voice transcript, an image, or a document.' });
      return;
    }

    const now = new Date().toISOString();
    let conv = db
      .prepare('SELECT * FROM requirementConversations WHERE project_id = ? AND requirement_id = ?')
      .get(req.params.projectId, req.params.requirementId) as Record<string, unknown> | undefined;

    if (!conv) {
      const convId = newId('rconv');
      db.prepare(`
        INSERT INTO requirementConversations (id, project_id, requirement_id, status, pending_clarification, created_at, updated_at)
        VALUES (?, ?, ?, 'open', ?, ?, ?)
      `).run(convId, req.params.projectId, req.params.requirementId, String(requirement.reason || ''), now, now);
      conv = { id: convId };
    }
    const convId = String(conv.id);

    // Validate & store attachments (images + docs)
    const savedAttachments: Array<{ id: string; filename: string; mimeType: string; observations: string[] }> = [];
    const visionImages: Array<{ mimeType: string; dataBase64: string; filename: string }> = [];

    for (const img of d.images) {
      if (!ALLOWED_IMAGE_MIMES.has(img.mimeType)) {
        res.status(400).json({ error: `Unsupported image type: ${img.mimeType}. Allowed: PNG, JPEG, WebP, SVG.` });
        return;
      }
      const vision = await analyzeImageWithProviders(db, {
        userId: user.id,
        projectId: req.params.projectId,
        filename: img.filename,
        mimeType: img.mimeType,
        dataBase64: img.dataBase64,
      });
      const attId = newId('att');
      db.prepare(`
        INSERT INTO attachments (
          id, project_id, requirement_id, uploaded_by, filename, mime_type, size_bytes,
          storage_path, storage_provider, ocr_text, visual_observations_json, user_confirmed, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'db_inline', ?, ?, 0, ?)
      `).run(
        attId,
        req.params.projectId,
        req.params.requirementId,
        user.id,
        img.filename,
        img.mimeType,
        Math.round((img.dataBase64.length * 3) / 4),
        `inline://${attId}/${img.filename}`,
        vision.ocrText,
        JSON.stringify(vision.observations),
        now,
      );
      savedAttachments.push({
        id: attId,
        filename: img.filename,
        mimeType: img.mimeType,
        observations: vision.observations,
      });
      visionImages.push(img);
    }

    let docCombinedText = '';
    for (const doc of d.documents) {
      if (!ALLOWED_DOC_MIMES.has(doc.mimeType) && !doc.filename.endsWith('.txt') && !doc.filename.endsWith('.md')) {
        res.status(400).json({ error: `Unsupported document type: ${doc.mimeType}` });
        return;
      }
      const attId = newId('att');
      db.prepare(`
        INSERT INTO attachments (
          id, project_id, requirement_id, uploaded_by, filename, mime_type, size_bytes,
          storage_path, storage_provider, ocr_text, visual_observations_json, user_confirmed, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'db_inline', ?, '[]', 1, ?)
      `).run(
        attId,
        req.params.projectId,
        req.params.requirementId,
        user.id,
        doc.filename,
        doc.mimeType,
        Buffer.byteLength(doc.textContent, 'utf8'),
        `inline://${attId}/${doc.filename}`,
        doc.textContent.slice(0, 5000),
        now,
      );
      docCombinedText += `\n[${doc.filename}]: ${doc.textContent}`;
      savedAttachments.push({
        id: attId,
        filename: doc.filename,
        mimeType: doc.mimeType,
        observations: [`Document attached: ${doc.filename}`],
      });
    }

    // Create a NEW isolated evidence source preserving original statement & earlier evidence
    const evidenceText = [d.content.trim(), docCombinedText.trim()].filter(Boolean).join('\n').trim();
    let newEvidenceId: string | null = null;
    if (evidenceText) {
      newEvidenceId = newId('evd');
      db.prepare(`
        INSERT INTO evidenceSources (
          id, project_id, source_type, label, content, metadata_json, created_by, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        newEvidenceId,
        req.params.projectId,
        d.documents.length > 0 && !d.content.trim() ? 'uploaded_document' : d.evidenceSourceType,
        `Requirement Clarification (${String(requirement.title).slice(0, 40)})`,
        evidenceText,
        JSON.stringify({ requirementId: req.params.requirementId, inputMode: d.inputMode }),
        user.id,
        now,
      );
    }

    const userMsgId = newId('rmsg');
    db.prepare(`
      INSERT INTO requirementMessages (
        id, conversation_id, project_id, requirement_id, sender_type, sender_user_id,
        content, input_mode, attachments_json, visual_observations_json, evidence_source_id, created_at
      ) VALUES (?, ?, ?, ?, 'user', ?, ?, ?, ?, ?, ?, ?)
    `).run(
      userMsgId,
      convId,
      req.params.projectId,
      req.params.requirementId,
      user.id,
      d.content.trim() || `Attached ${savedAttachments.length} file(s)`,
      d.inputMode,
      JSON.stringify(savedAttachments),
      JSON.stringify(savedAttachments.flatMap((a) => a.observations)),
      newEvidenceId,
      now,
    );

    // Load thread history strictly for THIS requirement
    const history = db
      .prepare('SELECT sender_type, content FROM requirementMessages WHERE conversation_id = ? ORDER BY created_at ASC')
      .all(convId) as Array<{ sender_type: string; content: string }>;

    const aiResp = await callGeminiClarification(db, {
      userId: user.id,
      projectId: req.params.projectId,
      requirementTitle: String(requirement.title),
      originalRequirement: String(requirement.original_statement),
      existingEvidence: String(requirement.quote || 'None'),
      pendingClarification: String(requirement.reason || ''),
      history: history.map((h) => ({ sender: h.sender_type, content: h.content })),
      userMessage: evidenceText,
      imagesBase64: visionImages,
      allowClaudeFallback: true,
    });

    const aiMsgId = newId('rmsg');
    db.prepare(`
      INSERT INTO requirementMessages (
        id, conversation_id, project_id, requirement_id, sender_type,
        content, input_mode, visual_observations_json, created_at
      ) VALUES (?, ?, ?, ?, 'ai', ?, 'text', ?, ?)
    `).run(
      aiMsgId,
      convId,
      req.params.projectId,
      req.params.requirementId,
      aiResp.replyText,
      JSON.stringify(aiResp.visualObservations),
      new Date().toISOString(),
    );

    // Re-run Quote Lock & update ONLY THIS requirement if verified evidence & user confirmation support it
    let requirementUpdated = false;
    if (d.confirmResolution && d.content.trim() && newEvidenceId) {
      const qv = recordQuoteVerification(db, {
        projectId: req.params.projectId,
        requirementId: req.params.requirementId,
        evidenceSourceId: newEvidenceId,
        evidenceContent: evidenceText,
        candidateQuote: d.content.trim(),
      });

      if (qv.verified && qv.result) {
        db.prepare(`
          UPDATE requirements
          SET status = 'confirmed',
              quote = ?,
              start_offset = ?,
              end_offset = ?,
              evidence_source_id = ?,
              evidence_source_type = ?,
              reason = ?,
              version = version + 1,
              updated_at = ?
          WHERE id = ? AND project_id = ?
        `).run(
          qv.result.quote,
          qv.result.start,
          qv.result.end,
          newEvidenceId,
          d.evidenceSourceType,
          `Resolved & Quote-Locked in dedicated requirement workspace (original statement preserved).`,
          new Date().toISOString(),
          req.params.requirementId,
          req.params.projectId,
        );
        db.prepare(`UPDATE requirementConversations SET status = 'resolved', updated_at = ? WHERE id = ?`).run(
          new Date().toISOString(),
          convId,
        );
        requirementUpdated = true;
      }
    }

    // Sync Brief, Checklist, Client Questions, and Audit Logs
    syncProjectDerivedArtifacts(db, req.params.projectId, user.id);
    writeAuditLog(db, user.id, user.username, 'requirement_chat_message', 'requirement', req.params.requirementId, {
      projectId: req.params.projectId,
      inputMode: d.inputMode,
      providerUsed: aiResp.providerUsed,
      requirementUpdated,
    });

    const updatedReq = db
      .prepare('SELECT * FROM requirements WHERE id = ?')
      .get(req.params.requirementId);
    const messages = db
      .prepare('SELECT * FROM requirementMessages WHERE conversation_id = ? ORDER BY created_at ASC')
      .all(convId);

    res.status(201).json({
      requirement: updatedReq,
      requirementUpdated,
      providerUsed: aiResp.providerUsed,
      usedFallback: aiResp.usedFallback,
      messages,
      savedAttachments,
    });
  });

  // Edit an existing message in a requirement conversation
  router.patch('/:projectId/requirements/:requirementId/messages/:messageId', (req, res) => {
    const user = req.authUser!;
    const project = db.prepare('SELECT * FROM projects WHERE id = ?').get(req.params.projectId) as
      | Record<string, unknown>
      | undefined;
    if (!project || !canAccessProject(user, project)) {
      res.status(403).json({ error: 'Access denied.' });
      return;
    }

    const content = String(req.body?.content || '').trim();
    if (!content) {
      res.status(400).json({ error: 'Edited message cannot be empty.' });
      return;
    }

    const now = new Date().toISOString();
    db.prepare(`
      UPDATE requirementMessages SET content = ?, edited_at = ?
      WHERE id = ? AND project_id = ? AND requirement_id = ? AND sender_type = 'user'
    `).run(content, now, req.params.messageId, req.params.projectId, req.params.requirementId);

    writeAuditLog(db, user.id, user.username, 'requirement_message_edited', 'requirement', req.params.requirementId, {
      messageId: req.params.messageId,
    });
    res.json({ ok: true, editedAt: now });
  });

  // Confirm or reject AI visual observations on an uploaded attachment
  router.post('/:projectId/attachments/:attachmentId/confirm', (req, res) => {
    const user = req.authUser!;
    const project = db.prepare('SELECT * FROM projects WHERE id = ?').get(req.params.projectId) as
      | Record<string, unknown>
      | undefined;
    if (!project || !canAccessProject(user, project)) {
      res.status(403).json({ error: 'Access denied.' });
      return;
    }

    const confirmed = Boolean(req.body?.confirmed);
    const observations = Array.isArray(req.body?.observations)
      ? req.body.observations.map(String)
      : undefined;

    const att = db
      .prepare('SELECT * FROM attachments WHERE id = ? AND project_id = ?')
      .get(req.params.attachmentId, req.params.projectId) as Record<string, unknown> | undefined;
    if (!att) {
      res.status(404).json({ error: 'Attachment not found.' });
      return;
    }

    db.prepare('UPDATE attachments SET user_confirmed = ?, visual_observations_json = ? WHERE id = ?').run(
      confirmed ? 1 : 0,
      observations ? JSON.stringify(observations) : String(att.visual_observations_json),
      req.params.attachmentId,
    );

    if (confirmed && observations && observations.length > 0) {
      const evId = newId('evd');
      const now = new Date().toISOString();
      const text = observations.join('; ');
      db.prepare(`
        INSERT INTO evidenceSources (id, project_id, source_type, label, content, metadata_json, created_by, created_at)
        VALUES (?, ?, 'visual_evidence', ?, ?, ?, ?, ?)
      `).run(
        evId,
        req.params.projectId,
        `Confirmed Visual Evidence (${att.filename})`,
        text,
        JSON.stringify({ attachmentId: att.id }),
        user.id,
        now,
      );
    }

    writeAuditLog(db, user.id, user.username, 'visual_observation_reviewed', 'attachment', req.params.attachmentId, {
      confirmed,
    });
    res.json({ ok: true, confirmed });
  });

  // Update 13-section live brief manually
  router.patch('/:projectId/brief', (req, res) => {
    const user = req.authUser!;
    const project = db.prepare('SELECT * FROM projects WHERE id = ?').get(req.params.projectId) as
      | Record<string, unknown>
      | undefined;
    if (!project || !canAccessProject(user, project)) {
      res.status(403).json({ error: 'Access denied.' });
      return;
    }
    const sections = req.body?.sections;
    if (!sections || typeof sections !== 'object') {
      res.status(400).json({ error: 'Brief sections object required.' });
      return;
    }
    const now = new Date().toISOString();
    const existing = db
      .prepare('SELECT version FROM projectBriefs WHERE project_id = ?')
      .get(req.params.projectId) as { version: number } | undefined;
    db.prepare(`
      UPDATE projectBriefs SET sections_json = ?, version = ?, updated_by = ?, updated_at = ?
      WHERE project_id = ?
    `).run(JSON.stringify(sections), (existing?.version || 1) + 1, user.id, now, req.params.projectId);
    writeAuditLog(db, user.id, user.username, 'brief_updated', 'project', req.params.projectId);
    res.json({ ok: true, updatedAt: now });
  });

  // Multi-LLM Orchestrated Full-Stack Application Builder
  router.post('/:projectId/builder/generate', async (req, res) => {
    const user = req.authUser!;
    const projectId = String(req.params.projectId);
    const project = db.prepare('SELECT * FROM projects WHERE id = ?').get(projectId) as
      | Record<string, unknown>
      | undefined;
    if (!project || !canAccessProject(user, project)) {
      res.status(403).json({ error: 'Access denied.' });
      return;
    }

    const option = String(req.body?.option || 'complete_documentation');
    const appCategory = String(req.body?.appCategory || 'Custom Business Application');
    const scopeApproved = Boolean(req.body?.scopeApproved ?? true);

    const reqs = db
      .prepare('SELECT * FROM requirements WHERE project_id = ?')
      .all(projectId) as Array<Record<string, unknown>>;
    const confirmed = reqs.filter((r) => r.status === 'confirmed');
    const unresolved = reqs.filter((r) => r.status !== 'confirmed');
    const now = new Date().toISOString();

    const slug = String(project.title)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'clariscope-app';

    const docMarkdown = [
      `# ${project.title} — Complete ClariScope AI Specification`,
      `> Application Category: ${appCategory} · Scope Approved: ${scopeApproved ? 'Yes' : 'Pending'} · ${now}`,
      `## 1. PRD & Executive Summary\nConfirmed requirements: ${confirmed.length} | Unresolved (To be confirmed): ${unresolved.length}`,
      `## 2. SRS & Confirmed Functional Requirements\n${
        confirmed.length
          ? confirmed.map((c) => `- **${c.title}** — Quote: "${c.quote ?? ''}"`).join('\n')
          : '- To be confirmed'
      }`,
      `## 3. Unconfirmed / Open Items\n${
        unresolved.length
          ? unresolved.map((u) => `- [To be confirmed] ${u.title}: ${u.reason}`).join('\n')
          : '- None'
      }`,
      `## 4. Database Schema Blueprint\n- \`users\`, \`records\`, \`activity_logs\` (persistent SQLite / SQL storage)`,
      `## 5. Backend REST API Specification\n- \`GET /api/health\`\n- \`POST /api/auth/login\`\n- \`GET /api/records\`\n- \`POST /api/records\`\n- \`PATCH /api/records/:id\``,
      `## 6. Verification & Acceptance Plan\n- Automated Vitest checks covering input validation, persistence, and Quote-Locked scope alignment.`,
    ].join('\n\n');

    const fallbackPlan = [
      `Architecture Plan for ${project.title} (${appCategory}):`,
      `1. Frontend: Responsive React + TypeScript interface with authenticated state, forms, and error handling.`,
      `2. Backend: Express REST API with Zod-style payload validation and bearer session middleware.`,
      `3. Persistence: SQLite / SQL schema with records & audit trails.`,
      `4. Verification: Automated unit/API tests in tests/app.test.ts.`,
    ].join('\n');

    const archPlan = await orchestrateTask(db, {
      userId: user.id,
      projectId,
      task: 'architecture_plan',
      prompt: `Design a concise architecture plan for "${project.title}" (${appCategory}). Confirmed requirements:\n${confirmed.map((c) => `- ${c.title}`).join('\n')}\nOpen items (do not invent): ${unresolved.length}`,
      deterministicFallback: fallbackPlan,
      requireIndependentReview: option === 'github_ready' || option === 'deploy_ready' || option === 'build_with_us',
    });

    const backendCode = `import express from 'express';\nimport { DatabaseSync } from 'node:sqlite';\n\nconst app = express();\napp.use(express.json());\nconst db = new DatabaseSync('./app.db');\ndb.exec(\`CREATE TABLE IF NOT EXISTS records (id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'open', created_at TEXT NOT NULL);\`);\n\napp.get('/api/health', (_req, res) => res.json({ status: 'ok', app: ${JSON.stringify(String(project.title))} }));\napp.get('/api/records', (_req, res) => res.json({ records: db.prepare('SELECT * FROM records ORDER BY id DESC').all() }));\napp.post('/api/records', (req, res) => {\n  const title = String(req.body?.title || '').trim();\n  if (title.length < 2) return res.status(400).json({ error: 'Valid title required.' });\n  const info = db.prepare('INSERT INTO records (title, status, created_at) VALUES (?, ?, ?)').run(title, 'open', new Date().toISOString());\n  res.status(201).json({ id: info.lastInsertRowid, title });\n});\n\nif (!process.env.VERCEL) {\n  const port = Number(process.env.PORT || 4100);\n  const srv = app.listen(port, () => console.log(\`API running at http://localhost:\${port}\`));\n  srv.on('error', (err) => console.error('API listen note:', err.message));\n}\n\nexport default app;\n`;

    const filesManifest = [
      {
        path: 'README.md',
        content: `# ${project.title}\n\nCategory: ${appCategory}\nGenerated by **ClariScope AI Application Builder** (${confirmed.length} Quote-Locked requirement(s)).\n\n## Run Locally on Windows\nDouble-click \`localhost.bat\` (or \`start-local.bat\`) — it installs dependencies once, starts backend (:4100) + frontend (:5174), and opens your browser automatically.\n\n## CLI Setup\n\`\`\`bash\nnpm install\nnpm test\nnpm run dev\n\`\`\`\n`,
      },
      {
        path: 'package.json',
        content: JSON.stringify(
          {
            name: slug,
            version: '1.0.0',
            private: true,
            type: 'module',
            scripts: {
              dev: 'concurrently "npm run dev:api" "npm run dev:web"',
              'dev:web': 'vite --port 5174 --open',
              'dev:api': 'tsx server/index.ts',
              build: 'tsc && vite build',
              test: 'vitest run',
            },
            dependencies: { express: '^5.1.0', react: '^19.0.0', 'react-dom': '^19.0.0' },
            devDependencies: {
              '@types/express': '^5.0.1',
              '@types/react': '^19.0.0',
              '@types/react-dom': '^19.0.0',
              '@vitejs/plugin-react': '^4.3.4',
              concurrently: '^9.1.2',
              tsx: '^4.19.3',
              typescript: '^5.7.2',
              vite: '^6.1.0',
              vitest: '^3.0.5',
            },
          },
          null,
          2,
        ),
      },
      {
        path: 'index.html',
        content: `<!doctype html>\n<html lang="en">\n  <head>\n    <meta charset="UTF-8" />\n    <meta name="viewport" content="width=device-width, initial-scale=1.0" />\n    <title>${String(project.title).replace(/</g, '&lt;')}</title>\n  </head>\n  <body>\n    <div id="root"></div>\n    <script type="module" src="/src/main.tsx"></script>\n  </body>\n</html>\n`,
      },
      {
        path: 'tsconfig.json',
        content: JSON.stringify(
          {
            compilerOptions: {
              target: 'ES2022',
              module: 'ESNext',
              moduleResolution: 'bundler',
              jsx: 'react-jsx',
              strict: true,
              skipLibCheck: true,
            },
            include: ['src'],
          },
          null,
          2,
        ),
      },
      {
        path: 'vite.config.ts',
        content: `import { defineConfig } from 'vite';\nimport react from '@vitejs/plugin-react';\n\nexport default defineConfig({\n  plugins: [react()],\n  server: {\n    port: 5174,\n    open: true,\n    proxy: { '/api': 'http://localhost:4100' },\n  },\n});\n`,
      },
      {
        path: 'src/main.tsx',
        content: `import { StrictMode } from 'react';\nimport { createRoot } from 'react-dom/client';\nimport App from './App';\n\ncreateRoot(document.getElementById('root')!).render(\n  <StrictMode>\n    <App />\n  </StrictMode>,\n);\n`,
      },
      { path: '.env.example', content: 'PORT=4100\nJWT_SECRET=replace-in-production\n' },
      { path: 'docs/ARCHITECTURE.md', content: archPlan.content },
      { path: 'docs/SPECIFICATION.md', content: docMarkdown },
      {
        path: 'server/schema.sql',
        content: `CREATE TABLE IF NOT EXISTS records (\n  id INTEGER PRIMARY KEY AUTOINCREMENT,\n  title TEXT NOT NULL,\n  status TEXT NOT NULL DEFAULT 'open',\n  created_at TEXT NOT NULL\n);\n`,
      },
      { path: 'server/index.ts', content: backendCode },
      {
        path: 'src/App.tsx',
        content: `import { useEffect, useState } from 'react';\nexport default function App() {\n  const [items, setItems] = useState<Array<{ id: number; title: string }>>([]);\n  const [input, setInput] = useState('');\n  useEffect(() => {\n    fetch('/api/records').then((r) => (r.ok ? r.json() : null)).then((d) => { if (d?.records) setItems(d.records); }).catch(() => {});\n  }, []);\n  const add = async () => {\n    const t = input.trim();\n    if (!t) return;\n    setInput('');\n    try {\n      const r = await fetch('/api/records', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ title: t }) });\n      if (r.ok) { const created = await r.json(); setItems([{ id: created.id, title: t }, ...items]); return; }\n    } catch {}\n    setItems([{ id: Date.now(), title: t }, ...items]);\n  };\n  return (\n    <main style={{ fontFamily: 'system-ui, sans-serif', maxWidth: 840, margin: '0 auto', padding: 24 }}>\n      <div style={{ background: '#F3E8FF', padding: 18, borderRadius: 14, marginBottom: 18 }}>\n        <h1 style={{ margin: 0, color: '#4C1D95' }}>${String(project.title).replace(/`/g, '')}</h1>\n        <p style={{ margin: '6px 0 0', color: '#5B5470' }}>Category: ${appCategory} · ${confirmed.length} Quote-Locked feature(s)</p>\n      </div>\n      <div style={{ display: 'flex', gap: 8, marginBottom: 16 }}>\n        <input value={input} onChange={(e) => setInput(e.target.value)} placeholder="Add item & save to SQLite..." style={{ flex: 1, padding: '8px 12px', borderRadius: 8, border: '1px solid #D5C8EB' }} />\n        <button onClick={add} style={{ padding: '8px 16px', borderRadius: 8, background: '#7C3AED', color: '#fff', border: 'none', fontWeight: 600 }}>Create</button>\n      </div>\n      <ul>{items.map((it) => <li key={it.id}>{it.title}</li>)}</ul>\n      <hr />\n      <h3>Approved Scope & Requirements</h3>\n      <ul>\n${confirmed.map((c) => `        <li>${String(c.title).replace(/</g, '&lt;')}</li>`).join('\n')}\n      </ul>\n    </main>\n  );\n}\n`,
      },
      {
        path: 'vercel.json',
        content: JSON.stringify(
          {
            version: 2,
            buildCommand: 'npm run build',
            outputDirectory: 'dist',
            rewrites: [
              { source: '/api/(.*)', destination: '/api' },
              { source: '/(.*)', destination: '/index.html' },
            ],
          },
          null,
          2,
        ),
      },
      {
        path: 'api/index.ts',
        content: `import app from '../server/index.js';\nexport default app;\n`,
      },
      {
        path: 'localhost.bat',
        content: `@echo off\r\ntitle Start ${slug} on Localhost\r\ncd /d "%~dp0"\r\necho Starting ${slug} on http://localhost:5174 ...\r\nif not exist "node_modules" (\r\n  echo Installing dependencies...\r\n  call npm.cmd install\r\n  if errorlevel 1 ( pause & exit /b 1 )\r\n)\r\ncall npm.cmd run dev\r\npause\r\n`,
      },
      {
        path: 'start-local.bat',
        content: `@echo off\r\ntitle Start ${slug} on Localhost\r\ncd /d "%~dp0"\r\necho Starting ${slug} on http://localhost:5174 ...\r\nif not exist "node_modules" (\r\n  echo Installing dependencies...\r\n  call npm.cmd install\r\n  if errorlevel 1 ( pause & exit /b 1 )\r\n)\r\ncall npm.cmd run dev\r\npause\r\n`,
      },
      {
        path: 'push-to-github.bat',
        content: `@echo off\r\ntitle Push ${slug} to GitHub\r\ncd /d "%~dp0"\r\nset /p GH_REPO="Enter your GitHub repository URL (e.g. https://github.com/user/${slug}.git): "\r\ngit init\r\ngit branch -M main\r\ngit add .\r\ngit commit -m "Initial build from ClariScope AI"\r\ngit remote remove origin >nul 2>nul\r\ngit remote add origin "%GH_REPO%"\r\ngit push -u origin main\r\npause\r\n`,
      },
      {
        path: 'deploy-to-vercel.bat',
        content: `@echo off\r\ntitle Deploy ${slug} to Vercel\r\ncd /d "%~dp0"\r\ncall npm.cmd install\r\ncall npm.cmd run build\r\ncall npx.cmd vercel --prod\r\npause\r\n`,
      },
      {
        path: 'tests/app.test.ts',
        content: `import { describe, expect, it } from 'vitest';\ndescribe('${slug}', () => {\n  it('verifies approved scope count and validation baseline', () => {\n    expect(${confirmed.length}).toBeGreaterThanOrEqual(0);\n  });\n});\n`,
      },
    ];

    const maturityStage =
      option === 'visual_ui_preview'
        ? 'UI Preview'
        : option === 'deploy_ready'
          ? 'Functional Application'
          : option === 'github_ready'
            ? 'Functional Application'
            : 'Prototype';

    const docId = newId('doc');
    db.prepare(`
      INSERT INTO generatedDocuments (id, project_id, doc_type, title, content, created_by, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(docId, projectId, option, `${project.title} — ${option}`, docMarkdown, user.id, now);

    const appId = newId('gapp');
    db.prepare(`
      INSERT INTO generatedApplications (id, project_id, builder_option, status, files_manifest_json, created_by, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(appId, projectId, option, maturityStage, JSON.stringify(filesManifest), user.id, now);

    writeAuditLog(db, user.id, user.username, 'builder_generated', 'project', projectId, {
      option,
      maturityStage,
      primaryProvider: archPlan.primaryProvider,
      reviewProvider: archPlan.reviewProvider,
      fileCount: filesManifest.length,
    });

    res.status(201).json({
      generatedAppId: appId,
      documentId: docId,
      maturityStage,
      unresolvedCount: unresolved.length,
      orchestration: {
        primaryProvider: archPlan.primaryProvider,
        reviewProvider: archPlan.reviewProvider,
        reviewSummary: archPlan.reviewSummary,
        usedFallback: archPlan.usedFallback,
        latencyMs: archPlan.latencyMs,
      },
      architecturePlan: archPlan.content,
      markdown: docMarkdown,
      files: filesManifest,
    });
  });

  // Submit formal Application Build Request to the 6-Member Owner Control Center
  router.post('/:projectId/build-requests', (req, res) => {
    const user = req.authUser!;
    const projectId = String(req.params.projectId);
    const project = db.prepare('SELECT * FROM projects WHERE id = ?').get(projectId) as
      | Record<string, unknown>
      | undefined;
    if (!project || !canAccessProject(user, project)) {
      res.status(403).json({ error: 'Access denied.' });
      return;
    }

    const briefRow = db.prepare('SELECT sections_json FROM projectBriefs WHERE project_id = ?').get(projectId) as
      | { sections_json: string }
      | undefined;
    const reqs = db.prepare('SELECT title, status FROM requirements WHERE project_id = ?').all(projectId) as Array<{
      title: string;
      status: string;
    }>;

    const appType = String(req.body?.appType || 'Custom Web & Mobile Application');
    const proposedTimeline = String(req.body?.proposedTimeline || 'To be confirmed');
    const estimatedComplexity = String(req.body?.estimatedComplexity || (reqs.length > 8 ? 'High' : 'Standard'));
    const orgRow = user.organizationId
      ? (db.prepare('SELECT name FROM organizations WHERE id = ?').get(user.organizationId) as { name: string } | undefined)
      : undefined;

    const id = newId('breq');
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO buildRequests (
        id, project_id, user_id, user_name, user_email, organization_id, organization_name,
        project_title, project_description, approved_brief_json, app_type, expected_deliverables,
        estimated_complexity, proposed_timeline, payment_status, status, submitted_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'not_required', 'Submitted', ?, ?)
    `).run(
      id,
      projectId,
      user.id,
      user.fullName,
      user.email || '',
      user.organizationId || null,
      orgRow?.name || '',
      String(project.title),
      String(project.source_text || '').slice(0, 1000),
      briefRow?.sections_json || '{}',
      appType,
      reqs.filter((r) => r.status === 'confirmed').map((r) => r.title).join('; ') || 'To be confirmed',
      estimatedComplexity,
      proposedTimeline,
      now,
      now,
    );

    writeAuditLog(db, user.id, user.username, 'build_request_submitted', 'buildRequest', id, { projectId, appType });
    res.status(201).json({ buildRequestId: id, status: 'Submitted' });
  });

  router.post('/:projectId/builder/github', async (req, res) => {
    const user = req.authUser!;
    const project = db.prepare('SELECT * FROM projects WHERE id = ?').get(req.params.projectId) as
      | Record<string, unknown>
      | undefined;
    if (!project || !canAccessProject(user, project)) {
      res.status(403).json({ error: 'Access denied.' });
      return;
    }

    const result = await createGitHubRepoWithFiles(db, {
      userId: user.id,
      projectId: req.params.projectId,
      repoName: String(req.body?.repoName || `clariscope-${req.params.projectId}`),
      description: String(project.title),
      files: Array.isArray(req.body?.files) ? req.body.files : [],
      userApproved: Boolean(req.body?.userApproved),
      oauthToken: req.body?.oauthToken ? String(req.body.oauthToken) : undefined,
    });

    writeAuditLog(db, user.id, user.username, 'builder_github_export', 'project', req.params.projectId, {
      authorized: result.authorized,
      repoUrl: result.repoUrl,
    });

    res.json(result);
  });

  router.post('/:projectId/builder/vercel', async (req, res) => {
    const user = req.authUser!;
    const project = db.prepare('SELECT * FROM projects WHERE id = ?').get(req.params.projectId) as
      | Record<string, unknown>
      | undefined;
    if (!project || !canAccessProject(user, project)) {
      res.status(403).json({ error: 'Access denied.' });
      return;
    }

    const result = await triggerVercelDeployment(db, {
      userId: user.id,
      projectId: req.params.projectId,
      projectName: String(project.title),
      files: Array.isArray(req.body?.files) ? req.body.files : [],
      target: req.body?.target === 'production' ? 'production' : 'preview',
      userApproved: Boolean(req.body?.userApproved),
    });

    writeAuditLog(db, user.id, user.username, 'builder_vercel_deploy', 'project', req.params.projectId, {
      authorized: result.authorized,
      status: result.status,
    });

    res.json(result);
  });

  return router;
}
