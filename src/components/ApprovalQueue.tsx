"use client";

import { useCallback, useEffect, useState } from "react";
import { StatusBadge } from "./StatusBadge";
import { inr, formatTimestamp } from "@/lib/format";

interface OrderRow {
  id: string;
  status: string;
  amountPaise: number;
  reasoningTrace: string;
  failureReason: string | null;
  createdAt: string;
  product: { name: string; sku: string };
  session: { goal: string };
}

export function ApprovalQueue() {
  const [pending, setPending] = useState<OrderRow[]>([]);
  const [blocked, setBlocked] = useState<OrderRow[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);

  const refresh = useCallback(() => {
    return Promise.all([
      fetch("/api/orders?status=awaiting_approval&limit=20").then((r) => r.json()),
      fetch("/api/orders?status=blocked&limit=10").then((r) => r.json()),
    ]).then(([p, b]) => {
      setPending(p.orders);
      setBlocked(b.orders);
    });
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  function resolve(id: string, action: "confirm" | "reject") {
    setBusyId(id);
    fetch(`/api/orders/${id}/${action}`, { method: "POST" })
      .then(() => refresh())
      .finally(() => setBusyId(null));
  }

  return (
    <div className="space-y-8">
      <section>
        <h3 className="mb-2 text-sm font-semibold text-zinc-700 dark:text-zinc-300">
          Awaiting human approval ({pending.length})
        </h3>
        <div className="rounded-lg border border-zinc-200 dark:border-zinc-800">
          {pending.length === 0 && (
            <div className="p-4 text-sm text-zinc-400">
              Nothing waiting — run the agent with a purchase near/above the auto-approve threshold to see the gate
              in action.
            </div>
          )}
          {pending.map((o) => (
            <div key={o.id} className="flex items-start gap-4 border-b border-zinc-100 p-4 last:border-0 dark:border-zinc-800">
              <div className="flex-1">
                <div className="text-sm font-medium">
                  {o.product.name} <span className="text-zinc-400">({o.product.sku})</span> — {inr(o.amountPaise)}
                </div>
                <div className="mt-1 text-xs text-zinc-500">Goal: {o.session.goal}</div>
                <div className="mt-1 whitespace-pre-line text-xs text-zinc-500">{o.reasoningTrace}</div>
              </div>
              <div className="flex shrink-0 gap-2">
                <button
                  disabled={busyId === o.id}
                  onClick={() => resolve(o.id, "confirm")}
                  className="rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
                >
                  Approve &amp; pay
                </button>
                <button
                  disabled={busyId === o.id}
                  onClick={() => resolve(o.id, "reject")}
                  className="rounded-md bg-red-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-red-700 disabled:opacity-50"
                >
                  Reject
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>

      <section>
        <h3 className="mb-2 text-sm font-semibold text-zinc-700 dark:text-zinc-300">
          Recently blocked at the gate ({blocked.length})
        </h3>
        <div className="rounded-lg border border-zinc-200 dark:border-zinc-800">
          {blocked.length === 0 && <div className="p-4 text-sm text-zinc-400">No blocked attempts yet.</div>}
          {blocked.map((o) => (
            <div key={o.id} className="flex items-start gap-4 border-b border-zinc-100 p-4 last:border-0 dark:border-zinc-800">
              <StatusBadge status="blocked" />
              <div className="flex-1">
                <div className="text-sm font-medium">
                  {o.product.name} <span className="text-zinc-400">({o.product.sku})</span> — {inr(o.amountPaise)}
                </div>
                <div className="mt-1 whitespace-pre-line text-xs text-zinc-500">{o.reasoningTrace}</div>
              </div>
              <div className="shrink-0 text-xs text-zinc-400">{formatTimestamp(o.createdAt)}</div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
