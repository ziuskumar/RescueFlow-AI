import { useEffect, useState } from 'react';
import { Card, CardContent } from '@/components/ui/card';

export interface MetricsData {
  total: number;
  contacted: number;
  resolved: number;
  rescued_pct: number;
  avg_resolution_time_min: number;
}

interface MetricCardDef {
  label: string;
  value: string;
  delta: string;
  emphasize?: boolean;
}

export function Metrics() {
  const [metrics, setMetrics] = useState<MetricsData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const res = await fetch('/api/metrics');
        if (!res.ok) return;
        const json = (await res.json()) as MetricsData;
        if (!cancelled) setMetrics(json);
      } catch {
        // Keep fallback values on error
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  const contacted = metrics?.contacted ?? 0;
  const resolved = metrics?.resolved ?? 0;
  const rescuedPct = metrics?.rescued_pct ?? 0;
  const avgTimeMin = metrics?.avg_resolution_time_min ?? 0;
  const isLowRescueRate = !loading && metrics !== null && rescuedPct < 50;

  const cards: MetricCardDef[] = [
    {
      label: 'Total Contacted',
      value: loading ? '—' : String(contacted),
      delta: '↑ 12% vs last week',
    },
    {
      label: 'Resolved',
      value: loading ? '—' : String(resolved),
      delta: '↑ 8% vs last week',
    },
    {
      label: 'Rescue Rate',
      value: loading ? '—' : `${rescuedPct}%`,
      delta: isLowRescueRate ? 'Below 50% target' : '↑ 4% vs last week',
      emphasize: isLowRescueRate,
    },
    {
      label: 'Avg Time to Resolve',
      value: loading ? '—' : `${avgTimeMin} min`,
      delta: '↓ 0.6 min vs last week',
    },
  ];

  return (
    <div className="flex flex-col gap-6">
      <h2 className="text-mist text-lg font-medium">Metrics</h2>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        {cards.map((card) => (
          <Card
            key={card.label}
            data-testid={`metric-card-${card.label.toLowerCase().replace(/\s+/g, '-')}`}
            className={
              card.emphasize
                ? 'bg-blush-peach text-sienna-brown rounded-xl p-6 shadow-none border-0 ring-0'
                : 'bg-mist-gray text-ink-black rounded-xl p-6 shadow-none border-0 ring-0'
            }
          >
            <CardContent className="p-0 flex flex-col gap-2">
              <span
                className={
                  card.emphasize
                    ? 'text-sienna-brown text-xs uppercase tracking-wide'
                    : 'text-slate-gray text-xs uppercase tracking-wide'
                }
              >
                {card.label}
              </span>
              <span
                className={
                  card.emphasize
                    ? 'font-serif text-3xl font-normal text-sienna-brown'
                    : 'font-serif text-3xl font-normal text-ink-black'
                }
              >
                {card.value}
              </span>
              <span
                className={
                  card.emphasize
                    ? 'text-sienna-brown text-xs'
                    : 'text-slate-gray text-xs'
                }
              >
                {card.delta}
              </span>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}

export default Metrics;
