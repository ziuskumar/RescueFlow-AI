import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, CheckCircle2, Clock, UserCheck } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { useToast } from '@/components/ui/toast';

interface EscalatedConversation {
  id: string;
  awb: string;
  reason: string;
  language: string;
  status: string;
  humanTakeover: boolean;
  assignedTo: string | null;
  lastMessage: string;
  createdAt: string;
  updatedAt: string;
}

function waitingDuration(iso: string): string {
  const diffMin = Math.max(0, Math.floor((Date.now() - Date.parse(iso)) / 60_000));
  if (diffMin < 1) return '<1m';
  if (diffMin < 60) return `${diffMin}m`;
  return `${Math.floor(diffMin / 60)}h ${diffMin % 60}m`;
}

export function InterventionsPage() {
  const { toast } = useToast();
  const [allCases, setAllCases] = useState<EscalatedConversation[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [replyText, setReplyText] = useState('');
  const [assigneeInput, setAssigneeInput] = useState('ops@rescueflow.ai');

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/conversations');
      if (res.ok) {
        const json = (await res.json()) as { conversations?: EscalatedConversation[] };
        setAllCases(json.conversations ?? []);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const queue = allCases.filter(
    (c) => c.humanTakeover || c.status === 'human_takeover' || c.status === 'active',
  );
  const escalatedCount = allCases.filter((c) => c.humanTakeover || c.status === 'human_takeover').length;
  const unassignedCount = queue.filter((c) => !c.assignedTo).length;
  const assignedCount = queue.filter((c) => Boolean(c.assignedTo)).length;
  const resolvedCount = allCases.filter((c) => c.status === 'done').length;

  const selected = queue.find((c) => c.id === selectedId) ?? queue[0] ?? null;

  async function handleTakeover(id: string) {
    const res = await fetch(`/api/conversations/${encodeURIComponent(id)}/takeover`, {
      method: 'POST',
    });
    if (res.ok) {
      toast({ title: 'Takeover active', description: 'You now control this thread.', variant: 'info' });
      await load();
    }
  }

  async function handleAssign(id: string) {
    const res = await fetch(`/api/conversations/${encodeURIComponent(id)}/assign`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ operator: assigneeInput }),
    });
    if (res.ok) {
      toast({ title: 'Operator assigned', description: `Assigned to ${assigneeInput}`, variant: 'success' });
      await load();
    }
  }

  async function handleResolve(id: string) {
    const res = await fetch(`/api/conversations/${encodeURIComponent(id)}/resolve`, {
      method: 'POST',
    });
    if (res.ok) {
      toast({ title: 'Case resolved', description: 'Marked as resolved in queue.', variant: 'success' });
      await load();
    }
  }

  async function handleOperatorReply(e: React.FormEvent) {
    e.preventDefault();
    if (!selected || !replyText.trim()) return;
    const res = await fetch(`/api/conversations/${encodeURIComponent(selected.id)}/messages`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: replyText.trim(), sender: 'operator' }),
    });
    if (res.ok) {
      setReplyText('');
      toast({ title: 'Reply sent to customer', variant: 'success' });
      await load();
    }
  }

  return (
    <div className="flex flex-col gap-6">
      {/* Header Metrics */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {[
          { label: 'Active Escalations', value: escalatedCount, icon: AlertTriangle },
          { label: 'Unassigned Cases', value: unassignedCount, icon: Clock },
          { label: 'Assigned Cases', value: assignedCount, icon: UserCheck },
          { label: 'Resolved Cases', value: resolvedCount, icon: CheckCircle2 },
        ].map((stat) => {
          const Icon = stat.icon;
          return (
            <Card key={stat.label} className="bg-carbon border border-graphite rounded-lg p-4 shadow-none ring-0">
              <CardContent className="p-0 flex items-center justify-between">
                <div>
                  <div className="text-xs text-fog">{stat.label}</div>
                  <div className="text-xl font-mono text-paper mt-1">{stat.value}</div>
                </div>
                <Icon className="size-4 text-ash" />
              </CardContent>
            </Card>
          );
        })}
      </div>

      {loading ? (
        <div className="text-sm text-fog">Loading intervention queue...</div>
      ) : queue.length === 0 ? (
        <Card className="bg-carbon border border-graphite rounded-lg p-10 shadow-none ring-0">
          <CardContent className="p-0 text-center flex flex-col items-center gap-2">
            <CheckCircle2 className="size-6 text-pulse-green" />
            <p className="text-sm text-paper">Intervention queue is clear</p>
            <p className="text-xs text-fog">
              Escalated or active NDR conversations needing operator attention will appear here.
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Queue List */}
          <div className="lg:col-span-7 flex flex-col gap-2">
            {queue.map((item) => {
              const isSelected = selected?.id === item.id;
              return (
                <Card
                  key={item.id}
                  onClick={() => setSelectedId(item.id)}
                  className={`cursor-pointer border rounded-lg p-4 shadow-none ring-0 ${
                    isSelected
                      ? 'bg-obsidian border-acid-lime'
                      : 'bg-carbon border-graphite hover:bg-obsidian/60'
                  }`}
                >
                  <CardContent className="p-0 flex flex-col gap-2">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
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
                      </div>
                      <span className="text-xs text-fog">
                        Waiting {waitingDuration(item.updatedAt)}
                      </span>
                    </div>
                    <p className="text-xs text-mist line-clamp-1">{item.lastMessage || item.reason}</p>
                    <div className="flex items-center justify-between text-[11px] text-ash">
                      <span>Reason: {item.reason}</span>
                      <span>Assigned: {item.assignedTo ?? 'Unassigned'}</span>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>

          {/* Detail Panel */}
          {selected ? (
            <Card className="lg:col-span-5 bg-carbon border border-graphite rounded-lg p-5 shadow-none ring-0 h-fit">
              <CardContent className="p-0 flex flex-col gap-4">
                <div className="flex items-center justify-between border-b border-graphite pb-3">
                  <div>
                    <div className="font-mono text-sm text-paper">{selected.awb}</div>
                    <div className="text-xs text-fog">
                      [NAME] · {selected.reason} · {selected.language}
                    </div>
                  </div>
                  <Link to={`/app/conversations/${selected.id}`}>
                    <Button variant="ghost" size="sm" className="text-mist">
                      Full Thread
                    </Button>
                  </Link>
                </div>

                <div className="flex flex-col gap-2">
                  <span className="text-xs text-fog uppercase tracking-wide">Assign Operator</span>
                  <div className="flex gap-2">
                    <Input
                      value={assigneeInput}
                      onChange={(e) => setAssigneeInput(e.target.value)}
                      className="h-8 bg-void border-graphite text-xs text-mist rounded-md"
                    />
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => handleAssign(selected.id)}
                      className="border-graphite text-mist"
                    >
                      Assign
                    </Button>
                  </div>
                </div>

                <form onSubmit={handleOperatorReply} className="flex flex-col gap-2">
                  <span className="text-xs text-fog uppercase tracking-wide">Send Customer Reply</span>
                  <Input
                    placeholder="Type operator message..."
                    value={replyText}
                    onChange={(e) => setReplyText(e.target.value)}
                    className="bg-void border-graphite text-xs text-mist rounded-md"
                  />
                  <div className="flex items-center gap-2 pt-1">
                    {!selected.humanTakeover ? (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => handleTakeover(selected.id)}
                        className="border-graphite text-paper"
                      >
                        Takeover
                      </Button>
                    ) : null}
                    <Button
                      type="submit"
                      size="sm"
                      disabled={!replyText.trim()}
                      className="bg-acid-lime text-void hover:bg-acid-lime/90 rounded-md"
                    >
                      Send Reply
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => handleResolve(selected.id)}
                      className="text-pulse-green ml-auto"
                    >
                      Resolve Case
                    </Button>
                  </div>
                </form>
              </CardContent>
            </Card>
          ) : null}
        </div>
      )}
    </div>
  );
}

export default InterventionsPage;
