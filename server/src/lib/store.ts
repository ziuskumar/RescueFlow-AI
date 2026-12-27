import { Pool } from 'pg';
import { createHash } from 'node:crypto';
import { UserRole } from './auth';

export interface UserRecord {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  passwordHash: string;
  createdAt: string;
}

export interface ShipmentRecord {
  awb: string;
  ndrId?: string;
  brand?: string;
  reasonCode: string;
  status: string;
  paymentMode: string;
  codAmount?: number;
  city?: string;
  pincode?: string;
  addressLine1?: string;
  landmark?: string;
  customerMaskedName: string;
  preferredLanguage?: string;
  attemptNo?: number;
  updatedAt: string;
}

export interface AuditLogRecord {
  id: string;
  actor: string;
  action: string;
  targetAwb?: string;
  detail: string;
  timestamp: string;
}

export interface PolicyConfigRecord {
  maxReminders: number;
  maxDaysAhead: number;
  blockSundays: boolean;
  autoEscalateOnAbuse: boolean;
  blockedWords: string[];
  notificationsEnabled: boolean;
}

export function hashPassword(password: string): string {
  return createHash('sha256').update(password).digest('hex');
}

class Store {
  private pool: Pool | null = null;
  private neonHttpUrl: string | null = null;
  private neonConnString: string | null = null;
  private readonly users = new Map<string, UserRecord>();
  private readonly shipments = new Map<string, ShipmentRecord>();
  private readonly auditLogs: AuditLogRecord[] = [];
  private policyConfig: PolicyConfigRecord = {
    maxReminders: 1,
    maxDaysAhead: 3,
    blockSundays: true,
    autoEscalateOnAbuse: true,
    blockedWords: ['refund', 'discount'],
    notificationsEnabled: true,
  };

  constructor() {
    this.seedDefaults();
  }

  private seedDefaults(): void {
    const now = new Date().toISOString();
    this.users.set('admin@rescueflow.ai', {
      id: 'user-admin-1',
      email: 'admin@rescueflow.ai',
      name: 'Ops Admin',
      role: 'admin',
      passwordHash: hashPassword('RescueFlow#Admin1'),
      createdAt: now,
    });
    this.users.set('ops@rescueflow.ai', {
      id: 'user-ops-1',
      email: 'ops@rescueflow.ai',
      name: 'Delivery Operator',
      role: 'operator',
      passwordHash: hashPassword('RescueFlow#Ops1'),
      createdAt: now,
    });
  }

  async queryRows<T = Record<string, unknown>>(query: string, params: unknown[] = []): Promise<T[] | null> {
    if (this.pool) {
      const res = await this.pool.query(query, params);
      return (res.rows ?? []) as T[];
    }
    if (this.neonHttpUrl && this.neonConnString) {
      const res = await fetch(this.neonHttpUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Neon-Connection-String': this.neonConnString,
        },
        body: JSON.stringify({ query, params }),
      });
      if (!res.ok) return null;
      const json = (await res.json()) as { rows?: T[] };
      return json.rows ?? [];
    }
    return null;
  }

  async runQuery(query: string, params: unknown[] = []): Promise<boolean> {
    const rows = await this.queryRows(query, params);
    return rows !== null;
  }

  private async ensureSchemaAndSeed(): Promise<void> {
    const ddlStatements = [
      `CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        email TEXT UNIQUE NOT NULL,
        name TEXT NOT NULL,
        role TEXT NOT NULL,
        password_hash TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );`,
      `CREATE TABLE IF NOT EXISTS shipments (
        awb TEXT PRIMARY KEY,
        ndr_id TEXT,
        brand TEXT,
        reason_code TEXT NOT NULL,
        status TEXT NOT NULL,
        payment_mode TEXT NOT NULL,
        cod_amount NUMERIC,
        city TEXT,
        pincode TEXT,
        address_line1 TEXT,
        landmark TEXT,
        customer_masked_name TEXT NOT NULL,
        preferred_language TEXT,
        attempt_no INTEGER,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );`,
      `CREATE TABLE IF NOT EXISTS conversations (
        id TEXT PRIMARY KEY,
        awb TEXT NOT NULL,
        reason TEXT,
        language TEXT NOT NULL DEFAULT 'en',
        status TEXT NOT NULL,
        state TEXT NOT NULL,
        human_takeover BOOLEAN NOT NULL DEFAULT FALSE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        resolved_at TIMESTAMPTZ
      );`,
      `CREATE TABLE IF NOT EXISTS messages (
        id TEXT PRIMARY KEY,
        conversation_id TEXT NOT NULL,
        role TEXT NOT NULL,
        text TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );`,
      `CREATE TABLE IF NOT EXISTS timeline_events (
        id TEXT PRIMARY KEY,
        awb TEXT NOT NULL,
        type TEXT NOT NULL,
        detail TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );`,
      `CREATE TABLE IF NOT EXISTS audit_logs (
        id TEXT PRIMARY KEY,
        actor TEXT NOT NULL,
        action TEXT NOT NULL,
        target_awb TEXT,
        detail TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );`,
      `CREATE TABLE IF NOT EXISTS policy_configs (
        id TEXT PRIMARY KEY,
        config JSONB NOT NULL,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );`,
    ];

    for (const sql of ddlStatements) {
      await this.runQuery(sql);
    }

    for (const u of this.users.values()) {
      await this.runQuery(
        `INSERT INTO users (id, email, name, role, password_hash, created_at)
         VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT (id) DO NOTHING`,
        [u.id, u.email, u.name, u.role, u.passwordHash, u.createdAt],
      );
    }

    await this.runQuery(
      `INSERT INTO policy_configs (id, config)
       VALUES ('default', $1::jsonb)
       ON CONFLICT (id) DO NOTHING`,
      [JSON.stringify(this.policyConfig)],
    );

    await this.hydrateFromDb();
  }

  private async hydrateFromDb(): Promise<void> {
    const [dbShipments, dbAudit] = await Promise.all([
      this.queryRows<{
        awb: string;
        ndr_id: string | null;
        brand: string | null;
        reason_code: string;
        status: string;
        payment_mode: string;
        cod_amount: string | number | null;
        city: string | null;
        pincode: string | null;
        address_line1: string | null;
        landmark: string | null;
        customer_masked_name: string;
        preferred_language: string | null;
        attempt_no: number | null;
        updated_at: string;
      }>('SELECT * FROM shipments ORDER BY updated_at DESC'),
      this.queryRows<{
        id: string;
        actor: string;
        action: string;
        target_awb: string | null;
        detail: string;
        created_at: string;
      }>(`SELECT * FROM audit_logs WHERE id NOT LIKE 'demo-%' ORDER BY created_at DESC LIMIT 50`),
    ]);

    for (const row of dbShipments ?? []) {
      this.shipments.set(row.awb, {
        awb: row.awb,
        ndrId: row.ndr_id ?? undefined,
        brand: row.brand ?? undefined,
        reasonCode: row.reason_code,
        status: row.status,
        paymentMode: row.payment_mode,
        codAmount: row.cod_amount !== null ? Number(row.cod_amount) : undefined,
        city: row.city ?? undefined,
        pincode: row.pincode ?? undefined,
        addressLine1: row.address_line1 ?? undefined,
        landmark: row.landmark ?? undefined,
        customerMaskedName: row.customer_masked_name || '[NAME]',
        preferredLanguage: row.preferred_language ?? undefined,
        attemptNo: row.attempt_no ?? undefined,
        updatedAt: row.updated_at,
      });
    }

    if (dbAudit && dbAudit.length > 0) {
      this.auditLogs.length = 0;
      for (const a of dbAudit) {
        this.auditLogs.push({
          id: a.id,
          actor: a.actor,
          action: a.action,
          targetAwb: a.target_awb ?? undefined,
          detail: a.detail,
          timestamp: a.created_at,
        });
      }
    }
  }

  async initPostgres(): Promise<boolean> {
    const url = process.env.DATABASE_URL;
    if (!url || !url.startsWith('postgres')) return false;

    const isServerless = Boolean(process.env.VERCEL);

    if (!isServerless) {
      try {
        this.pool = new Pool({ connectionString: url, connectionTimeoutMillis: 4000 } as {
          connectionString?: string;
        });
        await this.ensureSchemaAndSeed();
        return true;
      } catch {
        this.pool = null;
      }
    }

    // Fast HTTPS /sql path (required on Vercel serverless & networks blocking TCP 5432)
    try {
      const parsed = new URL(url);
      if (parsed.hostname.includes('neon.tech')) {
        this.neonHttpUrl = `https://${parsed.hostname}/sql`;
        this.neonConnString = url;
        const ok = await this.runQuery('SELECT 1');
        if (ok) {
          if (!isServerless) {
            await this.ensureSchemaAndSeed();
          } else {
            await this.hydrateFromDb();
          }
          return true;
        }
      }
    } catch {
      // Ignore invalid URL
    }

    this.neonHttpUrl = null;
    this.neonConnString = null;
    return false;
  }

  isPostgresConnected(): boolean {
    return this.pool !== null || this.neonHttpUrl !== null;
  }

  findUserByEmail(email: string): UserRecord | undefined {
    return this.users.get(email.toLowerCase());
  }

  listUsers(): Array<Omit<UserRecord, 'passwordHash'>> {
    return Array.from(this.users.values()).map(({ passwordHash: _p, ...rest }) => rest);
  }

  upsertUser(user: UserRecord): void {
    this.users.set(user.email.toLowerCase(), user);
    if (this.isPostgresConnected()) {
      this.runQuery(
        `INSERT INTO users (id, email, name, role, password_hash, created_at)
         VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, role = EXCLUDED.role`,
        [user.id, user.email, user.name, user.role, user.passwordHash, user.createdAt],
      ).catch(() => {});
    }
  }

  upsertShipment(shipment: ShipmentRecord): void {
    this.shipments.set(shipment.awb, shipment);
    if (this.isPostgresConnected()) {
      this.runQuery(
        `INSERT INTO shipments (awb, ndr_id, brand, reason_code, status, payment_mode, cod_amount, city, pincode, address_line1, landmark, customer_masked_name, preferred_language, attempt_no, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)
         ON CONFLICT (awb) DO UPDATE SET
           status = EXCLUDED.status,
           payment_mode = EXCLUDED.payment_mode,
           city = EXCLUDED.city,
           pincode = EXCLUDED.pincode,
           address_line1 = EXCLUDED.address_line1,
           landmark = EXCLUDED.landmark,
           updated_at = EXCLUDED.updated_at`,
        [
          shipment.awb,
          shipment.ndrId ?? null,
          shipment.brand ?? null,
          shipment.reasonCode,
          shipment.status,
          shipment.paymentMode,
          shipment.codAmount ?? null,
          shipment.city ?? null,
          shipment.pincode ?? null,
          shipment.addressLine1 ?? null,
          shipment.landmark ?? null,
          shipment.customerMaskedName,
          shipment.preferredLanguage ?? null,
          shipment.attemptNo ?? null,
          shipment.updatedAt,
        ],
      ).catch(() => {});
    }
  }

  persistConversation(convo: {
    id: string;
    awb: string;
    reason?: string;
    language: string;
    status: string;
    state: string;
    humanTakeover: boolean;
    createdAt: string;
    resolvedAt?: string | null;
  }): void {
    if (!this.isPostgresConnected()) return;
    this.runQuery(
      `INSERT INTO conversations (id, awb, reason, language, status, state, human_takeover, created_at, resolved_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       ON CONFLICT (id) DO UPDATE SET
         language = EXCLUDED.language,
         status = EXCLUDED.status,
         state = EXCLUDED.state,
         human_takeover = EXCLUDED.human_takeover,
         resolved_at = EXCLUDED.resolved_at`,
      [
        convo.id,
        convo.awb,
        convo.reason ?? null,
        convo.language,
        convo.status,
        convo.state,
        convo.humanTakeover,
        convo.createdAt,
        convo.resolvedAt ?? null,
      ],
    ).catch(() => {});
  }

  persistMessage(msg: {
    id: string;
    conversationId: string;
    role: string;
    text: string;
    createdAt: string;
  }): void {
    if (!this.isPostgresConnected()) return;
    this.runQuery(
      `INSERT INTO messages (id, conversation_id, role, text, created_at)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (id) DO NOTHING`,
      [msg.id, msg.conversationId, msg.role, msg.text, msg.createdAt],
    ).catch(() => {});
  }

  persistTimelineEvent(awb: string, type: string, detail: string, timestamp: string): void {
    if (!this.isPostgresConnected()) return;
    const id = `tl-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    this.runQuery(
      `INSERT INTO timeline_events (id, awb, type, detail, created_at)
       VALUES ($1, $2, $3, $4, $5)`,
      [id, awb, type, detail, timestamp],
    ).catch(() => {});
  }

  getShipment(awb: string): ShipmentRecord | undefined {
    return this.shipments.get(awb);
  }

  listShipments(): ShipmentRecord[] {
    return Array.from(this.shipments.values()).sort((a, b) =>
      b.updatedAt.localeCompare(a.updatedAt),
    );
  }

  addAuditLog(entry: Omit<AuditLogRecord, 'id' | 'timestamp'>): AuditLogRecord {
    const record: AuditLogRecord = {
      id: `audit-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      timestamp: new Date().toISOString(),
      ...entry,
    };
    this.auditLogs.unshift(record);
    if (this.isPostgresConnected()) {
      this.runQuery(
        'INSERT INTO audit_logs (id, actor, action, target_awb, detail, created_at) VALUES ($1, $2, $3, $4, $5, $6)',
        [record.id, record.actor, record.action, record.targetAwb ?? null, record.detail, record.timestamp],
      ).catch(() => {});
    }
    return record;
  }

  listAuditLogs(limit = 50): AuditLogRecord[] {
    return this.auditLogs.slice(0, limit);
  }

  getPolicyConfig(): PolicyConfigRecord {
    return { ...this.policyConfig, blockedWords: [...this.policyConfig.blockedWords] };
  }

  updatePolicyConfig(patch: Partial<PolicyConfigRecord>): PolicyConfigRecord {
    this.policyConfig = {
      ...this.policyConfig,
      ...patch,
      blockedWords: patch.blockedWords ?? this.policyConfig.blockedWords,
    };
    if (this.isPostgresConnected()) {
      this.runQuery(
        `INSERT INTO policy_configs (id, config, updated_at)
         VALUES ('default', $1::jsonb, NOW())
         ON CONFLICT (id) DO UPDATE SET config = EXCLUDED.config, updated_at = NOW()`,
        [JSON.stringify(this.policyConfig)],
      ).catch(() => {});
    }
    return this.getPolicyConfig();
  }
}

export const store = new Store();
