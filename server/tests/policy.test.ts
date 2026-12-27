import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import http from 'node:http';
import { AddressInfo } from 'node:net';
import { NdrAgent } from '../src/lib/agent';
import { TmsClient } from '../src/lib/tms-client';
import { validateRecoveryDate } from '../src/lib/date-policy';
import { createApp } from '../src/index';

function createMockTms(): TmsClient {
  return {
    checkPincode: vi.fn().mockResolvedValue({ pincode: '560001', serviceable: true }),
    scheduleReattempt: vi.fn().mockResolvedValue({ awb: 'AWB1', status: 'REATTEMPT_SCHEDULED' }),
    updateAddress: vi.fn().mockResolvedValue({ awb: 'AWB1', status: 'ADDRESS_UPDATED' }),
    switchToPrepaid: vi.fn().mockResolvedValue({ awb: 'AWB1', status: 'PREPAID' }),
    confirmRto: vi.fn().mockResolvedValue({ awb: 'AWB1', status: 'RTO_CONFIRMED' }),
    optOut: vi.fn().mockResolvedValue({ awb: 'AWB1', status: 'OPTED_OUT' }),
  } as unknown as TmsClient;
}

describe('Date Policy, Scenarios & Auth', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('validates Asia/Kolkata dates: allows today..+3 days, rejects >3 days and Sundays', () => {
    // 2026-01-15 is a Thursday; 2026-01-18 is a Sunday
    const now = new Date('2026-01-15T10:00:00.000Z');
    expect(validateRecoveryDate('2026-01-15', now).valid).toBe(true);
    expect(validateRecoveryDate('2026-01-16', now).valid).toBe(true);
    expect(validateRecoveryDate('2026-01-17', now).valid).toBe(true);
    expect(validateRecoveryDate('2026-01-18', now).valid).toBe(false); // Sunday
    expect(validateRecoveryDate('2026-01-19', now).valid).toBe(false); // +4 days
  });

  it('rejects Sunday or out-of-range dates proposed by LLM in NdrAgent', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-01-15T10:00:00.000Z'));

    const mockTms = createMockTms();
    const llmStub = vi.fn().mockResolvedValue({
      intent: 'provide_slot',
      slots: {
        new_date: '2026-01-18', // Sunday
        new_time: 'morning',
        address: null,
        pincode: null,
        landmark: null,
        payment_method: null,
        rto_reason: null,
      },
      language: 'en',
      reply: 'Scheduled for Sunday.',
    });

    const agent = new NdrAgent(
      { awb: 'AWB-SUN', ndrReason: 'unreachable' },
      { llmStub, tmsClient: mockTms },
    );
    agent.start();
    const res = await agent.handleMessage('Deliver on Sunday');
    expect(res.state).toBe('COLLECTING');
    expect(res.reply?.toLowerCase()).toContain('sunday');
    expect(mockTms.scheduleReattempt).not.toHaveBeenCalled();
  });

  it('blocks switch_prepaid for already-prepaid shipments', async () => {
    const mockTms = createMockTms();
    const agent = new NdrAgent(
      { awb: 'AWB-PRE', ndrReason: 'unreachable', paymentMode: 'PREPAID' },
      { tmsClient: mockTms },
    );
    agent.start();
    const res = await agent.handleMessage('Switch to prepaid');
    expect(res.state).toBe('COLLECTING');
    expect(res.reply?.toLowerCase()).toContain('already prepaid');
    expect(mockTms.switchToPrepaid).not.toHaveBeenCalled();
  });

  it('escalates immediately on abusive customer message', async () => {
    const mockTms = createMockTms();
    const agent = new NdrAgent(
      { awb: 'AWB-ABUSE', ndrReason: 'unreachable' },
      { tmsClient: mockTms },
    );
    agent.start();
    const res = await agent.handleMessage('This service is a stupid scam');
    expect(res.state).toBe('ESCALATED');
    expect(res.status).toBe('escalated');
    expect(res.closed).toBe(true);
  });

  it('requires explicit confirmation before confirmRto', async () => {
    const mockTms = createMockTms();
    const agent = new NdrAgent(
      { awb: 'AWB-RTO', ndrReason: 'refused' },
      { tmsClient: mockTms },
    );
    agent.start();
    const ask = await agent.handleMessage('I refuse to take this order, cancel order');
    expect(ask.state).toBe('CONFIRMING');
    expect(mockTms.confirmRto).not.toHaveBeenCalled();

    const done = await agent.handleMessage('Yes');
    expect(done.state).toBe('DONE');
    expect(mockTms.confirmRto).toHaveBeenCalledWith('AWB-RTO', 'Customer refused delivery');
  });

  it('authenticates operator via /api/auth/login and protects /api/settings', async () => {
    const app = createApp();
    const server = http.createServer(app);
    await new Promise<void>((res) => server.listen(0, '127.0.0.1', () => res()));
    const { port } = server.address() as AddressInfo;
    const baseUrl = `http://127.0.0.1:${port}`;

    try {
      const unauth = await fetch(`${baseUrl}/api/settings`);
      expect(unauth.status).toBe(401);

      const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'ops@rescueflow.ai', password: 'RescueFlow#Ops1' }),
      });
      expect(loginRes.status).toBe(200);
      const { token, user } = (await loginRes.json()) as {
        token: string;
        user: { role: string };
      };
      expect(token).toBeTruthy();
      expect(user.role).toBe('operator');

      const settingsRes = await fetch(`${baseUrl}/api/settings`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      expect(settingsRes.status).toBe(200);
    } finally {
      await new Promise<void>((res) => server.close(() => res()));
    }
  });
});
