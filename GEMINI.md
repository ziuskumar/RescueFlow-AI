# RescueDesk — Project Rules

## Stack
- Backend: Node 20, Express, TypeScript (strict), pg (Postgres), zod
- Frontend: React 18, Vite, Tailwind CSS v4, shadcn/ui (Base UI, Nova preset)
- Tests: Vitest + Testing Library
- Deploy: single service (Render/Railway)

## UI Rules
- Read DESIGN.md before any UI work
- Use shadcn/ui components from @/components/ui/ for ALL interactive elements
- Never raw divs for buttons, cards, inputs, tables, badges
- All colors from @theme tokens in src/index.css (use Tailwind utilities: bg-void, text-mist, border-graphite, etc.)
- Dark theme is default (bg-void, text-mist)
- Metrics cards: use Steep tokens (bg-mist-gray, text-ink-black, font-serif for numbers)
- Spacing: Tailwind scale only (4, 8, 12, 16, 24, 32). No arbitrary values like p-[13px]
- No inline styles. No arbitrary hex. No Tailwind default palette (blue-500, etc.)
- Radius: rounded-sm (2px), rounded-md (6px), rounded-lg (12px), rounded-xl (24px for Steep cards)
- One primary action per view (acid-lime button)
- No gradients. No glassmorphism. No decorative elements.

## Safety
- Mask PII (name, phone) before any LLM call or log statement
- STOP intent = immediate opt-out, one polite goodbye, done
- NEVER generate text containing "refund" or "discount"
- All eval endpoints gated behind EVAL_ENABLED env var

## Do NOT
- Do not add new npm dependencies without asking
- Do not modify /api/eval/ routes outside of eval feature work
- Do not use arbitrary Tailwind values (p-[13px], bg-[#1a1a1a])
- Do not use inline styles
- Do not use more than 1 accent color per screen   