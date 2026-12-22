import { parseFeed } from "./rss";
import type { Env, FeedItem, Source } from "./types";

const MAX_BYTES = 3_000_000;
const UA = "fojow-radar/1.0 (+veille interne fojow.; lecture de flux RSS publics)";

export interface FetchResult { source: Source; items: FeedItem[]; status: string }

/** Lit un flux avec requête conditionnelle (ETag / Last-Modified) : un flux inchangé ne coûte rien. */
export async function fetchSource(env: Env, s: Source): Promise<FetchResult> {
  const headers: Record<string, string> = { "user-agent": UA, accept: "application/rss+xml, application/atom+xml, application/xml, text/xml;q=0.9, */*;q=0.5" };
  if (s.etag) headers["if-none-match"] = s.etag;
  if (s.last_modified) headers["if-modified-since"] = s.last_modified;

  let status = "ok", items: FeedItem[] = [], etag = s.etag, lastMod = s.last_modified;
  try {
    const res = await fetch(s.feed_url, { headers, signal: AbortSignal.timeout(15000), redirect: "follow" });
    if (res.status === 304) status = "not_modified";
    else if (!res.ok) status = `http_${res.status}`;
    else {
      const len = Number(res.headers.get("content-length") || 0);
      if (len > MAX_BYTES) status = "too_large";
      else {
        const xml = (await res.text()).slice(0, MAX_BYTES);
        items = parseFeed(xml).slice(0, 80);
        if (!items.length) status = "empty_or_parse_error";
        etag = res.headers.get("etag");
        lastMod = res.headers.get("last-modified");
      }
    }
  } catch (e) {
    status = (e as Error).name === "TimeoutError" ? "timeout" : "network_error";
  }

  const failed = !["ok", "not_modified"].includes(status);
  await env.DB.prepare(
    `UPDATE sources SET last_fetch_at=?, last_status=?, last_item_count=?, etag=?, last_modified=?,
     consecutive_errors = CASE WHEN ? THEN consecutive_errors + 1 ELSE 0 END WHERE id=?`,
  ).bind(new Date().toISOString(), status, items.length, etag, lastMod, failed ? 1 : 0, s.id).run();

  return { source: s, items, status };
}

/** Lit toutes les sources actives, 6 à la fois. Une source en échec n'arrête jamais la collecte. */
export async function fetchAll(env: Env, onlyId?: number): Promise<FetchResult[]> {
  const q = onlyId
    ? env.DB.prepare("SELECT * FROM sources WHERE id=?").bind(onlyId)
    : env.DB.prepare("SELECT * FROM sources WHERE active=1");
  const { results: sources } = await q.all<Source>();
  const out: FetchResult[] = [];
  for (let i = 0; i < sources.length; i += 6) {
    out.push(...(await Promise.all(sources.slice(i, i + 6).map(s => fetchSource(env, s)))));
  }
  return out;
}

/** Vérifie qu'un lien source répond. Un 403/429 (protection anti-robot) n'est pas considéré comme cassé. */
export async function linkAlive(url: string): Promise<boolean> {
  try {
    let r = await fetch(url, { method: "HEAD", redirect: "follow", signal: AbortSignal.timeout(10000), headers: { "user-agent": UA } });
    if (r.status === 405 || r.status === 501) {
      r = await fetch(url, { method: "GET", redirect: "follow", signal: AbortSignal.timeout(10000), headers: { "user-agent": UA, range: "bytes=0-0" } });
    }
    return r.status < 400 || r.status === 403 || r.status === 429;
  } catch {
    return false;
  }
}

export async function checkArchiveLinks(env: Env, limit = 150): Promise<{ checked: number; broken: number }> {
  const { results } = await env.DB.prepare(
    "SELECT id, source_url FROM inspirations ORDER BY COALESCE(link_checked_at,'') ASC LIMIT ?",
  ).bind(limit).all<{ id: string; source_url: string }>();
  let broken = 0;
  for (let i = 0; i < results.length; i += 10) {
    const chunk = results.slice(i, i + 10);
    const alive = await Promise.all(chunk.map(r => linkAlive(r.source_url)));
    const now = new Date().toISOString();
    await env.DB.batch(chunk.map((r, k) => {
      if (!alive[k]) broken++;
      return env.DB.prepare("UPDATE inspirations SET link_ok=?, link_checked_at=? WHERE id=?").bind(alive[k] ? 1 : 0, now, r.id);
    }));
  }
  return { checked: results.length, broken };
}
