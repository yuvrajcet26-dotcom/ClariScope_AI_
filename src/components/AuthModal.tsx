import { useState } from 'react';
import { Building2, Check, CheckCircle2, Loader2, Mail, RefreshCw, Shield, User, X } from 'lucide-react';
import { apiFetch, setAuthTokens, type AuthUser } from '../services/api';

interface AuthModalProps {
  initialMode: 'signin' | 'register';
  onClose: () => void;
  onAuthenticated: (user: AuthUser) => void;
}

const STANDARD_ROLES = [
  'Client',
  'Developer',
  'Product Manager',
  'Freelancer',
  'Agency Lead',
  'Designer',
  'QA Engineer',
  'Team Lead',
  'Student',
  'Other',
];

function GoogleLogoSvg() {
  return (
    <svg viewBox="0 0 24 24" className="w-5 h-5" aria-hidden="true">
      <path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z" />
      <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z" />
      <path fill="#FBBC05" d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z" />
      <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z" />
    </svg>
  );
}

function MicrosoftLogoSvg() {
  return (
    <svg viewBox="0 0 23 23" className="w-5 h-5" aria-hidden="true">
      <path fill="#F25022" d="M1 1h10v10H1z" />
      <path fill="#7FBA00" d="M12 1h10v10H12z" />
      <path fill="#00A4EF" d="M1 12h10v10H1z" />
      <path fill="#FFB900" d="M12 12h10v10H12z" />
    </svg>
  );
}

function GitHubLogoSvg() {
  return (
    <svg viewBox="0 0 24 24" className="w-5 h-5 fill-[#1F1B2E]" aria-hidden="true">
      <path d="M12 .5C5.65.5.5 5.65.5 12a11.5 11.5 0 0 0 7.86 10.92c.58.11.79-.25.79-.55v-2.14c-3.2.7-3.88-1.36-3.88-1.36-.52-1.33-1.28-1.69-1.28-1.69-1.05-.72.08-.7.08-.7 1.16.08 1.77 1.2 1.77 1.2 1.03 1.77 2.7 1.26 3.36.96.1-.75.4-1.26.73-1.55-2.55-.29-5.24-1.28-5.24-5.68 0-1.25.45-2.28 1.19-3.08-.12-.29-.52-1.46.11-3.04 0 0 .97-.31 3.17 1.18a11 11 0 0 1 5.78 0c2.2-1.49 3.16-1.18 3.16-1.18.63 1.58.23 2.75.11 3.04.74.8 1.19 1.83 1.19 3.08 0 4.41-2.69 5.39-5.26 5.67.42.36.79 1.07.79 2.16v3.2c0 .31.21.67.8.55A11.5 11.5 0 0 0 23.5 12C23.5 5.65 18.35.5 12 .5Z" />
    </svg>
  );
}

export function AuthModal({ initialMode, onClose, onAuthenticated }: AuthModalProps) {
  const [tab, setTab] = useState<'signin' | 'personal' | 'welcome' | 'organization' | 'forgot'>(
    initialMode === 'signin' ? 'signin' : 'personal',
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  // Sign In
  const [identifier, setIdentifier] = useState('');
  const [loginPassword, setLoginPassword] = useState('');

  // Streamlined Personal Create Account (Name, Role, Email + Verify Email OTP)
  const [fullName, setFullName] = useState('');
  const [role, setRole] = useState('Developer');
  const [customRole, setCustomRole] = useState('');
  const [email, setEmail] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [otpCode, setOtpCode] = useState('');
  const [createdEmail, setCreatedEmail] = useState('');
  const [welcomeMsg, setWelcomeMsg] = useState('');
  const [deliveryIssue, setDeliveryIssue] = useState<string | null>(null);

  // Streamlined Organization Account (Org Name, Org Email, Optional Team Name, User Name, User Role, User Org Email -> OTP -> Auto Credentials)
  const [orgName, setOrgName] = useState('');
  const [orgEmail, setOrgEmail] = useState('');
  const [orgTeamName, setOrgTeamName] = useState('');
  const [orgUserName, setOrgUserName] = useState('');
  const [orgUserRole, setOrgUserRole] = useState('Product Manager');
  const [orgCustomRole, setOrgCustomRole] = useState('');
  const [orgUserEmail, setOrgUserEmail] = useState('');
  const [orgOtpSent, setOrgOtpSent] = useState(false);
  const [orgOtpCode, setOrgOtpCode] = useState('');

  // Forgot password / Recovery
  const [recoveryIdentifier, setRecoveryIdentifier] = useState('');
  const [recoveryCodeSent, setRecoveryCodeSent] = useState(false);
  const [recoveryCode, setRecoveryCode] = useState('');
  const [recoveryNewPass, setRecoveryNewPass] = useState('');

  const resolvedPersonalRole = role === 'Other' ? customRole.trim() || 'User' : role;
  const resolvedOrgRole = orgUserRole === 'Other' ? orgCustomRole.trim() || 'Organization Member' : orgUserRole;

  const handleOAuthProvider = async (provider: 'google' | 'microsoft' | 'github') => {
    setError(null);
    setInfo(null);
    const resp = await apiFetch<{ configured: boolean; url?: string }>(`/auth/${provider}/url`);
    if (!resp.ok || !resp.data.url) {
      const callbackUrl = `${window.location.origin.replace(':5173', ':4000')}/api/auth/${provider}/callback`;
      setError(
        `${resp.data.error || `${provider} sign-in is not configured yet.`} Configure in Vercel Environment Variables / setup-credentials.bat (Redirect URI: ${callbackUrl}).`,
      );
      return;
    }
    window.location.href = resp.data.url;
  };

  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    const resp = await apiFetch<{ user: AuthUser; accessToken: string; refreshToken: string }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ identifier: identifier.trim(), password: loginPassword }),
    });
    setLoading(false);
    if (!resp.ok) {
      setError(resp.data.error || 'Invalid login credentials.');
      return;
    }
    setAuthTokens(resp.data.accessToken, resp.data.refreshToken);
    onAuthenticated(resp.data.user);
  };

  // Personal Step 1: Send Verification OTP (Name + Role + Email)
  const handleSendSignupOtp = async () => {
    if (!fullName.trim() || !resolvedPersonalRole.trim() || !email.trim()) {
      setError('Please enter your Name, Role, and Email before verifying.');
      return;
    }
    setLoading(true);
    setError(null);
    setInfo(null);
    const resp = await apiFetch<{ otpSent: boolean; deliveryStatus: string; message: string }>(
      '/auth/signup/send-otp',
      {
        method: 'POST',
        body: JSON.stringify({
          fullName: fullName.trim(),
          role: resolvedPersonalRole,
          email: email.trim(),
        }),
      },
    );
    setLoading(false);
    if (!resp.ok) {
      setError(resp.data.error || 'Could not send verification OTP.');
      return;
    }
    setOtpSent(true);
    if (resp.data.deliveryStatus === 'sent') {
      setInfo(resp.data.message);
    } else {
      setError(resp.data.message);
    }
  };

  // Personal Step 2: Verify OTP -> Auto-generate username & password -> Show Welcome Screen
  const handleCompleteSignup = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setInfo(null);
    const resp = await apiFetch<{
      created: boolean;
      email: string;
      deliveryStatus: string;
      deliveryError?: string;
      message: string;
    }>('/auth/signup/complete', {
      method: 'POST',
      body: JSON.stringify({
        fullName: fullName.trim(),
        role: resolvedPersonalRole,
        email: email.trim(),
        otp: otpCode.trim(),
      }),
    });
    setLoading(false);
    if (!resp.ok) {
      setError(resp.data.error || 'OTP verification failed.');
      return;
    }
    setCreatedEmail(resp.data.email);
    setWelcomeMsg(resp.data.message);
    setDeliveryIssue(resp.data.deliveryStatus !== 'sent' ? resp.data.deliveryError || resp.data.message : null);
    setOtpSent(false);
    setOtpCode('');
    setTab('welcome');
  };

  // Organization Step 1: Send Verification OTP (Org Name + Org Email + Team Option + User Name + User Role + User Org Email)
  const handleSendOrgSignupOtp = async () => {
    if (!orgName.trim() || !orgEmail.trim() || !orgUserName.trim() || !resolvedOrgRole.trim() || !orgUserEmail.trim()) {
      setError('Please enter Organization Name, Organization Email, Your Name, Role, and Your Organization Email.');
      return;
    }
    setLoading(true);
    setError(null);
    setInfo(null);
    const resp = await apiFetch<{ otpSent: boolean; deliveryStatus: string; message: string }>(
      '/auth/signup/org/send-otp',
      {
        method: 'POST',
        body: JSON.stringify({
          organizationName: orgName.trim(),
          organizationEmail: orgEmail.trim(),
          teamName: orgTeamName.trim(),
          fullName: orgUserName.trim(),
          role: resolvedOrgRole,
          email: orgUserEmail.trim(),
        }),
      },
    );
    setLoading(false);
    if (!resp.ok) {
      setError(resp.data.error || 'Could not send organization verification OTP.');
      return;
    }
    setOrgOtpSent(true);
    if (resp.data.deliveryStatus === 'sent') {
      setInfo(resp.data.message);
    } else {
      setError(resp.data.message);
    }
  };

  // Organization Step 2: Verify OTP -> Auto-generate credentials -> Welcome -> Sign In
  const handleCompleteOrgSignup = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setInfo(null);
    const resp = await apiFetch<{
      created: boolean;
      email: string;
      deliveryStatus: string;
      deliveryError?: string;
      message: string;
    }>('/auth/signup/org/complete', {
      method: 'POST',
      body: JSON.stringify({
        organizationName: orgName.trim(),
        organizationEmail: orgEmail.trim(),
        teamName: orgTeamName.trim(),
        fullName: orgUserName.trim(),
        role: resolvedOrgRole,
        email: orgUserEmail.trim(),
        otp: orgOtpCode.trim(),
      }),
    });
    setLoading(false);
    if (!resp.ok) {
      setError(resp.data.error || 'Organization OTP verification failed.');
      return;
    }
    setCreatedEmail(resp.data.email);
    setWelcomeMsg(resp.data.message);
    setDeliveryIssue(resp.data.deliveryStatus !== 'sent' ? resp.data.deliveryError || resp.data.message : null);
    setOrgOtpSent(false);
    setOrgOtpCode('');
    setTab('welcome');
  };

  const handleResendCredentials = async () => {
    setLoading(true);
    setError(null);
    const resp = await apiFetch<{ deliveryStatus: string; message: string }>('/auth/signup/resend-credentials', {
      method: 'POST',
      body: JSON.stringify({ email: createdEmail }),
    });
    setLoading(false);
    if (!resp.ok || resp.data.deliveryStatus !== 'sent') {
      setError(resp.data.error || resp.data.message || 'Could not resend email.');
      return;
    }
    setInfo(resp.data.message);
    setDeliveryIssue(null);
  };

  const handleRequestReset = async () => {
    if (!recoveryIdentifier.trim()) {
      setError('Enter your registered email or @ClariScopeAI username.');
      return;
    }
    setLoading(true);
    setError(null);
    setInfo(null);
    const resp = await apiFetch<{ ok: boolean; message: string }>('/auth/forgot-password', {
      method: 'POST',
      body: JSON.stringify({ identifier: recoveryIdentifier.trim() }),
    });
    setLoading(false);
    if (!resp.ok) {
      setError(resp.data.error || 'Could not send recovery code.');
      return;
    }
    setRecoveryCodeSent(true);
    setInfo(resp.data.message);
  };

  const handleConfirmReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setInfo(null);
    const resp = await apiFetch<{ ok: boolean; username?: string }>('/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify({
        email: recoveryIdentifier.trim(),
        code: recoveryCode.trim(),
        newPassword: recoveryNewPass,
      }),
    });
    setLoading(false);
    if (!resp.ok) {
      setError(resp.data.error || 'Password recovery failed.');
      return;
    }
    setInfo(
      `Password updated${resp.data.username ? ` for ${resp.data.username}` : ''}. Please sign in with your new password.`,
    );
    setRecoveryCode('');
    setRecoveryNewPass('');
    setRecoveryCodeSent(false);
    setTab('signin');
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-[#FFFDF9] border border-[#E9E2F5] rounded-3xl max-w-lg w-full p-6 shadow-xl relative my-8">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close authentication dialog"
          className="absolute top-4 right-4 p-2 rounded-xl hover:bg-[#F3E8FF]"
        >
          <X className="w-4 h-4" />
        </button>

        <div className="flex items-center gap-2.5 mb-4">
          <Shield className="w-5 h-5 text-[#7C3AED]" />
          <h2 className="text-xl font-bold">ClariScope AI Account Access</h2>
        </div>

        <div className="flex flex-wrap gap-1.5 mb-5 bg-[#F3E8FF]/60 p-1 rounded-2xl">
          {[
            ['signin', 'Sign In'],
            ['personal', 'Create Account'],
            ['organization', 'Organization'],
            ['forgot', 'Recovery'],
          ].map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => {
                setTab(key as typeof tab);
                setError(null);
                setInfo(null);
              }}
              className={`flex-1 py-2 px-2.5 rounded-xl text-xs font-semibold transition ${
                tab === key || (tab === 'welcome' && key === 'personal')
                  ? 'bg-white text-[#6D28D9] shadow-xs'
                  : 'text-[#5B5470]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {error && (
          <div className="mb-4 p-3 rounded-xl bg-[#FEE2E2] text-[#991B1B] text-xs font-medium border border-[#FECACA]">
            {error}
          </div>
        )}
        {info && (
          <div className="mb-4 p-3 rounded-xl bg-[#DCFCE7] text-[#166534] text-xs font-medium border border-[#BBF7D0]">
            {info}
          </div>
        )}

        {tab === 'signin' && (
          <form onSubmit={handleSignIn} className="space-y-3.5">
            <input
              required
              type="text"
              placeholder="Username (e.g. Yuvraj001@ClariScopeAI) or Email"
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-[#E9E2F5] bg-white text-sm"
            />
            <input
              required
              type="password"
              placeholder="Password"
              value={loginPassword}
              onChange={(e) => setLoginPassword(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-[#E9E2F5] bg-white text-sm"
            />
            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 rounded-xl bg-[#7C3AED] text-white font-semibold text-sm hover:bg-[#6D28D9]"
            >
              {loading ? <Loader2 className="w-4 h-4 animate-spin mx-auto" /> : 'Sign In'}
            </button>

            <div className="relative py-1 text-center text-xs text-[#6E6785]">or continue with</div>
            <div className="grid grid-cols-3 gap-2.5">
              <button
                type="button"
                onClick={() => handleOAuthProvider('google')}
                title="Continue with Google"
                aria-label="Google"
                className="py-2.5 px-3 rounded-2xl border border-[#E9E2F5] bg-white hover:bg-[#F3E8FF]/40 flex flex-col items-center justify-center gap-1 transition"
              >
                <GoogleLogoSvg />
                <span className="text-[11px] font-semibold text-[#4C4563]">Google</span>
              </button>
              <button
                type="button"
                onClick={() => handleOAuthProvider('microsoft')}
                title="Continue with Microsoft"
                aria-label="Microsoft"
                className="py-2.5 px-3 rounded-2xl border border-[#E9E2F5] bg-white hover:bg-[#E0F2FE]/50 flex flex-col items-center justify-center gap-1 transition"
              >
                <MicrosoftLogoSvg />
                <span className="text-[11px] font-semibold text-[#4C4563]">Microsoft</span>
              </button>
              <button
                type="button"
                onClick={() => handleOAuthProvider('github')}
                title="Continue with GitHub"
                aria-label="GitHub"
                className="py-2.5 px-3 rounded-2xl border border-[#E9E2F5] bg-white hover:bg-[#F1F5F9] flex flex-col items-center justify-center gap-1 transition"
              >
                <GitHubLogoSvg />
                <span className="text-[11px] font-semibold text-[#4C4563]">GitHub</span>
              </button>
            </div>
          </form>
        )}

        {tab === 'personal' && (
          <form onSubmit={handleCompleteSignup} className="space-y-3.5">
            <div className="flex items-center gap-1.5 text-xs text-[#6D28D9] font-semibold">
              <User className="w-3.5 h-3.5" /> Create Account (Name, Role, Email & OTP Verification)
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#4C4563] mb-1">Full Name</label>
              <input
                required
                type="text"
                placeholder="Enter your full name"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-[#E9E2F5] bg-white text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#4C4563] mb-1">Your Role</label>
              <select
                value={role}
                onChange={(e) => setRole(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-[#E9E2F5] bg-white text-sm"
              >
                {STANDARD_ROLES.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
              {role === 'Other' && (
                <input
                  required
                  type="text"
                  placeholder="Enter your custom role (e.g. Architect, Doctor)"
                  value={customRole}
                  onChange={(e) => setCustomRole(e.target.value)}
                  className="mt-2 w-full px-3.5 py-2 rounded-xl border border-[#E9E2F5] bg-white text-sm"
                />
              )}
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#4C4563] mb-1">Email Address</label>
              <div className="flex gap-2">
                <input
                  required
                  type="email"
                  placeholder="Enter your email address"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="flex-1 px-3.5 py-2.5 rounded-xl border border-[#E9E2F5] bg-white text-sm"
                />
                <button
                  type="button"
                  disabled={loading}
                  onClick={handleSendSignupOtp}
                  className="px-4 py-2.5 rounded-xl bg-[#FCE7F3] text-[#9D174D] border border-[#FBCFE8] text-xs font-bold hover:bg-[#FBCFE8]/60 whitespace-nowrap"
                >
                  {loading ? 'Sending...' : otpSent ? 'Resend OTP' : 'Verify Email'}
                </button>
              </div>
            </div>

            {otpSent && (
              <div className="p-3.5 rounded-2xl bg-[#F3E8FF]/60 border border-[#DDD6FE] space-y-2.5">
                <label className="block text-xs font-bold text-[#6D28D9]">
                  Verify Email OTP (Sent via patilwork4@gmail.com)
                </label>
                <input
                  required
                  type="text"
                  maxLength={6}
                  placeholder="Enter 6-digit OTP"
                  value={otpCode}
                  onChange={(e) => setOtpCode(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#E9E2F5] bg-white text-sm tracking-widest font-mono"
                />
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-2.5 rounded-xl bg-[#7C3AED] text-white font-semibold text-sm hover:bg-[#6D28D9]"
                >
                  {loading ? 'Verifying & Creating Account...' : 'Verify OTP & Create Account'}
                </button>
              </div>
            )}

            <p className="text-[11px] text-[#5B5470]">
              Works for all roles. Your unique <code>@ClariScopeAI</code> username and password are generated automatically after OTP verification and emailed to you.
            </p>
          </form>
        )}

        {tab === 'organization' && (
          <form onSubmit={handleCompleteOrgSignup} className="space-y-3 max-h-[68vh] overflow-y-auto pr-1">
            <div className="flex items-center gap-1.5 text-xs text-[#6D28D9] font-semibold">
              <Building2 className="w-3.5 h-3.5" /> Organization Account (Auto-Generated Credentials via Email OTP)
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block text-xs font-semibold text-[#4C4563] mb-1">Organization Name</label>
                <input
                  required
                  placeholder="e.g. MedCare Systems"
                  value={orgName}
                  onChange={(e) => setOrgName(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-[#E9E2F5] bg-white text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#4C4563] mb-1">Organization Email</label>
                <input
                  required
                  type="email"
                  placeholder="contact@org.com"
                  value={orgEmail}
                  onChange={(e) => setOrgEmail(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-[#E9E2F5] bg-white text-sm"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#4C4563] mb-1">Team Name (Optional)</label>
              <input
                placeholder="e.g. Core Product Engineering"
                value={orgTeamName}
                onChange={(e) => setOrgTeamName(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-[#E9E2F5] bg-white text-sm"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block text-xs font-semibold text-[#4C4563] mb-1">Your Name</label>
                <input
                  required
                  placeholder="Full name"
                  value={orgUserName}
                  onChange={(e) => setOrgUserName(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-[#E9E2F5] bg-white text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#4C4563] mb-1">Your Role</label>
                <select
                  value={orgUserRole}
                  onChange={(e) => setOrgUserRole(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-[#E9E2F5] bg-white text-sm"
                >
                  {['Organization Admin', ...STANDARD_ROLES].map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {orgUserRole === 'Other' && (
              <input
                required
                placeholder="Specify your organization role"
                value={orgCustomRole}
                onChange={(e) => setOrgCustomRole(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-[#E9E2F5] bg-white text-sm"
              />
            )}

            <div>
              <label className="block text-xs font-semibold text-[#4C4563] mb-1">Your Organization User Email</label>
              <div className="flex gap-2">
                <input
                  required
                  type="email"
                  placeholder="you@org.com"
                  value={orgUserEmail}
                  onChange={(e) => setOrgUserEmail(e.target.value)}
                  className="flex-1 px-3 py-2 rounded-xl border border-[#E9E2F5] bg-white text-sm"
                />
                <button
                  type="button"
                  disabled={loading}
                  onClick={handleSendOrgSignupOtp}
                  className="px-4 py-2 rounded-xl bg-[#FCE7F3] text-[#9D174D] border border-[#FBCFE8] text-xs font-bold hover:bg-[#FBCFE8]/60 whitespace-nowrap"
                >
                  {loading ? 'Sending...' : orgOtpSent ? 'Resend OTP' : 'Verify Email'}
                </button>
              </div>
            </div>

            {orgOtpSent && (
              <div className="p-3.5 rounded-2xl bg-[#F3E8FF]/60 border border-[#DDD6FE] space-y-2.5">
                <label className="block text-xs font-bold text-[#6D28D9]">
                  Verify Organization Email OTP (Sent via patilwork4@gmail.com)
                </label>
                <input
                  required
                  type="text"
                  maxLength={6}
                  placeholder="Enter 6-digit OTP"
                  value={orgOtpCode}
                  onChange={(e) => setOrgOtpCode(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#E9E2F5] bg-white text-sm tracking-widest font-mono"
                />
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-2.5 rounded-xl bg-[#7C3AED] text-white font-semibold text-sm hover:bg-[#6D28D9]"
                >
                  {loading ? 'Creating Organization...' : 'Verify OTP & Create Organization'}
                </button>
              </div>
            )}

            <p className="text-[11px] text-[#5B5470]">
              No manual password needed — your organization username & password are automatically generated and emailed after verification.
            </p>
          </form>
        )}

        {tab === 'welcome' && (
          <div className="space-y-4 text-center py-2">
            <div className="w-12 h-12 rounded-2xl bg-[#DCFCE7] text-[#166534] flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-7 h-7" />
            </div>
            <h3 className="text-lg font-bold text-[#1F1B2E]">Welcome to ClariScope AI!</h3>
            <p className="text-sm text-[#4C4563]">
              {welcomeMsg || 'You have successfully created an account, we have sent you an email.'}
            </p>
            <p className="text-xs font-semibold text-[#6D28D9]">
              Email: {createdEmail} · Sign in with the username and password sent by ClariScope AI.
            </p>
            {deliveryIssue && (
              <div className="p-3 rounded-xl bg-[#FEF9C3] border border-[#FDE68A] text-xs text-[#854D0E] text-left">
                <strong>Email Delivery Note:</strong> {deliveryIssue}
              </div>
            )}
            <div className="flex flex-wrap gap-2 justify-center pt-2">
              <button
                type="button"
                disabled={loading}
                onClick={handleResendCredentials}
                className="px-4 py-2.5 rounded-xl border border-[#D5C8EB] bg-white text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-[#F3E8FF]/40"
              >
                <RefreshCw className="w-3.5 h-3.5" /> Resend Email
              </button>
              <button
                type="button"
                onClick={() => {
                  setInfo('Enter the username and password sent to your email.');
                  setError(null);
                  setTab('signin');
                }}
                className="px-5 py-2.5 rounded-xl bg-[#7C3AED] text-white text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-[#6D28D9]"
              >
                <Mail className="w-3.5 h-3.5" /> Go to Sign In
              </button>
            </div>
          </div>
        )}

        {tab === 'forgot' && (
          <form onSubmit={handleConfirmReset} className="space-y-3">
            <div className="text-xs text-[#5B5470]">
              Enter your registered email address or <code>@ClariScopeAI</code> username to receive a recovery code.
            </div>
            <div className="flex gap-2">
              <input
                required
                type="text"
                placeholder="Registered Email or Username"
                value={recoveryIdentifier}
                onChange={(e) => setRecoveryIdentifier(e.target.value)}
                className="flex-1 px-3 py-2 rounded-xl border border-[#E9E2F5] bg-white text-sm"
              />
              <button
                type="button"
                disabled={loading}
                onClick={handleRequestReset}
                className="px-3.5 py-2 rounded-xl bg-[#F3E8FF] text-[#6D28D9] text-xs font-semibold whitespace-nowrap"
              >
                {loading ? 'Sending...' : recoveryCodeSent ? 'Resend Code' : 'Send Code'}
              </button>
            </div>
            <input
              required
              type="text"
              maxLength={6}
              placeholder="6-digit Recovery Code"
              value={recoveryCode}
              onChange={(e) => setRecoveryCode(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-[#E9E2F5] bg-white text-sm font-mono tracking-widest"
            />
            <input
              required
              type="password"
              minLength={8}
              placeholder="New Password (8+ characters)"
              value={recoveryNewPass}
              onChange={(e) => setRecoveryNewPass(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-[#E9E2F5] bg-white text-sm"
            />
            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 rounded-xl bg-[#7C3AED] text-white text-sm font-semibold flex items-center justify-center gap-1.5 hover:bg-[#6D28D9]"
            >
              {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
              Reset Password
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
