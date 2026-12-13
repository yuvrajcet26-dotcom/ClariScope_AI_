import type { DatabaseSync } from 'node:sqlite';
import { newId } from '../security/crypto.js';

export interface ServerVerifiedQuote {
  quote: string;
  start: number;
  end: number;
}

function buildNormalizedMap(sourceText: string) {
  const chars: string[] = [];
  const toOrigStart: number[] = [];
  const toOrigEnd: number[] = [];

  for (let i = 0; i < sourceText.length; i += 1) {
    const ch = sourceText[i];
    if (/\s/.test(ch)) {
      if (chars.length === 0) continue;
      if (chars[chars.length - 1] === ' ') {
        toOrigEnd[toOrigEnd.length - 1] = i + 1;
      } else {
        chars.push(' ');
        toOrigStart.push(i);
        toOrigEnd.push(i + 1);
      }
    } else {
      chars.push(ch.toLowerCase());
      toOrigStart.push(i);
      toOrigEnd.push(i + 1);
    }
  }

  if (chars.length > 0 && chars[chars.length - 1] === ' ') {
    chars.pop();
    toOrigStart.pop();
    toOrigEnd.pop();
  }

  return { normalized: chars.join(''), toOrigStart, toOrigEnd };
}

export function verifyExactQuote(
  evidenceContent: string,
  candidateQuote: string | null | undefined,
  preferredStart?: number | null,
): ServerVerifiedQuote | null {
  if (!evidenceContent || !candidateQuote) return null;
  const normQuery = candidateQuote.trim().replace(/\s+/g, ' ').toLowerCase();
  if (!normQuery) return null;

  const map = buildNormalizedMap(evidenceContent);
  if (!map.normalized) return null;

  const matches: number[] = [];
  let from = 0;
  while (from <= map.normalized.length - normQuery.length) {
    const idx = map.normalized.indexOf(normQuery, from);
    if (idx === -1) break;
    matches.push(idx);
    from = idx + 1;
  }
  if (matches.length === 0) return null;

  let chosen = matches[0];
  if (typeof preferredStart === 'number' && matches.length > 1) {
    let bestDist = Infinity;
    for (const m of matches) {
      const d = Math.abs(map.toOrigStart[m] - preferredStart);
      if (d < bestDist) {
        bestDist = d;
        chosen = m;
      }
    }
  }

  const start = map.toOrigStart[chosen];
  const end = map.toOrigEnd[chosen + normQuery.length - 1];
  if (start < 0 || end <= start || end > evidenceContent.length) return null;

  return {
    quote: evidenceContent.slice(start, end),
    start,
    end,
  };
}

export function recordQuoteVerification(
  db: DatabaseSync,
  params: {
    projectId: string;
    requirementId: string;
    evidenceSourceId: string;
    evidenceContent: string;
    candidateQuote: string;
    preferredStart?: number | null;
  },
): { verified: boolean; result: ServerVerifiedQuote | null; rejectionReason: string | null } {
  const verified = verifyExactQuote(
    params.evidenceContent,
    params.candidateQuote,
    params.preferredStart,
  );

  const rejectionReason = verified
    ? null
    : 'Candidate quotation was not found as an exact substring in the specified evidence source.';

  db.prepare(`
    INSERT INTO quoteVerifications (
      id, project_id, requirement_id, evidence_source_id, quote,
      start_offset, end_offset, verified, rejection_reason, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    newId('qv'),
    params.projectId,
    params.requirementId,
    params.evidenceSourceId,
    verified ? verified.quote : params.candidateQuote,
    verified ? verified.start : -1,
    verified ? verified.end : -1,
    verified ? 1 : 0,
    rejectionReason,
    new Date().toISOString(),
  );

  return {
    verified: Boolean(verified),
    result: verified,
    rejectionReason,
  };
}

// Re-sync 13-section Project Brief, Checklist, and Client Questions from database requirements
export function syncProjectDerivedArtifacts(
  db: DatabaseSync,
  projectId: string,
  updatedBy: string,
): void {
  const reqs = db
    .prepare('SELECT * FROM requirements WHERE project_id = ? ORDER BY created_at ASC')
    .all(projectId) as Array<Record<string, unknown>>;

  const confirmed = reqs.filter((r) => r.status === 'confirmed');
  const unresolved = reqs.filter((r) => r.status !== 'confirmed');

  const joinCat = (cats: string[]) => {
    const matched = confirmed.filter((r) => cats.includes(String(r.category)));
    if (matched.length === 0) return 'To be confirmed';
    return matched
      .map((m) =>
        m.quote
          ? `${m.title} [${String(m.evidence_source_type).replace(/_/g, ' ')}: "${m.quote}"]`
          : String(m.title),
      )
      .join('\n');
  };

  const sections = {
    projectOverview:
      confirmed.length > 0
        ? `Scope backed by ${confirmed.length} Quote-Locked requirement(s); ${unresolved.length} item(s) still require confirmation.`
        : 'To be confirmed',
    problemStatement: joinCat(['project_objective', 'deliverables']),
    businessObjectives: joinCat(['project_objective', 'deliverables']),
    targetUsers: joinCat(['target_audience']),
    scope: joinCat(['pages_screens', 'deliverables']),
    functionalRequirements: joinCat(['features']),
    nonFunctionalRequirements: joinCat(['technical', 'design_style']),
    userWorkflows: joinCat(['features', 'pages_screens']),
    technicalRequirements: joinCat(['technical', 'hosting_deployment']),
    integrations: joinCat(['technical']),
    constraints: joinCat(['budget', 'timeline', 'technical']),
    acceptanceCriteria: joinCat(['definition_of_done']),
    openQuestionsAndAssumptions:
      unresolved.length === 0
        ? 'None — all tracked requirements are Quote-Locked and confirmed.'
        : unresolved
            .map((u) =>
              u.quote
                ? `• [Unclear: "${u.quote}"] ${u.reason}`
                : `• [Missing] ${u.title}`,
            )
            .join('\n'),
  };

  const now = new Date().toISOString();
  const existingBrief = db
    .prepare('SELECT id, version, ai_suggestions_json FROM projectBriefs WHERE project_id = ?')
    .get(projectId) as { id: string; version: number; ai_suggestions_json: string } | undefined;

  if (existingBrief) {
    db.prepare(`
      UPDATE projectBriefs
      SET sections_json = ?, version = ?, updated_by = ?, updated_at = ?
      WHERE project_id = ?
    `).run(JSON.stringify(sections), existingBrief.version + 1, updatedBy, now, projectId);
  } else {
    db.prepare(`
      INSERT INTO projectBriefs (id, project_id, sections_json, ai_suggestions_json, version, updated_by, updated_at)
      VALUES (?, ?, ?, '[]', 1, ?, ?)
    `).run(newId('brf'), projectId, JSON.stringify(sections), updatedBy, now);
  }

  const checklistItems = reqs.map((r) => ({
    id: `chk_${String(r.id)}`,
    requirementId: String(r.id),
    checked: r.status === 'confirmed',
    status: String(r.status),
    text:
      r.status === 'confirmed'
        ? `${r.title} (Quote: "${r.quote ?? ''}")`
        : `${r.title} — To be confirmed`,
  }));

  db.prepare(`
    INSERT INTO projectChecklists (id, project_id, items_json, updated_at)
    VALUES (?, ?, ?, ?)
    ON CONFLICT(project_id) DO UPDATE SET items_json = excluded.items_json, updated_at = excluded.updated_at
  `).run(newId('chklist'), projectId, JSON.stringify(checklistItems), now);

  db.prepare('DELETE FROM clientQuestions WHERE project_id = ?').run(projectId);
  const insertQ = db.prepare(`
    INSERT INTO clientQuestions (id, project_id, requirement_id, tier, question, reason, status, created_at)
    VALUES (?, ?, ?, ?, ?, ?, 'open', ?)
  `);
  for (const u of unresolved) {
    insertQ.run(
      newId('cq'),
      projectId,
      String(u.id),
      String(u.priority || 'ask_this_week'),
      u.quote
        ? `Could you clarify what "${u.quote}" means for "${u.title}"?`
        : `Could you confirm: ${String(u.title).replace(/:\s*To be confirmed$/i, '')}?`,
      String(u.reason || 'Unconfirmed requirement'),
      now,
    );
  }
}
