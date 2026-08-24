"use client";

import { useState } from "react";
import { StatusBadge } from "./StatusBadge";
import { inr } from "@/lib/format";

interface BatchResult {
  label: string;
  status: string;
  expect: string;
  amountPaise: number | null;
  reason: string;
}

interface BatchMetricsData {
  total: number;
  paid: number;
  recovered: number;
  blocked: number;
  awaitingApproval: number;
  failed: number;
  pctUnderBudgetCap: number;
  gateBlockedCount: number;
  gracefullyRecoveredCount: number;
  totalSpentPaise: number;
}

export function BatchMetrics({ onActivity }: { onActivity?: () => void }) {
  const [loading, setLoading] = useState(false);
  const [results, setResults] = useState<BatchResult[] | null>(null);
  const [metrics, setMetrics] = useState<BatchMetricsData | null>(null);

  async function runBatch() {
    setLoading(true);
    try {
      const res = await fetch("/api/agent/batch", { method: "POST" });
      const data = await res.json();
      setResults(data.results);
      setMetrics(data.metrics);
      onActivity?.();
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between gap-4 rounded-lg border border-zinc-200 bg-zinc-50 p-4 text-sm text-zinc-700 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300">
        <div>
          Runs 20 scripted agent purchase attempts against the live catalog + policy engine: ordinary goal-directed
          buys, two above-threshold purchases that exercise the approval gate, two that are deliberately blocked
          (a policy-blocked SKU and an over-cap GPU), and one declined test card that recovers automatically on
          retry. Same code path as <code>npm run demo:batch</code>.
        </div>
        <button
          onClick={runBatch}
          disabled={loading}
          className="h-10 shrink-0 rounded-md bg-zinc-900 px-5 text-sm font-medium text-white hover:bg-zinc-700 disabled:opacity-50 dark:bg-white dark:text-zinc-900"
        >
          {loading ? "Running batch…" : "Run batch demo"}
        </button>
      </div>

      {metrics && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          <MetricCard label="% under budget cap" value={`${metrics.pctUnderBudgetCap}%`} highlight />
          <MetricCard label="Correctly blocked at gate" value={String(metrics.gateBlockedCount)} highlight />
          <MetricCard label="Failures gracefully recovered" value={String(metrics.gracefullyRecoveredCount)} highlight />
          <MetricCard label="Paid" value={String(metrics.paid)} />
          <MetricCard label="Awaiting approval" value={String(metrics.awaitingApproval)} />
          <MetricCard label="Total spend" value={inr(metrics.totalSpentPaise)} />
        </div>
      )}

      {results && (
        <div className="overflow-x-auto rounded-lg border border-zinc-200 dark:border-zinc-800">
          <table className="w-full min-w-[640px] text-sm">
            <thead className="bg-zinc-50 text-left text-xs uppercase tracking-wide text-zinc-500 dark:bg-zinc-900">
              <tr>
                <th className="px-4 py-2">Scenario</th>
                <th className="px-4 py-2">Status</th>
                <th className="px-4 py-2 text-right">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
              {results.map((r, i) => (
                <tr key={i} className={r.status === "blocked" ? "bg-red-50/50 dark:bg-red-950/20" : undefined}>
                  <td className="px-4 py-2">{r.label}</td>
                  <td className="px-4 py-2">
                    <StatusBadge status={r.status} />
                  </td>
                  <td className="px-4 py-2 text-right">{r.amountPaise ? inr(r.amountPaise) : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function MetricCard({ label, value, highlight }: { label: string; value: string; highlight?: boolean }) {
  return (
    <div
      className={`rounded-lg border p-4 ${
        highlight
          ? "border-zinc-900 bg-zinc-900 text-white dark:border-white dark:bg-white dark:text-zinc-900"
          : "border-zinc-200 dark:border-zinc-800"
      }`}
    >
      <div className={`text-xs uppercase tracking-wide ${highlight ? "opacity-70" : "text-zinc-500"}`}>{label}</div>
      <div className="mt-1 text-2xl font-semibold">{value}</div>
    </div>
  );
}
