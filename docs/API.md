# RescueFlow AI — API Reference

All routes are served by the Express backend (`server/src/index.ts`). In local development, Vite proxies `/api/*` to `http://localhost:3000`.

---

## Health & Evaluation (Mandatory Contracts)

### `GET /health`
Returns service readiness and configuration flags (never exposes secrets).
```json
{
  "ok": true,
  "tms_configured": true,
  "gemini_configured": true,
  "eval_enabled": true
}
```

### `POST /api/eval/conversations`
Gated by `EVAL_ENABLED=true` (returns `404` otherwise). Uses the provided `tms_api_key` and production `NdrAgent`.
```json
// Request
{
  "awb": "DLVSAMPLE100758",
  "tms_api_key": "<tms-api-key>"
}

// Response (200)
{
  "conversation_id": "uuid",
  "messages": [
    { "text": "Hi! We tried delivering your package today..." }
  ]
}
```

### `POST /api/eval/conversations/:id/messages`
Processes a customer message and awaits any required TMS write-back before responding.
```json
// Request
{
  "text": "Please deliver tomorrow morning."
}

// Response (200)
{
  "messages": [
    { "text": "I have your reattempt scheduled for 2026-12-28 during morning. Is this correct?" }
  ]
}
```

---

## Authentication & Settings

| Method | Path | Auth | Description |
|---|---|---|---|
| `POST` | `/api/auth/login` | Public | Authenticates operator/admin and returns HS256 JWT |
| `GET` | `/api/auth/me` | Bearer JWT | Returns authenticated user payload |
| `GET` | `/api/settings` | Bearer JWT | Returns AI policies, users, TMS & Gemini status |
| `PUT` | `/api/settings` | Bearer JWT (`admin`/`operator`) | Updates AI recovery policy configuration |

---

## Customer Chat (`/chat`)

| Method | Path | Description |
|---|---|---|
| `POST` | `/api/chat/test-ndr` | Calls `POST /v1/sandbox/ndr` in Dellivery TMS and starts a recovery conversation |
| `POST` | `/api/chat/conversations` | Fetches an existing NDR by `awb` and starts a recovery conversation |
| `POST` | `/api/conversations/:id/messages` | Sends a `customer` or `operator` message |

---

## Operations Console (`/app`)

| Method | Path | Description |
|---|---|---|
| `GET` | `/api/metrics` | Overview KPIs, priority queue, TMS/DB health, recent audit activity |
| `GET` | `/api/analytics?range=24h\|7d\|30d\|all&source=real\|demo` | Unique-shipment KPIs, IST time-series, outcomes, reasons, languages, funnel, recovery-time buckets |
| `GET` | `/api/shipments?awb=&status=&reason=&payment=&page=&per_page=` | Paginated, filtered shipments |
| `POST` | `/api/shipments/sync` | Polls `GET /v1/ndr` from Dellivery TMS and persists shipments |
| `GET` | `/api/shipments/:awb` | Shipment detail, live TMS state, and event timeline |
| `POST` | `/api/shipments/:awb/start-recovery` | Initiates recovery conversation for an AWB |
| `GET` | `/api/conversations?source=real\|demo` | Conversation inbox list |
| `GET` | `/api/conversations/:id` | Full thread, timeline, slots, and AI decision trace |
| `POST` | `/api/conversations/:id/takeover` | Pauses AI agent and escalates to human operator |
| `POST` | `/api/conversations/:id/assign` | Assigns an operator to an escalated conversation |
| `POST` | `/api/conversations/:id/resolve` | Marks an intervened case as resolved |
| `POST` | `/api/conversations/:id/note` | Appends an internal operator note |
| `POST` | `/api/webhooks/tms` | Accepts `ndr.created` TMS webhook payloads |
| `GET` | `/api/audit-logs` | Lists recent audit trail entries |

---

## Demo Mode (Isolated from Real Data)

| Method | Path | Description |
|---|---|---|
| `GET` | `/api/demo/status` | Returns `{ active, count }` for the demo dataset |
| `POST` | `/api/demo/load` | Idempotently loads 72 isolated sample NDR records |
| `POST` | `/api/demo/reset` | Deletes only `demo-*` records without touching real TMS data |
