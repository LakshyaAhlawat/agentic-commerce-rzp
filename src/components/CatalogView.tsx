"use client";

import { useEffect, useState } from "react";
import { inr } from "@/lib/format";

interface CatalogProduct {
  sku: string;
  name: string;
  description: string;
  category: string;
  priceInPaise: number;
  stock: number;
}

export function CatalogView() {
  const [products, setProducts] = useState<CatalogProduct[] | null>(null);
  const [policy, setPolicy] = useState<{ rules: Record<string, unknown> } | null>(null);

  useEffect(() => {
    fetch("/api/catalog")
      .then((r) => r.json())
      .then((d) => setProducts(d.products));
    fetch("/api/policy")
      .then((r) => r.json())
      .then(setPolicy);
  }, []);

  return (
    <div className="space-y-6">
      <div className="rounded-lg border border-zinc-200 bg-zinc-50 p-4 text-sm text-zinc-700 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300">
        This is the <strong>agent-readable catalog + policy layer</strong> — any AI buyer can{" "}
        <code className="rounded bg-zinc-200 px-1 py-0.5 text-xs dark:bg-zinc-800">GET /api/catalog</code> and{" "}
        <code className="rounded bg-zinc-200 px-1 py-0.5 text-xs dark:bg-zinc-800">GET /api/policy</code> to discover
        products, prices, stock, and this merchant&apos;s spending rules with zero authentication, in structured
        JSON, before ever proposing a purchase.
      </div>

      {policy && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <PolicyStat label="Per-transaction cap" value={inr(policy.rules.maxPerTransactionPaise as number)} />
          <PolicyStat label="Daily merchant cap" value={inr(policy.rules.dailyCapPaise as number)} />
          <PolicyStat label="Auto-approve under" value={inr(policy.rules.autoApproveThresholdPaise as number)} />
          <PolicyStat label="Blocked SKUs" value={String((policy.rules.blockedSkus as string[]).length)} />
        </div>
      )}

      <div className="overflow-x-auto rounded-lg border border-zinc-200 dark:border-zinc-800">
        <table className="w-full min-w-[640px] text-sm">
          <thead className="bg-zinc-50 text-left text-xs uppercase tracking-wide text-zinc-500 dark:bg-zinc-900">
            <tr>
              <th className="px-4 py-2">SKU</th>
              <th className="px-4 py-2">Name</th>
              <th className="px-4 py-2">Category</th>
              <th className="px-4 py-2 text-right">Price</th>
              <th className="px-4 py-2 text-right">Stock</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
            {products?.map((p) => (
              <tr key={p.sku}>
                <td className="px-4 py-2 font-mono text-xs text-zinc-500">{p.sku}</td>
                <td className="px-4 py-2 font-medium">{p.name}</td>
                <td className="px-4 py-2 text-zinc-500">{p.category}</td>
                <td className="px-4 py-2 text-right">{inr(p.priceInPaise)}</td>
                <td className="px-4 py-2 text-right text-zinc-500">{p.stock}</td>
              </tr>
            ))}
            {!products && (
              <tr>
                <td colSpan={5} className="px-4 py-6 text-center text-zinc-400">
                  Loading catalog…
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function PolicyStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-zinc-200 p-3 dark:border-zinc-800">
      <div className="text-xs uppercase tracking-wide text-zinc-500">{label}</div>
      <div className="mt-1 text-lg font-semibold">{value}</div>
    </div>
  );
}
