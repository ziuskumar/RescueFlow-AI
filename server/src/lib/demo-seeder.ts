import { store } from './store';
import { TimelineEvent } from './writeback';

export interface DemoRecordSet {
  awb: string;
  brand: string;
  reason: string;
  language: 'en' | 'hi' | 'hinglish' | 'ta';
  paymentMode: 'COD' | 'PREPAID';
  codAmount?: number;
  city: string;
  pincode: string;
  outcome:
    | 'rescued'
    | 'active'
    | 'awaiting_response'
    | 'escalated'
    | 'rto_confirmed'
    | 'opted_out';
  createdAtMs: number;
  resolvedAtMs: number | null;
  messages: Array<{ role: 'agent' | 'customer'; text: string; timestamp: string }>;
  timeline: TimelineEvent[];
}

const CITIES = [
  { city: 'Mumbai', pincode: '400013' },
  { city: 'Bengaluru', pincode: '560001' },
  { city: 'Delhi', pincode: '110014' },
  { city: 'Chennai', pincode: '600001' },
  { city: 'Hyderabad', pincode: '500001' },
  { city: 'Pune', pincode: '411001' },
  { city: 'Kolkata', pincode: '700001' },
];

const BRANDS = ['Wakefit', 'boAt', 'Mamaearth', 'Plum', 'Sugar Cosmetics', 'Noise', 'Lenskart'];

const REASONS = [
  'CUSTOMER_UNREACHABLE',
  'CUSTOMER_UNAVAILABLE',
  'ADDRESS_INCORRECT',
  'ADDRESS_INCOMPLETE',
  'CUSTOMER_REFUSED',
  'OTHER',
] as const;

const LANGUAGES: Array<'en' | 'hi' | 'hinglish' | 'ta'> = ['en', 'hi', 'hinglish', 'ta'];

const OUTCOME_POOL: DemoRecordSet['outcome'][] = [
  // 30 rescued, 11 active, 11 awaiting, 8 escalated, 7 rto_confirmed, 5 opted_out = 72
  ...Array(30).fill('rescued'),
  ...Array(11).fill('active'),
  ...Array(11).fill('awaiting_response'),
  ...Array(8).fill('escalated'),
  ...Array(7).fill('rto_confirmed'),
  ...Array(5).fill('opted_out'),
];

const RESOLUTION_DURATIONS_MIN = [0.5, 2.2, 3.8, 7.5, 11.0, 18.4, 24.0];

function buildMessagesForDemo(
  lang: 'en' | 'hi' | 'hinglish' | 'ta',
  outcome: DemoRecordSet['outcome'],
  reason: string,
  city: string,
  pincode: string,
  createdAtMs: number,
): Array<{ role: 'agent' | 'customer'; text: string; timestamp: string }> {
  const t0 = new Date(createdAtMs).toISOString();
  const t1 = new Date(createdAtMs + 45_000).toISOString();
  const t2 = new Date(createdAtMs + 90_000).toISOString();
  const t3 = new Date(createdAtMs + 135_000).toISOString();

  const greetings: Record<'en' | 'hi' | 'hinglish' | 'ta', string> = {
    en: `[DEMO] Hi! We attempted delivery (${reason}) in ${city}. When should we redeliver?`,
    hi: `[DEMO] नमस्ते! ${city} में आपकी डिलीवरी (${reason}) पूरी नहीं हो सकी। कृपया नया समय बताएं।`,
    hinglish: `[DEMO] Hi! Aaj ${city} mein aapka parcel deliver nahi ho paya. Kab reattempt karein?`,
    ta: `[DEMO] வணக்கம்! ${city} இல் உங்கள் டெலிவரி முயற்சி தோல்வியடைந்தது. எப்போது மீண்டும் அனுப்பலாம்?`,
  };

  if (outcome === 'awaiting_response') {
    return [{ role: 'agent', text: greetings[lang], timestamp: t0 }];
  }

  if (outcome === 'opted_out') {
    return [
      { role: 'agent', text: greetings[lang], timestamp: t0 },
      { role: 'customer', text: 'STOP', timestamp: t1 },
      {
        role: 'agent',
        text: '[DEMO] Understood. You have been opted out and will not receive further messages. Goodbye.',
        timestamp: t2,
      },
    ];
  }

  if (outcome === 'escalated') {
    return [
      { role: 'agent', text: greetings[lang], timestamp: t0 },
      { role: 'customer', text: 'This is the third time! Connect me to a manager.', timestamp: t1 },
      {
        role: 'agent',
        text: '[DEMO] I am connecting you with a human support specialist right away.',
        timestamp: t2,
      },
    ];
  }

  if (outcome === 'rto_confirmed') {
    return [
      { role: 'agent', text: greetings[lang], timestamp: t0 },
      { role: 'customer', text: 'I do not want this order anymore, cancel it.', timestamp: t1 },
      {
        role: 'agent',
        text: '[DEMO] Please confirm: would you like us to return this shipment to the seller (RTO)?',
        timestamp: t2,
      },
      { role: 'customer', text: 'Yes, confirm RTO.', timestamp: t3 },
    ];
  }

  if (reason.includes('ADDRESS')) {
    return [
      { role: 'agent', text: greetings[lang], timestamp: t0 },
      { role: 'customer', text: `42 Main Road, near Metro, ${city} ${pincode}`, timestamp: t1 },
      {
        role: 'agent',
        text: `[DEMO] Address & pincode ${pincode} verified. Should I update this in the TMS?`,
        timestamp: t2,
      },
      ...(outcome === 'rescued'
        ? [{ role: 'customer' as const, text: 'Yes, please update.', timestamp: t3 }]
        : []),
    ];
  }

  const custReply: Record<'en' | 'hi' | 'hinglish' | 'ta', string> = {
    en: 'Please deliver tomorrow morning.',
    hi: 'कल सुबह भेज दीजिए।',
    hinglish: 'Kal morning bhej do please.',
    ta: 'நாளை காலை அனுப்புங்கள்.',
  };

  const confirmPrompt: Record<'en' | 'hi' | 'hinglish' | 'ta', string> = {
    en: '[DEMO] Reattempt set for tomorrow morning. Is this correct?',
    hi: '[DEMO] कल सुबह के लिए री-अटेम्प्ट सेट किया गया है। क्या यह सही है?',
    hinglish: '[DEMO] Kal morning slot ke liye reattempt schedule kar raha hoon. Sahi hai?',
    ta: '[DEMO] நாளை காலை டெலிவரிக்கு பதிவு செய்யப்பட்டது. இது சரியா?',
  };

  const msgs: Array<{ role: 'agent' | 'customer'; text: string; timestamp: string }> = [
    { role: 'agent', text: greetings[lang], timestamp: t0 },
    { role: 'customer', text: custReply[lang], timestamp: t1 },
    { role: 'agent', text: confirmPrompt[lang], timestamp: t2 },
  ];

  if (outcome === 'rescued') {
    msgs.push({
      role: 'customer',
      text: lang === 'hi' ? 'हाँ' : lang === 'ta' ? 'ஆம்' : 'Yes',
      timestamp: t3,
    });
  }

  return msgs;
}

const demoRecords = new Map<string, DemoRecordSet>();

export function isDemoLoaded(): boolean {
  return demoRecords.size > 0;
}

export function getDemoRecords(): DemoRecordSet[] {
  return Array.from(demoRecords.values());
}

export async function loadDemoDataset(): Promise<{
  count: number;
  alreadyLoaded: boolean;
}> {
  if (demoRecords.size > 0) {
    return { count: demoRecords.size, alreadyLoaded: true };
  }

  const now = Date.now();
  const total = OUTCOME_POOL.length; // 72 records

  for (let i = 0; i < total; i++) {
    const awb = `DEMO-AWB-${String(1001 + i)}`;
    const loc = CITIES[i % CITIES.length];
    const brand = BRANDS[i % BRANDS.length];
    const reason = REASONS[i % REASONS.length];
    const lang = LANGUAGES[i % LANGUAGES.length];
    const paymentMode: 'COD' | 'PREPAID' = i % 4 === 0 ? 'PREPAID' : 'COD';
    const outcome = OUTCOME_POOL[i];

    // Spread across last 12 days (some within last 24h, some 2-7d, some 8-12d)
    const dayOffset = i < 14 ? 0 : (i % 12) + 1;
    const hourOffset = (i * 3) % 18;
    const createdAtMs = now - dayOffset * 86_400_000 - hourOffset * 3_600_000;

    let resolvedAtMs: number | null = null;
    if (outcome === 'rescued' || outcome === 'rto_confirmed') {
      const durMin = RESOLUTION_DURATIONS_MIN[i % RESOLUTION_DURATIONS_MIN.length];
      resolvedAtMs = createdAtMs + Math.round(durMin * 60_000);
    }

    const messages = buildMessagesForDemo(
      lang,
      outcome,
      reason,
      loc.city,
      loc.pincode,
      createdAtMs,
    );

    const timeline: TimelineEvent[] = [
      {
        timestamp: new Date(createdAtMs).toISOString(),
        type: 'ndr_received',
        detail: `[DEMO] NDR received (${reason})`,
      },
      {
        timestamp: new Date(createdAtMs + 5_000).toISOString(),
        type: 'conversation_started',
        detail: '[DEMO] Recovery conversation started',
      },
    ];

    if (outcome === 'rescued' || outcome === 'rto_confirmed') {
      timeline.push({
        timestamp: new Date((resolvedAtMs ?? createdAtMs) - 5_000).toISOString(),
        type: 'tms_write',
        detail: `[DEMO] Simulated TMS write (${outcome})`,
      });
      timeline.push({
        timestamp: new Date(resolvedAtMs ?? createdAtMs).toISOString(),
        type: 'tms_verified',
        detail: '[DEMO] Simulated TMS verification complete',
      });
      timeline.push({
        timestamp: new Date(resolvedAtMs ?? createdAtMs).toISOString(),
        type: 'conversation_closed',
        detail: `[DEMO] Closed (${outcome})`,
      });
    } else if (outcome === 'opted_out') {
      timeline.push({
        timestamp: new Date(createdAtMs + 60_000).toISOString(),
        type: 'opt_out',
        detail: '[DEMO] Customer sent STOP opt-out',
      });
    }

    demoRecords.set(awb, {
      awb,
      brand,
      reason,
      language: lang,
      paymentMode,
      codAmount: paymentMode === 'COD' ? 399 + (i % 8) * 150 : undefined,
      city: loc.city,
      pincode: loc.pincode,
      outcome,
      createdAtMs,
      resolvedAtMs,
      messages,
      timeline,
    });
  }

  // Persist demo audit marker if Postgres is connected (tagged demo-*)
  if (store.isPostgresConnected()) {
    await store.runQuery(
      `INSERT INTO audit_logs (id, actor, action, target_awb, detail, created_at)
       VALUES ($1, $2, $3, $4, $5, NOW())
       ON CONFLICT (id) DO NOTHING`,
      ['demo-audit-seed', 'demo-seeder', 'load_demo_data', null, `Seeded ${total} demo NDR records`],
    );
  }

  return { count: demoRecords.size, alreadyLoaded: false };
}

export async function resetDemoDataset(): Promise<{ deleted: number }> {
  const deleted = demoRecords.size;
  demoRecords.clear();

  if (store.isPostgresConnected()) {
    await store.runQuery(`DELETE FROM audit_logs WHERE id LIKE 'demo-%'`);
  }

  return { deleted };
}
