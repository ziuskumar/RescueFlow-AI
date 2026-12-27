import { Router, Request, Response } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { z } from 'zod';
import { NdrAgent } from '../lib/agent';
import { TmsClient } from '../lib/tms-client';

export interface ConversationState {
  id: string;
  awb: string;
  agent: NdrAgent;
  tmsClient: TmsClient;
  closed: boolean;
}

export const conversations = new Map<string, ConversationState>();

const CreateConversationSchema = z.object({
  awb: z.string().min(1),
  tms_api_key: z.string().min(1),
});

const PostMessageSchema = z.object({
  text: z.string(),
});

export const evalRouter = Router();

evalRouter.post('/conversations', async (req: Request, res: Response) => {
  const parsed = CreateConversationSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid request body', details: parsed.error.flatten() });
    return;
  }

  const { awb, tms_api_key } = parsed.data;
  const baseUrl = process.env.TMS_BASE_URL ?? '';
  const tmsClient = new TmsClient(baseUrl, tms_api_key);

  try {
    const ndr = await tmsClient.getNdr(awb);
    const agent = new NdrAgent(
      {
        awb,
        ndrReason:
          (typeof ndr.reason_code === 'string' && ndr.reason_code) ||
          (typeof ndr.reason === 'string' && ndr.reason) ||
          'unreachable',
        customerName:
          ndr.customer?.name ??
          (typeof ndr.customerName === 'string' ? ndr.customerName : undefined),
        customerPhone:
          ndr.customer?.phone ??
          (typeof ndr.customerPhone === 'string' ? ndr.customerPhone : undefined),
        city:
          ndr.address?.city ??
          (typeof ndr.city === 'string' ? ndr.city : undefined),
        paymentMode:
          typeof ndr.payment_mode === 'string' ? ndr.payment_mode : undefined,
        preferredLanguage: ndr.customer?.preferred_language ?? null,
      },
      { tmsClient },
    );

    const initial = agent.start();
    const conversationId = uuidv4();

    conversations.set(conversationId, {
      id: conversationId,
      awb,
      agent,
      tmsClient,
      closed: initial.closed,
    });

    const messages = initial.reply ? [{ text: initial.reply }] : [];
    res.status(200).json({ conversation_id: conversationId, messages });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to initialize conversation';
    res.status(502).json({ error: message });
  }
});

evalRouter.post('/conversations/:id/messages', async (req: Request, res: Response) => {
  const id = String(req.params.id);
  const convo = conversations.get(id);

  if (!convo || convo.closed) {
    res.status(404).json({ error: 'Conversation not found or closed' });
    return;
  }

  const parsed = PostMessageSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid request body', details: parsed.error.flatten() });
    return;
  }

  try {
    const result = await convo.agent.handleMessage(parsed.data.text);

    if (result.state === 'DONE' || result.state === 'OPTED_OUT' || result.closed) {
      convo.closed = true;
    }

    const messages = result.reply ? [{ text: result.reply }] : [];
    res.status(200).json({ messages });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to process message';
    res.status(500).json({ error: message });
  }
});
