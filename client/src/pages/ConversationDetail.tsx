import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, ShieldCheck, UserCheck } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useToast } from '@/components/ui/toast';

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
  reason?: string;
  language?: string;
  status: string;
  state?: string;
  humanTakeover?: boolean;
  assignedTo?: string | null;
  internalNotes?: Array<{ text: string; author: string; timestamp: string }>;
  slots?: {
    new_date: string | null;
    new_time: string | null;
    address: string | null;
    pincode: string | null;
    landmark: string | null;
    payment_method: string | null;
    rto_reason?: string | null;
  };
  shipment?: {
    paymentMode?: string;
    city?: string;
    pincode?: string;
    addressLine1?: string;
    status?: string;
  } | null;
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

interface InboxItem {
  id: string;
  awb: string;
  reason: string;
  language: string;
  status: string;
  humanTakeover: boolean;
  awaitingResponse?: boolean;
  lastMessage: string;
  updatedAt: string;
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
  const { toast } = useToast();
  const isOpsApp = location.pathname.startsWith('/app');
  const listPath = isOpsApp ? '/app/conversations' : '/conversations';

  const [data, setData] = useState<ConversationDetailData | null>(null);
  const [inbox, setInbox] = useState<InboxItem[]>([]);
  const [inboxQuery, setInboxQuery] = useState('');
  const [inboxStatus, setInboxStatus] = useState('all');
  const [loading, setLoading] = useState(true);
  const [draft, setDraft] = useState('');
  const [noteDraft, setNoteDraft] = useState('');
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

        if (isOpsApp) {
          const listRes = await fetch('/api/conversations');
          if (listRes.ok) {
            const listJson = (await listRes.json()) as { conversations?: InboxItem[] };
            if (!cancelled) setInbox(listJson.conversations ?? []);
          }
        }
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
  }, [id, isOpsApp]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView?.({ behavior: 'auto' });
  }, [data?.messages.length]);

  const filteredInbox = useMemo(() => {
    const q = inboxQuery.trim().toLowerCase();
    return inbox.filter((item) => {
      const st = normalizeStatus(item.status, item.humanTakeover);
      if (inboxStatus === 'awaiting' && !item.awaitingResponse) return false;
      if (inboxStatus !== 'all' && inboxStatus !== 'awaiting' && st !== inboxStatus) return false;
      if (q && !item.awb.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [inbox, inboxQuery, inboxStatus]);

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
        toast({ title: 'Takeover Activated', description: 'AI agent paused for human handling.', variant: 'info' });
      }
    } catch {
      toast({ title: 'Takeover failed', variant: 'error' });
    }
  }

  async function handleAddNote(e: React.FormEvent) {
    e.preventDefault();
    const text = noteDraft.trim();
    if (!text || !id) return;
    const res = await fetch(`/api/conversations/${encodeURIComponent(id)}/note`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text }),
    });
    if (res.ok) {
      const json = (await res.json()) as {
        internalNotes: Array<{ text: string; author: string; timestamp: string }>;
      };
      setNoteDraft('');
      setData((prev) => (prev ? { ...prev, internalNotes: json.internalNotes } : prev));
      toast({ title: 'Internal note saved', variant: 'success' });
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
            messages: [
              ...prev.messages,
              { role: prev.humanTakeover ? 'agent' : 'customer', text, timestamp: nowIso },
            ],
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
        if (!data?.humanTakeover && replies.length > 0) {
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
  const latestTrace = data.decisionTrace?.[data.decisionTrace.length - 1];
  const hasTmsVerified = data.timeline.some((t) => t.type === 'tms_verified');
  const hasTmsWrite = data.timeline.some((t) => t.type === 'tms_write');

  return (
    <div
      className={`grid grid-cols-1 ${
        isOpsApp ? 'lg:grid-cols-12' : 'lg:grid-cols-10'
      } border border-graphite rounded-lg overflow-hidden bg-void`}
    >
      {/* LEFT PANEL (Ops App 3-panel Inbox) */}
      {isOpsApp ? (
        <aside className="lg:col-span-3 border-b lg:border-b-0 lg:border-r border-graphite bg-carbon flex flex-col max-h-[calc(100vh-140px)]">
          <div className="p-3 border-b border-graphite flex flex-col gap-2">
            <Input
              placeholder="Search AWB..."
              value={inboxQuery}
              onChange={(e) => setInboxQuery(e.target.value)}
              className="h-8 bg-void border-graphite text-xs text-mist rounded-md"
            />
            <div className="flex flex-wrap gap-1">
              {(['all', 'active', 'awaiting', 'escalated', 'resolved'] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setInboxStatus(f)}
                  className={`px-2 py-0.5 text-[11px] rounded-sm border ${
                    inboxStatus === f
                      ? 'border-acid-lime text-paper bg-obsidian'
                      : 'border-graphite text-fog hover:text-mist'
                  }`}
                >
                  {f}
                </button>
              ))}
            </div>
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-graphite">
            {filteredInbox.map((item) => {
              const st = normalizeStatus(item.status, item.humanTakeover);
              const isSelected = item.id === id;
              return (
                <Link
                  key={item.id}
                  to={`/app/conversations/${item.id}`}
                  className={`block p-3 hover:bg-obsidian ${isSelected ? 'bg-obsidian border-l-2 border-acid-lime' : ''}`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs text-paper">{item.awb}</span>
                    <Badge variant="outline" className={`${STATUS_BADGE_CLASSES[st]} text-[10px]`}>
                      {st}
                    </Badge>
                  </div>
                  <p className="text-xs text-fog line-clamp-1 mt-1">{item.lastMessage || item.reason}</p>
                  <div className="flex items-center justify-between mt-1 text-[10px] text-ash">
                    <span>{item.language}</span>
                    <span>{formatTime(item.updatedAt)}</span>
                  </div>
                </Link>
              );
            })}
          </div>
        </aside>
      ) : null}

      {/* CENTER PANEL: Conversation */}
      <div
        className={`${
          isOpsApp ? 'lg:col-span-5' : 'lg:col-span-7'
        } flex flex-col justify-between bg-void`}
      >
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
            {data.language ? (
              <Badge variant="secondary" className="bg-obsidian text-fog border border-graphite rounded-sm">
                {data.language}
              </Badge>
            ) : null}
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

        <div className="flex-1 overflow-y-auto max-h-[calc(100vh-200px)] p-6 flex flex-col gap-3">
          {data.messages.map((msg, idx) => {
            const isAgent = msg.role === 'agent';
            return (
              <div
                key={idx}
                data-role={msg.role}
                className={
                  isAgent
                    ? 'self-start flex flex-col items-start max-w-[75%]'
                    : 'self-end flex flex-col items-end max-w-[75%]'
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

      {/* RIGHT PANEL: AI Decision Transparency + Timeline */}
      <aside
        className={`${
          isOpsApp ? 'lg:col-span-4' : 'lg:col-span-3'
        } border-t lg:border-t-0 lg:border-l border-graphite bg-carbon p-4 flex flex-col gap-5 max-h-[calc(100vh-140px)] overflow-y-auto`}
      >
        {/* AI Understanding & Validation (when ops console) */}
        {isOpsApp ? (
          <div className="flex flex-col gap-3 border-b border-graphite pb-4 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-fog uppercase tracking-wide flex items-center gap-1.5">
                <ShieldCheck className="size-3.5 text-pulse-green" />
                AI Decision Transparency
              </span>
              <span className="font-mono text-mist">{data.state ?? 'COLLECTING'}</span>
            </div>

            <div className="bg-void border border-graphite rounded-md p-3 flex flex-col gap-2">
              <div className="flex justify-between">
                <span className="text-fog">Customer</span>
                <span className="text-mist">[NAME] · {data.shipment?.paymentMode ?? 'COD'}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-fog">NDR Reason</span>
                <span className="text-mist">{data.reason ?? 'unreachable'}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-fog">Detected Intent</span>
                <span className="font-mono text-paper">{latestTrace?.intent ?? 'pending'}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-fog">Detected Language</span>
                <span className="text-mist">{latestTrace?.language ?? data.language ?? 'en'}</span>
              </div>
              {data.slots?.new_date ? (
                <div className="flex justify-between">
                  <span className="text-fog">Proposed Slot</span>
                  <span className="font-mono text-pulse-green">
                    {data.slots.new_date} · {data.slots.new_time}
                  </span>
                </div>
              ) : null}
              <div className="flex justify-between">
                <span className="text-fog">TMS Write-back</span>
                <span className="inline-flex items-center gap-1 text-mist">
                  {hasTmsVerified ? (
                    <>
                      <CheckCircle2 className="size-3 text-pulse-green" /> Verified
                    </>
                  ) : hasTmsWrite ? (
                    'In Progress'
                  ) : (
                    'Awaiting Confirmation'
                  )}
                </span>
              </div>
            </div>

            {latestTrace ? (
              <div className="flex flex-wrap gap-1">
                {latestTrace.policyChecks.map((chk) => (
                  <Badge
                    key={chk}
                    variant="outline"
                    className="border-graphite text-fog text-[10px] rounded-sm"
                  >
                    {chk}
                  </Badge>
                ))}
              </div>
            ) : null}
          </div>
        ) : null}

        {/* Timeline */}
        <div className="flex flex-col gap-3">
          <h2 className="text-fog text-xs uppercase tracking-wide">Timeline</h2>
          <div className="relative pl-4 border-l border-graphite flex flex-col gap-3">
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

        {/* Internal Notes (Ops App) */}
        {isOpsApp ? (
          <div className="flex flex-col gap-2 border-t border-graphite pt-4">
            <span className="text-fog text-xs uppercase tracking-wide flex items-center gap-1.5">
              <UserCheck className="size-3.5" />
              Operator Notes
            </span>
            {(data.internalNotes ?? []).map((n, i) => (
              <div key={i} className="bg-void border border-graphite rounded-sm p-2 text-xs text-mist">
                {n.text}
              </div>
            ))}
            <form onSubmit={handleAddNote} className="flex gap-2">
              <Input
                placeholder="Add internal note..."
                value={noteDraft}
                onChange={(e) => setNoteDraft(e.target.value)}
                className="h-8 bg-void border-graphite text-xs text-mist rounded-md"
              />
              <Button type="submit" variant="outline" size="sm" className="border-graphite text-mist">
                Save
              </Button>
            </form>
          </div>
        ) : null}
      </aside>
    </div>
  );
}

export default ConversationDetail;
