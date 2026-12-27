import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Database,
  RefreshCw,
  ShieldAlert,
  Truck,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { useToast } from '@/components/ui/toast';
import { Metrics } from '@/pages/Metrics';

interface OverviewMetrics {
  total: number;
  total_shipments: number;
  contacted: number;
  resolved: number;
  rescued_pct: number;
  avg_resolution_time_min: number;
  pending: number;
  human_intervention: number;
  opted_out: number;
  rto_confirmed: number;
  priority_queue: Array<{
    id: string;
    awb: string;
    reason: string;
    status: string;
    priority: string;
    updatedAt: string;
  }>;
  recent_activity: Array<{
    id: string;
    actor: string;
    action: string;
    targetAwb?: string;
    detail: string;
    timestamp: string;
  }>;
  tms_configured: boolean;
  tms_last_sync_at: string | null;
  tms_last_sync_count: number;
  tms_last_sync_error: string | null;
  db_connected: boolean;
}

export function OpsOverviewPage() {
  const navigate = useNavigate();
  const { toast } = useToast();
  const [summary, setSummary] = useState<OverviewMetrics | null>(null);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const [lastUpdated, setLastUpdated] = useState<string>(new Date().toLocaleTimeString());

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/metrics');
      if (res.ok) {
        const json = (await res.json()) as OverviewMetrics;
        setSummary(json);
        setLastUpdated(new Date().toLocaleTimeString());
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load, refreshKey]);

  async function handleSyncNdrs() {
    setSyncing(true);
    try {
      const res = await fetch('/api/shipments/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ page: 1, per_page: 20 }),
      });
      const json = (await res.json()) as { synced?: number; error?: string };
      if (!res.ok) {
        toast({
          title: 'TMS Sync Failed',
          description: json.error ?? 'Unable to sync NDRs',
          variant: 'error',
        });
        return;
      }
      toast({
        title: 'TMS Sync Complete',
        description: `Synchronized ${json.synced ?? 0} open NDRs from Dellivery TMS.`,
        variant: 'success',
      });
      setRefreshKey((k) => k + 1);
    } catch {
      toast({ title: 'TMS Sync Error', description: 'Network failure', variant: 'error' });
    } finally {
      setSyncing(false);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      {/* Command Center Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-graphite pb-4">
        <div className="flex flex-col gap-1">
          <h2 className="text-paper text-lg font-medium">Operations Command Center</h2>
          <p className="text-xs text-fog">
            Live NDR recovery queue, TMS synchronization health, and operator escalations · Updated{' '}
            {lastUpdated}
          </p>
        </div>
        <div className="flex items-center gap-3">
          <Button
            variant="outline"
            size="sm"
            onClick={() => setRefreshKey((k) => k + 1)}
            className="border-graphite text-mist hover:text-paper"
          >
            <RefreshCw className="size-3.5 mr-1.5" />
            Refresh
          </Button>
          <Button
            size="sm"
            onClick={handleSyncNdrs}
            disabled={syncing}
            className="bg-acid-lime text-void hover:bg-acid-lime/90 rounded-md"
          >
            <Truck className="size-3.5 mr-1.5" />
            {syncing ? 'Syncing...' : 'Sync NDRs'}
          </Button>
        </div>
      </div>

      {/* Steep Metrics Cards */}
      <Metrics refreshKey={refreshKey} />

      {/* Operational Status Strip */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
        {[
          { label: 'NDR Shipments', value: summary?.total_shipments ?? 0, icon: Truck },
          { label: 'Active Recoveries', value: summary?.pending ?? 0, icon: Activity },
          { label: 'Human Interventions', value: summary?.human_intervention ?? 0, icon: AlertTriangle },
          { label: 'RTO Confirmations', value: summary?.rto_confirmed ?? 0, icon: ShieldAlert },
          { label: 'Opted Out', value: summary?.opted_out ?? 0, icon: Clock },
        ].map((stat) => {
          const Icon = stat.icon;
          return (
            <Card
              key={stat.label}
              className="bg-carbon border border-graphite rounded-lg p-3 shadow-none ring-0"
            >
              <CardContent className="p-0 flex items-center justify-between">
                <div>
                  <div className="text-xs text-fog">{stat.label}</div>
                  <div className="text-lg font-mono text-paper mt-0.5">
                    {loading ? '—' : stat.value}
                  </div>
                </div>
                <Icon className="size-4 text-ash" />
              </CardContent>
            </Card>
          );
        })}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Priority Recovery Queue */}
        <Card className="lg:col-span-8 bg-carbon border border-graphite rounded-lg p-5 shadow-none ring-0">
          <CardContent className="p-0 flex flex-col gap-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-medium text-paper">Priority Recovery Queue</h3>
                <Badge variant="secondary" className="bg-obsidian text-mist border border-graphite rounded-sm">
                  {summary?.priority_queue?.length ?? 0}
                </Badge>
              </div>
              <Link to="/app/conversations">
                <Button variant="ghost" size="sm" className="text-mist hover:text-paper">
                  Open Inbox
                </Button>
              </Link>
            </div>

            {!summary || summary.priority_queue.length === 0 ? (
              <div className="py-8 text-center flex flex-col items-center gap-3">
                <CheckCircle2 className="size-6 text-pulse-green" />
                <p className="text-sm text-fog">
                  No open recovery threads requiring immediate attention.
                </p>
                <div className="flex items-center gap-3">
                  <Link to="/app/shipments">
                    <Button variant="outline" size="sm" className="border-graphite text-mist">
                      View Shipments
                    </Button>
                  </Link>
                  <Link to="/chat">
                    <Button variant="ghost" size="sm" className="text-acid-lime">
                      Start Test NDR
                    </Button>
                  </Link>
                </div>
              </div>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow className="border-b border-graphite hover:bg-transparent">
                    <TableHead className="py-2 px-3 text-xs text-fog uppercase">AWB</TableHead>
                    <TableHead className="py-2 px-3 text-xs text-fog uppercase">Reason</TableHead>
                    <TableHead className="py-2 px-3 text-xs text-fog uppercase">Status</TableHead>
                    <TableHead className="py-2 px-3 text-xs text-fog uppercase">Priority</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {summary.priority_queue.map((row) => (
                    <TableRow
                      key={row.id}
                      onClick={() => navigate(`/app/conversations/${row.id}`)}
                      className="border-b border-graphite hover:bg-obsidian cursor-pointer"
                    >
                      <TableCell className="py-2.5 px-3 font-mono text-xs text-paper">
                        {row.awb}
                      </TableCell>
                      <TableCell className="py-2.5 px-3 text-xs text-ash">{row.reason}</TableCell>
                      <TableCell className="py-2.5 px-3">
                        <Badge
                          variant="outline"
                          className={
                            row.status === 'escalated'
                              ? 'text-coral-red border-coral-red rounded-sm'
                              : 'text-pulse-green border-pulse-green rounded-sm'
                          }
                        >
                          {row.status}
                        </Badge>
                      </TableCell>
                      <TableCell className="py-2.5 px-3 text-xs text-mist uppercase">
                        {row.priority}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>

        {/* TMS Health & Recent Activity */}
        <div className="lg:col-span-4 flex flex-col gap-4">
          <Card className="bg-carbon border border-graphite rounded-lg p-5 shadow-none ring-0">
            <CardContent className="p-0 flex flex-col gap-3 text-xs">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-medium text-paper">TMS &amp; Data Health</h3>
                <Database className="size-4 text-ash" />
              </div>

              <div className="flex justify-between py-1.5 border-b border-graphite">
                <span className="text-fog">TMS Auth</span>
                <Badge
                  variant="outline"
                  className={
                    summary?.tms_configured
                      ? 'text-pulse-green border-pulse-green rounded-sm'
                      : 'text-coral-red border-coral-red rounded-sm'
                  }
                >
                  {summary?.tms_configured ? 'Authenticated' : 'Missing Key'}
                </Badge>
              </div>

              <div className="flex justify-between py-1.5 border-b border-graphite">
                <span className="text-fog">Last NDR Sync</span>
                <span className="text-mist">
                  {summary?.tms_last_sync_at
                    ? `${summary.tms_last_sync_count} synced`
                    : 'Not synced yet'}
                </span>
              </div>

              {summary?.tms_last_sync_error ? (
                <div className="text-coral-red text-xs">
                  Sync error: {summary.tms_last_sync_error}
                </div>
              ) : null}

              <div className="flex justify-between py-1.5">
                <span className="text-fog">Neon PostgreSQL</span>
                <Badge
                  variant="outline"
                  className={
                    summary?.db_connected
                      ? 'text-pulse-green border-pulse-green rounded-sm'
                      : 'text-iris-violet border-iris-violet rounded-sm'
                  }
                >
                  {summary?.db_connected ? 'Connected' : 'In-memory'}
                </Badge>
              </div>
            </CardContent>
          </Card>

          <Card className="bg-carbon border border-graphite rounded-lg p-5 shadow-none ring-0">
            <CardContent className="p-0 flex flex-col gap-3">
              <h3 className="text-sm font-medium text-paper">Recent Activity</h3>
              {!summary || summary.recent_activity.length === 0 ? (
                <p className="text-xs text-fog">No audit events recorded yet.</p>
              ) : (
                <div className="flex flex-col gap-2.5 text-xs">
                  {summary.recent_activity.slice(0, 6).map((ev) => (
                    <div key={ev.id} className="flex items-start justify-between gap-2 border-b border-graphite pb-2 last:border-0">
                      <div className="min-w-0">
                        <div className="font-mono text-paper truncate">{ev.action}</div>
                        <div className="text-fog truncate">{ev.detail}</div>
                      </div>
                      <span className="text-ash shrink-0">
                        {new Date(ev.timestamp).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}

export default OpsOverviewPage;
