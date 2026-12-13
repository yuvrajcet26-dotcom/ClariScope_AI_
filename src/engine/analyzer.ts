import { detectApplicationDomain } from './domainIntelligence';
import { extractConfirmedItems } from './extract';
import { buildIndustrySuggestions, detectMissingDecisions, detectProjectType } from './missing';
import { applyQuoteLock } from './quoteLock';
import { detectVagueTerms } from './vague';
import type {
  AnalysisNotice,
  AnalysisResult,
  Analyzer,
  ClientQuestion,
  Item,
  QuestionTier,
} from '../types/brief';

function buildQuestionsFromItems(items: Item[]): ClientQuestion[] {
  const questions: ClientQuestion[] = [];
  let seq = 1;

  for (const item of items) {
    if (item.status === 'confirmed') continue;

    let tier: QuestionTier = 'ask_this_week';
    let question = `Could you clarify: ${item.label.replace(/:\s*To be confirmed$/i, '')}?`;

    if (item.id === 'missing-deadline' || item.id === 'missing-budget' || item.id === 'missing-features') {
      tier = 'must_ask_first';
    } else if (item.id === 'missing-pages' || item.id === 'missing-content-provider' || item.status === 'unclear') {
      if (/\b(?:quickly|asap|urgent|cheap|affordable)\b/i.test(item.quote ?? '')) {
        tier = 'must_ask_first';
      } else {
        tier = 'ask_this_week';
      }
    } else if (item.id === 'missing-dod' || item.id === 'missing-hosting' || item.id === 'missing-audience') {
      tier = 'can_decide_later';
    }

    if (item.status === 'unclear' && item.quote && item.readings) {
      question = `When you mentioned "${item.quote}", did you mean ${item.readings[0].toLowerCase()} or ${item.readings[1].toLowerCase()}?`;
    } else if (item.id === 'missing-pages') {
      question = 'How many pages or screens do you need (for example: 1–3, 4–7, or 8+)?';
    } else if (item.id === 'missing-features') {
      question = 'What should visitors be able to do (e.g., browse info, submit enquiries, book appointments, log in, or pay online)?';
    } else if (item.id === 'missing-content-provider') {
      question = 'Will you provide the text copy, logo, and photos, or would you like us to create them?';
    } else if (item.id === 'missing-deadline') {
      question = 'What target launch date or timeline works best for you?';
    } else if (item.id === 'missing-budget') {
      question = 'What budget range are you aiming for on this project?';
    } else if (item.id === 'missing-dod') {
      question = 'What needs to be in place for you to sign off and consider the project finished?';
    } else if (item.id === 'missing-hosting') {
      question = 'Do you already own a domain and hosting (or developer store account), or should we set that up?';
    } else if (item.id === 'missing-audience') {
      question = 'Who is the main audience or customer group for this project?';
    } else if (item.id === 'missing-domain-medical-workflow') {
      question = 'Which healthcare workflows do patients and doctors need (appointments, records, prescriptions, or telehealth)?';
    } else if (item.id === 'missing-domain-medical-privacy') {
      question = 'Who is permitted to view sensitive health records, and what patient privacy/consent rules apply?';
    } else if (item.id === 'missing-domain-eng-specs') {
      question = 'Which engineering measurement units, formulas, CAD formats (STEP/STL/DXF), or sensor inputs are required?';
    } else if (item.id === 'missing-domain-eng-review') {
      question = 'What engineer sign-off workflow and technical report exports (PDF specs, BOM CSV, logs) do you need?';
    } else if (item.id === 'missing-domain-edu-roles') {
      question = 'Which student/teacher tools (lessons, quizzes, attendance, fee tracking, parent login) are required?';
    } else if (item.id === 'missing-domain-fin-audit') {
      question = 'Which tax rules (GST/VAT), approval workflows, and accounting exports are required?';
    }

    questions.push({
      id: `q-${seq++}`,
      itemId: item.id,
      category: item.category,
      tier,
      question,
      reason: item.reason,
    });
  }

  return questions;
}

export class RuleBasedAnalyzer implements Analyzer {
  analyze(rawText: string, options?: { urlContext?: string }): AnalysisResult {
    const trimmed = rawText.trim();

    if (!trimmed) {
      return {
        sourceText: rawText,
        projectType: 'other',
        items: [],
        suggestions: [],
        questions: [],
        rejectedCount: 0,
        notice: {
          level: 'error',
          message: 'Please paste or type a client request before clicking Analyse.',
        },
      };
    }

    if (trimmed.length < 10 || trimmed.split(/\s+/).length < 2) {
      return {
        sourceText: rawText,
        projectType: 'other',
        items: [],
        suggestions: [],
        questions: [],
        rejectedCount: 0,
        notice: {
          level: 'warning',
          message:
            'This request is too short to extract reliable scope items. Paste at least one full sentence (for example: "Build a modern website quickly.").',
        },
      };
    }

    let notice: AnalysisNotice | null = null;
    if (trimmed.length > 5000) {
      notice = {
        level: 'info',
        message: `Long request (${trimmed.length.toLocaleString()} characters) analysed cleanly in-browser.`,
      };
    }

    const rawConfirmed = extractConfirmedItems(rawText, 'request');
    const rawUnclear = detectVagueTerms(rawText, 'request');
    const quoteLocked = applyQuoteLock(rawText, [...rawConfirmed, ...rawUnclear]);

    const confirmedItems = quoteLocked.accepted.filter((i) => i.status === 'confirmed');
    const unclearItems = quoteLocked.accepted.filter((i) => i.status === 'unclear');

    const projectType = detectProjectType(`${rawText} ${options?.urlContext || ''}`);
    const domainProfile = detectApplicationDomain(rawText, options?.urlContext);
    const missingItems = detectMissingDecisions(
      `${rawText} ${options?.urlContext || ''}`.trim(),
      confirmedItems,
      projectType,
      domainProfile.domain,
    );
    const suggestions = buildIndustrySuggestions(projectType, confirmedItems, domainProfile.domain);

    if (confirmedItems.length === 0 && unclearItems.length === 0) {
      const nonAsciiLetters = (trimmed.match(/[^\x00-\x7F]/g) ?? []).length;
      const isLikelyNonEnglish =
        nonAsciiLetters >= 2 ||
        /\b(?:necesitamos|quiero|página|sitio|bonjour|besoin|nous|wir|brauchen|möchten)\b/i.test(
          trimmed,
        );
      notice = {
        level: 'warning',
        message: isLikelyNonEnglish
          ? 'This text appears to be non-English or uses unrecognized phrasing. Rule extraction currently supports English requests; review the missing-decision checklist below or paste an English translation.'
          : 'No explicit deliverables, features, dates, or vague terms were detected in this wording. Review the missing-decision checklist below or paste more project context.',
      };
    }

    const items = [...confirmedItems, ...unclearItems, ...missingItems];
    const questions = buildQuestionsFromItems(items);

    return {
      sourceText: rawText,
      projectType,
      pathway: 'new_project',
      domain: domainProfile.domain,
      domainLabel: domainProfile.displayName,
      domainSummary: domainProfile.summary,
      items,
      suggestions,
      questions,
      rejectedCount: quoteLocked.rejectedCount,
      notice,
    };
  }
}

export const defaultAnalyzer: Analyzer = new RuleBasedAnalyzer();
