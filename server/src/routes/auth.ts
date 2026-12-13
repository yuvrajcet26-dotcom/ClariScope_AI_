import { Router } from 'express';
import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { z } from 'zod';
import { OFFICIAL_TEAM_MEMBERS, ORG_IDENTITY, resolveRequestBaseUrls, SERVER_CONFIG } from '../config.js';
import { writeAuditLog } from '../db/database.js';
import {
  exchangeAndVerifyGoogleCode,
  exchangeAndVerifyMicrosoftCode,
  linkOrCreateOidcAccount,
} from '../middleware/oauthMiddleware.js';
import { requireAuth } from '../middleware/auth.js';
import { sendOfficialEmail } from '../providers/emailService.js';
import { recordProviderCall } from '../providers/hub.js';
import {
  generateBase32Secret,
  generateSecureOtp,
  hashOtp,
  hashPassword,
  newId,
  signJwt,
  verifyJwt,
  verifyOtpHash,
  verifyPassword,
  verifyTotpCode,
} from '../security/crypto.js';

const OFFICIAL_ROLES = new Set(OFFICIAL_TEAM_MEMBERS.map((m) => m.officialRole));
const USERNAME_REGEX = /^[A-Za-z][A-Za-z0-9._-]{2,24}@ClariScopeAI$/;

function sha256(val: string): string {
  return crypto.createHash('sha256').update(val).digest('hex');
}

function normalizeUsernameCandidate(baseName: string, db: DatabaseSync): string {
  const clean = baseName.replace(/[^A-Za-z0-9]/g, '').slice(0, 14) || 'Member';
  for (let i = 1; i < 999; i += 1) {
    const candidate = `${clean}${String(i).padStart(3, '0')}@ClariScopeAI`;
    const exists = db.prepare('SELECT id FROM users WHERE LOWER(username) = LOWER(?)').get(candidate);
    if (!exists) return candidate;
  }
  return `${clean}${crypto.randomInt(1000, 9999)}@ClariScopeAI`;
}

function issueSessionTokens(db: DatabaseSync, user: Record<string, unknown>, reqIp: string, userAgent: string) {
  const sessionId = newId('sess');
  const accessToken = signJwt(
    {
      sub: String(user.id),
      sessionId,
      username: String(user.username),
      accountType: user.account_type as 'personal' | 'organization' | 'team',
      officialRole: user.official_role ? String(user.official_role) : null,
      organizationId: user.organization_id ? String(user.organization_id) : null,
      tokenVersion: Number(user.token_version),
      type: 'access',
    },
    60 * 60, // 1 hour access token
  );
  const refreshToken = signJwt(
    {
      sub: String(user.id),
      sessionId,
      username: String(user.username),
      accountType: user.account_type as 'personal' | 'organization' | 'team',
      officialRole: user.official_role ? String(user.official_role) : null,
      organizationId: user.organization_id ? String(user.organization_id) : null,
      tokenVersion: Number(user.token_version),
      type: 'refresh',
    },
    60 * 60 * 24 * 14, // 14 day refresh token
  );

  const now = new Date().toISOString();
  const expiresAt = new Date(Date.now() + 14 * 86_400_000).toISOString();
  db.prepare(`
    INSERT INTO sessions (id, user_id, refresh_token_hash, user_agent, ip_address, expires_at, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(sessionId, String(user.id), sha256(refreshToken), userAgent, reqIp, expiresAt, now);

  return { accessToken, refreshToken, expiresIn: 3600 };
}

function sanitizeUser(user: Record<string, unknown>) {
  return {
    id: user.id,
    fullName: user.full_name,
    username: user.username,
    email: user.email,
    emailVerified: Boolean(user.email_verified),
    accountType: user.account_type,
    officialRole: user.official_role,
    isOfficialTeam: Boolean(user.is_official_team),
    rbacLevel: user.rbac_level,
    permissions: JSON.parse(String(user.permissions_json || '[]')),
    organizationId: user.organization_id,
    profileBio: user.profile_bio || '',
    profileTitle: user.profile_title || '',
    mfaEnabled: Boolean(user.mfa_enabled),
    createdAt: user.created_at,
  };
}

export function createAuthRouter(db: DatabaseSync): Router {
  const router = Router();

  router.get('/username-availability', (req, res) => {
    const raw = String(req.query.username || '').trim();
    if (!USERNAME_REGEX.test(raw)) {
      res.status(400).json({
        available: false,
        valid: false,
        message: 'Username must follow the convention e.g. Yuvraj001@ClariScopeAI (letters/digits/._-, ending with @ClariScopeAI).',
      });
      return;
    }
    const existing = db.prepare('SELECT id FROM users WHERE LOWER(username) = LOWER(?)').get(raw);
    res.json({
      available: !existing,
      valid: true,
      username: raw,
      message: existing ? 'Username is already taken.' : 'Username is available.',
    });
  });

  router.post('/register/personal', async (req, res) => {
    const schema = z.object({
      fullName: z.string().trim().min(2).max(100),
      username: z.string().trim().regex(USERNAME_REGEX, 'Username must end with @ClariScopeAI (e.g. Yuvraj001@ClariScopeAI)'),
      email: z.string().trim().email(),
      password: z.string().min(8).max(128),
      confirmPassword: z.string().min(8).max(128),
      profileTitle: z.string().max(120).optional(),
      profileBio: z.string().max(500).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid registration fields' });
      return;
    }
    const data = parsed.data;
    if (data.password !== data.confirmPassword) {
      res.status(400).json({ error: 'Passwords do not match.' });
      return;
    }

    const dupUser = db
      .prepare('SELECT id FROM users WHERE LOWER(username) = LOWER(?) OR LOWER(email) = LOWER(?)')
      .get(data.username, data.email);
    if (dupUser) {
      res.status(409).json({ error: 'Username or email is already registered.' });
      return;
    }

    const now = new Date().toISOString();
    const userId = newId('usr');
    db.prepare(`
      INSERT INTO users (
        id, full_name, username, email, email_verified, password_hash,
        account_type, is_official_team, rbac_level, permissions_json,
        profile_title, profile_bio, status, created_at, updated_at
      ) VALUES (?, ?, ?, ?, 0, ?, 'personal', 0, 'user', '["project:own"]', ?, ?, 'active', ?, ?)
    `).run(
      userId,
      data.fullName,
      data.username,
      data.email.toLowerCase(),
      hashPassword(data.password),
      data.profileTitle || '',
      data.profileBio || '',
      now,
      now,
    );

    // Issue email verification OTP
    const verifyOtp = generateSecureOtp();
    const salt = crypto.randomBytes(8).toString('hex');
    const otpId = newId('otp');
    db.prepare(`
      INSERT INTO passwordOtps (id, user_id, email, otp_hash, salt, purpose, max_attempts, expires_at, created_at)
      VALUES (?, ?, ?, ?, ?, 'email_verification', 5, ?, ?)
    `).run(
      otpId,
      userId,
      data.email.toLowerCase(),
      hashOtp(verifyOtp, salt),
      salt,
      new Date(Date.now() + 24 * 3600_000).toISOString(),
      now,
    );

    const regEmail = await sendOfficialEmail(db, {
      recipientEmail: data.email.toLowerCase(),
      emailType: 'registration_confirmation',
      dedupKey: `reg:${userId}`,
      userId,
      bodyHtmlContent: `<p>Hello <strong>${data.fullName}</strong>,</p><p>Your personal account (<strong>${data.username}</strong>) has been created.</p>`,
      bodyTextContent: `Hello ${data.fullName}, your personal account (${data.username}) has been created.`,
    });

    const verifyEmail = await sendOfficialEmail(db, {
      recipientEmail: data.email.toLowerCase(),
      emailType: 'email_verification',
      dedupKey: `verify:${userId}`,
      userId,
      bodyHtmlContent: `<p>Your email verification code is: <strong style="font-size:20px;letter-spacing:3px;">${verifyOtp}</strong> (valid for 24 hours).</p>`,
      bodyTextContent: `Your ClariScope AI email verification code is: ${verifyOtp}`,
    });

    writeAuditLog(db, userId, data.username, 'register_personal', 'user', userId, {
      emailStatus: regEmail.status,
    });

    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(userId) as Record<string, unknown>;
    const tokens = issueSessionTokens(db, user, req.ip || '', String(req.headers['user-agent'] || ''));

    res.status(201).json({
      user: sanitizeUser(user),
      ...tokens,
      emailVerification: {
        required: true,
        deliveryStatus: verifyEmail.status,
        note: verifyEmail.errorMessage || 'Verification code sent via patilwork4@gmail.com.',
      },
    });
  });

  router.post('/register/organization', async (req, res) => {
    const schema = z.object({
      organizationName: z.string().trim().min(2).max(120),
      organizationEmail: z.string().trim().email(),
      contactPhone: z.string().trim().max(40).optional(),
      contactDetails: z.string().trim().max(300).optional(),
      adminFullName: z.string().trim().min(2).max(100),
      adminUsername: z.string().trim().regex(USERNAME_REGEX),
      adminEmail: z.string().trim().email(),
      password: z.string().min(8).max(128),
      confirmPassword: z.string().min(8).max(128),
      members: z
        .array(
          z.object({
            name: z.string().trim().min(2).max(100),
            email: z.string().trim().email(),
            role: z.string().trim().min(2).max(60),
          }),
        )
        .default([]),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid organization registration' });
      return;
    }
    const data = parsed.data;
    if (data.password !== data.confirmPassword) {
      res.status(400).json({ error: 'Passwords do not match.' });
      return;
    }

    const dup = db
      .prepare('SELECT id FROM users WHERE LOWER(username) = LOWER(?) OR LOWER(email) = LOWER(?)')
      .get(data.adminUsername, data.adminEmail);
    if (dup) {
      res.status(409).json({ error: 'Admin username or email is already registered.' });
      return;
    }

    const now = new Date().toISOString();
    const orgId = newId('org');
    const adminUserId = newId('usr');

    db.prepare(`
      INSERT INTO organizations (
        id, name, email, contact_phone, contact_details, owner_user_id, member_limit, status, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 'active', ?, ?)
    `).run(
      orgId,
      data.organizationName,
      data.organizationEmail.toLowerCase(),
      data.contactPhone || '',
      data.contactDetails || '',
      adminUserId,
      Math.max(5, data.members.length + 1),
      now,
      now,
    );

    db.prepare(`
      INSERT INTO users (
        id, full_name, username, email, email_verified, password_hash,
        account_type, is_official_team, rbac_level, permissions_json,
        organization_id, profile_title, status, created_at, updated_at
      ) VALUES (?, ?, ?, ?, 0, ?, 'organization', 0, 'org_admin', '["org:admin","project:org"]', ?, 'Organization Administrator', 'active', ?, ?)
    `).run(
      adminUserId,
      data.adminFullName,
      data.adminUsername,
      data.adminEmail.toLowerCase(),
      hashPassword(data.password),
      orgId,
      now,
      now,
    );

    db.prepare(`
      INSERT INTO organizationMembers (
        id, organization_id, user_id, full_name, email, username, assigned_role,
        permissions_json, invitation_status, invited_by, invited_at, accepted_at
      ) VALUES (?, ?, ?, ?, ?, ?, 'Organization Admin', '["org:admin","project:org"]', 'accepted', ?, ?, ?)
    `).run(
      newId('orgm'),
      orgId,
      adminUserId,
      data.adminFullName,
      data.adminEmail.toLowerCase(),
      data.adminUsername,
      adminUserId,
      now,
      now,
    );

    const invitedMembers: Array<{ name: string; email: string; username: string; role: string; emailStatus: string }> = [];
    for (const m of data.members) {
      const genUsername = normalizeUsernameCandidate(m.name, db);
      const inviteToken = crypto.randomBytes(18).toString('hex');
      const memberId = newId('orgm');
      db.prepare(`
        INSERT INTO organizationMembers (
          id, organization_id, full_name, email, username, assigned_role,
          permissions_json, invitation_status, invitation_token, invited_by, invited_at
        ) VALUES (?, ?, ?, ?, ?, ?, '["project:org"]', 'pending', ?, ?, ?)
      `).run(
        memberId,
        orgId,
        m.name,
        m.email.toLowerCase(),
        genUsername,
        m.role,
        inviteToken,
        adminUserId,
        now,
      );

      const inviteMail = await sendOfficialEmail(db, {
        recipientEmail: m.email.toLowerCase(),
        emailType: 'organization_member_invitation',
        dedupKey: `invite:${orgId}:${m.email.toLowerCase()}`,
        userId: adminUserId,
        bodyHtmlContent: `<p>Hello <strong>${m.name}</strong>,</p><p>You have been invited to join <strong>${data.organizationName}</strong> as <strong>${m.role}</strong>.</p><p>Assigned Username: <code>${genUsername}</code></p><p>Invitation Token: <code>${inviteToken}</code></p>`,
        bodyTextContent: `Invited to ${data.organizationName} as ${m.role}. Assigned Username: ${genUsername}. Token: ${inviteToken}`,
      });

      invitedMembers.push({
        name: m.name,
        email: m.email.toLowerCase(),
        username: genUsername,
        role: m.role,
        emailStatus: inviteMail.status,
      });
    }

    const ackMail = await sendOfficialEmail(db, {
      recipientEmail: data.organizationEmail.toLowerCase(),
      emailType: 'organization_registration_ack',
      dedupKey: `orgack:${orgId}`,
      userId: adminUserId,
      bodyHtmlContent: `<p>Organization <strong>${data.organizationName}</strong> has been registered with ${invitedMembers.length + 1} member seat(s).</p>`,
      bodyTextContent: `Organization ${data.organizationName} registered on ClariScope AI.`,
    });

    writeAuditLog(db, adminUserId, data.adminUsername, 'register_organization', 'organization', orgId, {
      memberCount: invitedMembers.length + 1,
      ackStatus: ackMail.status,
    });

    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(adminUserId) as Record<string, unknown>;
    const tokens = issueSessionTokens(db, user, req.ip || '', String(req.headers['user-agent'] || ''));

    res.status(201).json({
      user: sanitizeUser(user),
      organization: db.prepare('SELECT * FROM organizations WHERE id = ?').get(orgId),
      invitedMembers,
      acknowledgementStatus: ackMail.status,
      ...tokens,
    });
  });

  router.post('/login', (req, res) => {
    const schema = z.object({
      identifier: z.string().trim().min(2),
      password: z.string().min(1),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Username/email and password are required.' });
      return;
    }

    const { identifier, password } = parsed.data;
    const user = db
      .prepare('SELECT * FROM users WHERE LOWER(username) = LOWER(?) OR LOWER(email) = LOWER(?)')
      .get(identifier, identifier) as Record<string, unknown> | undefined;

    if (!user || !user.password_hash || !verifyPassword(password, String(user.password_hash))) {
      res.status(401).json({ error: 'Invalid credentials.' });
      return;
    }
    if (user.status !== 'active') {
      res.status(403).json({ error: 'Account is disabled or suspended.' });
      return;
    }

    const tokens = issueSessionTokens(db, user, req.ip || '', String(req.headers['user-agent'] || ''));
    writeAuditLog(db, String(user.id), String(user.username), 'login', 'session', null, {
      isOfficialTeam: Boolean(user.is_official_team),
    });

    res.json({
      user: sanitizeUser(user),
      ...tokens,
    });
  });

  router.post('/refresh', (req, res) => {
    const refreshToken = String(req.body?.refreshToken || '');
    const payload = verifyJwt(refreshToken, 'refresh');
    if (!payload) {
      res.status(401).json({ error: 'Invalid or expired refresh token.' });
      return;
    }
    const session = db
      .prepare('SELECT * FROM sessions WHERE id = ? AND user_id = ?')
      .get(payload.sessionId, payload.sub) as Record<string, unknown> | undefined;
    if (
      !session ||
      session.revoked_at ||
      session.refresh_token_hash !== sha256(refreshToken) ||
      new Date(String(session.expires_at)).getTime() <= Date.now()
    ) {
      res.status(401).json({ error: 'Refresh session is revoked or expired.' });
      return;
    }

    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(payload.sub) as Record<string, unknown> | undefined;
    if (!user || Number(user.token_version) !== payload.tokenVersion) {
      res.status(401).json({ error: 'Session invalidated after security update.' });
      return;
    }

    const accessToken = signJwt(
      {
        sub: String(user.id),
        sessionId: String(session.id),
        username: String(user.username),
        accountType: user.account_type as 'personal' | 'organization' | 'team',
        officialRole: user.official_role ? String(user.official_role) : null,
        organizationId: user.organization_id ? String(user.organization_id) : null,
        tokenVersion: Number(user.token_version),
        type: 'access',
      },
      3600,
    );

    res.json({ accessToken, expiresIn: 3600 });
  });

  router.post('/logout', requireAuth(db), (req, res) => {
    const user = req.authUser!;
    db.prepare('UPDATE sessions SET revoked_at = ? WHERE id = ?').run(new Date().toISOString(), user.sessionId);
    writeAuditLog(db, user.id, user.username, 'logout', 'session', user.sessionId);
    res.json({ ok: true });
  });

  // Real Google OAuth 2.0 URL with select_account prompt (no fake Google login screen)
  router.get('/google/url', (req, res) => {
    const clientId = process.env.GOOGLE_CLIENT_ID;
    const { apiBaseUrl } = resolveRequestBaseUrls(req);
    const redirectUri =
      process.env.GOOGLE_REDIRECT_URI && !/localhost/i.test(apiBaseUrl)
        ? `${apiBaseUrl}/api/auth/google/callback`
        : process.env.GOOGLE_REDIRECT_URI || `${apiBaseUrl}/api/auth/google/callback`;
    if (!clientId || !process.env.GOOGLE_CLIENT_SECRET) {
      res.status(503).json({
        configured: false,
        error: 'Google OAuth 2.0 is not configured on the server (GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET missing).',
      });
      return;
    }
    const state = crypto.randomBytes(16).toString('hex');
    const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
    url.searchParams.set('client_id', clientId);
    url.searchParams.set('redirect_uri', redirectUri);
    url.searchParams.set('response_type', 'code');
    url.searchParams.set('scope', 'openid email profile');
    url.searchParams.set('prompt', 'select_account');
    url.searchParams.set('access_type', 'offline');
    url.searchParams.set('state', state);
    res.json({ configured: true, url: url.toString(), state });
  });

  router.get('/google/callback', async (req, res) => {
    if (req.query.error) {
      res.status(400).send(`Google sign-in cancelled or denied: ${String(req.query.error)}`);
      return;
    }
    const code = String(req.query.code || '');
    if (!code) {
      res.status(400).send('Google OAuth callback missing authorization code.');
      return;
    }
    try {
      const { appBaseUrl, apiBaseUrl } = resolveRequestBaseUrls(req);
      const redirectUri =
        process.env.GOOGLE_REDIRECT_URI && !/localhost/i.test(apiBaseUrl)
          ? `${apiBaseUrl}/api/auth/google/callback`
          : process.env.GOOGLE_REDIRECT_URI || `${apiBaseUrl}/api/auth/google/callback`;
      const identity = await exchangeAndVerifyGoogleCode(db, code, redirectUri);
      const user = linkOrCreateOidcAccount(db, identity);
      const tokens = issueSessionTokens(db, user, req.ip || '', String(req.headers['user-agent'] || ''));
      writeAuditLog(db, String(user.id), String(user.username), 'google_oidc_login', 'session', null);
      res.redirect(
        `${appBaseUrl}/?oauthAccess=${encodeURIComponent(tokens.accessToken)}&oauthRefresh=${encodeURIComponent(tokens.refreshToken)}`,
      );
    } catch (err) {
      res.status(400).send(err instanceof Error ? err.message : 'Google OAuth error');
    }
  });

  // Microsoft Entra / Graph OAuth URL & Callback (MSAL-compatible OIDC middleware)
  router.get('/microsoft/url', (req, res) => {
    const clientId = process.env.MICROSOFT_CLIENT_ID;
    const tenant = process.env.MICROSOFT_TENANT_ID || 'common';
    const { apiBaseUrl } = resolveRequestBaseUrls(req);
    if (!clientId || !process.env.MICROSOFT_CLIENT_SECRET) {
      res.status(503).json({
        configured: false,
        error: 'Microsoft Entra ID / MSAL OAuth is not configured (MICROSOFT_CLIENT_ID / MICROSOFT_CLIENT_SECRET missing).',
      });
      return;
    }
    const url = new URL(`https://login.microsoftonline.com/${encodeURIComponent(tenant)}/oauth2/v2.0/authorize`);
    url.searchParams.set('client_id', clientId);
    url.searchParams.set('response_type', 'code');
    url.searchParams.set('redirect_uri', `${apiBaseUrl}/api/auth/microsoft/callback`);
    url.searchParams.set('scope', 'openid profile email User.Read');
    url.searchParams.set('prompt', 'select_account');
    res.json({ configured: true, url: url.toString() });
  });

  router.get('/microsoft/callback', async (req, res) => {
    if (req.query.error) {
      res.status(400).send(`Microsoft sign-in cancelled or denied: ${String(req.query.error)}`);
      return;
    }
    const code = String(req.query.code || '');
    if (!code) {
      res.status(400).send('Microsoft OAuth callback missing authorization code.');
      return;
    }
    try {
      const { appBaseUrl, apiBaseUrl } = resolveRequestBaseUrls(req);
      const identity = await exchangeAndVerifyMicrosoftCode(db, code, `${apiBaseUrl}/api/auth/microsoft/callback`);
      const user = linkOrCreateOidcAccount(db, identity);
      const tokens = issueSessionTokens(db, user, req.ip || '', String(req.headers['user-agent'] || ''));
      writeAuditLog(db, String(user.id), String(user.username), 'microsoft_oidc_login', 'session', null);
      res.redirect(
        `${appBaseUrl}/?oauthAccess=${encodeURIComponent(tokens.accessToken)}&oauthRefresh=${encodeURIComponent(tokens.refreshToken)}`,
      );
    } catch (err) {
      res.status(400).send(err instanceof Error ? err.message : 'Microsoft OAuth error');
    }
  });

  // GitHub OAuth URL & Callback
  router.get('/github/url', (req, res) => {
    const clientId = process.env.GITHUB_CLIENT_ID;
    const { apiBaseUrl } = resolveRequestBaseUrls(req);
    if (!clientId || !process.env.GITHUB_CLIENT_SECRET) {
      res.status(503).json({
        configured: false,
        error: 'GitHub OAuth is not configured (GITHUB_CLIENT_ID / GITHUB_CLIENT_SECRET missing).',
      });
      return;
    }
    const url = new URL('https://github.com/login/oauth/authorize');
    url.searchParams.set('client_id', clientId);
    url.searchParams.set('redirect_uri', `${apiBaseUrl}/api/auth/github/callback`);
    url.searchParams.set('scope', 'read:user user:email repo');
    res.json({ configured: true, url: url.toString() });
  });

  router.get('/github/callback', async (req, res) => {
    const code = String(req.query.code || '');
    const clientId = process.env.GITHUB_CLIENT_ID;
    const clientSecret = process.env.GITHUB_CLIENT_SECRET;
    const { appBaseUrl, apiBaseUrl } = resolveRequestBaseUrls(req);
    if (!code || !clientId || !clientSecret) {
      res.status(400).send('GitHub OAuth callback missing code or server configuration.');
      return;
    }

    const started = Date.now();
    try {
      const tokenResp = await fetch('https://github.com/login/oauth/access_token', {
        method: 'POST',
        headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
        body: JSON.stringify({
          client_id: clientId,
          client_secret: clientSecret,
          code,
          redirect_uri: `${apiBaseUrl}/api/auth/github/callback`,
        }),
      });
      const tokenJson = (await tokenResp.json()) as { access_token?: string; error?: string };
      if (!tokenJson.access_token) {
        recordProviderCall(db, {
          providerId: 'github-api',
          operation: 'oauth_callback',
          statusCode: 400,
          latencyMs: Date.now() - started,
          success: false,
          errorMessage: tokenJson.error || 'Missing access_token',
        });
        res.status(400).send(`GitHub OAuth failed: ${tokenJson.error || 'No token returned'}`);
        return;
      }

      const [userResp, emailsResp] = await Promise.all([
        fetch('https://api.github.com/user', {
          headers: { Authorization: `Bearer ${tokenJson.access_token}`, Accept: 'application/vnd.github+json' },
        }),
        fetch('https://api.github.com/user/emails', {
          headers: { Authorization: `Bearer ${tokenJson.access_token}`, Accept: 'application/vnd.github+json' },
        }),
      ]);

      const ghUser = (await userResp.json()) as { id: number; login: string; name?: string; email?: string };
      const ghEmails = (await emailsResp.json().catch(() => [])) as Array<{
        email: string;
        primary: boolean;
        verified: boolean;
      }>;
      const primaryEmail = (
        ghEmails.find((e) => e.primary && e.verified)?.email ||
        ghEmails.find((e) => e.verified)?.email ||
        ghUser.email ||
        `${ghUser.login}@users.noreply.github.com`
      ).toLowerCase();

      recordProviderCall(db, {
        providerId: 'github-api',
        operation: 'oauth_user_profile',
        statusCode: 200,
        latencyMs: Date.now() - started,
        success: true,
      });

      let user = db
        .prepare('SELECT * FROM users WHERE LOWER(email) = LOWER(?)')
        .get(primaryEmail) as Record<string, unknown> | undefined;
      const now = new Date().toISOString();
      if (!user) {
        const userId = newId('usr');
        const genUsername = normalizeUsernameCandidate(ghUser.name || ghUser.login, db);
        db.prepare(`
          INSERT INTO users (
            id, full_name, username, email, email_verified, account_type,
            is_official_team, rbac_level, permissions_json, status, created_at, updated_at
          ) VALUES (?, ?, ?, ?, 1, 'personal', 0, 'user', '["project:own"]', 'active', ?, ?)
        `).run(userId, ghUser.name || ghUser.login, genUsername, primaryEmail, now, now);
        user = db.prepare('SELECT * FROM users WHERE id = ?').get(userId) as Record<string, unknown>;
      }

      const tokens = issueSessionTokens(db, user, req.ip || '', String(req.headers['user-agent'] || ''));
      res.redirect(
        `${appBaseUrl}/?oauthAccess=${encodeURIComponent(tokens.accessToken)}&oauthRefresh=${encodeURIComponent(tokens.refreshToken)}`,
      );
    } catch (err) {
      res.status(500).send(err instanceof Error ? err.message : 'GitHub OAuth error');
    }
  });

  // Helper: verifies OTP code against newest active unexpired OTPs (prevents resend race failures)
  function verifyActiveOtpRow(
    userId: string,
    email: string,
    purpose: string,
    rawCode: string,
  ): { ok: true; rowId: string } | { ok: false; status: number; error: string } {
    const cleanCode = rawCode.replace(/\D/g, '');
    if (cleanCode.length !== 6) {
      return { ok: false, status: 400, error: 'Enter the valid 6-digit verification code.' };
    }
    const rows = db
      .prepare(
        `SELECT * FROM passwordOtps
         WHERE user_id = ? AND LOWER(email) = LOWER(?) AND purpose = ? AND used_at IS NULL
         ORDER BY created_at DESC LIMIT 5`,
      )
      .all(userId, email, purpose) as Array<Record<string, unknown>>;

    if (rows.length === 0) {
      return { ok: false, status: 400, error: 'No active verification OTP found. Click "Verify Email" first.' };
    }
    const nowMs = Date.now();
    const validRows = rows.filter((r) => new Date(String(r.expires_at)).getTime() > nowMs);
    if (validRows.length === 0) {
      return { ok: false, status: 400, error: 'OTP has expired. Request a new OTP.' };
    }
    const newest = validRows[0];
    if (Number(newest.attempts) >= Number(newest.max_attempts)) {
      return { ok: false, status: 429, error: 'Too many OTP attempts. Request a new OTP.' };
    }
    for (const r of validRows) {
      if (Number(r.attempts) < Number(r.max_attempts) && verifyOtpHash(cleanCode, String(r.salt), String(r.otp_hash))) {
        return { ok: true, rowId: String(r.id) };
      }
    }
    db.prepare('UPDATE passwordOtps SET attempts = attempts + 1 WHERE id = ?').run(String(newest.id));
    return { ok: false, status: 400, error: 'Incorrect OTP. Please double-check the latest email code and try again.' };
  }

  // NEW STREAMLINED SIGN-UP FLOW: Step 1 — Name + Role + Email -> Send Verification OTP (Works for ALL roles)
  router.post('/signup/send-otp', async (req, res) => {
    const schema = z.object({
      fullName: z.string().trim().min(2).max(100),
      role: z.string().trim().min(2).max(80),
      email: z.string().trim().email(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Valid name, role, and email are required.' });
      return;
    }

    const email = parsed.data.email.toLowerCase();
    const existing = db.prepare('SELECT id FROM users WHERE LOWER(email) = LOWER(?)').get(email);
    if (existing) {
      res.status(409).json({ error: 'An account with this email already exists. Please use Sign In or Recovery.' });
      return;
    }

    const otpId = newId('otp');
    const otp = generateSecureOtp();
    const salt = crypto.randomBytes(12).toString('hex');
    const now = new Date().toISOString();
    const expiresAt = new Date(Date.now() + SERVER_CONFIG.otpTtlMinutes * 60_000).toISOString();
    const pendingKey = `pending:${email}`;

    db.prepare(`
      INSERT INTO passwordOtps (id, user_id, email, otp_hash, salt, purpose, max_attempts, expires_at, created_at)
      VALUES (?, ?, ?, ?, ?, 'signup_email_otp', ?, ?, ?)
    `).run(otpId, pendingKey, email, hashOtp(otp, salt), salt, SERVER_CONFIG.otpMaxAttempts, expiresAt, now);

    const mail = await sendOfficialEmail(db, {
      recipientEmail: email,
      emailType: 'email_verification',
      dedupKey: `signup_otp:${otpId}`,
      bodyHtmlContent: `<p>Hello <strong>${parsed.data.fullName}</strong> (${parsed.data.role}),</p><p>Your ClariScope AI email verification OTP is: <strong style="font-size:22px;letter-spacing:4px;">${otp}</strong></p><p>Valid for ${SERVER_CONFIG.otpTtlMinutes} minutes.</p>`,
      bodyTextContent: `Hello ${parsed.data.fullName} (${parsed.data.role}), your ClariScope AI verification OTP is: ${otp}`,
    });

    writeAuditLog(db, null, email, 'signup_otp_requested', 'email', email, {
      role: parsed.data.role,
      deliveryStatus: mail.status,
    });

    res.json({
      otpSent: true,
      emailDelivered: mail.status === 'sent',
      email,
      deliveryStatus: mail.status,
      message:
        mail.status === 'sent'
          ? `Verification OTP sent from ${ORG_IDENTITY.contactEmail} to ${email}.`
          : mail.errorMessage || `Verification OTP queued for ${email} (Gmail OAuth / App Password not yet configured).`,
    });
  });

  // NEW STREAMLINED SIGN-UP FLOW: Step 2 — Verify OTP -> Auto-Generate Username & Password -> Email Credentials
  router.post('/signup/complete', async (req, res) => {
    const schema = z.object({
      fullName: z.string().trim().min(2).max(100),
      role: z.string().trim().min(2).max(80),
      email: z.string().trim().email(),
      otp: z.string().trim().min(4).max(12),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid verification payload.' });
      return;
    }

    const email = parsed.data.email.toLowerCase();
    const pendingKey = `pending:${email}`;
    const existing = db.prepare('SELECT id FROM users WHERE LOWER(email) = LOWER(?)').get(email);
    if (existing) {
      res.status(409).json({ error: 'Account already exists. Please sign in.' });
      return;
    }

    const check = verifyActiveOtpRow(pendingKey, email, 'signup_email_otp', parsed.data.otp);
    if (!check.ok) {
      res.status(check.status).json({ error: check.error });
      return;
    }

    const now = new Date().toISOString();
    db.prepare("UPDATE passwordOtps SET used_at = ? WHERE user_id = ? AND purpose = 'signup_email_otp' AND used_at IS NULL").run(now, pendingKey);

    const userId = newId('usr');
    const autoUsername = normalizeUsernameCandidate(parsed.data.fullName, db);
    const autoPassword = `Clari#${crypto.randomBytes(5).toString('hex')}`;

    db.prepare(`
      INSERT INTO users (
        id, full_name, username, email, email_verified, password_hash,
        account_type, is_official_team, rbac_level, permissions_json,
        profile_title, status, created_at, updated_at
      ) VALUES (?, ?, ?, ?, 1, ?, 'personal', 0, 'user', '["project:own"]', ?, 'active', ?, ?)
    `).run(
      userId,
      parsed.data.fullName,
      autoUsername,
      email,
      hashPassword(autoPassword),
      parsed.data.role,
      now,
      now,
    );

    const welcomeMail = await sendOfficialEmail(db, {
      recipientEmail: email,
      emailType: 'registration_confirmation',
      subject: 'Welcome to ClariScope AI — Account Created & Your Sign-In Credentials',
      dedupKey: `signup_creds:${userId}`,
      userId,
      bodyHtmlContent: `
        <p>Hello <strong>${parsed.data.fullName}</strong>,</p>
        <p>You have successfully created your ClariScope AI account (${parsed.data.role}).</p>
        <p><strong>Your Sign-In Credentials:</strong></p>
        <ul>
          <li><strong>Username / User ID:</strong> <code>${autoUsername}</code></li>
          <li><strong>Password:</strong> <code>${autoPassword}</code></li>
        </ul>
        <p>Please sign in with these credentials at ClariScope AI.</p>
      `,
      bodyTextContent: `You have successfully created your ClariScope AI account.\nRole: ${parsed.data.role}\nUsername: ${autoUsername}\nPassword: ${autoPassword}\nSign in with these credentials.`,
    });

    writeAuditLog(db, userId, autoUsername, 'signup_completed_with_auto_credentials', 'user', userId, {
      role: parsed.data.role,
      emailStatus: welcomeMail.status,
    });

    res.status(201).json({
      created: true,
      email,
      deliveryStatus: welcomeMail.status,
      deliveryError: welcomeMail.errorMessage,
      message:
        welcomeMail.status === 'sent'
          ? 'You have successfully created an account, we have sent you an email. Sign in with those credentials.'
          : `You have successfully created an account. Credentials email could not be sent yet (${welcomeMail.errorMessage || 'awaiting Gmail configuration'}). Configure Gmail OAuth / App Password and click Resend.`,
    });
  });

  // ORGANIZATION STREAMLINED OTP SIGN-UP: No manual password or confirm password; Name + Role + Org + Org Email + Optional Team Name + User Org Email -> OTP -> Auto Credentials
  router.post('/signup/org/send-otp', async (req, res) => {
    const schema = z.object({
      organizationName: z.string().trim().min(2).max(120),
      organizationEmail: z.string().trim().email(),
      teamName: z.string().trim().max(120).optional(),
      fullName: z.string().trim().min(2).max(100),
      role: z.string().trim().min(2).max(80),
      email: z.string().trim().email(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Organization name, organization email, your name, role, and user email are required.' });
      return;
    }

    const email = parsed.data.email.toLowerCase();
    const existing = db.prepare('SELECT id FROM users WHERE LOWER(email) = LOWER(?)').get(email);
    if (existing) {
      res.status(409).json({ error: 'An account with this user email already exists. Please Sign In.' });
      return;
    }

    const otpId = newId('otp');
    const otp = generateSecureOtp();
    const salt = crypto.randomBytes(12).toString('hex');
    const now = new Date().toISOString();
    const expiresAt = new Date(Date.now() + SERVER_CONFIG.otpTtlMinutes * 60_000).toISOString();
    const pendingKey = `pending_org:${email}`;

    db.prepare(`
      INSERT INTO passwordOtps (id, user_id, email, otp_hash, salt, purpose, max_attempts, expires_at, created_at)
      VALUES (?, ?, ?, ?, ?, 'org_signup_email_otp', ?, ?, ?)
    `).run(otpId, pendingKey, email, hashOtp(otp, salt), salt, SERVER_CONFIG.otpMaxAttempts, expiresAt, now);

    const teamInfo = parsed.data.teamName?.trim() ? ` (Team: ${parsed.data.teamName.trim()})` : '';
    const mail = await sendOfficialEmail(db, {
      recipientEmail: email,
      emailType: 'email_verification',
      dedupKey: `org_signup_otp:${otpId}`,
      bodyHtmlContent: `<p>Hello <strong>${parsed.data.fullName}</strong> (${parsed.data.role} · <strong>${parsed.data.organizationName}</strong>${teamInfo}),</p><p>Your ClariScope AI organization verification OTP is: <strong style="font-size:22px;letter-spacing:4px;">${otp}</strong></p><p>Valid for ${SERVER_CONFIG.otpTtlMinutes} minutes.</p>`,
      bodyTextContent: `Hello ${parsed.data.fullName}, your ClariScope AI organization verification OTP for ${parsed.data.organizationName} is: ${otp}`,
    });

    writeAuditLog(db, null, email, 'org_signup_otp_requested', 'email', email, {
      organizationName: parsed.data.organizationName,
      role: parsed.data.role,
      deliveryStatus: mail.status,
    });

    res.json({
      otpSent: true,
      emailDelivered: mail.status === 'sent',
      email,
      deliveryStatus: mail.status,
      message:
        mail.status === 'sent'
          ? `Verification OTP sent from ${ORG_IDENTITY.contactEmail} to ${email}.`
          : mail.errorMessage || `Verification OTP queued for ${email} (Gmail OAuth / App Password not yet configured).`,
    });
  });

  router.post('/signup/org/complete', async (req, res) => {
    const schema = z.object({
      organizationName: z.string().trim().min(2).max(120),
      organizationEmail: z.string().trim().email(),
      teamName: z.string().trim().max(120).optional(),
      fullName: z.string().trim().min(2).max(100),
      role: z.string().trim().min(2).max(80),
      email: z.string().trim().email(),
      otp: z.string().trim().min(4).max(12),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid organization verification payload.' });
      return;
    }

    const email = parsed.data.email.toLowerCase();
    const pendingKey = `pending_org:${email}`;
    const existing = db.prepare('SELECT id FROM users WHERE LOWER(email) = LOWER(?)').get(email);
    if (existing) {
      res.status(409).json({ error: 'Account already exists. Please sign in.' });
      return;
    }

    const check = verifyActiveOtpRow(pendingKey, email, 'org_signup_email_otp', parsed.data.otp);
    if (!check.ok) {
      res.status(check.status).json({ error: check.error });
      return;
    }

    const now = new Date().toISOString();
    db.prepare("UPDATE passwordOtps SET used_at = ? WHERE user_id = ? AND purpose = 'org_signup_email_otp' AND used_at IS NULL").run(now, pendingKey);

    const orgId = newId('org');
    const userId = newId('usr');
    const autoUsername = normalizeUsernameCandidate(parsed.data.fullName, db);
    const autoPassword = `Clari#${crypto.randomBytes(5).toString('hex')}`;
    const teamLabel = parsed.data.teamName?.trim() || '';

    db.prepare(`
      INSERT INTO organizations (
        id, name, email, contact_phone, contact_details, owner_user_id, member_limit, status, created_at, updated_at
      ) VALUES (?, ?, ?, '', ?, ?, 15, 'active', ?, ?)
    `).run(
      orgId,
      parsed.data.organizationName,
      parsed.data.organizationEmail.toLowerCase(),
      teamLabel ? `Team: ${teamLabel}` : '',
      userId,
      now,
      now,
    );

    db.prepare(`
      INSERT INTO users (
        id, full_name, username, email, email_verified, password_hash,
        account_type, is_official_team, rbac_level, permissions_json,
        organization_id, profile_title, status, created_at, updated_at
      ) VALUES (?, ?, ?, ?, 1, ?, 'organization', 0, 'org_admin', '["org:admin","project:org","project:own"]', ?, ?, 'active', ?, ?)
    `).run(
      userId,
      parsed.data.fullName,
      autoUsername,
      email,
      hashPassword(autoPassword),
      orgId,
      parsed.data.role,
      now,
      now,
    );

    db.prepare(`
      INSERT INTO organizationMembers (
        id, organization_id, user_id, full_name, email, username, assigned_role,
        permissions_json, invitation_status, invited_by, invited_at, accepted_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, '["org:admin","project:org"]', 'accepted', ?, ?, ?)
    `).run(newId('orgm'), orgId, userId, parsed.data.fullName, email, autoUsername, parsed.data.role, userId, now, now);

    const welcomeMail = await sendOfficialEmail(db, {
      recipientEmail: email,
      emailType: 'registration_confirmation',
      subject: `Welcome to ClariScope AI — ${parsed.data.organizationName} Credentials`,
      dedupKey: `org_signup_creds:${userId}`,
      userId,
      bodyHtmlContent: `
        <p>Hello <strong>${parsed.data.fullName}</strong>,</p>
        <p>Your organization account for <strong>${parsed.data.organizationName}</strong>${teamLabel ? ` (Team: <strong>${teamLabel}</strong>)` : ''} has been created (${parsed.data.role}).</p>
        <p><strong>Your Sign-In Credentials:</strong></p>
        <ul>
          <li><strong>Username / User ID:</strong> <code>${autoUsername}</code></li>
          <li><strong>Password:</strong> <code>${autoPassword}</code></li>
        </ul>
        <p>Sign in with these credentials at ClariScope AI.</p>
      `,
      bodyTextContent: `Organization ${parsed.data.organizationName}${teamLabel ? ` (${teamLabel})` : ''} created.\nRole: ${parsed.data.role}\nUsername: ${autoUsername}\nPassword: ${autoPassword}`,
    });

    if (parsed.data.organizationEmail.toLowerCase() !== email) {
      await sendOfficialEmail(db, {
        recipientEmail: parsed.data.organizationEmail.toLowerCase(),
        emailType: 'organization_registration_ack',
        dedupKey: `orgack:${orgId}`,
        userId,
        bodyHtmlContent: `<p>Organization <strong>${parsed.data.organizationName}</strong>${teamLabel ? ` (Team: ${teamLabel})` : ''} registered by <strong>${parsed.data.fullName}</strong> (${parsed.data.role}).</p>`,
        bodyTextContent: `Organization ${parsed.data.organizationName} registered on ClariScope AI.`,
      });
    }

    writeAuditLog(db, userId, autoUsername, 'org_signup_completed_with_auto_credentials', 'organization', orgId, {
      organizationName: parsed.data.organizationName,
      teamName: teamLabel || null,
      role: parsed.data.role,
      emailStatus: welcomeMail.status,
    });

    res.status(201).json({
      created: true,
      email,
      organizationId: orgId,
      organizationName: parsed.data.organizationName,
      deliveryStatus: welcomeMail.status,
      deliveryError: welcomeMail.errorMessage,
      message:
        welcomeMail.status === 'sent'
          ? 'You have successfully created an organization account, we have sent you an email. Sign in with those credentials.'
          : `Organization account created. Credentials email could not be sent yet (${welcomeMail.errorMessage || 'awaiting Gmail configuration'}). Click Resend once Gmail is configured.`,
    });
  });

  // Resend auto-generated credentials (issues a fresh password and sends via patilwork4@gmail.com)
  router.post('/signup/resend-credentials', async (req, res) => {
    const email = String(req.body?.email || '').trim().toLowerCase();
    if (!email) {
      res.status(400).json({ error: 'Email is required.' });
      return;
    }
    const user = db.prepare('SELECT * FROM users WHERE LOWER(email) = LOWER(?)').get(email) as
      | Record<string, unknown>
      | undefined;
    if (!user || Boolean(user.is_official_team)) {
      res.status(404).json({ error: 'Account not found for credentials resend.' });
      return;
    }

    const freshPassword = `Clari#${crypto.randomBytes(5).toString('hex')}`;
    const now = new Date().toISOString();
    db.prepare('UPDATE users SET password_hash = ?, token_version = token_version + 1, updated_at = ? WHERE id = ?').run(
      hashPassword(freshPassword),
      now,
      String(user.id),
    );

    const mail = await sendOfficialEmail(db, {
      recipientEmail: email,
      emailType: 'registration_confirmation',
      subject: 'ClariScope AI — Your Account Credentials (Resent)',
      userId: String(user.id),
      bodyHtmlContent: `
        <p>Hello <strong>${String(user.full_name)}</strong>,</p>
        <p>Here are your ClariScope AI sign-in credentials:</p>
        <ul>
          <li><strong>Username / User ID:</strong> <code>${String(user.username)}</code></li>
          <li><strong>Password:</strong> <code>${freshPassword}</code></li>
        </ul>
      `,
      bodyTextContent: `ClariScope AI Credentials\nUsername: ${String(user.username)}\nPassword: ${freshPassword}`,
    });

    res.json({
      deliveryStatus: mail.status,
      errorMessage: mail.errorMessage,
      message:
        mail.status === 'sent'
          ? `Credentials email resent from ${ORG_IDENTITY.contactEmail} to ${email}.`
          : mail.errorMessage || 'Could not send email yet — Gmail OAuth / App Password required.',
    });
  });

  router.post('/verify-email', requireAuth(db), (req, res) => {
    const code = String(req.body?.code || '').trim();
    const user = req.authUser!;
    if (!code) {
      res.status(400).json({ error: 'Verification code is required.' });
      return;
    }

    const row = db
      .prepare(
        `SELECT * FROM passwordOtps
         WHERE user_id = ? AND purpose = 'email_verification' AND used_at IS NULL
         ORDER BY created_at DESC LIMIT 1`,
      )
      .get(user.id) as Record<string, unknown> | undefined;

    if (!row || new Date(String(row.expires_at)).getTime() <= Date.now()) {
      res.status(400).json({ error: 'No active verification code found or code expired.' });
      return;
    }
    if (!verifyOtpHash(code, String(row.salt), String(row.otp_hash))) {
      db.prepare('UPDATE passwordOtps SET attempts = attempts + 1 WHERE id = ?').run(String(row.id));
      res.status(400).json({ error: 'Invalid verification code.' });
      return;
    }

    const now = new Date().toISOString();
    db.prepare('UPDATE passwordOtps SET used_at = ? WHERE id = ?').run(now, String(row.id));
    db.prepare('UPDATE users SET email_verified = 1, updated_at = ? WHERE id = ?').run(now, user.id);
    writeAuditLog(db, user.id, user.username, 'email_verified', 'user', user.id);
    res.json({ verified: true });
  });

  router.post('/resend-verification', requireAuth(db), async (req, res) => {
    const authUser = req.authUser!;
    if (!authUser.email) {
      res.status(400).json({ error: 'No email address is attached to this account.' });
      return;
    }
    const verifyOtp = generateSecureOtp();
    const salt = crypto.randomBytes(8).toString('hex');
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO passwordOtps (id, user_id, email, otp_hash, salt, purpose, max_attempts, expires_at, created_at)
      VALUES (?, ?, ?, ?, ?, 'email_verification', 5, ?, ?)
    `).run(
      newId('otp'),
      authUser.id,
      authUser.email,
      hashOtp(verifyOtp, salt),
      salt,
      new Date(Date.now() + 24 * 3600_000).toISOString(),
      now,
    );

    const outcome = await sendOfficialEmail(db, {
      recipientEmail: authUser.email,
      emailType: 'email_verification',
      dedupKey: `verify_resend:${authUser.id}`,
      userId: authUser.id,
      bodyHtmlContent: `<p>Your email verification code is: <strong>${verifyOtp}</strong></p>`,
      bodyTextContent: `Your ClariScope AI verification code is: ${verifyOtp}`,
    });
    res.json({ deliveryStatus: outcome.status, message: outcome.errorMessage || 'Verification code queued via patilwork4@gmail.com.' });
  });

  // REGULAR USER PASSWORD CHANGE: Step 1 — Request Email OTP via patilwork4@gmail.com
  router.post('/password-change/request-otp', requireAuth(db), async (req, res) => {
    const authUser = req.authUser!;
    const dbUser = db.prepare('SELECT * FROM users WHERE id = ?').get(authUser.id) as Record<string, unknown>;

    // Privileged 6 official team accounts MUST use team password-change flow, not regular OTP
    const isVerifiedTeam =
      Boolean(dbUser.is_official_team) &&
      dbUser.official_role !== null &&
      OFFICIAL_ROLES.has(String(dbUser.official_role) as (typeof OFFICIAL_TEAM_MEMBERS)[number]['officialRole']);

    if (isVerifiedTeam) {
      res.status(400).json({
        error: 'Official ClariScope AI team accounts use current-password re-authentication instead of regular-user email OTP.',
        useTeamFlow: true,
      });
      return;
    }

    if (!dbUser.email || !dbUser.email_verified) {
      res.status(403).json({
        error: 'Email verification is required before changing your password.',
        emailVerificationRequired: true,
      });
      return;
    }

    const schema = z.object({
      newPassword: z.string().min(8).max(128),
      confirmPassword: z.string().min(8).max(128),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'New password must be at least 8 characters.' });
      return;
    }
    if (parsed.data.newPassword !== parsed.data.confirmPassword) {
      res.status(400).json({ error: 'Passwords do not match.' });
      return;
    }

    // Resend cooldown check (60 seconds)
    const recent = db
      .prepare(
        `SELECT created_at FROM passwordOtps
         WHERE user_id = ? AND purpose = 'password_change'
         ORDER BY created_at DESC LIMIT 1`,
      )
      .get(authUser.id) as { created_at: string } | undefined;

    if (recent) {
      const elapsedSec = (Date.now() - new Date(recent.created_at).getTime()) / 1000;
      if (elapsedSec < SERVER_CONFIG.otpResendCooldownSeconds) {
        res.status(429).json({
          error: `Please wait ${Math.ceil(SERVER_CONFIG.otpResendCooldownSeconds - elapsedSec)}s before requesting another OTP.`,
        });
        return;
      }
    }

    const otp = generateSecureOtp();
    const salt = crypto.randomBytes(12).toString('hex');
    const otpId = newId('otp');
    const now = new Date().toISOString();
    const expiresAt = new Date(Date.now() + SERVER_CONFIG.otpTtlMinutes * 60_000).toISOString();

    db.prepare(`
      INSERT INTO passwordOtps (id, user_id, email, otp_hash, salt, purpose, max_attempts, expires_at, created_at)
      VALUES (?, ?, ?, ?, ?, 'password_change', ?, ?, ?)
    `).run(
      otpId,
      authUser.id,
      String(dbUser.email),
      hashOtp(otp, salt),
      salt,
      SERVER_CONFIG.otpMaxAttempts,
      expiresAt,
      now,
    );

    const mailOutcome = await sendOfficialEmail(db, {
      recipientEmail: String(dbUser.email),
      emailType: 'password_change_otp',
      dedupKey: `pw_otp:${otpId}`,
      userId: authUser.id,
      bodyHtmlContent: `<p>Your password-change OTP is: <strong style="font-size:22px;letter-spacing:4px;">${otp}</strong></p><p>Expires in ${SERVER_CONFIG.otpTtlMinutes} minutes. Single-use only.</p>`,
      bodyTextContent: `Your ClariScope AI password-change OTP is ${otp}. Expires in ${SERVER_CONFIG.otpTtlMinutes} minutes.`,
    });

    writeAuditLog(db, authUser.id, authUser.username, 'password_change_otp_requested', 'user', authUser.id, {
      deliveryStatus: mailOutcome.status,
      sender: ORG_IDENTITY.contactEmail,
    });

    res.json({
      otpId,
      expiresAt,
      sender: ORG_IDENTITY.contactEmail,
      deliveryStatus: mailOutcome.status,
      message:
        mailOutcome.status === 'sent'
          ? `OTP sent via ${ORG_IDENTITY.contactEmail} to ${dbUser.email}.`
          : mailOutcome.errorMessage,
    });
  });

  // REGULAR USER PASSWORD CHANGE: Step 2 — Verify OTP & Apply Password Change
  router.post('/password-change/confirm', requireAuth(db), async (req, res) => {
    const authUser = req.authUser!;
    const dbUser = db.prepare('SELECT * FROM users WHERE id = ?').get(authUser.id) as Record<string, unknown>;

    const isVerifiedTeam =
      Boolean(dbUser.is_official_team) &&
      dbUser.official_role !== null &&
      OFFICIAL_ROLES.has(String(dbUser.official_role) as (typeof OFFICIAL_TEAM_MEMBERS)[number]['officialRole']);

    if (isVerifiedTeam) {
      res.status(400).json({ error: 'Official team accounts must use /api/auth/password-change/team.' });
      return;
    }

    const schema = z.object({
      otp: z.string().trim().regex(/^\d{6}$/, 'OTP must be 6 digits'),
      newPassword: z.string().min(8).max(128),
      confirmPassword: z.string().min(8).max(128),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid OTP submission' });
      return;
    }
    if (parsed.data.newPassword !== parsed.data.confirmPassword) {
      res.status(400).json({ error: 'Passwords do not match.' });
      return;
    }

    const otpRow = db
      .prepare(
        `SELECT * FROM passwordOtps
         WHERE user_id = ? AND purpose = 'password_change' AND used_at IS NULL
         ORDER BY created_at DESC LIMIT 1`,
      )
      .get(authUser.id) as Record<string, unknown> | undefined;

    if (!otpRow) {
      res.status(400).json({ error: 'No active password-change OTP found. Please request a new OTP.' });
      return;
    }
    if (new Date(String(otpRow.expires_at)).getTime() <= Date.now()) {
      res.status(400).json({ error: 'OTP has expired. Please request a new OTP.' });
      return;
    }
    if (Number(otpRow.attempts) >= Number(otpRow.max_attempts)) {
      res.status(429).json({ error: 'Maximum OTP verification attempts exceeded. Request a new OTP.' });
      return;
    }

    if (!verifyOtpHash(parsed.data.otp, String(otpRow.salt), String(otpRow.otp_hash))) {
      db.prepare('UPDATE passwordOtps SET attempts = attempts + 1 WHERE id = ?').run(String(otpRow.id));
      writeAuditLog(db, authUser.id, authUser.username, 'password_change_otp_failed', 'user', authUser.id);
      res.status(400).json({ error: 'Incorrect OTP.' });
      return;
    }

    const now = new Date().toISOString();
    db.prepare('UPDATE passwordOtps SET used_at = ? WHERE id = ?').run(now, String(otpRow.id));
    db.prepare('UPDATE users SET password_hash = ?, token_version = token_version + 1, updated_at = ? WHERE id = ?').run(
      hashPassword(parsed.data.newPassword),
      now,
      authUser.id,
    );
    // Invalidate all existing sessions
    db.prepare('UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL').run(now, authUser.id);

    if (dbUser.email) {
      await sendOfficialEmail(db, {
        recipientEmail: String(dbUser.email),
        emailType: 'password_change_otp',
        subject: 'ClariScope AI — Your Password Was Changed',
        dedupKey: `pw_changed:${authUser.id}:${now.slice(0, 16)}`,
        userId: authUser.id,
        bodyHtmlContent: `<p>Your password for <strong>${authUser.username}</strong> was changed after OTP verification. All previous sessions have been signed out.</p>`,
        bodyTextContent: `Your ClariScope AI password for ${authUser.username} was changed.`,
      });
    }

    writeAuditLog(db, authUser.id, authUser.username, 'password_changed_with_otp', 'user', authUser.id);
    const updatedUser = db.prepare('SELECT * FROM users WHERE id = ?').get(authUser.id) as Record<string, unknown>;
    const tokens = issueSessionTokens(db, updatedUser, req.ip || '', String(req.headers['user-agent'] || ''));

    res.json({
      passwordChanged: true,
      sessionsInvalidated: true,
      ...tokens,
      user: sanitizeUser(updatedUser),
    });
  });

  // OFFICIAL 6 TEAM ACCOUNTS PASSWORD CHANGE EXCEPTION (verified role + current password + optional TOTP MFA)
  router.post('/password-change/team', requireAuth(db), (req, res) => {
    const authUser = req.authUser!;
    const dbUser = db.prepare('SELECT * FROM users WHERE id = ?').get(authUser.id) as Record<string, unknown>;

    const isVerifiedOfficialMember =
      Boolean(dbUser.is_official_team) &&
      dbUser.official_role !== null &&
      OFFICIAL_ROLES.has(String(dbUser.official_role) as (typeof OFFICIAL_TEAM_MEMBERS)[number]['officialRole']) &&
      OFFICIAL_TEAM_MEMBERS.some((m) => m.id === String(dbUser.id) && m.officialRole === String(dbUser.official_role));

    if (!isVerifiedOfficialMember) {
      res.status(403).json({
        error: 'Team password-change exception applies exclusively to verified official ClariScope AI team accounts.',
      });
      return;
    }

    const schema = z.object({
      currentPassword: z.string().min(1),
      newPassword: z.string().min(10).max(128),
      confirmPassword: z.string().min(10).max(128),
      totpCode: z.string().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Team password must be at least 10 characters.' });
      return;
    }
    if (parsed.data.newPassword !== parsed.data.confirmPassword) {
      res.status(400).json({ error: 'Passwords do not match.' });
      return;
    }
    if (!dbUser.password_hash || !verifyPassword(parsed.data.currentPassword, String(dbUser.password_hash))) {
      writeAuditLog(db, authUser.id, authUser.username, 'team_password_reauth_failed', 'user', authUser.id);
      res.status(401).json({ error: 'Current password verification failed.' });
      return;
    }
    if (Boolean(dbUser.mfa_enabled) && dbUser.mfa_secret) {
      if (!parsed.data.totpCode || !verifyTotpCode(String(dbUser.mfa_secret), parsed.data.totpCode)) {
        res.status(401).json({ error: 'Valid 6-digit Authenticator MFA code is required.' });
        return;
      }
    }

    const now = new Date().toISOString();
    db.prepare('UPDATE users SET password_hash = ?, token_version = token_version + 1, updated_at = ? WHERE id = ?').run(
      hashPassword(parsed.data.newPassword),
      now,
      authUser.id,
    );
    db.prepare('UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL').run(now, authUser.id);

    writeAuditLog(db, authUser.id, authUser.username, 'team_password_changed_without_email_otp', 'user', authUser.id, {
      officialRole: dbUser.official_role,
      mfaVerified: Boolean(dbUser.mfa_enabled),
    });

    const updatedUser = db.prepare('SELECT * FROM users WHERE id = ?').get(authUser.id) as Record<string, unknown>;
    const tokens = issueSessionTokens(db, updatedUser, req.ip || '', String(req.headers['user-agent'] || ''));
    res.json({
      passwordChanged: true,
      teamExceptionApplied: true,
      sessionsInvalidated: true,
      ...tokens,
      user: sanitizeUser(updatedUser),
    });
  });

  // Forgot password & account recovery (accepts registered email or @ClariScopeAI username)
  router.post('/forgot-password', async (req, res) => {
    const rawIdentifier = String(req.body?.identifier || req.body?.email || '').trim().toLowerCase();
    if (!rawIdentifier) {
      res.status(400).json({ error: 'Registered email or username is required.' });
      return;
    }
    const user = db
      .prepare('SELECT * FROM users WHERE LOWER(email) = LOWER(?) OR LOWER(username) = LOWER(?)')
      .get(rawIdentifier, rawIdentifier) as Record<string, unknown> | undefined;

    if (!user || !user.email) {
      res.status(404).json({
        error: 'No account with a verified/registered email matched that address or username.',
      });
      return;
    }

    const recipientEmail = String(user.email).toLowerCase();
    const otpId = newId('otp');
    const resetOtp = generateSecureOtp();
    const salt = crypto.randomBytes(12).toString('hex');
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO passwordOtps (id, user_id, email, otp_hash, salt, purpose, max_attempts, expires_at, created_at)
      VALUES (?, ?, ?, ?, ?, 'password_reset', 5, ?, ?)
    `).run(
      otpId,
      String(user.id),
      recipientEmail,
      hashOtp(resetOtp, salt),
      salt,
      new Date(Date.now() + 15 * 60_000).toISOString(),
      now,
    );

    const mail = await sendOfficialEmail(db, {
      recipientEmail,
      emailType: 'password_reset',
      dedupKey: `pw_reset:${otpId}`,
      userId: String(user.id),
      bodyHtmlContent: `<p>Hello <strong>${String(user.full_name)}</strong> (${String(user.username)}),</p><p>Your account recovery code is: <strong style="font-size:22px;letter-spacing:4px;">${resetOtp}</strong> (valid for 15 minutes).</p>`,
      bodyTextContent: `Your ClariScope AI password recovery code for ${String(user.username)} is: ${resetOtp}`,
    });

    writeAuditLog(db, String(user.id), String(user.username), 'password_reset_requested', 'user', String(user.id), {
      deliveryStatus: mail.status,
    });

    if (mail.status !== 'sent') {
      res.status(502).json({
        ok: false,
        deliveryStatus: mail.status,
        error: mail.errorMessage || `Could not send recovery code via ${ORG_IDENTITY.contactEmail}.`,
      });
      return;
    }

    res.json({
      ok: true,
      deliveryStatus: mail.status,
      email: recipientEmail,
      message: `Recovery code sent from ${ORG_IDENTITY.contactEmail} to ${recipientEmail}.`,
    });
  });

  router.post('/reset-password', (req, res) => {
    const schema = z.object({
      email: z.string().trim().min(2),
      code: z.string().trim().min(4).max(12),
      newPassword: z.string().min(8).max(128),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Valid email/username, 6-digit recovery code, and 8+ character password required.' });
      return;
    }
    const { email: identifier, code, newPassword } = parsed.data;
    const user = db
      .prepare('SELECT * FROM users WHERE LOWER(email) = LOWER(?) OR LOWER(username) = LOWER(?)')
      .get(identifier, identifier) as Record<string, unknown> | undefined;
    if (!user || !user.email) {
      res.status(400).json({ error: 'Invalid recovery request — user not found.' });
      return;
    }

    const check = verifyActiveOtpRow(String(user.id), String(user.email), 'password_reset', code);
    if (!check.ok) {
      res.status(check.status).json({ error: check.error });
      return;
    }

    const now = new Date().toISOString();
    db.prepare("UPDATE passwordOtps SET used_at = ? WHERE user_id = ? AND purpose = 'password_reset' AND used_at IS NULL").run(
      now,
      String(user.id),
    );
    db.prepare('UPDATE users SET password_hash = ?, token_version = token_version + 1, updated_at = ? WHERE id = ?').run(
      hashPassword(newPassword),
      now,
      String(user.id),
    );
    db.prepare('UPDATE sessions SET revoked_at = ? WHERE user_id = ?').run(now, String(user.id));
    writeAuditLog(db, String(user.id), String(user.username), 'password_reset_completed', 'user', String(user.id));
    res.json({ ok: true, username: String(user.username) });
  });

  // Authenticator MFA setup for privileged accounts (or users)
  router.post('/mfa/setup', requireAuth(db), (req, res) => {
    const authUser = req.authUser!;
    const secret = generateBase32Secret();
    db.prepare('UPDATE users SET mfa_secret = ?, updated_at = ? WHERE id = ?').run(
      secret,
      new Date().toISOString(),
      authUser.id,
    );
    const otpauthUrl = `otpauth://totp/ClariScopeAI:${encodeURIComponent(authUser.username)}?secret=${secret}&issuer=ClariScopeAI`;
    res.json({ secret, otpauthUrl });
  });

  router.post('/mfa/enable', requireAuth(db), (req, res) => {
    const authUser = req.authUser!;
    const code = String(req.body?.code || '').trim();
    const row = db.prepare('SELECT mfa_secret FROM users WHERE id = ?').get(authUser.id) as { mfa_secret: string | null };
    if (!row?.mfa_secret || !verifyTotpCode(row.mfa_secret, code)) {
      res.status(400).json({ error: 'Invalid 6-digit authenticator code.' });
      return;
    }
    db.prepare('UPDATE users SET mfa_enabled = 1, updated_at = ? WHERE id = ?').run(
      new Date().toISOString(),
      authUser.id,
    );
    writeAuditLog(db, authUser.id, authUser.username, 'mfa_enabled', 'user', authUser.id);
    res.json({ mfaEnabled: true });
  });

  router.get('/me', requireAuth(db), (req, res) => {
    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.authUser!.id) as Record<string, unknown>;
    const organization = user.organization_id
      ? db.prepare('SELECT * FROM organizations WHERE id = ?').get(String(user.organization_id))
      : null;
    res.json({ user: sanitizeUser(user), organization });
  });

  router.patch('/profile', requireAuth(db), (req, res) => {
    const schema = z.object({
      fullName: z.string().trim().min(2).max(100).optional(),
      profileTitle: z.string().max(120).optional(),
      profileBio: z.string().max(500).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid profile update.' });
      return;
    }
    const authUser = req.authUser!;
    const current = db.prepare('SELECT * FROM users WHERE id = ?').get(authUser.id) as Record<string, unknown>;
    db.prepare('UPDATE users SET full_name = ?, profile_title = ?, profile_bio = ?, updated_at = ? WHERE id = ?').run(
      parsed.data.fullName ?? String(current.full_name || ''),
      parsed.data.profileTitle ?? String(current.profile_title || ''),
      parsed.data.profileBio ?? String(current.profile_bio || ''),
      new Date().toISOString(),
      authUser.id,
    );
    const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(authUser.id) as Record<string, unknown>;
    res.json({ user: sanitizeUser(updated) });
  });

  // GDPR / Privacy Data Export
  router.get('/export-my-data', requireAuth(db), (req, res) => {
    const user = req.authUser!;
    const dbUser = db.prepare('SELECT * FROM users WHERE id = ?').get(user.id) as Record<string, unknown>;
    const projects = db.prepare('SELECT * FROM projects WHERE owner_user_id = ?').all(user.id);
    writeAuditLog(db, user.id, user.username, 'data_exported', 'user', user.id);
    res.json({
      exportedAt: new Date().toISOString(),
      profile: sanitizeUser(dbUser),
      projects,
    });
  });

  return router;
}
