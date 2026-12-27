import { MaskedLlmContext } from './agent';
import { formatIstDate, getNextValidRecoveryDate } from './date-policy';

const GEMINI_ENDPOINT_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';

export async function callGeminiJson(ctx: MaskedLlmContext): Promise<unknown | null> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return null;

  const model = process.env.GEMINI_MODEL || 'gemini-2.0-flash';
  const todayIst = formatIstDate(new Date());
  const tomorrowIst = getNextValidRecoveryDate(new Date(), 1);

  const systemInstruction = [
    'You are RescueFlow AI, an NDR (Non-Delivery Report) delivery recovery assistant for Indian logistics.',
    `Today in IST (Asia/Kolkata) is ${todayIst}. A valid next delivery date example is ${tomorrowIst}.`,
    'Detect the customer language: "en", "hi", "ta", or "hinglish". Reply in the SAME language.',
    'Classify intent as one of: "provide_slot", "correct_address", "switch_prepaid", "confirm_rto", "abuse", "stop", "greet", "other".',
    'Never mention "refund" or "discount". Never schedule on Sunday. Only propose dates from today through 3 days ahead.',
    'Return ONLY valid JSON matching this schema:',
    '{',
    '  "intent": "provide_slot" | "correct_address" | "switch_prepaid" | "confirm_rto" | "abuse" | "stop" | "greet" | "other",',
    '  "slots": {',
    '    "new_date": "YYYY-MM-DD" | null,',
    '    "new_time": "morning" | "afternoon" | "evening" | null,',
    '    "address": string | null,',
    '    "pincode": string | null,',
    '    "landmark": string | null,',
    '    "payment_method": "prepaid" | null,',
    '    "rto_reason": string | null',
    '  },',
    '  "language": "en" | "hi" | "ta" | "hinglish",',
    '  "reply": string',
    '}',
  ].join('\n');

  const userPrompt = JSON.stringify({
    awb: ctx.awb,
    ndrReason: ctx.ndrReason,
    state: ctx.state,
    paymentMode: ctx.paymentMode,
    collectedSlots: ctx.collectedSlots,
    isRetryPrompt: ctx.isRetryPrompt,
    customerMessage: ctx.message,
  });

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12_000);

    const res = await fetch(
      `${GEMINI_ENDPOINT_BASE}/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemInstruction }] },
          contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
          generationConfig: {
            responseMimeType: 'application/json',
            temperature: 0.2,
          },
        }),
        signal: controller.signal,
      },
    );

    clearTimeout(timer);

    if (!res.ok) return null;

    const json = (await res.json()) as {
      candidates?: Array<{
        content?: { parts?: Array<{ text?: string }> };
      }>;
    };

    const rawText = json.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!rawText) return null;

    return JSON.parse(rawText);
  } catch {
    return null;
  }
}
