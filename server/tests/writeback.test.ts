import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import http from 'node:http';
import { AddressInfo } from 'node:net';
import { NdrAgent } from '../src/lib/agent';
import { TmsClient } from '../src/lib/tms-client';
import { clearTimelines, getTimeline } from '../src/lib/writeback';
import { clearOpsConversations, registerOpsConversation } from '../src/routes/ops';
import { createApp } from '../src/index';

function createMockTms(): TmsClient {
  return {
    checkPincode: vi.fn().mockResolvedValue({ pincode: '560001', serviceable: true }),
    scheduleReattempt: vi.fn().mockResolvedValue({ id: 'ndr-1', awb: 'AWB-WB-1', status: 'reattempt_scheduled' }),
    updateAddress: vi.fn().mockResolvedValue({ awb: 'AWB-WB-2', status: 'address_updated' }),
    switchToPrepaid: vi.fn().mockResolvedValue({ awb: 'AWB-WB-3', status: 'prepaid', isPrepaid: true }),
    confirmRto: vi.fn().mockResolvedValue({ id: 'ndr-4', awb: 'AWB-WB-4', status: 'rto_confirmed' }),
    optOut: vi.fn().mockResolvedValue({ id: 'ndr-5', awb: 'AWB-WB-5', status: 'opted_out', optedOut: true }),
  } as unknown as TmsClient;
}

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

describe('Writeback, Timeline & Ops Routes', () => {
  beforeEach(() => {
    clearTimelines();
    clearOpsConversations();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('calls scheduleReattempt with exact note when agent completes with provide_slot and logs timeline in order', async () => {
    const mockTms = createMockTms();
    const agent = new NdrAgent(
      { awb: 'AWB-WB-1', ndrReason: 'unreachable' },
      { tmsClient: mockTms },
    );

    agent.start();
    const confirm = await agent.handleMessage('Please deliver tomorrow morning');
    expect(confirm.state).toBe('CONFIRMING');

    const done = await agent.handleMessage('Yes');
    expect(done.state).toBe('DONE');

    expect(mockTms.scheduleReattempt).toHaveBeenCalledWith('AWB-WB-1', {
      date: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
      slot: 'morning',
      note: 'NDR rescue: customer confirmed new slot',
    });

    const timeline = getTimeline('AWB-WB-1');
    const types = timeline.map((e) => e.type);
    expect(types).toEqual([
      'ndr_received',
      'conversation_started',
      'message_sent',
      'message_received',
      'message_sent',
      'message_received',
      'tms_write',
      'tms_verified',
      'message_sent',
      'conversation_closed',
    ]);
  });

  it('takeover stops further agent messages', async () => {
    const mockTms = createMockTms();
    const agent = new NdrAgent(
      { awb: 'AWB-TO-1', ndrReason: 'unreachable' },
      { tmsClient: mockTms },
    );
    agent.start();

    registerOpsConversation({
      id: 'convo-to-1',
      awb: 'AWB-TO-1',
      agent,
      status: 'active',
      humanTakeover: false,
      createdAt: Date.now() - 60_000,
    });

    const srv = await startTestServer();
    try {
      const takeoverRes = await fetch(`${srv.baseUrl}/api/conversations/convo-to-1/takeover`, {
        method: 'POST',
      });
      expect(takeoverRes.status).toBe(200);
      const takeoverData = (await takeoverRes.json()) as { status: string; humanTakeover: boolean };
      expect(takeoverData.status).toBe('human_takeover');
      expect(takeoverData.humanTakeover).toBe(true);

      // Agent must no longer produce replies after takeover
      const afterTakeover = await agent.handleMessage('Deliver tomorrow 10:00-14:00');
      expect(afterTakeover.reply).toBeNull();
      expect(mockTms.scheduleReattempt).not.toHaveBeenCalled();

      // GET /api/conversations/:id returns full conversation + timeline
      const detailRes = await fetch(`${srv.baseUrl}/api/conversations/convo-to-1`);
      expect(detailRes.status).toBe(200);
      const detail = (await detailRes.json()) as {
        id: string;
        humanTakeover: boolean;
        messages: unknown[];
        timeline: unknown[];
      };
      expect(detail.humanTakeover).toBe(true);
      expect(detail.messages.length).toBeGreaterThan(0);
      expect(detail.timeline.length).toBeGreaterThan(0);
    } finally {
      await srv.close();
    }
  });

  it('GET /api/metrics returns accurate counts, rescued_pct, and avg_resolution_time_min', async () => {
    const mockTms = createMockTms();
    const now = Date.now();

    // 1. Resolved conversation (2 minutes to resolve)
    const agent1 = new NdrAgent({ awb: 'AWB-M1', ndrReason: 'unreachable' }, { tmsClient: mockTms });
    agent1.start();
    await agent1.handleMessage('tomorrow morning');
    await agent1.handleMessage('Yes');
    registerOpsConversation({
      id: 'c-1',
      awb: 'AWB-M1',
      agent: agent1,
      status: 'done',
      humanTakeover: false,
      createdAt: now - 120_000,
      resolvedAt: now,
    });

    // 2. Active contacted conversation
    const agent2 = new NdrAgent({ awb: 'AWB-M2', ndrReason: 'wrong_address' }, { tmsClient: mockTms });
    agent2.start();
    registerOpsConversation({
      id: 'c-2',
      awb: 'AWB-M2',
      agent: agent2,
      status: 'active',
      humanTakeover: false,
      createdAt: now - 60_000,
    });

    // 3. Uncontacted conversation (never called start)
    const agent3 = new NdrAgent({ awb: 'AWB-M3', ndrReason: 'refused' }, { tmsClient: mockTms });
    registerOpsConversation({
      id: 'c-3',
      awb: 'AWB-M3',
      agent: agent3,
      status: 'active',
      humanTakeover: false,
      createdAt: now - 30_000,
    });

    const srv = await startTestServer();
    try {
      const listRes = await fetch(`${srv.baseUrl}/api/conversations`);
      expect(listRes.status).toBe(200);
      const listData = (await listRes.json()) as { conversations: unknown[] };
      expect(listData.conversations).toHaveLength(3);

      const metricsRes = await fetch(`${srv.baseUrl}/api/metrics`);
      expect(metricsRes.status).toBe(200);
      const metrics = (await metricsRes.json()) as {
        total: number;
        contacted: number;
        resolved: number;
        rescued_pct: number;
        avg_resolution_time_min: number;
      };

      expect(metrics.total).toBe(3);
      expect(metrics.contacted).toBe(2);
      expect(metrics.resolved).toBe(1);
      expect(metrics.rescued_pct).toBe(33.3);
      expect(metrics.avg_resolution_time_min).toBe(2);
    } finally {
      await srv.close();
    }
  });
});
