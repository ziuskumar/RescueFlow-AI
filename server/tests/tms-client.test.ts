import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { TmsClient, clearSharedRateLimiters } from '../src/lib/tms-client';

function jsonResponse(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json',
      ...headers,
    },
  });
}

describe('TmsClient', () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    clearSharedRateLimiters();
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-01-15T10:00:00.000Z'));
    fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('retries on 500 then succeeds', async () => {
    const client = new TmsClient('https://tms.example.com', 'test-key');

    fetchMock
      .mockResolvedValueOnce(jsonResponse({ error: 'internal' }, 500))
      .mockResolvedValueOnce(jsonResponse({ awb: 'AWB123', status: 'in_transit' }, 200));

    const promise = client.getShipment('AWB123');
    await vi.runAllTimersAsync();
    const result = await promise;

    expect(result).toEqual({ awb: 'AWB123', status: 'in_transit' });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock).toHaveBeenCalledWith(
      'https://tms.example.com/v1/shipments/AWB123',
      expect.objectContaining({ method: 'GET' }),
    );
  });

  it('waits for Retry-After header when receiving 429', async () => {
    const client = new TmsClient('https://tms.example.com', 'test-key');

    fetchMock
      .mockResolvedValueOnce(
        jsonResponse({ error: 'rate_limited' }, 429, { 'Retry-After': '5' }),
      )
      .mockResolvedValueOnce(jsonResponse({ pincode: '560001', serviceable: true }, 200));

    const promise = client.checkPincode('560001');

    await vi.advanceTimersByTimeAsync(4999);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(1);
    const result = await promise;

    expect(result).toEqual({ pincode: '560001', serviceable: true });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('supports pagination in listNdrs', async () => {
    const client = new TmsClient('https://tms.example.com', 'test-key');

    fetchMock.mockResolvedValueOnce(
      jsonResponse({
        data: [{ ndr_id: 'ndr-1', awb: 'AWB1', reason_code: 'unreachable' }],
        page: 1,
        per_page: 50,
        total: 100,
        next_page: 2,
      }),
    );

    const page = await client.listNdrs('open', 1, 50);

    expect(page.items).toEqual([{ ndr_id: 'ndr-1', awb: 'AWB1', reason_code: 'unreachable' }]);
    expect(page.nextCursor).toBe('2');
    expect(page.next_page).toBe(2);
    expect(fetchMock).toHaveBeenCalledWith(
      'https://tms.example.com/v1/ndr?status=open&page=1&per_page=50',
      expect.objectContaining({ method: 'GET' }),
    );
  });

  it('generates deterministic Idempotency-Key from hash(awb + action + payload) across time', async () => {
    const client = new TmsClient('https://tms.example.com', 'test-key');

    fetchMock.mockImplementation(async () =>
      jsonResponse({ awb: 'AWB999', status: 'REATTEMPT_SCHEDULED' }),
    );

    await client.scheduleReattempt('AWB999', {
      date: '2026-01-16',
      slot: 'morning',
      note: 'Call before arrival',
    });

    // Advance 10 minutes — key must remain identical (no time bucket!)
    vi.setSystemTime(new Date('2026-01-15T10:10:00.000Z'));

    await client.scheduleReattempt('AWB999', {
      date: '2026-01-16',
      slot: 'morning',
      note: 'Call before arrival',
    });

    // Different payload produces different key
    await client.scheduleReattempt('AWB999', {
      date: '2026-01-17',
      slot: 'evening',
      note: 'Call before arrival',
    });

    const h1 = (fetchMock.mock.calls[0][1] as RequestInit).headers as Record<string, string>;
    const h2 = (fetchMock.mock.calls[1][1] as RequestInit).headers as Record<string, string>;
    const h3 = (fetchMock.mock.calls[2][1] as RequestInit).headers as Record<string, string>;

    expect(h1['Idempotency-Key']).toMatch(/^[a-f0-9]{64}$/);
    expect(h1['Idempotency-Key']).toBe(h2['Idempotency-Key']);
    expect(h3['Idempotency-Key']).not.toBe(h1['Idempotency-Key']);
  });

  it('shares rate limiter across TmsClient instances for the same API key and blocks after 28 calls', async () => {
    const clientA = new TmsClient('https://tms.example.com', 'shared-key');
    const clientB = new TmsClient('https://tms.example.com', 'shared-key');

    fetchMock.mockImplementation(async () =>
      jsonResponse({ pincode: '560001', serviceable: true }),
    );

    const calls = [
      ...Array.from({ length: 20 }, () => clientA.checkPincode('560001')),
      ...Array.from({ length: 9 }, () => clientB.checkPincode('560001')),
    ];

    await vi.advanceTimersByTimeAsync(0);
    expect(fetchMock).toHaveBeenCalledTimes(28);

    await vi.advanceTimersByTimeAsync(1_000);
    expect(fetchMock).toHaveBeenCalledTimes(28);

    await vi.advanceTimersByTimeAsync(2_000);
    await Promise.all(calls);
    expect(fetchMock).toHaveBeenCalledTimes(29);
  });

  it('verifies shipment via GET after a 500 write failure and skips re-write if it succeeded', async () => {
    const client = new TmsClient('https://tms.example.com', 'test-key');

    fetchMock
      .mockResolvedValueOnce(jsonResponse({ error: 'gateway error' }, 500))
      .mockResolvedValueOnce(
        jsonResponse({
          awb: 'AWB777',
          status: 'REATTEMPT_SCHEDULED',
          reattempt: { date: '2026-01-17', slot: 'afternoon' },
        }),
      );

    const result = await client.scheduleReattempt('AWB777', {
      date: '2026-01-17',
      slot: 'afternoon',
      note: 'Leave at reception',
    });

    expect(result.status).toBe('REATTEMPT_SCHEDULED');
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect((fetchMock.mock.calls[0][1] as RequestInit).method).toBe('POST');
    expect((fetchMock.mock.calls[1][1] as RequestInit).method).toBe('GET');
  });
});
