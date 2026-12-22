// Fonctions pures : normalisation, déduplication, préfiltre, garde-fous anti-invention.
// Aucune dépendance Cloudflare : testées par vitest.

const TRACKING = /^(utm_|fbclid$|gclid$|mc_cid$|mc_eid$|ref$|ref_src$|cmpid$|ito$|smid$|igshid$)/i;

export function canonicalUrl(raw: string): string {
  try {
    const u = new URL(raw.trim());
    u.hash = "";
    u.hostname = u.hostname.toLowerCase();
    for (const k of [...u.searchParams.keys()]) if (TRACKING.test(k)) u.searchParams.delete(k);
    let p = u.pathname.replace(/\/amp\/?$/, "/").replace(/\/+$/, "");
    u.pathname = p || "/";
    return u.toString().replace(/\/$/, "");
  } catch {
    return raw.trim();
  }
}

export const fold = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

const STOP = new Set(("the a an and or of to in on for with by at from as is are its it this that new how why what " +
  "le la les un une des du de et ou en au aux pour par sur avec dans ce cette ses son sa qui que " +
  "el los las del por con para una uno sus que como").split(" "));

export function tokens(title: string): string[] {
  return fold(title).replace(/[^a-z0-9\s]/g, " ").split(/\s+/).filter(w => w.length > 2 && !STOP.has(w));
}

/** Signature de titre : mots significatifs triés, pour repérer un même sujet repris par plusieurs médias. */
export function titleSig(title: string): string {
  return [...new Set(tokens(title))].sort().join(" ");
}

export function jaccard(a: string, b: string): number {
  const A = new Set(a.split(" ").filter(Boolean)), B = new Set(b.split(" ").filter(Boolean));
  if (!A.size || !B.size) return 0;
  let inter = 0;
  for (const w of A) if (B.has(w)) inter++;
  return inter / (A.size + B.size - inter);
}

export function slug(s: string, max = 60): string {
  return fold(s).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, max).replace(/-$/, "") || "x";
}

// --- Préfiltre déterministe (gratuit) : écarte ce qui n'est manifestement pas une campagne ---

const POS: [RegExp, number][] = [
  [/\b(campaign|campagne|campana|campanha|kampagne)s?\b/, 2],
  [/\b(activation|stunt|coup de com|operation speciale)\b/, 2],
  [/\b(creator|creators|createur|createurs|creadores?|influencer|influencers|influenceur|influenceurs|influenceuse|influencia|kol|kols|ugc)\b/, 2],
  [/\b(tiktok|instagram|reels|youtube|snapchat|twitch|whatsapp|xiaohongshu|rednote|douyin|weibo|threads|roblox|fortnite)\b/, 1],
  [/\b(launch|launches|launched|lance|lancent|lanza|lanzo|unveils|devoile|rolls out|debuts)\b/, 1],
  [/\b(collab|collaboration|co-creat|co-crea|partners with|s'associe|se une)\w*/, 1],
  [/\b(ambassador|ambassadeur|embajador|gifting|pr box|social-first|viral|meme|livestream|live shopping|social commerce|community|communaute|challenge|hashtag|filter|lens|pop-up|limited edition|edition limitee|brand content|real-time|series|web-serie)\b/, 1],
  [/\b(grand prix|cannes lions|one show|d&ad|effie|webby|gold lion)\b/, 1],
];

const NEG: RegExp[] = [
  /\b(appoints?|appointed|hires?|hired|names .* (cmo|ceo|chief|head)|promotes|joins as|nomme|nommee|nomination|rejoint|nombra|nombramiento)\b/,
  /\b(earnings|revenue|quarterly|q[1-4] results|stock|shares|ipo|chiffre d'affaires|resultats financiers|ventas trimestrales)\b/,
  /\b(acquires?|acquisition|merger|rachat|fusion|adquiere)\b/,
  /\b(wins? (the )?(account|pitch|business)|account move|moves to|agency review|remporte le budget|gana la cuenta)\b/,
  /\b(layoffs?|licenciement|despidos|lawsuit|sues|proces|demanda judicial|regulation|reglementation)\b/,
  /\b(obituary|dies|died|death|net worth|muere|fallece|deces)\b/,
  /\b(podcast episode|webinar|job offer|offre d'emploi|sponsored content)\b/,
];

export function prefilterScore(title: string, text: string): number {
  const t = fold(title), b = fold(text.slice(0, 600));
  let s = 0;
  for (const [re, w] of POS) {
    if (re.test(t)) s += w * 2;
    else if (re.test(b)) s += w;
  }
  for (const re of NEG) if (re.test(t)) s -= 4; else if (re.test(b)) s -= 1;
  return s;
}

// --- Garde-fous anti-invention ---

/** Nombres d'un texte, normalisés en chiffres seuls (« 1 000 », « 1,000 », « 1000 » donnent « 1000 »). */
export function numbersIn(text: string): string[] {
  const m = text.match(/\d[\d\s  .,]*\d|\d/g) || [];
  return m.map(n => n.replace(/[\s  .,]/g, "")).filter(n => n.length > 0);
}

/** Renvoie les nombres du texte généré absents de la source. Vide = tout est vérifiable. */
export function unverifiedNumbers(generated: string, source: string): string[] {
  const src = new Set(numbersIn(source));
  const srcJoined = numbersIn(source).join(" ");
  return numbersIn(generated).filter(n => !src.has(n) && !srcJoined.includes(n));
}

/** Retire les phrases contenant un nombre absent de la source. */
export function stripUnverifiedSentences(generated: string, source: string): string {
  const parts = generated.split(/(?<=[.!?])\s+/);
  return parts.filter(p => unverifiedNumbers(p, source).length === 0).join(" ").trim();
}

/** Règles de style fojow. : pas de tiret cadratin, espaces propres. */
export function houseStyle(s: string): string {
  return s.replace(/\s*[—–]\s*/g, ", ").replace(/\s+,/g, ",").replace(/,\s*,/g, ",").replace(/\s{2,}/g, " ").trim();
}

export function wordCount(s: string): number {
  return s.split(/\s+/).filter(Boolean).length;
}

/** Date du jour à Paris, au format YYYY-MM-DD. */
export function parisDate(d = new Date()): string {
  return new Intl.DateTimeFormat("fr-CA", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
}

const SOCIAL_HOSTS = /(^|\.)(tiktok\.com|instagram\.com|youtube\.com|youtu\.be|x\.com|twitter\.com|facebook\.com|linkedin\.com|xiaohongshu\.com|weibo\.com|threads\.net|snapchat\.com)$/;

/** Premier lien vers un contenu social trouvé dans la source (jamais inventé par le modèle). */
export function pickSocialUrl(links: string[]): string | null {
  for (const l of links) {
    try {
      const u = new URL(l);
      if (!SOCIAL_HOSTS.test(u.hostname)) continue;
      if (u.pathname.length < 3) continue; // ignorer les liens vers une page d'accueil
      if (/\/(share|intent|sharer)/.test(u.pathname)) continue; // boutons de partage
      return u.toString();
    } catch { /* lien invalide */ }
  }
  return null;
}
