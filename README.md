# BriefReady

**Team:** ClariScope AI  
**Tagline:** *"Nothing Without a Quote."*  
**Product Promise:** *"From vague client requests to clear project agreements — without guessing."*  
**Live URL:** [Try BriefReady](https://briefready-azure-one.vercel.app/) 

BriefReady turns vague client messages into verified, evidence-backed project agreements through **guided conversational discovery**, **Quote Lock**, and **live brief synchronisation**.

---

## Round 2 Major Improvements

1. **Adaptive Conversational Discovery (`src/engine/discovery.ts`, `DiscoveryChat.tsx`):**
   - Replaces static form walls with a one-question-at-a-time guided discovery workspace, progress bar, single/multi-select MCQs, conditional inline date picker / reference URL inputs, custom text support, Skip/Back navigation, and editable clarification history.
   - Automatically skips questions already settled by the original client message and adapts follow-up questions (e.g., asking for a payment provider only when online payments are in scope).
2. **Evidence-Backed Quote Lock (`src/engine/quoteLock.ts`):**
   - Enforces exact substring verification with `[start, end]` offsets across **separate evidence sources**: `Original Request`, `Guided Clarification`, and `Client Reply`.
   - Rejects unsupported or hallucinated claims in application code so assumptions never appear as Confirmed requirements, and keeps industry suggestions strictly separate from confirmed client scope.
3. **Live Brief Synchronisation (`LiveStudioPanel.tsx`, `src/engine/briefBuilder.ts`):**
   - Answering or editing any discovery question (or pasting a client reply) immediately updates the **Requirements**, **13-Section Project Brief**, **Project-Specific Deliverables Checklist**, and **Client Questions** in real time—without re-pasting or re-running analysis.

## Three Project Starting-Point Pathways

- **Option A — Build Something New:** Paste or dictate a client request and run adaptive discovery.
- **Option B — I Have a Design or Sketch:** Upload a wireframe/screenshot, tag observed UI elements (explicitly marked as unconfirmed until clarified), and run discovery.
- **Option C — Improve My Existing Website:** Capture site URL, improvement goals, errors, and expected outcome with honest in-browser scope boundaries.

## How to Run & Test Locally

```bash
npm install
npm run dev    # Start local dev server
npm test       # Run Vitest suite (22 unit & workflow tests)
npm run build  # Type-check and build static production bundle to dist/
```

## Limitations

- **English rule-based extraction:** Extraction and vague-term rules target English requests; non-English inputs trigger a warning and fall back to guided discovery and the missing-decision checklist.
- **In-browser privacy by design:** Client requests and uploaded sketch previews stay strictly in memory (never written to `localStorage` or sent to any server).
- **No external crawling:** On Option C (*Improve My Existing Website*), BriefReady does not crawl live URLs or modify external codebases; it builds the improvement brief from user-provided evidence.
