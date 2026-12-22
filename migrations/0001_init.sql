-- fojow. radar : schéma initial (Cloudflare D1 / SQLite)

-- Sources éditoriales (flux RSS / Atom autorisés)
CREATE TABLE sources (
  id                 INTEGER PRIMARY KEY AUTOINCREMENT,
  name               TEXT NOT NULL,
  feed_url           TEXT NOT NULL UNIQUE,
  site_url           TEXT,
  region             TEXT NOT NULL,              -- région éditoriale par défaut de la source
  lang               TEXT NOT NULL DEFAULT 'en',
  weight             REAL NOT NULL DEFAULT 1.0,  -- qualité perçue (0.5 à 1.5), pondère le score
  active             INTEGER NOT NULL DEFAULT 1,
  verified_at        TEXT,                       -- dernière vérification humaine (flux + CGU)
  last_fetch_at      TEXT,
  last_status        TEXT,                       -- ok | not_modified | http_403 | parse_error | timeout ...
  last_item_count    INTEGER,
  consecutive_errors INTEGER NOT NULL DEFAULT 0,
  etag               TEXT,
  last_modified      TEXT,
  notes              TEXT
);

-- Chaque article vu une fois (déduplication, traçabilité). Aucun texte intégral stocké.
CREATE TABLE raw_items (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  source_id       INTEGER NOT NULL REFERENCES sources(id),
  url             TEXT NOT NULL UNIQUE,          -- URL canonique
  title           TEXT NOT NULL,
  title_sig       TEXT NOT NULL,                 -- signature de titre (quasi-doublons)
  published_at    TEXT,
  seen_at         TEXT NOT NULL,
  stage           TEXT NOT NULL,                 -- stale | prefilter_out | near_duplicate | triage_out | campaign_duplicate | write_skip | below_score | published | error
  prefilter_score REAL,
  run_id          INTEGER
);
CREATE INDEX idx_raw_seen ON raw_items(seen_at);

-- Inspirations publiées (archive permanente)
CREATE TABLE inspirations (
  id             TEXT PRIMARY KEY,               -- slug lisible
  campaign_key   TEXT NOT NULL UNIQUE,           -- marque + campagne normalisées (déduplication inter-sources)
  title_fr       TEXT NOT NULL,
  brand          TEXT NOT NULL,
  country        TEXT NOT NULL,
  region         TEXT NOT NULL,
  category       TEXT NOT NULL CHECK (category IN ('influence','social')),
  platforms      TEXT NOT NULL,                  -- JSON array
  sector         TEXT NOT NULL,
  mechanic_type  TEXT NOT NULL,
  summary_fr     TEXT NOT NULL,
  mechanic_fr    TEXT NOT NULL,
  why_fr         TEXT NOT NULL,
  results_fr     TEXT,                           -- uniquement des chiffres présents dans la source
  agency         TEXT,
  source_name    TEXT NOT NULL,
  source_url     TEXT NOT NULL,
  social_url     TEXT,                           -- extrait du contenu source, jamais généré
  published_at   TEXT NOT NULL,
  created_at     TEXT NOT NULL,
  score          REAL NOT NULL,                  -- interne, jamais affiché aux collaborateurs
  score_detail   TEXT NOT NULL,                  -- JSON des 5 critères
  link_ok        INTEGER NOT NULL DEFAULT 1,
  link_checked_at TEXT,
  hidden         INTEGER NOT NULL DEFAULT 0,     -- masquage par un administrateur
  run_id         INTEGER
);
CREATE INDEX idx_insp_pub ON inspirations(published_at);
CREATE INDEX idx_insp_created ON inspirations(created_at);
CREATE INDEX idx_insp_region ON inspirations(region);
CREATE INDEX idx_insp_cat ON inspirations(category);

-- Autres articles couvrant la même campagne
CREATE TABLE inspiration_sources (
  inspiration_id TEXT NOT NULL REFERENCES inspirations(id),
  source_name    TEXT NOT NULL,
  url            TEXT NOT NULL,
  published_at   TEXT,
  PRIMARY KEY (inspiration_id, url)
);

-- Recherche plein texte (accents ignorés)
CREATE VIRTUAL TABLE inspirations_fts USING fts5(
  id UNINDEXED, title_fr, brand, country, sector, mechanic_type, summary_fr, mechanic_fr, agency,
  tokenize = 'unicode61 remove_diacritics 2'
);

-- Une édition par jour (date de Paris)
CREATE TABLE editions (
  date       TEXT PRIMARY KEY,                   -- YYYY-MM-DD
  brief_ids  TEXT NOT NULL,                      -- JSON array (5 max)
  day_ids    TEXT NOT NULL,                      -- JSON array (25 max)
  run_id     INTEGER,
  created_at TEXT NOT NULL
);

-- Journal des exécutions
CREATE TABLE runs (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  trigger     TEXT NOT NULL,                     -- cron | retry | manual
  started_at  TEXT NOT NULL,
  finished_at TEXT,
  status      TEXT NOT NULL,                     -- running | ok | partial | error | skipped
  stats       TEXT,                              -- JSON
  error       TEXT
);

-- Suivi des coûts d'API
CREATE TABLE llm_calls (
  id                 INTEGER PRIMARY KEY AUTOINCREMENT,
  run_id             INTEGER,
  stage              TEXT NOT NULL,              -- triage | write
  model              TEXT NOT NULL,
  input_tokens       INTEGER NOT NULL,
  output_tokens      INTEGER NOT NULL,
  cache_write_tokens INTEGER NOT NULL DEFAULT 0,
  cache_read_tokens  INTEGER NOT NULL DEFAULT 0,
  cost_usd           REAL NOT NULL,
  created_at         TEXT NOT NULL
);
CREATE INDEX idx_llm_created ON llm_calls(created_at);

-- Favoris par collaborateur
CREATE TABLE favorites (
  user_email     TEXT NOT NULL,
  inspiration_id TEXT NOT NULL REFERENCES inspirations(id),
  created_at     TEXT NOT NULL,
  PRIMARY KEY (user_email, inspiration_id)
);
