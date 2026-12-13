import { useState } from 'react';
import {
  Activity,
  ArrowRight,
  Calendar,
  CheckCircle2,
  Cpu,
  Lock,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Stethoscope,
  UserPlus,
  Wrench,
} from 'lucide-react';
import type { Item } from '../types/brief';

interface VisualAppSimulatorProps {
  appTitle: string;
  domain?: string;
  domainLabel?: string;
  confirmedItems: Item[];
  unresolvedItems: Item[];
  isBuilt: boolean;
}

type SimScreen = 'landing' | 'signup' | 'signin' | 'workspace';

export function VisualAppSimulator({
  appTitle,
  domain = 'general',
  domainLabel = 'Custom Application',
  confirmedItems,
  unresolvedItems,
  isBuilt,
}: VisualAppSimulatorProps) {
  const [visualMode, setVisualMode] = useState<'before' | 'after'>(isBuilt ? 'after' : 'before');
  const [screen, setScreen] = useState<SimScreen>('landing');

  // Interactive simulation state (live UI flow across Landing -> Sign Up -> Sign In -> App Workflow)
  const [simSignedUpUser, setSimSignedUpUser] = useState<string>('');
  const [simName, setSimName] = useState('Aarav Sharma');
  const [simRole, setSimRole] = useState(
    domain === 'medical'
      ? 'Patient'
      : domain === 'engineering'
        ? 'Lead Engineer'
        : domain === 'education'
          ? 'Student'
          : 'Customer',
  );
  const [simEmail, setSimEmail] = useState('user@example.com');
  const [simOtpVisible, setSimOtpVisible] = useState(false);
  const [simOtpInput, setSimOtpInput] = useState('482910');
  const [simLoggedInAs, setSimLoggedInAs] = useState<string>('DemoUser001');

  // Interactive domain workflow records
  const [simEntries, setSimEntries] = useState<Array<{ id: number; title: string; status: string }>>(() => {
    if (domain === 'medical') {
      return [
        { id: 1, title: 'Dr. Mehta — Cardiology Follow-up (10:30 AM)', status: 'Confirmed Slot' },
        { id: 2, title: 'Lab Report #LR-402 Uploaded · CBC & Lipid Panel', status: 'Ready for Review' },
      ];
    }
    if (domain === 'engineering') {
      return [
        { id: 1, title: 'Beam Tolerance Check · 420.5 mm (±0.02 mm SI)', status: 'Verified Pass' },
        { id: 2, title: 'Pump Assembly CAD (STEP v3) · BOM Approved', status: 'Revision 3' },
      ];
    }
    if (domain === 'ecommerce') {
      return [
        { id: 1, title: 'Classic Cotton Kurta · Size M · Qty 2', status: 'In Cart (₹2,499)' },
        { id: 2, title: 'Express Courier Order #ORD-914', status: 'Paid Verified' },
      ];
    }
    return [
      { id: 1, title: confirmedItems[0]?.label || 'Primary Application Workflow Active', status: 'Live Module' },
      { id: 2, title: confirmedItems[1]?.label || 'User Portal & Enquiry Submission', status: 'Active' },
    ];
  });
  const [newEntryText, setNewEntryText] = useState('');

  const effectiveBuiltStyle = visualMode === 'after';

  const DomainIcon =
    domain === 'medical'
      ? Stethoscope
      : domain === 'engineering'
        ? Wrench
        : domain === 'ecommerce'
          ? ShoppingBag
          : Sparkles;

  const sampleRoles =
    domain === 'medical'
      ? ['Patient', 'Doctor', 'Clinic Admin']
      : domain === 'engineering'
        ? ['Lead Engineer', 'QA Reviewer', 'CAD Operator']
        : domain === 'education'
          ? ['Student', 'Instructor', 'Coordinator']
          : ['Customer', 'Team Member', 'Manager'];

  const handleAddSimEntry = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newEntryText.trim()) return;
    setSimEntries([{ id: Date.now(), title: newEntryText.trim(), status: effectiveBuiltStyle ? 'Saved Live' : 'Draft Preview' }, ...simEntries]);
    setNewEntryText('');
  };

  return (
    <div className="space-y-3">
      {/* Visualization Mode Toggle: UI Before Building vs UI After Building */}
      <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-2xl bg-[#F3E8FF]/60 border border-[#DDD6FE]">
        <div className="flex items-center gap-2 text-xs font-bold text-[#4C1D95]">
          <Cpu className="w-4 h-4" />
          Interactive UI Visualization:
        </div>
        <div className="flex gap-1.5 bg-white p-1 rounded-xl border border-[#E9E2F5]">
          <button
            type="button"
            onClick={() => setVisualMode('before')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition ${
              visualMode === 'before'
                ? 'bg-[#FEF9C3] text-[#854D0E] border border-[#FCD34D]'
                : 'text-[#5B5470] hover:bg-[#FAF5FF]'
            }`}
          >
            UI Before Building (Visual Wireframe)
          </button>
          <button
            type="button"
            onClick={() => setVisualMode('after')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition ${
              visualMode === 'after'
                ? 'bg-[#DCFCE7] text-[#166534] border border-[#6EE7B7]'
                : 'text-[#5B5470] hover:bg-[#FAF5FF]'
            }`}
          >
            UI After Building {isBuilt ? '(Live Built App ✓)' : '(Final Production Look)'}
          </button>
        </div>
      </div>

      {/* Mode Explanation Banner */}
      <div
        className={`px-3.5 py-2 rounded-xl text-[11px] font-medium flex flex-wrap justify-between items-center gap-2 ${
          effectiveBuiltStyle
            ? 'bg-[#ECFDF5] border border-[#6EE7B7] text-[#065F46]'
            : 'bg-[#FFFBEB] border border-[#FCD34D] text-[#92400E]'
        }`}
      >
        <span>
          {effectiveBuiltStyle
            ? 'UI After Building: Final styled interface showing working Sign Up, Sign In & interactive app flows.'
            : 'UI Before Building: Visual layout preview (click Landing, Sign Up, Sign In & App screens to see how every screen will look & work before generating code).'}
        </span>
        <span className="font-bold">{domainLabel}</span>
      </div>

      {/* Interactive Mockup Browser Frame */}
      <div
        className={`rounded-3xl overflow-hidden shadow-md transition-all ${
          effectiveBuiltStyle
            ? 'border-2 border-[#7C3AED] bg-white'
            : 'border-2 border-dashed border-[#94A3B8] bg-[#F8FAFC]'
        }`}
      >
        {/* Browser Chrome & Clickable Page Switcher */}
        <div className="bg-[#1F1B2E] text-white px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#FB7185]" />
            <span className="w-2.5 h-2.5 rounded-full bg-[#FBBF24]" />
            <span className="w-2.5 h-2.5 rounded-full bg-[#34D399]" />
            <span className="ml-2 px-2.5 py-0.5 rounded bg-white/10 font-mono text-[10px]">
              https://{(appTitle || 'my-app').toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 22)}.vercel.app/{screen}
            </span>
          </div>
          <div className="flex flex-wrap gap-1">
            {(
              [
                ['landing', '1. Landing Page'],
                ['signup', '2. Sign Up & OTP'],
                ['signin', '3. Sign In'],
                ['workspace', '4. Working App'],
              ] as const
            ).map(([k, lbl]) => (
              <button
                key={k}
                type="button"
                onClick={() => setScreen(k)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition ${
                  screen === k ? 'bg-[#7C3AED] text-white' : 'bg-white/10 text-[#E9E2F5] hover:bg-white/20'
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>
        </div>

        {/* Simulated Visual Canvas */}
        <div className="p-5 sm:p-6 space-y-5 text-xs text-[#1F1B2E]">
          {/* In-App Top Navbar inside Simulated App */}
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#E9E2F5]">
            <div className="flex items-center gap-2 font-bold text-sm text-[#4C1D95]">
              <span className="w-7 h-7 rounded-xl bg-[#F3E8FF] flex items-center justify-center">
                <DomainIcon className="w-4 h-4 text-[#7C3AED]" />
              </span>
              <span>{appTitle.slice(0, 34) || domainLabel}</span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setScreen('landing')}
                className="px-2.5 py-1 rounded-lg hover:bg-[#F3E8FF] font-semibold"
              >
                Home
              </button>
              <button
                type="button"
                onClick={() => setScreen('signin')}
                className="px-2.5 py-1 rounded-lg border border-[#D5C8EB] font-semibold"
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => setScreen('signup')}
                className="px-3 py-1 rounded-lg bg-[#7C3AED] text-white font-semibold"
              >
                Sign Up
              </button>
            </div>
          </div>

          {/* SCREEN 1: VISUAL LANDING PAGE */}
          {screen === 'landing' && (
            <div className="space-y-4">
              <div
                className={`p-6 rounded-2xl flex flex-col sm:flex-row items-center justify-between gap-4 ${
                  effectiveBuiltStyle
                    ? 'bg-gradient-to-r from-[#F3E8FF] via-[#FCE7F3]/70 to-[#E0F2FE]'
                    : 'bg-white border border-dashed border-[#CBD5E1]'
                }`}
              >
                <div className="space-y-2 max-w-md">
                  <span className="inline-block px-2.5 py-0.5 rounded-full bg-white text-[#6D28D9] font-bold text-[10px]">
                    {domainLabel} · {effectiveBuiltStyle ? 'Production UI' : 'Pre-Build Visual Concept'}
                  </span>
                  <h4 className="text-lg sm:text-xl font-bold text-[#1F1B2E]">
                    {appTitle.slice(0, 68) || `Smart ${domainLabel} Platform`}
                  </h4>
                  <p className="text-[#4C4563]">
                    Clean user-friendly experience tailored for {sampleRoles.join(', ')} with verified authentication &amp; live workflow tracking.
                  </p>
                  <div className="flex flex-wrap gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setScreen('signup')}
                      className="px-4 py-2 rounded-xl bg-[#7C3AED] text-white font-bold inline-flex items-center gap-1"
                    >
                      Get Started / Sign Up <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setScreen('workspace')}
                      className="px-4 py-2 rounded-xl bg-white border border-[#D5C8EB] font-semibold"
                    >
                      Preview App Workflow
                    </button>
                  </div>
                </div>
                <div className="w-36 h-28 rounded-2xl bg-white border border-[#E9E2F5] shadow-xs flex flex-col items-center justify-center p-3 text-center">
                  <DomainIcon className="w-9 h-9 text-[#7C3AED] mb-1.5" />
                  <strong className="text-[11px]">{confirmedItems.length} Core Modules</strong>
                  <span className="text-[10px] text-[#6E6785]">{unresolvedItems.length} Open Options</span>
                </div>
              </div>

              {/* Feature Cards Strip */}
              <div className="grid sm:grid-cols-3 gap-3">
                {(confirmedItems.length > 0 ? confirmedItems.slice(0, 3) : [{ id: 'f1', label: 'Core Interactive Module', reason: 'Included workflow' }]).map((item, idx) => (
                  <div key={item.id} className="p-3.5 rounded-2xl bg-white border border-[#E9E2F5] space-y-1">
                    <div className="text-[10px] font-bold text-[#166534]">FEATURE #{idx + 1}</div>
                    <div className="font-bold text-[#1F1B2E]">{item.label}</div>
                    <div className="text-[11px] text-[#6E6785]">Interactive screen connected cleanly.</div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* SCREEN 2: VISUAL SIGN UP & OTP */}
          {screen === 'signup' && (
            <div className="max-w-md mx-auto p-5 rounded-2xl bg-white border border-[#E9E2F5] space-y-3">
              <div className="flex items-center gap-2 font-bold text-sm text-[#6D28D9]">
                <UserPlus className="w-4 h-4" /> Create Your {domainLabel} Account
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[10px] font-bold text-[#5B5470] mb-1">Full Name</label>
                  <input value={simName} onChange={(e) => setSimName(e.target.value)} className="w-full px-2.5 py-1.5 rounded-lg border border-[#E9E2F5]" />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-[#5B5470] mb-1">Role</label>
                  <select value={simRole} onChange={(e) => setSimRole(e.target.value)} className="w-full px-2.5 py-1.5 rounded-lg border border-[#E9E2F5]">
                    {sampleRoles.map((r) => <option key={r}>{r}</option>)}
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-[10px] font-bold text-[#5B5470] mb-1">Email Address</label>
                <div className="flex gap-1.5">
                  <input value={simEmail} onChange={(e) => setSimEmail(e.target.value)} className="flex-1 px-2.5 py-1.5 rounded-lg border border-[#E9E2F5]" />
                  <button
                    type="button"
                    onClick={() => setSimOtpVisible(true)}
                    className="px-3 py-1.5 rounded-lg bg-[#FCE7F3] text-[#9D174D] font-bold"
                  >
                    Verify Email
                  </button>
                </div>
              </div>
              {simOtpVisible && (
                <div className="p-3 rounded-xl bg-[#F3E8FF]/60 border border-[#DDD6FE] space-y-2">
                  <div className="text-[11px] font-bold text-[#6D28D9]">Enter 6-Digit Email OTP (Sample Demo Flow)</div>
                  <div className="flex gap-2">
                    <input value={simOtpInput} onChange={(e) => setSimOtpInput(e.target.value)} className="flex-1 px-2.5 py-1.5 rounded-lg border border-[#E9E2F5] font-mono" />
                    <button
                      type="button"
                      onClick={() => {
                        const cleanUser = `${simName.replace(/[^A-Za-z]/g, '').slice(0, 10) || 'User'}001`;
                        setSimSignedUpUser(cleanUser);
                        setSimLoggedInAs(`${cleanUser} (${simRole})`);
                        setScreen('signin');
                      }}
                      className="px-3 py-1.5 rounded-lg bg-[#7C3AED] text-white font-bold"
                    >
                      Verify &amp; Create
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* SCREEN 3: VISUAL SIGN IN & SAMPLE CREDENTIALS FLOW */}
          {screen === 'signin' && (
            <div className="max-w-md mx-auto p-5 rounded-2xl bg-white border border-[#E9E2F5] space-y-3">
              <div className="flex items-center gap-2 font-bold text-sm text-[#6D28D9]">
                <Lock className="w-4 h-4" /> Sign In Screen Preview
              </div>
              {simSignedUpUser && (
                <div className="p-2.5 rounded-xl bg-[#DCFCE7] text-[#166534] text-[11px]">
                  <strong>Account created in preview:</strong> Username <code>{simSignedUpUser}</code> · Auto-emailed credentials ready to sign in!
                </div>
              )}
              <div className="p-2.5 rounded-xl bg-[#FAF5FF] border border-[#E9E2F5] text-[11px]">
                <strong>Preview Credentials Hint:</strong> Sample ID <code>{simSignedUpUser || 'DemoUser001'}</code> · Pass <code>Demo#2026</code>
              </div>
              <input readOnly value={simSignedUpUser || 'DemoUser001'} className="w-full px-3 py-2 rounded-lg border border-[#E9E2F5] bg-[#FFFDF9]" />
              <input readOnly type="password" value="Demo#2026" className="w-full px-3 py-2 rounded-lg border border-[#E9E2F5] bg-[#FFFDF9]" />
              <button
                type="button"
                onClick={() => setScreen('workspace')}
                className="w-full py-2 rounded-xl bg-[#7C3AED] text-white font-bold"
              >
                Sign In to App Dashboard →
              </button>
            </div>
          )}

          {/* SCREEN 4: WORKING DOMAIN APP WORKFLOW */}
          {screen === 'workspace' && (
            <div className="space-y-4">
              <div className="flex flex-wrap justify-between items-center gap-2 p-3 rounded-2xl bg-[#F3E8FF]/60">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-[#166534]" />
                  <span>Signed in as: <strong>{simLoggedInAs}</strong></span>
                </div>
                <span className="px-2.5 py-0.5 rounded-full bg-white text-[#6D28D9] font-bold">
                  {effectiveBuiltStyle ? 'Live Working Controls' : 'Wireframe App View'}
                </span>
              </div>

              <form onSubmit={handleAddSimEntry} className="flex gap-2">
                <input
                  value={newEntryText}
                  onChange={(e) => setNewEntryText(e.target.value)}
                  placeholder={
                    domain === 'medical'
                      ? 'Add test appointment / patient note...'
                      : domain === 'engineering'
                        ? 'Add engineering calculation / BOM item...'
                        : 'Add new workflow record to test live UI...'
                  }
                  className="flex-1 px-3 py-2 rounded-xl border border-[#D5C8EB] bg-white"
                />
                <button type="submit" className="px-4 py-2 rounded-xl bg-[#7C3AED] text-white font-bold">
                  + Test Action
                </button>
              </form>

              <div className="grid sm:grid-cols-2 gap-2.5">
                {simEntries.map((entry) => (
                  <div key={entry.id} className="p-3 rounded-2xl bg-white border border-[#E9E2F5] flex justify-between items-center gap-2">
                    <div className="flex items-center gap-2">
                      {domain === 'medical' ? (
                        <Calendar className="w-4 h-4 text-[#EC4899] shrink-0" />
                      ) : (
                        <Activity className="w-4 h-4 text-[#7C3AED] shrink-0" />
                      )}
                      <span className="font-semibold">{entry.title}</span>
                    </div>
                    <span className="px-2 py-0.5 rounded-full bg-[#DCFCE7] text-[#166534] text-[10px] font-bold shrink-0">
                      {entry.status}
                    </span>
                  </div>
                ))}
              </div>

              {unresolvedItems.length > 0 && (
                <div className="p-2.5 rounded-xl bg-[#FEF9C3]/60 border border-[#FCD34D] text-[11px] text-[#854D0E] flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    Note: {unresolvedItems.length} unconfirmed item(s) remain optional placeholders until you confirm them.
                  </span>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
