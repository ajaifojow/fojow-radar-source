export interface Env {
  DB: D1Database;
  QUEUE: Queue<RunMessage>;
  ASSETS: Fetcher;
  ANTHROPIC_API_KEY: string;
  ANTHROPIC_BASE_URL?: string; // optionnel : passerelle Cloudflare AI Gateway (journalisation, plafonds)
  ENVIRONMENT: string;
  MODEL_TRIAGE: string;
  MODEL_WRITE: string;
  PRICES: string;
  MONTHLY_BUDGET_USD: string;
  FRESH_HOURS: string;
  MAX_TRIAGE_ITEMS: string;
  MAX_WRITE_ITEMS: string;
  MIN_SCORE: string;
  MAX_DAY_ITEMS: string;
  AUTH_MODE: "access" | "shared-jwt" | "dev";
  TEAM_DOMAIN?: string;          // ex. https://fojow.cloudflareaccess.com
  POLICY_AUD?: string;           // « Application Audience (AUD) tag »
  ACCESS_TEAM_DOMAIN?: string;   // ancien nom, toujours accepté
  ACCESS_AUD?: string;           // ancien nom, toujours accepté
  HUB_COOKIE_NAME: string;
  HUB_JWT_SECRET?: string;
  HUB_ORIGIN: string;
  ADMIN_EMAILS: string;
  DEV_USER_EMAIL?: string;
}

export type RunMessage = { task: "collect"; trigger: "cron" | "retry" | "manual" } | { task: "linkcheck" };

export interface FeedItem {
  title: string;
  link: string;
  published: string | null; // ISO
  text: string;             // texte brut issu du flux (description ou content), tronqué
  links: string[];          // liens présents dans le contenu du flux
}

export interface Source {
  id: number;
  name: string;
  feed_url: string;
  region: string;
  lang: string;
  weight: number;
  etag: string | null;
  last_modified: string | null;
  consecutive_errors: number;
}

export interface Candidate {
  rawId: number;
  source: Source;
  url: string;
  title: string;
  text: string;
  links: string[];
  published: string | null;
  prefilter: number;
  brand?: string;
  campaign?: string;
  category?: "influence" | "social";
  novelty?: number;
  campaignKey?: string;
}

export interface Draft {
  title_fr: string;
  brand: string;
  country: string;
  region: string;
  category: "influence" | "social";
  platforms: string[];
  sector: string;
  mechanic_type: string;
  summary_fr: string;
  mechanic_fr: string;
  why_fr: string;
  results_fr: string | null;
  agency: string | null;
  scores: { originality: number; mechanic: number; relevance: number; inspiration: number; source_quality: number };
}

export const REGIONS = [
  "France", "Europe", "Amérique du Nord", "Amérique latine", "Afrique", "Moyen-Orient",
  "Inde", "Asie du Sud-Est", "Chine", "Corée du Sud", "Japon", "Océanie", "Monde",
] as const;
export const ASIA = ["Chine", "Japon", "Corée du Sud", "Inde", "Asie du Sud-Est"];

export const PLATFORMS = [
  "TikTok", "Instagram", "YouTube", "X", "Facebook", "Snapchat", "LinkedIn", "Pinterest", "Twitch",
  "WhatsApp", "Xiaohongshu", "Douyin", "Weibo", "WeChat", "LINE", "Kakao", "Spotify", "Discord",
  "Reddit", "Threads", "Roblox", "Fortnite", "Live", "E-commerce", "Site web", "OOH", "TV", "Événement",
];

export const SECTORS = [
  "Alimentaire", "Boissons", "Confiserie", "Restauration", "Beauté & parfum", "Mode & retail", "Luxe",
  "Automobile", "Mobilité & transport", "Tech & plateformes", "Tech & IA", "Télécoms", "Banque & assurance",
  "Musique & streaming", "Cinéma & séries", "Jeux vidéo", "Sport", "Tourisme", "Loisirs & culture",
  "Entretien de la maison", "Bricolage & outillage", "Santé & pharmacie", "Énergie", "Service public & ONG",
  "Grande distribution", "Autre",
];

export const MECHANICS = [
  "Hack de plateforme", "Real-time marketing", "Co-création produit", "Programme ambassadeurs",
  "Gifting & PR box", "Live & social commerce", "UGC & crowdsourcing", "Expérience sociale & IRL",
  "Conversationnel", "Data personnalisée", "Storytelling créateurs", "Co-branding",
  "Nostalgie & culture pop", "Format sériel", "Gaming & mondes virtuels", "Autre",
];
