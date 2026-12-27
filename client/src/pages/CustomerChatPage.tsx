import { useEffect, useRef, useState } from 'react';
import { PublicNav } from '@/components/PublicNav';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

interface ChatMsg {
  role: 'agent' | 'customer';
  text: string;
  timestamp: string;
}

interface ShipmentContext {
  awb: string;
  brand?: string;
  reasonCode?: string;
  paymentMode?: string;
  codAmount?: number;
  city?: string;
  pincode?: string;
  status?: string;
}

function formatTime(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso;
  return dt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export function CustomerChatPage() {
  const [reasonCode, setReasonCode] = useState('unreachable');
  const [language, setLanguage] = useState('hinglish');
  const [awbInput, setAwbInput] = useState('');
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [shipment, setShipment] = useState<ShipmentContext | null>(null);
  const [messages, setMessages] = useState<ChatMsg[]>([]);
  const [status, setStatus] = useState<string>('idle');
  const [draft, setDraft] = useState('');
  const [creating, setCreating] = useState(false);
  const [typing, setTyping] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView?.({ behavior: 'auto' });
  }, [messages.length, typing]);

  async function handleCreateTestNdr() {
    setError(null);
    setCreating(true);
    try {
      const res = await fetch('/api/chat/test-ndr', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          reason_code: reasonCode,
          language,
          customer_name: 'Test Customer',
        }),
      });
      const json = (await res.json()) as {
        conversation_id?: string;
        awb?: string;
        shipment?: ShipmentContext;
        messages?: ChatMsg[];
        error?: string;
      };
      if (!res.ok || !json.conversation_id) {
        setError(json.error ?? 'Failed to create sandbox NDR');
        return;
      }
      setConversationId(json.conversation_id);
      setShipment(json.shipment ?? { awb: json.awb ?? '' });
      setMessages(json.messages ?? []);
      setStatus('active');
    } catch {
      setError('Unable to reach server to create test NDR');
    } finally {
      setCreating(false);
    }
  }

  async function handleLoadByAwb(e: React.FormEvent) {
    e.preventDefault();
    const awb = awbInput.trim();
    if (!awb) return;
    setError(null);
    setCreating(true);
    try {
      const res = await fetch('/api/chat/conversations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ awb }),
      });
      const json = (await res.json()) as {
        conversation_id?: string;
        shipment?: ShipmentContext;
        messages?: ChatMsg[];
        error?: string;
      };
      if (!res.ok || !json.conversation_id) {
        setError(json.error ?? 'Failed to start conversation for AWB');
        return;
      }
      setConversationId(json.conversation_id);
      setShipment(json.shipment ?? { awb });
      setMessages(json.messages ?? []);
      setStatus('active');
    } catch {
      setError('Unable to start conversation');
    } finally {
      setCreating(false);
    }
  }

  async function handleSend(e: React.FormEvent) {
    e.preventDefault();
    const text = draft.trim();
    if (!text || !conversationId || typing) return;

    setError(null);
    setDraft('');
    const nowIso = new Date().toISOString();
    setMessages((prev) => [...prev, { role: 'customer', text, timestamp: nowIso }]);
    setTyping(true);

    try {
      const res = await fetch(`/api/conversations/${encodeURIComponent(conversationId)}/messages`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, sender: 'customer' }),
      });
      const json = (await res.json()) as {
        messages?: ChatMsg[];
        status?: string;
        error?: string;
      };
      if (!res.ok) {
        setError(json.error ?? 'Failed to send message');
        return;
      }
      if (json.status) setStatus(json.status);
      if (Array.isArray(json.messages) && json.messages.length > 0) {
        setMessages((prev) => [...prev, ...json.messages!]);
      }
    } catch {
      setError('Network error sending message');
    } finally {
      setTyping(false);
    }
  }

  const isClosed = status === 'done' || status === 'opted_out' || status === 'human_takeover';

  return (
    <div className="min-h-screen bg-void text-mist flex flex-col">
      <PublicNav />

      <main className="flex-1 max-w-6xl w-full mx-auto p-6 grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Sandbox NDR Setup & Shipment Context */}
        <section className="lg:col-span-4 flex flex-col gap-4">
          <Card className="bg-carbon border border-graphite rounded-lg p-5 shadow-none ring-0">
            <CardContent className="p-0 flex flex-col gap-4">
              <div>
                <h1 className="text-paper text-base font-medium">Delivery Recovery Chat</h1>
                <p className="text-fog text-xs mt-1">
                  Create a real sandbox NDR in Dellivery TMS and test the AI recovery conversation.
                </p>
              </div>

              <div className="flex flex-col gap-2">
                <span className="text-xs text-fog uppercase tracking-wide">NDR Reason</span>
                <Select value={reasonCode} onValueChange={(v) => setReasonCode(v ?? 'unreachable')}>
                  <SelectTrigger className="w-full bg-void border-graphite text-mist rounded-md">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="bg-carbon border-graphite text-mist">
                    <SelectItem value="unreachable">unreachable</SelectItem>
                    <SelectItem value="wrong_address">wrong_address</SelectItem>
                    <SelectItem value="refused">refused</SelectItem>
                    <SelectItem value="not_ordered">not_ordered</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="flex flex-col gap-2">
                <span className="text-xs text-fog uppercase tracking-wide">Preferred Language</span>
                <Select value={language} onValueChange={(v) => setLanguage(v ?? 'hinglish')}>
                  <SelectTrigger className="w-full bg-void border-graphite text-mist rounded-md">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="bg-carbon border-graphite text-mist">
                    <SelectItem value="hinglish">hinglish</SelectItem>
                    <SelectItem value="en">en</SelectItem>
                    <SelectItem value="hi">hi</SelectItem>
                    <SelectItem value="ta">ta</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <Button
                type="button"
                onClick={handleCreateTestNdr}
                disabled={creating}
                className="bg-acid-lime text-void hover:bg-acid-lime/90 rounded-md w-full"
              >
                {creating ? 'Creating NDR...' : 'Create test NDR'}
              </Button>

              <form onSubmit={handleLoadByAwb} className="pt-3 border-t border-graphite flex gap-2">
                <Input
                  placeholder="Or enter existing AWB..."
                  value={awbInput}
                  onChange={(e) => setAwbInput(e.target.value)}
                  className="bg-void border-graphite text-mist placeholder:text-fog rounded-md"
                />
                <Button type="submit" variant="outline" disabled={creating || !awbInput.trim()}>
                  Load
                </Button>
              </form>

              {error ? (
                <p className="text-xs text-coral-red" role="alert">
                  {error}
                </p>
              ) : null}
            </CardContent>
          </Card>

          {shipment ? (
            <Card className="bg-carbon border border-graphite rounded-lg p-5 shadow-none ring-0">
              <CardContent className="p-0 flex flex-col gap-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs text-fog uppercase tracking-wide">Shipment Context</span>
                  <Badge variant="outline" className="text-pulse-green border-pulse-green rounded-sm">
                    {status}
                  </Badge>
                </div>
                <div className="flex flex-col gap-2 text-xs">
                  <div className="flex justify-between">
                    <span className="text-fog">AWB</span>
                    <span className="font-mono text-paper">{shipment.awb}</span>
                  </div>
                  {shipment.brand ? (
                    <div className="flex justify-between">
                      <span className="text-fog">Brand</span>
                      <span className="text-mist">{shipment.brand}</span>
                    </div>
                  ) : null}
                  <div className="flex justify-between">
                    <span className="text-fog">Reason</span>
                    <span className="text-mist">{shipment.reasonCode ?? reasonCode}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-fog">Payment</span>
                    <span className="text-mist">
                      {shipment.paymentMode ?? 'COD'}
                      {shipment.codAmount ? ` (₹${shipment.codAmount})` : ''}
                    </span>
                  </div>
                  {shipment.city ? (
                    <div className="flex justify-between">
                      <span className="text-fog">Location</span>
                      <span className="text-mist">
                        {shipment.city} {shipment.pincode ?? ''}
                      </span>
                    </div>
                  ) : null}
                </div>
              </CardContent>
            </Card>
          ) : null}
        </section>

        {/* Right: WhatsApp-style chat surface */}
        <section className="lg:col-span-8 flex flex-col border border-graphite rounded-lg bg-void overflow-hidden min-h-[540px]">
          <div className="px-5 py-3 bg-carbon border-b border-graphite flex items-center justify-between">
            <div className="flex items-center gap-3">
              <span className="w-2 h-2 rounded-full bg-pulse-green" />
              <span className="text-sm text-paper font-medium">RescueFlow WhatsApp Agent</span>
              {shipment?.awb ? (
                <span className="font-mono text-xs text-fog">{shipment.awb}</span>
              ) : null}
            </div>
            <Badge variant="secondary" className="bg-obsidian text-mist border border-graphite rounded-sm">
              {language}
            </Badge>
          </div>

          <div className="flex-1 overflow-y-auto p-6 flex flex-col gap-3 max-h-[460px]">
            {messages.length === 0 ? (
              <div className="m-auto text-center text-fog text-sm max-w-sm">
                Click <strong className="text-paper">Create test NDR</strong> to generate a live sandbox shipment and start the recovery chat.
              </div>
            ) : (
              messages.map((msg, idx) => {
                const isAgent = msg.role === 'agent';
                return (
                  <div
                    key={idx}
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
              })
            )}
            {typing ? (
              <div className="self-start bg-carbon rounded-lg py-2 px-4 text-fog text-xs">
                RescueFlow AI is typing...
              </div>
            ) : null}
            <div ref={bottomRef} />
          </div>

          <form
            onSubmit={handleSend}
            className="p-4 border-t border-graphite bg-carbon flex items-center gap-3"
          >
            <Input
              placeholder={
                conversationId
                  ? isClosed
                    ? 'Conversation closed'
                    : 'Reply as customer (e.g. "Kal subah bhej do" or "42 MG Road, 560001")…'
                  : 'Create a test NDR first...'
              }
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              disabled={!conversationId || isClosed || typing}
              className="flex-1 bg-void border-graphite text-mist placeholder:text-fog rounded-md"
            />
            <Button
              type="submit"
              disabled={!conversationId || isClosed || typing || !draft.trim()}
              className="bg-acid-lime text-void hover:bg-acid-lime/90 rounded-md"
            >
              Send
            </Button>
          </form>
        </section>
      </main>
    </div>
  );
}

export default CustomerChatPage;
