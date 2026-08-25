import type Groq from "groq-sdk";
import { prisma } from "@/lib/prisma";
import { getGroqClient, GROQ_MODEL } from "./groq";
import { AGENT_TOOLS, executeTool } from "./tools";
import { attemptPurchase } from "@/lib/commerce/purchase";

export interface RunAgentOptions {
  /** Demo-only: force the payment attempt to be declined, to exercise the graceful-failure path. */
  simulateDecline?: boolean;
  /** Nudges (does not force) which SKU the agent should gravitate to — used by the batch demo to script scenarios. */
  preferredSku?: string;
}

export interface RunAgentResult {
  sessionId: string;
  outcome: { orderId: string; status: string; reason: string } | null;
  transcript: string[];
  usedLLM: boolean;
  /** The model that actually produced this reasoning — surfaced in the UI instead of a hardcoded name. */
  model: string;
}

const SYSTEM_PROMPT = `You are an autonomous purchasing agent buying on behalf of a human, against a real merchant catalog and a real spending policy enforced server-side.

Rules:
1. Call search_catalog to find candidates that match the stated goal.
2. Call get_session_budget to see what you actually have left to spend.
3. Pick exactly ONE item that best satisfies the goal within budget, then call attempt_purchase exactly once with a clear "reasoning" argument explaining (a) why this item, (b) why this amount is appropriate for the goal and budget, and (c) that you understand the merchant's policy engine will independently verify this server-side.
4. The policy engine may still block or gate your choice even if you believe it fits — that is expected and not an error. If it does, do not retry with a different item; just summarize the outcome in one sentence.
5. Never call attempt_purchase more than once per session.`;

export async function runAgentPurchase(
  sessionId: string,
  goal: string,
  opts: RunAgentOptions = {},
): Promise<RunAgentResult> {
  const groq = getGroqClient();
  if (groq) {
    return runWithGroq(groq, sessionId, goal, opts);
  }
  return runRuleBased(sessionId, goal, opts);
}

async function runWithGroq(
  groq: Groq,
  sessionId: string,
  goal: string,
  opts: RunAgentOptions,
): Promise<RunAgentResult> {
  const session = await prisma.agentSession.findUniqueOrThrow({ where: { id: sessionId } });
  const transcript: string[] = [];
  let outcome: RunAgentResult["outcome"] = null;

  const messages: Groq.Chat.Completions.ChatCompletionMessageParam[] = [
    { role: "system", content: SYSTEM_PROMPT },
    {
      role: "user",
      content: `Goal: ${goal}\nBudget cap: ${session.budgetCapPaise} paise\nAlready spent: ${session.spentPaise} paise${
        opts.preferredSku ? `\nA reasonable starting point to check is SKU ${opts.preferredSku}, but you decide.` : ""
      }`,
    },
  ];

  for (let turn = 0; turn < 6; turn++) {
    const completion = await groq.chat.completions.create({
      model: GROQ_MODEL,
      messages,
      tools: AGENT_TOOLS,
      tool_choice: "auto",
      temperature: 0.2,
    });

    const message = completion.choices[0].message;
    messages.push(message);

    if (!message.tool_calls || message.tool_calls.length === 0) {
      if (message.content) transcript.push(message.content);
      break;
    }

    for (const call of message.tool_calls) {
      const args = safeParseJSON(call.function.arguments);
      transcript.push(`→ ${call.function.name}(${JSON.stringify(args)})`);
      const result = await executeTool(call.function.name, args, {
        sessionId,
        simulateDecline: opts.simulateDecline,
      });
      if (call.function.name === "attempt_purchase") {
        outcome = result as RunAgentResult["outcome"];
      }
      transcript.push(`← ${JSON.stringify(result)}`);
      messages.push({
        role: "tool",
        tool_call_id: call.id,
        content: JSON.stringify(result),
      });
    }

    if (outcome) break;
  }

  return { sessionId, outcome, transcript, usedLLM: true, model: GROQ_MODEL };
}

function safeParseJSON(text: string): Record<string, unknown> {
  try {
    return JSON.parse(text);
  } catch {
    return {};
  }
}

/**
 * Deterministic fallback planner used whenever GROQ_API_KEY is not set, so
 * the dashboard and the batch demo work fully offline. It performs the same
 * search → reason → attempt_purchase sequence, just with keyword scoring
 * instead of an LLM.
 */
async function runRuleBased(
  sessionId: string,
  goal: string,
  opts: RunAgentOptions,
): Promise<RunAgentResult> {
  const transcript: string[] = [];
  const session = await prisma.agentSession.findUniqueOrThrow({ where: { id: sessionId } });
  const remainingPaise = session.budgetCapPaise - session.spentPaise;
  transcript.push(
    `→ get_session_budget() ← remaining ₹${(remainingPaise / 100).toLocaleString("en-IN")}`,
  );

  const products = await prisma.product.findMany({ where: { active: true } });
  transcript.push(`→ search_catalog() ← ${products.length} active products`);

  const goalWords = goal
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length > 2);

  let candidate = opts.preferredSku ? products.find((p) => p.sku === opts.preferredSku) : undefined;

  if (!candidate) {
    const scored = products
      .map((p) => {
        const haystack = `${p.name} ${p.description} ${p.category}`.toLowerCase();
        const score = goalWords.reduce((acc, w) => acc + (haystack.includes(w) ? 1 : 0), 0);
        return { product: p, score };
      })
      .sort((a, b) => b.score - a.score || a.product.priceInPaise - b.product.priceInPaise);

    candidate = (scored.find((s) => s.score > 0) ?? scored[0])?.product;
  }

  if (!candidate) {
    transcript.push("No catalog candidate found for this goal.");
    return { sessionId, outcome: null, transcript, usedLLM: false, model: "rule-based fallback" };
  }

  const reasoning = `Goal: "${goal}". Remaining budget ₹${(remainingPaise / 100).toLocaleString(
    "en-IN",
  )}. Selected ${candidate.name} (${candidate.sku}, category "${candidate.category}") at ₹${(
    candidate.priceInPaise / 100
  ).toLocaleString("en-IN")} as the best keyword match for the goal within the session's known budget. Deterministic rule-based planner (no GROQ_API_KEY set) — matched on: ${
    goalWords.filter((w) => `${candidate!.name} ${candidate!.description} ${candidate!.category}`.toLowerCase().includes(w)).join(", ") || "no strong keyword match, picked lowest-priced active product"
  }.`;

  transcript.push(`→ attempt_purchase(${candidate.sku}, "${reasoning.slice(0, 80)}...")`);

  const outcome = await attemptPurchase({
    sessionId,
    sku: candidate.sku,
    quantity: 1,
    reasoningTrace: reasoning,
    simulateDecline: opts.simulateDecline,
  });

  transcript.push(`← ${JSON.stringify(outcome)}`);

  return { sessionId, outcome, transcript, usedLLM: false, model: "rule-based fallback" };
}
