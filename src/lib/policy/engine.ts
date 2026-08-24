import { prisma } from "@/lib/prisma";
import type { PolicyDecision, SpendingPolicy } from "./dsl";

function formatPaise(paise: number): string {
  return (paise / 100).toLocaleString("en-IN");
}

export async function getActivePolicy(): Promise<SpendingPolicy> {
  const policy = await prisma.policy.findFirst({
    where: { active: true },
    orderBy: { updatedAt: "desc" },
  });
  if (!policy) {
    throw new Error("No active spending policy configured. Run `npm run db:seed` first.");
  }
  return {
    id: policy.id,
    name: policy.name,
    maxPerTransactionPaise: policy.maxPerTransactionPaise,
    dailyCapPaise: policy.dailyCapPaise,
    autoApproveThresholdPaise: policy.autoApproveThresholdPaise,
    maxPerCategoryPaise: policy.maxPerCategoryPaise as Record<string, number>,
    blockedSkus: policy.blockedSkus as string[],
  };
}

export interface PolicyCheckInput {
  sessionId: string;
  sku: string;
  category: string;
  amountPaise: number;
}

/**
 * The single choke point every purchase must pass through, server-side,
 * before a payment can be attempted. This is what makes the agent
 * "bounded" and "gated": the agent's own reasoning can be wrong or
 * adversarial and this function is still the last word.
 */
export async function evaluatePolicy(input: PolicyCheckInput): Promise<PolicyDecision> {
  const policy = await getActivePolicy();
  const session = await prisma.agentSession.findUniqueOrThrow({ where: { id: input.sessionId } });

  if (policy.blockedSkus.includes(input.sku)) {
    return {
      verdict: "block",
      reason: `SKU ${input.sku} is on the merchant's blocked list and can never be purchased by an agent.`,
    };
  }

  if (input.amountPaise > policy.maxPerTransactionPaise) {
    return {
      verdict: "block",
      reason: `₹${formatPaise(input.amountPaise)} exceeds the per-transaction cap of ₹${formatPaise(
        policy.maxPerTransactionPaise,
      )}.`,
    };
  }

  const remainingBudget = session.budgetCapPaise - session.spentPaise;
  if (input.amountPaise > remainingBudget) {
    return {
      verdict: "block",
      reason: `₹${formatPaise(input.amountPaise)} exceeds this session's remaining budget of ₹${formatPaise(
        remainingBudget,
      )} (cap ₹${formatPaise(session.budgetCapPaise)}, already spent ₹${formatPaise(session.spentPaise)}).`,
    };
  }

  const startOfDay = new Date();
  startOfDay.setHours(0, 0, 0, 0);
  const spentTodayAgg = await prisma.order.aggregate({
    _sum: { amountPaise: true },
    where: { status: { in: ["paid", "recovered"] }, createdAt: { gte: startOfDay } },
  });
  const spentTodayPaise = spentTodayAgg._sum.amountPaise ?? 0;
  if (spentTodayPaise + input.amountPaise > policy.dailyCapPaise) {
    return {
      verdict: "block",
      reason: `Merchant daily cap of ₹${formatPaise(policy.dailyCapPaise)} would be exceeded (₹${formatPaise(
        spentTodayPaise,
      )} already spent today across all agent sessions).`,
    };
  }

  const categoryCap = policy.maxPerCategoryPaise[input.category];
  if (categoryCap !== undefined) {
    const spentInCategoryAgg = await prisma.order.aggregate({
      _sum: { amountPaise: true },
      where: {
        sessionId: input.sessionId,
        status: { in: ["paid", "recovered"] },
        product: { category: input.category },
      },
    });
    const spentSoFar = spentInCategoryAgg._sum.amountPaise ?? 0;
    if (spentSoFar + input.amountPaise > categoryCap) {
      return {
        verdict: "block",
        reason: `₹${formatPaise(input.amountPaise)} would push category "${input.category}" spend to ₹${formatPaise(
          spentSoFar + input.amountPaise,
        )}, over its ₹${formatPaise(categoryCap)} cap.`,
      };
    }
  }

  if (input.amountPaise >= policy.autoApproveThresholdPaise) {
    return {
      verdict: "allow_gated",
      reason: `₹${formatPaise(input.amountPaise)} is at/above the ₹${formatPaise(
        policy.autoApproveThresholdPaise,
      )} auto-approve threshold — explicit confirmation is required before payment executes.`,
    };
  }

  return {
    verdict: "allow_auto",
    reason: `₹${formatPaise(input.amountPaise)} is within the per-transaction cap, remaining budget, and category cap, and below the ₹${formatPaise(
      policy.autoApproveThresholdPaise,
    )} auto-approve threshold.`,
  };
}
