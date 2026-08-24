import { NextResponse } from "next/server";
import { runBatchDemo } from "@/lib/demo/scenarios";

/**
 * Runs the ~20-purchase scripted demo batch (see lib/demo/scenarios.ts) and
 * returns the measurable results for the pitch: % under budget cap, #
 * correctly blocked at the gate, # failures gracefully recovered.
 */
export async function POST() {
  const { results, metrics } = await runBatchDemo();
  return NextResponse.json({ results, metrics });
}
