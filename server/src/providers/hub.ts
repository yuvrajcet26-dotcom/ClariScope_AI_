import type { DatabaseSync } from 'node:sqlite';
import { newId } from '../security/crypto.js';

export interface ProviderTelemetryRecord {
  providerId: string;
  userId?: string | null;
  projectId?: string | null;
  operation: string;
  statusCode: number;
  latencyMs: number;
  success: boolean;
  usedFallback?: boolean;
  fallbackProvider?: string | null;
  costUsd?: number | null;
  errorMessage?: string | null;
}

const rateBuckets = new Map<string, { count: number; resetAt: number }>();

export function checkProviderRateLimit(providerId: string, limitPerMinute = 120): boolean {
  const now = Date.now();
  const bucket = rateBuckets.get(providerId);
  if (!bucket || bucket.resetAt <= now) {
    rateBuckets.set(providerId, { count: 1, resetAt: now + 60_000 });
    return true;
  }
  if (bucket.count >= limitPerMinute) return false;
  bucket.count += 1;
  return true;
}

export function recordProviderCall(db: DatabaseSync, rec: ProviderTelemetryRecord): void {
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO apiUsageLogs (
      id, provider_id, user_id, project_id, operation, status_code,
      latency_ms, used_fallback, fallback_provider, cost_usd, error_message, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    newId('usage'),
    rec.providerId,
    rec.userId ?? null,
    rec.projectId ?? null,
    rec.operation,
    rec.statusCode,
    rec.latencyMs,
    rec.usedFallback ? 1 : 0,
    rec.fallbackProvider ?? null,
    rec.costUsd ?? null,
    rec.errorMessage ?? null,
    now,
  );

  const existing = db
    .prepare('SELECT request_count, error_count, avg_latency_ms FROM apiProviders WHERE id = ?')
    .get(rec.providerId) as
    | { request_count: number; error_count: number; avg_latency_ms: number }
    | undefined;

  if (!existing) return;

  const nextCount = existing.request_count + 1;
  const nextErrors = existing.error_count + (rec.success ? 0 : 1);
  const nextAvgLatency =
    (existing.avg_latency_ms * existing.request_count + rec.latencyMs) / nextCount;

  if (rec.success) {
    db.prepare(`
      UPDATE apiProviders
      SET request_count = ?, avg_latency_ms = ?, last_success_at = ?, api_status = 'connected'
      WHERE id = ?
    `).run(nextCount, Math.round(nextAvgLatency * 10) / 10, now, rec.providerId);
  } else {
    db.prepare(`
      UPDATE apiProviders
      SET request_count = ?, error_count = ?, avg_latency_ms = ?, last_failure_at = ?, last_error = ?
      WHERE id = ?
    `).run(
      nextCount,
      nextErrors,
      Math.round(nextAvgLatency * 10) / 10,
      now,
      rec.errorMessage ?? 'Provider call failed',
      rec.providerId,
    );
  }
}

export function listApiProvidersWithTelemetry(db: DatabaseSync) {
  const providers = db.prepare('SELECT * FROM apiProviders ORDER BY provider_name, service_name').all() as Array<Record<string, unknown>>;
  const recentLogs = db
    .prepare('SELECT * FROM apiUsageLogs ORDER BY created_at DESC LIMIT 50')
    .all() as Array<Record<string, unknown>>;
  return {
    providers: providers.map((p) => ({
      ...p,
      capabilities: JSON.parse(String(p.capabilities_json || '[]')),
    })),
    recentLogs,
  };
}
