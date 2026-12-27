# RescueFlow AI — Architecture

## System Architecture

```mermaid
flowchart LR
  Customer["Customer / WhatsApp-style UI (/chat)"] --> React["React + Vite Frontend (client/)"]
  Operator["Human Operator (/app)"] --> React
  React --> Express["Express API Server (server/)"]
  Express --> Auth["JWT Auth & RBAC"]
  Express --> Orchestrator["NdrAgent State Machine"]
  Orchestrator --> LLM["Gemini API / Rule-Based Fallback"]
  Orchestrator --> Policy["Zod + Policy Validation (IST, Sunday, PII, STOP)"]
  Policy --> Writeback["Recovery Action & Write-back Service"]
  Writeback --> TmsClient["TmsClient (28 rpm, Retry, Idempotency, Reconciliation)"]
  TmsClient --> Dellivery["Dellivery Sandbox TMS (/v1/*)"]
  Express --> Store["Store Layer (pg Pool / Neon HTTPS 443)"]
  Store --> Neon[("Neon PostgreSQL\nusers, shipments, conversations,\nmessages, timeline_events,\naudit_logs, policy_configs")]
  Express --> Analytics["Analytics Aggregation (/api/analytics)"]
  Analytics --> Store
```

## Frontend & Backend Responsibilities

- **Frontend (`client/`):**
  - Public marketing experience (`/`, `/platform`, `/how-it-works`, `/solutions`, `/login`) built with `Design.md` dark-canvas tokens and lazy-loaded GSAP ScrollTrigger storytelling.
  - Customer-facing recovery chat (`/chat`) with live sandbox NDR creation.
  - Protected operations console (`/app/*`) with Command Center Overview, Shipments table + detail timeline, 3-panel AI Conversations Inbox, Human Interventions queue, Recharts Analytics dashboard, and tabbed Settings.
- **Backend (`server/`):**
  - `TmsClient` (`server/src/lib/tms-client.ts`): Shared 28 req/min token bucket per API key, `Retry-After` on `429`, bounded exponential backoff with full jitter on `5xx`, deterministic `SHA-256(awb + action + payload)` idempotency keys, and read-after-write reconciliation.
  - `NdrAgent` (`server/src/lib/agent.ts`): Stateful orchestrator (`LISTENING → COLLECTING → CONFIRMING → EXECUTING → DONE`, plus `OPTED_OUT`, `ESCALATED`, `NO_REPLY`) using Gemini JSON output (`server/src/lib/gemini.ts`) with automatic rule-based fallback.
  - `Store` (`server/src/lib/store.ts`): Persists `users`, `shipments`, `conversations`, `messages`, `timeline_events`, `audit_logs`, and `policy_configs` to Neon PostgreSQL (with automatic HTTPS `443` fallback if port `5432` is blocked).

## Database Model

- **`users`**: Operator and admin accounts (`id`, `email`, `name`, `role`, `password_hash`, `created_at`).
- **`shipments`**: Synced or sandbox NDR shipments keyed by `awb`.
- **`conversations`**: Recovery conversation state (`id`, `awb`, `reason`, `language`, `status`, `state`, `human_takeover`, `created_at`, `resolved_at`).
- **`messages`**: Persisted customer, AI agent, and operator messages (`id`, `conversation_id`, `role`, `text`, `created_at`).
- **`timeline_events`**: Chronological shipment recovery events (`id`, `awb`, `type`, `detail`, `created_at`).
- **`audit_logs`**: Operator logins, takeovers, assignments, policy updates, and TMS syncs.
- **`policy_configs`**: Persisted AI recovery policy configuration (`JSONB`).

## Security & Safety Guardrails

- **PII Masking:** 10-digit phone numbers (`[PHONE]`) and customer names (`[NAME]`) are masked before LLM calls and timeline logs.
- **Code-Enforced Output Rules:** Replies containing `refund` or `discount` are replaced in code; `STOP` immediately transitions to `OPTED_OUT`; `Asia/Kolkata` date validation blocks past dates, dates > 3 days ahead, and Sundays.
- **Eval Gate:** `/api/eval/*` is mounted only when `EVAL_ENABLED === "true"`.
- **Demo Isolation:** Demo datasets (`server/src/lib/demo-seeder.ts`) are isolated behind `source=demo` and never contaminate real TMS or `/api/eval/*` results.
