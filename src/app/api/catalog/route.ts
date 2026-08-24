import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

/**
 * The agent-readable catalog — the "sellable to any agent" layer. Any AI
 * buyer (ours, or a third party speaking ACP/AP2/x402-style agentic
 * commerce) can GET this with no auth to discover what this merchant sells,
 * at what price, with what stock, and where to find the purchase policy it
 * must respect before checking out.
 */
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const category = searchParams.get("category");
  const query = searchParams.get("q");

  const products = await prisma.product.findMany({
    where: {
      active: true,
      ...(category ? { category } : {}),
      ...(query
        ? { OR: [{ name: { contains: query } }, { description: { contains: query } }] }
        : {}),
    },
    orderBy: { category: "asc" },
  });

  return NextResponse.json({
    merchant: {
      name: "Agentic Commerce Demo Store",
      currency: "INR",
      agentApiVersion: "1.0",
    },
    links: {
      self: "/api/catalog",
      product: "/api/catalog/{sku}",
      policy: "/api/policy",
      checkout: "/api/agent/run",
      auditLedger: "/api/audit",
    },
    products: products.map((p) => ({
      sku: p.sku,
      name: p.name,
      description: p.description,
      category: p.category,
      priceInPaise: p.priceInPaise,
      priceDisplay: `₹${(p.priceInPaise / 100).toLocaleString("en-IN")}`,
      stock: p.stock,
      currency: "INR",
    })),
  });
}
