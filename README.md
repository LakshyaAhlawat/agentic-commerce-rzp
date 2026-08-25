# Agentic Commerce (Razorpay AI Buildathon 2026 — Track 1: AI Growth & Agentic Commerce)

**I made a merchant transactable by any AI buyer, with bank-grade governance on every money action.**

Two halves:

1. **An agent-readable catalog & policy layer** — `GET /api/catalog` and `GET /api/policy` expose products, prices,
   stock, and purchase rules as structured, machine-consumable JSON, in the spirit of agentic-commerce protocols
   like ACP/AP2/x402. No auth, no HTML to scrape — any AI buyer (ours, or a third party) can discover this merchant
   and what it will and won't sell an agent, before proposing a single purchase.
2. **An AI buyer agent** (Groq tool-calling, `openai/gpt-oss-120b` by default) that reads that catalog, reasons
   about a goal + budget, and completes checkout against Razorpay test-mode APIs — end to end, gated by the
   merchant's own spending policy, never the agent's own judgment.

## The five things this was built to prove

| Rubric item | Where it lives |
|---|---|
| **Explainable** | Every order carries a `reasoningTrace` (why this item, why this amount, which policy applied). Shown verbatim in the *AI Buyer* and *Approval Gate* tabs, and in the *Audit Ledger*. |
| **Bounded** | `src/lib/policy/engine.ts` is the single server-side choke point: blocked SKUs → per-transaction cap → session budget cap → merchant daily cap → per-category cap. The agent's own reasoning can be wrong; this function is still the last word, checked again in `commerce/purchase.ts` regardless of what the agent's tool calls did. |
| **Gated** | Purchases below `autoApproveThresholdPaise` auto-approve; at/above it they park as `awaiting_approval` until a human clicks *Approve & pay* (`/api/orders/[id]/confirm`). The *Approval Gate* tab also shows a live feed of recently **blocked** attempts. |
| **Audit trail** | `AuditLog` is append-only — `src/lib/audit/logger.ts` is the *only* code path allowed to write to it, and it only ever `create`s rows. The *Audit Ledger* tab is a live, chronological view over it, not just DB rows. |
| **Graceful failure** | A deliberately declined test-mode payment is caught, logged (`PAYMENT_FAILED`), and automatically retried under a fresh idempotency key — recovering to `recovered` without ever crashing. Toggle "Simulate a declined test card" in the *AI Buyer* tab, or see scenario 20 in the batch demo. |

### Measurable results

```bash
npm run demo:batch
```

runs 20 scripted agent purchase attempts against the live catalog + policy engine and prints the pitch numbers:
**% under budget cap, # correctly blocked at the gate, # failures gracefully recovered** — plus a per-scenario
table and sample reasoning traces. The same 20-scenario run is also available as a one-click button in the
*Batch Demo* dashboard tab (`POST /api/agent/batch`), sharing the exact same code path (`src/lib/demo/scenarios.ts`).

### Stretch: merchant spending-policy DSL

The `Policy` table (see `prisma/schema.prisma`, seeded in `prisma/seed.ts`) *is* the DSL: a merchant sets
`maxPerTransactionPaise`, `dailyCapPaise`, `autoApproveThresholdPaise`, a `maxPerCategoryPaise` map, and a
`blockedSkus` list — no code change needed, no redeploy. `GET /api/policy` exposes it to any agent; the policy
engine is the only thing that enforces it.

## Stack

- Next.js 16 (App Router) + TypeScript, Node route handlers
- Prisma + SQLite for the catalog, orders, and the audit ledger
- Razorpay Node SDK (test mode) behind a `PaymentProvider` interface — see [Payments](#payments-real-vs-stub) below
- Groq SDK (`groq-sdk`, tool-calling — `openai/gpt-oss-120b` by default, override with `GROQ_MODEL`) for the
  agent's reasoning loop, with a deterministic rule-based fallback planner when `GROQ_API_KEY` isn't set, so the
  whole app and the batch demo work fully offline

## Getting started

```bash
npm install
cp .env.example .env        # all values are optional — see below
npm run db:migrate          # creates prisma/dev.db and applies migrations
npm run db:seed             # seeds the catalog + default spending policy
npm run dev                 # http://localhost:3000
```

Then, in another terminal:

```bash
npm run demo:batch          # the 20-purchase batch + pitch metrics
```

To reset to a clean demo state at any point:

```bash
rm -f prisma/dev.db && npm run db:migrate && npm run db:seed
```

### Environment variables (all optional)

| Variable | Effect if unset |
|---|---|
| `DATABASE_URL` | Defaults to `file:./dev.db` in `.env.example` — SQLite, no external DB needed. |
| `RAZORPAY_KEY_ID` / `RAZORPAY_KEY_SECRET` | Without both, `getPaymentProvider()` (`src/lib/payments/index.ts`) transparently swaps in the deterministic in-memory stub provider (`src/lib/payments/stub.ts`). The whole app, including the batch demo, runs with zero external accounts. |
| `GROQ_API_KEY` | Without it, `runAgentPurchase()` (`src/lib/agent/loop.ts`) falls back to a deterministic keyword-scoring planner instead of calling an LLM. Same tool sequence (`search_catalog` → `get_session_budget` → `attempt_purchase`), same policy enforcement, just no LLM call. |
| `GROQ_MODEL` | Defaults to `openai/gpt-oss-120b` (`src/lib/agent/groq.ts`). Groq's model lineup changes fairly often — e.g. `llama-3.3-70b-versatile` was deprecated for free/developer keys on 2026-06-17 — so this is env-overridable rather than hardcoded. Check <https://console.groq.com/docs/models> for what's currently live if the default stops working. |

Get Razorpay test-mode keys at <https://dashboard.razorpay.com/app/keys> (Test Mode) and a Groq key at
<https://console.groq.com/keys>.

## Payments: real vs. stub

`src/lib/payments/interface.ts` defines the only contract the rest of the app talks to. Two implementations:

- **`stub.ts`** — deterministic, in-memory. Used whenever Razorpay keys are absent, and always used for the
  fully-autonomous batch demo (there's no human present to hand a card to).
- **`razorpay.ts`** — real integration. `createOrder()` hits the genuine Razorpay Orders API in test mode; every
  order is visible in your Razorpay dashboard. `capturePayment()` deliberately mirrors the stub's deterministic
  success/decline contract rather than attempting a headless card charge — Razorpay's card/UPI capture is a
  PCI-scoped, human-in-the-loop flow (Checkout.js in a browser, or an S2S integration Razorpay only grants to
  approved merchants), and an autonomous agent buying 20 items with nobody at a keyboard has no such human to hand
  a card to. `verifySignature()` implements Razorpay's real HMAC-SHA256 verification scheme and is ready to back a
  future client-side Checkout.js flow, but isn't wired into a route in this build. This tradeoff is documented in
  full in the comment at the top of `src/lib/payments/razorpay.ts`.

## Project structure

```
prisma/
  schema.prisma        Product, Policy (the DSL), AgentSession, Order, AuditLog
  seed.ts               14-product catalog + default policy
src/
  app/
    page.tsx             renders the dashboard
    api/
      catalog/           GET /api/catalog, /api/catalog/[sku]       — the agent-readable catalog
      policy/             GET /api/policy                            — the agent-readable policy DSL
      agent/run/          POST /api/agent/run                        — one agent purchase session
      agent/batch/        POST /api/agent/batch                      — the 20-scenario demo batch
      orders/             GET /api/orders, POST .../[id]/confirm|reject
      audit/               GET /api/audit                             — the ledger, read-only
  components/            Catalog, AI Buyer console, Approval Gate, Batch Demo, Audit Ledger tabs
  lib/
    policy/engine.ts      the single server-side enforcement choke point (bounded + gated)
    payments/             PaymentProvider interface + stub/razorpay implementations
    audit/logger.ts        the only writer to AuditLog (insert-only)
    agent/                 Groq tool-calling loop + deterministic fallback planner
    commerce/purchase.ts   orchestrates policy → gate → payment → audit for every order
    demo/scenarios.ts      the 20 scripted batch scenarios, shared by the CLI script and the API route
  scripts/
    run-batch-demo.ts     npm run demo:batch
```

## Notable design decisions

- **Money is always paise (integers).** No floats anywhere near a price or a cap.
- **One orchestration path.** The interactive UI, the agent tool loop, and the batch demo script all call the same
  `attemptPurchase()` / `executePayment()` functions in `src/lib/commerce/purchase.ts` — there is exactly one place
  in the codebase that can move money.
- **The daily cap is merchant-wide, not per-session**, and accumulates across everything run that day (including
  your own manual testing) — this is deliberate: it's the merchant's actual spend ceiling across every agent
  buying from them, not a per-agent allowance.
