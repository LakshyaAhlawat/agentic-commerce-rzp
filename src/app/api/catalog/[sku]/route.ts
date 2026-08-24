import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function GET(_request: Request, { params }: { params: Promise<{ sku: string }> }) {
  const { sku } = await params;
  const product = await prisma.product.findUnique({ where: { sku } });
  if (!product || !product.active) {
    return NextResponse.json({ error: `No such SKU: ${sku}` }, { status: 404 });
  }
  return NextResponse.json({
    sku: product.sku,
    name: product.name,
    description: product.description,
    category: product.category,
    priceInPaise: product.priceInPaise,
    priceDisplay: `₹${(product.priceInPaise / 100).toLocaleString("en-IN")}`,
    stock: product.stock,
    currency: "INR",
  });
}
