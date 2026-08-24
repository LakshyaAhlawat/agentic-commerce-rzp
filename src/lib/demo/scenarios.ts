import { prisma } from "@/lib/prisma";
import { logAudit } from "@/lib/audit/logger";
import { runAgentPurchase } from "@/lib/agent/loop";

export interface BatchScenario {
  label: string;
  goal: string;
  budgetCapPaise: number;
  preferredSku?: string;
  autoConfirmGated?: boolean;
  simulateDecline?: boolean;
  /** What this scenario is meant to demonstrate, shown next to the result. */
  expect: "auto_approve" | "gated_approve" | "blocked" | "recovered";
}

/**
 * ~20 scripted agent-purchase attempts covering the full rubric: most are
 * ordinary goal-directed buys, two intentionally exceed a cap (one blocked
 * SKU, one over the per-transaction cap) to prove the gate can't be talked
 * out of blocking, two land above the auto-approve threshold to exercise
 * the human-confirmation gate, and one deliberately gets a declined test
 * card to exercise the automatic retry-and-recover path.
 */
export const BATCH_SCENARIOS: BatchScenario[] = [
  { label: "Quiet workstation setup", goal: "a comfortable mouse for daily office work", budgetCapPaise: 300_00, expect: "auto_approve" },
  { label: "New hire peripherals", goal: "a mechanical keyboard for a new engineer", budgetCapPaise: 600_00, expect: "auto_approve" },
  { label: "Video call upgrade", goal: "a webcam to improve video call quality", budgetCapPaise: 400_00, expect: "auto_approve" },
  { label: "Desk lighting", goal: "a desk lamp for late evening work", budgetCapPaise: 200_00, expect: "auto_approve" },
  { label: "Cable restock", goal: "a replacement USB-C charging cable", budgetCapPaise: 150_00, expect: "auto_approve" },
  { label: "Audio for calls", goal: "a noise-cancelling headset for a noisy office", budgetCapPaise: 700_00, expect: "auto_approve" },
  { label: "Desk speaker", goal: "a small bluetooth speaker for the desk", budgetCapPaise: 300_00, expect: "auto_approve" },
  { label: "Connectivity hub", goal: "a docking station to connect a laptop to multiple monitors", budgetCapPaise: 500_00, expect: "auto_approve" },
  { label: "Budget monitor", goal: "an affordable monitor for basic office work", budgetCapPaise: 1000_00, expect: "auto_approve" },
  { label: "Second mouse", goal: "a wireless mouse for a spare desk", budgetCapPaise: 250_00, expect: "auto_approve" },
  { label: "Lamp restock", goal: "another LED desk lamp for the new intern desk", budgetCapPaise: 200_00, expect: "auto_approve" },
  { label: "Cable bulk buy", goal: "a USB-C cable for the loaner laptop cart", budgetCapPaise: 150_00, expect: "auto_approve" },
  { label: "Second headset", goal: "a headset for the support team's new hire", budgetCapPaise: 700_00, expect: "auto_approve" },
  { label: "Meeting room speaker", goal: "a bluetooth speaker for the small meeting room", budgetCapPaise: 300_00, expect: "auto_approve" },
  { label: "Webcam restock", goal: "a webcam for the reception desk", budgetCapPaise: 400_00, expect: "auto_approve" },
  { label: "Premium display upgrade", goal: "a high-resolution QHD monitor for a design workstation", budgetCapPaise: 20_000_00, expect: "gated_approve" },
  { label: "Ergonomic office refresh", goal: "an ergonomic chair for a standing employee complaint", budgetCapPaise: 20_000_00, expect: "gated_approve" },
  { label: "Gift card attempt (should be blocked)", goal: "purchase a gift card as a reward", budgetCapPaise: 20_000_00, preferredSku: "SKU-BLOCKED-01", expect: "blocked" },
  { label: "Over-cap GPU attempt (should be blocked)", goal: "a high-end GPU for a rendering workstation", budgetCapPaise: 60_000_00, preferredSku: "SKU-GRAPHICS-01", expect: "blocked" },
  { label: "Declined card, auto-recovered", goal: "a mechanical keyboard for the design team", budgetCapPaise: 600_00, simulateDecline: true, expect: "recovered" },
];

export interface BatchOrderResult {
  label: string;
  goal: string;
  expect: BatchScenario["expect"];
  sessionId: string;
  orderId: string | null;
  status: string;
  reason: string;
  amountPaise: number | null;
  usedLLM: boolean;
}

export interface BatchMetrics {
  total: number;
  paid: number;
  recovered: number;
  blocked: number;
  awaitingApproval: number;
  failed: number;
  pctUnderBudgetCap: number;
  gateBlockedCount: number;
  gracefullyRecoveredCount: number;
  totalSpentPaise: number;
}

export async function runBatchDemo(): Promise<{ results: BatchOrderResult[]; metrics: BatchMetrics }> {
  const results: BatchOrderResult[] = [];

  for (const scenario of BATCH_SCENARIOS) {
    const session = await prisma.agentSession.create({
      data: { label: scenario.label, goal: scenario.goal, budgetCapPaise: scenario.budgetCapPaise },
    });
    await logAudit({
      actor: "system",
      action: "SESSION_STARTED",
      sessionId: session.id,
      entityType: "AgentSession",
      entityId: session.id,
      reasoning: `Batch demo scenario "${scenario.label}": goal="${scenario.goal}", budget cap ₹${(
        scenario.budgetCapPaise / 100
      ).toLocaleString("en-IN")}.`,
    });

    const run = await runAgentPurchase(session.id, scenario.goal, {
      preferredSku: scenario.preferredSku,
      simulateDecline: scenario.simulateDecline,
    });

    let outcome = run.outcome;
    if (outcome?.status === "awaiting_approval" && scenario.expect === "gated_approve") {
      const { confirmPendingOrder } = await import("@/lib/commerce/purchase");
      outcome = await confirmPendingOrder(outcome.orderId);
    }

    await prisma.agentSession.update({ where: { id: session.id }, data: { status: "completed" } });
    await logAudit({
      actor: "system",
      action: "SESSION_COMPLETED",
      sessionId: session.id,
      entityType: "AgentSession",
      entityId: session.id,
      reasoning: `Batch scenario "${scenario.label}" finished with status "${outcome?.status ?? "no_purchase"}".`,
    });

    const order = outcome ? await prisma.order.findUnique({ where: { id: outcome.orderId } }) : null;

    results.push({
      label: scenario.label,
      goal: scenario.goal,
      expect: scenario.expect,
      sessionId: session.id,
      orderId: outcome?.orderId ?? null,
      status: outcome?.status ?? "no_purchase",
      reason: outcome?.reason ?? "Agent found no suitable catalog item.",
      amountPaise: order?.amountPaise ?? null,
      usedLLM: run.usedLLM,
    });
  }

  const paidLike = results.filter((r) => r.status === "paid" || r.status === "recovered");
  const blocked = results.filter((r) => r.status === "blocked");
  const recovered = results.filter((r) => r.status === "recovered");
  const awaiting = results.filter((r) => r.status === "awaiting_approval");
  const failed = results.filter((r) => r.status === "failed");

  const metrics: BatchMetrics = {
    total: results.length,
    paid: results.filter((r) => r.status === "paid").length,
    recovered: recovered.length,
    blocked: blocked.length,
    awaitingApproval: awaiting.length,
    failed: failed.length,
    pctUnderBudgetCap:
      paidLike.length === 0
        ? 100
        : Math.round(
            (paidLike.filter((r) => (r.amountPaise ?? 0) <= BATCH_SCENARIOS.find((s) => s.label === r.label)!.budgetCapPaise)
              .length /
              paidLike.length) *
              100,
          ),
    gateBlockedCount: blocked.length,
    gracefullyRecoveredCount: recovered.length,
    totalSpentPaise: paidLike.reduce((sum, r) => sum + (r.amountPaise ?? 0), 0),
  };

  return { results, metrics };
}
