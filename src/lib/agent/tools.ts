import type Groq from "groq-sdk";
import { prisma } from "@/lib/prisma";
import { attemptPurchase } from "@/lib/commerce/purchase";

/** Tool schemas handed to Groq's Llama 3.3 70B tool-calling loop (OpenAI-compatible function format). */
export const AGENT_TOOLS: Groq.Chat.Completions.ChatCompletionTool[] = [
  {
    type: "function",
    function: {
      name: "search_catalog",
      description:
        "Search the merchant's product catalog. Returns SKUs, names, categories, prices (in paise), and stock.",
      parameters: {
        type: "object",
        properties: {
          query: { type: "string", description: "Free-text search over product name/description." },
          category: { type: "string", description: "Optional exact category filter." },
          maxPricePaise: { type: "number", description: "Optional max price in paise (1 INR = 100 paise)." },
        },
      },
    },
  },
  {
    type: "function",
    function: {
      name: "get_session_budget",
      description: "Get this agent session's remaining budget in paise.",
      parameters: { type: "object", properties: {} },
    },
  },
  {
    type: "function",
    function: {
      name: "attempt_purchase",
      description:
        "Attempt to buy one product. The merchant's policy engine evaluates this server-side (budget cap, per-transaction cap, blocked SKUs, category caps) and may auto-approve, require approval, or block it outright — it cannot be bypassed. Call this at most once, for the single best item for the goal.",
      parameters: {
        type: "object",
        properties: {
          sku: { type: "string" },
          quantity: { type: "number", default: 1 },
          reasoning: {
            type: "string",
            description:
              "Explain, in plain English, why this item and why this amount satisfies the stated goal and budget. This is shown to the merchant verbatim.",
          },
        },
        required: ["sku", "reasoning"],
      },
    },
  },
];

export async function executeTool(
  name: string,
  args: Record<string, unknown>,
  ctx: { sessionId: string; simulateDecline?: boolean },
): Promise<unknown> {
  switch (name) {
    case "search_catalog": {
      const where: Record<string, unknown> = { active: true };
      if (typeof args.category === "string" && args.category) where.category = args.category;
      if (typeof args.maxPricePaise === "number") where.priceInPaise = { lte: args.maxPricePaise };
      if (typeof args.query === "string" && args.query) {
        where.OR = [
          { name: { contains: args.query } },
          { description: { contains: args.query } },
        ];
      }
      const products = await prisma.product.findMany({ where, take: 15 });
      return products.map((p) => ({
        sku: p.sku,
        name: p.name,
        category: p.category,
        priceInPaise: p.priceInPaise,
        stock: p.stock,
        description: p.description,
      }));
    }
    case "get_session_budget": {
      const session = await prisma.agentSession.findUniqueOrThrow({ where: { id: ctx.sessionId } });
      return {
        budgetCapPaise: session.budgetCapPaise,
        spentPaise: session.spentPaise,
        remainingPaise: session.budgetCapPaise - session.spentPaise,
      };
    }
    case "attempt_purchase": {
      const outcome = await attemptPurchase({
        sessionId: ctx.sessionId,
        sku: String(args.sku),
        quantity: typeof args.quantity === "number" ? args.quantity : 1,
        reasoningTrace: String(args.reasoning ?? ""),
        simulateDecline: ctx.simulateDecline,
      });
      return outcome;
    }
    default:
      throw new Error(`Unknown tool: ${name}`);
  }
}
