import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NdrAgent, MaskedLlmContext } from '../src/lib/agent';
import { TmsClient } from '../src/lib/tms-client';

function createMockTms(overrides?: Partial<TmsClient>): TmsClient {
  return {
    checkPincode: vi.fn().mockResolvedValue({ pincode: '560001', serviceable: true }),
    scheduleReattempt: vi.fn().mockResolvedValue({ id: 'ndr-1', awb: 'AWB100', status: 'reattempt_scheduled' }),
    updateAddress: vi.fn().mockResolvedValue({ awb: 'AWB100', status: 'address_updated' }),
    switchToPrepaid: vi.fn().mockResolvedValue({ awb: 'AWB100', status: 'prepaid', isPrepaid: true }),
    optOut: vi.fn().mockResolvedValue({ id: 'ndr-1', awb: 'AWB100', status: 'opted_out', optedOut: true }),
    ...overrides,
  } as unknown as TmsClient;
}

const emptySlots = {
  new_date: null,
  new_time: null,
  address: null,
  pincode: null,
  landmark: null,
  payment_method: null,
  rto_reason: null,
};

function getValidDateString(offsetDays = 1): string {
  const dt = new Date(Date.now() + offsetDays * 86_400_000);
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

describe('NdrAgent', () => {
  let mockTms: TmsClient;

  beforeEach(() => {
    mockTms = createMockTms();
  });

  it('extracts slots for provide_slot, correct_address, and switch_prepaid and executes TMS writes', async () => {
    // 1. provide_slot (use a valid non-Sunday date within today..+3 days)
    const targetDate = (() => {
      for (let i = 1; i <= 3; i++) {
        const d = getValidDateString(i);
        if (new Date(`${d}T12:00:00Z`).getUTCDay() !== 0) return d;
      }
      return getValidDateString(1);
    })();
    const slotLlm = vi.fn().mockResolvedValue({
      intent: 'provide_slot',
      slots: { ...emptySlots, new_date: targetDate, new_time: 'morning' },
      language: 'en',
      reply: 'Got it.',
    });
    const slotAgent = new NdrAgent(
      { awb: 'AWB1', ndrReason: 'unreachable' },
      { llmStub: slotLlm, tmsClient: mockTms },
    );
    const greet = slotAgent.start();
    expect(greet.state).toBe('COLLECTING');

    const confirmSlot = await slotAgent.handleMessage(`Deliver on ${targetDate} morning`);
    expect(confirmSlot.state).toBe('CONFIRMING');
    expect(confirmSlot.reply).toContain('Is this correct?');
    expect(confirmSlot.slots.new_date).toBe(targetDate);
    expect(confirmSlot.slots.new_time).toBe('morning');

    const doneSlot = await slotAgent.handleMessage('Yes');
    expect(doneSlot.state).toBe('DONE');
    expect(mockTms.scheduleReattempt).toHaveBeenCalledWith('AWB1', {
      date: targetDate,
      slot: 'morning',
      note: 'NDR rescue: customer confirmed new slot',
    });

    // 2. correct_address
    const addrLlm = vi.fn().mockResolvedValue({
      intent: 'correct_address',
      slots: { ...emptySlots, address: '42 MG Road', pincode: '560001', landmark: 'Near Metro' },
      language: 'en',
      reply: 'Checking address.',
    });
    const addrAgent = new NdrAgent(
      { awb: 'AWB2', ndrReason: 'wrong_address', city: 'Bengaluru' },
      { llmStub: addrLlm, tmsClient: mockTms },
    );
    addrAgent.start();
    const confirmAddr = await addrAgent.handleMessage('42 MG Road, 560001, Near Metro');
    expect(confirmAddr.state).toBe('CONFIRMING');
    const doneAddr = await addrAgent.handleMessage('Yes');
    expect(doneAddr.state).toBe('DONE');
    expect(mockTms.updateAddress).toHaveBeenCalledWith('AWB2', {
      line1: '42 MG Road',
      landmark: 'Near Metro',
      city: 'Bengaluru',
      pincode: '560001',
    });

    // 3. switch_prepaid
    const prepaidLlm = vi.fn().mockResolvedValue({
      intent: 'switch_prepaid',
      slots: { ...emptySlots, payment_method: 'prepaid' },
      language: 'en',
      reply: 'Switching to prepaid.',
    });
    const prepaidAgent = new NdrAgent(
      { awb: 'AWB3', ndrReason: 'refused' },
      { llmStub: prepaidLlm, tmsClient: mockTms },
    );
    prepaidAgent.start();
    const confirmPrepaid = await prepaidAgent.handleMessage('Switch to prepaid');
    expect(confirmPrepaid.state).toBe('CONFIRMING');
    const donePrepaid = await prepaidAgent.handleMessage('Confirm');
    expect(donePrepaid.state).toBe('DONE');
    expect(mockTms.switchToPrepaid).toHaveBeenCalledWith('AWB3');
  });

  it('transitions immediately to OPTED_OUT on STOP intent and sends no further messages', async () => {
    const llmStub = vi.fn().mockResolvedValue({
      intent: 'stop',
      slots: emptySlots,
      language: 'en',
      reply: 'Stopping.',
    });

    const agent = new NdrAgent(
      { awb: 'AWB-STOP', ndrReason: 'unreachable' },
      { llmStub, tmsClient: mockTms },
    );

    agent.start();
    const stopResult = await agent.handleMessage('STOP');
    expect(stopResult.state).toBe('OPTED_OUT');
    expect(stopResult.status).toBe('opted_out');
    expect(stopResult.reply).toBeTruthy();
    expect(stopResult.closed).toBe(true);

    const followUp = await agent.handleMessage('Hello?');
    expect(followUp.state).toBe('OPTED_OUT');
    expect(followUp.reply).toBeNull();
    expect(followUp.closed).toBe(true);
    expect(llmStub).toHaveBeenCalledTimes(1);
  });

  it('masks 10-digit phone numbers and customer name before calling the LLM stub', async () => {
    let capturedContext: MaskedLlmContext | undefined;
    const llmStub = vi.fn().mockImplementation((ctx: MaskedLlmContext) => {
      capturedContext = ctx;
      return {
        intent: 'other',
        slots: emptySlots,
        language: 'en',
        reply: 'Please share your preferred slot.',
      };
    });

    const agent = new NdrAgent(
      {
        awb: 'AWB-PII',
        ndrReason: 'unreachable',
        customerName: 'Aarav Sharma',
        customerPhone: '9876543210',
      },
      { llmStub, tmsClient: mockTms },
    );

    agent.start();
    await agent.handleMessage('Hi, I am Aarav Sharma, call me on 9876543210');

    expect(capturedContext).toBeDefined();
    expect(capturedContext!.customerName).toBe('[NAME]');
    expect(capturedContext!.customerPhone).toBe('[PHONE]');
    expect(capturedContext!.message).toContain('[NAME]');
    expect(capturedContext!.message).toContain('[PHONE]');
    expect(capturedContext!.message).not.toContain('9876543210');
    expect(capturedContext!.message).not.toContain('Aarav Sharma');
  });

  it('sanitizes replies containing "refund" or "discount"', async () => {
    const llmStub = vi.fn().mockResolvedValue({
      intent: 'other',
      slots: emptySlots,
      language: 'en',
      reply: 'I can offer you a refund',
    });

    const agent = new NdrAgent(
      { awb: 'AWB-SAFE', ndrReason: 'not_ordered' },
      { llmStub, tmsClient: mockTms },
    );

    agent.start();
    const res = await agent.handleMessage('I want my money back');

    expect(res.reply).toBe('I can help reschedule your delivery.');
    expect(res.reply?.toLowerCase()).not.toContain('refund');
    expect(res.reply?.toLowerCase()).not.toContain('discount');
  });

  it('asks for an alternative pincode when checkPincode returns not serviceable', async () => {
    mockTms = createMockTms({
      checkPincode: vi.fn().mockResolvedValue({ pincode: '999999', serviceable: false }),
    });

    const llmStub = vi.fn().mockResolvedValue({
      intent: 'correct_address',
      slots: { ...emptySlots, address: '12 Hill Rd', pincode: '999999' },
      language: 'en',
      reply: 'Got it.',
    });

    const agent = new NdrAgent(
      { awb: 'AWB-PIN', ndrReason: 'wrong_address' },
      { llmStub, tmsClient: mockTms },
    );

    agent.start();
    const res = await agent.handleMessage('12 Hill Rd, 999999');

    expect(mockTms.checkPincode).toHaveBeenCalledWith('999999');
    expect(res.state).toBe('COLLECTING');
    expect(res.slots.pincode).toBeNull();
    expect(res.reply?.toLowerCase()).toContain('not serviceable');
  });

  it('re-prompts once on Zod validation failure and returns fallback on second failure', async () => {
    const llmStub = vi
      .fn()
      .mockResolvedValueOnce({ invalid: 'payload' })
      .mockResolvedValueOnce({ still: 'invalid' });

    const agent = new NdrAgent(
      { awb: 'AWB-VAL', ndrReason: 'unreachable' },
      { llmStub, tmsClient: mockTms },
    );

    agent.start();
    const res = await agent.handleMessage('asdf');

    expect(llmStub).toHaveBeenCalledTimes(2);
    expect(llmStub.mock.calls[0][0].isRetryPrompt).toBe(false);
    expect(llmStub.mock.calls[1][0].isRetryPrompt).toBe(true);
    expect(res.reply).toContain('I need a bit more info');
  });

  it('sends one reminder after 30 min inactivity, then marks no_reply and closes', () => {
    const agent = new NdrAgent(
      { awb: 'AWB-REM', ndrReason: 'unreachable' },
      { tmsClient: mockTms },
    );

    agent.start();
    const reminder = agent.handleNoReplyTimeout(true);
    expect(reminder.state).toBe('COLLECTING');
    expect(reminder.reply).toBeTruthy();
    expect(reminder.closed).toBe(false);

    const closed = agent.handleNoReplyTimeout(true);
    expect(closed.state).toBe('NO_REPLY');
    expect(closed.status).toBe('no_reply');
    expect(closed.reply).toBeNull();
    expect(closed.closed).toBe(true);
  });
});
