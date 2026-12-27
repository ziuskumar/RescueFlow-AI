# RescueDesk — Architecture

## System Flow

```
+-------------+       +---------------------------------------------------+       +-------------------+
|             |       |                 Express Server                    |       |                   |
| TMS Webhook | ----> |  TMS Client  -->  Agent State Machine  --> Write- | ----> |  React Ops        |
| / Eval API  | <---- |  (28 rpm,         (Zod, PII mask,          back   | <---- |  Console          |
|             |       |   idempotent)      STOP, safety filter)           |       |  (Conversations,  |
+-------------+       +---------------------------------------------------+       |   Detail, Metrics)|
                                                                                  +-------------------+
```

## Data Model

Eval mode uses an in-memory `Map` (`conversations` and `timelines`), while production persists to Postgres (`DATABASE_URL`):

- **`conversations`**:
  - `id` (UUID), `awb` (string), `status` (`active` | `done` | `opted_out` | `no_reply` | `human_takeover`), `state` (`LISTENING` | `COLLECTING` | `CONFIRMING` | `EXECUTING` | `DONE` | `OPTED_OUT` | `NO_REPLY`), `human_takeover` (boolean), `created_at`, `resolved_at`
- **`messages`**:
  - `id`, `conversation_id`, `role` (`agent` | `customer`), `text` (PII-masked in logs), `timestamp`
- **`timeline_events`**:
  - `id`, `awb`, `type` (`ndr_received` | `conversation_started` | `message_sent` | `message_received` | `tms_write` | `tms_verified` | `conversation_closed` | `opt_out`), `detail`, `timestamp`

## Key Trade-offs

- **In-memory state for eval:** Eval conversations and timelines live in process memory (`Map`) so automated eval runs require zero database setup.
- **Single service:** Express API and React client deploy as a single service (Render/Railway) instead of microservices, keeping latency and operational overhead low.
- **Swappable LLM stub:** `NdrAgent` accepts an injected `LlmStubFn` returning structured JSON, making it straightforward to swap in a live LLM provider without changing state machine or safety code.

## Safety & Guardrails

- **PII Masking:** All 10-digit phone numbers (`[PHONE]`) and customer names (`[NAME]`) are masked before any LLM call or timeline log entry.
- **Immediate Opt-out:** `STOP` intent immediately transitions to `OPTED_OUT`, sends one polite goodbye, records opt-out in TMS, and blocks further messages.
- **Content Filter:** Replies are checked in code to never contain `"refund"` or `"discount"` (case-insensitive), replacing any violation with `"I can help reschedule your delivery."`.
- **Eval Gate:** `/api/eval/*` routes are mounted only when `EVAL_ENABLED === "true"`, returning `404` otherwise.
