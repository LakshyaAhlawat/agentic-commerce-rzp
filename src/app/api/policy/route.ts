import { NextResponse } from "next/server";
import { getActivePolicy } from "@/lib/policy/engine";

/**
 * The other half of the agent API: the merchant's spending-policy DSL, in
 * machine-readable form. An honest agent (or ours) is expected to fetch
 * this before proposing a purchase; a dishonest one still can't get past
 * the server-side enforcement in lib/policy/engine.ts, which reads this
 * exact same data.
 */
export async function GET() {
  const policy = await getActivePolicy();
  return NextResponse.json({
    name: policy.name,
    currency: "INR",
    rules: {
      maxPerTransactionPaise: policy.maxPerTransactionPaise,
      dailyCapPaise: policy.dailyCapPaise,
      autoApproveThresholdPaise: policy.autoApproveThresholdPaise,
      maxPerCategoryPaise: policy.maxPerCategoryPaise,
      blockedSkus: policy.blockedSkus,
    },
    description:
      "Purchases at or above autoApproveThresholdPaise require explicit human confirmation before payment executes. Purchases above maxPerTransactionPaise, over a category cap, over the session's own budget cap, over the merchant's dailyCapPaise, or for a blockedSkus entry are refused outright and cannot be approved by the agent itself.",
  });
}
