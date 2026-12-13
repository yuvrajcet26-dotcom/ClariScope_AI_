import { MAIN_DEMO_REQUEST, SAMPLE_REQUESTS } from '../data/examples';
import { useSpeechDictation } from '../hooks/useSpeechDictation';

interface InputPanelProps {
  value: string;
  onChange: (next: string) => void;
  onAnalyse: (textOverride?: string) => void;
  onClear: () => void;
}

export function InputPanel({ value, onChange, onAnalyse, onClear }: InputPanelProps) {
  const { supported, listening, error, toggle } = useSpeechDictation((transcript) => {
    const joined = value.trim() ? `${value.trim()} ${transcript}` : transcript;
    onChange(joined);
  });

  const handleLoadMainExample = () => {
    onChange(MAIN_DEMO_REQUEST);
    onAnalyse(MAIN_DEMO_REQUEST);
  };

  return (
    <section className="card input-panel" aria-labelledby="input-heading">
      <div className="panel-header">
        <div>
          <h2 id="input-heading" className="panel-title">
            1. Client Request
          </h2>
          <p className="panel-hint">
            Paste one client message, email, or call note. Text stays strictly in memory in your browser.
          </p>
        </div>
        <div className="sample-chips" aria-label="Sample client requests">
          {SAMPLE_REQUESTS.slice(1).map((sample) => (
            <button
              key={sample.id}
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => {
                onChange(sample.text);
                onAnalyse(sample.text);
              }}
            >
              Sample: {sample.label}
            </button>
          ))}
        </div>
      </div>

      <label htmlFor="client-request-input" className="sr-only">
        Client project request
      </label>
      <textarea
        id="client-request-input"
        className="request-textarea"
        rows={5}
        placeholder='Paste a client request, e.g. "Build a modern website quickly."'
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />

      <div className="input-actions">
        <div className="action-group">
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => onAnalyse()}
          >
            Analyse
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={handleLoadMainExample}
          >
            Load example
          </button>
          <button
            type="button"
            className="btn btn-ghost"
            onClick={onClear}
          >
            Clear
          </button>
        </div>

        <div className="mic-group">
          <button
            type="button"
            className={`btn ${listening ? 'btn-danger' : 'btn-secondary'}`}
            onClick={toggle}
            disabled={!supported}
            aria-pressed={listening}
            title={
              supported
                ? 'Dictate client request using browser Web Speech API'
                : 'Speech dictation not supported in this browser'
            }
          >
            {listening ? 'Stop mic' : 'Dictate (Mic)'}
          </button>
        </div>
      </div>

      <p className="micro-note">
        {supported
          ? 'Note: Browser speech recognition may send audio to your browser vendor’s speech service.'
          : 'Dictation unavailable in this browser; paste or type the client request above.'}
      </p>

      {error && (
        <p className="inline-alert inline-alert-warning" role="status">
          {error}
        </p>
      )}
    </section>
  );
}
