# ClariScope AI — Requirement Annotation Guidelines

## Supported Language Scope
- **Initial Supported Language:** English (`en`).
- Marathi (`mr`) and Hindi (`hi`) are treated as future, separately validated language packs and are not claimed as production-supported until separately evaluated.

## Token & Span Classification Classes (5 Classes)
1. `DELIVERABLE` — Explicit product or artifact requested (e.g., `website`, `mobile app`, `landing page`, `dashboard`, `e-commerce store`).
2. `FEATURE` — Concrete functional capability (e.g., `contact form`, `online payments`, `user login`, `booking`, `shopping cart`, `search`).
3. `DATE` — Concrete deadline or bounded timeframe (e.g., `by 20 December 2026`, `within 2 weeks`, `before Friday`).
4. `RESPONSIBILITY` — Explicit ownership of content, assets, or delivery (e.g., `I will provide photos`, `client sends text`).
5. `VAGUE` — Subjective or unbounded term requiring clarification (e.g., `modern`, `quickly`, `simple`, `ASAP`, `cheap`, `user-friendly`, `soon`).
6. `O` — Non-entity / connector tokens.

## Privacy & Consent Policy
- Only consented, anonymized, or synthetically constructed requirement examples are included in `data/dataset.json`.
- Live client project messages are **never** added to training datasets without explicit written consent.

## Quote Lock Safeguard
- ML predictions (`RNN`, `GRU`, `Bidirectional LSTM`) and `Autoencoder` missing-info warnings are advisory only.
- Every confirmed or unclear requirement must still pass deterministic substring + offset verification (`Quote Lock`).
