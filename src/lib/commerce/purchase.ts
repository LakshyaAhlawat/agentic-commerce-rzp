import crypto from "node:crypto";
import { prisma } from "@/lib/prisma";
import { evaluatePolicy } from "@/lib/policy/engine";
import { getPaymentProvider } from "@/lib/payments";
import { logAudit } from "@/lib/audit/logger";

export interface AttemptPurchaseInput {
  sessionId: string;
  sku: string;
  quantity?: number;
  /** The agent's human-readable "why this item, why this amount" explanation. */
  reasoningTrace: string;
  /**
   * If true, a gated (above-threshold) decision is executed immediately
   * instead of parking as awaiting_approval — used by the batch demo script
   * to simulate a human clicking "confirm", and by the UI's confirm action.
   */
  autoConfirmGated?: boolean;
  /** Demo-only: force the first payment attempt to be declined, to exercise the graceful-failure path. */
  simulateDecline?: boolean;
}

export interface PurchaseOutcome {
  orderId: string;
  status: string;
  reason: string;
}

/**
 * The single orchestration path every purchase goes through — the agent
 * tool loop, the batch demo script, and the interactive "confirm" button in
 * the UI all call this same function, so there is exactly one place that
 * can move money.
 */
export async function attemptPurchase(input: AttemptPurchaseInput): Promise<PurchaseOutcome> {
  const quantity = input.quantity ?? 1;
  const product = await prisma.product.findUnique({ where: { sku: input.sku } });
  if (!product) {
    throw new Error(`Unknown SKU: ${input.sku}`);
  }

  const amountPaise = product.priceInPaise * quantity;

  await logAudit({
    actor: "agent",
    action: "SEARCH_CATALOG",
    sessionId: input.sessionId,
    entityType: "Product",
    entityId: product.id,
    reasoning: input.reasoningTrace,
  });

  const decision = await evaluatePolicy({
    sessionId: input.sessionId,
    sku: product.sku,
    category: product.category,
    amountPaise,
  });

  await logAudit({
    actor: "gate",
    action: "POLICY_CHECK",
    sessionId: input.sessionId,
    entityType: "Product",
    entityId: product.id,
    reasoning: decision.reason,
    metadata: { verdict: decision.verdict, sku: product.sku, amountPaise },
  });

  if (decision.verdict === "block") {
    const order = await prisma.order.create({
      data: {
        sessionId: input.sessionId,
        productId: product.id,
        quantity,
        amountPaise,
        status: "blocked",
        policyDecision: decision.verdict,
        reasoningTrace: `${input.reasoningTrace}\n\n[Gate] ${decision.reason}`,
        idempotencyKey: crypto.randomUUID(),
      },
    });
    await logAudit({
      actor: "gate",
      action: "GATE_BLOCK",
      sessionId: input.sessionId,
      entityType: "Order",
      entityId: order.id,
      reasoning: decision.reason,
    });
    return { orderId: order.id, status: order.status, reason: decision.reason };
  }

  if (decision.verdict === "allow_gated" && !input.autoConfirmGated) {
    const order = await prisma.order.create({
      data: {
        sessionId: input.sessionId,
        productId: product.id,
        quantity,
        amountPaise,
        status: "awaiting_approval",
        policyDecision: decision.verdict,
        reasoningTrace: `${input.reasoningTrace}\n\n[Gate] ${decision.reason}`,
        idempotencyKey: crypto.randomUUID(),
      },
    });
    await logAudit({
      actor: "gate",
      action: "GATE_AWAITING_APPROVAL",
      sessionId: input.sessionId,
      entityType: "Order",
      entityId: order.id,
      reasoning: decision.reason,
    });
    return { orderId: order.id, status: order.status, reason: decision.reason };
  }

  // allow_auto, or allow_gated with autoConfirmGated=true
  const order = await prisma.order.create({
    data: {
      sessionId: input.sessionId,
      productId: product.id,
      quantity,
      amountPaise,
      status: "pending",
      policyDecision: decision.verdict,
      reasoningTrace: `${input.reasoningTrace}\n\n[Gate] ${decision.reason}`,
      idempotencyKey: crypto.randomUUID(),
    },
  });

  await logAudit({
    actor: decision.verdict === "allow_auto" ? "gate" : "merchant",
    action: decision.verdict === "allow_auto" ? "GATE_AUTO_APPROVE" : "GATE_MANUAL_APPROVE",
    sessionId: input.sessionId,
    entityType: "Order",
    entityId: order.id,
    reasoning: decision.reason,
  });

  return executePayment(order.id, { simulateDecline: input.simulateDecline });
}

/** A human (the merchant/user in the UI) approves an order the gate parked as awaiting_approval. */
export async function confirmPendingOrder(orderId: string): Promise<PurchaseOutcome> {
  const order = await prisma.order.findUniqueOrThrow({ where: { id: orderId } });
  if (order.status !== "awaiting_approval") {
    throw new Error(`Order ${orderId} is not awaiting approval (status: ${order.status}).`);
  }
  await prisma.order.update({ where: { id: orderId }, data: { status: "pending" } });
  await logAudit({
    actor: "merchant",
    action: "GATE_MANUAL_APPROVE",
    sessionId: order.sessionId,
    entityType: "Order",
    entityId: order.id,
    reasoning: "Human approver confirmed this above-threshold purchase in the dashboard.",
  });
  return executePayment(orderId);
}

/** A human rejects an order the gate parked as awaiting_approval. */
export async function rejectPendingOrder(orderId: string): Promise<PurchaseOutcome> {
  const order = await prisma.order.findUniqueOrThrow({ where: { id: orderId } });
  if (order.status !== "awaiting_approval") {
    throw new Error(`Order ${orderId} is not awaiting approval (status: ${order.status}).`);
  }
  await prisma.order.update({ where: { id: orderId }, data: { status: "blocked" } });
  await logAudit({
    actor: "merchant",
    action: "GATE_BLOCK",
    sessionId: order.sessionId,
    entityType: "Order",
    entityId: order.id,
    reasoning: "Human approver rejected this above-threshold purchase in the dashboard.",
  });
  return { orderId: order.id, status: "blocked", reason: "Rejected by human approver." };
}

/** Executes (or re-executes) payment for an order that has already cleared the gate. */
export async function executePayment(
  orderId: string,
  opts: { simulateDecline?: boolean } = {},
): Promise<PurchaseOutcome> {
  const provider = getPaymentProvider();
  const order = await prisma.order.findUniqueOrThrow({
    where: { id: orderId },
    include: { product: true },
  });

  const providerOrder = await provider.createOrder({
    amountPaise: order.amountPaise,
    receipt: order.id,
    notes: { sku: order.product.sku, sessionId: order.sessionId },
  });

  await logAudit({
    actor: "system",
    action: "PAYMENT_ATTEMPT",
    sessionId: order.sessionId,
    entityType: "Order",
    entityId: order.id,
    reasoning: `Attempting payment of ₹${(order.amountPaise / 100).toLocaleString("en-IN")} for ${order.product.sku} via ${provider.name} (order ${providerOrder.providerOrderId}).`,
  });

  const firstAttemptKey = order.idempotencyKey;
  const result = await provider.capturePayment({
    providerOrderId: providerOrder.providerOrderId,
    idempotencyKey: firstAttemptKey,
    forceOutcome: opts.simulateDecline ? "decline" : undefined,
  });

  if (result.status === "success") {
    await markOrderPaid(order.id, order.sessionId, order.amountPaise, providerOrder.providerOrderId, result.providerPaymentId, "PAYMENT_SUCCESS", "paid");
    return { orderId: order.id, status: "paid", reason: "Payment captured successfully." };
  }

  // Declined — this is the deliberate, demoed failure path. Log it, then
  // recover gracefully with one automatic retry under a fresh attempt key.
  await prisma.order.update({
    where: { id: order.id },
    data: { status: "failed", failureReason: result.reason, razorpayOrderId: providerOrder.providerOrderId },
  });
  await logAudit({
    actor: "system",
    action: "PAYMENT_FAILED",
    sessionId: order.sessionId,
    entityType: "Order",
    entityId: order.id,
    reasoning: result.reason,
  });

  const retryKey = `${firstAttemptKey}:retry`;
  await logAudit({
    actor: "system",
    action: "PAYMENT_RETRY",
    sessionId: order.sessionId,
    entityType: "Order",
    entityId: order.id,
    reasoning: `Retrying payment for ${order.product.sku} with a fresh attempt (idempotency key ${retryKey}) after the decline above.`,
  });

  const retryResult = await provider.capturePayment({
    providerOrderId: providerOrder.providerOrderId,
    idempotencyKey: retryKey,
  });

  if (retryResult.status === "success") {
    await markOrderPaid(order.id, order.sessionId, order.amountPaise, providerOrder.providerOrderId, retryResult.providerPaymentId, "PAYMENT_RECOVERED", "recovered");
    return { orderId: order.id, status: "recovered", reason: "Declined on first attempt, recovered on retry." };
  }

  // Retry also failed — stays failed, but was still handled without a crash.
  return { orderId: order.id, status: "failed", reason: retryResult.reason };
}

async function markOrderPaid(
  orderId: string,
  sessionId: string,
  amountPaise: number,
  razorpayOrderId: string,
  razorpayPaymentId: string,
  auditAction: "PAYMENT_SUCCESS" | "PAYMENT_RECOVERED",
  status: "paid" | "recovered",
) {
  await prisma.$transaction([
    prisma.order.update({
      where: { id: orderId },
      data: { status, razorpayOrderId, razorpayPaymentId, failureReason: null },
    }),
    prisma.agentSession.update({
      where: { id: sessionId },
      data: { spentPaise: { increment: amountPaise } },
    }),
  ]);
  await logAudit({
    actor: "system",
    action: auditAction,
    sessionId,
    entityType: "Order",
    entityId: orderId,
    reasoning:
      auditAction === "PAYMENT_SUCCESS"
        ? `Payment ${razorpayPaymentId} captured for order ${orderId}.`
        : `Payment ${razorpayPaymentId} captured on retry for order ${orderId} — recovered from an earlier decline.`,
  });
}
