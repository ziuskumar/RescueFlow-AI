import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';

interface EscalatedConversation {
  id: string;
  awb: string;
  reason: string;
  status: string;
  humanTakeover: boolean;
  lastMessage: string;
  updatedAt: string;
}

export function InterventionsPage() {
  const [cases, setCases] = useState<EscalatedConversation[]>([]);
  const [loading, setLoading] = useState(true);
  const [replyText, setReplyText] = useState<Record<string, string>>({});

  async function load() {
    try {
      const res = await fetch('/api/conversations');
      if (res.ok) {
        const json = (await res.json()) as { conversations?: EscalatedConversation[] };
        const filtered = (json.conversations ?? []).filter(
          (c) => c.humanTakeover || c.status === 'human_takeover' || c.status === 'active',
        );
        setCases(filtered);
      }
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function handleTakeover(id: string) {
    const res = await fetch(`/api/conversations/${encodeURIComponent(id)}/takeover`, {
      method: 'POST',
    });
    if (res.ok) {
      await load();
    }
  }

  async function handleOperatorReply(id: string) {
    const text = (replyText[id] ?? '').trim();
    if (!text) return;
    const res = await fetch(`/api/conversations/${encodeURIComponent(id)}/messages`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, sender: 'operator' }),
    });
    if (res.ok) {
      setReplyText((prev) => ({ ...prev, [id]: '' }));
      await load();
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h2 className="text-mist text-lg font-medium">Human Intervention Queue</h2>
        <span className="text-xs text-fog">{cases.length} active / escalated cases</span>
      </div>

      {loading ? (
        <div className="text-sm text-fog">Loading escalation queue...</div>
      ) : cases.length === 0 ? (
        <Card className="bg-carbon border border-graphite rounded-lg p-8 shadow-none ring-0">
          <CardContent className="p-0 text-center text-sm text-fog">
            No conversations currently require human intervention.
          </CardContent>
        </Card>
      ) : (
        <div className="flex flex-col gap-3">
          {cases.map((item) => (
            <Card
              key={item.id}
              className="bg-carbon border border-graphite rounded-lg p-4 shadow-none ring-0"
            >
              <CardContent className="p-0 flex flex-col gap-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-3">
                    <span className="font-mono text-sm text-paper">{item.awb}</span>
                    <Badge
                      variant="outline"
                      className={
                        item.humanTakeover
                          ? 'text-coral-red border-coral-red rounded-sm'
                          : 'text-pulse-green border-pulse-green rounded-sm'
                      }
                    >
                      {item.humanTakeover ? 'escalated' : item.status}
                    </Badge>
                    <span className="text-xs text-ash">{item.reason}</span>
                  </div>

                  <div className="flex items-center gap-2">
                    <Link to={`/app/conversations/${item.id}`}>
                      <Button variant="ghost" size="sm" className="text-mist">
                        Inspect
                      </Button>
                    </Link>
                    {!item.humanTakeover ? (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => handleTakeover(item.id)}
                        className="border-graphite text-paper"
                      >
                        Takeover
                      </Button>
                    ) : null}
                  </div>
                </div>

                <p className="text-xs text-fog">Last message: {item.lastMessage || '—'}</p>

                <div className="flex items-center gap-2">
                  <Input
                    placeholder="Send operator reply to customer..."
                    value={replyText[item.id] ?? ''}
                    onChange={(e) =>
                      setReplyText((prev) => ({ ...prev, [item.id]: e.target.value }))
                    }
                    className="bg-void border-graphite text-mist rounded-md"
                  />
                  <Button
                    size="sm"
                    onClick={() => handleOperatorReply(item.id)}
                    className="bg-acid-lime text-void hover:bg-acid-lime/90 rounded-md"
                  >
                    Reply
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

export default InterventionsPage;
