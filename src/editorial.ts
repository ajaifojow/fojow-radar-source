// Logique éditoriale pure (sans IA, sans base) : validation des fiches, score, sélection du brief.
import { houseStyle, stripUnverifiedSentences, unverifiedNumbers, wordCount } from "./text";
import { MECHANICS, PLATFORMS, REGIONS, SECTORS, type Draft } from "./types";

const pick = <T extends string>(v: unknown, allowed: readonly T[], fallback: T): T =>
  (allowed as readonly string[]).includes(String(v)) ? (v as T) : fallback;

const clamp = (n: unknown) => Math.min(5, Math.max(1, Math.round(Number(n) || 1)));

/**
 * Nettoie et vérifie une fiche produite par le modèle.
 * Renvoie null si la fiche est inutilisable. Les chiffres absents de la source sont retirés.
 */
export function validateDraft(raw: Record<string, unknown>, sourceText: string): Draft | null {
  if (!raw || raw.skip) return null;
  const s = (k: string) => (typeof raw[k] === "string" ? houseStyle(raw[k] as string) : "");
  const title = s("title_fr"), brand = s("brand"), summary0 = s("summary_fr"), mech = s("mechanic_fr"), why = s("why_fr");
  if (!title || !brand || !summary0 || !mech || !why) return null;

  const summary = stripUnverifiedSentences(summary0, sourceText);
  if (wordCount(summary) < 30) return null; // trop amputé par le garde-fou : on ne publie pas

  let results = s("results_fr") || null;
  if (results && (results.toLowerCase() === "null" || unverifiedNumbers(results, sourceText).length)) results = null;

  const sc = (raw.scores ?? {}) as Record<string, unknown>;
  const platforms = Array.isArray(raw.platforms) ? (raw.platforms as unknown[]).map(String).filter(p => PLATFORMS.includes(p)) : [];

  return {
    title_fr: title,
    brand,
    country: s("country") || "Non précisé",
    region: pick(raw.region, REGIONS, "Monde"),
    category: raw.category === "influence" ? "influence" : "social",
    platforms: platforms.length ? [...new Set(platforms)] : ["Non précisé"],
    sector: pick(raw.sector, SECTORS, "Autre"),
    mechanic_type: pick(raw.mechanic_type, MECHANICS, "Autre"),
    summary_fr: summary,
    mechanic_fr: mech,
    why_fr: why,
    results_fr: results,
    agency: s("agency") && s("agency").toLowerCase() !== "null" ? s("agency") : null,
    scores: {
      originality: clamp(sc.originality), mechanic: clamp(sc.mechanic), relevance: clamp(sc.relevance),
      inspiration: clamp(sc.inspiration), source_quality: clamp(sc.source_quality),
    },
  };
}

/** Score éditorial interne sur 5 (jamais affiché aux collaborateurs). */
export function editorialScore(d: Draft, sourceWeight = 1): number {
  const s = d.scores;
  const base = s.originality * 0.3 + s.mechanic * 0.25 + s.relevance * 0.2 + s.inspiration * 0.15 + s.source_quality * 0.1;
  const w = Math.min(1.5, Math.max(0.5, sourceWeight));
  return Math.round(Math.min(5, base * (0.85 + 0.15 * w)) * 100) / 100;
}

export interface Pickable { id: string; brand: string; region: string; category: "influence" | "social"; score: number }

/**
 * Brief du jour : les meilleures idées, avec diversité imposée.
 * Une marque au plus, deux par région au plus, trois par catégorie au plus, les deux catégories si possible.
 */
export function selectBrief<T extends Pickable>(pool: T[], n = 5): T[] {
  const sorted = [...pool].sort((a, b) => b.score - a.score);
  const out: T[] = [];
  const count = (k: keyof Pickable, v: string) => out.filter(x => x[k] === v).length;
  const ok = (x: T, regionCap: number) =>
    !out.includes(x) && count("brand", x.brand) === 0 && count("region", x.region) < regionCap && count("category", x.category) < 3;

  for (const cat of ["influence", "social"] as const) {
    const best = sorted.find(x => x.category === cat && ok(x, 2));
    if (best && out.length < n) out.push(best);
  }
  for (const x of sorted) if (out.length < n && ok(x, 2)) out.push(x);
  for (const x of sorted) if (out.length < n && ok(x, 99)) out.push(x); // assouplit la contrainte régionale si le jour est pauvre
  return out.sort((a, b) => b.score - a.score);
}

/** Radar du jour : tout ce qui passe le seuil, plafonné, avec une limite par région. Jamais de remplissage. */
export function selectDay<T extends Pickable>(pool: T[], minScore: number, max = 25, regionCap = 6): T[] {
  const out: T[] = [];
  for (const x of [...pool].sort((a, b) => b.score - a.score)) {
    if (x.score < minScore || out.length >= max) continue;
    if (out.filter(y => y.region === x.region).length >= regionCap) continue;
    out.push(x);
  }
  return out;
}
