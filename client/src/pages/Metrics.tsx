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
  subtitle: string;
  emphasize?: boolean;
}

export function Metrics({ refreshKey = 0 }: { refreshKey?: number }) {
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
  }, [refreshKey]);

  const contacted = metrics?.contacted ?? 0;
  const resolved = metrics?.resolved ?? 0;
  const rescuedPct = metrics?.rescued_pct ?? 0;
  const avgTimeMin = metrics?.avg_resolution_time_min ?? 0;
  const isLowRescueRate = !loading && metrics !== null && metrics.total > 0 && rescuedPct < 50;

  const cards: MetricCardDef[] = [
    {
      label: 'Total Contacted',
      value: loading ? '—' : String(contacted),
      subtitle: 'Outreach initiated via WhatsApp',
    },
    {
      label: 'Resolved',
      value: loading ? '—' : String(resolved),
      subtitle: 'Confirmed TMS write-backs',
    },
    {
      label: 'Rescue Rate',
      value: loading ? '—' : `${rescuedPct}%`,
      subtitle: isLowRescueRate ? 'Below 50% target' : 'Rescued / Total NDRs',
      emphasize: isLowRescueRate,
    },
    {
      label: 'Avg Time to Resolve',
      value: loading ? '—' : `${avgTimeMin} min`,
      subtitle: 'Mean resolution duration',
    },
  ];

  return (
    <div className="flex flex-col gap-4">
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
                  card.emphasize ? 'text-sienna-brown text-xs' : 'text-slate-gray text-xs'
                }
              >
                {card.subtitle}
              </span>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}

export default Metrics;
