# RescueFlow AI — Product Discovery

## Problem Understanding
Indian D2C brands and 3PL delivery teams face high Return-to-Origin (RTO) rates on Cash-on-Delivery (COD) shipments when delivery attempts fail due to:
- Customers being unreachable or unavailable at the doorstep.
- Incomplete or inaccurate delivery addresses and missing landmarks.
- Last-minute customer refusals or confusion over order details.

Manual phone follow-ups by small ops teams (5–10 operators) do not scale, leading to delayed re-attempts and avoidable reverse logistics costs.

## Proposed Solution
**RescueFlow AI** automates first-mile NDR resolution through a WhatsApp-style multilingual chat experience backed by strict backend policy enforcement and idempotent TMS write-backs:
1. Detect failed deliveries (TMS polling / webhooks / sandbox NDR creation).
2. Engage customers in **English, Hindi, Hinglish, or Tamil**.
3. Collect structured recovery slots (re-attempt date/slot, corrected address + pincode + landmark, prepaid switch, or confirmed RTO).
4. Validate every action in backend code (IST date range, Sunday blocking, pincode serviceability, PII masking, `STOP` opt-out, no `refund`/`discount` promises).
5. Obtain explicit customer confirmation before writing back to the TMS with read-after-write reconciliation.
6. Provide an operations console for live monitoring, analytics, and 1-click human takeover.

## Operational Workflow
- **Automated Path:** `NDR Detected → AI Outreach → Slot/Address Collected → Policy Validated → Customer Confirmed → TMS Write-Back → Verified`.
- **Escalation Path:** Abusive messages or operator takeover immediately pause the AI agent and route the thread to the **Human Interventions** queue.

## Key Assumptions & Product Decisions
- **Chat Transport:** Uses a WhatsApp-style web chat UI (`/chat`) rather than a live Meta WhatsApp Business API webhook, keeping evaluation self-contained.
- **Database Resilience:** Uses PostgreSQL (Neon) with an automatic HTTPS `/sql` fallback on port `443` when outbound TCP `5432` is blocked by local firewalls.
- **Demo Isolation:** Demo datasets are tagged and queried separately (`source=demo` vs `source=real`) so evaluation and production metrics are never contaminated.
- **Future Scope:** Outbound voice calls, live WhatsApp Business API transport, and multi-tenant per-brand policy overrides.
