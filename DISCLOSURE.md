# Third-Party & AI Disclosure

## Libraries & Tooling

- **React** (`^19.0.0`) and **React DOM** (`^19.0.0`) — UI rendering
- **TypeScript** (`~5.7.2`) — static type checking
- **Vite** (`^6.1.0`) and **@vitejs/plugin-react** (`^4.3.4`) — local dev server and static production bundler (`dist/`)
- **Vitest** (`^3.0.5`) — unit test runner

## Browser APIs

- **Web Speech API** (`SpeechRecognition` / `webkitSpeechRecognition`) — optional microphone dictation in supported browsers; runs with feature detection and displays a notice that browsers may route audio to their speech provider.
- **Clipboard API** (`navigator.clipboard.writeText`) — copies the brief, checklist, and prioritised questions.

No backend services, databases, or external LLM/REST APIs are called by the application.

## AI Coding Assistant

- **Google Antigravity** (AI coding assistant) was used during hackathon development to generate and test the TypeScript analysis engine, React components, plain CSS styling, unit tests, and repository documentation.
