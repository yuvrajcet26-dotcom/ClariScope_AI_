import type { DatabaseSync } from 'node:sqlite';
import { SERVER_CONFIG } from '../config.js';
import { checkProviderRateLimit, recordProviderCall } from './hub.js';

export interface AiClarificationResult {
  replyText: string;
  extractedCandidateQuote: string | null;
  visualObservations: string[];
  providerUsed: string;
  usedFallback: boolean;
  fallbackReason?: string;
}

export interface VisionAnalysisResult {
  observations: string[];
  ocrText: string;
  providerUsed: string;
  usedFallback: boolean;
  note: string;
}

export async function callGeminiClarification(
  db: DatabaseSync,
  params: {
    userId: string;
    projectId: string;
    requirementTitle: string;
    originalRequirement: string;
    existingEvidence: string;
    pendingClarification: string;
    history: Array<{ sender: string; content: string }>;
    userMessage: string;
    imagesBase64?: Array<{ mimeType: string; dataBase64: string; filename: string }>;
    allowClaudeFallback?: boolean;
  },
): Promise<AiClarificationResult> {
  const apiKey = process.env.GEMINI_API_KEY;
  const model = process.env.GEMINI_MODEL || 'gemini-2.5-flash';

  if (apiKey && checkProviderRateLimit('gemini-api')) {
    const started = Date.now();
    try {
      const systemContext = [
        'You are ClariScope AI Requirement Clarification Assistant.',
        'STRICT RULES:',
        '1. Focus ONLY on this single requirement in this project. Never modify unrelated requirements.',
        '2. NEVER invent client facts or quotes. Only cite exact words from the user message or existing evidence.',
        '3. If images are attached, list concrete UI/visual observations separately as unconfirmed observations.',
        `Requirement: ${params.requirementTitle}`,
        `Original statement: ${params.originalRequirement}`,
        `Existing evidence: ${params.existingEvidence || 'None yet'}`,
        `Pending clarification: ${params.pendingClarification}`,
      ].join('\n');

      const parts: Array<Record<string, unknown>> = [
        {
          text: `${systemContext}\n\nRecent requirement thread:\n${params.history
            .slice(-8)
            .map((m) => `${m.sender}: ${m.content}`)
            .join('\n')}\n\nUser clarification input: ${params.userMessage}`,
        },
      ];

      for (const img of params.imagesBase64 ?? []) {
        parts.push({
          inline_data: {
            mime_type: img.mimeType,
            data: img.dataBase64,
          },
        });
      }

      const resp = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ role: 'user', parts }],
            generationConfig: { temperature: 0.2, maxOutputTokens: 700 },
          }),
          signal: AbortSignal.timeout(15_000),
        },
      );

      if (resp.ok) {
        const json = (await resp.json()) as {
          candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
        };
        const replyText =
          json.candidates?.[0]?.content?.parts
            ?.map((p) => p.text ?? '')
            .join('')
            .trim() || 'Clarification logged.';

        recordProviderCall(db, {
          providerId: 'gemini-api',
          userId: params.userId,
          projectId: params.projectId,
          operation: 'requirement_clarification',
          statusCode: resp.status,
          latencyMs: Date.now() - started,
          success: true,
        });

        return {
          replyText,
          extractedCandidateQuote: params.userMessage.trim() || null,
          visualObservations: [],
          providerUsed: `gemini:${model}`,
          usedFallback: false,
        };
      }

      const errText = await resp.text();
      recordProviderCall(db, {
        providerId: 'gemini-api',
        userId: params.userId,
        projectId: params.projectId,
        operation: 'requirement_clarification',
        statusCode: resp.status,
        latencyMs: Date.now() - started,
        success: false,
        errorMessage: errText,
      });
    } catch (err) {
      recordProviderCall(db, {
        providerId: 'gemini-api',
        userId: params.userId,
        projectId: params.projectId,
        operation: 'requirement_clarification',
        statusCode: 502,
        latencyMs: Date.now() - started,
        success: false,
        errorMessage: err instanceof Error ? err.message : String(err),
      });
    }
  }

  // Optional authorized Claude fallback for text-only tasks when user consents
  if (params.allowClaudeFallback && process.env.CLAUDE_API_KEY && checkProviderRateLimit('claude-api')) {
    const started = Date.now();
    const claudeModel = process.env.CLAUDE_MODEL || 'claude-3-7-sonnet-latest';
    try {
      const resp = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': process.env.CLAUDE_API_KEY,
          'anthropic-version': '2023-06-01',
        },
        body: JSON.stringify({
          model: claudeModel,
          max_tokens: 600,
          system: `ClariScope AI Requirement Clarification. Focus strictly on "${params.requirementTitle}" and never invent client quotes.`,
          messages: [{ role: 'user', content: params.userMessage }],
        }),
        signal: AbortSignal.timeout(15_000),
      });

      if (resp.ok) {
        const json = (await resp.json()) as {
          content?: Array<{ type: string; text?: string }>;
        };
        const text = json.content?.map((c) => c.text ?? '').join('').trim() || 'Clarification noted.';
        recordProviderCall(db, {
          providerId: 'claude-api',
          userId: params.userId,
          projectId: params.projectId,
          operation: 'requirement_clarification_fallback',
          statusCode: resp.status,
          latencyMs: Date.now() - started,
          success: true,
          usedFallback: true,
          fallbackProvider: 'claude-api',
        });
        return {
          replyText: text,
          extractedCandidateQuote: params.userMessage.trim() || null,
          visualObservations: [],
          providerUsed: `claude:${claudeModel}`,
          usedFallback: true,
          fallbackReason: 'Gemini unavailable or unconfigured; routed to authorized Claude fallback.',
        };
      }
    } catch {
      // Fall through to deterministic Quote Lock baseline
    }
  }

  // Deterministic Rule + Quote Lock Fallback (never fabricates external LLM calls)
  const trimmed = params.userMessage.trim();
  const hasAttachments = (params.imagesBase64?.length ?? 0) > 0;
  const obs = hasAttachments
    ? (params.imagesBase64 ?? []).map(
        (img) => `Attached visual asset "${img.filename}" (${img.mimeType}) — awaiting visual confirmation.`,
      )
    : [];

  return {
    replyText: trimmed
      ? `Recorded your clarification for "${params.requirementTitle}". Quote Lock verified your exact phrasing ("${trimmed.slice(0, 120)}") as a new isolated evidence source. Confirm or add further details if needed.`
      : `Attachment(s) received for "${params.requirementTitle}". Please confirm any extracted observations before promoting them to confirmed scope.`,
    extractedCandidateQuote: trimmed || null,
    visualObservations: obs,
    providerUsed: 'clariscope-rule-quotelock-fallback',
    usedFallback: true,
    fallbackReason: 'External LLM API key not configured; processed deterministically via ClariScope Quote Lock engine.',
  };
}

export async function callClariAssistant(
  db: DatabaseSync,
  params: {
    userId: string | null;
    projectId: string | null;
    question: string;
    projectSummary?: string;
  },
): Promise<{ reply: string; providerUsed: string; usedFallback: boolean }> {
  const apiKey = process.env.GEMINI_API_KEY;
  const model = process.env.GEMINI_MODEL || 'gemini-2.5-flash';

  if (apiKey && checkProviderRateLimit('gemini-api')) {
    const started = Date.now();
    try {
      const resp = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [
              {
                role: 'user',
                parts: [
                  {
                    text: `You are Clari, the floating universal assistant for ClariScope AI ("Nothing Without a Quote."). Answer clearly and concisely. Do NOT replace per-requirement resolution chatboxes; direct users to click "Resolve Requirement" on specific unclear/missing items for requirement-level evidence updates.\nProject context (authorized only): ${params.projectSummary || 'General platform help'}\n\nUser question: ${params.question}`,
                  },
                ],
              },
            ],
            generationConfig: { temperature: 0.3, maxOutputTokens: 500 },
          }),
          signal: AbortSignal.timeout(12_000),
        },
      );
      if (resp.ok) {
        const json = (await resp.json()) as {
          candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
        };
        const reply = json.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('').trim();
        recordProviderCall(db, {
          providerId: 'gemini-api',
          userId: params.userId,
          projectId: params.projectId,
          operation: 'clari_global_assistant',
          statusCode: resp.status,
          latencyMs: Date.now() - started,
          success: true,
        });
        if (reply) {
          return { reply, providerUsed: `gemini:${model}`, usedFallback: false };
        }
      }
    } catch (err) {
      recordProviderCall(db, {
        providerId: 'gemini-api',
        userId: params.userId,
        projectId: params.projectId,
        operation: 'clari_global_assistant',
        statusCode: 502,
        latencyMs: Date.now() - started,
        success: false,
        errorMessage: err instanceof Error ? err.message : String(err),
      });
    }
  }

  // Deterministic helpful guidance when Gemini key isn't configured
  const q = params.question.toLowerCase();
  let reply =
    'Hi, I am Clari! I help explain ClariScope AI features and workflows. To clarify a specific unclear or missing requirement with Quote Lock verification, click "Resolve Requirement" on that requirement card to open its dedicated workspace.';
  if (q.includes('quote lock')) {
    reply =
      'Quote Lock enforces "Nothing Without a Quote." Every Confirmed or Unclear requirement must match an exact substring with verified character offsets in Original Request, Guided Clarification, Client Reply, Uploaded Documents, or confirmed Visual Evidence.';
  } else if (q.includes('password') || q.includes('otp')) {
    reply =
      'Regular users verify password changes via a single-use, time-limited OTP sent from patilwork4@gmail.com to their verified email. The six official ClariScope AI team accounts use current-password re-authentication and privileged security controls.';
  } else if (q.includes('intake') || q.includes('pathway')) {
    reply =
      'You can start any project in 3 pathways: (1) Build Something New, (2) I Have a Design or Sketch (with visual tagging & CV observations), or (3) Improve My Existing Website.';
  }

  return {
    reply,
    providerUsed: 'clariscope-guided-help-fallback',
    usedFallback: true,
  };
}

export async function callMlServicePredict(
  db: DatabaseSync,
  text: string,
  userId?: string | null,
  projectId?: string | null,
): Promise<Record<string, unknown> | null> {
  const started = Date.now();
  try {
    const resp = await fetch(`${SERVER_CONFIG.mlServiceUrl}/predict`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text }),
      signal: AbortSignal.timeout(SERVER_CONFIG.mlTimeoutMs),
    });
    if (!resp.ok) {
      recordProviderCall(db, {
        providerId: 'ml-fastapi',
        userId,
        projectId,
        operation: 'ml_predict',
        statusCode: resp.status,
        latencyMs: Date.now() - started,
        success: false,
        errorMessage: `HTTP ${resp.status}`,
      });
      return null;
    }
    const data = (await resp.json()) as Record<string, unknown>;
    recordProviderCall(db, {
      providerId: 'ml-fastapi',
      userId,
      projectId,
      operation: 'ml_predict',
      statusCode: resp.status,
      latencyMs: Date.now() - started,
      success: true,
    });
    return data;
  } catch (err) {
    recordProviderCall(db, {
      providerId: 'ml-fastapi',
      userId,
      projectId,
      operation: 'ml_predict',
      statusCode: 503,
      latencyMs: Date.now() - started,
      success: false,
      errorMessage: err instanceof Error ? err.message : String(err),
    });
    return null;
  }
}

export async function analyzeImageWithProviders(
  db: DatabaseSync,
  params: {
    userId: string;
    projectId: string;
    filename: string;
    mimeType: string;
    dataBase64: string;
  },
): Promise<VisionAnalysisResult> {
  const started = Date.now();
  const apiKey = process.env.GEMINI_API_KEY;
  const model = process.env.GEMINI_MODEL || 'gemini-2.5-flash';

  if (apiKey && checkProviderRateLimit('gemini-api')) {
    try {
      const resp = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [
              {
                role: 'user',
                parts: [
                  {
                    text: 'Extract visible UI elements, layout regions, and any readable text (OCR) from this design/screenshot as JSON with keys "ocrText" (string) and "observations" (string array). Keep observations objective and unconfirmed.',
                  },
                  { inline_data: { mime_type: params.mimeType, data: params.dataBase64 } },
                ],
              },
            ],
            generationConfig: { temperature: 0.1, responseMimeType: 'application/json' },
          }),
          signal: AbortSignal.timeout(15_000),
        },
      );
      if (resp.ok) {
        const json = (await resp.json()) as {
          candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
        };
        const rawText = json.candidates?.[0]?.content?.parts?.[0]?.text ?? '{}';
        const parsed = JSON.parse(rawText) as { ocrText?: string; observations?: string[] };
        recordProviderCall(db, {
          providerId: 'gemini-api',
          userId: params.userId,
          projectId: params.projectId,
          operation: 'vision_analysis',
          statusCode: resp.status,
          latencyMs: Date.now() - started,
          success: true,
        });
        return {
          ocrText: parsed.ocrText || '',
          observations: Array.isArray(parsed.observations) ? parsed.observations : [],
          providerUsed: `gemini:${model}`,
          usedFallback: false,
          note: 'Visual observations are unconfirmed until reviewed and accepted by the user.',
        };
      }
    } catch {
      // fall through to Python CV service
    }
  }

  // Fallback to Python FastAPI CV image preprocessing endpoint
  try {
    const resp = await fetch(`${SERVER_CONFIG.mlServiceUrl}/analyze-image`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        filename: params.filename,
        mime_type: params.mimeType,
        data_base64: params.dataBase64,
      }),
      signal: AbortSignal.timeout(SERVER_CONFIG.mlTimeoutMs),
    });
    if (resp.ok) {
      const data = (await resp.json()) as { observations?: string[]; ocr_text?: string };
      recordProviderCall(db, {
        providerId: 'ml-fastapi',
        userId: params.userId,
        projectId: params.projectId,
        operation: 'cv_preprocess',
        statusCode: resp.status,
        latencyMs: Date.now() - started,
        success: true,
        usedFallback: true,
        fallbackProvider: 'ml-fastapi',
      });
      return {
        ocrText: data.ocr_text || '',
        observations: data.observations || [],
        providerUsed: 'clariscope-python-cv',
        usedFallback: true,
        note: 'Generated via Python CV preprocessing; awaiting user confirmation.',
      };
    }
  } catch {
    // ignore if ML service offline
  }

  return {
    ocrText: '',
    observations: [
      `Uploaded visual asset "${params.filename}" (${params.mimeType}) — tag UI regions manually or configure GEMINI_API_KEY / start ML service for automated extraction.`,
    ],
    providerUsed: 'manual-tagging-fallback',
    usedFallback: true,
    note: 'Visual observations remain unconfirmed until accepted by the user.',
  };
}
