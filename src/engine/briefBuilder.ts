import type { Item, ProjectType, RequirementCategory } from '../types/brief';

export interface BriefDraft {
  deliverables: string;
  features: string;
  timeline: string;
  budgetAndConstraints: string;
  responsibilities: string;
  pagesAndScope: string;
  definitionOfDone: string;
}

export interface FullProjectBrief {
  overview: string;
  objective: string;
  targetAudience: string;
  deliverables: string;
  pagesAndScreens: string;
  functionalRequirements: string;
  designRequirements: string;
  timelineAndMilestones: string;
  budgetAndConstraints: string;
  contentAndAssets: string;
  technicalRequirements: string;
  definitionOfDone: string;
  unresolvedDecisions: string;
}

export const FULL_BRIEF_SECTION_META: Array<{
  key: keyof FullProjectBrief;
  number: number;
  label: string;
  rows: number;
}> = [
  { key: 'overview', number: 1, label: 'Project overview', rows: 2 },
  { key: 'objective', number: 2, label: 'Project objective', rows: 2 },
  { key: 'targetAudience', number: 3, label: 'Target audience', rows: 1 },
  { key: 'deliverables', number: 4, label: 'Deliverables', rows: 2 },
  { key: 'pagesAndScreens', number: 5, label: 'Pages / screens', rows: 1 },
  { key: 'functionalRequirements', number: 6, label: 'Functional requirements', rows: 2 },
  { key: 'designRequirements', number: 7, label: 'Design requirements', rows: 2 },
  { key: 'timelineAndMilestones', number: 8, label: 'Timeline and milestones', rows: 1 },
  { key: 'budgetAndConstraints', number: 9, label: 'Budget and constraints', rows: 2 },
  { key: 'contentAndAssets', number: 10, label: 'Content and asset responsibilities', rows: 2 },
  { key: 'technicalRequirements', number: 11, label: 'Technical requirements', rows: 2 },
  { key: 'definitionOfDone', number: 12, label: 'Definition of done', rows: 2 },
  { key: 'unresolvedDecisions', number: 13, label: 'Unresolved decisions', rows: 3 },
];

export const BRIEF_FIELD_META: Array<{ key: keyof BriefDraft; label: string; rows?: number }> = [
  { key: 'deliverables', label: 'Confirmed Deliverable(s)', rows: 2 },
  { key: 'features', label: 'Confirmed Features', rows: 2 },
  { key: 'timeline', label: 'Timeline / Deadline', rows: 1 },
  { key: 'budgetAndConstraints', label: 'Budget & Constraints', rows: 2 },
  { key: 'responsibilities', label: 'Responsibilities', rows: 2 },
  { key: 'pagesAndScope', label: 'Pages / Screens', rows: 1 },
  { key: 'definitionOfDone', label: 'Definition of Done', rows: 1 },
];

function formatSourceTag(source: Item['source']): string {
  if (source === 'clarification' || source === 'answered') return 'Clarification';
  if (source === 'client_reply') return 'Client reply';
  return 'Original request';
}

function formatConfirmedLines(items: Item[], filterFn: (item: Item) => boolean): string {
  const matched = items.filter((item) => item.status === 'confirmed' && filterFn(item));
  if (matched.length === 0) return 'To be confirmed';
  return matched
    .map((m) =>
      m.quote
        ? `${m.label} [${formatSourceTag(m.source)}: "${m.quote}"]`
        : `${m.label} [${formatSourceTag(m.source)}]`,
    )
    .join('\n');
}

export function buildFullProjectBrief(
  items: Item[],
  projectType: ProjectType = 'website',
): FullProjectBrief {
  const byCategory = (cat: RequirementCategory) => (item: Item) => item.category === cat;

  const deliverables = formatConfirmedLines(
    items,
    (item) => item.kind === 'deliverable' || item.category === 'deliverables',
  );
  const targetAudience = formatConfirmedLines(items, byCategory('target_audience'));
  const pagesAndScreens = formatConfirmedLines(items, byCategory('pages_screens'));
  const functionalRequirements = formatConfirmedLines(
    items,
    (item) => item.kind === 'feature' || item.category === 'features',
  );
  const designRequirements = formatConfirmedLines(items, byCategory('design_style'));
  const timelineAndMilestones = formatConfirmedLines(
    items,
    (item) => item.kind === 'date' || item.category === 'timeline',
  );
  const budgetAndConstraints = formatConfirmedLines(
    items,
    (item) => item.category === 'budget',
  );
  const contentAndAssets = formatConfirmedLines(
    items,
    (item) => item.category === 'content_assets' || item.kind === 'responsibility',
  );
  const technicalRequirements = formatConfirmedLines(
    items,
    (item) => item.category === 'technical' || item.category === 'hosting_deployment',
  );
  const definitionOfDone = formatConfirmedLines(items, byCategory('definition_of_done'));

  const confirmedCount = items.filter((i) => i.status === 'confirmed').length;
  const unresolvedItems = items.filter((i) => i.status !== 'confirmed');

  const typeLabel =
    projectType === 'mobile_app'
      ? 'Mobile App'
      : projectType === 'website'
        ? 'Website'
        : 'Digital Project';

  const overview =
    confirmedCount > 0
      ? `${typeLabel} scope built from ${confirmedCount} Quote-Locked requirement(s). ${unresolvedItems.length} decision(s) still require confirmation.`
      : 'To be confirmed';

  const objective =
    deliverables !== 'To be confirmed'
      ? deliverables
      : formatConfirmedLines(items, byCategory('project_objective'));

  const unresolvedDecisions =
    unresolvedItems.length === 0
      ? 'None — all tracked decisions are confirmed.'
      : unresolvedItems
          .map((item) =>
            item.quote
              ? `• [Unclear: "${item.quote}"] ${item.reason}`
              : `• [Missing] ${item.label}`,
          )
          .join('\n');

  return {
    overview,
    objective,
    targetAudience,
    deliverables,
    pagesAndScreens,
    functionalRequirements,
    designRequirements,
    timelineAndMilestones,
    budgetAndConstraints,
    contentAndAssets,
    technicalRequirements,
    definitionOfDone,
    unresolvedDecisions,
  };
}

export function formatFullBriefText(brief: FullProjectBrief): string {
  return [
    'BRIEFREADY — EVIDENCE-BACKED PROJECT BRIEF',
    '==========================================',
    ...FULL_BRIEF_SECTION_META.map(
      (sec) => `${sec.number}. ${sec.label}\n${brief[sec.key]}`,
    ),
  ].join('\n\n');
}

export function formatFullBriefMarkdown(brief: FullProjectBrief): string {
  return [
    '# Project Brief — BriefReady',
    '> Generated with Quote Lock ("Nothing Without a Quote.")',
    ...FULL_BRIEF_SECTION_META.map(
      (sec) => `## ${sec.number}. ${sec.label}\n\n${brief[sec.key]}`,
    ),
  ].join('\n\n');
}

export function buildBriefDraft(items: Item[]): BriefDraft {
  const confirmed = items.filter((item) => item.status === 'confirmed');

  const joinByKind = (kind: Item['kind'], category?: RequirementCategory) => {
    const matched = confirmed.filter((item) =>
      category ? item.category === category || item.kind === kind : item.kind === kind,
    );
    if (matched.length === 0) return 'To be confirmed';
    return matched.map((m) => (m.quote ? `${m.label} ("${m.quote}")` : m.label)).join('\n');
  };

  const pages = confirmed.filter((i) => i.category === 'pages_screens');
  const dod = confirmed.filter((i) => i.category === 'definition_of_done');

  return {
    deliverables: joinByKind('deliverable', 'deliverables'),
    features: joinByKind('feature', 'features'),
    timeline: joinByKind('date', 'timeline'),
    budgetAndConstraints: joinByKind('constraint', 'budget'),
    responsibilities: joinByKind('responsibility', 'content_assets'),
    pagesAndScope:
      pages.length > 0
        ? pages.map((p) => (p.quote ? `${p.label} ("${p.quote}")` : p.label)).join('\n')
        : 'To be confirmed',
    definitionOfDone:
      dod.length > 0
        ? dod.map((d) => (d.quote ? `${d.label} ("${d.quote}")` : d.label)).join('\n')
        : 'To be confirmed',
  };
}

export function formatBriefText(draft: BriefDraft): string {
  return [
    'PROJECT BRIEF (BriefReady)',
    '===========================',
    ...BRIEF_FIELD_META.map((field) => `${field.label}:\n${draft[field.key]}`),
  ].join('\n\n');
}

export interface ChecklistRow {
  id: string;
  checked: boolean;
  text: string;
  sourceLabel?: string;
}

export function buildChecklistRows(items: Item[]): ChecklistRow[] {
  return items.map((item) => {
    if (item.status === 'confirmed') {
      return {
        id: item.id,
        checked: true,
        sourceLabel: formatSourceTag(item.source),
        text: item.quote
          ? `${item.label} — ${formatSourceTag(item.source)}: "${item.quote}"`
          : item.label,
      };
    }
    if (item.status === 'unclear') {
      return {
        id: item.id,
        checked: false,
        sourceLabel: 'Unclear wording',
        text: `${item.label} — Clarify before build (To be confirmed)`,
      };
    }
    return {
      id: item.id,
      checked: false,
      sourceLabel: 'Missing decision',
      text: item.label.includes('To be confirmed') ? item.label : `${item.label}: To be confirmed`,
    };
  });
}

export function buildDeliverablesChecklist(items: Item[]): ChecklistRow[] {
  const rows: ChecklistRow[] = [];
  const confirmed = items.filter((i) => i.status === 'confirmed');
  const unresolved = items.filter((i) => i.status !== 'confirmed');

  for (const item of confirmed) {
    if (item.category === 'deliverables' || item.kind === 'deliverable') {
      rows.push({
        id: `deliv-${item.id}`,
        checked: false,
        sourceLabel: formatSourceTag(item.source),
        text: `Deliver core scope: ${item.label} (Evidence: "${item.quote}")`,
      });
    } else if (item.category === 'pages_screens') {
      rows.push({
        id: `pages-${item.id}`,
        checked: false,
        sourceLabel: formatSourceTag(item.source),
        text: `Design & build page structure: ${item.quote}`,
      });
    } else if (item.kind === 'feature' || item.category === 'features') {
      rows.push({
        id: `feat-${item.id}`,
        checked: false,
        sourceLabel: formatSourceTag(item.source),
        text: `Implement & test feature: ${item.label} ("${item.quote}")`,
      });
    } else if (item.category === 'design_style') {
      rows.push({
        id: `style-${item.id}`,
        checked: false,
        sourceLabel: formatSourceTag(item.source),
        text: `Apply agreed visual style: ${item.quote}`,
      });
    } else if (item.category === 'timeline') {
      rows.push({
        id: `time-${item.id}`,
        checked: false,
        sourceLabel: formatSourceTag(item.source),
        text: `Verify launch milestone against deadline: ${item.quote}`,
      });
    } else if (item.category === 'content_assets' || item.kind === 'responsibility') {
      rows.push({
        id: `content-${item.id}`,
        checked: false,
        sourceLabel: formatSourceTag(item.source),
        text: `Complete asset handoff: ${item.quote}`,
      });
    } else if (item.category === 'definition_of_done') {
      rows.push({
        id: `dod-${item.id}`,
        checked: false,
        sourceLabel: formatSourceTag(item.source),
        text: `Sign-off criterion: ${item.quote}`,
      });
    }
  }

  for (const item of unresolved) {
    rows.push({
      id: `gate-${item.id}`,
      checked: false,
      sourceLabel: item.status === 'unclear' ? 'Needs clarification' : 'Decision needed',
      text: item.quote
        ? `Clarify "${item.quote}" before build starts (To be confirmed)`
        : `Resolve ${item.label}`,
    });
  }

  return rows;
}

export function formatChecklistText(rows: ChecklistRow[]): string {
  return [
    'DELIVERABLES & VERIFICATION CHECKLIST (BriefReady)',
    '=================================================',
    ...rows.map((row) => `[${row.checked ? 'x' : ' '}] ${row.text}`),
  ].join('\n');
}
