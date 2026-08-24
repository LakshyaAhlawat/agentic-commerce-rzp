import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

/** Read-only view over the append-only ledger. Nothing here can mutate a row. */
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const sessionId = searchParams.get("sessionId");
  const limit = Number(searchParams.get("limit") ?? "200");

  const entries = await prisma.auditLog.findMany({
    where: sessionId ? { sessionId } : undefined,
    orderBy: { timestamp: "desc" },
    take: Math.min(limit, 500),
  });

  return NextResponse.json({ entries });
}
