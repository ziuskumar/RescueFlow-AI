import { Router, Request, Response } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { z } from 'zod';
import { NdrAgent, DecisionTraceEntry } from '../lib/agent';
import { getTimeline, recordTimelineEvent } from '../lib/writeback';
import { tms, NdrEvent } from '../lib/tms-client';
import { store } from '../lib/store';
import { requireAuth, requireRole, AuthenticatedRequest } from '../lib/auth';
import { getDemoRecords, isDemoLoaded, loadDemoDataset, resetDemoDataset } from '../lib/demo-seeder';

export interface OpsConversation {
  id: string;
  awb: string;
  reason?: string;
  agent: NdrAgent;
  status: 'active' | 'done' | 'opted_out' | 'no_reply' | 'human_takeover';
  humanTakeover: boolean;
  assignedTo?: string | null;
  internalNotes?: Array<{ text: string; author: string; timestamp: string }>;
  operatorMessages?: Array<{ role: 'agent' | 'customer'; text: string; timestamp: string }>;
  createdAt: number;
  resolvedAt?: number;
}

export const opsConversations = new Map<string, OpsConversation>();

let lastSyncStatus: {
  lastSyncAt: string | null;
  lastSyncCount: number;
  lastSyncError: string | null;
} = {
  lastSyncAt: null,
  lastSyncCount: 0,
  lastSyncError: null,
};

export function registerOpsConversation(convo: OpsConversation): void {
  opsConversations.set(convo.id, {
    ...convo,
    assignedTo: convo.assignedTo ?? null,
    internalNotes: convo.internalNotes ?? [],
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
    assignedTo: null,
    internalNotes: [],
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

function getRangeCutoffMs(range: string): number | null {
  const now = Date.now();
  if (range === '24h') return now - 24 * 60 * 60_000;
  if (range === '7d') return now - 7 * 24 * 60 * 60_000;
  if (range === '30d') return now - 30 * 24 * 60 * 60_000;
  return null;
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

opsRouter.get('/demo/status', (_req: Request, res: Response) => {
  res.json({ active: isDemoLoaded(), count: getDemoRecords().length });
});

opsRouter.post('/demo/load', async (_req: Request, res: Response) => {
  const result = await loadDemoDataset();
  res.json({ loaded: true, ...result });
});

opsRouter.post('/demo/reset', async (_req: Request, res: Response) => {
  const result = await resetDemoDataset();
  res.json({ reset: true, ...result });
});

opsRouter.get('/conversations', async (req: Request, res: Response) => {
  if (String(req.query.source ?? 'real') === 'demo') {
    const demoList = getDemoRecords().map((d) => {
      const lastMsg = d.messages[d.messages.length - 1];
      return {
        id: `demo-conv-${d.awb}`,
        awb: d.awb,
        reason: d.reason,
        language: d.language,
        status: d.outcome === 'rescued' || d.outcome === 'rto_confirmed' ? 'done' : d.outcome,
        state: d.outcome === 'rescued' ? 'DONE' : 'COLLECTING',
        humanTakeover: d.outcome === 'escalated',
        assignedTo: null,
        awaitingResponse: d.outcome === 'awaiting_response',
        lastMessage: lastMsg?.text ?? '',
        createdAt: new Date(d.createdAtMs).toISOString(),
        updatedAt: lastMsg?.timestamp ?? new Date(d.createdAtMs).toISOString(),
        resolvedAt: d.resolvedAtMs ? new Date(d.resolvedAtMs).toISOString() : null,
        source: 'demo',
      };
    });
    res.json({ conversations: demoList });
    return;
  }

  const byId = new Map<string, Record<string, unknown>>();

  if (store.isPostgresConnected()) {
    try {
      const [dbConvos, dbMsgs] = await Promise.all([
        store.queryRows<{
          id: string;
          awb: string;
          reason: string | null;
          language: string;
          status: string;
          state: string;
          human_takeover: boolean;
          created_at: string;
          resolved_at: string | null;
        }>('SELECT * FROM conversations ORDER BY created_at DESC'),
        store.queryRows<{ conversation_id: string; role: string; text: string; created_at: string }>(
          'SELECT conversation_id, role, text, created_at FROM messages ORDER BY created_at ASC',
        ),
      ]);

      const msgsMap = new Map<string, Array<{ role: string; text: string; created_at: string }>>();
      for (const m of dbMsgs ?? []) {
        const arr = msgsMap.get(m.conversation_id) ?? [];
        arr.push(m);
        msgsMap.set(m.conversation_id, arr);
      }

      for (const c of dbConvos ?? []) {
        const msgs = msgsMap.get(c.id) ?? [];
        const lastMsg = msgs[msgs.length - 1];
        byId.set(c.id, {
          id: c.id,
          awb: c.awb,
          reason: c.reason ?? 'unreachable',
          language: c.language ?? 'en',
          status: c.status,
          state: c.state,
          humanTakeover: c.human_takeover,
          assignedTo: null,
          awaitingResponse: c.status === 'active' && lastMsg?.role === 'agent',
          lastMessage: lastMsg?.text ?? '',
          createdAt: c.created_at,
          updatedAt: lastMsg?.created_at ?? c.created_at,
          resolvedAt: c.resolved_at ?? null,
        });
      }
    } catch {
      // Fallback to in-memory
    }
  }

  for (const c of opsConversations.values()) {
    const msgs = [...c.agent.getMessages(), ...(c.operatorMessages ?? [])];
    const lastMsg = msgs[msgs.length - 1];
    const awaitingResponse =
      c.status === 'active' && lastMsg?.role === 'agent';
    byId.set(c.id, {
      id: c.id,
      awb: c.awb,
      reason: c.reason ?? store.getShipment(c.awb)?.reasonCode ?? 'unreachable',
      language: c.agent.getLanguage(),
      status: c.status,
      state: c.agent.getState(),
      humanTakeover: c.humanTakeover,
      assignedTo: c.assignedTo ?? null,
      awaitingResponse,
      lastMessage: lastMsg?.text ?? '',
      createdAt: new Date(c.createdAt).toISOString(),
      updatedAt: lastMsg?.timestamp ?? new Date(c.createdAt).toISOString(),
      resolvedAt: c.resolvedAt ? new Date(c.resolvedAt).toISOString() : null,
    });
  }
  res.json({ conversations: Array.from(byId.values()) });
});

opsRouter.get('/conversations/:id', async (req: Request, res: Response) => {
  const reqId = String(req.params.id);
  if (reqId.startsWith('demo-conv-')) {
    const awb = reqId.slice('demo-conv-'.length);
    const d = getDemoRecords().find((r) => r.awb === awb);
    if (!d) {
      res.status(404).json({ error: 'Demo conversation not found' });
      return;
    }
    res.json({
      id: reqId,
      awb: d.awb,
      reason: d.reason,
      language: d.language,
      status: d.outcome === 'rescued' || d.outcome === 'rto_confirmed' ? 'done' : d.outcome,
      state: d.outcome === 'rescued' ? 'DONE' : 'COLLECTING',
      humanTakeover: d.outcome === 'escalated',
      assignedTo: null,
      internalNotes: [],
      slots: {},
      messages: d.messages,
      timeline: d.timeline,
      decisionTrace: [],
      shipment: {
        awb: d.awb,
        paymentMode: d.paymentMode,
        city: d.city,
        pincode: d.pincode,
        status: d.outcome,
      },
      source: 'demo',
    });
    return;
  }

  const convo = opsConversations.get(reqId);
  if (!convo && store.isPostgresConnected()) {
    try {
      const dbConv = await store.queryRows<{
        id: string;
        awb: string;
        reason: string | null;
        language: string;
        status: string;
        state: string;
        human_takeover: boolean;
      }>('SELECT * FROM conversations WHERE id = $1 LIMIT 1', [reqId]);
      if (dbConv && dbConv.length > 0) {
        const c = dbConv[0];
        const [dbMsgs, dbTimeline] = await Promise.all([
          store.queryRows<{ role: 'agent' | 'customer'; text: string; created_at: string }>(
            'SELECT role, text, created_at FROM messages WHERE conversation_id = $1 ORDER BY created_at ASC',
            [reqId],
          ),
          store.queryRows<{ type: string; detail: string; created_at: string }>(
            'SELECT type, detail, created_at FROM timeline_events WHERE awb = $1 ORDER BY created_at ASC',
            [c.awb],
          ),
        ]);
        res.json({
          id: c.id,
          awb: c.awb,
          reason: c.reason ?? 'unreachable',
          language: c.language ?? 'en',
          status: c.status,
          state: c.state,
          humanTakeover: c.human_takeover,
          assignedTo: null,
          internalNotes: [],
          slots: {},
          messages: (dbMsgs ?? []).map((m) => ({
            role: m.role === 'customer' ? 'customer' : 'agent',
            text: m.text,
            timestamp: m.created_at,
          })),
          timeline: (dbTimeline ?? []).map((t) => ({
            type: t.type,
            detail: t.detail,
            timestamp: t.created_at,
          })),
          decisionTrace: [],
          shipment: store.getShipment(c.awb) ?? null,
        });
        return;
      }
    } catch {
      // Fallback to 404
    }
  }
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
    assignedTo: convo.assignedTo ?? null,
    internalNotes: convo.internalNotes ?? [],
    slots: convo.agent.getSlots(),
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
    store.persistMessage({
      id: `msg-${Date.now()}-op`,
      conversationId: convo.id,
      role: 'operator',
      text,
      createdAt: nowIso,
    });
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

opsRouter.post('/conversations/:id/assign', (req: Request, res: Response) => {
  const convo = opsConversations.get(String(req.params.id));
  if (!convo) {
    res.status(404).json({ error: 'Conversation not found' });
    return;
  }
  const assignee = typeof req.body?.operator === 'string' ? req.body.operator.trim() : null;
  convo.assignedTo = assignee;
  store.addAuditLog({
    actor: 'operator',
    action: 'assign_operator',
    targetAwb: convo.awb,
    detail: assignee ? `Assigned to ${assignee}` : 'Unassigned operator',
  });
  res.json({ id: convo.id, assignedTo: convo.assignedTo });
});

opsRouter.post('/conversations/:id/resolve', (req: Request, res: Response) => {
  const convo = opsConversations.get(String(req.params.id));
  if (!convo) {
    res.status(404).json({ error: 'Conversation not found' });
    return;
  }
  convo.status = 'done';
  convo.resolvedAt = Date.now();
  const existing = store.getShipment(convo.awb);
  if (existing) {
    store.upsertShipment({ ...existing, status: 'resolved', updatedAt: new Date().toISOString() });
  }
  recordTimelineEvent(convo.awb, 'conversation_closed', 'Resolved by human operator');
  store.addAuditLog({
    actor: 'operator',
    action: 'resolve_intervention',
    targetAwb: convo.awb,
    detail: `Marked conversation ${convo.id} resolved`,
  });
  res.json({ id: convo.id, status: convo.status });
});

opsRouter.post('/conversations/:id/note', (req: Request, res: Response) => {
  const convo = opsConversations.get(String(req.params.id));
  if (!convo) {
    res.status(404).json({ error: 'Conversation not found' });
    return;
  }
  const text = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
  const author = typeof req.body?.author === 'string' ? req.body.author : 'operator';
  if (!text) {
    res.status(400).json({ error: 'Note text is required' });
    return;
  }
  convo.internalNotes = convo.internalNotes ?? [];
  const note = { text, author, timestamp: new Date().toISOString() };
  convo.internalNotes.push(note);
  res.status(201).json({ note, internalNotes: convo.internalNotes });
});

// --- Shipments ---

opsRouter.get('/shipments', (req: Request, res: Response) => {
  const awbQuery = String(req.query.awb ?? '').trim().toLowerCase();
  const statusFilter = String(req.query.status ?? 'all').toLowerCase();
  const reasonFilter = String(req.query.reason ?? 'all').toLowerCase();
  const paymentFilter = String(req.query.payment ?? 'all').toLowerCase();
  const page = Math.max(1, Number(req.query.page ?? 1) || 1);
  const perPage = Math.max(1, Math.min(100, Number(req.query.per_page ?? 20) || 20));

  let items = store.listShipments();
  if (awbQuery) {
    items = items.filter((s) => s.awb.toLowerCase().includes(awbQuery));
  }
  if (statusFilter !== 'all') {
    items = items.filter((s) => s.status.toLowerCase() === statusFilter);
  }
  if (reasonFilter !== 'all') {
    items = items.filter((s) => s.reasonCode.toLowerCase().includes(reasonFilter));
  }
  if (paymentFilter !== 'all') {
    items = items.filter((s) => s.paymentMode.toLowerCase() === paymentFilter);
  }

  const total = items.length;
  const start = (page - 1) * perPage;
  const paged = items.slice(start, start + perPage);

  res.json({
    shipments: paged,
    total,
    page,
    per_page: perPage,
  });
});

opsRouter.post('/shipments/sync', async (req: Request, res: Response) => {
  const page = Number(req.body?.page ?? 1) || 1;
  const perPage = Number(req.body?.per_page ?? 20) || 20;
  try {
    const list = await tms.listNdrs('open', page, perPage);
    const synced = list.items.map((ndr) => upsertShipmentFromNdr(ndr));
    lastSyncStatus = {
      lastSyncAt: new Date().toISOString(),
      lastSyncCount: synced.length,
      lastSyncError: null,
    };
    store.addAuditLog({
      actor: 'system',
      action: 'tms_sync',
      detail: `Synchronized ${synced.length} open NDRs from TMS`,
    });
    res.json({ synced: synced.length, total: list.total ?? synced.length, shipments: synced });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to sync NDRs from TMS';
    lastSyncStatus = {
      ...lastSyncStatus,
      lastSyncError: message,
    };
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

opsRouter.get('/metrics', async (_req: Request, res: Response) => {
  const convMap = new Map<
    string,
    {
      id: string;
      awb: string;
      reason: string;
      status: string;
      humanTakeover: boolean;
      contacted: boolean;
      isRto: boolean;
      createdAtMs: number;
      resolvedAtMs: number | null;
    }
  >();

  if (store.isPostgresConnected()) {
    try {
      const [dbConvos, dbMsgs] = await Promise.all([
        store.queryRows<{
          id: string;
          awb: string;
          reason: string | null;
          status: string;
          human_takeover: boolean;
          created_at: string;
          resolved_at: string | null;
        }>('SELECT * FROM conversations'),
        store.queryRows<{ conversation_id: string }>('SELECT DISTINCT conversation_id FROM messages'),
      ]);
      const contactedSet = new Set((dbMsgs ?? []).map((m) => m.conversation_id));
      for (const c of dbConvos ?? []) {
        const ts = Date.parse(c.created_at);
        const rts = c.resolved_at ? Date.parse(c.resolved_at) : NaN;
        convMap.set(c.id, {
          id: c.id,
          awb: c.awb,
          reason: c.reason ?? 'unreachable',
          status: c.status,
          humanTakeover: c.human_takeover,
          contacted: contactedSet.has(c.id),
          isRto: false,
          createdAtMs: Number.isNaN(ts) ? Date.now() : ts,
          resolvedAtMs: Number.isNaN(rts) ? null : rts,
        });
      }
    } catch {
      // Fallback to in-memory
    }
  }

  for (const c of opsConversations.values()) {
    convMap.set(c.id, {
      id: c.id,
      awb: c.awb,
      reason: c.reason ?? 'unreachable',
      status: c.status,
      humanTakeover: c.humanTakeover,
      contacted: c.agent.getMessages().length > 0,
      isRto: c.status === 'done' && c.agent.getSlots().rto_reason !== null,
      createdAtMs: c.createdAt,
      resolvedAtMs: c.resolvedAt ?? null,
    });
  }

  const all = Array.from(convMap.values());
  const total = all.length;
  const contacted = all.filter((c) => c.contacted).length;
  const resolvedList = all.filter((c) => c.status === 'done');
  const resolved = resolvedList.length;
  const rescued_pct = total > 0 ? Number(((resolved / total) * 100).toFixed(1)) : 0;

  let avg_resolution_time_min = 0;
  if (resolved > 0) {
    const totalMinutes = resolvedList.reduce((sum, c) => {
      const end = c.resolvedAtMs ?? Date.now();
      return sum + Math.max(0, end - c.createdAtMs) / 60_000;
    }, 0);
    avg_resolution_time_min = Number((totalMinutes / resolved).toFixed(2));
  }

  const pending = all.filter((c) => c.status === 'active').length;
  const human_intervention = all.filter((c) => c.humanTakeover || c.status === 'human_takeover').length;
  const opted_out = all.filter((c) => c.status === 'opted_out').length;
  const rto_confirmed = all.filter((c) => c.isRto).length;

  const priority_queue = all
    .filter((c) => c.status !== 'done' && c.status !== 'opted_out')
    .sort((a, b) => {
      if (a.humanTakeover !== b.humanTakeover) return a.humanTakeover ? -1 : 1;
      return b.createdAtMs - a.createdAtMs;
    })
    .slice(0, 50)
    .map((c) => ({
      id: c.id,
      awb: c.awb,
      customer: '[NAME]',
      reason: c.reason,
      status: c.humanTakeover ? 'escalated' : c.status,
      priority: c.humanTakeover ? 'high' : 'normal',
      updatedAt: new Date(c.createdAtMs).toISOString(),
    }));

  const recent_activity = store.listAuditLogs(15);

  res.json({
    total,
    total_shipments: store.listShipments().length,
    contacted,
    resolved,
    rescued_pct,
    avg_resolution_time_min,
    pending,
    human_intervention,
    opted_out,
    rto_confirmed,
    priority_queue,
    recent_activity,
    tms_configured: Boolean(process.env.TMS_API_KEY && process.env.TMS_BASE_URL),
    tms_last_sync_at: lastSyncStatus.lastSyncAt,
    tms_last_sync_count: lastSyncStatus.lastSyncCount,
    tms_last_sync_error: lastSyncStatus.lastSyncError,
    db_connected: store.isPostgresConnected(),
  });
});

function normalizeReasonLabel(raw: string): string {
  const r = raw.toLowerCase();
  if (r.includes('unreachable') || r.includes('not_reachable')) return 'Customer unreachable';
  if (r.includes('unavailable')) return 'Customer unavailable';
  if (r.includes('incomplete')) return 'Incomplete address';
  if (r.includes('address') || r.includes('wrong')) return 'Incorrect address';
  if (r.includes('refus') || r.includes('not_ordered')) return 'Delivery refusal';
  return 'Other';
}

opsRouter.get('/analytics', async (req: Request, res: Response) => {
  const range = String(req.query.range ?? 'all');
  const source = String(req.query.source ?? 'real') === 'demo' ? 'demo' : 'real';
  const cutoff = getRangeCutoffMs(range);

  // Merge persisted DB records (when Postgres/Neon is connected) with live in-memory records
  interface UnifiedAwbRecord {
    awb: string;
    reason: string;
    language: string;
    status: string;
    humanTakeover: boolean;
    contacted: boolean;
    responded: boolean;
    confirmed: boolean;
    tmsVerified: boolean;
    isRto: boolean;
    createdAtMs: number;
    resolvedAtMs: number | null;
  }

  const byAwb = new Map<string, UnifiedAwbRecord>();

  if (source === 'demo') {
    for (const d of getDemoRecords()) {
      const hasCustomerMsg = d.messages.some((m) => m.role === 'customer');
      const isResolved = d.outcome === 'rescued' || d.outcome === 'rto_confirmed';
      byAwb.set(d.awb, {
        awb: d.awb,
        reason: d.reason,
        language: d.language,
        status:
          d.outcome === 'rescued' || d.outcome === 'rto_confirmed'
            ? 'done'
            : d.outcome === 'escalated'
              ? 'human_takeover'
              : d.outcome === 'opted_out'
                ? 'opted_out'
                : 'active',
        humanTakeover: d.outcome === 'escalated',
        contacted: d.messages.length > 0,
        responded: hasCustomerMsg,
        confirmed: isResolved,
        tmsVerified: isResolved,
        isRto: d.outcome === 'rto_confirmed',
        createdAtMs: d.createdAtMs,
        resolvedAtMs: d.resolvedAtMs,
      });
    }
  } else {
  // 1. Seed from persisted shipments in store / Neon DB
  if (store.isPostgresConnected()) {
    try {
      const [dbShipments, dbConvos, dbMsgs, dbTimeline] = await Promise.all([
        store.queryRows<{
          awb: string;
          reason_code: string;
          status: string;
          preferred_language: string | null;
          updated_at: string;
        }>('SELECT awb, reason_code, status, preferred_language, updated_at FROM shipments'),
        store.queryRows<{
          id: string;
          awb: string;
          reason: string | null;
          language: string;
          status: string;
          human_takeover: boolean;
          created_at: string;
          resolved_at: string | null;
        }>('SELECT id, awb, reason, language, status, human_takeover, created_at, resolved_at FROM conversations'),
        store.queryRows<{ conversation_id: string; role: string }>(
          'SELECT conversation_id, role FROM messages',
        ),
        store.queryRows<{ awb: string; type: string }>('SELECT awb, type FROM timeline_events'),
      ]);

      const msgsByConv = new Map<string, { contacted: boolean; responded: boolean }>();
      for (const m of dbMsgs ?? []) {
        const entry = msgsByConv.get(m.conversation_id) ?? { contacted: false, responded: false };
        if (m.role === 'agent' || m.role === 'operator') entry.contacted = true;
        if (m.role === 'customer') entry.responded = true;
        msgsByConv.set(m.conversation_id, entry);
      }

      const verifiedAwbs = new Set<string>();
      for (const t of dbTimeline ?? []) {
        if (t.type === 'tms_verified') verifiedAwbs.add(t.awb);
      }

      for (const s of dbShipments ?? []) {
        const ts = Date.parse(s.updated_at);
        const createdAtMs = Number.isNaN(ts) ? Date.now() : ts;
        byAwb.set(s.awb, {
          awb: s.awb,
          reason: s.reason_code || 'unreachable',
          language: s.preferred_language || 'en',
          status: s.status === 'resolved' ? 'done' : 'open',
          humanTakeover: false,
          contacted: false,
          responded: false,
          confirmed: s.status === 'resolved',
          tmsVerified: verifiedAwbs.has(s.awb) || s.status === 'resolved',
          isRto: false,
          createdAtMs,
          resolvedAtMs: null,
        });
      }

      for (const c of dbConvos ?? []) {
        const ts = Date.parse(c.created_at);
        const createdAtMs = Number.isNaN(ts) ? Date.now() : ts;
        const resTs = c.resolved_at ? Date.parse(c.resolved_at) : NaN;
        const resolvedAtMs = !Number.isNaN(resTs) ? resTs : null;
        const msgFlags = msgsByConv.get(c.id) ?? { contacted: true, responded: false };
        const isDone = c.status === 'done';
        byAwb.set(c.awb, {
          awb: c.awb,
          reason: c.reason || 'unreachable',
          language: c.language || 'en',
          status: c.status,
          humanTakeover: c.human_takeover,
          contacted: msgFlags.contacted,
          responded: msgFlags.responded,
          confirmed: isDone,
          tmsVerified: verifiedAwbs.has(c.awb) || isDone,
          isRto: false,
          createdAtMs,
          resolvedAtMs,
        });
      }
    } catch {
      // Fallback to in-memory records if DB query fails
    }
  }

  // 2. Overlay in-memory shipments
  for (const s of store.listShipments()) {
    if (!byAwb.has(s.awb)) {
      const ts = Date.parse(s.updatedAt);
      byAwb.set(s.awb, {
        awb: s.awb,
        reason: s.reasonCode || 'unreachable',
        language: s.preferredLanguage || 'en',
        status: s.status === 'resolved' ? 'done' : 'open',
        humanTakeover: false,
        contacted: false,
        responded: false,
        confirmed: s.status === 'resolved',
        tmsVerified: s.status === 'resolved',
        isRto: false,
        createdAtMs: Number.isNaN(ts) ? Date.now() : ts,
        resolvedAtMs: null,
      });
    }
  }

  // 3. Overlay live in-memory conversations (highest freshness)
  for (const c of opsConversations.values()) {
    const msgs = c.agent.getMessages();
    const timeline = getTimeline(c.awb);
    const hasAgentMsg = msgs.some((m) => m.role === 'agent');
    const hasCustomerReply = msgs.some((m) => m.role === 'customer');
    const isRto = c.status === 'done' && Boolean(c.agent.getSlots().rto_reason);
    const tmsVerified = timeline.some((t) => t.type === 'tms_verified') || c.status === 'done';
    byAwb.set(c.awb, {
      awb: c.awb,
      reason: c.reason ?? 'unreachable',
      language: c.agent.getLanguage(),
      status: c.status,
      humanTakeover: c.humanTakeover,
      contacted: hasAgentMsg,
      responded: hasCustomerReply,
      confirmed: c.status === 'done' || c.agent.getState() === 'CONFIRMING',
      tmsVerified,
      isRto,
      createdAtMs: c.createdAt,
      resolvedAtMs: c.resolvedAt ?? null,
    });
  }
  }

  const uniqueConvos = Array.from(byAwb.values()).filter((r) =>
    cutoff === null ? true : r.createdAtMs >= cutoff,
  );

  const outcomeCounts: Record<string, number> = {
    Rescued: 0,
    Active: 0,
    'Awaiting response': 0,
    Escalated: 0,
    'RTO confirmed': 0,
    'Opted out': 0,
  };
  const languageCounts: Record<string, number> = {
    English: 0,
    Hindi: 0,
    Hinglish: 0,
    Tamil: 0,
  };
  const reasonCounts: Record<string, number> = {
    'Customer unreachable': 0,
    'Customer unavailable': 0,
    'Incorrect address': 0,
    'Incomplete address': 0,
    'Delivery refusal': 0,
    Other: 0,
  };
  const timeBuckets: Record<string, number> = {
    '< 1 min': 0,
    '1–5 min': 0,
    '5–15 min': 0,
    '15+ min': 0,
  };

  let contactedCount = 0;
  let respondedCount = 0;
  let confirmedCount = 0;
  let tmsSuccessCount = 0;
  let totalResolutionMin = 0;
  let resolvedDurationCount = 0;

  for (const r of uniqueConvos) {
    if (r.contacted) contactedCount += 1;
    if (r.responded) respondedCount += 1;
    if (r.confirmed) confirmedCount += 1;
    if (r.tmsVerified) tmsSuccessCount += 1;

    if (r.isRto) {
      outcomeCounts['RTO confirmed'] += 1;
    } else if (r.status === 'done') {
      outcomeCounts.Rescued += 1;
      if (r.resolvedAtMs !== null && r.resolvedAtMs >= r.createdAtMs) {
        const mins = (r.resolvedAtMs - r.createdAtMs) / 60_000;
        totalResolutionMin += mins;
        resolvedDurationCount += 1;
        if (mins < 1) timeBuckets['< 1 min'] += 1;
        else if (mins < 5) timeBuckets['1–5 min'] += 1;
        else if (mins < 15) timeBuckets['5–15 min'] += 1;
        else timeBuckets['15+ min'] += 1;
      }
    } else if (r.humanTakeover || r.status === 'human_takeover') {
      outcomeCounts.Escalated += 1;
    } else if (r.status === 'opted_out') {
      outcomeCounts['Opted out'] += 1;
    } else if (r.contacted && !r.responded) {
      outcomeCounts['Awaiting response'] += 1;
    } else {
      outcomeCounts.Active += 1;
    }

    const langKey =
      r.language === 'hi'
        ? 'Hindi'
        : r.language === 'ta'
          ? 'Tamil'
          : r.language === 'hinglish'
            ? 'Hinglish'
            : 'English';
    languageCounts[langKey] += 1;

    const reasonLabel = normalizeReasonLabel(r.reason);
    reasonCounts[reasonLabel] = (reasonCounts[reasonLabel] ?? 0) + 1;
  }

  const totalUnique = uniqueConvos.length;
  const recoveryRate =
    totalUnique > 0 ? Number(((outcomeCounts.Rescued / totalUnique) * 100).toFixed(1)) : 0;
  const responseRate =
    contactedCount > 0 ? Number(((respondedCount / contactedCount) * 100).toFixed(1)) : 0;
  const interventionRate =
    totalUnique > 0 ? Number(((outcomeCounts.Escalated / totalUnique) * 100).toFixed(1)) : 0;
  const avgRecoveryTimeMin =
    resolvedDurationCount > 0
      ? Number((totalResolutionMin / resolvedDurationCount).toFixed(2))
      : 0;

  // Group time-series by IST calendar day
  const dayBuckets = new Map<
    string,
    { date: string; totalNdrs: number; rescued: number; failedOrRto: number }
  >();
  for (const r of uniqueConvos) {
    const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(
      new Date(r.createdAtMs),
    );
    const bucket = dayBuckets.get(day) ?? {
      date: day,
      totalNdrs: 0,
      rescued: 0,
      failedOrRto: 0,
    };
    bucket.totalNdrs += 1;
    if (r.status === 'done' && !r.isRto) bucket.rescued += 1;
    else if (r.isRto || r.status === 'opted_out' || r.status === 'no_reply') bucket.failedOrRto += 1;
    dayBuckets.set(day, bucket);
  }

  const pct = (count: number) =>
    totalUnique > 0 ? Number(((count / totalUnique) * 100).toFixed(1)) : 0;

  const funnel = [
    { stage: 'NDR detected', count: totalUnique, conversionPct: totalUnique > 0 ? 100 : 0 },
    { stage: 'Customer contacted', count: contactedCount, conversionPct: pct(contactedCount) },
    { stage: 'Customer responded', count: respondedCount, conversionPct: pct(respondedCount) },
    { stage: 'Action confirmed', count: confirmedCount, conversionPct: pct(confirmedCount) },
    { stage: 'TMS write-back', count: tmsSuccessCount, conversionPct: pct(tmsSuccessCount) },
  ];

  res.json({
    range,
    source,
    demoLoaded: isDemoLoaded(),
    total: totalUnique,
    kpis: {
      totalNdrs: totalUnique,
      rescued: outcomeCounts.Rescued,
      recoveryRate,
      active: outcomeCounts.Active,
      awaitingResponse: outcomeCounts['Awaiting response'],
      escalated: outcomeCounts.Escalated,
      rtoConfirmed: outcomeCounts['RTO confirmed'],
      avgRecoveryTimeMin,
      responseRate,
      interventionRate,
    },
    timeSeries: Array.from(dayBuckets.values()).sort((a, b) => a.date.localeCompare(b.date)),
    outcomes: Object.entries(outcomeCounts).map(([name, value]) => ({ name, value })),
    reasons: Object.entries(reasonCounts).map(([name, value]) => ({
      name,
      value,
      pct: pct(value),
    })),
    languages: Object.entries(languageCounts).map(([name, value]) => ({ name, value })),
    funnel,
    recoveryTimeBuckets: Object.entries(timeBuckets).map(([bucket, count]) => ({
      bucket,
      count,
    })),
    auditLogs: store.listAuditLogs(25),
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
      lastSyncAt: lastSyncStatus.lastSyncAt,
      lastSyncCount: lastSyncStatus.lastSyncCount,
      lastSyncError: lastSyncStatus.lastSyncError,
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
