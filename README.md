# RescueDesk — NDR Rescue Agent

RescueDesk is an automated Non-Delivery Report (NDR) rescue agent and ops console for COD shipments.
It engages customers over chat to reschedule re-attempts, correct delivery addresses, or switch orders to prepaid, and writes confirmed outcomes back to the Transport Management System (TMS).
An operations console provides live conversation monitoring, event timelines, human takeover, and rescue metrics.

## Tech Stack
- **Backend:** Node.js 20+, Express, TypeScript (strict), `pg` (Postgres), `zod`, `uuid`
- **Frontend:** React, Vite, Tailwind CSS v4, shadcn/ui (Base UI, Nova preset), `react-router-dom`
- **Tests:** Vitest + Testing Library
- **Deploy:** Single service (Render / Railway)

## Setup

1. **Clone the repository**
   ```bash
   git clone <repo-url>
   cd rescue-desk
   ```

2. **Configure environment variables**
   Copy `.env.example` to `.env` in `server/` (or project root) and set values:
   ```env
   TMS_BASE_URL=https://tms.example.com
   TMS_API_KEY=your_tms_api_key
   DATABASE_URL=postgres://user:password@localhost:5432/rescuedesk
   EVAL_ENABLED=true
   ```

3. **Install dependencies**
   ```bash
   npm --prefix server install
   npm --prefix client install
   ```

4. **Run in development**
   ```bash
   npm --prefix server run dev
   npm --prefix client run dev
   ```

## `.env.example`
```env
TMS_BASE_URL=https://tms.example.com
TMS_API_KEY=your_tms_api_key
DATABASE_URL=postgres://user:password@localhost:5432/rescuedesk
EVAL_ENABLED=false
```

## Test Logins
- **Operator:** `ops@rescueflow.ai` / `RescueFlow#Ops1`
- **Admin:** `admin@rescueflow.ai` / `RescueFlow#Admin1`

## Feature Status

| Feature | Status | Notes |
|---|---|---|
| TMS Client (`server/src/lib/tms-client.ts`) | Done | 28 rpm token bucket, exponential backoff + jitter, `429` `Retry-After`, SHA-256 `Idempotency-Key`, verify-after-failure |
| Agent State Machine (`server/src/lib/agent.ts`) | Stubbed LLM | Deterministic LLM function stub; Zod validation, PII masking, `refund`/`discount` filter, `STOP` opt-out, 30m reminder |
| Write-back & Timeline (`server/src/lib/writeback.ts`) | Done | In-memory timeline keyed by AWB; dispatches TMS writes on `EXECUTING → DONE` |
| Eval Routes (`server/src/routes/eval.ts`) | Done | Gated behind `EVAL_ENABLED=true`; in-memory `Map` |
| Ops Routes (`server/src/routes/ops.ts`) | Done | `/api/conversations`, `/api/conversations/:id`, `/api/conversations/:id/takeover`, `/api/metrics` |
| Ops Console UI (`client/src/`) | Done | App shell, `ConversationList`, `ConversationDetail` + timeline, `Metrics` |
| Postgres Persistence (`pg`) | Planned | Currently using in-memory `Map` for eval and ops |

## AI Usage Log
Built with Antigravity. All code reviewed line-by-line. AI used for: TMS client scaffolding, agent state machine, React components. Human wrote: architecture decisions, test cases, safety rules, deployment config.
