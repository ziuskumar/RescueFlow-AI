import { createHash } from 'node:crypto';
import { loadEnv } from './env';

export interface NdrEvent {
  id?: string;
  ndr_id?: string;
  awb: string;
  brand?: string;
  status?: string;
  reason?: string;
  reason_code?: string;
  courier_remark?: string;
  attempt_no?: number;
  attemptCount?: number;
  attempted_at?: string;
  payment_mode?: string;
  cod_amount?: number;
  customer?: {
    name?: string;
    phone?: string;
    preferred_language?: string | null;
  };
  address?: {
    line1?: string;
    landmark?: string;
    city?: string;
    pincode?: string;
  };
  items?: Array<{ sku: string; name: string; qty: number }>;
  reattemptDate?: string;
  reattemptSlot?: string;
  rtoReason?: string;
  optedOut?: boolean;
  [key: string]: unknown;
}

export interface ShipmentAddress {
  line1: string;
  landmark?: string;
  city: string;
  pincode: string;
}

export interface Shipment {
  awb: string;
  status: string;
  payment_mode?: string;
  paymentMode?: string;
  isPrepaid?: boolean;
  address?: ShipmentAddress;
  reattempt?: { date?: string; slot?: string; note?: string };
  timeline?: Array<Record<string, unknown>>;
  [key: string]: unknown;
}

export interface PincodeServiceability {
  pincode: string;
  serviceable: boolean;
  cod_available?: boolean;
  codAvailable?: boolean;
  prepaid_available?: boolean;
  prepaidAvailable?: boolean;
  city?: string;
  state?: string;
  [key: string]: unknown;
}

export interface ListNdrsResponse {
  items: NdrEvent[];
  nextCursor: string | null;
  page?: number;
  per_page?: number;
  total?: number;
  next_page?: number | null;
}

export interface ReattemptParams {
  date: string;
  slot: string;
  note?: string;
}

export interface UpdateAddressParams {
  line1: string;
  landmark?: string;
  city: string;
  pincode: string;
}

export interface CreateSandboxNdrParams {
  reason_code: string;
  language?: string;
  customer_name?: string;
}

export class TmsApiError extends Error {
  readonly status: number;
  readonly body: string;

  constructor(status: number, message: string, body = '') {
    super(message);
    this.name = 'TmsApiError';
    this.status = status;
    this.body = body;
  }
}

const RETRYABLE_STATUS_CODES = new Set([429, 500, 502, 503, 504]);
const DEFAULT_RATE_LIMIT_MAX_TOKENS = 28;
const DEFAULT_RATE_LIMIT_WINDOW_MS = 60_000;
const BASE_BACKOFF_MS = 1_000;
const MAX_BACKOFF_MS = 30_000;
const DEFAULT_MAX_RETRIES = 5;
const DEFAULT_TIMEOUT_MS = 15_000;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function normalizeSlot(slot: string): 'morning' | 'afternoon' | 'evening' {
  const s = slot.trim().toLowerCase();
  if (s === 'morning' || s.startsWith('09') || s.startsWith('10') || s.startsWith('11')) {
    return 'morning';
  }
  if (s === 'evening' || s.startsWith('18') || s.startsWith('19') || s.startsWith('20')) {
    return 'evening';
  }
  if (s === 'afternoon' || s.startsWith('12') || s.startsWith('13') || s.startsWith('14') || s.startsWith('15') || s.startsWith('16')) {
    return 'afternoon';
  }
  return 'morning';
}

/**
 * Token bucket rate limiter that caps requests at `capacity` per `windowMs`.
 * Serializes callers via a promise queue so concurrent requests cannot over-consume tokens.
 */
export class TokenBucket {
  private readonly capacity: number;
  private readonly windowMs: number;
  private tokens: number;
  private lastRefillMs: number;
  private queue: Promise<void> = Promise.resolve();

  constructor(
    capacity = DEFAULT_RATE_LIMIT_MAX_TOKENS,
    windowMs = DEFAULT_RATE_LIMIT_WINDOW_MS,
  ) {
    this.capacity = capacity;
    this.windowMs = windowMs;
    this.tokens = capacity;
    this.lastRefillMs = Date.now();
  }

  private refill(): void {
    const now = Date.now();
    const elapsed = Math.max(0, now - this.lastRefillMs);
    if (elapsed > 0) {
      const added = (elapsed * this.capacity) / this.windowMs;
      this.tokens = Math.min(this.capacity, this.tokens + added);
      this.lastRefillMs = now;
    }
  }

  acquire(): Promise<void> {
    const next = this.queue.then(async () => {
      while (true) {
        this.refill();
        if (this.tokens >= 1) {
          this.tokens -= 1;
          return;
        }
        const deficit = 1 - this.tokens;
        const waitMs = Math.max(1, Math.ceil((deficit * this.windowMs) / this.capacity));
        await sleep(waitMs);
      }
    });
    this.queue = next.catch(() => {});
    return next;
  }
}

// Shared rate limiters per API key so multiple TmsClient instances respect the 30 req/min key limit
const sharedLimiters = new Map<string, TokenBucket>();

export function clearSharedRateLimiters(): void {
  sharedLimiters.clear();
}

export class TmsClient {
  private readonly baseUrl: string;
  private readonly apiKey: string;
  private readonly rateLimiter: TokenBucket;
  private readonly maxRetries: number;
  private readonly timeoutMs: number;

  constructor(
    baseUrl: string,
    apiKey: string,
    options?: {
      maxRetries?: number;
      timeoutMs?: number;
      rateLimitPerMinute?: number;
      isolatedRateLimiter?: boolean;
    },
  ) {
    this.baseUrl = (baseUrl ?? '').replace(/\/+$/, '');
    this.apiKey = apiKey ?? '';
    this.maxRetries = options?.maxRetries ?? DEFAULT_MAX_RETRIES;
    this.timeoutMs = options?.timeoutMs ?? DEFAULT_TIMEOUT_MS;

    const rpm = options?.rateLimitPerMinute ?? DEFAULT_RATE_LIMIT_MAX_TOKENS;
    if (options?.isolatedRateLimiter || !this.apiKey) {
      this.rateLimiter = new TokenBucket(rpm, DEFAULT_RATE_LIMIT_WINDOW_MS);
    } else {
      const key = `${this.baseUrl}:${this.apiKey}:${rpm}`;
      let existing = sharedLimiters.get(key);
      if (!existing) {
        existing = new TokenBucket(rpm, DEFAULT_RATE_LIMIT_WINDOW_MS);
        sharedLimiters.set(key, existing);
      }
      this.rateLimiter = existing;
    }
  }

  /**
   * Deterministic Idempotency-Key: SHA-256 of `${awb}:${action}:${JSON.stringify(payload ?? {})}`.
   * No time bucket — identical across every retry of the same operation.
   */
  static buildIdempotencyKey(awb: string, action: string, payload: unknown = {}): string {
    return createHash('sha256')
      .update(`${awb}:${action}:${JSON.stringify(payload)}`)
      .digest('hex');
  }

  private computeBackoffMs(attempt: number): number {
    const cap = Math.min(MAX_BACKOFF_MS, BASE_BACKOFF_MS * Math.pow(2, attempt));
    return Math.floor(Math.random() * (cap + 1));
  }

  private parseRetryAfterMs(headerValue: string | null): number | null {
    if (!headerValue) return null;
    const trimmed = headerValue.trim();
    if (/^\d+(\.\d+)?$/.test(trimmed)) {
      return Math.max(0, Math.ceil(Number(trimmed) * 1_000));
    }
    const dateMs = Date.parse(trimmed);
    if (!Number.isNaN(dateMs)) {
      return Math.max(0, dateMs - Date.now());
    }
    return null;
  }

  private async request<T>(
    method: 'GET' | 'POST' | 'PATCH' | 'PUT',
    path: string,
    options?: {
      body?: unknown;
      idempotencyKey?: string;
      verifyOnFailure?: () => Promise<T | null>;
    },
  ): Promise<T> {
    const url = `${this.baseUrl}${path}`;
    const headers: Record<string, string> = {
      Authorization: `Bearer ${this.apiKey}`,
      Accept: 'application/json',
    };

    if (options?.body !== undefined) {
      headers['Content-Type'] = 'application/json';
    }
    if (options?.idempotencyKey) {
      headers['Idempotency-Key'] = options.idempotencyKey;
    }

    let lastError: unknown;

    for (let attempt = 0; attempt <= this.maxRetries; attempt++) {
      await this.rateLimiter.acquire();

      const controller = new AbortController();
      const timeoutHandle = setTimeout(() => controller.abort(), this.timeoutMs);

      try {
        const response = await fetch(url, {
          method,
          headers,
          body: options?.body !== undefined ? JSON.stringify(options.body) : undefined,
          signal: controller.signal,
        });

        clearTimeout(timeoutHandle);

        if (response.ok) {
          if (response.status === 204) {
            return undefined as T;
          }
          return (await response.json()) as T;
        }

        const errorBody = await response.text().catch(() => '');
        const apiError = new TmsApiError(
          response.status,
          `TMS ${method} ${path} failed with status ${response.status}`,
          errorBody,
        );

        if (!RETRYABLE_STATUS_CODES.has(response.status) || attempt === this.maxRetries) {
          throw apiError;
        }

        // Read-after-write reconciliation on 5xx
        if (method !== 'GET' && response.status >= 500 && options?.verifyOnFailure) {
          const verified = await options.verifyOnFailure().catch(() => null);
          if (verified !== null) {
            return verified;
          }
        }

        lastError = apiError;

        let delayMs: number;
        if (response.status === 429) {
          const retryAfterMs = this.parseRetryAfterMs(response.headers.get('Retry-After'));
          delayMs = retryAfterMs !== null ? retryAfterMs : this.computeBackoffMs(attempt);
        } else {
          delayMs = this.computeBackoffMs(attempt);
        }

        await sleep(delayMs);
      } catch (error) {
        clearTimeout(timeoutHandle);

        if (error instanceof TmsApiError && !RETRYABLE_STATUS_CODES.has(error.status)) {
          throw error;
        }

        lastError = error;

        if (attempt === this.maxRetries) {
          throw error;
        }

        // Read-after-write reconciliation on timeout / network failure
        if (method !== 'GET' && options?.verifyOnFailure) {
          const verified = await options.verifyOnFailure().catch(() => null);
          if (verified !== null) {
            return verified;
          }
        }

        await sleep(this.computeBackoffMs(attempt));
      }
    }

    throw lastError;
  }

  async listNdrs(status = 'open', cursorOrPage?: string | number, perPage = 50): Promise<ListNdrsResponse> {
    const page = typeof cursorOrPage === 'number' ? cursorOrPage : Number(cursorOrPage ?? 1) || 1;
    const params = new URLSearchParams({
      status,
      page: String(page),
      per_page: String(perPage),
    });
    const res = await this.request<{
      data?: NdrEvent[];
      items?: NdrEvent[];
      page?: number;
      per_page?: number;
      total?: number;
      next_page?: number | null;
      nextCursor?: string | null;
    }>('GET', `/v1/ndr?${params.toString()}`);

    const items = res.data ?? res.items ?? [];
    const nextPage = res.next_page ?? null;
    const nextCursor = res.nextCursor ?? (nextPage !== null ? String(nextPage) : null);

    return {
      items,
      nextCursor,
      page: res.page,
      per_page: res.per_page,
      total: res.total,
      next_page: nextPage,
    };
  }

  async getNdr(awb: string): Promise<NdrEvent> {
    const res = await this.request<{ data?: NdrEvent[] } | NdrEvent>(
      'GET',
      `/v1/ndr?awb=${encodeURIComponent(awb)}`,
    );
    if ('data' in res && Array.isArray(res.data)) {
      if (res.data.length === 0) {
        throw new TmsApiError(404, `NDR not found for AWB ${awb}`);
      }
      return res.data[0];
    }
    return res as NdrEvent;
  }

  async getShipment(awb: string): Promise<Shipment> {
    return this.request<Shipment>('GET', `/v1/shipments/${encodeURIComponent(awb)}`);
  }

  async scheduleReattempt(awb: string, params: ReattemptParams): Promise<Shipment> {
    const body = {
      date: params.date,
      slot: normalizeSlot(params.slot),
      note: params.note ?? 'NDR rescue: customer confirmed new slot',
    };
    const idempotencyKey = TmsClient.buildIdempotencyKey(awb, 'schedule_reattempt', body);
    return this.request<Shipment>('POST', `/v1/shipments/${encodeURIComponent(awb)}/reattempt`, {
      body,
      idempotencyKey,
      verifyOnFailure: async () => {
        const shipment = await this.getShipment(awb);
        const statusUpper = String(shipment.status ?? '').toUpperCase();
        const matchesStatus =
          statusUpper.includes('REATTEMPT') ||
          shipment.reattempt?.date === body.date;
        return matchesStatus ? shipment : null;
      },
    });
  }

  async updateAddress(awb: string, address: UpdateAddressParams): Promise<Shipment> {
    const body = {
      line1: address.line1,
      landmark: address.landmark ?? '',
      city: address.city,
      pincode: address.pincode,
    };
    const idempotencyKey = TmsClient.buildIdempotencyKey(awb, 'update_address', body);
    return this.request<Shipment>('POST', `/v1/shipments/${encodeURIComponent(awb)}/address`, {
      body,
      idempotencyKey,
      verifyOnFailure: async () => {
        const shipment = await this.getShipment(awb);
        const matchesAddress =
          shipment.address?.line1 === body.line1 &&
          shipment.address?.pincode === body.pincode;
        return matchesAddress ? shipment : null;
      },
    });
  }

  async switchToPrepaid(awb: string): Promise<Shipment> {
    const body = { mode: 'prepaid' };
    const idempotencyKey = TmsClient.buildIdempotencyKey(awb, 'switch_to_prepaid', body);
    return this.request<Shipment>('POST', `/v1/shipments/${encodeURIComponent(awb)}/payment-mode`, {
      body,
      idempotencyKey,
      verifyOnFailure: async () => {
        const shipment = await this.getShipment(awb);
        const mode = String(shipment.payment_mode ?? shipment.paymentMode ?? '').toUpperCase();
        return shipment.isPrepaid === true || mode === 'PREPAID' ? shipment : null;
      },
    });
  }

  async confirmRto(awb: string, reason: string): Promise<Shipment> {
    const body = { reason };
    const idempotencyKey = TmsClient.buildIdempotencyKey(awb, 'confirm_rto', body);
    return this.request<Shipment>('POST', `/v1/shipments/${encodeURIComponent(awb)}/rto`, {
      body,
      idempotencyKey,
      verifyOnFailure: async () => {
        const shipment = await this.getShipment(awb);
        const statusUpper = String(shipment.status ?? '').toUpperCase();
        return statusUpper.includes('RTO') ? shipment : null;
      },
    });
  }

  async optOut(awb: string): Promise<Shipment> {
    const body = {};
    const idempotencyKey = TmsClient.buildIdempotencyKey(awb, 'opt_out', body);
    return this.request<Shipment>('POST', `/v1/shipments/${encodeURIComponent(awb)}/opt-out`, {
      body,
      idempotencyKey,
      verifyOnFailure: async () => {
        const shipment = await this.getShipment(awb);
        const statusUpper = String(shipment.status ?? '').toUpperCase();
        return statusUpper.includes('OPT') ? shipment : null;
      },
    });
  }

  async checkPincode(pin: string): Promise<PincodeServiceability> {
    return this.request<PincodeServiceability>(
      'GET',
      `/v1/pincodes/${encodeURIComponent(pin)}`,
    );
  }

  async createSandboxNdr(params: CreateSandboxNdrParams): Promise<NdrEvent> {
    return this.request<NdrEvent>('POST', '/v1/sandbox/ndr', {
      body: params,
    });
  }
}

loadEnv();

export const tms = new TmsClient(
  process.env.TMS_BASE_URL ?? '',
  process.env.TMS_API_KEY ?? '',
);
