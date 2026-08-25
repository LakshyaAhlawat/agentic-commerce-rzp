"use client";

import { useState } from "react";
import { StatusBadge } from "./StatusBadge";
import { inr } from "@/lib/format";

interface RunResult {
  session: { id: string; budgetCapPaise: number };
  outcome: { orderId: string; status: string; reason: string } | null;
  transcript: string[];
  usedLLM: boolean;
  model: string;
}

export function AgentConsole({ onActivity }: { onActivity?: () => void }) {
  const [goal, setGoal] = useState("a noise-cancelling headset for a noisy office");
  const [budget, setBudget] = useState("7000");
  const [simulateDecline, setSimulateDecline] = useState(false);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<RunResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function run() {
    setLoading(true);
    setError(null);
    setResult(null);
    try {
      const res = await fetch("/api/agent/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          goal,
          budgetCapPaise: Math.round(Number(budget) * 100),
          simulateDecline,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(JSON.stringify(data.error ?? data));
      setResult(data);
      onActivity?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setLoading(false);
    }
  }

  async function resolveGate(action: "confirm" | "reject") {
    if (!result?.outcome) return;
    setLoading(true);
    try {
      const res = await fetch(`/api/orders/${result.outcome.orderId}/${action}`, { method: "POST" });
      const data = await res.json();
      if (!res.ok) throw new Error(JSON.stringify(data.error ?? data));
      setResult({ ...result, outcome: data });
      onActivity?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="rounded-lg border border-zinc-200 bg-zinc-50 p-4 text-sm text-zinc-700 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300">
        Give the AI buyer a goal and a hard budget. It searches the catalog, reasons about the best item, and
        attempts checkout — the merchant&apos;s policy engine independently decides to auto-approve, gate, or block
        it, server-side, no matter what the agent thinks.
      </div>

      <div className="grid gap-4 sm:grid-cols-[1fr_auto]">
        <div className="space-y-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-zinc-500">Goal</label>
            <input
              className="w-full rounded-md border border-zinc-300 px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-900"
              value={goal}
              onChange={(e) => setGoal(e.target.value)}
            />
          </div>
          <div className="flex items-end gap-4">
            <div>
              <label className="mb-1 block text-xs font-medium text-zinc-500">Budget cap (₹)</label>
              <input
                type="number"
                className="w-32 rounded-md border border-zinc-300 px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-900"
                value={budget}
                onChange={(e) => setBudget(e.target.value)}
              />
            </div>
            <label className="flex items-center gap-2 pb-2 text-xs text-zinc-500">
              <input type="checkbox" checked={simulateDecline} onChange={(e) => setSimulateDecline(e.target.checked)} />
              Simulate a declined test card (demo the recovery path)
            </label>
          </div>
        </div>
        <button
          onClick={run}
          disabled={loading}
          className="h-10 self-end rounded-md bg-zinc-900 px-5 text-sm font-medium text-white hover:bg-zinc-700 disabled:opacity-50 dark:bg-white dark:text-zinc-900"
        >
          {loading ? "Running…" : "Run agent"}
        </button>
      </div>

      {error && <div className="rounded-md border border-red-300 bg-red-50 p-3 text-sm text-red-700">{error}</div>}

      {result && (
        <div className="space-y-4 rounded-lg border border-zinc-200 p-4 dark:border-zinc-800">
          <div className="flex items-center justify-between">
            <div className="text-sm text-zinc-500">
              Session <code className="text-xs">{result.session.id}</code> · budget {inr(result.session.budgetCapPaise)} ·{" "}
              {result.usedLLM ? `${result.model} (Groq)` : "rule-based fallback planner (no GROQ_API_KEY set)"}
            </div>
            {result.outcome && <StatusBadge status={result.outcome.status} />}
          </div>

          <div>
            <div className="mb-1 text-xs font-medium uppercase tracking-wide text-zinc-500">Tool-call transcript</div>
            <pre className="max-h-64 overflow-auto rounded-md bg-zinc-950 p-3 text-xs text-zinc-100">
              {result.transcript.join("\n")}
            </pre>
          </div>

          {result.outcome && (
            <div className="rounded-md border border-zinc-200 bg-white p-3 text-sm dark:border-zinc-800 dark:bg-zinc-900">
              <div className="mb-1 text-xs font-medium uppercase tracking-wide text-zinc-500">Reasoning / gate decision</div>
              {result.outcome.reason}
            </div>
          )}

          {result.outcome?.status === "awaiting_approval" && (
            <div className="flex items-center gap-3 rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
              <span>This purchase is above the auto-approve threshold and needs your explicit confirmation.</span>
              <div className="ml-auto flex gap-2">
                <button
                  onClick={() => resolveGate("confirm")}
                  className="rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-700"
                >
                  Approve &amp; pay
                </button>
                <button
                  onClick={() => resolveGate("reject")}
                  className="rounded-md bg-red-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-red-700"
                >
                  Reject
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
