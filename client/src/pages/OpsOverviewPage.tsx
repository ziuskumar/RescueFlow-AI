import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  Bot,
  CheckCircle2,
  Clock,
  MessageSquare,
  Package,
  RefreshCw,
  ShieldAlert,
  TrendingUp,
  Truck,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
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
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { useToast } from '@/components/ui/toast';

interface QueueRow {
  id: string;
  awb: string;
  customer?: string;
  reason: string;
  status: string;
  priority: string;
  updatedAt: string;
}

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
  priority_queue: QueueRow[];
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

interface AnalyticsSlice {
  total: number;
  kpis: {
    totalNdrs: number;
    rescued: number;
    recoveryRate: number;
  };
  timeSeries: Array<{ date: string; totalNdrs: number; rescued: number; failedOrRto: number }>;
  reasons: Array<{ name: string; value: number; pct: number }>;
}

const TOOLTIP_STYLE = {
  backgroundColor: '#0f1011',
  borderColor: '#23252a',
  color: '#d0d6e0',
  fontSize: '12px',
};

function formatRelative(iso: string): string {
  const diffMin = Math.max(0, Math.floor((Date.now() - Date.parse(iso)) / 60_000));
  if (Number.isNaN(diffMin)) return '—';
  if (diffMin < 1) return 'just now';
  if (diffMin < 60) return `${diffMin}m ago`;
  const hrs = Math.floor(diffMin / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

export function OpsOverviewPage() {
  const navigate = useNavigate();
  const { toast } = useToast();

  const [summary, setSummary] = useState<OverviewMetrics | null>(null);
  const [analytics, setAnalytics] = useState<AnalyticsSlice | null>(null);
  const [chartRange, setChartRange] = useState<'7d' | '30d'>('7d');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [lastUpdated, setLastUpdated] = useState(new Date().toLocaleTimeString());

  // Queue filters & pagination
  const [queueSearch, setQueueSearch] = useState('');
  const [queueStatus, setQueueStatus] = useState('all');
  const [queuePriority, setQueuePriority] = useState('all');
  const [queuePage, setQueuePage] = useState(1);
  const pageSize = 6;

  const loadAll = useCallback(async (range: '7d' | '30d') => {
    setLoading(true);
    setError(null);
    try {
      const [mRes, aRes] = await Promise.all([
        fetch('/api/metrics'),
        fetch(`/api/analytics?range=${range}&source=real`),
      ]);
      if (!mRes.ok) {
        setError('Unable to load operations overview metrics.');
        return;
      }
      const mJson = (await mRes.json()) as OverviewMetrics;
      setSummary(mJson);
      if (aRes.ok) {
        const aJson = (await aRes.json()) as AnalyticsSlice;
        setAnalytics(aJson);
      }
      setLastUpdated(new Date().toLocaleTimeString());
    } catch {
      setError('Network error loading operations command center.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll(chartRange);
  }, [loadAll, chartRange]);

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
      await loadAll(chartRange);
    } catch {
      toast({ title: 'TMS Sync Error', description: 'Network failure', variant: 'error' });
    } finally {
      setSyncing(false);
    }
  }

  async function handleTakeover(e: React.MouseEvent, id: string) {
    e.stopPropagation();
    try {
      const res = await fetch(`/api/conversations/${encodeURIComponent(id)}/takeover`, {
        method: 'POST',
      });
      if (res.ok) {
        toast({
          title: 'Takeover Activated',
          description: 'Conversation escalated to human operator.',
          variant: 'info',
        });
        await loadAll(chartRange);
      }
    } catch {
      toast({ title: 'Takeover failed', variant: 'error' });
    }
  }

  const filteredQueue = useMemo(() => {
    const q = queueSearch.trim().toLowerCase();
    const list = summary?.priority_queue ?? [];
    return list.filter((row) => {
      if (queueStatus !== 'all' && row.status !== queueStatus) return false;
      if (queuePriority !== 'all' && row.priority !== queuePriority) return false;
      if (q && !row.awb.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [summary?.priority_queue, queueSearch, queueStatus, queuePriority]);

  const totalQueuePages = Math.max(1, Math.ceil(filteredQueue.length / pageSize));
  const pagedQueue = filteredQueue.slice((queuePage - 1) * pageSize, queuePage * pageSize);

  const highPriorityCount = (summary?.priority_queue ?? []).filter(
    (r) => r.priority === 'high',
  ).length;
  const oldestWaiting = useMemo(() => {
    const list = summary?.priority_queue ?? [];
    if (list.length === 0) return '—';
    const oldest = list.reduce((min, cur) =>
      Date.parse(cur.updatedAt) < Date.parse(min.updatedAt) ? cur : min,
    );
    return formatRelative(oldest.updatedAt);
  }, [summary?.priority_queue]);

  const totalNdrs = analytics?.kpis.totalNdrs ?? summary?.total_shipments ?? 0;
  const rescuedCount = analytics?.kpis.rescued ?? summary?.resolved ?? 0;
  const recoveryRate = analytics?.kpis.recoveryRate ?? summary?.rescued_pct ?? 0;
  const pendingAction = (summary?.pending ?? 0) + (summary?.human_intervention ?? 0);

  return (
    <div className="flex flex-col gap-6">
      {/* A. Compact Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-graphite pb-4">
        <div className="flex flex-col gap-1">
          <div className="text-[11px] text-fog uppercase tracking-wide">
            Console / Overview
          </div>
          <h2 className="text-paper text-lg font-medium">Operations Command Center</h2>
          <p className="text-xs text-fog">
            Real-time NDR recovery queue, TMS health, and escalation telemetry · Last updated{' '}
            {lastUpdated}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => void loadAll(chartRange)}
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

      {error ? (
        <Card className="bg-carbon border border-coral-red rounded-md p-3 shadow-none ring-0">
          <CardContent className="p-0 flex items-center justify-between text-xs">
            <span className="text-coral-red">{error}</span>
            <Button
              variant="outline"
              size="sm"
              onClick={() => void loadAll(chartRange)}
              className="border-graphite text-mist"
            >
              Retry
            </Button>
          </CardContent>
        </Card>
      ) : null}

      {/* B. Compact 4-Metric KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          {
            label: 'Total NDRs',
            value: loading ? '—' : totalNdrs,
            desc: 'Unique failed deliveries tracked',
            icon: Package,
            accent: 'border-l-graphite',
          },
          {
            label: 'Successfully Rescued',
            value: loading ? '—' : rescuedCount,
            desc: 'Confirmed TMS write-backs',
            icon: CheckCircle2,
            accent: 'border-l-pulse-green',
          },
          {
            label: 'Recovery Rate',
            value: loading ? '—' : `${recoveryRate}%`,
            desc: 'Rescued / Total unique NDRs',
            icon: TrendingUp,
            accent: 'border-l-acid-lime',
          },
          {
            label: 'Pending Action',
            value: loading ? '—' : pendingAction,
            desc: 'Active + escalated threads',
            icon: AlertTriangle,
            accent: pendingAction > 0 ? 'border-l-coral-red' : 'border-l-graphite',
          },
        ].map((kpi) => {
          const Icon = kpi.icon;
          return (
            <Card
              key={kpi.label}
              className={`bg-carbon border border-graphite border-l-2 ${kpi.accent} rounded-md p-4 shadow-none ring-0`}
            >
              <CardContent className="p-0 flex flex-col gap-1">
                <div className="flex items-center justify-between">
                  <span className="text-xs text-fog uppercase tracking-wide">{kpi.label}</span>
                  <Icon className="size-3.5 text-ash" />
                </div>
                <span className="font-mono text-2xl text-paper">{kpi.value}</span>
                <span className="text-[11px] text-ash">{kpi.desc}</span>
              </CardContent>
            </Card>
          );
        })}
      </div>

      {/* C. Main Operations Workspace (67% Queue / 33% Operational Health) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Left: Priority Recovery Queue */}
        <Card className="lg:col-span-8 bg-carbon border border-graphite rounded-md p-5 shadow-none ring-0">
          <CardContent className="p-0 flex flex-col gap-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-medium text-paper">Priority Recovery Queue</h3>
                <Badge variant="secondary" className="bg-obsidian text-mist border border-graphite rounded-sm">
                  {filteredQueue.length}
                </Badge>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <Input
                  placeholder="Search AWB..."
                  value={queueSearch}
                  onChange={(e) => {
                    setQueueSearch(e.target.value);
                    setQueuePage(1);
                  }}
                  className="w-36 h-8 bg-void border-graphite text-xs text-mist rounded-md"
                />
                <Select
                  value={queueStatus}
                  onValueChange={(v) => {
                    setQueueStatus(v ?? 'all');
                    setQueuePage(1);
                  }}
                >
                  <SelectTrigger className="w-28 h-8 bg-void border-graphite text-xs text-mist rounded-md">
                    <SelectValue placeholder="Status" />
                  </SelectTrigger>
                  <SelectContent className="bg-carbon border-graphite text-mist">
                    <SelectItem value="all">all status</SelectItem>
                    <SelectItem value="escalated">escalated</SelectItem>
                    <SelectItem value="active">active</SelectItem>
                  </SelectContent>
                </Select>
                <Select
                  value={queuePriority}
                  onValueChange={(v) => {
                    setQueuePriority(v ?? 'all');
                    setQueuePage(1);
                  }}
                >
                  <SelectTrigger className="w-28 h-8 bg-void border-graphite text-xs text-mist rounded-md">
                    <SelectValue placeholder="Priority" />
                  </SelectTrigger>
                  <SelectContent className="bg-carbon border-graphite text-mist">
                    <SelectItem value="all">all priority</SelectItem>
                    <SelectItem value="high">high</SelectItem>
                    <SelectItem value="normal">normal</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            {loading ? (
              <div className="flex flex-col gap-2">
                {[0, 1, 2].map((i) => (
                  <div key={i} className="h-9 bg-obsidian rounded-sm" />
                ))}
              </div>
            ) : pagedQueue.length === 0 ? (
              <div className="py-10 text-center flex flex-col items-center gap-2">
                <CheckCircle2 className="size-6 text-pulse-green" />
                <p className="text-sm text-paper">Queue is clear</p>
                <p className="text-xs text-fog">
                  No open or escalated NDR conversations match the current filters.
                </p>
              </div>
            ) : (
              <>
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow className="border-b border-graphite hover:bg-transparent">
                        <TableHead className="py-2 px-3 text-xs text-fog uppercase">AWB</TableHead>
                        <TableHead className="py-2 px-3 text-xs text-fog uppercase">Reason</TableHead>
                        <TableHead className="py-2 px-3 text-xs text-fog uppercase">Customer</TableHead>
                        <TableHead className="py-2 px-3 text-xs text-fog uppercase">Status</TableHead>
                        <TableHead className="py-2 px-3 text-xs text-fog uppercase">Priority</TableHead>
                        <TableHead className="py-2 px-3 text-xs text-fog uppercase">Activity</TableHead>
                        <TableHead className="py-2 px-3 text-xs text-fog uppercase">Action</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {pagedQueue.map((row) => (
                        <TableRow
                          key={row.id}
                          onClick={() => navigate(`/app/shipments/${encodeURIComponent(row.awb)}`)}
                          className="border-b border-graphite hover:bg-obsidian cursor-pointer"
                        >
                          <TableCell className="py-2.5 px-3 font-mono text-xs text-paper">
                            {row.awb}
                          </TableCell>
                          <TableCell className="py-2.5 px-3 text-xs text-ash">{row.reason}</TableCell>
                          <TableCell className="py-2.5 px-3 text-xs text-mist">
                            {row.customer ?? '[NAME]'}
                          </TableCell>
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
                          <TableCell className="py-2.5 px-3 text-xs uppercase text-mist">
                            {row.priority}
                          </TableCell>
                          <TableCell className="py-2.5 px-3 text-xs text-fog">
                            {formatRelative(row.updatedAt)}
                          </TableCell>
                          <TableCell className="py-2.5 px-3">
                            <div className="flex items-center gap-1">
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  navigate(`/app/conversations/${row.id}`);
                                }}
                                className="h-7 px-2 text-xs text-mist hover:text-paper"
                              >
                                <MessageSquare className="size-3 mr-1" />
                                Open
                              </Button>
                              {row.status !== 'escalated' ? (
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  onClick={(e) => handleTakeover(e, row.id)}
                                  className="h-7 px-2 text-xs text-fog hover:text-coral-red"
                                >
                                  Takeover
                                </Button>
                              ) : null}
                            </div>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>

                {totalQueuePages > 1 ? (
                  <div className="flex items-center justify-between text-xs text-fog pt-1">
                    <span>
                      Page {queuePage} of {totalQueuePages}
                    </span>
                    <div className="flex items-center gap-2">
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={queuePage <= 1}
                        onClick={() => setQueuePage((p) => Math.max(1, p - 1))}
                        className="h-7 border-graphite text-mist"
                      >
                        Prev
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={queuePage >= totalQueuePages}
                        onClick={() => setQueuePage((p) => p + 1)}
                        className="h-7 border-graphite text-mist"
                      >
                        Next
                      </Button>
                    </div>
                  </div>
                ) : null}
              </>
            )}
          </CardContent>
        </Card>

        {/* Right: Operational Health (3 compact panels) */}
        <div className="lg:col-span-4 flex flex-col gap-3">
          {/* 1. TMS Integration */}
          <Card className="bg-carbon border border-graphite rounded-md p-4 shadow-none ring-0">
            <CardContent className="p-0 flex flex-col gap-2.5 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-medium text-paper flex items-center gap-1.5">
                  <Truck className="size-3.5 text-ash" />
                  TMS Integration
                </span>
                <Badge
                  variant="outline"
                  className={
                    summary?.tms_configured
                      ? 'text-pulse-green border-pulse-green rounded-sm'
                      : 'text-coral-red border-coral-red rounded-sm'
                  }
                >
                  {summary?.tms_configured ? 'Connected' : 'Disconnected'}
                </Badge>
              </div>
              <div className="flex justify-between text-fog">
                <span>Auth Status</span>
                <span className="text-mist">{summary?.tms_configured ? 'Authenticated' : 'Missing Key'}</span>
              </div>
              <div className="flex justify-between text-fog">
                <span>Last Sync</span>
                <span className="text-mist">
                  {summary?.tms_last_sync_at
                    ? `${summary.tms_last_sync_count} NDRs (${formatRelative(summary.tms_last_sync_at)})`
                    : 'Not synced in session'}
                </span>
              </div>
              {summary?.tms_last_sync_error ? (
                <div className="text-coral-red">Error: {summary.tms_last_sync_error}</div>
              ) : null}
            </CardContent>
          </Card>

          {/* 2. AI Recovery Agent */}
          <Card className="bg-carbon border border-graphite rounded-md p-4 shadow-none ring-0">
            <CardContent className="p-0 flex flex-col gap-2.5 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-medium text-paper flex items-center gap-1.5">
                  <Bot className="size-3.5 text-ash" />
                  AI Recovery Agent
                </span>
                <Badge variant="outline" className="text-pulse-green border-pulse-green rounded-sm">
                  Active
                </Badge>
              </div>
              <div className="flex justify-between text-fog">
                <span>Active Threads</span>
                <span className="font-mono text-paper">{summary?.pending ?? 0}</span>
              </div>
              <div className="flex justify-between text-fog">
                <span>Human Escalations</span>
                <span className="font-mono text-coral-red">{summary?.human_intervention ?? 0}</span>
              </div>
              <div className="flex justify-between text-fog">
                <span>Opted Out (STOP)</span>
                <span className="font-mono text-iris-violet">{summary?.opted_out ?? 0}</span>
              </div>
            </CardContent>
          </Card>

          {/* 3. Human Intervention */}
          <Card className="bg-carbon border border-graphite rounded-md p-4 shadow-none ring-0">
            <CardContent className="p-0 flex flex-col gap-2.5 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-medium text-paper flex items-center gap-1.5">
                  <ShieldAlert className="size-3.5 text-ash" />
                  Human Intervention
                </span>
                <Link to="/app/interventions" className="text-acid-lime hover:underline">
                  Open queue →
                </Link>
              </div>
              <div className="flex justify-between text-fog">
                <span>Pending Cases</span>
                <span className="font-mono text-paper">{summary?.priority_queue.length ?? 0}</span>
              </div>
              <div className="flex justify-between text-fog">
                <span>High-Priority Cases</span>
                <span className="font-mono text-coral-red">{highPriorityCount}</span>
              </div>
              <div className="flex justify-between text-fog">
                <span>Oldest Waiting</span>
                <span className="text-mist">{oldestWaiting}</span>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>

      {/* D. Recovery Intelligence Section */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card className="bg-carbon border border-graphite rounded-md p-5 shadow-none ring-0">
          <CardContent className="p-0 flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs text-fog uppercase tracking-wide flex items-center gap-1.5">
                <Activity className="size-3.5" />
                Recovery Performance
              </h3>
              <div className="flex items-center border border-graphite rounded-sm overflow-hidden bg-void">
                {(['7d', '30d'] as const).map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setChartRange(r)}
                    className={`px-2.5 py-1 text-[11px] ${
                      chartRange === r ? 'bg-obsidian text-paper' : 'text-fog hover:text-mist'
                    }`}
                  >
                    {r}
                  </button>
                ))}
              </div>
            </div>

            {(analytics?.timeSeries.length ?? 0) === 0 ? (
              <div className="h-52 flex items-center justify-center text-xs text-fog">
                No persisted recovery time-series data in this window.
              </div>
            ) : (
              <div className="h-52 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={analytics?.timeSeries ?? []}>
                    <XAxis dataKey="date" stroke="#8a8f98" fontSize={11} />
                    <YAxis stroke="#8a8f98" fontSize={11} allowDecimals={false} />
                    <Tooltip contentStyle={TOOLTIP_STYLE} />
                    <Legend />
                    <Line
                      type="monotone"
                      dataKey="totalNdrs"
                      name="NDRs Detected"
                      stroke="#d0d6e0"
                      strokeWidth={2}
                      dot={{ r: 3 }}
                    />
                    <Line
                      type="monotone"
                      dataKey="rescued"
                      name="Rescued"
                      stroke="#27a644"
                      strokeWidth={2}
                      dot={{ r: 3 }}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="bg-carbon border border-graphite rounded-md p-5 shadow-none ring-0">
          <CardContent className="p-0 flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs text-fog uppercase tracking-wide">
                NDR Reason Distribution
              </h3>
              <Link to="/app/analytics" className="text-[11px] text-mist hover:text-paper">
                Full analytics →
              </Link>
            </div>

            {(analytics?.total ?? 0) === 0 ? (
              <div className="h-52 flex items-center justify-center text-xs text-fog">
                No NDR reason breakdown available yet.
              </div>
            ) : (
              <div className="h-52 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={analytics?.reasons ?? []} layout="vertical">
                    <XAxis type="number" stroke="#8a8f98" fontSize={11} allowDecimals={false} />
                    <YAxis
                      type="category"
                      dataKey="name"
                      stroke="#8a8f98"
                      fontSize={11}
                      width={130}
                    />
                    <Tooltip contentStyle={TOOLTIP_STYLE} />
                    <Bar dataKey="value" name="Shipments" fill="#e4f222" radius={[0, 4, 4, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* E. Recent Activity Timeline */}
      <Card className="bg-carbon border border-graphite rounded-md p-5 shadow-none ring-0">
        <CardContent className="p-0 flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <h3 className="text-xs text-fog uppercase tracking-wide flex items-center gap-1.5">
              <Clock className="size-3.5" />
              Recent Activity Timeline
            </h3>
            <span className="text-[11px] text-ash">Persisted audit &amp; TMS events</span>
          </div>

          {!summary || summary.recent_activity.length === 0 ? (
            <p className="text-xs text-fog py-4">No persisted activity events recorded yet.</p>
          ) : (
            <div className="border-l border-graphite pl-4 flex flex-col gap-3">
              {summary.recent_activity.map((ev) => (
                <div
                  key={ev.id}
                  className="flex flex-wrap items-center justify-between gap-2 text-xs"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="w-2 h-2 rounded-full bg-pulse-green shrink-0" />
                    <Badge variant="outline" className="font-mono border-graphite text-paper rounded-sm">
                      {ev.action}
                    </Badge>
                    {ev.targetAwb ? (
                      <Link
                        to={`/app/shipments/${encodeURIComponent(ev.targetAwb)}`}
                        className="font-mono text-acid-lime hover:underline"
                      >
                        {ev.targetAwb}
                      </Link>
                    ) : null}
                    <span className="text-mist truncate">{ev.detail}</span>
                  </div>
                  <span className="text-fog shrink-0">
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
  );
}

export default OpsOverviewPage;
