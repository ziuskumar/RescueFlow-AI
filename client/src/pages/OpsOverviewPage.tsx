import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Metrics } from '@/pages/Metrics';

interface OverviewMetrics {
  total: number;
  contacted: number;
  resolved: number;
  rescued_pct: number;
  avg_resolution_time_min: number;
  pending: number;
  human_intervention: number;
  opted_out: number;
  tms_configured: boolean;
  db_connected: boolean;
}

interface ConversationSummary {
  id: string;
  awb: string;
  reason: string;
  status: string;
  lastMessage: string;
  updatedAt: string;
}

export function OpsOverviewPage() {
  const [summary, setSummary] = useState<OverviewMetrics | null>(null);
  const [recent, setRecent] = useState<ConversationSummary[]>([]);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const [mRes, cRes] = await Promise.all([
          fetch('/api/metrics'),
          fetch('/api/conversations'),
        ]);
        if (mRes.ok) {
          const m = (await mRes.json()) as OverviewMetrics;
          if (!cancelled) setSummary(m);
        }
        if (cRes.ok) {
          const c = (await cRes.json()) as { conversations?: ConversationSummary[] };
          if (!cancelled) setRecent((c.conversations ?? []).slice(0, 6));
        }
      } catch {
        // Keep empty state on error
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className="flex flex-col gap-6">
      <Metrics />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <Card className="lg:col-span-8 bg-carbon border border-graphite rounded-lg p-5 shadow-none ring-0">
          <CardContent className="p-0 flex flex-col gap-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-medium text-paper">Recent Recovery Activity</h3>
              <Link to="/app/conversations">
                <Button variant="ghost" size="sm" className="text-mist hover:text-paper">
                  View inbox
                </Button>
              </Link>
            </div>

            {recent.length === 0 ? (
              <p className="text-sm text-fog py-6 text-center">
                No recovery conversations yet. Sync NDRs from Shipments or test in Customer Chat.
              </p>
            ) : (
              <div className="flex flex-col divide-y divide-graphite">
                {recent.map((item) => (
                  <Link
                    key={item.id}
                    to={`/app/conversations/${item.id}`}
                    className="py-3 flex items-center justify-between hover:bg-obsidian px-2 rounded-sm"
                  >
                    <div className="flex flex-col gap-1">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs text-paper">{item.awb}</span>
                        <span className="text-xs text-ash">{item.reason}</span>
                      </div>
                      <span className="text-xs text-fog line-clamp-1">{item.lastMessage}</span>
                    </div>
                    <Badge variant="outline" className="text-mist border-graphite rounded-sm">
                      {item.status}
                    </Badge>
                  </Link>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-4 bg-carbon border border-graphite rounded-lg p-5 shadow-none ring-0">
          <CardContent className="p-0 flex flex-col gap-4">
            <h3 className="text-sm font-medium text-paper">Operational Priorities</h3>
            <div className="flex flex-col gap-3 text-xs">
              <div className="flex items-center justify-between py-2 border-b border-graphite">
                <span className="text-fog">Total NDR Shipments</span>
                <span className="font-mono text-paper">{summary?.total ?? 0}</span>
              </div>
              <div className="flex items-center justify-between py-2 border-b border-graphite">
                <span className="text-fog">Pending Recoveries</span>
                <span className="font-mono text-paper">{summary?.pending ?? 0}</span>
              </div>
              <div className="flex items-center justify-between py-2 border-b border-graphite">
                <span className="text-fog">Human Interventions</span>
                <span className="font-mono text-coral-red">{summary?.human_intervention ?? 0}</span>
              </div>
              <div className="flex items-center justify-between py-2 border-b border-graphite">
                <span className="text-fog">Opted Out</span>
                <span className="font-mono text-iris-violet">{summary?.opted_out ?? 0}</span>
              </div>
              <div className="flex items-center justify-between py-2 border-b border-graphite">
                <span className="text-fog">TMS Connection</span>
                <Badge
                  variant="outline"
                  className={
                    summary?.tms_configured
                      ? 'text-pulse-green border-pulse-green rounded-sm'
                      : 'text-coral-red border-coral-red rounded-sm'
                  }
                >
                  {summary?.tms_configured ? 'Connected' : 'Unconfigured'}
                </Badge>
              </div>
              <div className="flex items-center justify-between py-2">
                <span className="text-fog">Persistence</span>
                <span className="text-mist">
                  {summary?.db_connected ? 'PostgreSQL' : 'In-memory'}
                </span>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

export default OpsOverviewPage;
