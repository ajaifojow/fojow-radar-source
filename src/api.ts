import type { User } from "./auth";
import { fetchSource } from "./collect";
import { monthSpendUsd } from "./llm";
import { fold, parisDate } from "./text";
import { ASIA, REGIONS, type Env, type Source } from "./types";

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });

type Row = Record<string, unknown> & {
  id: string; title_fr: string; brand: string; country: string; region: string; category: string; platforms: string;
  sector: string; mechanic_type: string; summary_fr: string; mechanic_fr: string; why_fr: string; results_fr: string | null;
  agency: string | null; source_name: string; source_url: string; social_url: string | null; published_at: string; link_ok: number;
};

/** Format compact attendu par l'interface. Le score interne n'est jamais exposé. */
function card(r: Row, briefRank = 0) {
  return {
    id: r.id, t: r.title_fr, b: r.brand, c: r.country, r: r.region, cat: r.category, p: JSON.parse(r.platforms || "[]"),
    s: r.sector, d: String(r.published_at).slice(0, 10), ag: r.agency ?? "", sum: r.summary_fr, mt: r.mechanic_type,
    mx: r.mechanic_fr, why: r.why_fr, res: r.results_fr ?? "", resSrc: r.results_fr ? r.source_name : "", src: r.source_name,
    url: r.source_url, soc: r.social_url ?? "", brief: briefRank, linkOk: !!r.link_ok,
  };
}

async function byIds(env: Env, ids: string[]): Promise<Row[]> {
  if (!ids.length) return [];
  const { results } = await env.DB.prepare(`SELECT * FROM inspirations WHERE hidden=0 AND id IN (${ids.map(() => "?").join(",")})`).bind(...ids).all<Row>();
  return ids.map(id => results.find(r => r.id === id)).filter(Boolean) as Row[];
}

const ftsQuery = (q: string) => fold(q).replace(/[^a-z0-9\s-]/g, " ").split(/\s+/).filter(w => w.length > 1).slice(0, 8).map(w => `"${w}"*`).join(" ");

export async function handleApi(req: Request, env: Env, user: User, ctx: ExecutionContext): Promise<Response> {
  const url = new URL(req.url);
  const path = url.pathname.replace(/\/+$/, "");
  const m = req.method;

  if (m !== "GET" && req.headers.get("x-radar") !== "1") return json({ error: "requête refusée" }, 403); // anti-CSRF

  if (path === "/api/me") return json(user);

  if (path === "/api/today") {
    const today = parisDate();
    const ed = await env.DB.prepare("SELECT * FROM editions WHERE date <= ? ORDER BY date DESC LIMIT 1").bind(today)
      .first<{ date: string; brief_ids: string; day_ids: string }>();
    const briefIds: string[] = ed ? JSON.parse(ed.brief_ids) : [];
    const dayIds: string[] = ed ? JSON.parse(ed.day_ids) : [];
    const [brief, day] = await Promise.all([byIds(env, briefIds), byIds(env, dayIds)]);
    const { results: archive } = await env.DB.prepare(
      `SELECT * FROM inspirations WHERE hidden=0 AND link_ok=1 AND created_at > ? ${dayIds.length ? `AND id NOT IN (${dayIds.map(() => "?").join(",")})` : ""} ORDER BY score DESC LIMIT 8`,
    ).bind(new Date(Date.now() - 120 * 864e5).toISOString(), ...dayIds).all<Row>();
    const { results: radar } = await env.DB.prepare(
      "SELECT id, brand AS b, country AS c, region AS r, title_fr AS t, substr(published_at,1,10) AS d FROM inspirations WHERE hidden=0 ORDER BY published_at DESC LIMIT 120",
    ).all();
    const lastRun = await env.DB.prepare("SELECT status, finished_at FROM runs WHERE status != 'skipped' ORDER BY id DESC LIMIT 1").first();
    return json({
      // Bandeau seulement si la dernière collecte a échoué (en rythme hebdomadaire, une édition de lundi n'est pas « en retard » le mardi).
      date: ed?.date ?? null, today, stale: !!ed && ed.date !== today && (lastRun as { status?: string } | null)?.status === "error", lastRun,
      brief: brief.map((r, i) => card(r, i + 1)), day: day.map(r => card(r, briefIds.indexOf(r.id) + 1)),
      archive: archive.map(r => card(r)), radar, briefIds, dayIds,
    });
  }

  if (path === "/api/facets") {
    const col = async (c: string) => (await env.DB.prepare(`SELECT DISTINCT ${c} AS v FROM inspirations WHERE hidden=0 ORDER BY ${c}`).all<{ v: string }>()).results.map(r => r.v);
    const plats = (await env.DB.prepare("SELECT DISTINCT j.value AS v FROM inspirations, json_each(inspirations.platforms) j WHERE hidden=0 ORDER BY v").all<{ v: string }>()).results.map(r => r.v);
    const regions = await col("region");
    return json({
      r: ["Asie (toutes)", ...REGIONS.filter(x => regions.includes(x))], c: await col("country"), s: await col("sector"),
      p: plats, mt: await col("mechanic_type"), b: await col("brand"),
    });
  }

  if (path === "/api/items" && m === "GET") {
    const p = url.searchParams;
    const where = ["i.hidden=0"], args: unknown[] = [];
    const q = ftsQuery(p.get("q") || "");
    if (q) { where.push("i.id IN (SELECT id FROM inspirations_fts WHERE inspirations_fts MATCH ?)"); args.push(q); }
    const r = p.get("r");
    if (r === "Asie (toutes)") { where.push(`i.region IN (${ASIA.map(() => "?").join(",")})`); args.push(...ASIA); }
    else if (r) { where.push("i.region=?"); args.push(r); }
    for (const [k, c] of [["c", "country"], ["s", "sector"], ["cat", "category"], ["mt", "mechanic_type"], ["b", "brand"]] as const) {
      const v = p.get(k); if (v) { where.push(`i.${c}=?`); args.push(v); }
    }
    const plat = p.get("p"); if (plat) { where.push("i.platforms LIKE ?"); args.push(`%${JSON.stringify(plat)}%`); }
    const per = Number(p.get("per") || 0); if (per > 0) { where.push("i.published_at >= ?"); args.push(new Date(Date.now() - per * 864e5).toISOString()); }
    let from = "inspirations i";
    if (p.get("fav") === "1") { from += " JOIN favorites f ON f.inspiration_id=i.id AND f.user_email=?"; args.unshift(user.email); }
    const order = p.get("sort") === "old" ? "i.published_at ASC" : p.get("sort") === "az" ? "i.brand COLLATE NOCASE ASC" : "i.published_at DESC";
    const page = Math.max(0, Number(p.get("page") || 0));
    const sql = `FROM ${from} WHERE ${where.join(" AND ")}`;
    const total = await env.DB.prepare(`SELECT COUNT(*) AS n ${sql}`).bind(...args).first<{ n: number }>();
    const { results } = await env.DB.prepare(`SELECT i.* ${sql} ORDER BY ${order} LIMIT 30 OFFSET ?`).bind(...args, page * 30).all<Row>();
    return json({ total: total?.n ?? 0, page, items: results.map(r => card(r)) });
  }

  const one = path.match(/^\/api\/items\/([\w-]+)$/);
  if (one && m === "GET") {
    const [r] = await byIds(env, [one[1]]);
    if (!r) return json({ error: "introuvable" }, 404);
    const { results: more } = await env.DB.prepare("SELECT source_name AS name, url FROM inspiration_sources WHERE inspiration_id=? AND url != ?").bind(r.id, r.source_url).all();
    return json({ ...card(r), more });
  }

  if (path === "/api/favorites" && m === "GET") {
    const { results } = await env.DB.prepare("SELECT inspiration_id AS id FROM favorites WHERE user_email=?").bind(user.email).all<{ id: string }>();
    return json(results.map(r => r.id));
  }
  const fav = path.match(/^\/api\/favorites\/([\w-]+)$/);
  if (fav && (m === "PUT" || m === "DELETE")) {
    if (m === "PUT") await env.DB.prepare("INSERT OR IGNORE INTO favorites (user_email, inspiration_id, created_at) SELECT ?, id, ? FROM inspirations WHERE id=?").bind(user.email, new Date().toISOString(), fav[1]).run();
    else await env.DB.prepare("DELETE FROM favorites WHERE user_email=? AND inspiration_id=?").bind(user.email, fav[1]).run();
    return json({ ok: true });
  }

  // --- Administration ---
  if (path.startsWith("/api/admin")) {
    if (!user.admin) return json({ error: "réservé aux administrateurs" }, 403);

    if (path === "/api/admin/overview") {
      const month = new Date(); month.setUTCDate(1); month.setUTCHours(0, 0, 0, 0);
      const [runs, sources, byStage, spent, counts] = await Promise.all([
        env.DB.prepare("SELECT * FROM runs ORDER BY id DESC LIMIT 30").all(),
        env.DB.prepare("SELECT * FROM sources ORDER BY active DESC, name").all(),
        env.DB.prepare("SELECT stage, model, COUNT(*) AS calls, SUM(input_tokens) AS input, SUM(output_tokens) AS output, SUM(cache_read_tokens) AS cache_read, SUM(cost_usd) AS cost FROM llm_calls WHERE created_at >= ? GROUP BY stage, model").bind(month.toISOString()).all(),
        monthSpendUsd(env),
        env.DB.prepare("SELECT COUNT(*) AS total, SUM(hidden) AS hidden, SUM(CASE WHEN link_ok=0 THEN 1 ELSE 0 END) AS broken FROM inspirations").first(),
      ]);
      return json({ runs: runs.results, sources: sources.results, costs: { month: spent, budget: Number(env.MONTHLY_BUDGET_USD || 15), byStage: byStage.results }, counts });
    }

    if (path === "/api/admin/run" && m === "POST") {
      await env.QUEUE.send({ task: "collect", trigger: "manual" });
      return json({ ok: true, message: "Collecte lancée. Résultat dans le journal d'ici quelques minutes." });
    }

    if (path === "/api/admin/sources" && m === "POST") {
      const b = await req.json<Partial<Source> & { site_url?: string }>();
      if (!b.name || !b.feed_url || !/^https:\/\//.test(b.feed_url)) return json({ error: "nom et URL https du flux requis" }, 400);
      const region = REGIONS.includes(b.region as (typeof REGIONS)[number]) ? b.region : "Monde";
      await env.DB.prepare("INSERT INTO sources (name, feed_url, site_url, region, lang, weight, active) VALUES (?,?,?,?,?,?,0)")
        .bind(b.name, b.feed_url, b.site_url ?? null, region, b.lang || "en", Math.min(1.5, Math.max(0.5, Number(b.weight) || 1))).run();
      return json({ ok: true });
    }

    const src = path.match(/^\/api\/admin\/sources\/(\d+)(\/test)?$/);
    if (src) {
      const id = Number(src[1]);
      if (src[2] && m === "POST") {
        const s = await env.DB.prepare("SELECT * FROM sources WHERE id=?").bind(id).first<Source>();
        if (!s) return json({ error: "source introuvable" }, 404);
        const r = await fetchSource(env, { ...s, etag: null, last_modified: null });
        return json({ status: r.status, count: r.items.length, latest: r.items.slice(0, 3).map(i => ({ title: i.title, date: i.published })) });
      }
      if (m === "PATCH") {
        const b = await req.json<{ active?: boolean; weight?: number; verified?: boolean }>();
        if (b.active !== undefined) await env.DB.prepare("UPDATE sources SET active=? WHERE id=?").bind(b.active ? 1 : 0, id).run();
        if (b.weight !== undefined) await env.DB.prepare("UPDATE sources SET weight=? WHERE id=?").bind(Math.min(1.5, Math.max(0.5, Number(b.weight))), id).run();
        if (b.verified) await env.DB.prepare("UPDATE sources SET verified_at=? WHERE id=?").bind(parisDate(), id).run();
        return json({ ok: true });
      }
    }

    const it = path.match(/^\/api\/admin\/items\/([\w-]+)$/);
    if (it && m === "PATCH") {
      const b = await req.json<{ hidden: boolean }>();
      await env.DB.prepare("UPDATE inspirations SET hidden=? WHERE id=?").bind(b.hidden ? 1 : 0, it[1]).run();
      return json({ ok: true });
    }

    if (path === "/api/admin/items" && m === "GET") {
      const q = ftsQuery(url.searchParams.get("q") || "");
      const stmt = q
        ? env.DB.prepare("SELECT id, title_fr, brand, country, score, hidden, link_ok, created_at, source_name, source_url FROM inspirations WHERE id IN (SELECT id FROM inspirations_fts WHERE inspirations_fts MATCH ?) ORDER BY created_at DESC LIMIT 100").bind(q)
        : env.DB.prepare("SELECT id, title_fr, brand, country, score, hidden, link_ok, created_at, source_name, source_url FROM inspirations ORDER BY created_at DESC LIMIT 100");
      return json((await stmt.all()).results);
    }
  }

  void ctx;
  return json({ error: "route inconnue" }, 404);
}
