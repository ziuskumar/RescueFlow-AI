# RescueFlow AI

### Every failed delivery deserves another chance.

![Node.js](https://img.shields.io/badge/Node.js-20%2B-27a644?style=flat-square)
![TypeScript](https://img.shields.io/badge/TypeScript-Strict-d0d6e0?style=flat-square)
![React](https://img.shields.io/badge/React-19%20%2B%20Vite-e4f222?style=flat-square&labelColor=08090a)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-Neon-27a644?style=flat-square)
![Tests](https://img.shields.io/badge/Tests-41%20Passing-27a644?style=flat-square)

**RescueFlow AI** is an AI-powered delivery recovery platform built for Indian logistics and D2C operations teams. It detects failed Cash-on-Delivery (COD) and prepaid delivery attempts (NDRs), engages customers in multilingual WhatsApp-style conversations, enforces strict backend recovery policies, and executes idempotent, verified write-backs to the Transport Management System (TMS).

- **Live Deployment (Vercel):** https://rescue-flow-ai-swart.vercel.app
  - **Operations Console (Interventions):** https://rescue-flow-ai-swart.vercel.app/app/interventions
  - **Customer Recovery Chat:** https://rescue-flow-ai-swart.vercel.app/chat
- **GitHub Repository:** https://github.com/ziuskumar/RescueFlow-AI
- **Local Development:** Frontend at `http://localhost:5173` · Backend API at `http://localhost:3000`

> **Note on Visual Previews:** The application includes an interactive scenario demo on `/` (`LandingPage`), a live WhatsApp-style recovery chat at `/chat`, and a multi-screen Operations Console at `/app`. Static PNG screenshots are not checked in because local headless Chrome remote debugging was unavailable during packaging.

---

## The Problem & The Solution

### The Problem
- **High RTO Costs:** Failed delivery attempts (unreachable phone, customer unavailable, incomplete address, refusal) drive avoidable Return-to-Origin (RTO) shipments.
- **Manual Bottlenecks:** Ops teams manually calling customers one by one cannot scale across hundreds of daily NDRs.
- **Fragile Integrations:** Logistics APIs enforce strict rate limits and experience transient 5xx failures that can cause duplicate writes if retried naively.

### The Solution
RescueFlow AI automates end-to-end NDR recovery across three connected experiences backed by a single recovery engine:
1. **Detects NDRs** from the Dellivery TMS (`/v1/ndr`, webhooks, or `/v1/sandbox/ndr`).
2. **Contacts customers** in **English, Hindi, Hinglish, or Tamil** via a WhatsApp-style chat interface.
3. **Classifies intent & extracts slots** using **Google Gemini** (with a deterministic rule-based fallback) and strict **Zod** schema validation.
4. **Enforces policies in backend code** (Asia/Kolkata date window, Sunday blocking, pincode serviceability, PII masking, `STOP` opt-out, no `refund`/`discount` promises).
5. **Obtains customer confirmation** before executing any state-changing TMS write.
6. **Reconciles writes** with deterministic `Idempotency-Key` headers and read-after-write verification (`GET /v1/shipments/{awb}`).
7. **Empowers operators** via an Operations Command Center with live escalation queues, AI decision transparency, and 1-click human takeover.

---

## Architecture

```mermaid
flowchart LR
  Customer["Customer (/chat)"] --> React["React + Vite SPA (client/)"]
  Operator["Human Operator (/app)"] --> React
  React --> Express["Express API (server/)"]
  Express --> Auth["JWT Auth & RBAC"]
  Express --> Orchestrator["NdrAgent State Machine"]
  Orchestrator --> LLM["Gemini API / Rule-Based Fallback"]
  Orchestrator --> Policy["Zod + Policy Validation\n(IST Dates, No Sunday, PII, STOP)"]
  Policy --> Writeback["Recovery Write-back Service"]
  Writeback --> TmsClient["TmsClient\n(28 rpm, Retry, Idempotency, Reconcile)"]
  TmsClient --> Dellivery["Dellivery Sandbox TMS (/v1/*)"]
  Express --> Store["Store (pg Pool / Neon HTTPS 443)"]
  Store --> Neon[("Neon PostgreSQL\nusers, shipments, conversations,\nmessages, timeline_events,\naudit_logs, policy_configs")]
  Express --> Analytics["Analytics Pipeline (/api/analytics)"]
  Analytics --> Store
```

---

## Recovery Workflow

```mermaid
flowchart TD
  Start["NDR Detected"] --> Contact["Initial Greeting Sent (by NDR Reason)"]
  Contact --> Msg["Customer Message Received (PII Masked)"]
  Msg --> Intent{"Intent & Policy Check"}
  Intent -- "STOP" --> OptOut["OPTED_OUT: Polite Goodbye + TMS opt-out"]
  Intent -- "Abuse" --> Escalate["ESCALATED: Human Takeover Queue"]
  Intent -- "Invalid Date / Sunday / Unserviceable Pin" --> Reask["Reject & Ask Valid Option"]
  Reask --> Msg
  Intent -- "Valid Slot / Address / Prepaid / RTO" --> Confirm["CONFIRMING: Read Back & Ask Confirmation"]
  Confirm -- "Customer Confirms" --> Write["EXECUTING: Idempotent TMS Write-Back"]
  Write -- "5xx / Timeout" --> Reconcile["GET /v1/shipments/{awb} Reconciliation"]
  Reconcile -- "Already Applied" --> Done["DONE: Final Confirmation + Timeline"]
  Reconcile -- "Not Applied" --> Write
  Write -- "200 OK" --> Done
```

---

## Feature Overview

| Capability | Status | Details |
|---|---|---|
| **Multilingual AI Recovery** | Implemented | English, Hindi, Hinglish, and Tamil via Gemini REST + rule-based fallback (`server/src/lib/agent.ts`) |
| **Dellivery TMS Integration** | Implemented | Shared 28 req/min token bucket, `429` `Retry-After`, exponential backoff + full jitter, `SHA-256` idempotency, read-after-write reconciliation (`server/src/lib/tms-client.ts`) |
| **Operations Command Center (`/app`)** | Implemented | Compact 4-KPI strip, Priority Recovery Queue, TMS/AI/Intervention health panels, Recharts intelligence, activity timeline |
| **Shipment Management (`/app/shipments`)** | Implemented | Server-filtered & paginated table, TMS NDR sync, shipment detail + recovery timeline |
| **3-Panel AI Inbox (`/app/conversations`)** | Implemented | Searchable inbox, WhatsApp-style thread, AI Decision Transparency panel, operator notes, 1-click takeover |
| **Human Interventions (`/app/interventions`)** | Implemented | Escalation metrics, waiting duration, operator assignment, reply composer, case resolution |
| **Recovery Analytics (`/app/analytics`)** | Implemented | 8 KPIs, 6 working Recharts/funnel visualizations, `24h`/`7d`/`30d`/`all` IST filtering, unique-AWB deduplication |
| **Customer Chat (`/chat`)** | Implemented | WhatsApp-style web chat + `"Create test NDR"` against live Dellivery sandbox |
| **Demo / Sample Data Mode** | Implemented | 72 isolated demo NDRs (`Load Demo Data` / `Reset Demo Data`), never mixed with real TMS or eval data |
| **Auth, RBAC & Audit Trail** | Implemented | HS256 JWT authentication, `admin` / `operator` roles, Neon-persisted audit logs |
| **Live WhatsApp Business API** | Planned | Currently uses a simulated WhatsApp-style web chat UI (`/chat`) |
| **Outbound Voice Calls** | Planned | Out of scope for current release |

---

## Technology Stack

| Layer | Technology | Responsibility |
|---|---|---|
| **Frontend** | React 19, TypeScript, Vite 8 | SPA routing (`react-router-dom`) and UI rendering |
| **Styling** | Tailwind CSS v4, shadcn/ui (Base UI), Lucide React | Design system following `Design.md` |
| **Charts** | Recharts | Time-series, donut, reason, language, and recovery-time charts |
| **Animation** | GSAP + ScrollTrigger | Lazy-loaded landing page storytelling (`prefers-reduced-motion` aware) |
| **Backend** | Node.js 22, Express 4, TypeScript (strict) | REST APIs, state machine, TMS integration |
| **Database** | PostgreSQL (Neon) + `pg` | Persistent storage with automatic HTTPS `443` fallback |
| **AI & Validation** | Google Gemini REST API + Zod | Structured JSON extraction and schema enforcement |
| **Authentication** | Node `crypto` HS256 JWT | Stateless operator/admin authentication and RBAC |
| **Testing** | Vitest + React Testing Library + jsdom | 27 server tests and 15 client tests |

---

## Project Structure

```text
.
├── client/
│   ├── public/favicon.svg
│   ├── src/
│   │   ├── components/
│   │   │   ├── ui/                  # shadcn/ui primitives + toast.tsx
│   │   │   ├── PublicNav.tsx
│   │   │   └── PublicFooter.tsx
│   │   ├── lib/auth.tsx             # JWT AuthProvider & authFetch
│   │   ├── pages/
│   │   │   ├── LandingPage.tsx      # / (GSAP + 4-scenario interactive demo)
│   │   │   ├── PlatformPage.tsx     # /platform
│   │   │   ├── HowItWorksPage.tsx   # /how-it-works
│   │   │   ├── SolutionsPage.tsx    # /solutions
│   │   │   ├── LoginPage.tsx        # /login
│   │   │   ├── CustomerChatPage.tsx # /chat
│   │   │   ├── OpsOverviewPage.tsx  # /app
│   │   │   ├── ShipmentsPage.tsx    # /app/shipments
│   │   │   ├── ShipmentDetailPage.tsx
│   │   │   ├── ConversationList.tsx # /app/conversations
│   │   │   ├── ConversationDetail.tsx
│   │   │   ├── InterventionsPage.tsx# /app/interventions
│   │   │   ├── AnalyticsPage.tsx    # /app/analytics
│   │   │   ├── SettingsPage.tsx     # /app/settings
│   │   │   └── __tests__/           # 7 React Testing Library test files
│   │   └── App.tsx
│   └── vite.config.ts
├── server/
│   ├── src/
│   │   ├── lib/
│   │   │   ├── agent.ts             # NdrAgent state machine & safety rules
│   │   │   ├── auth.ts              # HS256 JWT sign/verify & RBAC middleware
│   │   │   ├── date-policy.ts       # Asia/Kolkata today..+3d & non-Sunday policy
│   │   │   ├── demo-seeder.ts       # Isolated 72-record demo dataset
│   │   │   ├── env.ts               # .env loader
│   │   │   ├── gemini.ts            # Gemini JSON REST client
│   │   │   ├── store.ts             # Neon PostgreSQL + in-memory repository
│   │   │   ├── tms-client.ts        # Dellivery TMS client
│   │   │   └── writeback.ts         # Write-back dispatcher & timeline store
│   │   ├── routes/
│   │   │   ├── auth.ts              # /api/auth/*
│   │   │   ├── eval.ts              # /api/eval/* (gated by EVAL_ENABLED)
│   │   │   └── ops.ts               # /api/* (chat, shipments, analytics, demo)
│   │   └── index.ts
│   └── tests/                       # 6 Vitest server test suites
├── docs/
│   ├── API.md
│   └── discovery.md
├── ARCHITECTURE.md
├── Design.md
├── .env.example
└── README.md
```

---

## Installation & Local Setup (Windows PowerShell)

### Prerequisites
- Node.js 20+ (tested on v22.14.0)
- A Neon PostgreSQL connection string (`DATABASE_URL`)
- A Dellivery Sandbox TMS API key (`TMS_API_KEY`)
- (Optional) A Google Gemini API key (`GEMINI_API_KEY`)

### Setup Steps

```powershell
# 1. Clone the repository
git clone https://github.com/ziuskumar/RescueFlow-AI.git
cd RescueFlow-AI

# 2. Configure environment variables (never commit server/.env)
Copy-Item .env.example server\.env
# Edit server\.env with your TMS_API_KEY, DATABASE_URL, and GEMINI_API_KEY

# 3. Install dependencies
npm --prefix server install
npm --prefix client install

# 4. Start backend (port 3000) and frontend (port 5173) in separate terminals
npm --prefix server run dev
npm --prefix client run dev
```

### Run Tests & Production Build

```powershell
# Server tests (27 tests)
npm --prefix server test

# Client tests (15 tests)
npm --prefix client test

# Production builds
npm --prefix client run build
npm --prefix server run build
```

---

## Demo & Testing Guide

1. **Operator Sign In (`/login`):** Sign in with an operator or admin account configured in `server/src/lib/store.ts` to access `/app/*`.
2. **Customer Recovery Chat (`/chat`):** Click **Create test NDR** to generate a real sandbox shipment in Dellivery TMS, then reply in English (`"Tomorrow morning"`), Hinglish (`"Kal subah bhej do"`), Hindi (`"कल सुबह"`), Tamil (`"நாளை காலை"`), or send `"STOP"` to test immediate opt-out.
3. **Demo Data Mode (`/app/analytics` & `/app/conversations`):**
   - Click **Load Demo Data** to seed 72 isolated sample NDRs across all reasons, languages, and outcomes.
   - A **`DEMO DATA`** badge clearly marks demo views; real TMS and `/api/eval/*` data remain completely isolated (`source=real` vs `source=demo`).
   - Click **Reset Demo Data** → **Confirm Reset** to remove only demo records.

---

## API & Evaluation Contracts

See [docs/API.md](file:///c:/Users/ASUS/Downloads/Accio%20AI%20Open/docs/API.md) for the full API reference. The mandatory evaluation endpoints (`EVAL_ENABLED=true`) preserve their exact contracts:

- `POST /api/eval/conversations` → `{ "awb": "...", "tms_api_key": "..." }` → `{ "conversation_id": "...", "messages": [{ "text": "..." }] }`
- `POST /api/eval/conversations/:id/messages` → `{ "text": "..." }` → `{ "messages": [{ "text": "..." }] }`

---

## Security & Reliability

- **PII Masking:** Phone numbers (`[PHONE]`) and customer names (`[NAME]`) are masked before LLM prompts and timeline logs.
- **Code-Enforced Content Policy:** Replies containing `refund` or `discount` are replaced in backend code.
- **Date & Pincode Guardrails:** `Asia/Kolkata` date validation rejects past dates, dates > 3 days ahead, and Sundays; address updates verify pincode serviceability via `/v1/pincodes/{pin}`.
- **Idempotency & Rate Limiting:** Writes use deterministic `SHA-256(awb + action + payload)` `Idempotency-Key` headers, a shared 28 req/min token bucket per API key, and read-after-write reconciliation on `5xx`/timeouts.

---

## AI Usage Log
Built with Antigravity. All code reviewed line-by-line. AI used for: TMS client scaffolding, agent state machine, React components, and documentation. Human wrote: architecture decisions, test cases, safety rules, and environment configuration.
