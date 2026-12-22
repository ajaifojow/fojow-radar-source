# Administration et maintenance

Interface : `https://fojow-radar-source.<sous-domaine>.workers.dev/admin` (réservée aux adresses de `ADMIN_EMAILS`).

## Ce que montre l'admin

- **Coûts du mois** : dépense IA par étape et par modèle, jauge du budget.
- **Journal des exécutions** : pour chaque collecte, combien d'articles ont été vus, étaient nouveaux, ont passé le préfiltre, ont été triés par l'IA, retenus, publiés. Erreurs éventuelles.
- **Sources** : activer ou désactiver, tester un flux (aucun token consommé), marquer comme vérifiée, ajouter une source.
- **Contenus publiés** : rechercher une fiche, la masquer ou la réafficher, voir son score interne et l'état de son lien.

## Routine conseillée : 5 minutes par semaine

1. Journal : la dernière semaine est-elle en `ok` ? Un `partial` signale un budget atteint, un `error` une panne (voir le message).
2. Sources : une source avec 3 erreurs consécutives ou plus doit être testée, puis corrigée ou désactivée.
3. Coûts : la jauge doit rester sous le budget.
4. Contenus : masquer une fiche hors sujet si besoin. Si une même source produit souvent des fiches faibles, baisser son poids (0,5 à 1,5) via SQL ou la désactiver.

## Ajouter une source

1. Trouver l'URL du flux RSS ou Atom officiel (souvent `/feed/`, `/rss` ou indiquée en bas de page).
2. Lire les conditions d'utilisation du site : usage interne d'un flux public autorisé, pas d'interdiction explicite de traitement automatisé.
3. Admin > Sources > formulaire en bas : la source est ajoutée **inactive**.
4. Cliquer **tester** : le statut doit être `ok` avec des articles récents.
5. Cliquer **vérifiée**, puis activer.

## Réglages (fichier `wrangler.toml` ; sur GitHub, chaque modification redéploie automatiquement)

| Variable | Défaut | Effet |
|---|---|---|
| `MODEL_TRIAGE` | `claude-haiku-5-5` | Modèle du tri sur titres |
| `MODEL_WRITE` | `claude-sonnet-5-5` | Modèle de rédaction. `claude-haiku-5-5` divise le coût IA par environ 20 |
| `PRICES` | prix au 8/12/2026 | Base du suivi des coûts. À mettre à jour si les tarifs changent |
| `MONTHLY_BUDGET_USD` | 15 | Plafond mensuel IA |
| `FRESH_HOURS` | 72 | Âge maximal d'un article pour être pris en compte |
| `MAX_TRIAGE_ITEMS` | 60 | Articles envoyés au tri par jour, au maximum |
| `MAX_WRITE_ITEMS` | 25 | Fiches rédigées par jour, au maximum |
| `MIN_SCORE` | 3,3 | Seuil de publication (sur 5). Monter pour plus d'exigence, baisser pour plus de volume |
| `MAX_DAY_ITEMS` | 25 | Taille maximale du radar du jour |

## Maintenance

**Changer de clé API ou la liste des administrateurs**
Cloudflare > Workers & Pages > `fojow-radar-source` > Settings > Variables and Secrets : modifier `ANTHROPIC_API_KEY` ou `ADMIN_EMAILS`. Ou en ligne de commande : `npx wrangler secret put ANTHROPIC_API_KEY`.

**Passer à une mise à jour hebdomadaire**
Dans `wrangler.toml`, remplacer `"0 4 * * *"` par `"0 4 * * MON"` (le lundi ; Cloudflare compte les jours de 1 = dimanche à 7 = samedi, d'où les noms en anglais), puis `FRESH_HOURS = "168"`, `MAX_TRIAGE_ITEMS = "150"` et `MAX_WRITE_ITEMS = "30"`. Le coût IA baisse nettement (une seule collecte par semaine).

**Sauvegarder la base**
D1 garde un historique restaurable (Time Travel) ; consulter la documentation Cloudflare pour la durée de rétention de votre offre. Export manuel :
```bash
npx wrangler d1 export DB --remote --output=sauvegarde.sql
```
L'export peut refuser les tables virtuelles (index plein texte) : dans ce cas, exporter table par table avec `--table`, puis reconstruire l'index (ci-dessous).

**Reconstruire l'index de recherche**
```bash
npx wrangler d1 execute DB --remote --command "DELETE FROM inspirations_fts; INSERT INTO inspirations_fts (id, title_fr, brand, country, sector, mechanic_type, summary_fr, mechanic_fr, agency) SELECT id, title_fr, brand, country, sector, mechanic_type, summary_fr, mechanic_fr, COALESCE(agency,'') FROM inspirations;"
```

**Alléger la table des articles vus** (à faire une fois par trimestre, n'affecte pas l'archive)
```bash
npx wrangler d1 execute DB --remote --command "DELETE FROM raw_items WHERE seen_at < datetime('now','-90 days') AND stage != 'published';"
```

**Relancer une collecte** : bouton de l'admin. Une seule collecte peut tourner à la fois.

**Retirer le contenu de démonstration**
```bash
npx wrangler d1 execute DB --remote --command "UPDATE inspirations SET hidden=1 WHERE run_id=0;"
```

**Logs en direct**
```bash
npx wrangler tail
```

## Dépannage

| Symptôme | Cause probable | Action |
|---|---|---|
| Page « Accès réservé » | Access non activé, ou `TEAM_DOMAIN` / `POLICY_AUD` absents ou erronés | Revoir la section 4 du README |
| Pas d'édition le matin | Collecte en erreur | Journal de l'admin, puis `npx wrangler tail` et relance manuelle |
| Statut `partial` | Budget mensuel atteint | Monter `MONTHLY_BUDGET_USD` ou passer la rédaction sur Haiku |
| Erreur `API Claude : 401` | Clé API invalide ou révoquée | Remettre le secret |
| Erreur `API Claude : 404` sur un modèle | Identifiant de modèle retiré | Mettre à jour `MODEL_TRIAGE` / `MODEL_WRITE` |
| Une source en `http_403` | Le site bloque les robots | La désactiver : ne pas contourner |
| Beaucoup de `prefilter_out`, peu de publications | Source trop généraliste | Baisser son poids ou la désactiver |
