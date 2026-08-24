import { NextResponse } from "next/server";
import { rejectPendingOrder } from "@/lib/commerce/purchase";
import { prisma } from "@/lib/prisma";

/** The human-rejection half of the gate: a merchant can decline an above-threshold order before any money moves. */
export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  try {
    const order = await prisma.order.findUniqueOrThrow({ where: { id } });
    const outcome = await rejectPendingOrder(id);
    await prisma.agentSession.update({ where: { id: order.sessionId }, data: { status: "completed" } });
    return NextResponse.json(outcome);
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : "Unknown error" }, { status: 400 });
  }
}
