import fs from 'node:fs';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import nodemailer from 'nodemailer';
import { ORG_IDENTITY } from '../config.js';
import { newId } from '../security/crypto.js';
import { recordProviderCall } from './hub.js';

function resolveGmailAppPassword(): string {
  const fromEnv = (process.env.GMAIL_APP_PASSWORD || '').replace(/\s+/g, '');
  if (process.env.VERCEL || process.env.VITEST || process.env.NODE_ENV === 'test') {
    return fromEnv;
  }
  try {
    const envPath = path.resolve(process.cwd(), '.env');
    if (fs.existsSync(envPath)) {
      for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
        const trimmed = line.trim();
        if (trimmed.startsWith('GMAIL_APP_PASSWORD=')) {
          const val = trimmed.slice('GMAIL_APP_PASSWORD='.length).trim().replace(/^["']|["']$/g, '').replace(/\s+/g, '');
          if (val) {
            process.env.GMAIL_APP_PASSWORD = val;
            return val;
          }
        }
      }
    }
  } catch {
    // Fallback to process.env value
  }
  return fromEnv;
}

export type EmailDeliveryStatus =
  | 'queued'
  | 'sent'
  | 'delivered'
  | 'failed'
  | 'retrying'
  | 'awaiting_provider_auth';

export interface SendOfficialEmailInput {
  recipientEmail: string;
  emailType: string;
  subject?: string;
  bodyHtmlContent: string;
  bodyTextContent: string;
  replyTo?: string;
  dedupKey?: string;
  userId?: string | null;
}

export interface EmailSendOutcome {
  logId: string;
  status: EmailDeliveryStatus;
  deduplicated: boolean;
  providerMessageId: string | null;
  errorMessage: string | null;
}

function buildRawRfc2822Email(params: {
  fromName: string;
  fromEmail: string;
  toEmail: string;
  replyTo: string;
  subject: string;
  text: string;
  html: string;
}): string {
  const boundary = `clariscope_${Date.now()}`;
  const lines = [
    `From: "${params.fromName}" <${params.fromEmail}>`,
    `To: ${params.toEmail}`,
    `Reply-To: ${params.replyTo}`,
    `Subject: ${params.subject}`,
    'MIME-Version: 1.0',
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
    '',
    `--${boundary}`,
    'Content-Type: text/plain; charset="UTF-8"',
    '',
    params.text,
    '',
    `--${boundary}`,
    'Content-Type: text/html; charset="UTF-8"',
    '',
    params.html,
    '',
    `--${boundary}--`,
  ];
  return Buffer.from(lines.join('\r\n'), 'utf8')
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

async function fetchGmailAccessToken(): Promise<string> {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
  const refreshToken = process.env.GMAIL_OAUTH_REFRESH_TOKEN;
  if (!clientId || !clientSecret || !refreshToken) {
    throw new Error('Gmail OAuth credentials are not configured');
  }

  const body = new URLSearchParams({
    client_id: clientId,
    client_secret: clientSecret,
    refresh_token: refreshToken,
    grant_type: 'refresh_token',
  });

  const resp = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
  });
  if (!resp.ok) {
    const errText = await resp.text();
    throw new Error(`Gmail OAuth token error (${resp.status}): ${errText}`);
  }
  const data = (await resp.json()) as { access_token?: string };
  if (!data.access_token) {
    throw new Error('Gmail OAuth did not return an access_token');
  }
  return data.access_token;
}

export async function sendOfficialEmail(
  db: DatabaseSync,
  input: SendOfficialEmailInput,
): Promise<EmailSendOutcome> {
  const now = new Date().toISOString();

  // Deduplicate identical OTP or transactional emails already sent in the last 60 seconds
  if (input.dedupKey) {
    const sixtySecondsAgo = new Date(Date.now() - 60_000).toISOString();
    const dup = db
      .prepare(
        `SELECT id, status, provider_message_id FROM emailLogs
         WHERE dedup_key = ? AND recipient_email = ? AND status IN ('sent', 'delivered') AND created_at >= ?
         ORDER BY created_at DESC LIMIT 1`,
      )
      .get(input.dedupKey, input.recipientEmail, sixtySecondsAgo) as
      | { id: string; status: EmailDeliveryStatus; provider_message_id: string | null }
      | undefined;
    if (dup) {
      return {
        logId: dup.id,
        status: dup.status,
        deduplicated: true,
        providerMessageId: dup.provider_message_id,
        errorMessage: null,
      };
    }
  }

  // Load approved official template if available
  const tpl = db
    .prepare('SELECT subject_template, body_html, body_text FROM emailTemplates WHERE template_key = ?')
    .get(input.emailType) as
    | { subject_template: string; body_html: string; body_text: string }
    | undefined;

  const subject = input.subject || tpl?.subject_template || `ClariScope AI — ${input.emailType}`;
  const html = tpl
    ? tpl.body_html.replace('{{BODY_CONTENT}}', input.bodyHtmlContent)
    : input.bodyHtmlContent;
  const text = tpl
    ? tpl.body_text.replace('{{BODY_CONTENT}}', input.bodyTextContent)
    : input.bodyTextContent;

  const senderEmail = ORG_IDENTITY.contactEmail;
  const replyTo = input.replyTo || ORG_IDENTITY.contactEmail;
  const logId = newId('mail');

  db.prepare(`
    INSERT INTO emailLogs (
      id, recipient_email, sender_email, reply_to, email_type, dedup_key,
      subject, status, attempts, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, 'queued', 0, ?, ?)
  `).run(
    logId,
    input.recipientEmail,
    senderEmail,
    replyTo,
    input.emailType,
    input.dedupKey ?? null,
    subject,
    now,
    now,
  );

  const gmailOAuthConfigured = Boolean(
    process.env.GOOGLE_CLIENT_ID &&
      process.env.GOOGLE_CLIENT_SECRET &&
      process.env.GMAIL_OAUTH_REFRESH_TOKEN,
  );
  const normalizedAppPassword = resolveGmailAppPassword();
  const gmailSmtpConfigured = Boolean(normalizedAppPassword);

  if (!gmailOAuthConfigured && !gmailSmtpConfigured) {
    const msg =
      `Gmail OAuth 2.0 / GMAIL_APP_PASSWORD for ${senderEmail} is not yet configured. Email logged as awaiting_provider_auth (not claimed delivered).`;
    db.prepare(`
      UPDATE emailLogs SET status = 'awaiting_provider_auth', attempts = 1, error_message = ?, updated_at = ?
      WHERE id = ?
    `).run(msg, new Date().toISOString(), logId);

    return {
      logId,
      status: 'awaiting_provider_auth',
      deduplicated: false,
      providerMessageId: null,
      errorMessage: msg,
    };
  }

  // Fallback to authenticated Gmail SMTP via patilwork4@gmail.com when GMAIL_APP_PASSWORD is set and OAuth isn't
  if (!gmailOAuthConfigured && gmailSmtpConfigured) {
    const startedSmtp = Date.now();
    try {
      const transporter = nodemailer.createTransport({
        host: 'smtp.gmail.com',
        port: 465,
        secure: true,
        auth: {
          user: senderEmail,
          pass: normalizedAppPassword,
        },
      });
      const info = await transporter.sendMail({
        from: `"${ORG_IDENTITY.senderName}" <${senderEmail}>`,
        to: input.recipientEmail,
        replyTo,
        subject,
        text,
        html,
      });
      db.prepare(`
        UPDATE emailLogs SET status = 'sent', attempts = 1, provider_message_id = ?, updated_at = ?
        WHERE id = ?
      `).run(info.messageId || null, new Date().toISOString(), logId);

      recordProviderCall(db, {
        providerId: 'gmail-api',
        userId: input.userId ?? null,
        operation: `smtp_send:${input.emailType}`,
        statusCode: 250,
        latencyMs: Date.now() - startedSmtp,
        success: true,
      });
      return {
        logId,
        status: 'sent',
        deduplicated: false,
        providerMessageId: info.messageId || null,
        errorMessage: null,
      };
    } catch (err) {
      const rawErr = err instanceof Error ? err.message : String(err);
      const errMsg = /535[- ]5\.7\.8|BadCredentials/i.test(rawErr)
        ? `Gmail rejected GMAIL_APP_PASSWORD for ${senderEmail} (535-5.7.8 BadCredentials). Generate a fresh 16-char Google App Password for ${senderEmail} or click "Authorize Gmail OAuth" in Owner Control Center → 8. API Control Center.`
        : rawErr;
      db.prepare(`
        UPDATE emailLogs SET status = 'failed', attempts = 1, error_message = ?, updated_at = ?
        WHERE id = ?
      `).run(errMsg, new Date().toISOString(), logId);
      recordProviderCall(db, {
        providerId: 'gmail-api',
        userId: input.userId ?? null,
        operation: `smtp_send:${input.emailType}`,
        statusCode: 502,
        latencyMs: Date.now() - startedSmtp,
        success: false,
        errorMessage: errMsg,
      });
      return {
        logId,
        status: 'failed',
        deduplicated: false,
        providerMessageId: null,
        errorMessage: errMsg,
      };
    }
  }

  // Attempt delivery via Gmail API with up to 2 retries on transient errors
  const raw = buildRawRfc2822Email({
    fromName: ORG_IDENTITY.senderName,
    fromEmail: senderEmail,
    toEmail: input.recipientEmail,
    replyTo,
    subject,
    text,
    html,
  });

  let attempts = 0;
  let lastError = '';
  const startedAt = Date.now();

  while (attempts < 3) {
    attempts += 1;
    try {
      const accessToken = await fetchGmailAccessToken();
      const resp = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ raw }),
      });

      if (resp.ok) {
        const payload = (await resp.json()) as { id?: string };
        const providerMsgId = payload.id ?? null;
        // Gmail API accepted message into Gmail Sent queue -> mark 'sent' (never falsely claim 'delivered' to recipient inbox without DSN/webhook)
        db.prepare(`
          UPDATE emailLogs SET status = 'sent', attempts = ?, provider_message_id = ?, updated_at = ?
          WHERE id = ?
        `).run(attempts, providerMsgId, new Date().toISOString(), logId);

        recordProviderCall(db, {
          providerId: 'gmail-api',
          userId: input.userId ?? null,
          operation: `send:${input.emailType}`,
          statusCode: resp.status,
          latencyMs: Date.now() - startedAt,
          success: true,
        });

        return {
          logId,
          status: 'sent',
          deduplicated: false,
          providerMessageId: providerMsgId,
          errorMessage: null,
        };
      }

      lastError = `HTTP ${resp.status}: ${await resp.text()}`;
      if (resp.status < 500 && resp.status !== 429) {
        break; // permanent 4xx error
      }
      db.prepare(`UPDATE emailLogs SET status = 'retrying', attempts = ?, error_message = ?, updated_at = ? WHERE id = ?`).run(
        attempts,
        lastError,
        new Date().toISOString(),
        logId,
      );
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err);
    }
  }

  db.prepare(`
    UPDATE emailLogs SET status = 'failed', attempts = ?, error_message = ?, updated_at = ?
    WHERE id = ?
  `).run(attempts, lastError, new Date().toISOString(), logId);

  recordProviderCall(db, {
    providerId: 'gmail-api',
    userId: input.userId ?? null,
    operation: `send:${input.emailType}`,
    statusCode: 502,
    latencyMs: Date.now() - startedAt,
    success: false,
    errorMessage: lastError,
  });

  return {
    logId,
    status: 'failed',
    deduplicated: false,
    providerMessageId: null,
    errorMessage: lastError,
  };
}
