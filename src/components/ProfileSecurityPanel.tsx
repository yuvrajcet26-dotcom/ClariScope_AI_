import { useState } from 'react';
import { Download, KeyRound, Mail, ShieldCheck, Smartphone } from 'lucide-react';
import { apiFetch, setAuthTokens, type AuthUser } from '../services/api';

interface ProfileSecurityPanelProps {
  user: AuthUser;
  onUserUpdated: (user: AuthUser) => void;
}

export function ProfileSecurityPanel({ user, onUserUpdated }: ProfileSecurityPanelProps) {
  const [fullName, setFullName] = useState(user.fullName);
  const [profileTitle, setProfileTitle] = useState(user.profileTitle);
  const [profileBio, setProfileBio] = useState(user.profileBio);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Email verification
  const [verifyCode, setVerifyCode] = useState('');

  // Regular-user OTP password change
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [otpRequested, setOtpRequested] = useState(false);
  const [otpCode, setOtpCode] = useState('');

  // Team-account exception password change
  const [currentPassword, setCurrentPassword] = useState('');
  const [totpCode, setTotpCode] = useState('');

  // MFA Setup
  const [mfaSecret, setMfaSecret] = useState<string | null>(null);
  const [mfaSetupCode, setMfaSetupCode] = useState('');

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusMsg(null);
    setErrorMsg(null);
    const resp = await apiFetch<{ user: AuthUser }>('/auth/profile', {
      method: 'PATCH',
      body: JSON.stringify({ fullName, profileTitle, profileBio }),
    });
    if (resp.ok) {
      onUserUpdated(resp.data.user);
      setStatusMsg('Profile details saved.');
    } else {
      setErrorMsg(resp.data.error || 'Could not update profile.');
    }
  };

  const handleVerifyEmail = async () => {
    setErrorMsg(null);
    const resp = await apiFetch('/auth/verify-email', {
      method: 'POST',
      body: JSON.stringify({ code: verifyCode }),
    });
    if (resp.ok) {
      onUserUpdated({ ...user, emailVerified: true });
      setStatusMsg('Email address verified!');
    } else {
      setErrorMsg(resp.data.error || 'Verification failed.');
    }
  };

  const handleResendVerification = async () => {
    const resp = await apiFetch<{ message: string }>('/auth/resend-verification', { method: 'POST' });
    setStatusMsg(resp.data.message || 'Verification requested.');
  };

  const handleRequestOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setStatusMsg(null);
    const resp = await apiFetch<{ message: string; sender: string }>('/auth/password-change/request-otp', {
      method: 'POST',
      body: JSON.stringify({ newPassword, confirmPassword }),
    });
    if (!resp.ok) {
      setErrorMsg(resp.data.error || 'Could not send OTP.');
      return;
    }
    setOtpRequested(true);
    setStatusMsg(resp.data.message || 'OTP sent via patilwork4@gmail.com.');
  };

  const handleConfirmOtpChange = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const resp = await apiFetch<{ user: AuthUser; accessToken: string; refreshToken: string }>(
      '/auth/password-change/confirm',
      {
        method: 'POST',
        body: JSON.stringify({ otp: otpCode, newPassword, confirmPassword }),
      },
    );
    if (!resp.ok) {
      setErrorMsg(resp.data.error || 'OTP verification failed.');
      return;
    }
    setAuthTokens(resp.data.accessToken, resp.data.refreshToken);
    onUserUpdated(resp.data.user);
    setOtpRequested(false);
    setNewPassword('');
    setConfirmPassword('');
    setOtpCode('');
    setStatusMsg('Password updated after OTP verification. Previous sessions invalidated.');
  };

  const handleTeamPasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const resp = await apiFetch<{ user: AuthUser; accessToken: string; refreshToken: string }>(
      '/auth/password-change/team',
      {
        method: 'POST',
        body: JSON.stringify({ currentPassword, newPassword, confirmPassword, totpCode }),
      },
    );
    if (!resp.ok) {
      setErrorMsg(resp.data.error || 'Team password change failed.');
      return;
    }
    setAuthTokens(resp.data.accessToken, resp.data.refreshToken);
    onUserUpdated(resp.data.user);
    setCurrentPassword('');
    setNewPassword('');
    setConfirmPassword('');
    setTotpCode('');
    setStatusMsg('Official team password updated securely with audit logging.');
  };

  const handleSetupMfa = async () => {
    const resp = await apiFetch<{ secret: string }>('/auth/mfa/setup', { method: 'POST' });
    if (resp.ok) setMfaSecret(resp.data.secret);
  };

  const handleEnableMfa = async () => {
    const resp = await apiFetch('/auth/mfa/enable', {
      method: 'POST',
      body: JSON.stringify({ code: mfaSetupCode }),
    });
    if (resp.ok) {
      onUserUpdated({ ...user, mfaEnabled: true });
      setMfaSecret(null);
      setStatusMsg('Authenticator MFA enabled.');
    } else {
      setErrorMsg(resp.data.error || 'Invalid authenticator code.');
    }
  };

  const handleExportData = async () => {
    const resp = await apiFetch('/auth/export-my-data');
    if (resp.ok) {
      const blob = new Blob([JSON.stringify(resp.data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `clariscope-data-${user.username}.json`;
      a.click();
      URL.revokeObjectURL(url);
    }
  };

  return (
    <div className="space-y-6">
      {statusMsg && (
        <div className="p-3 rounded-2xl bg-[#DCFCE7] text-[#166534] text-sm border border-[#BBF7D0]">
          {statusMsg}
        </div>
      )}
      {errorMsg && (
        <div className="p-3 rounded-2xl bg-[#FEE2E2] text-[#991B1B] text-sm border border-[#FECACA]">
          {errorMsg}
        </div>
      )}

      {/* Profile Overview */}
      <form onSubmit={handleSaveProfile} className="cs-card p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-lg font-bold">Account Profile</h3>
            <p className="text-xs text-[#5B5470]">
              Username: <code>{user.username}</code> · Account Type: <strong>{user.accountType}</strong>
              {user.officialRole ? ` · Official Role: ${user.officialRole}` : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={handleExportData}
            className="px-3 py-1.5 rounded-xl border border-[#E9E2F5] bg-[#FFFDF9] text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" /> Export My Data
          </button>
        </div>

        <div className="grid sm:grid-cols-2 gap-3 text-sm">
          <input value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Full Name" className="px-3 py-2 rounded-xl border border-[#E9E2F5]" />
          <input value={profileTitle} onChange={(e) => setProfileTitle(e.target.value)} placeholder="Role / Title" className="px-3 py-2 rounded-xl border border-[#E9E2F5]" />
        </div>
        <textarea value={profileBio} onChange={(e) => setProfileBio(e.target.value)} placeholder="Bio / Workspace notes" rows={2} className="w-full px-3 py-2 rounded-xl border border-[#E9E2F5] text-sm" />
        <button type="submit" className="px-4 py-2 rounded-xl bg-[#7C3AED] text-white text-sm font-semibold">
          Save Profile
        </button>
      </form>

      {/* Email Verification */}
      <div className="cs-card p-6 space-y-3">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div className="flex items-center gap-2 font-bold">
            <Mail className="w-4 h-4 text-[#7C3AED]" />
            <span>Email: {user.email || 'Not configured'}</span>
          </div>
          <span className={`text-xs font-bold px-2.5 py-0.5 rounded-full ${user.emailVerified ? 'bg-[#DCFCE7] text-[#166534]' : 'bg-[#FEF9C3] text-[#854D0E]'}`}>
            {user.emailVerified ? 'Verified' : 'Unverified'}
          </span>
        </div>
        {!user.emailVerified && user.email && (
          <div className="flex flex-wrap gap-2">
            <input value={verifyCode} onChange={(e) => setVerifyCode(e.target.value)} placeholder="6-digit verification code" className="px-3 py-1.5 rounded-xl border border-[#E9E2F5] text-sm" />
            <button type="button" onClick={handleVerifyEmail} className="px-3 py-1.5 rounded-xl bg-[#7C3AED] text-white text-xs font-semibold">
              Verify Email
            </button>
            <button type="button" onClick={handleResendVerification} className="px-3 py-1.5 rounded-xl bg-[#F3E8FF] text-[#6D28D9] text-xs font-semibold">
              Resend Code
            </button>
          </div>
        )}
      </div>

      {/* Password Security Policy */}
      <div className="cs-card p-6 space-y-4">
        <div className="flex items-center gap-2">
          <KeyRound className="w-5 h-5 text-[#7C3AED]" />
          <h3 className="text-lg font-bold">Password & Security Settings</h3>
        </div>

        {user.isOfficialTeam ? (
          <form onSubmit={handleTeamPasswordChange} className="space-y-3">
            <div className="p-3 rounded-xl bg-[#FCE7F3]/60 border border-[#FBCFE8] text-xs text-[#9D174D]">
              <strong>Official Team Account Policy ({user.officialRole}):</strong> Re-authenticate with your current password (and Authenticator MFA if enabled). Regular-user email OTP is not required.
            </div>
            <input required type="password" placeholder="Current Password" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-[#E9E2F5] text-sm" />
            <div className="grid sm:grid-cols-2 gap-3">
              <input required type="password" placeholder="New Password (10+ chars)" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} className="px-3 py-2 rounded-xl border border-[#E9E2F5] text-sm" />
              <input required type="password" placeholder="Confirm New Password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} className="px-3 py-2 rounded-xl border border-[#E9E2F5] text-sm" />
            </div>
            {user.mfaEnabled && (
              <input required placeholder="6-digit Authenticator MFA Code" value={totpCode} onChange={(e) => setTotpCode(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-[#E9E2F5] text-sm" />
            )}
            <button type="submit" className="px-4 py-2 rounded-xl bg-[#7C3AED] text-white text-sm font-semibold">
              Update Team Password
            </button>
          </form>
        ) : !otpRequested ? (
          <form onSubmit={handleRequestOtp} className="space-y-3">
            <div className="p-3 rounded-xl bg-[#E0F2FE]/60 border border-[#BAE6FD] text-xs text-[#075985]">
              Changing your password sends a single-use, time-limited OTP from <strong>patilwork4@gmail.com</strong> to your verified email address.
            </div>
            <div className="grid sm:grid-cols-2 gap-3">
              <input required type="password" placeholder="New Password (8+ chars)" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} className="px-3 py-2 rounded-xl border border-[#E9E2F5] text-sm" />
              <input required type="password" placeholder="Confirm New Password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} className="px-3 py-2 rounded-xl border border-[#E9E2F5] text-sm" />
            </div>
            <button type="submit" className="px-4 py-2 rounded-xl bg-[#7C3AED] text-white text-sm font-semibold">
              Send Verification OTP
            </button>
          </form>
        ) : (
          <form onSubmit={handleConfirmOtpChange} className="space-y-3">
            <input required placeholder="Enter 6-digit OTP from patilwork4@gmail.com" value={otpCode} onChange={(e) => setOtpCode(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-[#E9E2F5] text-sm" />
            <div className="flex gap-2">
              <button type="submit" className="px-4 py-2 rounded-xl bg-[#7C3AED] text-white text-sm font-semibold">
                Verify OTP & Change Password
              </button>
              <button type="button" onClick={() => setOtpRequested(false)} className="px-4 py-2 rounded-xl border border-[#E9E2F5] text-sm">
                Cancel
              </button>
            </div>
          </form>
        )}

        {/* Authenticator MFA */}
        <div className="pt-4 border-t border-[#E9E2F5] space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-sm font-semibold flex items-center gap-1.5">
              <Smartphone className="w-4 h-4 text-[#7C3AED]" /> Authenticator App MFA
            </span>
            {user.mfaEnabled ? (
              <span className="text-xs font-bold text-[#166534] flex items-center gap-1">
                <ShieldCheck className="w-3.5 h-3.5" /> Enabled
              </span>
            ) : (
              <button type="button" onClick={handleSetupMfa} className="text-xs font-semibold text-[#6D28D9] underline">
                Set up TOTP MFA
              </button>
            )}
          </div>
          {mfaSecret && (
            <div className="p-3 rounded-xl bg-[#F3E8FF]/60 text-xs space-y-2">
              <div>Add this secret to Google Authenticator / Authy: <code className="font-bold">{mfaSecret}</code></div>
              <div className="flex gap-2">
                <input placeholder="Enter 6-digit code" value={mfaSetupCode} onChange={(e) => setMfaSetupCode(e.target.value)} className="px-2.5 py-1.5 rounded-lg border border-[#E9E2F5] bg-white" />
                <button type="button" onClick={handleEnableMfa} className="px-3 py-1.5 rounded-lg bg-[#7C3AED] text-white font-semibold">
                  Confirm & Enable
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
