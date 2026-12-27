import { useEffect, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { authFetch } from '@/lib/auth';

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
  tms: { baseUrl: string; configured: boolean; rateLimitPerMinute: number };
  gemini: { model: string; configured: boolean };
}

export function SettingsPage() {
  const [data, setData] = useState<SettingsPayload | null>(null);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      const res = await authFetch('/api/settings');
      if (res.ok) {
        const json = (await res.json()) as SettingsPayload;
        if (!cancelled) setData(json);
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
    setSavedMsg(null);
    try {
      const res = await authFetch('/api/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data.policies),
      });
      if (res.ok) {
        setSavedMsg('Policy settings saved.');
      }
    } finally {
      setSaving(false);
    }
  }

  if (!data) {
    return <div className="text-sm text-fog">Loading settings...</div>;
  }

  return (
    <div className="flex flex-col gap-6 max-w-4xl">
      <h2 className="text-mist text-lg font-medium">Settings</h2>

      <Card className="bg-carbon border border-graphite rounded-lg p-5 shadow-none ring-0">
        <CardContent className="p-0 flex flex-col gap-4">
          <h3 className="text-xs text-fog uppercase tracking-wide">AI Recovery Policies</h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
            <div className="flex flex-col gap-1">
              <span className="text-xs text-fog">Max Reminders</span>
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
            <div className="flex flex-col gap-1">
              <span className="text-xs text-fog">Max Days Ahead (IST)</span>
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

          <div className="flex items-center justify-between pt-2">
            <span className="text-xs text-fog">
              Sunday blocking: {data.policies.blockSundays ? 'Enabled' : 'Disabled'} · Blocked words:{' '}
              {data.policies.blockedWords.join(', ')}
            </span>
            <Button
              onClick={handleSave}
              disabled={saving}
              className="bg-acid-lime text-void hover:bg-acid-lime/90 rounded-md"
            >
              {saving ? 'Saving...' : 'Save Policies'}
            </Button>
          </div>
          {savedMsg ? <span className="text-xs text-pulse-green">{savedMsg}</span> : null}
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Card className="bg-carbon border border-graphite rounded-lg p-5 shadow-none ring-0">
          <CardContent className="p-0 flex flex-col gap-3 text-xs">
            <h3 className="text-fog uppercase tracking-wide">TMS & AI Integration</h3>
            <div className="flex justify-between">
              <span className="text-fog">TMS Base URL</span>
              <span className="font-mono text-mist">{data.tms.baseUrl || 'Not set'}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-fog">TMS API Key</span>
              <Badge
                variant="outline"
                className={
                  data.tms.configured
                    ? 'text-pulse-green border-pulse-green rounded-sm'
                    : 'text-coral-red border-coral-red rounded-sm'
                }
              >
                {data.tms.configured ? 'Configured' : 'Missing'}
              </Badge>
            </div>
            <div className="flex justify-between">
              <span className="text-fog">Rate Limit</span>
              <span className="text-mist">{data.tms.rateLimitPerMinute} req/min</span>
            </div>
            <div className="flex justify-between">
              <span className="text-fog">Gemini Model</span>
              <span className="font-mono text-mist">{data.gemini.model}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-fog">Gemini API Key</span>
              <Badge
                variant="outline"
                className={
                  data.gemini.configured
                    ? 'text-pulse-green border-pulse-green rounded-sm'
                    : 'text-iris-violet border-iris-violet rounded-sm'
                }
              >
                {data.gemini.configured ? 'Live Gemini' : 'Rule Fallback'}
              </Badge>
            </div>
          </CardContent>
        </Card>

        <Card className="bg-carbon border border-graphite rounded-lg p-5 shadow-none ring-0">
          <CardContent className="p-0 flex flex-col gap-3 text-xs">
            <h3 className="text-fog uppercase tracking-wide">Users & Roles</h3>
            {data.users.map((u) => (
              <div key={u.id} className="flex items-center justify-between py-1 border-b border-graphite last:border-0">
                <div>
                  <div className="text-mist">{u.name}</div>
                  <div className="text-fog">{u.email}</div>
                </div>
                <Badge variant="outline" className="text-mist border-graphite rounded-sm">
                  {u.role}
                </Badge>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

export default SettingsPage;
