import type { DatabaseSync } from 'node:sqlite';
import { checkProviderRateLimit, recordProviderCall } from './hub.js';

export type OrchestrationTask =
  | 'architecture_plan'
  | 'code_generation'
  | 'code_review'
  | 'debugging'
  | 'documentation';

export interface OrchestratedResult {
  content: string;
  primaryProvider: string;
  reviewProvider: string | null;
  reviewSummary: string | null;
  usedFallback: boolean;
  latencyMs: number;
}

async function invokeGeminiText(
  db: DatabaseSync,
  params: { userId: string; projectId: string; operation: string; prompt: string; maxTokens?: number },
): Promise<{ text: string; provider: string } | null> {
  const apiKey = process.env.GEMINI_API_KEY;
  const model = process.env.GEMINI_MODEL || 'gemini-2.5-flash';
  if (!apiKey || !checkProviderRateLimit('gemini-api')) return null;

  const started = Date.now();
  try {
    const resp = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: params.prompt }] }],
          generationConfig: { temperature: 0.2, maxOutputTokens: params.maxTokens ?? 1800 },
        }),
        signal: AbortSignal.timeout(20_000),
      },
    );
    if (!resp.ok) {
      recordProviderCall(db, {
        providerId: 'gemini-api',
        userId: params.userId,
        projectId: params.projectId,
        operation: params.operation,
        statusCode: resp.status,
        latencyMs: Date.now() - started,
        success: false,
        errorMessage: await resp.text(),
      });
      return null;
    }
    const json = (await resp.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const text = json.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('').trim();
    recordProviderCall(db, {
      providerId: 'gemini-api',
      userId: params.userId,
      projectId: params.projectId,
      operation: params.operation,
      statusCode: resp.status,
      latencyMs: Date.now() - started,
      success: Boolean(text),
    });
    return text ? { text, provider: `gemini:${model}` } : null;
  } catch (err) {
    recordProviderCall(db, {
      providerId: 'gemini-api',
      userId: params.userId,
      projectId: params.projectId,
      operation: params.operation,
      statusCode: 502,
      latencyMs: Date.now() - started,
      success: false,
      errorMessage: err instanceof Error ? err.message : String(err),
    });
    return null;
  }
}

async function invokeGroqText(
  db: DatabaseSync,
  params: { userId: string; projectId: string; operation: string; prompt: string; maxTokens?: number },
): Promise<{ text: string; provider: string } | null> {
  const apiKey = process.env.GROQ_API_KEY;
  const model = process.env.GROQ_MODEL || 'llama-3.3-70b-versatile';
  if (!apiKey || !checkProviderRateLimit('groq-api')) return null;

  const started = Date.now();
  try {
    const resp = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model,
        temperature: 0.2,
        max_tokens: params.maxTokens ?? 1800,
        messages: [
          {
            role: 'system',
            content: 'You are ClariScope AI Application Engineering Agent. Only use approved Quote-Locked requirements. Mark unconfirmed assumptions explicitly.',
          },
          { role: 'user', content: params.prompt },
        ],
      }),
      signal: AbortSignal.timeout(20_000),
    });
    if (!resp.ok) {
      recordProviderCall(db, {
        providerId: 'groq-api',
        userId: params.userId,
        projectId: params.projectId,
        operation: params.operation,
        statusCode: resp.status,
        latencyMs: Date.now() - started,
        success: false,
        errorMessage: await resp.text(),
      });
      return null;
    }
    const json = (await resp.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const text = json.choices?.[0]?.message?.content?.trim();
    recordProviderCall(db, {
      providerId: 'groq-api',
      userId: params.userId,
      projectId: params.projectId,
      operation: params.operation,
      statusCode: resp.status,
      latencyMs: Date.now() - started,
      success: Boolean(text),
    });
    return text ? { text, provider: `groq:${model}` } : null;
  } catch (err) {
    recordProviderCall(db, {
      providerId: 'groq-api',
      userId: params.userId,
      projectId: params.projectId,
      operation: params.operation,
      statusCode: 502,
      latencyMs: Date.now() - started,
      success: false,
      errorMessage: err instanceof Error ? err.message : String(err),
    });
    return null;
  }
}

async function invokeClaudeText(
  db: DatabaseSync,
  params: { userId: string; projectId: string; operation: string; prompt: string; maxTokens?: number },
): Promise<{ text: string; provider: string } | null> {
  const apiKey = process.env.CLAUDE_API_KEY;
  const model = process.env.CLAUDE_MODEL || 'claude-3-7-sonnet-latest';
  if (!apiKey || !checkProviderRateLimit('claude-api')) return null;

  const started = Date.now();
  try {
    const resp = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model,
        max_tokens: params.maxTokens ?? 1800,
        system: 'You are ClariScope AI Senior Code & Architecture Reviewer. Enforce strict input validation, security, and fidelity to approved requirements.',
        messages: [{ role: 'user', content: params.prompt }],
      }),
      signal: AbortSignal.timeout(20_000),
    });
    if (!resp.ok) {
      recordProviderCall(db, {
        providerId: 'claude-api',
        userId: params.userId,
        projectId: params.projectId,
        operation: params.operation,
        statusCode: resp.status,
        latencyMs: Date.now() - started,
        success: false,
        errorMessage: await resp.text(),
      });
      return null;
    }
    const json = (await resp.json()) as {
      content?: Array<{ type: string; text?: string }>;
    };
    const text = json.content?.map((c) => c.text ?? '').join('').trim();
    recordProviderCall(db, {
      providerId: 'claude-api',
      userId: params.userId,
      projectId: params.projectId,
      operation: params.operation,
      statusCode: resp.status,
      latencyMs: Date.now() - started,
      success: Boolean(text),
    });
    return text ? { text, provider: `claude:${model}` } : null;
  } catch (err) {
    recordProviderCall(db, {
      providerId: 'claude-api',
      userId: params.userId,
      projectId: params.projectId,
      operation: params.operation,
      statusCode: 502,
      latencyMs: Date.now() - started,
      success: false,
      errorMessage: err instanceof Error ? err.message : String(err),
    });
    return null;
  }
}

/**
 * Central Multi-LLM Orchestrator:
 * - Routes tasks to the most suitable configured provider (Gemini / Groq / Claude)
 * - Supports optional independent second-model review without wasting calls
 * - Falls back cleanly and transparently if external API keys are not yet authorized
 */
export async function orchestrateTask(
  db: DatabaseSync,
  params: {
    userId: string;
    projectId: string;
    task: OrchestrationTask;
    prompt: string;
    deterministicFallback: string;
    requireIndependentReview?: boolean;
  },
): Promise<OrchestratedResult> {
  const started = Date.now();
  const order: Array<'gemini' | 'groq' | 'claude'> =
    params.task === 'code_generation'
      ? ['groq', 'gemini', 'claude']
      : params.task === 'code_review' || params.task === 'documentation'
        ? ['claude', 'gemini', 'groq']
        : ['gemini', 'groq', 'claude'];

  let primaryRes: { text: string; provider: string } | null = null;
  for (const p of order) {
    if (p === 'gemini') primaryRes = await invokeGeminiText(db, { ...params, operation: params.task });
    else if (p === 'groq') primaryRes = await invokeGroqText(db, { ...params, operation: params.task });
    else primaryRes = await invokeClaudeText(db, { ...params, operation: params.task });
    if (primaryRes) break;
  }

  let reviewRes: { text: string; provider: string } | null = null;
  if (params.requireIndependentReview && primaryRes) {
    const reviewerOrder = order.filter((p) => !primaryRes!.provider.startsWith(p));
    for (const r of reviewerOrder) {
      const revPrompt = `Review this generated output against security, validation, and completeness criteria in <=5 concise bullets:\n\n${primaryRes.text.slice(0, 4000)}`;
      if (r === 'claude') reviewRes = await invokeClaudeText(db, { ...params, operation: 'second_model_review', prompt: revPrompt, maxTokens: 450 });
      else if (r === 'gemini') reviewRes = await invokeGeminiText(db, { ...params, operation: 'second_model_review', prompt: revPrompt, maxTokens: 450 });
      else reviewRes = await invokeGroqText(db, { ...params, operation: 'second_model_review', prompt: revPrompt, maxTokens: 450 });
      if (reviewRes) break;
    }
  }

  if (!primaryRes) {
    return {
      content: params.deterministicFallback,
      primaryProvider: 'clariscope-deterministic-builder',
      reviewProvider: null,
      reviewSummary: 'External LLM keys not yet configured; generated deterministic full-stack scaffold strictly from Quote-Locked requirements.',
      usedFallback: true,
      latencyMs: Date.now() - started,
    };
  }

  return {
    content: primaryRes.text,
    primaryProvider: primaryRes.provider,
    reviewProvider: reviewRes?.provider ?? null,
    reviewSummary: reviewRes?.text ?? null,
    usedFallback: false,
    latencyMs: Date.now() - started,
  };
}
