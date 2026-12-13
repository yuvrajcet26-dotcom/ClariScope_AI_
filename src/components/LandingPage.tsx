import { useEffect, useState } from 'react';
import {
  ArrowRight,
  Building2,
  CheckCircle2,
  Compass,
  FileText,
  GitBranch,
  Layers,
  Lock,
  Mail,
  MessageSquare,
  Mic,
  Phone,
  Rocket,
  ShieldCheck,
  Sparkles,
  Users,
} from 'lucide-react';
import { apiFetch } from '../services/api';
import { RobotMascot } from './RobotMascot';

interface PublicNotice {
  id: string;
  title: string;
  body: string;
  category: string;
  pinned: number;
  publish_at: string;
}

interface TeamMemberPublic {
  fullName: string;
  officialRole: string;
  responsibility: string;
}

interface LandingPageProps {
  onOpenAuth: (mode: 'signin' | 'register') => void;
}

const FALLBACK_TEAM: TeamMemberPublic[] = [
  { fullName: 'Yuvraj Nandu Patil', officialRole: 'Owner 1', responsibility: 'Product architecture, coordination, integration' },
  { fullName: 'Payal Patil', officialRole: 'CEO 1', responsibility: 'Research, industry requirement suggestions' },
  { fullName: 'Vidhi Chandrashekhar Patil', officialRole: 'CEO 2', responsibility: 'Adaptive questionnaire logic' },
  { fullName: 'Sharvari Balapurkar', officialRole: 'Owner 2', responsibility: 'Classification, Quote Lock, traceability' },
  { fullName: 'Vaibhavi Borse', officialRole: 'CEO 3', responsibility: 'Frontend and user experience' },
  { fullName: 'Aditi Ranalkar', officialRole: 'CEO 4', responsibility: 'Testing, validation, documentation' },
];

export function LandingPage({ onOpenAuth }: LandingPageProps) {
  const [team, setTeam] = useState<TeamMemberPublic[]>(FALLBACK_TEAM);
  const [notices, setNotices] = useState<PublicNotice[]>([]);

  const [contactForm, setContactForm] = useState({
    name: '',
    email: '',
    phone: '',
    subject: '',
    category: 'General Inquiry',
    message: '',
  });
  const [contactStatus, setContactStatus] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [submittingContact, setSubmittingContact] = useState(false);

  useEffect(() => {
    apiFetch<{ team?: TeamMemberPublic[]; notices?: PublicNotice[] }>('/public/info').then((r) => {
      if (r.ok && r.data.team) setTeam(r.data.team);
      if (r.ok && r.data.notices) setNotices(r.data.notices);
    });
  }, []);

  const handleSubmitContact = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmittingContact(true);
    setContactStatus(null);
    const resp = await apiFetch<{ referenceId: string }>('/contact', {
      method: 'POST',
      body: JSON.stringify(contactForm),
    });
    setSubmittingContact(false);
    if (!resp.ok) {
      setContactStatus({ type: 'err', text: resp.data.error || 'Could not submit inquiry.' });
      return;
    }
    setContactStatus({
      type: 'ok',
      text: `Inquiry logged with Reference ID ${resp.data.referenceId}. Acknowledgement queued via patilwork4@gmail.com.`,
    });
    setContactForm({ name: '', email: '', phone: '', subject: '', category: 'General Inquiry', message: '' });
  };

  return (
    <div className="min-h-screen bg-[#FFFDF9] text-[#1F1B2E]">
      {/* Sticky Navigation (no direct bypass button to Dashboard) */}
      <header className="sticky top-0 z-30 backdrop-blur-md bg-[#FFFDF9]/90 border-b border-[#E9E2F5]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
          <a href="#home" className="flex items-center gap-2.5 no-underline text-[#1F1B2E]">
            <img
              src="/assets/robots/clari-landing.png"
              alt="ClariScope AI logo"
              className="w-9 h-9 rounded-xl object-cover border border-[#E9E2F5]"
            />
            <div>
              <span className="font-bold text-lg tracking-tight">ClariScope AI</span>
              <span className="hidden sm:inline-block ml-2 text-xs font-semibold px-2 py-0.5 rounded-full bg-[#F3E8FF] text-[#6D28D9]">
                Nothing Without a Quote.
              </span>
            </div>
          </a>

          <nav className="hidden lg:flex items-center gap-5 text-sm font-medium text-[#4C4563]">
            <a href="#home" className="hover:text-[#7C3AED]">Home</a>
            <a href="#about" className="hover:text-[#7C3AED]">About Us</a>
            <a href="#features" className="hover:text-[#7C3AED]">Features</a>
            <a href="#how-it-works" className="hover:text-[#7C3AED]">How It Works</a>
            <a href="#reliability" className="hover:text-[#7C3AED]">Reliability</a>
            <a href="#team" className="hover:text-[#7C3AED]">Our Team</a>
            <a href="#notices" className="hover:text-[#7C3AED]">Notice Board</a>
            <a href="#contact" className="hover:text-[#7C3AED]">Contact Us</a>
          </nav>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onOpenAuth('signin')}
              className="px-3.5 py-2 rounded-xl text-sm font-semibold border border-[#E9E2F5] bg-white hover:bg-[#F3E8FF]/40"
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => onOpenAuth('register')}
              className="px-3.5 py-2 rounded-xl text-sm font-semibold bg-[#7C3AED] text-white hover:bg-[#6D28D9]"
            >
              Create Account
            </button>
          </div>
        </div>
      </header>

      {/* Hero Section with Purple/Lavender Clari Robot */}
      <section id="home" className="cs-pastel-hero py-14 sm:py-20 border-b border-[#E9E2F5]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 grid lg:grid-cols-12 gap-10 items-center">
          <div className="lg:col-span-7 space-y-6">
            <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#F3E8FF] text-[#6D28D9] text-xs font-semibold border border-[#DDD6FE]">
              <Sparkles className="w-3.5 h-3.5" />
              Turn Ideas Into Clarity · Nothing Without a Quote.
            </div>
            <h1 className="text-4xl sm:text-5xl lg:text-6xl font-extrabold tracking-tight text-[#1F1B2E] leading-tight">
              Turn Ideas Into Clarity. ✨
            </h1>
            <p className="text-lg sm:text-xl font-semibold text-[#6D28D9]">
              Build Better. Define Better. Deliver Better.
            </p>
            <p className="text-base sm:text-lg text-[#4C4563] max-w-2xl leading-relaxed">
              ClariScope AI helps individuals, teams, and organizations turn unclear project ideas into clear, evidence-backed requirements, organized plans, visual previews, and real functional applications—without guesswork.
            </p>
            <div className="flex flex-wrap gap-3 pt-2">
              <button
                type="button"
                onClick={() => onOpenAuth('register')}
                className="inline-flex items-center gap-2 px-6 py-3.5 rounded-2xl bg-[#7C3AED] text-white font-semibold hover:bg-[#6D28D9] shadow-sm"
              >
                Create Account
                <ArrowRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => onOpenAuth('signin')}
                className="inline-flex items-center gap-2 px-6 py-3.5 rounded-2xl bg-white border border-[#D5C8EB] text-[#1F1B2E] font-semibold hover:bg-[#FCE7F3]/50"
              >
                Sign In to Workspace
              </button>
            </div>
          </div>

          <div className="lg:col-span-5 flex flex-col items-center">
            <div className="cs-card p-6 sm:p-8 flex flex-col items-center text-center bg-gradient-to-b from-white to-[#FAF5FF]">
              <RobotMascot
                role="clari_landing"
                mood="welcome"
                size="lg"
                caption="Clari · Your Clarity Guide"
              />
              <p className="mt-4 text-sm text-[#4C4563] max-w-xs">
                “Every confirmed decision stays connected to your exact words or confirmed visual evidence.”
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* About ClariScope AI — Plain Everyday Language (No Internal Technical Jargon) */}
      <section id="about" className="max-w-7xl mx-auto px-4 sm:px-6 py-14">
        <div className="grid md:grid-cols-12 gap-8 items-center">
          <div className="md:col-span-7 cs-card p-7 bg-[#FFFDF9] space-y-4">
            <h2 className="text-2xl sm:text-3xl font-bold">What is ClariScope AI?</h2>
            <p className="text-[#4C4563] leading-relaxed">
              ClariScope AI is an intelligent platform that helps individuals, businesses, and organizations convert their ideas into clear project requirements, structured plans, complete documentation, and functional everyday applications.
            </p>
            <h3 className="text-lg font-bold pt-2">What does it do for you?</h3>
            <ul className="grid sm:grid-cols-2 gap-2.5 text-sm text-[#4C4563]">
              <li className="flex items-start gap-2"><CheckCircle2 className="w-4 h-4 text-[#166534] shrink-0 mt-0.5" /> Understands your project idea or client request</li>
              <li className="flex items-start gap-2"><CheckCircle2 className="w-4 h-4 text-[#166534] shrink-0 mt-0.5" /> Spots unclear wording and missing decisions</li>
              <li className="flex items-start gap-2"><CheckCircle2 className="w-4 h-4 text-[#166534] shrink-0 mt-0.5" /> Asks simple, relevant clarification questions</li>
              <li className="flex items-start gap-2"><CheckCircle2 className="w-4 h-4 text-[#166534] shrink-0 mt-0.5" /> Keeps every requirement linked to its evidence</li>
              <li className="flex items-start gap-2"><CheckCircle2 className="w-4 h-4 text-[#166534] shrink-0 mt-0.5" /> Prepares live project briefs & documentation</li>
              <li className="flex items-start gap-2"><CheckCircle2 className="w-4 h-4 text-[#166534] shrink-0 mt-0.5" /> Previews, builds, tests, and helps deploy real apps</li>
            </ul>
          </div>

          <div className="md:col-span-5 grid grid-cols-2 gap-4">
            <div className="rounded-2xl p-5 bg-[#FCE7F3]/50 border border-[#FBCFE8]">
              <Lock className="w-6 h-6 text-[#9D174D] mb-2" />
              <div className="font-bold">Nothing Without a Quote</div>
              <p className="text-xs text-[#5B5470] mt-1">Only verified client statements become confirmed project scope.</p>
            </div>
            <div className="rounded-2xl p-5 bg-[#FEF9C3]/60 border border-[#FDE68A]">
              <MessageSquare className="w-6 h-6 text-[#854D0E] mb-2" />
              <div className="font-bold">Dedicated Item Chat</div>
              <p className="text-xs text-[#5B5470] mt-1">Resolve each open question in its own focused workspace.</p>
            </div>
            <div className="rounded-2xl p-5 bg-[#E0F2FE]/60 border border-[#BAE6FD]">
              <FileText className="w-6 h-6 text-[#075985] mb-2" />
              <div className="font-bold">Live Project Brief</div>
              <p className="text-xs text-[#5B5470] mt-1">Your project brief and checklist update automatically as you clarify.</p>
            </div>
            <div className="rounded-2xl p-5 bg-[#DCFCE7]/60 border border-[#BBF7D0]">
              <Rocket className="w-6 h-6 text-[#166534] mb-2" />
              <div className="font-bold">Real App Builder</div>
              <p className="text-xs text-[#5B5470] mt-1">Move smoothly from approved requirements to working software.</p>
            </div>
          </div>
        </div>
      </section>

      {/* How It Works — 7-Step Simple Visual Workflow */}
      <section id="how-it-works" className="bg-[#FAF5FF]/70 border-y border-[#E9E2F5] py-14">
        <div className="max-w-7xl mx-auto px-4 sm:px-6">
          <div className="flex flex-wrap items-center justify-between gap-4 mb-8">
            <div>
              <h2 className="text-2xl sm:text-3xl font-bold">How ClariScope AI Works</h2>
              <p className="text-[#4C4563] mt-1">Seven simple steps from an initial idea to a tested, ready-to-launch application.</p>
            </div>
            <RobotMascot role="clari_landing" mood="idle" size="sm" caption="Guided step by step" />
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {[
              ['1. Share Your Idea', 'Describe your goal in plain words, speak with your microphone, or upload a sketch or existing website link.'],
              ['2. Understand Your Requirements', 'ClariScope AI highlights what is already clear, what sounds vague, and what important details are missing.'],
              ['3. Resolve Missing Details', 'Answer guided questions one at a time or clarify individual items using text, voice, images, or files.'],
              ['4. Prepare Your Project', 'Generate an organized, editable project brief, task checklist, and client-ready follow-up questions.'],
              ['5. Preview Your Application', 'Inspect a visual preview of the planned experience built strictly from your confirmed scope.'],
              ['6. Build Your Application', 'Use the AI Application Builder to turn approved requirements into a functional, usable application.'],
              ['7. Test and Deliver', 'Verify that everything matches your expectations and approve GitHub export or live deployment.'],
            ].map(([title, desc]) => (
              <div key={title} className="cs-card p-5 bg-white">
                <div className="font-bold text-[#6D28D9] mb-1.5">{title}</div>
                <p className="text-sm text-[#4C4563]">{desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Special Features & Key Highlights (14 Highlights in Plain Language) */}
      <section id="features" className="max-w-7xl mx-auto px-4 sm:px-6 py-14">
        <h2 className="text-2xl sm:text-3xl font-bold mb-2">Special Features & Highlights</h2>
        <p className="text-[#4C4563] mb-8">Designed for freelancers, clients, growing teams, and organizations.</p>
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {[
            { icon: Lock, title: 'Nothing Without a Quote', desc: 'Every confirmed item stays backed by exact quotes so nothing is assumed.', tone: 'bg-[#DCFCE7]/50' },
            { icon: Compass, title: 'Smart Requirement Clarification', desc: 'Guided questions adapt to your answers and skip details you already shared.', tone: 'bg-[#F3E8FF]/60' },
            { icon: MessageSquare, title: 'Independent Requirement Chatboxes', desc: 'Each unclear item has its own private discussion box so context never mixes.', tone: 'bg-[#E0F2FE]/60' },
            { icon: Mic, title: 'Voice & Image Clarification', desc: 'Dictate notes, snap sketches on mobile, or attach screenshots and documents.', tone: 'bg-[#FEF9C3]/60' },
            { icon: FileText, title: 'Live Project Brief', desc: 'A complete 13-part brief that stays synced whenever a requirement is resolved.', tone: 'bg-[#FCE7F3]/50' },
            { icon: Layers, title: 'AI Documentation Generation', desc: 'Export clear specifications, user workflows, and acceptance criteria in one click.', tone: 'bg-[#F1F5F9]' },
            { icon: Sparkles, title: 'Visual Application Preview', desc: 'See your screens and core sections clearly before full engineering begins.', tone: 'bg-[#F3E8FF]/50' },
            { icon: Rocket, title: 'Real-World AI Application Builder', desc: 'Build practical business, booking, billing, inventory, education, and custom apps.', tone: 'bg-[#DCFCE7]/50' },
            { icon: ShieldCheck, title: 'Multiple AI Provider Support', desc: 'Smart coordination across trusted AI services for better clarity and review.', tone: 'bg-[#E0F2FE]/50' },
            { icon: GitBranch, title: 'GitHub & Deployment Assistance', desc: 'Prepare clean repositories and launch workflows whenever you give approval.', tone: 'bg-[#FEF9C3]/50' },
            { icon: Building2, title: 'Personal & Organization Accounts', desc: 'Work solo or invite your entire team with dedicated organization roles.', tone: 'bg-[#FCE7F3]/50' },
            { icon: Users, title: 'Centralized Project Management', desc: 'Track briefs, approvals, team updates, and project history in one calm space.', tone: 'bg-[#F1F5F9]' },
          ].map((feat) => (
            <div key={feat.title} className={`rounded-2xl p-5 border border-[#E9E2F5] ${feat.tone}`}>
              <feat.icon className="w-5 h-5 text-[#6D28D9] mb-2.5" />
              <h3 className="font-bold text-base mb-1">{feat.title}</h3>
              <p className="text-sm text-[#4C4563]">{feat.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* General System Accuracy & Performance (Honest Qualitative Indicators) */}
      <section id="reliability" className="bg-[#E0F2FE]/35 border-y border-[#E9E2F5] py-14">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 space-y-6">
          <div>
            <h2 className="text-2xl sm:text-3xl font-bold">System Reliability & Quality Commitment</h2>
            <p className="text-sm text-[#4C4563] mt-1">
              We report only honest operational readiness. AI-assisted outputs may require your review, and clarity depends on the information you provide.
            </p>
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {[
              ['Requirement Extraction Performance', 'Tested — Results Available', 'Extracts explicit scope items and flags unclear phrases with exact quote checks.'],
              ['Requirement Classification Performance', 'Continuously Improving', 'Separates confirmed facts from vague phrasing and missing decisions.'],
              ['Evidence Verification Reliability', 'Tested — Results Available', 'Every cited quote is checked against its source text before confirmation.'],
              ['Clarification Effectiveness', 'Continuously Improving', 'Guided discovery and per-item chatboxes help resolve open questions cleanly.'],
              ['Generated Application Test Success', 'Under Evaluation', 'Every generated app includes automated checks before user approval and launch.'],
              ['Overall System Reliability', 'Tested — Results Available', 'Built with isolated organization access, audit trails, and human review gates.'],
            ].map(([name, status, note]) => (
              <div key={name} className="cs-card p-5 bg-white space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-sm">{name}</span>
                  <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-[#F3E8FF] text-[#6D28D9] whitespace-nowrap">
                    {status}
                  </span>
                </div>
                <p className="text-xs text-[#4C4563]">{note}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Our Team (Exact 6 Members & Roles) */}
      <section id="team" className="max-w-7xl mx-auto px-4 sm:px-6 py-14">
        <div className="flex items-center gap-2 mb-6">
          <Users className="w-6 h-6 text-[#7C3AED]" />
          <h2 className="text-2xl sm:text-3xl font-bold">Our Team</h2>
        </div>
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {team.map((member) => (
            <div key={member.fullName} className="cs-card p-5 flex flex-col justify-between">
              <div>
                <span className="inline-block text-xs font-bold px-2.5 py-1 rounded-full bg-[#F3E8FF] text-[#6D28D9] mb-2">
                  {member.officialRole}
                </span>
                <h3 className="font-bold text-lg">{member.fullName}</h3>
                <p className="text-sm text-[#4C4563] mt-1">{member.responsibility}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Notice Board */}
      <section id="notices" className="bg-[#FEF9C3]/35 border-y border-[#E9E2F5] py-14">
        <div className="max-w-7xl mx-auto px-4 sm:px-6">
          <h2 className="text-2xl sm:text-3xl font-bold mb-6">Notice Board</h2>
          <div className="grid md:grid-cols-2 gap-4">
            {notices.length === 0 ? (
              <div className="cs-card p-5 text-sm text-[#5B5470]">
                No public announcements posted yet. Sign in to view workspace updates.
              </div>
            ) : (
              notices.map((n) => (
                <article key={n.id} className="cs-card p-5">
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <span className="text-xs font-semibold uppercase px-2.5 py-0.5 rounded-full bg-[#F3E8FF] text-[#6D28D9]">
                      {n.pinned ? 'Pinned · ' : ''}{n.category}
                    </span>
                    <span className="text-xs text-[#6E6785]">{new Date(n.publish_at).toLocaleDateString()}</span>
                  </div>
                  <h3 className="font-bold text-base mb-1">{n.title}</h3>
                  <p className="text-sm text-[#4C4563]">{n.body}</p>
                </article>
              ))
            )}
          </div>
        </div>
      </section>

      {/* Contact Us */}
      <section id="contact" className="max-w-7xl mx-auto px-4 sm:px-6 py-14">
        <div className="grid lg:grid-cols-12 gap-8">
          <div className="lg:col-span-5 space-y-4">
            <h2 className="text-2xl sm:text-3xl font-bold">Contact Us</h2>
            <p className="text-[#4C4563]">
              Have a project question, organization request, or support need? Every message receives a tracking reference ID.
            </p>
            <div className="cs-card p-5 space-y-3 text-sm">
              <div className="flex items-center gap-2.5">
                <Mail className="w-4 h-4 text-[#7C3AED]" />
                <a href="mailto:patilwork4@gmail.com" className="font-semibold text-[#6D28D9]">
                  patilwork4@gmail.com
                </a>
              </div>
              <div className="flex items-center gap-2.5">
                <Phone className="w-4 h-4 text-[#7C3AED]" />
                <a href="tel:+917262039577" className="font-semibold text-[#1F1B2E]">
                  +91 7262039577
                </a>
              </div>
            </div>
          </div>

          <form onSubmit={handleSubmitContact} className="lg:col-span-7 cs-card p-6 space-y-4">
            <div className="grid sm:grid-cols-2 gap-4">
              <input required type="text" placeholder="Your Name" value={contactForm.name} onChange={(e) => setContactForm({ ...contactForm, name: e.target.value })} className="w-full px-3.5 py-2.5 rounded-xl border border-[#E9E2F5] bg-[#FFFDF9]" />
              <input required type="email" placeholder="Email Address" value={contactForm.email} onChange={(e) => setContactForm({ ...contactForm, email: e.target.value })} className="w-full px-3.5 py-2.5 rounded-xl border border-[#E9E2F5] bg-[#FFFDF9]" />
              <input type="tel" placeholder="Phone (optional)" value={contactForm.phone} onChange={(e) => setContactForm({ ...contactForm, phone: e.target.value })} className="w-full px-3.5 py-2.5 rounded-xl border border-[#E9E2F5] bg-[#FFFDF9]" />
              <select value={contactForm.category} onChange={(e) => setContactForm({ ...contactForm, category: e.target.value })} className="w-full px-3.5 py-2.5 rounded-xl border border-[#E9E2F5] bg-[#FFFDF9]">
                <option>General Inquiry</option>
                <option>Project Clarification</option>
                <option>Organization Onboarding</option>
                <option>Technical Support</option>
              </select>
            </div>
            <input required type="text" placeholder="Subject" value={contactForm.subject} onChange={(e) => setContactForm({ ...contactForm, subject: e.target.value })} className="w-full px-3.5 py-2.5 rounded-xl border border-[#E9E2F5] bg-[#FFFDF9]" />
            <textarea required rows={4} placeholder="How can ClariScope AI help?" value={contactForm.message} onChange={(e) => setContactForm({ ...contactForm, message: e.target.value })} className="w-full px-3.5 py-2.5 rounded-xl border border-[#E9E2F5] bg-[#FFFDF9]" />
            {contactStatus && (
              <div className={`p-3 rounded-xl text-sm ${contactStatus.type === 'ok' ? 'bg-[#DCFCE7] text-[#166534] border border-[#BBF7D0]' : 'bg-[#FEE2E2] text-[#991B1B] border border-[#FECACA]'}`}>
                {contactStatus.text}
              </div>
            )}
            <button type="submit" disabled={submittingContact} className="px-5 py-2.5 rounded-xl bg-[#7C3AED] text-white font-semibold hover:bg-[#6D28D9]">
              {submittingContact ? 'Sending...' : 'Send Query'}
            </button>
          </form>
        </div>
      </section>

      <footer className="border-t border-[#E9E2F5] bg-[#FAF5FF]/70 py-8 text-sm text-[#4C4563]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 flex flex-wrap items-center justify-between gap-4">
          <div>
            <strong>ClariScope AI</strong> — Nothing Without a Quote. · Turn Ideas Into Clarity.
          </div>
          <div className="flex flex-wrap gap-4">
            <span>Email: patilwork4@gmail.com</span>
            <span>Mobile: +91 7262039577</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
