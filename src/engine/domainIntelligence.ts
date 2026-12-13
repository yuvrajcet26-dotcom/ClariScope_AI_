import type { IndustrySuggestion, Item, ProjectType, QuestionTier, RequirementCategory } from '../types/brief';

export type AppDomain =
  | 'medical'
  | 'engineering'
  | 'ecommerce'
  | 'education'
  | 'finance'
  | 'booking'
  | 'general';

export interface DomainProfile {
  domain: AppDomain;
  displayName: string;
  summary: string;
}

export interface DomainQuestionSeed {
  id: string;
  itemId: string;
  category: RequirementCategory;
  tier: QuestionTier;
  prompt: string;
  helperText: string;
  mode: 'single' | 'multi';
  options: string[];
}

export function detectApplicationDomain(text: string, urlContext?: string): DomainProfile {
  const combined = `${text} ${urlContext || ''}`.toLowerCase();

  const scores: Array<{ domain: AppDomain; displayName: string; summary: string; score: number }> = [
    {
      domain: 'medical',
      displayName: 'Healthcare & Medical',
      summary: 'Patient care, clinic workflows, health privacy, and clinical appointments',
      score: (combined.match(/\b(?:medical|clinic|hospital|patient|doctor|nurse|pharmacy|prescription|telehealth|ehr|emr|healthcare|diagnostic|pathology|dental|cardiology|medicine|health\s*care|appointment\s+with\s+doctor)\b/g) || []).length,
    },
    {
      domain: 'engineering',
      displayName: 'Engineering & Technical',
      summary: 'Technical specs, unit standards, CAD/telemetry data, and engineer sign-off',
      score: (combined.match(/\b(?:engineering|engineer|mechanical|civil|electrical|cad|cam|simulation|circuit|pcb|iot|sensor|telemetry|blueprint|structural|manufacturing|bom|tolerance|cnc|robotics|industrial|lab\s*test)\b/g) || []).length,
    },
    {
      domain: 'education',
      displayName: 'Education & Learning',
      summary: 'Student/teacher roles, course modules, assessments, and progress tracking',
      score: (combined.match(/\b(?:education|school|college|student|teacher|course|coaching|institute|lms|quiz|exam|assignment|classroom|tuition|curriculum|academy)\b/g) || []).length,
    },
    {
      domain: 'finance',
      displayName: 'Finance & Billing',
      summary: 'Ledgers, tax compliance, approvals, and financial audit exports',
      score: (combined.match(/\b(?:finance|accounting|invoice|ledger|expense|gst|tax|payroll|loan|investment|banking|reconciliation)\b/g) || []).length,
    },
    {
      domain: 'ecommerce',
      displayName: 'E-Commerce & Retail',
      summary: 'Product catalog, inventory stock, shipping zones, and checkout payments',
      score: (combined.match(/\b(?:e-?commerce|storefront|shopping\s+cart|product\s+listings?|product\s+catalog|sku|inventory|warehouse|clothing\s+brand|retail|merchandise|online\s+ordering)\b/g) || []).length,
    },
    {
      domain: 'booking',
      displayName: 'Booking & Service Scheduling',
      summary: 'Time slots, staff/venue availability, reminders, and rescheduling policy',
      score: (combined.match(/\b(?:salon|restaurant|hotel|travel|fitness|gym|bakery|studio|reservation)\b/g) || []).length,
    },
  ];

  scores.sort((a, b) => b.score - a.score);
  const top = scores[0];
  if (!top || top.score === 0) {
    return {
      domain: 'general',
      displayName: 'General Software / Web App',
      summary: 'Core features, pages, timeline, budget, and launch milestones',
    };
  }
  return {
    domain: top.domain,
    displayName: top.displayName,
    summary: top.summary,
  };
}

export function buildDomainMissingItems(
  domain: AppDomain,
  combinedText: string,
): Item[] {
  const lower = combinedText.toLowerCase();
  const missing: Item[] = [];

  if (domain === 'medical') {
    if (!/\b(?:emr|ehr|prescription|lab\s+report|telehealth|video\s+consult|patient\s+portal)\b/.test(lower)) {
      missing.push({
        id: 'missing-domain-medical-workflow',
        kind: 'decision',
        category: 'features',
        label: 'Clinical & patient modules: To be confirmed',
        status: 'missing',
        quote: null,
        start: null,
        end: null,
        source: 'request',
        priority: 'must_ask_first',
        needsClarification: true,
        reason: 'Medical apps need clear patient journeys — such as doctor booking, digital prescriptions, lab reports, or video visits.',
        options: [
          'Doctor appointment booking',
          'Patient records & digital prescriptions',
          'Lab reports & diagnostic uploads',
          'Telehealth video consultation',
          'Not decided yet',
        ],
      });
    }
    if (!/\b(?:hipaa|dpdp|consent|role\s*access|doctor\s*only|encrypted)\b/.test(lower)) {
      missing.push({
        id: 'missing-domain-medical-privacy',
        kind: 'decision',
        category: 'technical',
        label: 'Patient data privacy & doctor access rules: To be confirmed',
        status: 'missing',
        quote: null,
        start: null,
        end: null,
        source: 'request',
        priority: 'must_ask_first',
        needsClarification: true,
        reason: 'Clarify who is allowed to view patient medical records and whether patient consent/HIPAA/DPDP compliance is needed.',
        options: [
          'Doctors & clinic staff view records; patients view own reports',
          'Strict HIPAA / DPDP consent & audit log required',
          'Clinic reception booking only (no sensitive medical records)',
          'Not decided yet',
        ],
      });
    }
  }

  if (domain === 'engineering') {
    if (!/\b(?:si\s+unit|imperial|cad|step|stl|dxf|mqtt|csv|formula|tolerance)\b/.test(lower)) {
      missing.push({
        id: 'missing-domain-eng-specs',
        kind: 'decision',
        category: 'technical',
        label: 'Engineering units, file formats & telemetry inputs: To be confirmed',
        status: 'missing',
        quote: null,
        start: null,
        end: null,
        source: 'request',
        priority: 'must_ask_first',
        needsClarification: true,
        reason: 'Specify measurement units (SI / Imperial), tolerances, CAD formats (STEP/STL/DXF), or sensor/telemetry protocols.',
        options: [
          'SI / Metric formulas & engineering tolerance checks',
          'CAD / 3D / blueprint uploads (STEP, STL, DXF, PDF)',
          'Live IoT / machine sensor telemetry (MQTT / CSV)',
          'Bill of Materials (BOM) & inventory spec tracking',
          'Not decided yet',
        ],
      });
    }
    if (!/\b(?:sign[- ]?off|revision|export\s+pdf|bom\s+csv|approval\s+workflow)\b/.test(lower)) {
      missing.push({
        id: 'missing-domain-eng-review',
        kind: 'decision',
        category: 'responsibilities',
        label: 'Engineer sign-off & technical report exports: To be confirmed',
        status: 'missing',
        quote: null,
        start: null,
        end: null,
        source: 'request',
        priority: 'ask_this_week',
        needsClarification: true,
        reason: 'Engineering tools need defined reviewer sign-off stages and export formats (PDF datasheets, BOM CSVs, revision logs).',
        options: [
          'Peer engineer review & approval sign-off',
          'Export PDF spec sheets & CSV tables',
          'Versioned revisions & change audit log',
          'Not decided yet',
        ],
      });
    }
  }

  if (domain === 'education') {
    if (!/\b(?:quiz|grade|attendance|certificate|enrollment|parent)\b/.test(lower)) {
      missing.push({
        id: 'missing-domain-edu-roles',
        kind: 'decision',
        category: 'features',
        label: 'Student, teacher & assessment tools: To be confirmed',
        status: 'missing',
        quote: null,
        start: null,
        end: null,
        source: 'request',
        priority: 'ask_this_week',
        needsClarification: true,
        reason: 'Clarify whether you need student enrollments, batch schedules, quiz grading, attendance, or certificates.',
        options: [
          'Course lessons & batch timetables',
          'Assignments, quizzes & automated grading',
          'Attendance & fee status tracking',
          'Student + Teacher + Parent logins',
          'Not decided yet',
        ],
      });
    }
  }

  if (domain === 'finance') {
    if (!/\b(?:gst|vat|tax|tally|reconcile|audit\s+trail|multi-?currency)\b/.test(lower)) {
      missing.push({
        id: 'missing-domain-fin-audit',
        kind: 'decision',
        category: 'technical',
        label: 'Tax calculation, approvals & accounting exports: To be confirmed',
        status: 'missing',
        quote: null,
        start: null,
        end: null,
        source: 'request',
        priority: 'must_ask_first',
        needsClarification: true,
        reason: 'Specify tax rules (GST/VAT), expense approval limits, and accounting export formats.',
        options: [
          'Automated GST / tax invoice calculation',
          'Manager approval before payout / reimbursement',
          'Export to CSV / Excel / PDF statements',
          'Not decided yet',
        ],
      });
    }
  }

  return missing;
}

export function buildDomainQuestions(domain: AppDomain, missingItems: Item[]): DomainQuestionSeed[] {
  const missingIds = new Set(missingItems.map((m) => m.id));
  const out: DomainQuestionSeed[] = [];

  if (domain === 'medical') {
    if (missingIds.has('missing-domain-medical-workflow')) {
      out.push({
        id: 'dq-domain-med-workflow',
        itemId: 'missing-domain-medical-workflow',
        category: 'features',
        tier: 'must_ask_first',
        prompt: 'Which healthcare workflows do doctors and patients need most?',
        helperText: 'Tailored for your Medical / Healthcare project — only checked options become requirements.',
        mode: 'multi',
        options: [
          'Doctor appointment booking',
          'Patient records & digital prescriptions',
          'Lab reports & diagnostic uploads',
          'Telehealth video consultation',
          'Not decided yet',
        ],
      });
    }
    if (missingIds.has('missing-domain-medical-privacy')) {
      out.push({
        id: 'dq-domain-med-privacy',
        itemId: 'missing-domain-medical-privacy',
        category: 'technical',
        tier: 'must_ask_first',
        prompt: 'Who is authorized to view sensitive patient records & health reports?',
        helperText: 'Essential healthcare privacy decision before development starts.',
        mode: 'single',
        options: [
          'Doctors & clinic staff view records; patients view own reports',
          'Strict HIPAA / DPDP consent & audit log required',
          'Clinic reception booking only (no sensitive medical records)',
          'Not decided yet',
        ],
      });
    }
  }

  if (domain === 'engineering') {
    if (missingIds.has('missing-domain-eng-specs')) {
      out.push({
        id: 'dq-domain-eng-specs',
        itemId: 'missing-domain-eng-specs',
        category: 'technical',
        tier: 'must_ask_first',
        prompt: 'Which engineering inputs, unit systems, or CAD/sensor data formats are needed?',
        helperText: 'Tailored for your Engineering / Technical application.',
        mode: 'multi',
        options: [
          'SI / Metric formulas & engineering tolerance checks',
          'CAD / 3D / blueprint uploads (STEP, STL, DXF, PDF)',
          'Live IoT / machine sensor telemetry (MQTT / CSV)',
          'Bill of Materials (BOM) & inventory spec tracking',
          'Not decided yet',
        ],
      });
    }
    if (missingIds.has('missing-domain-eng-review')) {
      out.push({
        id: 'dq-domain-eng-review',
        itemId: 'missing-domain-eng-review',
        category: 'responsibilities',
        tier: 'ask_this_week',
        prompt: 'What engineer sign-off workflow and technical report exports are required?',
        helperText: 'Defines review gates and export deliverables clearly.',
        mode: 'multi',
        options: [
          'Peer engineer review & approval sign-off',
          'Export PDF spec sheets & CSV tables',
          'Versioned revisions & change audit log',
          'Not decided yet',
        ],
      });
    }
  }

  if (domain === 'education' && missingIds.has('missing-domain-edu-roles')) {
    out.push({
      id: 'dq-domain-edu-roles',
      itemId: 'missing-domain-edu-roles',
      category: 'features',
      tier: 'ask_this_week',
      prompt: 'Which classroom, enrollment, or assessment tools should students and teachers get?',
      helperText: 'Tailored for your Education & Learning platform.',
      mode: 'multi',
      options: [
        'Course lessons & batch timetables',
        'Assignments, quizzes & automated grading',
        'Attendance & fee status tracking',
        'Student + Teacher + Parent logins',
        'Not decided yet',
      ],
    });
  }

  if (domain === 'finance' && missingIds.has('missing-domain-fin-audit')) {
    out.push({
      id: 'dq-domain-fin-audit',
      itemId: 'missing-domain-fin-audit',
      category: 'technical',
      tier: 'must_ask_first',
      prompt: 'Which tax rules, multi-step approvals, and financial export formats apply?',
      helperText: 'Tailored for Finance & Billing accuracy.',
      mode: 'multi',
      options: [
        'Automated GST / tax invoice calculation',
        'Manager approval before payout / reimbursement',
        'Export to CSV / Excel / PDF statements',
        'Not decided yet',
      ],
    });
  }

  return out;
}

export function buildDomainSuggestions(domain: AppDomain, projectType: ProjectType): IndustrySuggestion[] {
  const list: IndustrySuggestion[] = [];
  if (domain === 'medical') {
    list.push(
      {
        id: 'sug-med-privacy',
        category: 'technical',
        title: 'Encrypt patient attachments & record explicit consent before storing health records',
        rationale: 'Recommended healthcare privacy practice (confirm if clinical records are stored).',
      },
      {
        id: 'sug-med-disclaimer',
        category: 'definition_of_done',
        title: 'Add clear "Not for medical emergencies" banner on booking/triage screens',
        rationale: 'Standard patient safety practice for clinic & telehealth apps.',
      },
    );
  } else if (domain === 'engineering') {
    list.push(
      {
        id: 'sug-eng-validation',
        category: 'technical',
        title: 'Lock unit validation (mm/cm/m, kg/lb) & calculation precision checks on every input',
        rationale: 'Prevents dangerous unit-conversion bugs in engineering calculators and CAD workflows.',
      },
      {
        id: 'sug-eng-audit',
        category: 'responsibilities',
        title: 'Keep immutable version snapshots whenever tolerances or BOM specs change',
        rationale: 'Standard engineering traceability & QA practice.',
      },
    );
  } else if (domain === 'education') {
    list.push({
      id: 'sug-edu-notif',
      category: 'features',
      title: 'Automated assignment deadline & fee-due email reminders',
      rationale: 'Helps institutes improve student completion and on-time renewals.',
    });
  } else if (domain === 'finance') {
    list.push({
      id: 'sug-fin-ledger',
      category: 'technical',
      title: 'Server-side immutable transaction log & receipt numbering',
      rationale: 'Prevents duplicate charges and simplifies tax audit reconciliation.',
    });
  }
  if (projectType === 'mobile_app') {
    list.push({
      id: 'sug-mobile-offline',
      category: 'technical',
      title: 'Graceful offline banner & draft saving on slow mobile networks',
      rationale: 'Essential mobile usability safeguard.',
    });
  }
  return list;
}
