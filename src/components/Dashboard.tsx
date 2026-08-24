"use client";

import { useState } from "react";
import { CatalogView } from "./CatalogView";
import { AgentConsole } from "./AgentConsole";
import { ApprovalQueue } from "./ApprovalQueue";
import { BatchMetrics } from "./BatchMetrics";
import { AuditLedger } from "./AuditLedger";

const TABS = [
  { id: "catalog", label: "Catalog & Policy" },
  { id: "buyer", label: "AI Buyer" },
  { id: "approvals", label: "Approval Gate" },
  { id: "batch", label: "Batch Demo" },
  { id: "ledger", label: "Audit Ledger" },
] as const;

type TabId = (typeof TABS)[number]["id"];

export function Dashboard() {
  const [tab, setTab] = useState<TabId>("buyer");
  const [refreshSignal, setRefreshSignal] = useState(0);
  const bump = () => setRefreshSignal((n) => n + 1);

  return (
    <div className="mx-auto max-w-5xl px-6 py-10">
      <header className="mb-8">
        <h1 className="text-2xl font-semibold tracking-tight">Agentic Commerce · Razorpay Buildathon 2026</h1>
        <p className="mt-1 text-sm text-zinc-500">
          A merchant transactable by any AI buyer, with bank-grade governance on every money action.
        </p>
      </header>

      <nav className="mb-6 flex gap-1 border-b border-zinc-200 dark:border-zinc-800">
        {TABS.map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={`border-b-2 px-4 py-2 text-sm font-medium transition-colors ${
              tab === t.id
                ? "border-zinc-900 text-zinc-900 dark:border-white dark:text-white"
                : "border-transparent text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200"
            }`}
          >
            {t.label}
          </button>
        ))}
      </nav>

      {tab === "catalog" && <CatalogView />}
      {tab === "buyer" && <AgentConsole onActivity={bump} />}
      {tab === "approvals" && <ApprovalQueue />}
      {tab === "batch" && <BatchMetrics onActivity={bump} />}
      {tab === "ledger" && <AuditLedger refreshSignal={refreshSignal} />}
    </div>
  );
}
