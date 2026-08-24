import { prisma } from "@/lib/prisma";

export type AuditActor = "agent" | "system" | "merchant" | "gate";

export type AuditAction =
  | "SEARCH_CATALOG"
  | "POLICY_CHECK"
  | "GATE_AUTO_APPROVE"
  | "GATE_BLOCK"
  | "GATE_AWAITING_APPROVAL"
  | "GATE_MANUAL_APPROVE"
  | "PAYMENT_ATTEMPT"
  | "PAYMENT_SUCCESS"
  | "PAYMENT_FAILED"
  | "PAYMENT_RETRY"
  | "PAYMENT_RECOVERED"
  | "SESSION_STARTED"
  | "SESSION_COMPLETED";

export interface AuditEntry {
  actor: AuditActor;
  action: AuditAction;
  reasoning: string;
  entityType?: string;
  entityId?: string;
  sessionId?: string;
  metadata?: Record<string, unknown>;
}

/**
 * The only function in this codebase allowed to write to AuditLog. It only
 * ever creates rows — nothing here updates or deletes one, by design, so
 * the ledger stays append-only and safe to show verbatim in the UI.
 */
export async function logAudit(entry: AuditEntry) {
  return prisma.auditLog.create({
    data: {
      actor: entry.actor,
      action: entry.action,
      reasoning: entry.reasoning,
      entityType: entry.entityType,
      entityId: entry.entityId,
      sessionId: entry.sessionId,
      metadata: entry.metadata as never,
    },
  });
}
