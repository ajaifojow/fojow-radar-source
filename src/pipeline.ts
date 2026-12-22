import { fetchAll, linkAlive } from "./collect";
import { editorialScore, selectBrief, selectDay, validateDraft } from "./editorial";
import { BudgetExceeded, callClaude, parseJsonArray } from "./llm";
import { TRIAGE_SYSTEM, WRITE_SYSTEM } from "./prompts";
import { canonicalUrl, jaccard, parisDate, pickSocialUrl, prefilterScore, slug, titleSig, tokens } from "./text";
import type { Candidate, Env } from "./types";

const now = () => new Date().toISOString();
const ago = (ms: number) => new Date(Date.now() - ms).toISOString();
const DAY = 864e5;

type Stats = Record<string, number | boolean | string>;

/**
 * Pipeline quotidien. Chaque étape réduit le volume AVANT d'appeler l'IA :
 * collecte RSS (gratuit) → déduplication URL et titres (gratuit) → préfiltre par mots-clés (gratuit)
 * → tri sur titres avec le modèle le moins cher → rédaction des seules fiches retenues → sélection déterministe.
 */
export async function runCollect(env: Env, trigger: "cron" | "retry" | "manual"): Promise<Stats> {
  const running = await env.DB.prepare("SELECT id FROM runs WHERE status='running' AND started_at > ?").bind(ago(20 * 60e3)).first();
  if (running) return { skipped: "une collecte est déjà en cours" };
  if (trigger === "retry") {
    const ed = await env.DB.prepare("SELECT date FROM editions WHERE date=?").bind(parisDate()).first();
    if (ed) return { skipped: "édition du jour déjà publiée" };
  }

  const run = await env.DB.prepare("INSERT INTO runs (trigger, started_at, status) VALUES (?,?, 'running') RETURNING id")
    .bind(trigger, now()).first<{ id: number }>();
  const runId = run!.id;
  const st: Stats = { sources: 0, sources_failed: 0, seen: 0, new: 0, stale: 0, prefilter_out: 0, near_duplicate: 0,
    triaged: 0, kept: 0, campaign_duplicate: 0, written: 0, write_skip: 0, below_score: 0, published: 0, broken_links: 0 };
  let status = "ok", error: string | null = null;

  try {
    // 1. Collecte
    const fetched = await fetchAll(env);
    st.sources = fetched.length;
    st.sources_failed = fetched.filter(f => !["ok", "not_modified"].includes(f.status)).length;

    // 2. Nouveaux articles uniquement
    const all = fetched.flatMap(f => f.items.map(it => ({ f, it, url: canonicalUrl(it.link) })));
    st.seen = all.length;
    const known = new Set<string>();
    for (let i = 0; i < all.length; i += 90) {
      const part = all.slice(i, i + 90).map(x => x.url);
      const { results } = await env.DB.prepare(`SELECT url FROM raw_items WHERE url IN (${part.map(() => "?").join(",")})`).bind(...part).all<{ url: string }>();
      results.forEach(r => known.add(r.url));
    }
    const fresh = all.filter((x, i, a) => !known.has(x.url) && a.findIndex(y => y.url === x.url) === i);
    st.new = fresh.length;

    // 3. Fraîcheur, préfiltre, quasi-doublons de titres
    const freshMs = Number(env.FRESH_HOURS || 72) * 3600e3;
    const { results: recent } = await env.DB.prepare("SELECT title_sig FROM raw_items WHERE seen_at > ? LIMIT 5000").bind(ago(7 * DAY)).all<{ title_sig: string }>();
    const sigs = recent.map(r => r.title_sig);
    const rows: Array<{ x: (typeof fresh)[number]; stage: string; pf: number; sig: string }> = [];
    for (const x of fresh) {
      const sig = titleSig(x.it.title);
      const pf = prefilterScore(x.it.title, x.it.text);
      let stage = "candidate";
      if (x.it.published && Date.now() - Date.parse(x.it.published) > freshMs) stage = "stale";
      else if (pf < 2) stage = "prefilter_out";
      else if (sigs.some(s => jaccard(s, sig) >= 0.6)) stage = "near_duplicate";
      if (stage !== "candidate") st[stage] = (st[stage] as number) + 1;
      sigs.push(sig);
      rows.push({ x, stage, pf, sig });
    }

    const candidates: Candidate[] = [];
    for (let i = 0; i < rows.length; i += 50) {
      const chunk = rows.slice(i, i + 50);
      const res = await env.DB.batch(chunk.map(r => env.DB.prepare(
        "INSERT OR IGNORE INTO raw_items (source_id, url, title, title_sig, published_at, seen_at, stage, prefilter_score, run_id) VALUES (?,?,?,?,?,?,?,?,?) RETURNING id",
      ).bind(r.x.f.source.id, r.x.url, r.x.it.title.slice(0, 300), r.sig, r.x.it.published, now(), r.stage, r.pf, runId)));
      chunk.forEach((r, k) => {
        const id = (res[k].results?.[0] as { id?: number } | undefined)?.id;
        if (r.stage === "candidate" && id) candidates.push({
          rawId: id, source: r.x.f.source, url: r.x.url, title: r.x.it.title, text: r.x.it.text,
          links: r.x.it.links, published: r.x.it.published, prefilter: r.pf,
        });
      });
    }

    // 4. Tri IA sur titre + 280 caractères, par lots de 30 (modèle économique)
    const toTriage = candidates.sort((a, b) => b.prefilter * b.source.weight - a.prefilter * a.source.weight)
      .slice(0, Number(env.MAX_TRIAGE_ITEMS || 60));
    st.triaged = toTriage.length;
    const kept: Candidate[] = [];
    for (let i = 0; i < toTriage.length; i += 30) {
      const batch = toTriage.slice(i, i + 30);
      const user = batch.map((c, k) => `[${k}] ${c.source.name} (${c.source.lang}) | ${c.title} | ${c.text.slice(0, 280).replace(/\s+/g, " ")}`).join("\n");
      const out = parseJsonArray<{ i: number; cat: string; brand: string; campaign: string; novelty: number }>(
        await callClaude(env, { model: env.MODEL_TRIAGE, system: TRIAGE_SYSTEM, user, maxTokens: 1500, stage: "triage", runId }));
      const keptIdx = new Set<number>();
      for (const o of out) {
        const c = batch[o.i];
        if (!c || !o.brand || keptIdx.has(o.i)) continue;
        keptIdx.add(o.i);
        Object.assign(c, { category: o.cat === "influence" ? "influence" : "social", brand: String(o.brand), campaign: String(o.campaign || c.title), novelty: Number(o.novelty) || 3 });
        c.campaignKey = `${slug(c.brand!, 30)}--${slug(c.campaign!, 40)}`;
        kept.push(c);
      }
      await markStage(env, batch.filter((_, k) => !keptIdx.has(k)), "triage_out");
    }
    st.kept = kept.length;

    // 5. Même campagne couverte par plusieurs médias : une seule fiche, sources additionnelles
    const unique: Candidate[] = [];
    const { results: recentInsp } = await env.DB.prepare("SELECT id, brand, campaign_key FROM inspirations WHERE created_at > ?").bind(ago(21 * DAY)).all<{ id: string; brand: string; campaign_key: string }>();
    for (const c of kept.sort((a, b) => (b.novelty! * b.source.weight) - (a.novelty! * a.source.weight))) {
      const campTok = new Set(tokens(c.campaign!));
      const sameAs = (key: string, brand: string) => key === c.campaignKey ||
        (slug(brand, 30) === slug(c.brand!, 30) && tokens(key.split("--")[1]?.replace(/-/g, " ") ?? "").some(t => campTok.has(t)));
      const dupDb = recentInsp.find(r => sameAs(r.campaign_key, r.brand));
      const dupRun = unique.find(u => sameAs(u.campaignKey!, u.brand!));
      if (dupDb) {
        await env.DB.prepare("INSERT OR IGNORE INTO inspiration_sources (inspiration_id, source_name, url, published_at) VALUES (?,?,?,?)")
          .bind(dupDb.id, c.source.name, c.url, c.published).run();
      }
      if (dupDb || dupRun) { st.campaign_duplicate = (st.campaign_duplicate as number) + 1; await markStage(env, [c], "campaign_duplicate"); continue; }
      unique.push(c);
    }

    // 6. Rédaction des fiches, 4 articles par appel (le bloc système est relu depuis le cache)
    const toWrite = unique.slice(0, Number(env.MAX_WRITE_ITEMS || 25));
    const minScore = Number(env.MIN_SCORE || 3.3);
    for (let i = 0; i < toWrite.length; i += 4) {
      const batch = toWrite.slice(i, i + 4);
      const user = batch.map((c, k) =>
        `<article i="${k}">\nSource : ${c.source.name} (${c.source.lang}), région éditoriale ${c.source.region}\nDate : ${c.published ?? "inconnue"}\nTitre : ${c.title}\nTexte : ${c.text}\n</article>`).join("\n\n");
      const drafts = parseJsonArray<Record<string, unknown>>(
        await callClaude(env, { model: env.MODEL_WRITE, system: WRITE_SYSTEM, user, maxTokens: 900 * batch.length, stage: "write", runId }));
      st.written = (st.written as number) + batch.length;

      for (const [k, c] of batch.entries()) {
        const raw = drafts.find(d => Number(d.i) === k);
        const d = raw ? validateDraft(raw, `${c.title}\n${c.text}`) : null;
        if (!d) { st.write_skip = (st.write_skip as number) + 1; await markStage(env, [c], "write_skip"); continue; }
        const score = editorialScore(d, c.source.weight);
        if (score < minScore) { st.below_score = (st.below_score as number) + 1; await markStage(env, [c], "below_score"); continue; }

        const alive = await linkAlive(c.url);
        if (!alive) st.broken_links = (st.broken_links as number) + 1;
        let id = `${slug(d.brand, 30)}-${slug(c.campaign || d.title_fr, 40)}`;
        if (await env.DB.prepare("SELECT 1 FROM inspirations WHERE id=?").bind(id).first()) id = `${id}-${runId}-${k}`;
        const ts = now();
        await env.DB.batch([
          env.DB.prepare(`INSERT INTO inspirations (id, campaign_key, title_fr, brand, country, region, category, platforms, sector, mechanic_type,
            summary_fr, mechanic_fr, why_fr, results_fr, agency, source_name, source_url, social_url, published_at, created_at, score, score_detail,
            link_ok, link_checked_at, run_id) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
            .bind(id, c.campaignKey, d.title_fr, d.brand, d.country, d.region, d.category, JSON.stringify(d.platforms), d.sector, d.mechanic_type,
              d.summary_fr, d.mechanic_fr, d.why_fr, d.results_fr, d.agency, c.source.name, c.url, pickSocialUrl(c.links),
              c.published ?? ts, ts, score, JSON.stringify(d.scores), alive ? 1 : 0, ts, runId),
          env.DB.prepare("INSERT INTO inspirations_fts (id, title_fr, brand, country, sector, mechanic_type, summary_fr, mechanic_fr, agency) VALUES (?,?,?,?,?,?,?,?,?)")
            .bind(id, d.title_fr, d.brand, d.country, d.sector, d.mechanic_type, d.summary_fr, d.mechanic_fr, d.agency ?? ""),
          env.DB.prepare("INSERT OR IGNORE INTO inspiration_sources (inspiration_id, source_name, url, published_at) VALUES (?,?,?,?)")
            .bind(id, c.source.name, c.url, c.published),
          env.DB.prepare("UPDATE raw_items SET stage='published' WHERE id=?").bind(c.rawId),
        ]);
        st.published = (st.published as number) + 1;
      }
    }
    if (unique.length > toWrite.length) await markStage(env, unique.slice(toWrite.length), "write_cap");
  } catch (e) {
    if (e instanceof BudgetExceeded) { status = "partial"; st.budget_stop = true; error = e.message; }
    else { status = "error"; error = (e as Error).message?.slice(0, 500) ?? String(e); }
  }

  // 7. L'édition est construite même après un échec partiel : la plateforme reste consultable.
  try { Object.assign(st, await buildEdition(env, runId)); }
  catch (e) { status = "error"; error = `${error ?? ""} | édition : ${(e as Error).message}`.slice(0, 500); }

  await env.DB.prepare("UPDATE runs SET finished_at=?, status=?, stats=?, error=? WHERE id=?")
    .bind(now(), status, JSON.stringify(st), error, runId).run();
  return st;
}

async function markStage(env: Env, cs: Candidate[], stage: string) {
  if (!cs.length) return;
  await env.DB.batch(cs.map(c => env.DB.prepare("UPDATE raw_items SET stage=? WHERE id=?").bind(stage, c.rawId)));
}

/** Construit l'édition du jour (date de Paris) sans aucun appel IA. */
export async function buildEdition(env: Env, runId: number | null): Promise<Stats> {
  const date = parisDate();
  const { results: prev } = await env.DB.prepare("SELECT brief_ids FROM editions WHERE date < ? ORDER BY date DESC LIMIT 7").bind(date).all<{ brief_ids: string }>();
  const already = new Set(prev.flatMap(p => JSON.parse(p.brief_ids) as string[]));

  type Row = { id: string; brand: string; region: string; category: "influence" | "social"; score: number; created_at: string };
  const { results: pool } = await env.DB.prepare(
    "SELECT id, brand, region, category, score, created_at FROM inspirations WHERE hidden=0 AND link_ok=1 AND created_at > ?",
  ).bind(ago(3 * DAY)).all<Row>();

  const brief = selectBrief(pool.filter(p => !already.has(p.id)), 5);
  const day = selectDay(pool.filter(p => p.created_at > ago(DAY) || brief.includes(p)), Number(env.MIN_SCORE || 3.3), Number(env.MAX_DAY_ITEMS || 25));
  const dayIds = [...new Set([...brief.map(b => b.id), ...day.map(d => d.id)])];

  const existing = await env.DB.prepare("SELECT brief_ids FROM editions WHERE date=?").bind(date).first<{ brief_ids: string }>();
  if (existing && !brief.length) return { edition: "inchangée" }; // ne jamais écraser une édition par une édition vide
  await env.DB.prepare("INSERT OR REPLACE INTO editions (date, brief_ids, day_ids, run_id, created_at) VALUES (?,?,?,?,?)")
    .bind(date, JSON.stringify(brief.map(b => b.id)), JSON.stringify(dayIds), runId, now()).run();
  return { edition: date, brief: brief.length, day: dayIds.length };
}
