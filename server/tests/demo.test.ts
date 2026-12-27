import { describe, it, expect, beforeEach } from 'vitest';
import http from 'node:http';
import { AddressInfo } from 'node:net';
import { createApp } from '../src/index';
import { clearOpsConversations, registerOpsConversation } from '../src/routes/ops';
import { NdrAgent } from '../src/lib/agent';
import { resetDemoDataset } from '../src/lib/demo-seeder';

function startTestServer(): Promise<{ baseUrl: string; close: () => Promise<void> }> {
  const app = createApp();
  return new Promise((resolve) => {
    const server = http.createServer(app);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address() as AddressInfo;
      resolve({
        baseUrl: `http://127.0.0.1:${port}`,
        close: () => new Promise<void>((res) => server.close(() => res())),
      });
    });
  });
}

describe('Demo Dataset & Analytics Separation', () => {
  beforeEach(async () => {
    clearOpsConversations();
    await resetDemoDataset();
  });

  it('loads 72 demo records idempotently, keeps real analytics isolated, and resets cleanly', async () => {
    const agent = new NdrAgent({ awb: 'REAL-AWB-1', ndrReason: 'unreachable' });
    agent.start();
    registerOpsConversation({
      id: 'real-conv-1',
      awb: 'REAL-AWB-1',
      agent,
      status: 'active',
      humanTakeover: false,
      createdAt: Date.now(),
    });

    const srv = await startTestServer();
    try {
      // Load demo data twice — must not duplicate
      const load1 = await fetch(`${srv.baseUrl}/api/demo/load`, { method: 'POST' });
      const d1 = (await load1.json()) as { count: number; alreadyLoaded: boolean };
      expect(d1.count).toBe(72);
      expect(d1.alreadyLoaded).toBe(false);

      const load2 = await fetch(`${srv.baseUrl}/api/demo/load`, { method: 'POST' });
      const d2 = (await load2.json()) as { count: number; alreadyLoaded: boolean };
      expect(d2.count).toBe(72);
      expect(d2.alreadyLoaded).toBe(true);

      // Demo analytics shows 72 records
      const demoAnalytics = await fetch(`${srv.baseUrl}/api/analytics?range=all&source=demo`);
      const demoJson = (await demoAnalytics.json()) as {
        source: string;
        total: number;
        kpis: { rescued: number; escalated: number; rtoConfirmed: number };
        funnel: Array<{ stage: string; count: number }>;
        recoveryTimeBuckets: Array<{ bucket: string; count: number }>;
      };
      expect(demoJson.source).toBe('demo');
      expect(demoJson.total).toBe(72);
      expect(demoJson.kpis.rescued).toBe(30);
      expect(demoJson.kpis.escalated).toBe(8);
      expect(demoJson.kpis.rtoConfirmed).toBe(7);
      expect(demoJson.funnel).toHaveLength(5);
      expect(demoJson.recoveryTimeBuckets.some((b) => b.count > 0)).toBe(true);

      // Real analytics remains isolated (only 1 real record, NOT 73!)
      const realAnalytics = await fetch(`${srv.baseUrl}/api/analytics?range=all&source=real`);
      const realJson = (await realAnalytics.json()) as { source: string; total: number };
      expect(realJson.source).toBe('real');
      expect(realJson.total).toBe(1);

      // Reset demo data leaves real record intact
      const resetRes = await fetch(`${srv.baseUrl}/api/demo/reset`, { method: 'POST' });
      const resetJson = (await resetRes.json()) as { deleted: number };
      expect(resetJson.deleted).toBe(72);

      const realAfter = await fetch(`${srv.baseUrl}/api/analytics?range=all&source=real`);
      const realAfterJson = (await realAfter.json()) as { total: number };
      expect(realAfterJson.total).toBe(1);
    } finally {
      await srv.close();
    }
  });
});
