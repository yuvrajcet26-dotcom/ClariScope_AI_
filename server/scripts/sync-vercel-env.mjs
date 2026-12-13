import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { execFileSync } from 'node:child_process';

const SYNC_KEYS = [
  'JWT_SECRET',
  'SESSION_REFRESH_SECRET',
  'ORG_EMAIL_SENDER',
  'ORG_EMAIL_SENDER_NAME',
  'ORG_CONTACT_PHONE',
  'GOOGLE_CLIENT_ID',
  'GOOGLE_CLIENT_SECRET',
  'GMAIL_OAUTH_REFRESH_TOKEN',
  'GMAIL_APP_PASSWORD',
  'GEMINI_API_KEY',
  'GEMINI_MODEL',
  'GROQ_API_KEY',
  'GROQ_MODEL',
  'CLAUDE_API_KEY',
  'CLAUDE_MODEL',
  'MICROSOFT_CLIENT_ID',
  'MICROSOFT_CLIENT_SECRET',
  'MICROSOFT_TENANT_ID',
  'GITHUB_CLIENT_ID',
  'GITHUB_CLIENT_SECRET',
  'GITHUB_TOKEN',
  'VERCEL_TOKEN',
  'VERCEL_TEAM_ID',
  'FIREBASE_PROJECT_ID',
  'FIREBASE_CLIENT_EMAIL',
  'FIREBASE_PRIVATE_KEY',
  'GCS_BUCKET_NAME',
  'PAYMENT_PROVIDER',
  'PAYMENT_API_KEY',
  'PAYMENT_API_SECRET',
  'PAYMENT_WEBHOOK_SECRET',
];

const envPath = path.resolve(process.cwd(), '.env');
const envVars = {};
if (fs.existsSync(envPath)) {
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const t = line.trim();
    if (!t || t.startsWith('#')) continue;
    const eq = t.indexOf('=');
    if (eq > 0) {
      const k = t.slice(0, eq).trim();
      const v = t.slice(eq + 1).trim().replace(/^["']|["']$/g, '');
      if (v) envVars[k] = k === 'GMAIL_APP_PASSWORD' ? v.replace(/\s+/g, '') : v;
    }
  }
}

// Also merge any valid decrypted secrets already stored inside local providerVault (e.g., GOOGLE_CLIENT_ID / SECRET)
const dbPath = path.resolve(process.cwd(), 'server', 'data', 'clariscope.db');
if (fs.existsSync(dbPath)) {
  try {
    const db = new DatabaseSync(dbPath, { readOnly: true });
    const jwtSecret = envVars.JWT_SECRET || 'clariscope-dev-jwt-secret-change-in-prod';
    const key = crypto.createHash('sha256').update(jwtSecret).digest();
    const rows = db.prepare('SELECT env_key, encrypted_value FROM providerVault').all();
    for (const r of rows) {
      if (envVars[r.env_key]) continue;
      try {
        const parts = String(r.encrypted_value).split(':');
        if (parts.length !== 3) continue;
        const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(parts[0], 'hex'));
        decipher.setAuthTag(Buffer.from(parts[1], 'hex'));
        const dec = Buffer.concat([decipher.update(Buffer.from(parts[2], 'hex')), decipher.final()]).toString('utf8');
        if (dec) envVars[r.env_key] = r.env_key === 'GMAIL_APP_PASSWORD' ? dec.replace(/\s+/g, '') : dec;
      } catch {
        // Ignore undecryptable row from rotated secret
      }
    }
    db.close();
  } catch {
    // Non-fatal if DB unavailable
  }
}

let synced = 0;
for (const key of SYNC_KEYS) {
  const val = envVars[key];
  if (!val) continue;
  for (const targetEnv of ['production', 'preview']) {
    try {
      execFileSync('npx.cmd', ['vercel', 'env', 'rm', key, targetEnv, '--yes'], { stdio: 'ignore' });
    } catch {
      // Key might not exist yet
    }
    try {
      execFileSync('npx.cmd', ['vercel', 'env', 'add', key, targetEnv], {
        input: `${val}\n`,
        stdio: ['pipe', 'ignore', 'ignore'],
      });
      if (targetEnv === 'production') {
        synced += 1;
        console.log(`Synced ${key} -> Vercel (production & preview)`);
      }
    } catch {
      console.log(`Skipped ${key} (run 'npx vercel link' once before syncing env vars)`);
      process.exit(0);
    }
  }
}

console.log(`Done. ${synced} secret/config key(s) permanently stored on Vercel across deployments.`);
