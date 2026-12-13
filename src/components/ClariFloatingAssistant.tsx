import { useState } from 'react';
import { MessageCircle, Send, X } from 'lucide-react';
import { apiFetch } from '../services/api';

interface ClariFloatingAssistantProps {
  activeProjectId?: string | null;
}

export function ClariFloatingAssistant({ activeProjectId }: ClariFloatingAssistantProps) {
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [messages, setMessages] = useState<Array<{ sender: 'clari' | 'user'; text: string; meta?: string }>>([
    {
      sender: 'clari',
      text: 'Hi! I am Clari, your ClariScope AI guide. Ask me about Quote Lock, Adaptive Discovery, or platform workflows. To clarify a specific unclear requirement, click "Resolve Requirement" on that card!',
    },
  ]);

  const sendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = input.trim();
    if (!q || loading) return;
    setMessages((prev) => [...prev, { sender: 'user', text: q }]);
    setInput('');
    setLoading(true);

    const resp = await apiFetch<{ reply: string; providerUsed: string; usedFallback: boolean }>('/ai/assistant', {
      method: 'POST',
      body: JSON.stringify({ question: q, projectId: activeProjectId ?? null }),
    });
    setLoading(false);

    if (resp.ok) {
      setMessages((prev) => [
        ...prev,
        {
          sender: 'clari',
          text: resp.data.reply,
          meta: resp.data.usedFallback ? `Fallback: ${resp.data.providerUsed}` : resp.data.providerUsed,
        },
      ]);
    } else {
      setMessages((prev) => [
        ...prev,
        { sender: 'clari', text: resp.data.error || 'Could not reach Clari assistant right now.' },
      ]);
    }
  };

  return (
    <div className="fixed bottom-4 right-4 z-40">
      {open ? (
        <div className="w-[340px] sm:w-[380px] bg-[#FFFDF9] border border-[#D5C8EB] rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[500px]">
          <div className="px-4 py-3 bg-gradient-to-r from-[#F3E8FF] via-[#FCE7F3] to-[#E0F2FE] border-b border-[#E9E2F5] flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <img
                src="/assets/robots/clari-landing.png"
                alt="Clari assistant"
                className="w-9 h-9 rounded-full object-cover border border-white"
              />
              <div>
                <div className="text-sm font-bold text-[#1F1B2E]">Clari Assistant</div>
                <div className="text-[11px] text-[#5B5470]">General guide · Separate from req chatboxes</div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Minimize Clari assistant"
              className="p-1.5 rounded-lg hover:bg-white/70"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-3.5 space-y-2.5 text-sm">
            {messages.map((m, idx) => (
              <div
                key={idx}
                className={`p-3 rounded-2xl max-w-[88%] ${
                  m.sender === 'user'
                    ? 'ml-auto bg-[#7C3AED] text-white'
                    : 'bg-[#F3E8FF]/70 text-[#1F1B2E] border border-[#E9E2F5]'
                }`}
              >
                <div>{m.text}</div>
                {m.meta && <div className="text-[10px] opacity-70 mt-1">{m.meta}</div>}
              </div>
            ))}
          </div>

          <form onSubmit={sendMessage} className="p-2.5 border-t border-[#E9E2F5] bg-white flex gap-2">
            <input
              type="text"
              placeholder="Ask Clari anything..."
              value={input}
              onChange={(e) => setInput(e.target.value)}
              className="flex-1 px-3 py-2 rounded-xl border border-[#E9E2F5] text-sm"
            />
            <button
              type="submit"
              disabled={loading || !input.trim()}
              className="px-3 py-2 rounded-xl bg-[#7C3AED] text-white hover:bg-[#6D28D9]"
              aria-label="Send to Clari"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="flex items-center gap-2.5 pl-2 pr-4 py-2 rounded-full bg-white border border-[#D5C8EB] shadow-lg hover:shadow-xl transition"
          aria-label="Open Clari AI Assistant"
        >
          <img
            src="/assets/robots/clari-landing.png"
            alt="Clari"
            className="w-10 h-10 rounded-full object-cover"
          />
          <span className="text-sm font-semibold text-[#6D28D9] flex items-center gap-1">
            <MessageCircle className="w-4 h-4" /> Ask Clari
          </span>
        </button>
      )}
    </div>
  );
}
