import "dotenv/config";
import { runBatchDemo } from "../lib/demo/scenarios";
import { prisma } from "../lib/prisma";

function pct(n: number) {
  return `${n}%`;
}
function inr(paise: number) {
  return `₹${(paise / 100).toLocaleString("en-IN")}`;
}

async function main() {
  console.log("Running ~20 agent purchase attempts against the live catalog + policy engine...\n");

  const { results, metrics } = await runBatchDemo();

  console.log("Scenario results:");
  console.log("-".repeat(100));
  for (const r of results) {
    const marker = r.status === r.expect || (r.expect === "gated_approve" && r.status === "paid") ? "✓" : "•";
    console.log(
      `${marker} [${r.status.padEnd(17)}] ${r.label.padEnd(38)} ${
        r.amountPaise ? inr(r.amountPaise).padStart(10) : "".padStart(10)
      }`,
    );
  }
  console.log("-".repeat(100));

  console.log("\nReasoning trace samples (explainability):");
  const samples = [results[0], results.find((r) => r.status === "blocked"), results.find((r) => r.status === "recovered")].filter(
    (r): r is NonNullable<typeof r> => Boolean(r),
  );
  for (const r of samples) {
    console.log(`\n  • ${r.label} [${r.status}]`);
    console.log(`    ${(r.reasoningTrace ?? r.reason).replace(/\n/g, "\n    ")}`);
  }

  console.log("\n" + "=".repeat(60));
  console.log("METRICS FOR PITCH");
  console.log("=".repeat(60));
  console.log(`Total agent purchase attempts:       ${metrics.total}`);
  console.log(`Paid (auto-approved):                ${metrics.paid}`);
  console.log(`Recovered (declined -> auto-retry):  ${metrics.recovered}`);
  console.log(`Blocked at the gate:                 ${metrics.blocked}`);
  console.log(`Awaiting human approval (unresolved):${" ".repeat(1)}${metrics.awaitingApproval}`);
  console.log(`Failed (unrecovered):                ${metrics.failed}`);
  console.log(`Total spend (all successful):        ${inr(metrics.totalSpentPaise)}`);
  console.log("-".repeat(60));
  console.log(`% under budget cap:                  ${pct(metrics.pctUnderBudgetCap)}`);
  console.log(`# correctly blocked at the gate:      ${metrics.gateBlockedCount}`);
  console.log(`# failures gracefully recovered:      ${metrics.gracefullyRecoveredCount}`);
  console.log("=".repeat(60));
  console.log(
    "\nFull reasoning trace + audit trail for every attempt above is in the AuditLog table — open the dashboard's Audit Ledger tab, or query `npx prisma studio`.",
  );
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
