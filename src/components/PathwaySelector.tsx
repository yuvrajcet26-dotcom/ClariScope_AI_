import type { ProjectPathway } from '../types/brief';

interface PathwaySelectorProps {
  onSelectPathway: (pathway: ProjectPathway) => void;
  onRunQuickDemo: () => void;
}

const PATHWAYS: Array<{
  id: ProjectPathway;
  badge: string;
  title: string;
  description: string;
  detail: string;
}> = [
  {
    id: 'new_project',
    badge: 'Option A',
    title: 'Build Something New',
    description: 'I have a project idea or a client request.',
    detail: 'Paste or dictate a client message. BriefReady locks confirmed quotes and walks you through missing decisions one question at a time.',
  },
  {
    id: 'design_sketch',
    badge: 'Option B',
    title: 'I Have a Design or Sketch',
    description: 'I already have an idea, wireframe, screenshot or basic design.',
    detail: 'Upload your design image, tag visible UI elements separately from confirmed requirements, and clarify open scope.',
  },
  {
    id: 'improve_existing',
    badge: 'Option C',
    title: 'Improve My Existing Website',
    description: 'I already have a website, but I want to improve it or fix something.',
    detail: 'Share your URL or screenshot, describe what needs fixing, and turn vague feedback into a structured improvement brief.',
  },
];

export function PathwaySelector({ onSelectPathway, onRunQuickDemo }: PathwaySelectorProps) {
  return (
    <section className="pathway-hero" aria-labelledby="pathway-heading">
      <div className="pathway-intro">
        <span className="eyebrow-pill">Quote-Locked Project Discovery</span>
        <h2 id="pathway-heading" className="hero-title">
          What would you like to work on today?
        </h2>
        <p className="hero-subtitle">
          From vague client requests to clear project agreements — without guessing.
        </p>
      </div>

      <div className="pathway-grid" role="list">
        {PATHWAYS.map((p) => (
          <button
            key={p.id}
            type="button"
            className="pathway-card"
            onClick={() => onSelectPathway(p.id)}
          >
            <div className="pathway-card-top">
              <span className="pathway-badge">{p.badge}</span>
              <span className="pathway-arrow" aria-hidden="true">→</span>
            </div>
            <h3 className="pathway-title">{p.title}</h3>
            <p className="pathway-desc">{p.description}</p>
            <p className="pathway-detail">{p.detail}</p>
          </button>
        ))}
      </div>

      <div className="demo-shortcut-bar">
        <span>Want to see it in action right away?</span>
        <button type="button" className="btn-inline-accent" onClick={onRunQuickDemo}>
          Try demo: “Build a modern website quickly.” →
        </button>
      </div>
    </section>
  );
}
