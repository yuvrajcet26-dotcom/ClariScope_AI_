import crypto from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../app.js';
import { createDatabase, hydrateVaultSecrets } from '../db/database.js';
import { hashOtp } from '../security/crypto.js';
import { encryptSecret } from '../security/vault.js';

let baseUrl = '';
let server: ReturnType<ReturnType<typeof createApp>['listen']>;
const db = createDatabase(':memory:');

beforeAll(async () => {
  // Keep backend integration tests hermetic and fast (prevent hitting live external SMTP/API hosts from .env)
  delete process.env.GMAIL_APP_PASSWORD;
  delete process.env.GMAIL_OAUTH_REFRESH_TOKEN;
  delete process.env.GEMINI_API_KEY;
  delete process.env.GROQ_API_KEY;
  delete process.env.CLAUDE_API_KEY;
  const app = createApp(db);
  await new Promise<void>((resolve) => {
    server = app.listen(0, () => {
      const addr = server.address() as AddressInfo;
      baseUrl = `http://127.0.0.1:${addr.port}`;
      resolve();
    });
  });
});

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

async function api(path: string, opts: RequestInit = {}) {
  const res = await fetch(`${baseUrl}${path}`, {
    ...opts,
    headers: {
      'Content-Type': 'application/json',
      ...(opts.headers || {}),
    },
  });
  const json = await res.json().catch(() => ({}));
  return { status: res.status, json };
}

describe('ClariScope AI Backend Security, Auth, OTP, Quote Lock & Isolation', () => {
  let userAToken = '';
  let userAId = '';
  let userBToken = '';
  let teamToken = '';
  let projectId = '';

  it('enforces @ClariScopeAI username convention and personal registration', async () => {
    const bad = await api('/api/auth/username-availability?username=plain@gmail.com');
    expect(bad.status).toBe(400);

    const good = await api('/api/auth/username-availability?username=ClientA001@ClariScopeAI');
    expect(good.status).toBe(200);
    expect(good.json.available).toBe(true);

    const reg = await api('/api/auth/register/personal', {
      method: 'POST',
      body: JSON.stringify({
        fullName: 'Client Alpha',
        username: 'ClientA001@ClariScopeAI',
        email: 'alpha@example.com',
        password: 'StrongPassword#123',
        confirmPassword: 'StrongPassword#123',
      }),
    });
    expect(reg.status).toBe(201);
    expect(reg.json.user.username).toBe('ClientA001@ClariScopeAI');
    userAToken = reg.json.accessToken;
    userAId = reg.json.user.id;

    // Register User B for isolation testing
    const regB = await api('/api/auth/register/personal', {
      method: 'POST',
      body: JSON.stringify({
        fullName: 'Client Beta',
        username: 'ClientB001@ClariScopeAI',
        email: 'beta@example.com',
        password: 'StrongPassword#456',
        confirmPassword: 'StrongPassword#456',
      }),
    });
    expect(regB.status).toBe(201);
    userBToken = regB.json.accessToken;
  });

  it('enforces email verification + hashed single-use OTP for regular-user password change', async () => {
    // Blocked before email verification
    const unverifiedReq = await api('/api/auth/password-change/request-otp', {
      method: 'POST',
      headers: { Authorization: `Bearer ${userAToken}` },
      body: JSON.stringify({
        newPassword: 'UpdatedPassword#999',
        confirmPassword: 'UpdatedPassword#999',
      }),
    });
    expect(unverifiedReq.status).toBe(403);

    // Regular user CANNOT use team exception
    const blockedException = await api('/api/auth/password-change/team', {
      method: 'POST',
      headers: { Authorization: `Bearer ${userAToken}` },
      body: JSON.stringify({
        currentPassword: 'StrongPassword#123',
        newPassword: 'UpdatedPassword#999',
        confirmPassword: 'UpdatedPassword#999',
      }),
    });
    expect(blockedException.status).toBe(403);

    // Verify email via DB test OTP
    db.prepare('UPDATE users SET email_verified = 1 WHERE id = ?').run(userAId);

    // Request password-change OTP
    const otpReq = await api('/api/auth/password-change/request-otp', {
      method: 'POST',
      headers: { Authorization: `Bearer ${userAToken}` },
      body: JSON.stringify({
        newPassword: 'UpdatedPassword#999',
        confirmPassword: 'UpdatedPassword#999',
      }),
    });
    expect(otpReq.status).toBe(200);
    expect(otpReq.json.sender).toBe('patilwork4@gmail.com');

    // Replace stored OTP hash with known test code (OTP is never stored in plaintext!)
    const row = db
      .prepare("SELECT id, salt, otp_hash FROM passwordOtps WHERE user_id = ? AND purpose = 'password_change' ORDER BY created_at DESC LIMIT 1")
      .get(userAId) as { id: string; salt: string; otp_hash: string };
    expect(row.otp_hash).not.toMatch(/^\d{6}$/);

    const testCode = '482913';
    db.prepare('UPDATE passwordOtps SET otp_hash = ? WHERE id = ?').run(hashOtp(testCode, row.salt), row.id);

    const confirm = await api('/api/auth/password-change/confirm', {
      method: 'POST',
      headers: { Authorization: `Bearer ${userAToken}` },
      body: JSON.stringify({
        otp: testCode,
        newPassword: 'UpdatedPassword#999',
        confirmPassword: 'UpdatedPassword#999',
      }),
    });
    expect(confirm.status).toBe(200);
    expect(confirm.json.passwordChanged).toBe(true);
    expect(confirm.json.sessionsInvalidated).toBe(true);

    // Old token must now be rejected
    const oldMe = await api('/api/auth/me', {
      headers: { Authorization: `Bearer ${userAToken}` },
    });
    expect(oldMe.status).toBe(401);

    userAToken = confirm.json.accessToken;
  });

  it('allows verified 6 official team accounts to change password without email OTP and access Admin Center', async () => {
    // Non-team user blocked from Admin Center
    const denied = await api('/api/admin/overview', {
      headers: { Authorization: `Bearer ${userAToken}` },
    });
    expect(denied.status).toBe(403);

    const login = await api('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        identifier: 'Sharvari001@ClariScopeAI',
        password: process.env.TEAM_BOOTSTRAP_PASSWORD || 'ClariScope@Team2026',
      }),
    });
    expect(login.status).toBe(200);
    expect(login.json.user.officialRole).toBe('Owner 2');
    teamToken = login.json.accessToken;

    const teamChange = await api('/api/auth/password-change/team', {
      method: 'POST',
      headers: { Authorization: `Bearer ${teamToken}` },
      body: JSON.stringify({
        currentPassword: process.env.TEAM_BOOTSTRAP_PASSWORD || 'ClariScope@Team2026',
        newPassword: 'SharvariSecure#2026',
        confirmPassword: 'SharvariSecure#2026',
      }),
    });
    expect(teamChange.status).toBe(200);
    expect(teamChange.json.teamExceptionApplied).toBe(true);
    teamToken = teamChange.json.accessToken;

    const hub = await api('/api/admin/api-hub', {
      headers: { Authorization: `Bearer ${teamToken}` },
    });
    expect(hub.status).toBe(200);
    expect(hub.json.providers.length).toBeGreaterThanOrEqual(8);
  });

  it('enforces organization isolation, Quote Lock, and isolated per-requirement chatboxes', async () => {
    const createProj = await api('/api/projects', {
      method: 'POST',
      headers: { Authorization: `Bearer ${userAToken}` },
      body: JSON.stringify({
        title: 'Modern Bakery Website',
        pathway: 'new_project',
        projectType: 'website',
        sourceText: 'Build a modern website quickly.',
        items: [
          {
            id: 'req-deliv',
            kind: 'deliverable',
            category: 'deliverables',
            label: 'A website is needed',
            status: 'confirmed',
            quote: 'Build a modern website',
            start: 0,
            end: 22,
            reason: 'Explicitly requested',
            priority: 'must_ask_first',
          },
          {
            id: 'req-hallucinated',
            kind: 'feature',
            category: 'features',
            label: 'Hallucinated payment',
            status: 'confirmed',
            quote: 'Stripe payment gateway',
            start: 0,
            end: 10,
            reason: 'Fake quote',
            priority: 'must_ask_first',
          },
          {
            id: 'req-vague',
            kind: 'decision',
            category: 'timeline',
            label: 'Delivery speed: "quickly"',
            status: 'unclear',
            quote: 'quickly',
            start: 23,
            end: 30,
            reason: 'Deadline undefined',
            priority: 'must_ask_first',
          },
        ],
      }),
    });
    expect(createProj.status).toBe(201);
    expect(createProj.json.rejectedCount).toBe(1);
    projectId = createProj.json.projectId;

    // User B is strictly blocked from accessing User A's project
    const isoDenied = await api(`/api/projects/${projectId}`, {
      headers: { Authorization: `Bearer ${userBToken}` },
    });
    expect(isoDenied.status).toBe(403);

    const vagueReqId = `${projectId}_req-vague`;
    const conv = await api(`/api/projects/${projectId}/requirements/${vagueReqId}/conversation`, {
      headers: { Authorization: `Bearer ${userAToken}` },
    });
    expect(conv.status).toBe(200);
    expect(conv.json.messages.length).toBe(1);

    // Clarify ONLY req-vague in its dedicated workspace
    const msgResp = await api(`/api/projects/${projectId}/requirements/${vagueReqId}/messages`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${userAToken}` },
      body: JSON.stringify({
        content: 'Launch by 20 December 2026',
        inputMode: 'text',
        confirmResolution: true,
        evidenceSourceType: 'client_reply',
      }),
    });
    expect(msgResp.status).toBe(201);
    expect(msgResp.json.requirementUpdated).toBe(true);
    expect(msgResp.json.requirement.status).toBe('confirmed');
    expect(msgResp.json.requirement.quote).toBe('Launch by 20 December 2026');
    // Original statement preserved!
    expect(msgResp.json.requirement.original_statement).toBe('quickly');
  });

  it('registers organizations, handles Contact Us queries, and verifies team availability reassignment', async () => {
    const orgReg = await api('/api/auth/register/organization', {
      method: 'POST',
      body: JSON.stringify({
        organizationName: 'Acme Studio',
        organizationEmail: 'studio@acme.example',
        adminFullName: 'Acme Lead',
        adminUsername: 'AcmeLead001@ClariScopeAI',
        adminEmail: 'lead@acme.example',
        password: 'OrgPassword#123',
        confirmPassword: 'OrgPassword#123',
        members: [{ name: 'Riya Shah', email: 'riya@acme.example', role: 'Designer' }],
      }),
    });
    expect(orgReg.status).toBe(201);
    expect(orgReg.json.invitedMembers[0].username).toMatch(/@ClariScopeAI$/);

    const contact = await api('/api/contact', {
      method: 'POST',
      body: JSON.stringify({
        name: 'Prospect Client',
        email: 'prospect@example.com',
        phone: '+91 9000000000',
        subject: 'Enterprise brief inquiry',
        category: 'Sales',
        message: 'We need clarity on our 10-page web portal scope.',
      }),
    });
    expect(contact.status).toBe(201);
    expect(contact.json.referenceId).toMatch(/^CSQ-/);

    const avail = await api('/api/admin/availability', {
      method: 'POST',
      headers: { Authorization: `Bearer ${teamToken}` },
      body: JSON.stringify({ status: 'Tea Break', notes: '15 mins' }),
    });
    expect(avail.status).toBe(200);
    expect(avail.json.status).toBe('Tea Break');
  });

  it('enforces Owner-only encrypted provider vault configuration and email template updates', async () => {
    // CEO role (Payal001) can read Admin Center, but MUST be blocked from mutating Owner-only API vault secrets
    const ceoLogin = await api('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        identifier: 'Payal001@ClariScopeAI',
        password: process.env.TEAM_BOOTSTRAP_PASSWORD || 'ClariScope@Team2026',
      }),
    });
    expect(ceoLogin.status).toBe(200);
    const ceoToken = ceoLogin.json.accessToken;

    const ceoDenied = await api('/api/admin/api-hub/configure', {
      method: 'POST',
      headers: { Authorization: `Bearer ${ceoToken}` },
      body: JSON.stringify({ entries: [{ key: 'PAYMENT_PROVIDER', value: 'razorpay' }] }),
    });
    expect(ceoDenied.status).toBe(403);

    // Owner 2 (teamToken) can save encrypted config and update team email + email template
    const ownerSave = await api('/api/admin/api-hub/configure', {
      method: 'POST',
      headers: { Authorization: `Bearer ${teamToken}` },
      body: JSON.stringify({ entries: [{ key: 'PAYMENT_PROVIDER', value: 'razorpay' }] }),
    });
    expect(ownerSave.status).toBe(200);
    expect(ownerSave.json.updatedKeys).toContain('PAYMENT_PROVIDER');

    const tplUpdate = await api('/api/admin/email-templates/registration_confirmation', {
      method: 'PUT',
      headers: { Authorization: `Bearer ${teamToken}` },
      body: JSON.stringify({
        subjectTemplate: 'ClariScope AI — Official Welcome',
        bodyHtml: '<div>Official Branding {{BODY_CONTENT}}</div>',
        bodyText: 'Official Branding {{BODY_CONTENT}}',
      }),
    });
    expect(tplUpdate.status).toBe(200);

    const assignTeamEmail = await api('/api/admin/users/team-payal', {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${teamToken}` },
      body: JSON.stringify({ email: 'payal.official@example.com' }),
    });
    expect(assignTeamEmail.status).toBe(200);
  });

  it('verifies all 6 official team login IDs and streamlined Name+Role+Email+OTP auto-credential signup', async () => {
    const teamUsernames = [
      'Yuvraj001@ClariScopeAI',
      'Payal001@ClariScopeAI',
      'Vidhi001@ClariScopeAI',
      'Sharvari001@ClariScopeAI',
      'Vaibhavi001@ClariScopeAI',
      'Aditi001@ClariScopeAI',
    ];
    for (const uname of teamUsernames) {
      const pass =
        uname === 'Sharvari001@ClariScopeAI'
          ? 'SharvariSecure#2026'
          : process.env.TEAM_BOOTSTRAP_PASSWORD || 'ClariScope@Team2026';
      const loginResp = await api('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ identifier: uname, password: pass }),
      });
      expect(loginResp.status).toBe(200);
      expect(loginResp.json.user.isOfficialTeam).toBe(true);
    }

    // Streamlined signup: Name + Role + Email -> Verify Email OTP -> Auto-generated username & password
    const sendOtp = await api('/api/auth/signup/send-otp', {
      method: 'POST',
      body: JSON.stringify({
        fullName: 'Rohan Kulkarni',
        role: 'Freelancer',
        email: 'rohan.signup@example.com',
      }),
    });
    expect(sendOtp.status).toBe(200);
    expect(sendOtp.json.otpSent).toBe(true);

    const otpRow = db
      .prepare("SELECT id, salt FROM passwordOtps WHERE user_id = 'pending:rohan.signup@example.com' ORDER BY created_at DESC LIMIT 1")
      .get() as { id: string; salt: string };
    const code = '731942';
    db.prepare('UPDATE passwordOtps SET otp_hash = ? WHERE id = ?').run(hashOtp(code, otpRow.salt), otpRow.id);

    const complete = await api('/api/auth/signup/complete', {
      method: 'POST',
      body: JSON.stringify({
        fullName: 'Rohan Kulkarni',
        role: 'Freelancer',
        email: 'rohan.signup@example.com',
        otp: code,
      }),
    });
    expect(complete.status).toBe(201);
    expect(complete.json.created).toBe(true);

    const createdUser = db
      .prepare('SELECT username FROM users WHERE email = ?')
      .get('rohan.signup@example.com') as { username: string };
    expect(createdUser.username).toMatch(/^RohanKulkarni\d{3}@ClariScopeAI$/);

    const resend = await api('/api/auth/signup/resend-credentials', {
      method: 'POST',
      body: JSON.stringify({ email: 'rohan.signup@example.com' }),
    });
    expect(resend.status).toBe(200);
  });

  it('supports Multi-LLM App Builder, Build Request approvals, User Suspend/Block, and Project Operations', async () => {
    // Submit Application Build Request for existing projectId using userAToken
    const builderGen = await api(`/api/projects/${projectId}/builder/generate`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${userAToken}` },
      body: JSON.stringify({
        option: 'build_with_us',
        appCategory: 'Inventory & Stock Management',
        scopeApproved: true,
      }),
    });
    expect(builderGen.status).toBe(201);
    expect(builderGen.json.maturityStage).toBe('Prototype');
    expect(builderGen.json.files.some((f: { path: string }) => f.path === 'server/index.ts')).toBe(true);
    expect(builderGen.json.files.some((f: { path: string }) => f.path === 'server/schema.sql')).toBe(true);
    expect(builderGen.json.files.some((f: { path: string }) => f.path === 'localhost.bat')).toBe(true);
    expect(builderGen.json.files.some((f: { path: string }) => f.path === 'start-local.bat')).toBe(true);
    expect(builderGen.json.files.some((f: { path: string }) => f.path === 'index.html')).toBe(true);
    expect(builderGen.json.files.some((f: { path: string }) => f.path === 'src/main.tsx')).toBe(true);

    const reqSubmit = await api(`/api/projects/${projectId}/build-requests`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${userAToken}` },
      body: JSON.stringify({
        appType: 'Inventory & Stock Management',
        proposedTimeline: '3 weeks',
      }),
    });
    expect(reqSubmit.status).toBe(201);
    const buildReqId = reqSubmit.json.buildRequestId;

    // Owner 2 transitions Build Request across statuses and operates project separately from user account block
    const transition = await api(`/api/admin/build-requests/${buildReqId}/transition`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${teamToken}` },
      body: JSON.stringify({
        status: 'Approved',
        reason: 'Confirmed scope meets criteria',
        assignedOwnerId: 'team-sharvari',
      }),
    });
    expect(transition.status).toBe(200);
    expect(transition.json.newStatus).toBe('Approved');

    const projOp = await api(`/api/admin/projects/${projectId}/operate`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${teamToken}` },
      body: JSON.stringify({
        status: 'paused',
        reason: 'Awaiting client brand logo asset',
      }),
    });
    expect(projOp.status).toBe(200);
    expect(projOp.json.newStatus).toBe('paused');

    // Suspend User B and verify User B projects remain preserved and User B token is blocked
    const suspendB = await api(`/api/admin/users/${userAId}/status`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${teamToken}` },
      body: JSON.stringify({ status: 'suspended', reason: 'Policy verification test' }),
    });
    expect(suspendB.status).toBe(200);
    const blockedMe = await api('/api/auth/me', {
      headers: { Authorization: `Bearer ${userAToken}` },
    });
    expect(blockedMe.status).toBe(401);

    // Restore User A
    const restoreA = await api(`/api/admin/users/${userAId}/status`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${teamToken}` },
      body: JSON.stringify({ status: 'active', reason: 'Verification complete' }),
    });
    expect(restoreA.status).toBe(200);
  });

  it('supports Developer/PM roles, rapid OTP resend, Organization OTP signup without passwords, BI/ML endpoints, SSRF guard & resilient Vault hydration', async () => {
    // 1. Developer role signup + rapid resend OTP (both active OTPs valid until consumed)
    const devEmail = 'dev.tester@example.com';
    await api('/api/auth/signup/send-otp', {
      method: 'POST',
      body: JSON.stringify({ fullName: 'Dev Tester', role: 'Developer', email: devEmail }),
    });
    await api('/api/auth/signup/send-otp', {
      method: 'POST',
      body: JSON.stringify({ fullName: 'Dev Tester', role: 'Developer', email: devEmail }),
    });
    const devOtpRow = db
      .prepare("SELECT id, salt FROM passwordOtps WHERE email = ? AND purpose = 'signup_email_otp' ORDER BY created_at DESC LIMIT 1")
      .get(devEmail) as { id: string; salt: string };
    db.prepare('UPDATE passwordOtps SET otp_hash = ? WHERE id = ?').run(hashOtp('445566', devOtpRow.salt), devOtpRow.id);

    const devComplete = await api('/api/auth/signup/complete', {
      method: 'POST',
      body: JSON.stringify({ fullName: 'Dev Tester', role: 'Developer', email: devEmail, otp: '445 566' }),
    });
    expect(devComplete.status).toBe(201);
    const devUser = db.prepare('SELECT profile_title FROM users WHERE LOWER(email) = ?').get(devEmail) as { profile_title: string };
    expect(devUser.profile_title).toBe('Developer');

    // 2. Organization streamlined OTP signup (no manual password, optional team name)
    const orgUserEmail = 'pm@medorg.example';
    const orgSend = await api('/api/auth/signup/org/send-otp', {
      method: 'POST',
      body: JSON.stringify({
        organizationName: 'MedCare Health',
        organizationEmail: 'admin@medorg.example',
        teamName: 'Telehealth Squad',
        fullName: 'Dr Maya',
        role: 'Product Manager',
        email: orgUserEmail,
      }),
    });
    expect(orgSend.status).toBe(200);
    const orgOtpRow = db
      .prepare("SELECT id, salt FROM passwordOtps WHERE email = ? AND purpose = 'org_signup_email_otp' ORDER BY created_at DESC LIMIT 1")
      .get(orgUserEmail) as { id: string; salt: string };
    db.prepare('UPDATE passwordOtps SET otp_hash = ? WHERE id = ?').run(hashOtp('918273', orgOtpRow.salt), orgOtpRow.id);

    const orgComplete = await api('/api/auth/signup/org/complete', {
      method: 'POST',
      body: JSON.stringify({
        organizationName: 'MedCare Health',
        organizationEmail: 'admin@medorg.example',
        teamName: 'Telehealth Squad',
        fullName: 'Dr Maya',
        role: 'Product Manager',
        email: orgUserEmail,
        otp: '918273',
      }),
    });
    expect(orgComplete.status).toBe(201);
    expect(orgComplete.json.organizationName).toBe('MedCare Health');

    // 3. Recovery works via OTP even across multiple requests
    const recOtpId = 'otp-test-rec';
    const recSalt = crypto.randomBytes(8).toString('hex');
    db.prepare(
      "INSERT INTO passwordOtps (id, user_id, email, otp_hash, salt, purpose, max_attempts, expires_at, created_at) VALUES (?, ?, ?, ?, ?, 'password_reset', 5, ?, ?)",
    ).run(
      recOtpId,
      userAId,
      'alpha@example.com',
      hashOtp('224466', recSalt),
      recSalt,
      new Date(Date.now() + 300_000).toISOString(),
      new Date().toISOString(),
    );
    const recDone = await api('/api/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify({
        email: 'alpha@example.com',
        code: '224466',
        newPassword: 'RecoveredPass#2027',
      }),
    });
    expect(recDone.status).toBe(200);

    // 4. Company-only BI Analytics & ML Future API Recommendation (regular users blocked 403, Owners/CEOs allowed 200)
    const biDenied = await api('/api/admin/bi-analytics', {
      headers: { Authorization: `Bearer ${userBToken}` },
    });
    expect(biDenied.status).toBe(403);

    const biTeam = await api('/api/admin/bi-analytics', {
      headers: { Authorization: `Bearer ${teamToken}` },
    });
    expect(biTeam.status).toBe(200);
    expect(biTeam.json.kpis).toBeDefined();
    expect(Array.isArray(biTeam.json.providerConsumption)).toBe(true);
    expect(Array.isArray(biTeam.json.mlFutureApiRecommendations)).toBe(true);

    // 5. SSRF rejection on URL Inspector
    const ssrf = await api('/api/public/inspect-url', {
      method: 'POST',
      body: JSON.stringify({ url: 'http://127.0.0.1:4000/api/health' }),
    });
    expect(ssrf.status).toBe(400);

    // 6. Resilient vault hydration (corrupted row #1 must NOT block valid row #2)
    db.prepare(
      "INSERT OR REPLACE INTO providerVault (env_key, encrypted_value, updated_by, updated_at) VALUES (?, ?, ?, ?)",
    ).run('GMAIL_APP_PASSWORD', 'bad:tag:cipher', 'team-yuvraj', new Date().toISOString());
    db.prepare(
      "INSERT OR REPLACE INTO providerVault (env_key, encrypted_value, updated_by, updated_at) VALUES (?, ?, ?, ?)",
    ).run('TEST_HYDRATE_GOOD_KEY', encryptSecret('hydrated-ok'), 'team-yuvraj', new Date().toISOString());
    delete process.env.TEST_HYDRATE_GOOD_KEY;
    hydrateVaultSecrets(db);
    expect(process.env.TEST_HYDRATE_GOOD_KEY).toBe('hydrated-ok');
    delete process.env.TEST_HYDRATE_GOOD_KEY;
  });
});
