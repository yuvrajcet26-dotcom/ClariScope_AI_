# Architecture — BriefReady (Round 2)

## Data Flow

```text
Starting-Point Pathway (New / Design Sketch / Improve Existing)
   │
   ▼
RuleBasedAnalyzer.analyze(sourceText)          [src/engine/analyzer.ts]
   ├── extractConfirmedItems(sourceText)       [src/engine/extract.ts]
   ├── detectVagueTerms(sourceText)            [src/engine/vague.ts]
   ├── applyQuoteLock(sourceText, items)       [src/engine/quoteLock.ts]
   ├── detectMissingDecisions(...)             [src/engine/missing.ts]
   └── buildIndustrySuggestions(...)           [kept separate from Confirmed]
   │
   ▼
Adaptive Conversational Discovery              [src/engine/discovery.ts]
   ├── generateDiscoveryQueue(baseAnalysis, answers)
   │     (skips already-confirmed categories; adds conditional follow-ups)
   └── synthesizeWithClarifications(baseAnalysis, answers, pathwayContext, clientReply)
         (verifies each clarification/reply via applyQuoteLock; keeps sources separate)
   │
   ▼
Live-Synchronised Studio                       [LiveStudioPanel.tsx]
   ├── Tab 1: Live Requirements (Original Request vs Guided Clarification vs Client Reply)
   ├── Tab 2: 13-Section Project Brief (editable, copyable, exportable as .md)
   ├── Tab 3: Interactive Deliverables Checklist
   └── Tab 4: Prioritised Client-Friendly Questions
```

## Key Technical Decisions

1. **Deterministic Quote Lock Across Separate Sources:** `applyQuoteLock` verifies `'request'` quotes against the untouched original message and verifies `'clarification'` / `'client_reply'` quotes against their own explicit evidence text. Unsupported quotes are rejected in code (`rejectedCount`).
2. **Adaptive Queue Without Redundant Questions:** `generateDiscoveryQueue` inspects confirmed categories in `baseAnalysis` and `answers` so already-stated facts (e.g., `"three-page"`, `"by 20 December 2026"`) are never re-asked.
3. **Zero-Storage Privacy & Static Deploy:** Pure TypeScript engine + React + plain CSS compiles to `dist/` with no backend, database, or `localStorage` persistence of client text.
