import { useEffect, useState } from 'react';
import { Shield, Sliders, Truck, Users } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { useToast } from '@/components/ui/toast';
import { authFetch, useAuth } from '@/lib/auth';

type SettingsTab = 'policies' | 'users' | 'tms' | 'audit';

interface SettingsPayload {
  policies: {
    maxReminders: number;
    maxDaysAhead: number;
    blockSundays: boolean;
    autoEscalateOnAbuse: boolean;
    blockedWords: string[];
    notificationsEnabled: boolean;
  };
  users: Array<{ id: string; email: string; name: string; role: string }>;
  tms: {
    baseUrl: string;
    configured: boolean;
    rateLimitPerMinute: number;
    lastSyncAt?: string | null;
    lastSyncCount?: number;
    lastSyncError?: string | null;
  };
  gemini: { model: string; configured: boolean };
}

interface AuditItem {
  id: string;
  actor: string;
  action: string;
  targetAwb?: string;
  detail: string;
  timestamp: string;
}

export function SettingsPage() {
  const { user } = useAuth();
  const { toast } = useToast();
  const [tab, setTab] = useState<SettingsTab>('policies');
  const [data, setData] = useState<SettingsPayload | null>(null);
  const [auditLogs, setAuditLogs] = useState<AuditItem[]>([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      const [sRes, aRes] = await Promise.all([
        authFetch('/api/settings'),
        fetch('/api/audit-logs'),
      ]);
      if (sRes.ok) {
        const json = (await sRes.json()) as SettingsPayload;
        if (!cancelled) setData(json);
      }
      if (aRes.ok) {
        const aJson = (await aRes.json()) as { logs?: AuditItem[] };
        if (!cancelled) setAuditLogs(aJson.logs ?? []);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  async function handleSave() {
    if (!data) return;
    setSaving(true);
    try {
      const res = await authFetch('/api/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data.policies),
      });
      if (res.ok) {
        toast({
          title: 'Policies Saved',
          description: 'AI recovery policies updated in backend.',
          variant: 'success',
        });
      } else {
        toast({ title: 'Failed to save policies', variant: 'error' });
      }
    } finally {
      setSaving(false);
    }
  }

  if (!data) {
    return <div className="text-sm text-fog">Loading settings...</div>;
  }

  const tabs: Array<{ id: SettingsTab; label: string; icon: typeof Sliders }> = [
    { id: 'policies', label: 'Recovery Policies', icon: Sliders },
    { id: 'users', label: 'Users & Access', icon: Users },
    { id: 'tms', label: 'TMS & AI Integration', icon: Truck },
    { id: 'audit', label: 'Audit & Security', icon: Shield },
  ];

  return (
    <div className="flex flex-col gap-6 max-w-5xl">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-graphite pb-4">
        <div>
          <h2 className="text-paper text-lg font-medium">Settings</h2>
          <p className="text-xs text-fog">
            Signed in as {user?.email} ({user?.role}) · Timezone: Asia/Kolkata (IST)
          </p>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-graphite pb-3">
        {tabs.map((t) => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-md text-xs border ${
                active
                  ? 'bg-obsidian border-acid-lime text-paper'
                  : 'bg-carbon border-graphite text-fog hover:text-mist'
              }`}
            >
              <Icon className="size-3.5" />
              {t.label}
            </button>
          );
        })}
      </div>

      {tab === 'policies' ? (
        <Card className="bg-carbon border border-graphite rounded-lg p-6 shadow-none ring-0">
          <CardContent className="p-0 flex flex-col gap-5">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
              <div className="flex flex-col gap-1.5">
                <span className="text-xs text-fog uppercase tracking-wide">Max Reminders</span>
                <Input
                  type="number"
                  value={data.policies.maxReminders}
                  onChange={(e) =>
                    setData({
                      ...data,
                      policies: { ...data.policies, maxReminders: Number(e.target.value) || 1 },
                    })
                  }
                  className="bg-void border-graphite text-mist rounded-md"
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <span className="text-xs text-fog uppercase tracking-wide">Max Days Ahead (IST)</span>
                <Input
                  type="number"
                  value={data.policies.maxDaysAhead}
                  onChange={(e) =>
                    setData({
                      ...data,
                      policies: { ...data.policies, maxDaysAhead: Number(e.target.value) || 3 },
                    })
                  }
                  className="bg-void border-graphite text-mist rounded-md"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
              <button
                type="button"
                onClick={() =>
                  setData({
                    ...data,
                    policies: { ...data.policies, blockSundays: !data.policies.blockSundays },
                  })
                }
                className="p-3 bg-void border border-graphite rounded-md flex items-center justify-between text-left"
              >
                <span className="text-mist">Block Sunday Scheduling</span>
                <Badge
                  variant="outline"
                  className={
                    data.policies.blockSundays
                      ? 'text-pulse-green border-pulse-green rounded-sm'
                      : 'text-ash border-graphite rounded-sm'
                  }
                >
                  {data.policies.blockSundays ? 'ON' : 'OFF'}
                </Badge>
              </button>

              <button
                type="button"
                onClick={() =>
                  setData({
                    ...data,
                    policies: {
                      ...data.policies,
                      autoEscalateOnAbuse: !data.policies.autoEscalateOnAbuse,
                    },
                  })
                }
                className="p-3 bg-void border border-graphite rounded-md flex items-center justify-between text-left"
              >
                <span className="text-mist">Auto-Escalate Abuse</span>
                <Badge
                  variant="outline"
                  className={
                    data.policies.autoEscalateOnAbuse
                      ? 'text-pulse-green border-pulse-green rounded-sm'
                      : 'text-ash border-graphite rounded-sm'
                  }
                >
                  {data.policies.autoEscalateOnAbuse ? 'ON' : 'OFF'}
                </Badge>
              </button>

              <button
                type="button"
                onClick={() =>
                  setData({
                    ...data,
                    policies: {
                      ...data.policies,
                      notificationsEnabled: !data.policies.notificationsEnabled,
                    },
                  })
                }
                className="p-3 bg-void border border-graphite rounded-md flex items-center justify-between text-left"
              >
                <span className="text-mist">Operator Alerts</span>
                <Badge
                  variant="outline"
                  className={
                    data.policies.notificationsEnabled
                      ? 'text-pulse-green border-pulse-green rounded-sm'
                      : 'text-ash border-graphite rounded-sm'
                  }
                >
                  {data.policies.notificationsEnabled ? 'ON' : 'OFF'}
                </Badge>
              </button>
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-graphite">
              <span className="text-xs text-fog">
                Blocked words enforced in code: {data.policies.blockedWords.join(', ')} · Supported languages: en, hi, hinglish, ta
              </span>
              <Button
                onClick={handleSave}
                disabled={saving}
                className="bg-acid-lime text-void hover:bg-acid-lime/90 rounded-md"
              >
                {saving ? 'Saving...' : 'Save Policies'}
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : null}

      {tab === 'users' ? (
        <Card className="bg-carbon border border-graphite rounded-lg p-6 shadow-none ring-0">
          <CardContent className="p-0 flex flex-col gap-3">
            <h3 className="text-xs text-fog uppercase tracking-wide">Authorized Operators</h3>
            <div className="divide-y divide-graphite">
              {data.users.map((u) => (
                <div key={u.id} className="py-3 flex items-center justify-between text-sm">
                  <div>
                    <div className="text-paper">{u.name}</div>
                    <div className="text-xs text-fog">{u.email}</div>
                  </div>
                  <Badge variant="outline" className="text-mist border-graphite rounded-sm uppercase">
                    {u.role}
                  </Badge>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      ) : null}

      {tab === 'tms' ? (
        <Card className="bg-carbon border border-graphite rounded-lg p-6 shadow-none ring-0">
          <CardContent className="p-0 flex flex-col gap-3 text-xs">
            <div className="flex justify-between py-2 border-b border-graphite">
              <span className="text-fog">TMS Base URL</span>
              <span className="font-mono text-mist">{data.tms.baseUrl || 'Not configured'}</span>
            </div>
            <div className="flex justify-between py-2 border-b border-graphite">
              <span className="text-fog">TMS API Key</span>
              <Badge
                variant="outline"
                className={
                  data.tms.configured
                    ? 'text-pulse-green border-pulse-green rounded-sm'
                    : 'text-coral-red border-coral-red rounded-sm'
                }
              >
                {data.tms.configured ? 'Configured (masked)' : 'Missing'}
              </Badge>
            </div>
            <div className="flex justify-between py-2 border-b border-graphite">
              <span className="text-fog">Rate Limit</span>
              <span className="text-mist">{data.tms.rateLimitPerMinute} req/min (shared bucket)</span>
            </div>
            <div className="flex justify-between py-2 border-b border-graphite">
              <span className="text-fog">Last Sync</span>
              <span className="text-mist">
                {data.tms.lastSyncAt
                  ? `${data.tms.lastSyncCount ?? 0} NDRs at ${new Date(data.tms.lastSyncAt).toLocaleTimeString()}`
                  : 'Not synced in current session'}
              </span>
            </div>
            <div className="flex justify-between py-2">
              <span className="text-fog">Gemini Model</span>
              <span className="font-mono text-mist">
                {data.gemini.model} ({data.gemini.configured ? 'Live' : 'Rule fallback'})
              </span>
            </div>
          </CardContent>
        </Card>
      ) : null}

      {tab === 'audit' ? (
        <Card className="bg-carbon border border-graphite rounded-lg p-6 shadow-none ring-0">
          <CardContent className="p-0 flex flex-col gap-3">
            <h3 className="text-xs text-fog uppercase tracking-wide">Recent Security &amp; Audit Events</h3>
            {auditLogs.length === 0 ? (
              <p className="text-xs text-fog">No audit events recorded yet.</p>
            ) : (
              <div className="divide-y divide-graphite text-xs">
                {auditLogs.slice(0, 15).map((l) => (
                  <div key={l.id} className="py-2.5 flex items-center justify-between gap-4">
                    <div>
                      <span className="font-mono text-paper mr-2">{l.action}</span>
                      <span className="text-mist">{l.detail}</span>
                    </div>
                    <span className="text-fog shrink-0">
                      {l.actor} · {new Date(l.timestamp).toLocaleTimeString()}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}

export default SettingsPage;
