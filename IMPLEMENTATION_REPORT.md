# ClariScope AI — Architecture & Implementation Report

**Product:** ClariScope AI  
**Tagline:** Nothing Without a Quote.  
**Core Promise:** Turn Ideas Into Clarity. Build Better. Define Better. Deliver Better.  
**Official Contact:** `patilwork4@gmail.com` · `+91 7262039577`

---

## 1. Preserved Round 2 Foundation
- Preserved the complete Round 2 `BriefReady` engine (`src/engine/`), 3 intake pathways, Adaptive Discovery, exact-substring Quote Lock across separate evidence sources, Live Brief Synchronisation, and all 22 Vitest tests (`src/engine/__tests__/`).
- Upgraded the frontend with React 19, TypeScript, Tailwind CSS v4, Framer Motion, and Lucide Icons in a soft pastel palette (`#FFFDF9`, `#FCE7F3`, `#FEF9C3`, `#E0F2FE`, `#F3E8FF`, `#FBCFE8`, `#DCFCE7`, `#F1F5F9`, `#FEF3C7`) respecting `prefers-reduced-motion`.

## 2. Authoritative Robot Assets Placement
- **Landing Page & Floating Universal Assistant (`Clari`):** `/assets/robots/clari-landing.png`
- **Internal Team / Admin Center Exclusively (`Pinky`):** `/assets/robots/admin-pinky.png`
- **User Dashboard, Onboarding, Intake & AI Tech:** `/assets/robots/user-glow.png`, `/assets/robots/user-assist.png`, `/assets/robots/user-tech.png`

## 3. Feature Status Breakdown

### Completed & Verified Locally
1. **Landing Page (`src/components/LandingPage.tsx`)**: Home, About Us, Features, How It Works, AI Technology (with live ML evaluation table), exact 6-member Our Team section, Notice Board, Contact Us form (`POST /api/contact`), Sign In / Create Account.
2. **Backend API & 31-Collection Database (`server/src/`)**: Express + TypeScript + `node:sqlite` implementing all 31 tables/collections (`users`, `organizations`, `organizationMembers`, `projects`, `requirements`, `evidenceSources`, `quoteVerifications`, `requirementConversations`, `requirementMessages`, `attachments`, `clarificationSessions`, `clarificationAnswers`, `conflicts`, `projectBriefs`, `projectChecklists`, `clientQuestions`, `mlModelVersions`, `mlEvaluations`, `generatedApplications`, `generatedDocuments`, `emailTemplates`, `emailLogs`, `contactQueries`, `approvals`, `payments`, `announcements`, `teamAvailability`, `apiProviders`, `apiUsageLogs`, `auditLogs`, `subscriptions`).
3. **Authentication, `@ClariScopeAI` Usernames & Security (`server/src/routes/auth.ts`)**:
   - Personal & Organization registration with username availability checks (`Yuvraj001@ClariScopeAI`).
   - Regular-user password-change flow requiring verified email + hashed single-use OTP via `patilwork4@gmail.com`, attempt limits, cooldown, session invalidation, and audit logging.
   - Six official team accounts (`Yuvraj Nandu Patil` Owner 1, `Payal Patil` CEO 1, `Vidhi Chandrashekhar Patil` CEO 2, `Sharvari Balapurkar` Owner 2, `Vaibhavi Borse` CEO 3, `Aditi Ranalkar` CEO 4) verified by server-side RBAC with current-password re-authentication + optional TOTP MFA (exempt from regular-user email OTP).
   - Strict organization & project data isolation.
4. **Individual Requirement Resolution Chatboxes (`src/components/RequirementResolutionWorkspace.tsx`)**:
   - Dedicated isolated workspace per `(projectId, requirementId)` — never redirects to the global Clari chatbot.
   - Multiline text + edit/save, microphone voice transcription (editable before send), PNG/JPEG/WebP upload + camera capture, document attachment, backend Quote Lock re-verification, and live synchronization to Brief, Checklist, Client Questions, and Audit History.
5. **User Dashboard & Application Builder (`src/components/UserDashboard.tsx`, `ApplicationBuilderPanel.tsx`)**:
   - 16 labeled navigation items, real database-backed analytics, 13-section Live Brief Studio, Evidence Explorer, and all 6 Application Builder workflows.
6. **Six-Member Admin Center & Dedicated API Integration Hub (`src/components/AdminCenter.tsx`)**:
   - Pinky-only team UI, Team Availability (`Available`, `Tea Break`, `Lunch Break`, `Short Break`, `On Leave`, `Resumed`) with automatic query reassignment/queueing, Notice Board CRUD, Email Center logs, Contact Queries, and dedicated API Integration Hub telemetry.
7. **Python FastAPI ML & CV Pipeline (`ml-service/`)**:
   - Trained and evaluated **RNN**, **GRU**, **Bidirectional LSTM** sequence taggers, and **Autoencoder** missing-info anomaly warning detector on train/val/test splits (`ml-service/artifacts/evaluation_report.json`), plus Pillow CV preprocessing endpoint.
8. **PWA (`public/manifest.webmanifest`, `public/sw.js`, `public/offline.html`)**:
   - Install prompt, static-only caching (never caches `/api/` or private user data), offline fallback.
9. **Native Android & iOS Mobile Project (`mobile/`)**:
   - React Native + Expo + TypeScript with native stack/tab navigation, `expo-secure-store`, `expo-image-picker` camera, `expo-av` microphone, `expo-document-picker`, `expo-notifications`, and `eas.json`.

### Partially Completed / Pending External Authorization
- **Gmail API (`patilwork4@gmail.com`) & Google OAuth 2.0:** Code, OAuth URL (`prompt=select_account`), and RFC-2822 Gmail send + retry/dedup logic are implemented; live delivery awaits `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, and `GMAIL_OAUTH_REFRESH_TOKEN` authorization from the `patilwork4@gmail.com` account owner. Until authorized, `emailLogs` records `awaiting_provider_auth` and never falsely claims delivery.
- **Gemini, Claude, Microsoft Graph, GitHub, Vercel, Payment Gateway & Firebase/GCS:** Backend adapters and approval guards are implemented; live cloud execution awaits provider keys/OAuth authorization in `.env` / secret manager.
- **Official Email Template:** Default approved ClariScope AI HTML/text templates are seeded for all 12 transactional types; replace with your custom uploaded HTML template if you upload one later.
- **Mobile Store Publication & Native Device Testing:** Expo Android/iOS project and `eas.json` are scaffolded; EAS cloud builds (`eas build`) and physical Android/iOS device testing remain pending.
