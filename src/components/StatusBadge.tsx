const STYLES: Record<string, string> = {
  paid: "bg-emerald-100 text-emerald-800 border-emerald-300",
  recovered: "bg-sky-100 text-sky-800 border-sky-300",
  blocked: "bg-red-100 text-red-800 border-red-300",
  failed: "bg-red-100 text-red-800 border-red-300",
  awaiting_approval: "bg-amber-100 text-amber-800 border-amber-300",
  pending: "bg-zinc-100 text-zinc-700 border-zinc-300",
  no_purchase: "bg-zinc-100 text-zinc-500 border-zinc-300",
};

export function StatusBadge({ status }: { status: string }) {
  const style = STYLES[status] ?? "bg-zinc-100 text-zinc-700 border-zinc-300";
  return (
    <span className={`inline-block rounded-full border px-2.5 py-0.5 text-xs font-medium whitespace-nowrap ${style}`}>
      {status.replace(/_/g, " ")}
    </span>
  );
}
