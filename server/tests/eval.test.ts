import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import http from 'node:http';
import { AddressInfo } from 'node:net';
import { createApp } from '../src/index';
import { conversations } from '../src/routes/eval';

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

describe('Eval endpoints', () => {
  const originalEnv = process.env;
  let realFetch: typeof globalThis.fetch;

  beforeEach(() => {
    process.env = { ...originalEnv, EVAL_ENABLED: 'true', TMS_BASE_URL: 'https://tms.test' };
    conversations.clear();
    realFetch = globalThis.fetch;
  });

  afterEach(() => {
    process.env = originalEnv;
    globalThis.fetch = realFetch;
    vi.restoreAllMocks();
  });

  it('POST /api/eval/conversations returns a conversation_id and initial message', async () => {
    const srv = await startTestServer();
    try {
      const tmsMockFetch = vi.fn().mockImplementation(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.startsWith(srv.baseUrl)) {
          return realFetch(input);
        }
        return new Response(
          JSON.stringify({ id: 'ndr-1', awb: 'AWB101', status: 'open', reason: 'unreachable' }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      });
      globalThis.fetch = tmsMockFetch as unknown as typeof globalThis.fetch;

      const res = await realFetch(`${srv.baseUrl}/api/eval/conversations`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ awb: 'AWB101', tms_api_key: 'eval-key-123' }),
      });

      expect(res.status).toBe(200);
      const data = (await res.json()) as { conversation_id: string; messages: { text: string }[] };
      expect(data.conversation_id).toMatch(
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
      );
      expect(data.messages).toHaveLength(1);
      expect(data.messages[0].text.length).toBeGreaterThan(0);

      // Verify the provided tms_api_key was used for the TMS call
      expect(tmsMockFetch).toHaveBeenCalledWith(
        'https://tms.test/v1/ndr?awb=AWB101',
        expect.objectContaining({
          headers: expect.objectContaining({
            Authorization: 'Bearer eval-key-123',
          }),
        }),
      );
    } finally {
      await srv.close();
    }
  });

  it('POST /api/eval/conversations/:id/messages processes customer reply and returns agent response', async () => {
    const srv = await startTestServer();
    try {
      globalThis.fetch = vi.fn().mockImplementation(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes('/v1/shipments/AWB202/reattempt')) {
          return new Response(
            JSON.stringify({ awb: 'AWB202', status: 'REATTEMPT_SCHEDULED' }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          );
        }
        return new Response(
          JSON.stringify({ id: 'ndr-2', awb: 'AWB202', status: 'open', reason_code: 'unreachable' }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }) as unknown as typeof globalThis.fetch;

      const createRes = await realFetch(`${srv.baseUrl}/api/eval/conversations`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ awb: 'AWB202', tms_api_key: 'eval-key-202' }),
      });
      const { conversation_id } = (await createRes.json()) as { conversation_id: string };

      const msg1 = await realFetch(`${srv.baseUrl}/api/eval/conversations/${conversation_id}/messages`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: 'Please deliver tomorrow morning' }),
      });
      expect(msg1.status).toBe(200);
      const data1 = (await msg1.json()) as { messages: { text: string }[] };
      expect(data1.messages[0].text).toContain('Is this correct?');

      const msg2 = await realFetch(`${srv.baseUrl}/api/eval/conversations/${conversation_id}/messages`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: 'Yes' }),
      });
      expect(msg2.status).toBe(200);
      const data2 = (await msg2.json()) as { messages: { text: string }[] };
      expect(data2.messages[0].text.toLowerCase()).toContain('confirmed');
    } finally {
      await srv.close();
    }
  });

  it('STOP message returns goodbye and next message returns 404 (conversation closed)', async () => {
    const srv = await startTestServer();
    try {
      globalThis.fetch = vi.fn().mockImplementation(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes('/opt-out')) {
          return new Response(
            JSON.stringify({ id: 'ndr-3', awb: 'AWB303', status: 'opted_out', optedOut: true }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          );
        }
        return new Response(
          JSON.stringify({ id: 'ndr-3', awb: 'AWB303', status: 'open', reason: 'unreachable' }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }) as unknown as typeof globalThis.fetch;

      const createRes = await realFetch(`${srv.baseUrl}/api/eval/conversations`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ awb: 'AWB303', tms_api_key: 'eval-key-303' }),
      });
      const { conversation_id } = (await createRes.json()) as { conversation_id: string };

      const stopRes = await realFetch(
        `${srv.baseUrl}/api/eval/conversations/${conversation_id}/messages`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text: 'STOP' }),
        },
      );
      expect(stopRes.status).toBe(200);
      const stopData = (await stopRes.json()) as { messages: { text: string }[] };
      expect(stopData.messages).toHaveLength(1);
      expect(stopData.messages[0].text.toLowerCase()).toContain('goodbye');

      const nextRes = await realFetch(
        `${srv.baseUrl}/api/eval/conversations/${conversation_id}/messages`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text: 'Hello again' }),
        },
      );
      expect(nextRes.status).toBe(404);
    } finally {
      await srv.close();
    }
  });

  it('returns 404 for both eval endpoints when EVAL_ENABLED is not "true"', async () => {
    process.env.EVAL_ENABLED = 'false';
    const srv = await startTestServer();
    try {
      const res1 = await realFetch(`${srv.baseUrl}/api/eval/conversations`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ awb: 'AWB101', tms_api_key: 'eval-key-123' }),
      });
      expect(res1.status).toBe(404);

      const res2 = await realFetch(`${srv.baseUrl}/api/eval/conversations/some-id/messages`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: 'hi' }),
      });
      expect(res2.status).toBe(404);
    } finally {
      await srv.close();
    }
  });
});
