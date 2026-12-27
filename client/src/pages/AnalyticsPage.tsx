import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Bar,
  BarChart,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { BarChart3, RefreshCw } from 'lucide-react';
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

type RangeKey = '24h' | '7d' | '30d' | 'all';

interface AnalyticsResponse {
  range: string;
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
  timeSeries: Array<{ date: string; received: number; rescued: number; unsuccessful: number }>;
  outcomes: Array<{ name: string; value: number }>;
  reasons: Array<{ name: string; value: number; pct: number }>;
  languages: Array<{ name: string; value: number }>;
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
  rescued: '#27a644',
  active: '#e4f222',
  awaiting_response: '#8a8f98',
  escalated: '#eb5757',
  opted_out: '#6366f1',
  rto_confirmed: '#d0d6e0',
};

const RANGE_OPTIONS: Array<{ key: RangeKey; label: string }> = [
  { key: '24h', label: '24 hours' },
  { key: '7d', label: '7 days' },
  { key: '30d', label: '30 days' },
  { key: 'all', label: 'All time' },
];

export function AnalyticsPage() {
  const [range, setRange] = useState<RangeKey>('all');
  const [data, setData] = useState<AnalyticsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [lastUpdated, setLastUpdated] = useState(new Date().toLocaleTimeString());

  const load = useCallback(async (selectedRange: RangeKey) => {
    setLoading(true);
    try {
      const res = await fetch(`/api/analytics?range=${encodeURIComponent(selectedRange)}`);
      if (res.ok) {
        const json = (await res.json()) as AnalyticsResponse;
        setData(json);
        setLastUpdated(new Date().toLocaleTimeString());
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load(range);
  }, [load, range]);

  const total = data?.total ?? 0;

  return (
    <div className="flex flex-col gap-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-graphite pb-4">
        <div>
          <h2 className="text-paper text-lg font-medium">Recovery Analytics</h2>
          <p className="text-xs text-fog">
            Unique shipment aggregations · Formula: Rescued unique NDRs / Total unique NDRs × 100 · Updated {lastUpdated}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center border border-graphite rounded-md overflow-hidden bg-carbon">
            {RANGE_OPTIONS.map((opt) => (
              <button
                key={opt.key}
                type="button"
                onClick={() => setRange(opt.key)}
                className={`px-3 py-1.5 text-xs ${
                  range === opt.key
                    ? 'bg-obsidian text-paper'
                    : 'text-fog hover:text-mist'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() => void load(range)}
            className="border-graphite text-mist"
          >
            <RefreshCw className="size-3.5 mr-1.5" />
            Refresh
          </Button>
        </div>
      </div>

      {/* Small sample size notice */}
      {total > 0 && total <= 2 ? (
        <div className="border border-graphite bg-carbon rounded-md px-4 py-2.5 text-xs text-fog flex items-center justify-between">
          <span>
            Sample size is small ({total} unique shipment{total === 1 ? '' : 's'} in range). Metrics reflect exact recorded activity.
          </span>
          <Link to="/chat" className="text-acid-lime hover:underline">
            Run another test NDR →
          </Link>
        </div>
      ) : null}

      {/* KPI Grid */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {[
          { label: 'Total NDRs', value: data?.kpis.totalNdrs ?? 0 },
          { label: 'Rescued', value: data?.kpis.rescued ?? 0 },
          { label: 'Recovery Rate', value: `${data?.kpis.recoveryRate ?? 0}%` },
          { label: 'Active Recoveries', value: data?.kpis.active ?? 0 },
          { label: 'Awaiting Response', value: data?.kpis.awaitingResponse ?? 0 },
          { label: 'Escalated', value: data?.kpis.escalated ?? 0 },
          { label: 'RTO Confirmed', value: data?.kpis.rtoConfirmed ?? 0 },
          { label: 'Avg Recovery Time', value: `${data?.kpis.avgRecoveryTimeMin ?? 0} min` },
        ].map((item) => (
          <Card key={item.label} className="bg-carbon border border-graphite rounded-lg p-4 shadow-none ring-0">
            <CardContent className="p-0 flex flex-col gap-1">
              <span className="text-xs text-fog uppercase tracking-wide">{item.label}</span>
              <span className="font-mono text-xl text-paper">
                {loading ? '—' : item.value}
              </span>
            </CardContent>
          </Card>
        ))}
      </div>

      {total === 0 ? (
        <Card className="bg-carbon border border-graphite rounded-lg p-12 shadow-none ring-0">
          <CardContent className="p-0 text-center flex flex-col items-center gap-3 max-w-md mx-auto">
            <BarChart3 className="size-8 text-ash" />
            <h3 className="text-sm font-medium text-paper">No recovery data in this reporting period</h3>
            <p className="text-xs text-fog">
              Charts are populated only from real persisted NDR conversations. Sync NDRs or run a test recovery in Customer Chat.
            </p>
            <div className="flex items-center gap-3 pt-2">
              <Link to="/app/shipments">
                <Button variant="outline" size="sm" className="border-graphite text-mist">
                  Sync NDRs
                </Button>
              </Link>
              <Link to="/chat">
                <Button size="sm" className="bg-acid-lime text-void rounded-md">
                  Start Test Recovery
                </Button>
              </Link>
            </div>
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Time Series */}
          <Card className="bg-carbon border border-graphite rounded-lg p-5 shadow-none ring-0">
            <CardContent className="p-0 flex flex-col gap-4">
              <h3 className="text-xs text-fog uppercase tracking-wide">Recovery Performance (IST)</h3>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data?.timeSeries ?? []}>
                    <XAxis dataKey="date" stroke="#8a8f98" fontSize={11} />
                    <YAxis stroke="#8a8f98" fontSize={11} allowDecimals={false} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#0f1011',
                        borderColor: '#23252a',
                        color: '#d0d6e0',
                      }}
                    />
                    <Legend />
                    <Bar dataKey="received" name="NDRs Received" fill="#d0d6e0" radius={[3, 3, 0, 0]} />
                    <Bar dataKey="rescued" name="Rescued" fill="#27a644" radius={[3, 3, 0, 0]} />
                    <Bar dataKey="unsuccessful" name="Unsuccessful" fill="#eb5757" radius={[3, 3, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </CardContent>
          </Card>

          {/* Outcome Distribution Donut */}
          <Card className="bg-carbon border border-graphite rounded-lg p-5 shadow-none ring-0">
            <CardContent className="p-0 flex flex-col gap-4">
              <h3 className="text-xs text-fog uppercase tracking-wide">Outcome Distribution</h3>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={(data?.outcomes ?? []).filter((o) => o.value > 0)}
                      dataKey="value"
                      nameKey="name"
                      innerRadius={55}
                      outerRadius={85}
                      paddingAngle={2}
                    >
                      {(data?.outcomes ?? [])
                        .filter((o) => o.value > 0)
                        .map((entry) => (
                          <Cell
                            key={entry.name}
                            fill={OUTCOME_COLORS[entry.name] ?? '#8a8f98'}
                          />
                        ))}
                    </Pie>
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#0f1011',
                        borderColor: '#23252a',
                        color: '#d0d6e0',
                      }}
                    />
                    <Legend />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            </CardContent>
          </Card>

          {/* NDR Reason Analysis */}
          <Card className="bg-carbon border border-graphite rounded-lg p-5 shadow-none ring-0">
            <CardContent className="p-0 flex flex-col gap-4">
              <h3 className="text-xs text-fog uppercase tracking-wide">NDR Reason Breakdown</h3>
              <div className="h-56 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data?.reasons ?? []} layout="vertical">
                    <XAxis type="number" stroke="#8a8f98" fontSize={11} allowDecimals={false} />
                    <YAxis type="category" dataKey="name" stroke="#8a8f98" fontSize={11} width={110} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#0f1011',
                        borderColor: '#23252a',
                        color: '#d0d6e0',
                      }}
                    />
                    <Bar dataKey="value" name="Shipments" fill="#e4f222" radius={[0, 4, 4, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </CardContent>
          </Card>

          {/* Language Distribution & Operational Performance */}
          <Card className="bg-carbon border border-graphite rounded-lg p-5 shadow-none ring-0">
            <CardContent className="p-0 flex flex-col gap-4">
              <div className="flex items-center justify-between">
                <h3 className="text-xs text-fog uppercase tracking-wide">Language Distribution</h3>
                <span className="text-xs text-ash">
                  Response rate: {data?.kpis.responseRate ?? 0}% · Intervention: {data?.kpis.interventionRate ?? 0}%
                </span>
              </div>
              <div className="h-56 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data?.languages ?? []}>
                    <XAxis dataKey="name" stroke="#8a8f98" fontSize={11} />
                    <YAxis stroke="#8a8f98" fontSize={11} allowDecimals={false} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#0f1011',
                        borderColor: '#23252a',
                        color: '#d0d6e0',
                      }}
                    />
                    <Bar dataKey="value" name="Conversations" fill="#6366f1" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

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
                    <TableCell className="py-2 px-3 font-mono text-xs text-paper">{log.action}</TableCell>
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
