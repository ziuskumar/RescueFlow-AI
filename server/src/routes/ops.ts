import { Router, Request, Response } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { z } from 'zod';
import { NdrAgent, DecisionTraceEntry } from '../lib/agent';
import { getTimeline, recordTimelineEvent } from '../lib/writeback';
import { tms, NdrEvent } from '../lib/tms-client';
import { store } from '../lib/store';
import { requireAuth, requireRole, AuthenticatedRequest } from '../lib/auth';

export interface OpsConversation {
  id: string;
  awb: string;
  reason?: string;
  agent: NdrAgent;
  status: 'active' | 'done' | 'opted_out' | 'no_reply' | 'human_takeover';
  humanTakeover: boolean;
  operatorMessages?: Array<{ role: 'agent' | 'customer'; text: string; timestamp: string }>;
  createdAt: number;
  resolvedAt?: number;
}

export const opsConversations = new Map<string, OpsConversation>();

export function registerOpsConversation(convo: OpsConversation): void {
  opsConversations.set(convo.id, {
    ...convo,
    operatorMessages: convo.operatorMessages ?? [],
  });
}

export function clearOpsConversations(): void {
  opsConversations.clear();
}

function upsertShipmentFromNdr(ndr: NdrEvent) {
  const awb = ndr.awb;
  const reasonCode =
    (typeof ndr.reason_code === 'string' && ndr.reason_code) ||
    (typeof ndr.reason === 'string' && ndr.reason) ||
    'unreachable';

  const record = {
    awb,
    ndrId: ndr.ndr_id ?? ndr.id,
    brand: typeof ndr.brand === 'string' ? ndr.brand : undefined,
    reasonCode,
    status: typeof ndr.status === 'string' ? ndr.status : 'open',
    paymentMode: typeof ndr.payment_mode === 'string' ? ndr.payment_mode : 'COD',
    codAmount: typeof ndr.cod_amount === 'number' ? ndr.cod_amount : undefined,
    city: ndr.address?.city ?? (typeof ndr.city === 'string' ? ndr.city : undefined),
    pincode: ndr.address?.pincode,
    addressLine1: ndr.address?.line1,
    landmark: ndr.address?.landmark,
    customerMaskedName: '[NAME]',
    preferredLanguage: ndr.customer?.preferred_language ?? undefined,
    attemptNo: ndr.attempt_no ?? ndr.attemptCount,
    updatedAt: new Date().toISOString(),
  };
  store.upsertShipment(record);
  return record;
}

function createConversationFromNdr(ndr: NdrEvent): {
  convo: OpsConversation;
  initialReply: string | null;
} {
  const shipment = upsertShipmentFromNdr(ndr);
  const agent = new NdrAgent({
    awb: ndr.awb,
    ndrReason: shipment.reasonCode,
    customerName: ndr.customer?.name,
    customerPhone: ndr.customer?.phone,
    city: shipment.city,
    paymentMode: shipment.paymentMode,
    preferredLanguage: ndr.customer?.preferred_language ?? null,
  });

  const initial = agent.start();
  const id = uuidv4();
  const convo: OpsConversation = {
    id,
    awb: ndr.awb,
    reason: shipment.reasonCode,
    agent,
    status: 'active',
    humanTakeover: false,
    operatorMessages: [],
    createdAt: Date.now(),
  };
  opsConversations.set(id, convo);
  store.persistConversation({
    id,
    awb: ndr.awb,
    reason: shipment.reasonCode,
    language: agent.getLanguage(),
    status: convo.status,
    state: agent.getState(),
    humanTakeover: false,
    createdAt: new Date(convo.createdAt).toISOString(),
  });
  if (initial.reply) {
    store.persistMessage({
      id: `msg-${Date.now()}-init`,
      conversationId: id,
      role: 'agent',
      text: initial.reply,
      createdAt: new Date().toISOString(),
    });
  }
  return { convo, initialReply: initial.reply };
}

export const opsRouter = Router();

// --- Public Customer Chat Endpoints (/chat) ---

const TestNdrSchema = z.object({
  reason_code: z.string().min(1).default('unreachable'),
  language: z.string().optional().default('hinglish'),
  customer_name: z.string().optional().default('Test Customer'),
});

opsRouter.post('/chat/test-ndr', async (req: Request, res: Response) => {
  const parsed = TestNdrSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid test NDR payload' });
    return;
  }

  try {
    const ndr = await tms.createSandboxNdr(parsed.data);
    const { convo, initialReply } = createConversationFromNdr(ndr);
    const shipment = store.getShipment(ndr.awb);

    res.status(201).json({
      conversation_id: convo.id,
      awb: ndr.awb,
      shipment,
      messages: initialReply
        ? [{ role: 'agent', text: initialReply, timestamp: new Date().toISOString() }]
        : [],
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to create sandbox NDR';
    res.status(502).json({ error: message });
  }
});

opsRouter.post('/chat/conversations', async (req: Request, res: Response) => {
  const awb = typeof req.body?.awb === 'string' ? req.body.awb.trim() : '';
  if (!awb) {
    res.status(400).json({ error: 'awb is required' });
    return;
  }

  try {
    const ndr = await tms.getNdr(awb);
    const { convo, initialReply } = createConversationFromNdr(ndr);
    res.status(201).json({
      conversation_id: convo.id,
      awb,
      shipment: store.getShipment(awb),
      messages: initialReply
        ? [{ role: 'agent', text: initialReply, timestamp: new Date().toISOString() }]
        : [],
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to fetch NDR for AWB';
    res.status(502).json({ error: message });
  }
});

// --- Conversations & Messages ---

opsRouter.get('/conversations', (_req: Request, res: Response) => {
  const list = Array.from(opsConversations.values()).map((c) => {
    const msgs = [...c.agent.getMessages(), ...(c.operatorMessages ?? [])];
    const lastMsg = msgs[msgs.length - 1];
    return {
      id: c.id,
      awb: c.awb,
      reason: c.reason ?? store.getShipment(c.awb)?.reasonCode ?? 'unreachable',
      language: c.agent.getLanguage(),
      status: c.status,
      state: c.agent.getState(),
      humanTakeover: c.humanTakeover,
      lastMessage: lastMsg?.text ?? '',
      createdAt: new Date(c.createdAt).toISOString(),
      updatedAt: lastMsg?.timestamp ?? new Date(c.createdAt).toISOString(),
      resolvedAt: c.resolvedAt ? new Date(c.resolvedAt).toISOString() : null,
    };
  });
  res.json({ conversations: list });
});

opsRouter.get('/conversations/:id', (req: Request, res: Response) => {
  const convo = opsConversations.get(String(req.params.id));
  if (!convo) {
    res.status(404).json({ error: 'Conversation not found' });
    return;
  }

  const allMessages = [...convo.agent.getMessages(), ...(convo.operatorMessages ?? [])].sort((a, b) =>
    a.timestamp.localeCompare(b.timestamp),
  );

  res.json({
    id: convo.id,
    awb: convo.awb,
    reason: convo.reason ?? 'unreachable',
    language: convo.agent.getLanguage(),
    status: convo.status,
    state: convo.agent.getState(),
    humanTakeover: convo.humanTakeover,
    messages: allMessages,
    timeline: getTimeline(convo.awb),
    decisionTrace: convo.agent.getDecisionTrace() as DecisionTraceEntry[],
    shipment: store.getShipment(convo.awb) ?? null,
  });
});

const MessageBodySchema = z.object({
  text: z.string().min(1),
  sender: z.enum(['customer', 'operator']).optional().default('customer'),
});

opsRouter.post('/conversations/:id/messages', async (req: Request, res: Response) => {
  const convo = opsConversations.get(String(req.params.id));
  if (!convo) {
    res.status(404).json({ error: 'Conversation not found' });
    return;
  }

  const parsed = MessageBodySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid message payload' });
    return;
  }

  const { text, sender } = parsed.data;
  const nowIso = new Date().toISOString();

  if (sender === 'operator') {
    convo.humanTakeover = true;
    convo.status = 'human_takeover';
    convo.agent.stopForTakeover();
    const entry = { role: 'agent' as const, text, timestamp: nowIso };
    convo.operatorMessages = convo.operatorMessages ?? [];
    convo.operatorMessages.push(entry);
    recordTimelineEvent(convo.awb, 'message_sent', `Operator: ${text}`);
    store.addAuditLog({
      actor: 'operator',
      action: 'operator_reply',
      targetAwb: convo.awb,
      detail: 'Human operator sent reply',
    });
    res.json({ messages: [entry], status: convo.status, state: convo.agent.getState() });
    return;
  }

  if (convo.humanTakeover) {
    const entry = { role: 'customer' as const, text, timestamp: nowIso };
    convo.operatorMessages = convo.operatorMessages ?? [];
    convo.operatorMessages.push(entry);
    recordTimelineEvent(convo.awb, 'message_received', text);
    res.json({ messages: [], status: convo.status, state: convo.agent.getState() });
    return;
  }

  try {
    store.persistMessage({
      id: `msg-${Date.now()}-cust`,
      conversationId: convo.id,
      role: 'customer',
      text,
      createdAt: nowIso,
    });
    const result = await convo.agent.handleMessage(text);
    if (result.state === 'DONE') {
      convo.status = 'done';
      convo.resolvedAt = Date.now();
      const existing = store.getShipment(convo.awb);
      if (existing) {
        store.upsertShipment({ ...existing, status: 'resolved', updatedAt: new Date().toISOString() });
      }
    } else if (result.state === 'OPTED_OUT') {
      convo.status = 'opted_out';
    } else if (result.state === 'ESCALATED') {
      convo.status = 'human_takeover';
      convo.humanTakeover = true;
    }

    if (result.reply) {
      store.persistMessage({
        id: `msg-${Date.now()}-agent`,
        conversationId: convo.id,
        role: 'agent',
        text: result.reply,
        createdAt: new Date().toISOString(),
      });
    }
    store.persistConversation({
      id: convo.id,
      awb: convo.awb,
      reason: convo.reason,
      language: convo.agent.getLanguage(),
      status: convo.status,
      state: result.state,
      humanTakeover: convo.humanTakeover,
      createdAt: new Date(convo.createdAt).toISOString(),
      resolvedAt: convo.resolvedAt ? new Date(convo.resolvedAt).toISOString() : null,
    });

    res.json({
      messages: result.reply
        ? [{ role: 'agent', text: result.reply, timestamp: new Date().toISOString() }]
        : [],
      status: convo.status,
      state: result.state,
      decisionTrace: convo.agent.getDecisionTrace(),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to process message';
    res.status(500).json({ error: message });
  }
});

opsRouter.post('/conversations/:id/takeover', (req: Request, res: Response) => {
  const convo = opsConversations.get(String(req.params.id));
  if (!convo) {
    res.status(404).json({ error: 'Conversation not found' });
    return;
  }

  convo.humanTakeover = true;
  convo.status = 'human_takeover';
  convo.agent.stopForTakeover();
  recordTimelineEvent(convo.awb, 'conversation_closed', 'Human operator took over conversation');
  store.addAuditLog({
    actor: 'operator',
    action: 'human_takeover',
    targetAwb: convo.awb,
    detail: `Takeover activated for conversation ${convo.id}`,
  });

  res.json({
    id: convo.id,
    status: convo.status,
    humanTakeover: true,
  });
});

// --- Shipments ---

opsRouter.get('/shipments', (_req: Request, res: Response) => {
  res.json({ shipments: store.listShipments() });
});

opsRouter.post('/shipments/sync', async (req: Request, res: Response) => {
  const page = Number(req.body?.page ?? 1) || 1;
  const perPage = Number(req.body?.per_page ?? 20) || 20;
  try {
    const list = await tms.listNdrs('open', page, perPage);
    const synced = list.items.map((ndr) => upsertShipmentFromNdr(ndr));
    res.json({ synced: synced.length, total: list.total ?? synced.length, shipments: synced });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to sync NDRs from TMS';
    res.status(502).json({ error: message });
  }
});

opsRouter.get('/shipments/:awb', async (req: Request, res: Response) => {
  const awb = String(req.params.awb);
  let tmsShipment = null;
  try {
    tmsShipment = await tms.getShipment(awb);
  } catch {
    // Fallback to cached store record if TMS is temporarily unreachable
  }

  const cached = store.getShipment(awb) ?? null;
  const conversation = Array.from(opsConversations.values()).find((c) => c.awb === awb);

  if (!cached && !tmsShipment) {
    res.status(404).json({ error: 'Shipment not found' });
    return;
  }

  res.json({
    awb,
    shipment: cached,
    tmsShipment,
    timeline: getTimeline(awb),
    conversationId: conversation?.id ?? null,
  });
});

opsRouter.post('/shipments/:awb/start-recovery', async (req: Request, res: Response) => {
  const awb = String(req.params.awb);
  const existing = Array.from(opsConversations.values()).find((c) => c.awb === awb);
  if (existing) {
    res.json({ conversation_id: existing.id, awb });
    return;
  }

  try {
    const ndr = await tms.getNdr(awb);
    const { convo, initialReply } = createConversationFromNdr(ndr);
    res.status(201).json({
      conversation_id: convo.id,
      awb,
      messages: initialReply ? [{ role: 'agent', text: initialReply }] : [],
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to start recovery';
    res.status(502).json({ error: message });
  }
});

// --- Webhooks ---

opsRouter.post('/webhooks/tms', (req: Request, res: Response) => {
  const payload = req.body as NdrEvent | undefined;
  if (!payload || !payload.awb) {
    res.status(400).json({ error: 'Invalid webhook payload' });
    return;
  }
  const { convo } = createConversationFromNdr(payload);
  res.status(202).json({ accepted: true, conversation_id: convo.id });
});

// --- Metrics & Analytics ---

opsRouter.get('/metrics', (_req: Request, res: Response) => {
  const all = Array.from(opsConversations.values());
  const total = all.length;
  const contacted = all.filter((c) => c.agent.getMessages().length > 0).length;
  const resolvedList = all.filter(
    (c) => c.status === 'done' || c.agent.getState() === 'DONE',
  );
  const resolved = resolvedList.length;
  const rescued_pct = total > 0 ? Number(((resolved / total) * 100).toFixed(1)) : 0;

  let avg_resolution_time_min = 0;
  if (resolved > 0) {
    const totalMinutes = resolvedList.reduce((sum, c) => {
      const end = c.resolvedAt ?? Date.now();
      return sum + Math.max(0, end - c.createdAt) / 60_000;
    }, 0);
    avg_resolution_time_min = Number((totalMinutes / resolved).toFixed(2));
  }

  const pending = all.filter((c) => c.status === 'active').length;
  const human_intervention = all.filter((c) => c.humanTakeover || c.status === 'human_takeover').length;
  const opted_out = all.filter((c) => c.status === 'opted_out').length;

  res.json({
    total,
    contacted,
    resolved,
    rescued_pct,
    avg_resolution_time_min,
    pending,
    human_intervention,
    opted_out,
    tms_configured: Boolean(process.env.TMS_API_KEY && process.env.TMS_BASE_URL),
    db_connected: store.isPostgresConnected(),
  });
});

opsRouter.get('/analytics', (_req: Request, res: Response) => {
  const all = Array.from(opsConversations.values());

  const outcomeCounts: Record<string, number> = {
    resolved: 0,
    active: 0,
    escalated: 0,
    opted_out: 0,
  };
  const languageCounts: Record<string, number> = {
    en: 0,
    hi: 0,
    ta: 0,
    hinglish: 0,
  };

  for (const c of all) {
    if (c.status === 'done') outcomeCounts.resolved += 1;
    else if (c.humanTakeover || c.status === 'human_takeover') outcomeCounts.escalated += 1;
    else if (c.status === 'opted_out') outcomeCounts.opted_out += 1;
    else outcomeCounts.active += 1;

    const lang = c.agent.getLanguage();
    languageCounts[lang] = (languageCounts[lang] ?? 0) + 1;
  }

  res.json({
    total: all.length,
    outcomes: Object.entries(outcomeCounts).map(([name, value]) => ({ name, value })),
    languages: Object.entries(languageCounts).map(([name, value]) => ({ name, value })),
    auditLogs: store.listAuditLogs(20),
  });
});

// --- Settings & Audit ---

opsRouter.get('/settings', requireAuth, (_req: AuthenticatedRequest, res: Response) => {
  res.json({
    policies: store.getPolicyConfig(),
    users: store.listUsers(),
    tms: {
      baseUrl: process.env.TMS_BASE_URL ?? '',
      configured: Boolean(process.env.TMS_API_KEY),
      rateLimitPerMinute: 28,
    },
    gemini: {
      model: process.env.GEMINI_MODEL || 'gemini-2.0-flash',
      configured: Boolean(process.env.GEMINI_API_KEY),
    },
  });
});

opsRouter.put(
  '/settings',
  requireAuth,
  requireRole('admin', 'operator'),
  (req: AuthenticatedRequest, res: Response) => {
    const updated = store.updatePolicyConfig(req.body ?? {});
    store.addAuditLog({
      actor: req.user?.email ?? 'operator',
      action: 'update_settings',
      detail: 'Updated AI recovery policy settings',
    });
    res.json({ policies: updated });
  },
);

opsRouter.get('/audit-logs', (_req: Request, res: Response) => {
  res.json({ logs: store.listAuditLogs(50) });
});
