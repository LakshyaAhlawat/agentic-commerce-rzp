"use client";

import { useEffect, useState } from "react";
import { formatTimestamp } from "@/lib/format";

interface AuditEntry {
  id: string;
  timestamp: string;
  actor: string;
  action: string;
  reasoning: string;
  entityType: string | null;
  entityId: string | null;
  sessionId: string | null;
}

const ACTOR_COLOR: Record<string, string> = {
  agent: "text-violet-600 dark:text-violet-400",
  gate: "text-amber-600 dark:text-amber-400",
  system: "text-sky-600 dark:text-sky-400",
  merchant: "text-emerald-600 dark:text-emerald-400",
};

export function AuditLedger({ refreshSignal }: { refreshSignal: number }) {
  const [entries, setEntries] = useState<AuditEntry[] | null>(null);

  useEffect(() => {
    fetch("/api/audit?limit=300")
      .then((r) => r.json())
      .then((d) => setEntries(d.entries));
  }, [refreshSignal]);

  const loading = entries === null;
  const rows = entries ?? [];

  return (
    <div className="space-y-3">
      <div className="rounded-lg border border-zinc-200 bg-zinc-50 p-4 text-sm text-zinc-700 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300">
        Append-only ledger — every decision and money action, in order, with its reasoning trace. Nothing here is
        ever updated or deleted (see <code>src/lib/audit/logger.ts</code>), only inserted.
      </div>
      <div className="max-h-[600px] overflow-auto rounded-lg border border-zinc-200 dark:border-zinc-800">
        <table className="w-full min-w-[720px] text-sm">
          <thead className="sticky top-0 bg-zinc-50 text-left text-xs uppercase tracking-wide text-zinc-500 dark:bg-zinc-900">
            <tr>
              <th className="px-4 py-2">Time</th>
              <th className="px-4 py-2">Actor</th>
              <th className="px-4 py-2">Action</th>
              <th className="px-4 py-2">Reasoning</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
            {rows.map((e) => (
              <tr key={e.id}>
                <td className="whitespace-nowrap px-4 py-2 text-xs text-zinc-400">{formatTimestamp(e.timestamp)}</td>
                <td className={`px-4 py-2 text-xs font-medium ${ACTOR_COLOR[e.actor] ?? ""}`}>{e.actor}</td>
                <td className="px-4 py-2 font-mono text-xs">{e.action}</td>
                <td className="px-4 py-2 text-xs text-zinc-600 dark:text-zinc-400">{e.reasoning}</td>
              </tr>
            ))}
            {!loading && rows.length === 0 && (
              <tr>
                <td colSpan={4} className="px-4 py-6 text-center text-zinc-400">
                  No activity yet — run the agent or the batch demo.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
