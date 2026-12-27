# RescueDesk — Product Discovery

## Users
- **Delivery Ops Team (5–10 people):** Operations specialists monitoring Non-Delivery Reports (NDRs), handling escalations, and taking over edge-case customer conversations.
- **D2C Brand Managers:** Stakeholders tracking COD rescue rates, RTO reduction, and average resolution time across shipments.

## Today's Process
- Ops agents manually call unreachable COD customers one by one after a failed delivery attempt.
- Low answer rates and manual follow-ups result in a **~18% Return-to-Origin (RTO)** rate, high reverse-logistics costs, and slow resolution times.

## Success Metrics
- **RTO Rate Reduction:** Target **18% → 12%**.
- **Re-attempt Success Rate:** Percentage of contacted NDRs converted into confirmed re-attempts, address corrections, or prepaid switches.
- **Time to Resolve:** Average minutes from NDR receipt to confirmed TMS write-back.

## Scope
- **WhatsApp-Style Chat Agent:** Automated multi-turn NDR resolution (`provide_slot`, `correct_address`, `switch_prepaid`, `stop`) with multilingual support (`en`, `hi`, `ta`, `hinglish`).
- **TMS Integration:** Rate-limited (28 req/min), idempotent client with retries, `Retry-After` handling, and verify-after-failure GET checks.
- **Ops Console:** Dark-mode React console with conversation list, chat + timeline detail view, human takeover, and Steep-styled metrics cards.
- **Eval Endpoints:** `EVAL_ENABLED`-gated `/api/eval/*` endpoints for automated multi-turn evaluation.

## Non-Scope (Future)
- Outbound voice calls / IVR integration.
- Per-brand configuration and multi-tenant RBAC.
- External pincode serviceability API management beyond TMS `checkPincode`.

## Risks & Mitigations
| Risk | Mitigation |
|---|---|
| **TMS Rate Limits (30 rpm)** | Token bucket limiter capped at 28 req/min + `429` `Retry-After` backoff. |
| **Multilingual Accuracy (Tamil / Hindi / Hinglish)** | Strict Zod schema validation on LLM output with single re-prompt and safe fallback. |
| **PII Exposure** | Mask 10-digit phone numbers (`[PHONE]`) and customer names (`[NAME]`) before LLM calls or logs. |
| **Customer Abuse / Opt-out** | Immediate `STOP` → `OPTED_OUT` transition, one polite goodbye, and automated opt-out write-back. |
