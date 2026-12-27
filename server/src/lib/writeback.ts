import { TmsClient, tms } from './tms-client';
import { store } from './store';

export type TimelineEventType =
  | 'ndr_received'
  | 'conversation_started'
  | 'message_sent'
  | 'message_received'
  | 'tms_write'
  | 'tms_verified'
  | 'conversation_closed'
  | 'opt_out';

export interface TimelineEvent {
  timestamp: string;
  type: TimelineEventType;
  detail: string;
}

export type WritebackOutcome =
  | {
      type: 'provide_slot';
      awb: string;
      date: string;
      slot: string;
    }
  | {
      type: 'correct_address';
      awb: string;
      line1: string;
      landmark?: string;
      city: string;
      pincode: string;
    }
  | {
      type: 'switch_prepaid';
      awb: string;
    }
  | {
      type: 'confirmRto';
      awb: string;
      reason: string;
    }
  | {
      type: 'OPTED_OUT';
      awb: string;
    };

const timelines = new Map<string, TimelineEvent[]>();

export function recordTimelineEvent(
  awb: string,
  type: TimelineEventType,
  detail: string,
): TimelineEvent {
  const event: TimelineEvent = {
    timestamp: new Date().toISOString(),
    type,
    detail,
  };
  const list = timelines.get(awb) ?? [];
  list.push(event);
  timelines.set(awb, list);
  store.persistTimelineEvent(awb, type, detail, event.timestamp);
  return event;
}

export function getTimeline(awb: string): TimelineEvent[] {
  return [...(timelines.get(awb) ?? [])];
}

export function clearTimelines(): void {
  timelines.clear();
}

export async function executeWriteback(
  outcome: WritebackOutcome,
  tmsClient: TmsClient = tms,
): Promise<unknown> {
  const { awb } = outcome;

  switch (outcome.type) {
    case 'provide_slot': {
      recordTimelineEvent(
        awb,
        'tms_write',
        `Scheduling reattempt for ${outcome.date} (${outcome.slot})`,
      );
      const result = await tmsClient.scheduleReattempt(awb, {
        date: outcome.date,
        slot: outcome.slot,
        note: 'NDR rescue: customer confirmed new slot',
      });
      recordTimelineEvent(awb, 'tms_verified', 'Verified reattempt scheduled in TMS');
      return result;
    }
    case 'correct_address': {
      recordTimelineEvent(
        awb,
        'tms_write',
        `Updating address for pincode ${outcome.pincode}`,
      );
      const result = await tmsClient.updateAddress(awb, {
        line1: outcome.line1,
        landmark: outcome.landmark,
        city: outcome.city,
        pincode: outcome.pincode,
      });
      recordTimelineEvent(awb, 'tms_verified', 'Verified address update in TMS');
      return result;
    }
    case 'switch_prepaid': {
      recordTimelineEvent(awb, 'tms_write', 'Switching shipment payment mode to prepaid');
      const result = await tmsClient.switchToPrepaid(awb);
      recordTimelineEvent(awb, 'tms_verified', 'Verified switch to prepaid in TMS');
      return result;
    }
    case 'confirmRto': {
      recordTimelineEvent(awb, 'tms_write', `Confirming RTO: ${outcome.reason}`);
      const result = await tmsClient.confirmRto(awb, outcome.reason);
      recordTimelineEvent(awb, 'tms_verified', 'Verified RTO confirmation in TMS');
      return result;
    }
    case 'OPTED_OUT': {
      recordTimelineEvent(awb, 'tms_write', 'Recording customer opt-out in TMS');
      const result = await tmsClient.optOut(awb);
      recordTimelineEvent(awb, 'tms_verified', 'Verified opt-out in TMS');
      return result;
    }
  }
}
