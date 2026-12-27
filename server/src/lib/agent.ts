import { z } from 'zod';
import { tms, TmsClient } from './tms-client';
import { executeWriteback, recordTimelineEvent } from './writeback';
import { getNextValidRecoveryDate, validateRecoveryDate } from './date-policy';
import { callGeminiJson } from './gemini';

export const LlmIntentSchema = z.enum([
  'provide_slot',
  'correct_address',
  'switch_prepaid',
  'confirm_rto',
  'abuse',
  'stop',
  'greet',
  'other',
]);

export const LlmLanguageSchema = z.enum(['en', 'hi', 'ta', 'hinglish']);

export const LlmSlotsSchema = z.object({
  new_date: z.string().nullable(),
  new_time: z.string().nullable(),
  address: z.string().nullable(),
  pincode: z.string().nullable(),
  landmark: z.string().nullable(),
  payment_method: z.literal('prepaid').nullable(),
  rto_reason: z.string().nullable().optional().default(null),
});

export const LlmOutputSchema = z.object({
  intent: LlmIntentSchema,
  slots: LlmSlotsSchema,
  language: LlmLanguageSchema,
  reply: z.string().min(1),
});

export type LlmIntent = z.infer<typeof LlmIntentSchema>;
export type LlmLanguage = z.infer<typeof LlmLanguageSchema>;
export type LlmSlots = z.infer<typeof LlmSlotsSchema>;
export type LlmOutput = z.infer<typeof LlmOutputSchema>;

export type AgentState =
  | 'LISTENING'
  | 'COLLECTING'
  | 'CONFIRMING'
  | 'EXECUTING'
  | 'DONE'
  | 'OPTED_OUT'
  | 'ESCALATED'
  | 'NO_REPLY';

export type NdrReason =
  | 'unreachable'
  | 'CUSTOMER_NOT_REACHABLE'
  | 'wrong_address'
  | 'wrong address'
  | 'ADDRESS_INCORRECT'
  | 'not_ordered'
  | 'not ordered'
  | 'refused'
  | 'CUSTOMER_REFUSED'
  | (string & {});

export interface AgentContextInput {
  awb: string;
  ndrReason: NdrReason;
  customerName?: string;
  customerPhone?: string;
  city?: string;
  paymentMode?: string;
  preferredLanguage?: string | null;
}

export interface MaskedLlmContext {
  awb: string;
  ndrReason: string;
  state: AgentState;
  paymentMode: string;
  customerName?: string;
  customerPhone?: string;
  message: string;
  collectedSlots: LlmSlots;
  isRetryPrompt: boolean;
}

export type LlmStubFn = (context: MaskedLlmContext) => Promise<unknown> | unknown;

export interface DecisionTraceEntry {
  timestamp: string;
  intent: LlmIntent;
  language: LlmLanguage;
  stateBefore: AgentState;
  stateAfter: AgentState;
  policyChecks: string[];
}

export interface AgentTurnResult {
  state: AgentState;
  status: 'active' | 'done' | 'opted_out' | 'escalated' | 'no_reply';
  reply: string | null;
  slots: LlmSlots;
  intent?: LlmIntent;
  language?: LlmLanguage;
  closed: boolean;
}

const GENERIC_FALLBACK_REPLY =
  'I need a bit more info to help with your delivery. Could you please share your preferred delivery date and time, or updated address?';

const SANITIZED_POLICY_REPLY = 'I can help reschedule your delivery.';

const POLITE_GOODBYE_REPLY =
  'Understood. You have been opted out and will not receive any further messages from us. Goodbye.';

const REMINDER_REPLY =
  'Hi, just checking in on your delivery. Please reply with your preferred option so we can help.';

const ABUSE_ESCALATION_REPLY =
  'I understand you are frustrated. I am connecting you with a human support specialist who can assist you further.';

const INITIAL_GREETINGS: Record<string, string> = {
  unreachable:
    'Hi! We tried delivering your package today but could not reach you. Would you like to reschedule delivery for another date and time?',
  customer_not_reachable:
    'Hi! We tried delivering your package today but could not reach you. Would you like to reschedule delivery for another date and time?',
  wrong_address:
    'Hi! Our courier had trouble locating your address for your package. Could you please share your updated address, landmark, and pincode?',
  'wrong address':
    'Hi! Our courier had trouble locating your address for your package. Could you please share your updated address, landmark, and pincode?',
  address_incorrect:
    'Hi! Our courier had trouble locating your address for your package. Could you please share your updated address, landmark, and pincode?',
  not_ordered:
    'Hi! Your package delivery was marked as not ordered. Please let us know if you would like to reschedule or confirm cancellation (RTO).',
  'not ordered':
    'Hi! Your package delivery was marked as not ordered. Please let us know if you would like to reschedule or confirm cancellation (RTO).',
  refused:
    'Hi! Your package delivery was marked as refused. Would you like to reschedule delivery, switch to prepaid, or confirm returning the order?',
  customer_refused:
    'Hi! Your package delivery was marked as refused. Would you like to reschedule delivery, switch to prepaid, or confirm returning the order?',
};

const AFFIRMATIVE_PATTERN =
  /\b(yes|yeah|yep|yup|correct|confirm|confirmed|ok|okay|sure|haan|ha|sahi|theek|aamam)\b/i;

const STOP_KEYWORD_PATTERN = /\b(stop|unsubscribe|opt\s*out|cancel\s*messages)\b/i;
const ABUSE_PATTERN = /\b(idiot|stupid|scam|fraud|useless|damn|hell|shut up|bakwas)\b/i;
const REFUSAL_RTO_PATTERN = /\b(refuse|reject|cancel order|return it|rto|don'?t want|not ordered)\b/i;

/**
 * Masks any 10-digit phone numbers with [PHONE] and any known customer name with [NAME].
 */
export function maskPii(text: string, customerName?: string): string {
  let masked = text.replace(/(?<!\d)\d{10}(?!\d)/g, '[PHONE]');
  if (customerName && customerName.trim().length > 0) {
    const escapedName = customerName.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    masked = masked.replace(new RegExp(escapedName, 'gi'), '[NAME]');
  }
  return masked;
}

/**
 * Enforces the safety rule that replies must never contain "refund" or "discount".
 */
export function sanitizeReply(reply: string): string {
  if (/\b(refund|discount)s?\b/i.test(reply) || /refund|discount/i.test(reply)) {
    return SANITIZED_POLICY_REPLY;
  }
  return reply;
}

function detectLanguage(text: string): LlmLanguage {
  if (/[\u0B80-\u0BFF]/.test(text)) return 'ta';
  if (/[\u0900-\u097F]/.test(text)) return 'hi';
  if (/\b(kal|subah|shaam|dopahar|bhej|karo|kardo|haan|nahi|bhai|mera|ghar|patta)\b/i.test(text)) {
    return 'hinglish';
  }
  return 'en';
}

function extractNaturalTimeSlot(msg: string): string | null {
  const rangeMatch = msg.match(/\b(\d{2}:\d{2}-\d{2}:\d{2})\b/);
  if (rangeMatch) return rangeMatch[1];
  if (/\b(morning|mrng|morn|subah|kaalai|am)\b/i.test(msg) || msg.includes('காலை') || msg.includes('सुबह')) {
    return 'morning';
  }
  if (/\b(afternoon|noon|dopahar|madhiyam)\b/i.test(msg) || msg.includes('மதியம்') || msg.includes('दोपहर')) {
    return 'afternoon';
  }
  if (/\b(evening|evng|shaam|night|raat|maalai|pm)\b/i.test(msg) || msg.includes('மாலை') || msg.includes('शाम')) {
    return 'evening';
  }
  return null;
}

function extractNaturalDate(msg: string, hasSlotOrDeliveryContext = false): string | null {
  const isoMatch = msg.match(/\b(\d{4}-\d{2}-\d{2})\b/);
  if (isoMatch) return isoMatch[1];
  if (/\b(day\s*after|parso)\b/i.test(msg) || msg.includes('परसों')) {
    return getNextValidRecoveryDate(new Date(), 2);
  }
  if (
    /\b(tomorrow|tommorow|tomorow|tomarrow|tmrw|tmw|kal|next\s*day)\b/i.test(msg) ||
    msg.includes('நாளை') ||
    msg.includes('कल')
  ) {
    return getNextValidRecoveryDate(new Date(), 1);
  }
  if (
    hasSlotOrDeliveryContext &&
    (/\b(today|tday|aaj|tonight)\b/i.test(msg) || msg.includes('இன்று') || msg.includes('आज'))
  ) {
    return getNextValidRecoveryDate(new Date(), 0);
  }
  return null;
}

/**
 * Rule-based fallback LLM stub (used when GEMINI_API_KEY is not configured or fails).
 */
export const defaultLlmStub: LlmStubFn = (ctx) => {
  const msg = ctx.message.toLowerCase();
  const lang = detectLanguage(ctx.message);

  if (STOP_KEYWORD_PATTERN.test(msg)) {
    return {
      intent: 'stop',
      slots: emptySlots(),
      language: lang,
      reply: POLITE_GOODBYE_REPLY,
    };
  }

  if (ABUSE_PATTERN.test(msg)) {
    return {
      intent: 'abuse',
      slots: emptySlots(),
      language: lang,
      reply: ABUSE_ESCALATION_REPLY,
    };
  }

  if (REFUSAL_RTO_PATTERN.test(msg)) {
    return {
      intent: 'confirm_rto',
      slots: { ...emptySlots(), rto_reason: 'Customer refused delivery' },
      language: lang,
      reply: 'I understand you do not want this order. Would you like me to confirm Return to Origin (RTO)?',
    };
  }

  if (msg.includes('prepaid') || msg.includes('pay online')) {
    return {
      intent: 'switch_prepaid',
      slots: { ...emptySlots(), payment_method: 'prepaid' },
      language: lang,
      reply: 'Got it, we can switch your order to prepaid.',
    };
  }

  const pinMatch = ctx.message.match(/\b(\d{6})\b/);
  if (pinMatch || msg.includes('address') || msg.includes('landmark') || msg.includes('near ')) {
    const landmarkMatch = ctx.message.match(/\bnear\s+([^,]+)/i);
    return {
      intent: 'correct_address',
      slots: {
        ...emptySlots(),
        address: ctx.message,
        pincode: pinMatch ? pinMatch[1] : null,
        landmark: landmarkMatch ? `Near ${landmarkMatch[1].trim()}` : null,
      },
      language: lang,
      reply: 'Thanks! Let me check that address for you.',
    };
  }

  const extractedSlot = extractNaturalTimeSlot(msg);
  const hasDeliveryContext =
    extractedSlot !== null || /\b(deliver|delivery|reattempt|reschedule|slot|send|bhej)\b/i.test(msg);
  const extractedDate = extractNaturalDate(msg, hasDeliveryContext);
  if (extractedDate || extractedSlot) {
    return {
      intent: 'provide_slot',
      slots: {
        ...emptySlots(),
        new_date: extractedDate,
        new_time: extractedSlot,
      },
      language: lang,
      reply: 'Thank you for sharing your preferred delivery slot.',
    };
  }

  if (/^(hi|hello|hey|namaste|vanakkam)\b/i.test(msg.trim())) {
    return {
      intent: 'greet',
      slots: emptySlots(),
      language: lang,
      reply: 'Hello! How can I help reschedule or update your delivery today?',
    };
  }

  if (/\b(reschedule|redeliver|reattempt|deliver)\b/i.test(msg)) {
    return {
      intent: 'provide_slot',
      slots: emptySlots(),
      language: lang,
      reply: 'Sure! What delivery date (e.g. tomorrow) and time slot (morning, afternoon, or evening) would you prefer?',
    };
  }

  return {
    intent: 'other',
    slots: emptySlots(),
    language: lang,
    reply: 'I can only help with your delivery. Please share a preferred delivery date and time, or an updated address.',
  };
};

function emptySlots(): LlmSlots {
  return {
    new_date: null,
    new_time: null,
    address: null,
    pincode: null,
    landmark: null,
    payment_method: null,
    rto_reason: null,
  };
}

export class NdrAgent {
  private readonly awb: string;
  private readonly ndrReason: NdrReason;
  private readonly customerName?: string;
  private readonly customerPhone?: string;
  private readonly city: string;
  private readonly paymentMode: string;
  private readonly llm: LlmStubFn;
  private readonly tmsClient: TmsClient;

  private state: AgentState = 'LISTENING';
  private activeIntent: LlmIntent | null = null;
  private collectedSlots: LlmSlots = emptySlots();
  private reminderSent = false;
  private humanTakeover = false;
  private lastLanguage: LlmLanguage = 'en';
  private readonly messages: Array<{ role: 'agent' | 'customer'; text: string; timestamp: string }> = [];
  private readonly decisionTrace: DecisionTraceEntry[] = [];

  constructor(
    context: AgentContextInput,
    options?: {
      llmStub?: LlmStubFn;
      tmsClient?: TmsClient;
    },
  ) {
    this.awb = context.awb;
    this.ndrReason = context.ndrReason;
    this.customerName = context.customerName;
    this.customerPhone = context.customerPhone;
    this.city = context.city ?? 'Bengaluru';
    this.paymentMode = (context.paymentMode ?? 'COD').toUpperCase();
    if (
      context.preferredLanguage === 'en' ||
      context.preferredLanguage === 'hi' ||
      context.preferredLanguage === 'ta' ||
      context.preferredLanguage === 'hinglish'
    ) {
      this.lastLanguage = context.preferredLanguage;
    }
    this.llm =
      options?.llmStub ??
      (async (ctx) => {
        const geminiRes = await callGeminiJson(ctx);
        if (geminiRes !== null) return geminiRes;
        return defaultLlmStub(ctx);
      });
    this.tmsClient = options?.tmsClient ?? tms;
  }

  getState(): AgentState {
    return this.state;
  }

  getSlots(): LlmSlots {
    return { ...this.collectedSlots };
  }

  getLanguage(): LlmLanguage {
    return this.lastLanguage;
  }

  getMessages(): Array<{ role: 'agent' | 'customer'; text: string; timestamp: string }> {
    return [...this.messages];
  }

  getDecisionTrace(): DecisionTraceEntry[] {
    return [...this.decisionTrace];
  }

  stopForTakeover(): void {
    this.humanTakeover = true;
    if (!this.isClosed()) {
      this.state = 'ESCALATED';
    }
  }

  isHumanTakeover(): boolean {
    return this.humanTakeover;
  }

  private recordMessage(role: 'agent' | 'customer', text: string): void {
    const safeText = maskPii(text, this.customerName);
    this.messages.push({ role, text: safeText, timestamp: new Date().toISOString() });
    recordTimelineEvent(
      this.awb,
      role === 'agent' ? 'message_sent' : 'message_received',
      safeText,
    );
  }

  private getStatus(): AgentTurnResult['status'] {
    if (this.state === 'DONE') return 'done';
    if (this.state === 'OPTED_OUT') return 'opted_out';
    if (this.state === 'ESCALATED') return 'escalated';
    if (this.state === 'NO_REPLY') return 'no_reply';
    return 'active';
  }

  private isClosed(): boolean {
    return (
      this.state === 'DONE' ||
      this.state === 'OPTED_OUT' ||
      this.state === 'ESCALATED' ||
      this.state === 'NO_REPLY'
    );
  }

  /**
   * Sends the initial NDR greeting based on NDR reason and moves to COLLECTING.
   */
  start(): AgentTurnResult {
    if (this.isClosed() || this.humanTakeover) {
      return {
        state: this.state,
        status: this.getStatus(),
        reply: null,
        slots: this.getSlots(),
        closed: true,
      };
    }

    recordTimelineEvent(this.awb, 'ndr_received', `NDR reason: ${String(this.ndrReason)}`);
    recordTimelineEvent(this.awb, 'conversation_started', 'Agent conversation started');

    const normalizedReason = String(this.ndrReason).toLowerCase();
    const greeting =
      INITIAL_GREETINGS[normalizedReason] ??
      'Hi! We attempted to deliver your package. How would you like to proceed with your delivery?';

    const sanitizedGreeting = sanitizeReply(greeting);
    this.state = 'COLLECTING';
    this.recordMessage('agent', sanitizedGreeting);

    return {
      state: this.state,
      status: this.getStatus(),
      reply: sanitizedGreeting,
      slots: this.getSlots(),
      language: this.lastLanguage,
      closed: false,
    };
  }

  /**
   * Handles a 30-minute inactivity check. Sends at most one reminder;
   * on a subsequent timeout, marks the conversation as no_reply and closes it.
   */
  handleNoReplyTimeout(noReplyAfter30Min: boolean): AgentTurnResult {
    if (!noReplyAfter30Min || this.isClosed()) {
      return {
        state: this.state,
        status: this.getStatus(),
        reply: null,
        slots: this.getSlots(),
        closed: this.isClosed(),
      };
    }

    if (!this.reminderSent) {
      this.reminderSent = true;
      this.recordMessage('agent', REMINDER_REPLY);
      return {
        state: this.state,
        status: this.getStatus(),
        reply: REMINDER_REPLY,
        slots: this.getSlots(),
        closed: false,
      };
    }

    this.state = 'NO_REPLY';
    recordTimelineEvent(this.awb, 'conversation_closed', 'Conversation closed (no_reply)');
    return {
      state: this.state,
      status: 'no_reply',
      reply: null,
      slots: this.getSlots(),
      closed: true,
    };
  }

  /**
   * Processes an incoming customer message through the state machine and safety rules.
   */
  async handleMessage(rawMessage: string): Promise<AgentTurnResult> {
    if (this.isClosed() || this.humanTakeover) {
      return {
        state: this.state,
        status: this.getStatus(),
        reply: null,
        slots: this.getSlots(),
        closed: this.isClosed(),
      };
    }

    const stateBefore = this.state;
    const policyChecks: string[] = ['pii_masked'];
    this.recordMessage('customer', rawMessage);

    if (this.state === 'LISTENING') {
      this.state = 'COLLECTING';
    }

    // Call LLM with PII-masked context and Zod validation (retry once on invalid output)
    const llmResult = await this.invokeLlmWithValidation(rawMessage);
    if (!llmResult) {
      policyChecks.push('zod_validation_failed_fallback');
      this.recordMessage('agent', GENERIC_FALLBACK_REPLY);
      return {
        state: this.state,
        status: this.getStatus(),
        reply: GENERIC_FALLBACK_REPLY,
        slots: this.getSlots(),
        closed: false,
      };
    }

    policyChecks.push('zod_validated');
    this.lastLanguage = llmResult.language;

    // Rule 2: STOP intent → immediately transition to OPTED_OUT, one polite goodbye, done.
    if (llmResult.intent === 'stop') {
      this.state = 'OPTED_OUT';
      policyChecks.push('stop_opt_out');
      recordTimelineEvent(this.awb, 'opt_out', 'Customer sent STOP intent');
      try {
        await executeWriteback({ type: 'OPTED_OUT', awb: this.awb }, this.tmsClient);
      } catch {
        // Opt-out state transition must never be blocked by a downstream TMS error
      }
      this.recordMessage('agent', POLITE_GOODBYE_REPLY);
      recordTimelineEvent(this.awb, 'conversation_closed', 'Conversation closed (opted_out)');
      this.decisionTrace.push({
        timestamp: new Date().toISOString(),
        intent: 'stop',
        language: this.lastLanguage,
        stateBefore,
        stateAfter: this.state,
        policyChecks,
      });
      return {
        state: this.state,
        status: 'opted_out',
        reply: POLITE_GOODBYE_REPLY,
        slots: this.getSlots(),
        intent: 'stop',
        language: this.lastLanguage,
        closed: true,
      };
    }

    // Abuse handling → polite de-escalation and escalate to human
    if (llmResult.intent === 'abuse') {
      this.state = 'ESCALATED';
      this.humanTakeover = true;
      policyChecks.push('abuse_escalated');
      this.recordMessage('agent', ABUSE_ESCALATION_REPLY);
      recordTimelineEvent(this.awb, 'conversation_closed', 'Escalated due to abusive language');
      this.decisionTrace.push({
        timestamp: new Date().toISOString(),
        intent: 'abuse',
        language: this.lastLanguage,
        stateBefore,
        stateAfter: this.state,
        policyChecks,
      });
      return {
        state: this.state,
        status: 'escalated',
        reply: ABUSE_ESCALATION_REPLY,
        slots: this.getSlots(),
        intent: 'abuse',
        language: this.lastLanguage,
        closed: true,
      };
    }

    // Handle CONFIRMING state
    if (this.state === 'CONFIRMING') {
      if (AFFIRMATIVE_PATTERN.test(rawMessage)) {
        policyChecks.push('customer_confirmed');
        const result = await this.executeTmsAction();
        this.decisionTrace.push({
          timestamp: new Date().toISOString(),
          intent: this.activeIntent ?? llmResult.intent,
          language: this.lastLanguage,
          stateBefore,
          stateAfter: this.state,
          policyChecks,
        });
        return result;
      }
      // If user is correcting details instead of confirming, fall back to COLLECTING
      this.state = 'COLLECTING';
    }

    // Prepaid shipment policy check: cannot switch an already-prepaid shipment to prepaid
    if (llmResult.intent === 'switch_prepaid' && this.paymentMode === 'PREPAID') {
      policyChecks.push('prepaid_switch_blocked');
      const reply = sanitizeReply(
        'Your shipment is already prepaid. Would you like to reschedule delivery or update your address instead?',
      );
      this.recordMessage('agent', reply);
      this.decisionTrace.push({
        timestamp: new Date().toISOString(),
        intent: llmResult.intent,
        language: this.lastLanguage,
        stateBefore,
        stateAfter: this.state,
        policyChecks,
      });
      return {
        state: this.state,
        status: this.getStatus(),
        reply,
        slots: this.getSlots(),
        intent: llmResult.intent,
        language: this.lastLanguage,
        closed: false,
      };
    }

    // Recovery date policy validation in Asia/Kolkata (today..+3 days, no Sunday)
    if (llmResult.slots.new_date) {
      const dateCheck = validateRecoveryDate(llmResult.slots.new_date);
      if (!dateCheck.valid) {
        policyChecks.push('date_policy_rejected');
        const reply = sanitizeReply(
          `${dateCheck.reason} Please choose a valid date between today and 3 days ahead (excluding Sunday).`,
        );
        this.recordMessage('agent', reply);
        this.decisionTrace.push({
          timestamp: new Date().toISOString(),
          intent: llmResult.intent,
          language: this.lastLanguage,
          stateBefore,
          stateAfter: this.state,
          policyChecks,
        });
        return {
          state: this.state,
          status: this.getStatus(),
          reply,
          slots: this.getSlots(),
          intent: llmResult.intent,
          language: this.lastLanguage,
          closed: false,
        };
      }
      policyChecks.push('date_policy_valid');
    }

    // Merge newly extracted non-null slots
    this.mergeSlots(llmResult.slots);
    if (
      llmResult.intent === 'provide_slot' ||
      llmResult.intent === 'correct_address' ||
      llmResult.intent === 'switch_prepaid' ||
      llmResult.intent === 'confirm_rto'
    ) {
      this.activeIntent = llmResult.intent;
    }

    // Rule 5: Pincode validation when pincode slot is provided
    if (llmResult.slots.pincode) {
      const check = await this.tmsClient.checkPincode(llmResult.slots.pincode);
      if (!check.serviceable) {
        policyChecks.push('pincode_not_serviceable');
        this.collectedSlots.pincode = null;
        const reply = `Sorry, pincode ${llmResult.slots.pincode} is not serviceable. Please share a nearby serviceable pincode.`;
        this.recordMessage('agent', reply);
        this.decisionTrace.push({
          timestamp: new Date().toISOString(),
          intent: llmResult.intent,
          language: this.lastLanguage,
          stateBefore,
          stateAfter: this.state,
          policyChecks,
        });
        return {
          state: this.state,
          status: this.getStatus(),
          reply,
          slots: this.getSlots(),
          intent: llmResult.intent,
          language: this.lastLanguage,
          closed: false,
        };
      }
      policyChecks.push('pincode_serviceable');
    }

    // Check if we have all required slots to move to CONFIRMING
    const confirmationPrompt = this.buildConfirmationPromptIfReady();
    if (confirmationPrompt) {
      this.state = 'CONFIRMING';
      const sanitized = sanitizeReply(confirmationPrompt);
      this.recordMessage('agent', sanitized);
      this.decisionTrace.push({
        timestamp: new Date().toISOString(),
        intent: llmResult.intent,
        language: this.lastLanguage,
        stateBefore,
        stateAfter: this.state,
        policyChecks,
      });
      return {
        state: this.state,
        status: this.getStatus(),
        reply: sanitized,
        slots: this.getSlots(),
        intent: llmResult.intent,
        language: this.lastLanguage,
        closed: false,
      };
    }

    // Otherwise stay in COLLECTING and ask for missing slot(s)
    const reply = this.buildMissingSlotReply(llmResult.reply);
    const sanitized = sanitizeReply(reply);
    this.recordMessage('agent', sanitized);
    this.decisionTrace.push({
      timestamp: new Date().toISOString(),
      intent: llmResult.intent,
      language: this.lastLanguage,
      stateBefore,
      stateAfter: this.state,
      policyChecks,
    });
    return {
      state: this.state,
      status: this.getStatus(),
      reply: sanitized,
      slots: this.getSlots(),
      intent: llmResult.intent,
      language: this.lastLanguage,
      closed: false,
    };
  }

  private async invokeLlmWithValidation(rawMessage: string): Promise<LlmOutput | null> {
    const maskedMessage = maskPii(rawMessage, this.customerName);
    const baseContext: MaskedLlmContext = {
      awb: this.awb,
      ndrReason: String(this.ndrReason),
      state: this.state,
      paymentMode: this.paymentMode,
      customerName: this.customerName ? '[NAME]' : undefined,
      customerPhone: this.customerPhone ? '[PHONE]' : undefined,
      message: maskedMessage,
      collectedSlots: this.getSlots(),
      isRetryPrompt: false,
    };

    const firstRaw = await this.llm(baseContext);
    const firstParsed = LlmOutputSchema.safeParse(firstRaw);
    if (firstParsed.success) {
      return firstParsed.data;
    }

    // Re-prompt once on validation failure
    const secondRaw = await this.llm({ ...baseContext, isRetryPrompt: true });
    const secondParsed = LlmOutputSchema.safeParse(secondRaw);
    if (secondParsed.success) {
      return secondParsed.data;
    }

    return null;
  }

  private mergeSlots(incoming: LlmSlots): void {
    if (incoming.new_date) this.collectedSlots.new_date = incoming.new_date;
    if (incoming.new_time) this.collectedSlots.new_time = incoming.new_time;
    if (incoming.address) this.collectedSlots.address = incoming.address;
    if (incoming.pincode) this.collectedSlots.pincode = incoming.pincode;
    if (incoming.landmark) this.collectedSlots.landmark = incoming.landmark;
    if (incoming.payment_method) this.collectedSlots.payment_method = incoming.payment_method;
    if (incoming.rto_reason) this.collectedSlots.rto_reason = incoming.rto_reason;
  }

  private buildConfirmationPromptIfReady(): string | null {
    if (
      this.activeIntent === 'provide_slot' &&
      this.collectedSlots.new_date &&
      this.collectedSlots.new_time
    ) {
      return `I have your reattempt scheduled for ${this.collectedSlots.new_date} during ${this.collectedSlots.new_time}. Is this correct?`;
    }

    if (
      this.activeIntent === 'correct_address' &&
      this.collectedSlots.address &&
      this.collectedSlots.pincode
    ) {
      const landmarkPart = this.collectedSlots.landmark
        ? ` (Landmark: ${this.collectedSlots.landmark})`
        : '';
      return `I have your updated address as ${this.collectedSlots.address}${landmarkPart}, pincode ${this.collectedSlots.pincode}. Is this correct?`;
    }

    if (
      this.activeIntent === 'switch_prepaid' &&
      this.collectedSlots.payment_method === 'prepaid'
    ) {
      return 'I will switch your shipment payment method to prepaid. Is this correct?';
    }

    if (this.activeIntent === 'confirm_rto') {
      return 'Please confirm: would you like us to return this shipment to the seller (RTO)? Is this correct?';
    }

    return null;
  }

  private buildMissingSlotReply(llmReply: string): string {
    if (this.activeIntent === 'provide_slot') {
      if (!this.collectedSlots.new_date && !this.collectedSlots.new_time) {
        return 'What delivery date and time slot (morning, afternoon, or evening) would you prefer?';
      }
      if (!this.collectedSlots.new_date) {
        return 'Which date would you prefer for the reattempt?';
      }
      if (!this.collectedSlots.new_time) {
        return 'Which time slot (morning, afternoon, or evening) would you prefer on that date?';
      }
    }

    if (this.activeIntent === 'correct_address') {
      if (!this.collectedSlots.address) {
        return 'Please share your complete street address.';
      }
      if (!this.collectedSlots.pincode) {
        return 'Please share the 6-digit pincode for your updated address.';
      }
    }

    return llmReply;
  }

  private async executeTmsAction(): Promise<AgentTurnResult> {
    this.state = 'EXECUTING';

    if (
      this.activeIntent === 'provide_slot' &&
      this.collectedSlots.new_date &&
      this.collectedSlots.new_time
    ) {
      await executeWriteback(
        {
          type: 'provide_slot',
          awb: this.awb,
          date: this.collectedSlots.new_date,
          slot: this.collectedSlots.new_time,
        },
        this.tmsClient,
      );
    } else if (
      this.activeIntent === 'correct_address' &&
      this.collectedSlots.address &&
      this.collectedSlots.pincode
    ) {
      await executeWriteback(
        {
          type: 'correct_address',
          awb: this.awb,
          line1: this.collectedSlots.address,
          landmark: this.collectedSlots.landmark ?? undefined,
          city: this.city,
          pincode: this.collectedSlots.pincode,
        },
        this.tmsClient,
      );
    } else if (this.activeIntent === 'switch_prepaid') {
      await executeWriteback(
        {
          type: 'switch_prepaid',
          awb: this.awb,
        },
        this.tmsClient,
      );
    } else if (this.activeIntent === 'confirm_rto') {
      await executeWriteback(
        {
          type: 'confirmRto',
          awb: this.awb,
          reason: this.collectedSlots.rto_reason ?? 'Customer confirmed RTO',
        },
        this.tmsClient,
      );
    }

    this.state = 'DONE';
    const finalReply = sanitizeReply('Your delivery request has been confirmed and updated. Thank you!');
    this.recordMessage('agent', finalReply);
    recordTimelineEvent(this.awb, 'conversation_closed', 'Conversation closed (done)');

    return {
      state: this.state,
      status: 'done',
      reply: finalReply,
      slots: this.getSlots(),
      intent: this.activeIntent ?? undefined,
      language: this.lastLanguage,
      closed: true,
    };
  }
}
