import { useEffect, useState } from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  Cell,
} from 'recharts';
import { Card, CardContent } from '@/components/ui/card';

interface AnalyticsResponse {
  total: number;
  outcomes: Array<{ name: string; value: number }>;
  languages: Array<{ name: string; value: number }>;
  auditLogs: Array<{ id: string; actor: string; action: string; detail: string; timestamp: string }>;
}

const OUTCOME_COLORS: Record<string, string> = {
  resolved: '#27a644',
  active: '#e4f222',
  escalated: '#eb5757',
  opted_out: '#6366f1',
};

export function AnalyticsPage() {
  const [data, setData] = useState<AnalyticsResponse | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const res = await fetch('/api/analytics');
        if (res.ok) {
          const json = (await res.json()) as AnalyticsResponse;
          if (!cancelled) setData(json);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  if (loading) return <div className="text-sm text-fog">Loading analytics...</div>;

  return (
    <div className="flex flex-col gap-6">
      <h2 className="text-mist text-lg font-medium">Recovery Analytics</h2>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card className="bg-carbon border border-graphite rounded-lg p-5 shadow-none ring-0">
          <CardContent className="p-0 flex flex-col gap-4">
            <h3 className="text-xs text-fog uppercase tracking-wide">Recovery Outcomes</h3>
            {!data || data.total === 0 ? (
              <p className="text-sm text-fog py-12 text-center">
                No conversation data yet. Outcomes will appear once NDRs are processed.
              </p>
            ) : (
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.outcomes}>
                    <XAxis dataKey="name" stroke="#8a8f98" fontSize={12} />
                    <YAxis stroke="#8a8f98" fontSize={12} allowDecimals={false} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#0f1011',
                        borderColor: '#23252a',
                        color: '#d0d6e0',
                      }}
                    />
                    <Bar dataKey="value" radius={[4, 4, 0, 0]}>
                      {data.outcomes.map((entry) => (
                        <Cell
                          key={entry.name}
                          fill={OUTCOME_COLORS[entry.name] ?? '#d0d6e0'}
                        />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="bg-carbon border border-graphite rounded-lg p-5 shadow-none ring-0">
          <CardContent className="p-0 flex flex-col gap-4">
            <h3 className="text-xs text-fog uppercase tracking-wide">Language Distribution</h3>
            {!data || data.total === 0 ? (
              <p className="text-sm text-fog py-12 text-center">
                No language metrics recorded yet.
              </p>
            ) : (
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.languages}>
                    <XAxis dataKey="name" stroke="#8a8f98" fontSize={12} />
                    <YAxis stroke="#8a8f98" fontSize={12} allowDecimals={false} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#0f1011',
                        borderColor: '#23252a',
                        color: '#d0d6e0',
                      }}
                    />
                    <Bar dataKey="value" fill="#d0d6e0" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <Card className="bg-carbon border border-graphite rounded-lg p-5 shadow-none ring-0">
        <CardContent className="p-0 flex flex-col gap-3">
          <h3 className="text-xs text-fog uppercase tracking-wide">Audit Trail</h3>
          {!data || data.auditLogs.length === 0 ? (
            <p className="text-xs text-fog">No audit events yet.</p>
          ) : (
            <div className="flex flex-col divide-y divide-graphite text-xs">
              {data.auditLogs.map((log) => (
                <div key={log.id} className="py-2 flex items-center justify-between gap-4">
                  <div className="flex items-center gap-3">
                    <span className="font-mono text-paper">{log.action}</span>
                    <span className="text-mist">{log.detail}</span>
                  </div>
                  <span className="text-fog">
                    {log.actor} · {new Date(log.timestamp).toLocaleTimeString()}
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

export default AnalyticsPage;
