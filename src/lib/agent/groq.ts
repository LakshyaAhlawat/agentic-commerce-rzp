import Groq from "groq-sdk";

export const GROQ_MODEL = "llama-3.3-70b-versatile";

let cached: Groq | null | undefined;

/** Returns null when GROQ_API_KEY isn't set, so callers can fall back to the rule-based planner. */
export function getGroqClient(): Groq | null {
  if (cached !== undefined) return cached;
  const apiKey = process.env.GROQ_API_KEY;
  cached = apiKey ? new Groq({ apiKey }) : null;
  return cached;
}
