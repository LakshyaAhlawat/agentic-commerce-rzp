import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const sessionId = searchParams.get("sessionId");
  const status = searchParams.get("status");
  const limit = Number(searchParams.get("limit") ?? "50");

  const orders = await prisma.order.findMany({
    where: {
      ...(sessionId ? { sessionId } : {}),
      ...(status ? { status } : {}),
    },
    include: { product: true, session: true },
    orderBy: { createdAt: "desc" },
    take: Math.min(limit, 200),
  });

  return NextResponse.json({ orders });
}
