import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

export type DetailStatus = 'active' | 'resolved' | 'escalated' | 'opted_out';

export interface ChatMessage {
  role: 'agent' | 'customer';
  text: string;
  timestamp: string;
}

export interface TimelineEntry {
  type:
    | 'ndr_received'
    | 'conversation_started'
    | 'message_sent'
    | 'message_received'
    | 'tms_write'
    | 'tms_verified'
    | 'conversation_closed'
    | 'opt_out'
    | (string & {});
  detail: string;
  timestamp: string;
}

export interface ConversationDetailData {
  id?: string;
  awb: string;
  status: string;
  humanTakeover?: boolean;
  messages: ChatMessage[];
  timeline: TimelineEntry[];
  decisionTrace?: Array<{
    timestamp: string;
    intent: string;
    language: string;
    stateBefore: string;
    stateAfter: string;
    policyChecks: string[];
  }>;
}

function normalizeStatus(rawStatus: string, humanTakeover?: boolean): DetailStatus {
  if (humanTakeover || rawStatus === 'human_takeover' || rawStatus === 'escalated') {
    return 'escalated';
  }
  if (rawStatus === 'done' || rawStatus === 'resolved') {
    return 'resolved';
  }
  if (rawStatus === 'opted_out') {
    return 'opted_out';
  }
  return 'active';
}

const STATUS_BADGE_CLASSES: Record<DetailStatus, string> = {
  active: 'text-pulse-green bg-transparent border border-pulse-green rounded-sm',
  resolved: 'text-ash bg-transparent border border-graphite rounded-sm',
  escalated: 'text-coral-red bg-transparent border border-coral-red rounded-sm',
  opted_out: 'text-iris-violet bg-transparent border border-iris-violet rounded-sm',
};

const TIMELINE_DOT_CLASSES: Record<string, string> = {
  conversation_started: 'bg-pulse-green',
  message_sent: 'bg-fog',
  message_received: 'bg-fog',
  tms_write: 'bg-acid-lime',
  tms_verified: 'bg-pulse-green',
  conversation_closed: 'bg-coral-red',
  opt_out: 'bg-iris-violet',
};

function formatTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export function ConversationDetail() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  const listPath = location.pathname.startsWith('/app')
    ? '/app/conversations'
    : '/conversations';
  const [data, setData] = useState<ConversationDetailData | null>(null);
  const [loading, setLoading] = useState(true);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      if (!id) return;
      try {
        const res = await fetch(`/api/conversations/${encodeURIComponent(id)}`);
        if (!res.ok) {
          if (!cancelled) setData(null);
          return;
        }
        const json = (await res.json()) as ConversationDetailData;
        if (!cancelled) setData(json);
      } catch {
        if (!cancelled) setData(null);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [id]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView?.({ behavior: 'auto' });
  }, [data?.messages.length]);

  async function handleTakeover() {
    if (!id || !data) return;
    try {
      const res = await fetch(`/api/conversations/${encodeURIComponent(id)}/takeover`, {
        method: 'POST',
      });
      if (res.ok) {
        setData((prev) =>
          prev ? { ...prev, status: 'escalated', humanTakeover: true } : prev,
        );
      }
    } catch {
      // Ignore network errors
    }
  }

  async function handleSend(e: React.FormEvent) {
    e.preventDefault();
    const text = draft.trim();
    if (!text || !id || sending) return;

    setSending(true);
    setDraft('');
    const nowIso = new Date().toISOString();

    setData((prev) =>
      prev
        ? {
            ...prev,
            messages: [...prev.messages, { role: 'customer', text, timestamp: nowIso }],
          }
        : prev,
    );

    try {
      const res = await fetch(`/api/conversations/${encodeURIComponent(id)}/messages`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text,
          ...(data?.humanTakeover ? { sender: 'operator' } : {}),
        }),
      });
      if (res.ok) {
        const json = (await res.json()) as {
          messages?: Array<{ text: string; role?: 'agent' | 'customer'; timestamp?: string }>;
        };
        const replies = (json.messages ?? []).map((m) => ({
          role: m.role ?? ('agent' as const),
          text: m.text,
          timestamp: m.timestamp ?? new Date().toISOString(),
        }));
        if (replies.length > 0) {
          setData((prev) =>
            prev ? { ...prev, messages: [...prev.messages, ...replies] } : prev,
          );
        }
      }
    } finally {
      setSending(false);
    }
  }

  if (loading) {
    return <div className="text-fog text-sm">Loading conversation...</div>;
  }

  if (!data) {
    return <div className="text-fog text-sm">Conversation not found</div>;
  }

  const status = normalizeStatus(data.status, data.humanTakeover);
  const takeoverDisabled = status === 'resolved' || status === 'opted_out';

  return (
    <div className="grid grid-cols-10 border border-graphite rounded-md overflow-hidden bg-void">
      {/* Left Column (70%): Chat */}
      <div className="col-span-7 flex flex-col justify-between bg-void">
        {/* Header row */}
        <div className="px-4 py-3 border-b border-graphite flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Button
              variant="ghost"
              size="icon"
              aria-label="Back to conversations"
              onClick={() => navigate(listPath)}
              className="text-mist hover:text-paper"
            >
              <ArrowLeft className="size-4" />
            </Button>
            <span className="font-mono text-sm text-mist">{data.awb}</span>
            <Badge variant="outline" className={STATUS_BADGE_CLASSES[status]}>
              {status}
            </Badge>
          </div>
          <Button
            variant="ghost"
            size="sm"
            disabled={takeoverDisabled}
            onClick={handleTakeover}
            className="text-mist hover:text-paper"
          >
            Takeover
          </Button>
        </div>

        {/* Message list */}
        <div className="flex-1 overflow-y-auto max-h-[calc(100vh-200px)] p-6 flex flex-col gap-3">
          {data.messages.map((msg, idx) => {
            const isAgent = msg.role === 'agent';
            return (
              <div
                key={idx}
                data-role={msg.role}
                className={
                  isAgent
                    ? 'self-start flex flex-col items-start max-w-[70%]'
                    : 'self-end flex flex-col items-end max-w-[70%]'
                }
              >
                <div
                  className={
                    isAgent
                      ? 'bg-carbon rounded-lg py-3 px-4 text-mist text-sm'
                      : 'bg-obsidian rounded-lg py-3 px-4 text-bone text-sm'
                  }
                >
                  {msg.text}
                </div>
                <span className="mt-1 text-fog text-xs">{formatTime(msg.timestamp)}</span>
              </div>
            );
          })}
          <div ref={bottomRef} />
        </div>

        {/* Input area */}
        <form
          onSubmit={handleSend}
          className="p-4 border-t border-graphite flex items-center gap-3 bg-void"
        >
          <Input
            placeholder="Type a message…"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            className="flex-1 bg-carbon border-graphite text-mist placeholder:text-fog rounded-md"
          />
          <Button
            type="submit"
            variant="default"
            disabled={sending || !draft.trim()}
            className="bg-acid-lime text-void hover:bg-acid-lime/90 rounded-md"
          >
            Send
          </Button>
        </form>
      </div>

      {/* Right Column (30%): Timeline & AI Decision Trace */}
      <aside className="col-span-3 border-l border-graphite bg-carbon p-4 flex flex-col gap-6">
        <div className="flex flex-col gap-4">
          <h2 className="text-fog text-xs uppercase tracking-wide">Timeline</h2>
          <div className="relative pl-4 border-l border-graphite flex flex-col gap-4">
            {data.timeline.map((event, idx) => {
              const dotClass = TIMELINE_DOT_CLASSES[event.type] ?? 'bg-fog';
              return (
                <div key={idx} className="flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2">
                    <span
                      data-testid={`timeline-dot-${event.type}`}
                      className={`mt-1 w-2 h-2 rounded-full shrink-0 ${dotClass}`}
                    />
                    <span className="text-xs text-mist">{event.detail}</span>
                  </div>
                  <span className="text-fog text-xs shrink-0 text-right">
                    {formatTime(event.timestamp)}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        {data.decisionTrace && data.decisionTrace.length > 0 ? (
          <div className="flex flex-col gap-3 border-t border-graphite pt-4">
            <h3 className="text-fog text-xs uppercase tracking-wide">AI Decision Trace</h3>
            <div className="flex flex-col gap-2">
              {data.decisionTrace.map((trace, idx) => (
                <div key={idx} className="bg-void border border-graphite rounded-sm p-2 text-xs flex flex-col gap-1">
                  <div className="flex justify-between">
                    <span className="font-mono text-paper">{trace.intent}</span>
                    <span className="text-fog">{trace.language}</span>
                  </div>
                  <span className="text-ash">
                    {trace.stateBefore} → {trace.stateAfter}
                  </span>
                  <span className="text-fog">{trace.policyChecks.join(', ')}</span>
                </div>
              ))}
            </div>
          </div>
        ) : null}
      </aside>
    </div>
  );
}

export default ConversationDetail;
