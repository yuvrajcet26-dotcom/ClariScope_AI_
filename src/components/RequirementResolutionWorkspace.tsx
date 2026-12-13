import { useEffect, useState, type ChangeEvent } from 'react';
import {
  Camera,
  CheckCircle2,
  Edit3,
  FileText,
  Image as ImageIcon,
  Lock,
  Mic,
  MicOff,
  Paperclip,
  Send,
  X,
} from 'lucide-react';
import { useSpeechDictation } from '../hooks/useSpeechDictation';
import { apiFetch } from '../services/api';

export interface RequirementRow {
  id: string;
  project_id: string;
  kind: string;
  category: string;
  title: string;
  original_statement: string;
  status: 'confirmed' | 'unclear' | 'missing';
  reason: string;
  quote: string | null;
  start_offset: number | null;
  end_offset: number | null;
  evidence_source_type: string;
  priority: string;
}

interface ThreadMessage {
  id: string;
  sender_type: 'user' | 'ai' | 'system';
  content: string;
  input_mode: string;
  attachments_json?: string;
  visual_observations_json?: string;
  edited_at?: string | null;
  created_at: string;
}

interface RequirementResolutionWorkspaceProps {
  projectId: string;
  requirement: RequirementRow;
  onClose: () => void;
  onRequirementUpdated: () => void;
}

export function RequirementResolutionWorkspace({
  projectId,
  requirement,
  onClose,
  onRequirementUpdated,
}: RequirementResolutionWorkspaceProps) {
  const [reqDetail, setReqDetail] = useState<RequirementRow>(requirement);
  const [messages, setMessages] = useState<ThreadMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [draftText, setDraftText] = useState('');
  const [confirmResolution, setConfirmResolution] = useState(true);
  const [evidenceSourceType, setEvidenceSourceType] = useState<
    'guided_clarification' | 'client_reply'
  >('client_reply');
  const [lastInputMode, setLastInputMode] = useState<'text' | 'voice'>('text');

  const [images, setImages] = useState<
    Array<{ filename: string; mimeType: string; dataBase64: string; previewUrl: string }>
  >([]);
  const [documents, setDocuments] = useState<
    Array<{ filename: string; mimeType: string; textContent: string }>
  >([]);

  const [editingMsgId, setEditingMsgId] = useState<string | null>(null);
  const [editingContent, setEditingContent] = useState('');

  const { supported: micSupported, listening, error: micError, toggle: toggleMic } =
    useSpeechDictation((transcript) => {
      setDraftText((prev) => (prev.trim() ? `${prev.trim()} ${transcript}` : transcript));
      setLastInputMode('voice');
    });

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    apiFetch<{ requirement: RequirementRow; messages: ThreadMessage[] }>(
      `/projects/${projectId}/requirements/${requirement.id}/conversation`,
    ).then((resp) => {
      if (!active) return;
      setLoading(false);
      if (!resp.ok) {
        setError(resp.data.error || 'Could not load requirement workspace.');
        return;
      }
      setReqDetail(resp.data.requirement);
      setMessages(resp.data.messages || []);
    });
    return () => {
      active = false;
    };
  }, [projectId, requirement.id]);

  const handleImageFiles = (e: ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files) return;
    for (const file of Array.from(files)) {
      if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
        setError('Images must be PNG, JPEG, or WebP.');
        continue;
      }
      const reader = new FileReader();
      reader.onload = () => {
        const dataUrl = String(reader.result || '');
        const base64 = dataUrl.split(',')[1] || '';
        setImages((prev) => [
          ...prev,
          { filename: file.name, mimeType: file.type, dataBase64: base64, previewUrl: dataUrl },
        ]);
      };
      reader.readAsDataURL(file);
    }
    e.target.value = '';
  };

  const handleDocFiles = (e: ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files) return;
    for (const file of Array.from(files)) {
      const reader = new FileReader();
      reader.onload = () => {
        setDocuments((prev) => [
          ...prev,
          {
            filename: file.name,
            mimeType: file.type || 'text/plain',
            textContent: String(reader.result || '').slice(0, 40000),
          },
        ]);
      };
      reader.readAsText(file);
    }
    e.target.value = '';
  };

  const handleSend = async () => {
    if (sending) return;
    if (!draftText.trim() && images.length === 0 && documents.length === 0) return;

    setSending(true);
    setError(null);
    const resp = await apiFetch<{
      requirement: RequirementRow;
      requirementUpdated: boolean;
      messages: ThreadMessage[];
    }>(`/projects/${projectId}/requirements/${requirement.id}/messages`, {
      method: 'POST',
      body: JSON.stringify({
        content: draftText,
        inputMode: images.length > 0 ? 'image' : documents.length > 0 ? 'document' : lastInputMode,
        confirmResolution,
        evidenceSourceType,
        images: images.map((i) => ({
          filename: i.filename,
          mimeType: i.mimeType,
          dataBase64: i.dataBase64,
        })),
        documents,
      }),
    });
    setSending(false);

    if (!resp.ok) {
      setError(resp.data.error || 'Failed to send requirement clarification.');
      return;
    }

    setReqDetail(resp.data.requirement);
    setMessages(resp.data.messages || []);
    setDraftText('');
    setImages([]);
    setDocuments([]);
    setLastInputMode('text');
    onRequirementUpdated();
  };

  const handleSaveEdit = async (msgId: string) => {
    const resp = await apiFetch(
      `/projects/${projectId}/requirements/${requirement.id}/messages/${msgId}`,
      {
        method: 'PATCH',
        body: JSON.stringify({ content: editingContent }),
      },
    );
    if (resp.ok) {
      setMessages((prev) =>
        prev.map((m) => (m.id === msgId ? { ...m, content: editingContent, edited_at: 'edited' } : m)),
      );
      setEditingMsgId(null);
    }
  };

  return (
    <div
      className="mt-4 rounded-3xl border-2 border-[#C4B5FD] bg-[#FFFDF9] shadow-lg overflow-hidden"
      role="region"
      aria-label={`Dedicated resolution workspace for ${reqDetail.title}`}
    >
      {/* Top Bar */}
      <div className="px-4 py-3 bg-gradient-to-r from-[#F3E8FF] via-[#FCE7F3] to-[#E0F2FE] border-b border-[#E9E2F5] flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 flex-wrap">
          <Lock className="w-4 h-4 text-[#6D28D9]" />
          <span className="text-xs font-bold uppercase tracking-wider text-[#6D28D9]">
            Isolated Requirement Workspace
          </span>
          <span className="text-xs font-mono bg-white/80 px-2 py-0.5 rounded-full border border-[#E9E2F5]">
            {reqDetail.id.slice(-12)}
          </span>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="px-2.5 py-1 rounded-xl bg-white text-xs font-semibold border border-[#E9E2F5] hover:bg-[#FCE7F3]/50 flex items-center gap-1"
        >
          <X className="w-3.5 h-3.5" /> Close
        </button>
      </div>

      {/* Desktop: Left Details + Right Conversation; Mobile: Top Details + Below Conversation */}
      <div className="grid lg:grid-cols-12">
        {/* Left / Top Requirement Details */}
        <div className="lg:col-span-5 p-4 border-b lg:border-b-0 lg:border-r border-[#E9E2F5] bg-[#FAF5FF]/40 space-y-3">
          <div className="flex items-center gap-2 flex-wrap">
            <span
              className={`text-xs font-bold px-2.5 py-0.5 rounded-full ${
                reqDetail.status === 'confirmed'
                  ? 'bg-[#DCFCE7] text-[#166534]'
                  : reqDetail.status === 'unclear'
                    ? 'bg-[#FEF9C3] text-[#854D0E]'
                    : 'bg-[#F1F5F9] text-[#334155]'
              }`}
            >
              {reqDetail.status.toUpperCase()}
            </span>
            <span className="text-xs text-[#5B5470] font-medium">
              Source: {reqDetail.evidence_source_type.replace(/_/g, ' ')}
            </span>
          </div>

          <div>
            <h4 className="font-bold text-base text-[#1F1B2E]">{reqDetail.title}</h4>
            <div className="mt-2 text-xs text-[#5B5470] font-semibold">Original Statement (Preserved)</div>
            <div className="mt-1 p-2.5 rounded-xl bg-white border border-[#E9E2F5] text-sm text-[#1F1B2E]">
              “{reqDetail.original_statement}”
            </div>
          </div>

          <div>
            <div className="text-xs text-[#5B5470] font-semibold">Reason Unclear / Incomplete</div>
            <p className="text-xs text-[#4C4563] mt-0.5">{reqDetail.reason || 'Details missing.'}</p>
          </div>

          {reqDetail.quote && (
            <div className="p-2.5 rounded-xl bg-[#DCFCE7]/50 border border-[#BBF7D0]">
              <div className="text-[11px] font-bold text-[#166534]">Current Verified Quote Lock</div>
              <div className="text-xs text-[#14532D] mt-0.5">
                “{reqDetail.quote}” (offsets {reqDetail.start_offset}–{reqDetail.end_offset})
              </div>
            </div>
          )}
        </div>

        {/* Right / Bottom Dedicated Conversation Thread */}
        <div className="lg:col-span-7 flex flex-col max-h-[520px]">
          <div className="flex-1 overflow-y-auto p-4 space-y-3">
            {loading ? (
              <div className="text-sm text-[#5B5470]">Loading requirement thread...</div>
            ) : (
              messages.map((m) => {
                const obs: string[] = (() => {
                  try {
                    return JSON.parse(m.visual_observations_json || '[]');
                  } catch {
                    return [];
                  }
                })();
                return (
                  <div
                    key={m.id}
                    className={`p-3 rounded-2xl text-sm ${
                      m.sender_type === 'user'
                        ? 'ml-auto max-w-[88%] bg-[#7C3AED] text-white'
                        : 'max-w-[92%] bg-[#F3E8FF]/60 text-[#1F1B2E] border border-[#E9E2F5]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-1 text-[11px] opacity-80">
                      <span>
                        {m.sender_type === 'user' ? `You (${m.input_mode})` : 'Requirement Workspace AI'}
                        {m.edited_at ? ' · edited' : ''}
                      </span>
                      {m.sender_type === 'user' && editingMsgId !== m.id && (
                        <button
                          type="button"
                          onClick={() => {
                            setEditingMsgId(m.id);
                            setEditingContent(m.content);
                          }}
                          className="underline inline-flex items-center gap-0.5"
                        >
                          <Edit3 className="w-3 h-3" /> Edit
                        </button>
                      )}
                    </div>

                    {editingMsgId === m.id ? (
                      <div className="space-y-2">
                        <textarea
                          rows={2}
                          value={editingContent}
                          onChange={(e) => setEditingContent(e.target.value)}
                          className="w-full p-2 rounded-lg text-[#1F1B2E] text-xs"
                        />
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => handleSaveEdit(m.id)}
                            className="px-2 py-1 rounded bg-white text-[#6D28D9] text-xs font-semibold"
                          >
                            Save
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingMsgId(null)}
                            className="px-2 py-1 rounded bg-black/20 text-xs"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="whitespace-pre-wrap">{m.content}</div>
                    )}

                    {obs.length > 0 && (
                      <div className="mt-2 p-2 rounded-xl bg-white/90 text-[#1F1B2E] text-xs space-y-1">
                        <div className="font-semibold text-[#6D28D9]">Extracted Visual / Doc Observations (Unconfirmed):</div>
                        {obs.map((o, idx) => (
                          <div key={idx}>• {o}</div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>

          {/* Attachments Preview */}
          {(images.length > 0 || documents.length > 0) && (
            <div className="px-4 py-2 border-t border-[#E9E2F5] bg-[#FAF5FF]/50 flex flex-wrap gap-2">
              {images.map((img, i) => (
                <div key={i} className="flex items-center gap-1.5 bg-white px-2 py-1 rounded-xl border border-[#E9E2F5] text-xs">
                  <img src={img.previewUrl} alt={img.filename} className="w-6 h-6 rounded object-cover" />
                  <span>{img.filename}</span>
                </div>
              ))}
              {documents.map((d, i) => (
                <div key={i} className="flex items-center gap-1 bg-white px-2 py-1 rounded-xl border border-[#E9E2F5] text-xs">
                  <FileText className="w-3.5 h-3.5 text-[#6D28D9]" />
                  <span>{d.filename}</span>
                </div>
              ))}
            </div>
          )}

          {(error || micError) && (
            <div className="px-4 py-2 text-xs bg-[#FEE2E2] text-[#991B1B] border-t border-[#FECACA]">
              {error || micError}
            </div>
          )}

          {/* Composer */}
          <div className="p-3 border-t border-[#E9E2F5] bg-white space-y-2">
            {listening && (
              <div className="text-xs font-semibold text-[#9D174D] bg-[#FCE7F3] px-3 py-1 rounded-full inline-block">
                ● Recording voice transcript... edit freely before sending
              </div>
            )}
            <textarea
              rows={2}
              placeholder="Type or dictate exact client clarification for this requirement..."
              value={draftText}
              onChange={(e) => setDraftText(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-[#E9E2F5] bg-[#FFFDF9] text-sm"
            />

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={toggleMic}
                  disabled={!micSupported}
                  className={`px-2.5 py-1.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1 border ${
                    listening
                      ? 'bg-[#FCE7F3] text-[#9D174D] border-[#FBCFE8]'
                      : 'bg-[#F3E8FF]/60 text-[#6D28D9] border-[#E9E2F5]'
                  }`}
                >
                  {listening ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
                  {listening ? 'Stop Mic' : 'Voice'}
                </button>

                <label className="px-2.5 py-1.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1 bg-[#E0F2FE]/70 text-[#075985] border border-[#BAE6FD] cursor-pointer">
                  <ImageIcon className="w-3.5 h-3.5" /> Image
                  <input type="file" accept="image/png,image/jpeg,image/webp" multiple className="sr-only" onChange={handleImageFiles} />
                </label>

                <label className="px-2.5 py-1.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1 bg-[#FEF9C3]/70 text-[#854D0E] border border-[#FDE68A] cursor-pointer">
                  <Camera className="w-3.5 h-3.5" /> Camera
                  <input type="file" accept="image/*" capture="environment" className="sr-only" onChange={handleImageFiles} />
                </label>

                <label className="px-2.5 py-1.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1 bg-[#F1F5F9] text-[#334155] border border-[#CBD5E1] cursor-pointer">
                  <Paperclip className="w-3.5 h-3.5" /> Doc
                  <input type="file" accept=".txt,.md,.json,.pdf,.docx" className="sr-only" onChange={handleDocFiles} />
                </label>
              </div>

              <div className="flex items-center gap-2">
                <select
                  value={evidenceSourceType}
                  onChange={(e) => setEvidenceSourceType(e.target.value as 'guided_clarification' | 'client_reply')}
                  className="text-xs px-2 py-1.5 rounded-xl border border-[#E9E2F5] bg-[#FFFDF9]"
                >
                  <option value="client_reply">Client Reply</option>
                  <option value="guided_clarification">Guided Clarification</option>
                </select>
                <button
                  type="button"
                  onClick={handleSend}
                  disabled={sending}
                  className="px-4 py-1.5 rounded-xl bg-[#7C3AED] text-white text-xs font-semibold hover:bg-[#6D28D9] inline-flex items-center gap-1.5"
                >
                  <Send className="w-3.5 h-3.5" /> {sending ? 'Saving...' : 'Send & Sync'}
                </button>
              </div>
            </div>

            <label className="flex items-center gap-2 text-xs text-[#4C4563]">
              <input
                type="checkbox"
                checked={confirmResolution}
                onChange={(e) => setConfirmResolution(e.target.checked)}
              />
              <CheckCircle2 className="w-3.5 h-3.5 text-[#166534]" />
              Verify submitted text through Quote Lock and mark this requirement Confirmed if evidence matches.
            </label>
          </div>
        </div>
      </div>
    </div>
  );
}
