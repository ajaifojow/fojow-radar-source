import type { Env } from "./types";

export class BudgetExceeded extends Error {}

type Price = { in: number; out: number; cw: number; cr: number };
type Usage = { input_tokens: number; output_tokens: number; cache_creation_input_tokens?: number; cache_read_input_tokens?: number };

export function costUsd(prices: Record<string, Price>, model: string, u: Usage): number {
  const p = prices[model];
  if (!p) return 0;
  return (
    (u.input_tokens * p.in + u.output_tokens * p.out +
      (u.cache_creation_input_tokens ?? 0) * p.cw + (u.cache_read_input_tokens ?? 0) * p.cr) / 1e6
  );
}

export async function monthSpendUsd(env: Env): Promise<number> {
  const start = new Date();
  start.setUTCDate(1); start.setUTCHours(0, 0, 0, 0);
  const r = await env.DB.prepare("SELECT COALESCE(SUM(cost_usd),0) AS c FROM llm_calls WHERE created_at >= ?")
    .bind(start.toISOString()).first<{ c: number }>();
  return r?.c ?? 0;
}

export async function assertBudget(env: Env): Promise<void> {
  const spent = await monthSpendUsd(env);
  if (spent >= Number(env.MONTHLY_BUDGET_USD || 15)) throw new BudgetExceeded(`Budget mensuel atteint (${spent.toFixed(2)} USD)`);
}

/**
 * Appel à l'API Claude. Le bloc système long est mis en cache (cache_control) :
 * à partir du 2e appel d'une même exécution, il est relu à environ 10 % du prix d'entrée
 * (seulement si le bloc dépasse la taille minimale de cache du modèle).
 */
export async function callClaude(env: Env, opts: {
  model: string; system: string; user: string; maxTokens: number; stage: "triage" | "write"; runId: number;
}): Promise<string> {
  await assertBudget(env);
  const body = JSON.stringify({
    model: opts.model,
    max_tokens: opts.maxTokens,
    temperature: 0.2,
    system: [{ type: "text", text: opts.system, cache_control: { type: "ephemeral" } }],
    messages: [{ role: "user", content: opts.user }],
  });

  let lastErr = "";
  for (let attempt = 0; attempt < 3; attempt++) {
    const res = await fetch(`${env.ANTHROPIC_BASE_URL || "https://api.anthropic.com"}/v1/messages`, {
      method: "POST",
      headers: { "x-api-key": env.ANTHROPIC_API_KEY, "anthropic-version": "2023-06-01", "content-type": "application/json" },
      body,
    });
    if (res.ok) {
      const data = await res.json<{ content: Array<{ type: string; text?: string }>; usage: Usage }>();
      const prices = JSON.parse(env.PRICES || "{}") as Record<string, Price>;
      const u = data.usage;
      await env.DB.prepare(
        "INSERT INTO llm_calls (run_id, stage, model, input_tokens, output_tokens, cache_write_tokens, cache_read_tokens, cost_usd, created_at) VALUES (?,?,?,?,?,?,?,?,?)",
      ).bind(opts.runId, opts.stage, opts.model, u.input_tokens, u.output_tokens, u.cache_creation_input_tokens ?? 0,
        u.cache_read_input_tokens ?? 0, costUsd(prices, opts.model, u), new Date().toISOString()).run();
      return data.content.filter(c => c.type === "text").map(c => c.text ?? "").join("");
    }
    lastErr = `${res.status} ${(await res.text()).slice(0, 300)}`;
    if (res.status !== 429 && res.status < 500) break; // erreur de requête : inutile de réessayer
    await new Promise(r => setTimeout(r, 2000 * (attempt + 1)));
  }
  throw new Error(`API Claude : ${lastErr}`);
}

/** Extrait le premier tableau JSON d'une réponse (tolère un bloc ```json). */
export function parseJsonArray<T>(text: string): T[] {
  const cleaned = text.replace(/```(?:json)?/g, "");
  const start = cleaned.indexOf("["), end = cleaned.lastIndexOf("]");
  if (start < 0 || end <= start) return [];
  try {
    const v = JSON.parse(cleaned.slice(start, end + 1));
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}
