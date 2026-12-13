import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { SERVER_CONFIG } from '../config.js';
import { recordProviderCall } from '../providers/hub.js';
import { newId } from '../security/crypto.js';

export interface VerifiedOidcIdentity {
  provider: 'google' | 'microsoft';
  subject: string;
  email: string;
  emailVerified: boolean;
  fullName: string;
}

/**
 * Official Google OAuth 2.0 / OIDC middleware helper:
 * Exchanges authorization code and validates the returned ID token / userinfo on the backend.
 */
export async function exchangeAndVerifyGoogleCode(
  db: DatabaseSync,
  code: string,
  redirectUriOverride?: string,
): Promise<VerifiedOidcIdentity> {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
  const redirectUri = redirectUriOverride || process.env.GOOGLE_REDIRECT_URI || `${SERVER_CONFIG.apiBaseUrl}/api/auth/google/callback`;
  if (!clientId || !clientSecret) {
    throw new Error('Google OAuth 2.0 is not configured on the server.');
  }

  const started = Date.now();
  const tokenResp = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code,
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uri: redirectUri,
      grant_type: 'authorization_code',
    }),
  });
  if (!tokenResp.ok) {
    const errText = await tokenResp.text();
    recordProviderCall(db, {
      providerId: 'google-oauth',
      operation: 'oidc_token_exchange',
      statusCode: tokenResp.status,
      latencyMs: Date.now() - started,
      success: false,
      errorMessage: errText,
    });
    throw new Error(`Google token exchange failed (${tokenResp.status}): ${errText}`);
  }

  const tokenJson = (await tokenResp.json()) as { access_token?: string; id_token?: string };

  // Validate ID token against Google's tokeninfo verification endpoint when id_token is issued
  if (tokenJson.id_token) {
    const verifyResp = await fetch(
      `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(tokenJson.id_token)}`,
    );
    if (!verifyResp.ok) {
      throw new Error('Google ID token backend verification failed.');
    }
    const claims = (await verifyResp.json()) as {
      aud?: string;
      sub?: string;
      email?: string;
      email_verified?: string | boolean;
      name?: string;
    };
    if (claims.aud !== clientId || !claims.sub || !claims.email) {
      throw new Error('Google ID token audience or subject validation mismatch.');
    }
    recordProviderCall(db, {
      providerId: 'google-oauth',
      operation: 'oidc_token_verified',
      statusCode: 200,
      latencyMs: Date.now() - started,
      success: true,
    });
    return {
      provider: 'google',
      subject: claims.sub,
      email: claims.email.toLowerCase(),
      emailVerified: claims.email_verified === true || claims.email_verified === 'true',
      fullName: claims.name || claims.email,
    };
  }

  const profileResp = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
    headers: { Authorization: `Bearer ${tokenJson.access_token}` },
  });
  const profile = (await profileResp.json()) as {
    sub: string;
    email: string;
    email_verified?: boolean;
    name?: string;
  };
  recordProviderCall(db, {
    providerId: 'google-oauth',
    operation: 'oauth_userinfo',
    statusCode: 200,
    latencyMs: Date.now() - started,
    success: true,
  });
  return {
    provider: 'google',
    subject: profile.sub,
    email: profile.email.toLowerCase(),
    emailVerified: Boolean(profile.email_verified),
    fullName: profile.name || profile.email,
  };
}

/**
 * Official Microsoft Entra ID / MSAL-compatible OAuth 2.0 / OIDC backend exchange & validation.
 */
export async function exchangeAndVerifyMicrosoftCode(
  db: DatabaseSync,
  code: string,
  redirectUriOverride?: string,
): Promise<VerifiedOidcIdentity> {
  const clientId = process.env.MICROSOFT_CLIENT_ID;
  const clientSecret = process.env.MICROSOFT_CLIENT_SECRET;
  const tenant = process.env.MICROSOFT_TENANT_ID || 'common';
  const redirectUri = redirectUriOverride || `${SERVER_CONFIG.apiBaseUrl}/api/auth/microsoft/callback`;
  if (!clientId || !clientSecret) {
    throw new Error('Microsoft Entra ID OAuth 2.0 is not configured on the server.');
  }

  const started = Date.now();
  const tokenResp = await fetch(
    `https://login.microsoftonline.com/${encodeURIComponent(tenant)}/oauth2/v2.0/token`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: clientId,
        client_secret: clientSecret,
        code,
        redirect_uri: redirectUri,
        grant_type: 'authorization_code',
      }),
    },
  );
  if (!tokenResp.ok) {
    const errText = await tokenResp.text();
    recordProviderCall(db, {
      providerId: 'microsoft-graph',
      operation: 'msal_oidc_exchange',
      statusCode: tokenResp.status,
      latencyMs: Date.now() - started,
      success: false,
      errorMessage: errText,
    });
    throw new Error(`Microsoft token exchange failed (${tokenResp.status}): ${errText}`);
  }

  const tokenJson = (await tokenResp.json()) as { access_token?: string };
  const graphResp = await fetch('https://graph.microsoft.com/v1.0/me', {
    headers: { Authorization: `Bearer ${tokenJson.access_token}` },
  });
  if (!graphResp.ok) {
    throw new Error('Microsoft Graph /me validation failed.');
  }
  const profile = (await graphResp.json()) as {
    id: string;
    displayName?: string;
    mail?: string;
    userPrincipalName?: string;
  };
  const email = (profile.mail || profile.userPrincipalName || '').toLowerCase();
  if (!email) {
    throw new Error('Microsoft account did not expose an email or UPN.');
  }

  recordProviderCall(db, {
    providerId: 'microsoft-graph',
    operation: 'msal_graph_me',
    statusCode: 200,
    latencyMs: Date.now() - started,
    success: true,
  });

  return {
    provider: 'microsoft',
    subject: profile.id,
    email,
    emailVerified: true,
    fullName: profile.displayName || email,
  };
}

export function linkOrCreateOidcAccount(db: DatabaseSync, identity: VerifiedOidcIdentity): Record<string, unknown> {
  const subCol = identity.provider === 'google' ? 'google_sub' : 'microsoft_sub';
  let user = db
    .prepare(`SELECT * FROM users WHERE ${subCol} = ? OR LOWER(email) = LOWER(?)`)
    .get(identity.subject, identity.email) as Record<string, unknown> | undefined;

  const now = new Date().toISOString();
  if (!user) {
    const userId = newId('usr');
    const base = identity.fullName.replace(/[^A-Za-z0-9]/g, '').slice(0, 14) || 'Member';
    const username = `${base}${String(crypto.randomInt(100, 999))}@ClariScopeAI`;
    db.prepare(`
      INSERT INTO users (
        id, full_name, username, email, email_verified, account_type,
        is_official_team, rbac_level, permissions_json, ${subCol}, status, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, 'personal', 0, 'user', '["project:own"]', ?, 'active', ?, ?)
    `).run(
      userId,
      identity.fullName,
      username,
      identity.email,
      identity.emailVerified ? 1 : 0,
      identity.subject,
      now,
      now,
    );
    user = db.prepare('SELECT * FROM users WHERE id = ?').get(userId) as Record<string, unknown>;
  } else if (!user[subCol]) {
    db.prepare(`UPDATE users SET ${subCol} = ?, email_verified = ?, updated_at = ? WHERE id = ?`).run(
      identity.subject,
      identity.emailVerified ? 1 : Number(user.email_verified || 0),
      now,
      String(user.id),
    );
    user = db.prepare('SELECT * FROM users WHERE id = ?').get(String(user.id)) as Record<string, unknown>;
  }
  return user;
}
