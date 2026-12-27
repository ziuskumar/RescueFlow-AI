import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  BarChart3,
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
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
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

type RangeKey = '24h' | '7d' | '30d' | 'all';
type DataSource = 'real' | 'demo';

interface AnalyticsResponse {
  range: string;
  source?: DataSource;
  demoLoaded?: boolean;
  total: number;
  kpis: {
    totalNdrs: number;
    rescued: number;
    recoveryRate: number;
    active: number;
    awaitingResponse: number;
    escalated: number;
    rtoConfirmed: number;
    avgRecoveryTimeMin: number;
    responseRate: number;
    interventionRate: number;
  };
  timeSeries: Array<{ date: string; totalNdrs: number; rescued: number; failedOrRto: number }>;
  outcomes: Array<{ name: string; value: number }>;
  reasons: Array<{ name: string; value: number; pct: number }>;
  languages: Array<{ name: string; value: number }>;
  funnel: Array<{ stage: string; count: number; conversionPct: number }>;
  recoveryTimeBuckets: Array<{ bucket: string; count: number }>;
  auditLogs: Array<{
    id: string;
    actor: string;
    action: string;
    targetAwb?: string;
    detail: string;
    timestamp: string;
  }>;
}

const OUTCOME_COLORS: Record<string, string> = {
  Rescued: '#27a644',
  Active: '#e4f222',
  'Awaiting response': '#8a8f98',
  Escalated: '#eb5757',
  'RTO confirmed': '#d0d6e0',
  'Opted out': '#6366f1',
};

const RANGE_OPTIONS: Array<{ key: RangeKey; label: string }> = [
  { key: '24h', label: '24 hours' },
  { key: '7d', label: '7 days' },
  { key: '30d', label: '30 days' },
  { key: 'all', label: 'All time' },
];

const TOOLTIP_STYLE = {
  backgroundColor: '#0f1011',
  borderColor: '#23252a',
  color: '#d0d6e0',
  fontSize: '12px',
};

function ChartEmptyState({
  message,
  onSync,
  onStartTest,
  busy,
}: {
  message: string;
  onSync: () => void;
  onStartTest: () => void;
  busy: boolean;
}) {
  return (
    <div className="h-60 flex flex-col items-center justify-center text-center px-4 gap-3">
      <BarChart3 className="size-6 text-ash" />
      <p className="text-xs text-fog max-w-xs">{message}</p>
      <div className="flex items-center gap-2">
        <Button
          variant="outline"
          size="sm"
          disabled={busy}
          onClick={onSync}
          className="border-graphite text-mist text-xs h-7"
        >
          Sync NDRs
        </Button>
        <Button
          size="sm"
          disabled={busy}
          onClick={onStartTest}
          className="bg-acid-lime text-void hover:bg-acid-lime/90 text-xs h-7"
        >
          Start Test Recovery
        </Button>
      </div>
    </div>
  );
}

export function AnalyticsPage() {
  const navigate = useNavigate();
  const { toast } = useToast();
  const [range, setRange] = useState<RangeKey>('all');
  const [source, setSource] = useState<DataSource>('real');
  const [confirmReset, setConfirmReset] = useState(false);
  const [data, setData] = useState<AnalyticsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionBusy, setActionBusy] = useState(false);
  const [lastUpdated, setLastUpdated] = useState(new Date().toLocaleTimeString());

  const load = useCallback(async (selectedRange: RangeKey, selectedSource: DataSource) => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/analytics?range=${encodeURIComponent(selectedRange)}&source=${selectedSource}`,
      );
      if (!res.ok) {
        setError('Failed to load analytics data from server.');
        return;
      }
      const json = (await res.json()) as AnalyticsResponse;
      setData(json);
      setLastUpdated(new Date().toLocaleTimeString());
    } catch {
      setError('Network error loading analytics.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load(range, source);
  }, [load, range, source]);

  async function handleLoadDemo() {
    setActionBusy(true);
    try {
      const res = await fetch('/api/demo/load', { method: 'POST' });
      const json = (await res.json()) as { count?: number; alreadyLoaded?: boolean };
      if (res.ok) {
        setSource('demo');
        toast({
          title: json.alreadyLoaded ? 'Demo Data Already Loaded' : 'Demo Data Loaded',
          description: `Showing ${json.count ?? 72} sample NDR records (isolated from real TMS data).`,
          variant: 'success',
        });
        await load(range, 'demo');
      }
    } finally {
      setActionBusy(false);
    }
  }

  async function handleResetDemo() {
    setActionBusy(true);
    try {
      const res = await fetch('/api/demo/reset', { method: 'POST' });
      if (res.ok) {
        setConfirmReset(false);
        setSource('real');
        toast({
          title: 'Demo Data Reset',
          description: 'Sample records removed. Real TMS records were not touched.',
          variant: 'info',
        });
        await load(range, 'real');
      }
    } finally {
      setActionBusy(false);
    }
  }

  async function handleSyncNdrs() {
    setActionBusy(true);
    try {
      const res = await fetch('/api/shipments/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ page: 1, per_page: 20 }),
      });
      const json = (await res.json()) as { synced?: number; error?: string };
      if (!res.ok) {
        toast({ title: 'TMS Sync Failed', description: json.error, variant: 'error' });
        return;
      }
      toast({
        title: 'NDRs Synchronized',
        description: `Synced ${json.synced ?? 0} open NDRs from Dellivery TMS.`,
        variant: 'success',
      });
      await load(range, source);
    } catch {
      toast({ title: 'Sync Error', description: 'Could not reach server', variant: 'error' });
    } finally {
      setActionBusy(false);
    }
  }

  async function handleStartTestRecovery() {
    setActionBusy(true);
    try {
      const res = await fetch('/api/chat/test-ndr', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          reason_code: 'unreachable',
          language: 'hinglish',
          customer_name: 'Test Customer',
        }),
      });
      const json = (await res.json()) as { conversation_id?: string; awb?: string; error?: string };
      if (!res.ok || !json.conversation_id) {
        toast({
          title: 'Test NDR Failed',
          description: json.error ?? 'Failed to create sandbox NDR',
          variant: 'error',
        });
        return;
      }
      toast({
        title: 'Test Recovery Started',
        description: `Created sandbox NDR ${json.awb ?? ''}`,
        variant: 'success',
      });
      navigate(`/app/conversations/${json.conversation_id}`);
    } catch {
      toast({ title: 'Network Error', description: 'Could not start test recovery', variant: 'error' });
    } finally {
      setActionBusy(false);
    }
  }

  const total = data?.total ?? 0;
  const nonZeroOutcomes = (data?.outcomes ?? []).filter((o) => o.value > 0);
  const nonZeroTimeBuckets = (data?.recoveryTimeBuckets ?? []).some((b) => b.count > 0);

  const kpiCards = [
    {
      label: 'Total NDRs',
      value: data?.kpis.totalNdrs ?? 0,
      hint: 'Unique NDR shipments',
      icon: Package,
    },
    {
      label: 'Rescued Deliveries',
      value: data?.kpis.rescued ?? 0,
      hint: 'Confirmed TMS write-backs',
      icon: CheckCircle2,
    },
    {
      label: 'Recovery Rate',
      value: `${data?.kpis.recoveryRate ?? 0}%`,
      hint: 'Rescued / Total unique NDRs',
      icon: TrendingUp,
    },
    {
      label: 'Active Recoveries',
      value: data?.kpis.active ?? 0,
      hint: 'In-progress conversations',
      icon: Activity,
    },
    {
      label: 'Awaiting Response',
      value: data?.kpis.awaitingResponse ?? 0,
      hint: 'Contacted, pending reply',
      icon: MessageSquare,
    },
    {
      label: 'Escalated Cases',
      value: data?.kpis.escalated ?? 0,
      hint: 'Human operator takeover',
      icon: AlertTriangle,
    },
    {
      label: 'RTO Confirmed',
      value: data?.kpis.rtoConfirmed ?? 0,
      hint: 'Customer-confirmed returns',
      icon: ShieldAlert,
    },
    {
      label: 'Average Recovery Time',
      value: `${data?.kpis.avgRecoveryTimeMin ?? 0} min`,
      hint: 'Valid resolved timestamps',
      icon: Clock,
    },
  ];

  return (
    <div className="flex flex-col gap-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-graphite pb-4">
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-2">
            <h2 className="text-paper text-lg font-medium">Recovery Analytics</h2>
            {source === 'demo' ? (
              <Badge className="bg-iris-violet text-paper border border-iris-violet rounded-sm">
                DEMO DATA
              </Badge>
            ) : null}
          </div>
          <p className="text-xs text-fog">
            Metrics derived from {source === 'demo' ? 'isolated demo dataset' : 'persisted real TMS shipments & conversations'} ·
            Last refresh {lastUpdated}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Source Toggle */}
          <div className="flex items-center border border-graphite rounded-md overflow-hidden bg-carbon">
            <button
              type="button"
              onClick={() => setSource('real')}
              className={`px-3 py-1.5 text-xs ${
                source === 'real' ? 'bg-obsidian text-paper' : 'text-fog hover:text-mist'
              }`}
            >
              Real Data
            </button>
            <button
              type="button"
              onClick={() => setSource('demo')}
              className={`px-3 py-1.5 text-xs ${
                source === 'demo' ? 'bg-obsidian text-paper' : 'text-fog hover:text-mist'
              }`}
            >
              Demo Data
            </button>
          </div>

          <div className="flex items-center border border-graphite rounded-md overflow-hidden bg-carbon">
            {RANGE_OPTIONS.map((opt) => (
              <button
                key={opt.key}
                type="button"
                onClick={() => setRange(opt.key)}
                className={`px-3 py-1.5 text-xs ${
                  range === opt.key ? 'bg-obsidian text-paper' : 'text-fog hover:text-mist'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <Button
            variant="outline"
            size="sm"
            disabled={actionBusy}
            onClick={handleLoadDemo}
            className="border-graphite text-mist"
          >
            Load Demo Data
          </Button>

          {data?.demoLoaded || source === 'demo' ? (
            confirmReset ? (
              <div className="flex items-center gap-1.5">
                <Button
                  size="sm"
                  disabled={actionBusy}
                  onClick={handleResetDemo}
                  className="bg-coral-red text-paper hover:bg-coral-red/90 text-xs h-8"
                >
                  Confirm Reset
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setConfirmReset(false)}
                  className="text-fog text-xs h-8"
                >
                  Cancel
                </Button>
              </div>
            ) : (
              <Button
                variant="outline"
                size="sm"
                disabled={actionBusy}
                onClick={() => setConfirmReset(true)}
                className="border-coral-red/50 text-coral-red"
              >
                Reset Demo Data
              </Button>
            )
          ) : null}

          <Button
            variant="outline"
            size="sm"
            onClick={() => void load(range, source)}
            className="border-graphite text-mist"
          >
            <RefreshCw className="size-3.5 mr-1.5" />
            Refresh
          </Button>
          <Button
            size="sm"
            disabled={actionBusy}
            onClick={handleSyncNdrs}
            className="bg-acid-lime text-void hover:bg-acid-lime/90 rounded-md"
          >
            <Truck className="size-3.5 mr-1.5" />
            Sync NDRs
          </Button>
        </div>
      </div>

      {error ? (
        <Card className="bg-carbon border border-coral-red rounded-lg p-4 shadow-none ring-0">
          <CardContent className="p-0 flex items-center justify-between gap-4 text-xs">
            <span className="text-coral-red">{error}</span>
            <Button
              variant="outline"
              size="sm"
              onClick={() => void load(range, source)}
              className="border-graphite text-mist"
            >
              Retry
            </Button>
          </CardContent>
        </Card>
      ) : null}

      {/* 8 KPI Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {kpiCards.map((item) => {
          const Icon = item.icon;
          return (
            <Card
              key={item.label}
              className="bg-carbon border border-graphite rounded-lg p-4 shadow-none ring-0"
            >
              <CardContent className="p-0 flex flex-col gap-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs text-fog uppercase tracking-wide">{item.label}</span>
                  <Icon className="size-3.5 text-ash" />
                </div>
                {loading ? (
                  <div className="h-7 w-16 bg-obsidian rounded-sm" />
                ) : (
                  <span className="font-mono text-2xl text-paper">{item.value}</span>
                )}
                <span className="text-[11px] text-ash">{item.hint}</span>
              </CardContent>
            </Card>
          );
        })}
      </div>

      {/* Charts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Chart A: Recovery Performance Over Time (Prominent 8 cols) */}
        <Card className="lg:col-span-8 bg-carbon border border-graphite rounded-lg p-5 shadow-none ring-0">
          <CardContent className="p-0 flex flex-col gap-4">
            <div className="flex items-center justify-between">
              <h3 className="text-xs text-fog uppercase tracking-wide">
                Recovery Performance Over Time (IST)
              </h3>
              <span className="text-[11px] text-ash">Unique shipments per day</span>
            </div>
            {loading ? (
              <div className="h-60 bg-obsidian rounded-md" />
            ) : (data?.timeSeries.length ?? 0) === 0 ? (
              <ChartEmptyState
                message="Time-series trends will appear after syncing NDRs or running a test recovery."
                onSync={handleSyncNdrs}
                onStartTest={handleStartTestRecovery}
                busy={actionBusy}
              />
            ) : (
              <div className="h-60 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={data?.timeSeries ?? []}>
                    <XAxis dataKey="date" stroke="#8a8f98" fontSize={11} />
                    <YAxis stroke="#8a8f98" fontSize={11} allowDecimals={false} />
                    <Tooltip contentStyle={TOOLTIP_STYLE} />
                    <Legend />
                    <Line
                      type="monotone"
                      dataKey="totalNdrs"
                      name="Total NDRs"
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
                    <Line
                      type="monotone"
                      dataKey="failedOrRto"
                      name="Failed / RTO"
                      stroke="#eb5757"
                      strokeWidth={2}
                      dot={{ r: 3 }}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Chart B: Recovery Outcomes Donut (4 cols) */}
        <Card className="lg:col-span-4 bg-carbon border border-graphite rounded-lg p-5 shadow-none ring-0">
          <CardContent className="p-0 flex flex-col gap-4">
            <div className="flex items-center justify-between">
              <h3 className="text-xs text-fog uppercase tracking-wide">Recovery Outcomes</h3>
              <span className="text-[11px] text-ash">Click to inspect</span>
            </div>
            {loading ? (
              <div className="h-60 bg-obsidian rounded-md" />
            ) : nonZeroOutcomes.length === 0 ? (
              <ChartEmptyState
                message="Outcome distribution populates once NDR shipments are synced."
                onSync={handleSyncNdrs}
                onStartTest={handleStartTestRecovery}
                busy={actionBusy}
              />
            ) : (
              <div className="h-60 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={nonZeroOutcomes}
                      dataKey="value"
                      nameKey="name"
                      innerRadius={48}
                      outerRadius={76}
                      paddingAngle={2}
                      onClick={() => navigate('/app/conversations')}
                      className="cursor-pointer"
                    >
                      {nonZeroOutcomes.map((entry) => (
                        <Cell
                          key={entry.name}
                          fill={OUTCOME_COLORS[entry.name] ?? '#8a8f98'}
                        />
                      ))}
                    </Pie>
                    <Tooltip contentStyle={TOOLTIP_STYLE} />
                    <Legend />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Chart C: NDR Reason Breakdown (6 cols) */}
        <Card className="lg:col-span-6 bg-carbon border border-graphite rounded-lg p-5 shadow-none ring-0">
          <CardContent className="p-0 flex flex-col gap-4">
            <h3 className="text-xs text-fog uppercase tracking-wide">NDR Reason Breakdown</h3>
            {loading ? (
              <div className="h-60 bg-obsidian rounded-md" />
            ) : total === 0 ? (
              <ChartEmptyState
                message="Failure reason counts appear once NDRs are present."
                onSync={handleSyncNdrs}
                onStartTest={handleStartTestRecovery}
                busy={actionBusy}
              />
            ) : (
              <div className="h-60 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data?.reasons ?? []} layout="vertical">
                    <XAxis type="number" stroke="#8a8f98" fontSize={11} allowDecimals={false} />
                    <YAxis
                      type="category"
                      dataKey="name"
                      stroke="#8a8f98"
                      fontSize={11}
                      width={135}
                    />
                    <Tooltip contentStyle={TOOLTIP_STYLE} />
                    <Bar dataKey="value" name="Shipments" fill="#e4f222" radius={[0, 4, 4, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Chart D: Customer Language Distribution (6 cols) */}
        <Card className="lg:col-span-6 bg-carbon border border-graphite rounded-lg p-5 shadow-none ring-0">
          <CardContent className="p-0 flex flex-col gap-4">
            <div className="flex items-center justify-between">
              <h3 className="text-xs text-fog uppercase tracking-wide">
                Customer Language Distribution
              </h3>
              <span className="text-[11px] text-ash">
                Response: {data?.kpis.responseRate ?? 0}% · Escalation: {data?.kpis.interventionRate ?? 0}%
              </span>
            </div>
            {loading ? (
              <div className="h-60 bg-obsidian rounded-md" />
            ) : total === 0 ? (
              <ChartEmptyState
                message="Language distribution appears after customer outreach."
                onSync={handleSyncNdrs}
                onStartTest={handleStartTestRecovery}
                busy={actionBusy}
              />
            ) : (
              <div className="h-60 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data?.languages ?? []} layout="vertical">
                    <XAxis type="number" stroke="#8a8f98" fontSize={11} allowDecimals={false} />
                    <YAxis
                      type="category"
                      dataKey="name"
                      stroke="#8a8f98"
                      fontSize={11}
                      width={80}
                    />
                    <Tooltip contentStyle={TOOLTIP_STYLE} />
                    <Bar dataKey="value" name="Shipments" fill="#6366f1" radius={[0, 4, 4, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Chart E: Recovery Funnel (6 cols) */}
        <Card className="lg:col-span-6 bg-carbon border border-graphite rounded-lg p-5 shadow-none ring-0">
          <CardContent className="p-0 flex flex-col gap-4">
            <div className="flex items-center justify-between">
              <h3 className="text-xs text-fog uppercase tracking-wide">Recovery Funnel</h3>
              <span className="text-[11px] text-ash">Stage count / Total unique NDRs</span>
            </div>
            {loading ? (
              <div className="h-60 bg-obsidian rounded-md" />
            ) : total === 0 ? (
              <ChartEmptyState
                message="Funnel conversion stages populate as NDRs move from detection to TMS write-back."
                onSync={handleSyncNdrs}
                onStartTest={handleStartTestRecovery}
                busy={actionBusy}
              />
            ) : (
              <div className="h-60 flex flex-col justify-center gap-3">
                {(data?.funnel ?? []).map((step) => (
                  <div key={step.stage} className="flex flex-col gap-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-mist">{step.stage}</span>
                      <span className="font-mono text-paper">
                        {step.count} ({step.conversionPct}%)
                      </span>
                    </div>
                    <div className="h-2 w-full bg-obsidian rounded-full overflow-hidden">
                      <div
                        className="h-full bg-pulse-green rounded-full"
                        style={{ width: `${Math.max(2, step.conversionPct)}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Chart F: Recovery Time Distribution (6 cols) */}
        <Card className="lg:col-span-6 bg-carbon border border-graphite rounded-lg p-5 shadow-none ring-0">
          <CardContent className="p-0 flex flex-col gap-4">
            <div className="flex items-center justify-between">
              <h3 className="text-xs text-fog uppercase tracking-wide">
                Recovery Time Distribution
              </h3>
              <span className="text-[11px] text-ash">Resolved timestamp − Created timestamp</span>
            </div>
            {loading ? (
              <div className="h-60 bg-obsidian rounded-md" />
            ) : !nonZeroTimeBuckets ? (
              <ChartEmptyState
                message="Time buckets populate once at least one recovery reaches DONE."
                onSync={handleSyncNdrs}
                onStartTest={handleStartTestRecovery}
                busy={actionBusy}
              />
            ) : (
              <div className="h-60 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data?.recoveryTimeBuckets ?? []}>
                    <XAxis dataKey="bucket" stroke="#8a8f98" fontSize={11} />
                    <YAxis stroke="#8a8f98" fontSize={11} allowDecimals={false} />
                    <Tooltip contentStyle={TOOLTIP_STYLE} />
                    <Bar dataKey="count" name="Resolved Shipments" fill="#27a644" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Audit Trail Table */}
      <Card className="bg-carbon border border-graphite rounded-lg p-5 shadow-none ring-0">
        <CardContent className="p-0 flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <h3 className="text-xs text-fog uppercase tracking-wide">Audit Trail</h3>
            <Badge variant="outline" className="border-graphite text-fog rounded-sm">
              {data?.auditLogs.length ?? 0} recent events
            </Badge>
          </div>
          {!data || data.auditLogs.length === 0 ? (
            <p className="text-xs text-fog py-4">No audit events recorded yet.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow className="border-b border-graphite hover:bg-transparent">
                  <TableHead className="py-2 px-3 text-xs text-fog uppercase">Timestamp</TableHead>
                  <TableHead className="py-2 px-3 text-xs text-fog uppercase">Actor</TableHead>
                  <TableHead className="py-2 px-3 text-xs text-fog uppercase">Action</TableHead>
                  <TableHead className="py-2 px-3 text-xs text-fog uppercase">AWB</TableHead>
                  <TableHead className="py-2 px-3 text-xs text-fog uppercase">Result</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.auditLogs.map((log) => (
                  <TableRow key={log.id} className="border-b border-graphite hover:bg-obsidian/50">
                    <TableCell className="py-2 px-3 text-xs text-fog">
                      {new Date(log.timestamp).toLocaleString()}
                    </TableCell>
                    <TableCell className="py-2 px-3 text-xs text-mist">{log.actor}</TableCell>
                    <TableCell className="py-2 px-3 font-mono text-xs text-paper">
                      {log.action}
                    </TableCell>
                    <TableCell className="py-2 px-3 font-mono text-xs text-ash">
                      {log.targetAwb ?? '—'}
                    </TableCell>
                    <TableCell className="py-2 px-3 text-xs text-mist">{log.detail}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

export default AnalyticsPage;
