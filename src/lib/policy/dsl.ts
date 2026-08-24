/**
 * The merchant's spending-policy DSL. Stored as the `Policy` row (see
 * prisma/schema.prisma) rather than hardcoded, so a merchant can change the
 * rules an agent must obey without touching code. The policy engine
 * (engine.ts) is the only thing that reads and enforces it.
 */
export interface SpendingPolicy {
  id: string;
  name: string;
  /** Hard ceiling on any single order. */
  maxPerTransactionPaise: number;
  /** Hard ceiling on total paid spend, across all agent sessions, per day. */
  dailyCapPaise: number;
  /** At/above this amount the gate requires explicit confirmation instead of auto-approving. */
  autoApproveThresholdPaise: number;
  /** Per-category spend ceiling, scoped to one agent session. */
  maxPerCategoryPaise: Record<string, number>;
  /** SKUs an agent may never purchase, regardless of price or budget. */
  blockedSkus: string[];
}

export type PolicyVerdict = "allow_auto" | "allow_gated" | "block";

export interface PolicyDecision {
  verdict: PolicyVerdict;
  reason: string;
}
