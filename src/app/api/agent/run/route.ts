import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { logAudit } from "@/lib/audit/logger";
import { runAgentPurchase } from "@/lib/agent/loop";

const RunRequestSchema = z.object({
  goal: z.string().min(3),
  budgetCapPaise: z.number().int().positive(),
  label: z.string().optional(),
  simulateDecline: z.boolean().optional(),
});

/** Starts one AI-buyer session against the catalog: goal + budget in, a real (or stub) checkout attempt out. */
export async function POST(request: Request) {
  const body = await request.json();
  const parsed = RunRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }
  const { goal, budgetCapPaise, label, simulateDecline } = parsed.data;

  const session = await prisma.agentSession.create({
    data: { goal, budgetCapPaise, label },
  });

  await logAudit({
    actor: "system",
    action: "SESSION_STARTED",
    sessionId: session.id,
    entityType: "AgentSession",
    entityId: session.id,
    reasoning: `New agent session: goal="${goal}", budget cap ₹${(budgetCapPaise / 100).toLocaleString("en-IN")}.`,
  });

  const run = await runAgentPurchase(session.id, goal, { simulateDecline });

  if (run.outcome && run.outcome.status !== "awaiting_approval") {
    await prisma.agentSession.update({ where: { id: session.id }, data: { status: "completed" } });
    await logAudit({
      actor: "system",
      action: "SESSION_COMPLETED",
      sessionId: session.id,
      entityType: "AgentSession",
      entityId: session.id,
      reasoning: `Session finished with status "${run.outcome.status}".`,
    });
  }

  return NextResponse.json({ session, ...run });
}
