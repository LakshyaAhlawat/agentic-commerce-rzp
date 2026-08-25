import Groq from "groq-sdk";

/**
 * Groq deprecated llama-3.3-70b-versatile for free/developer-tier keys on
 * 2026-06-17 (see https://console.groq.com/docs/deprecations), recommending
 * openai/gpt-oss-120b or qwen/qwen3.6-27b as replacements. gpt-oss-120b has
 * solid native tool-calling support, so it's the default here. Override via
 * GROQ_MODEL in .env if Groq's lineup changes again or you have enterprise
 * access to the old model.
 */
export const GROQ_MODEL = process.env.GROQ_MODEL || "openai/gpt-oss-120b";

let cached: Groq | null | undefined;

/** Returns null when GROQ_API_KEY isn't set, so callers can fall back to the rule-based planner. */
export function getGroqClient(): Groq | null {
  if (cached !== undefined) return cached;
  const apiKey = process.env.GROQ_API_KEY;
  cached = apiKey ? new Groq({ apiKey }) : null;
  return cached;
}
