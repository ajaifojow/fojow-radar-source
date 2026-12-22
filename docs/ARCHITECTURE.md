# Architecture

## Vue d'ensemble

```
            Cron 04:00 UTC ──┐        Bouton admin ──┐
                             ▼                       ▼
                       Queue « fojow-radar-runs » (1 message = 1 collecte)
                             │
                             ▼
 ┌─────────────────── Worker « fojow-radar-source » ───────────────────┐
 │ 1. Collecte RSS        ~30 flux, 6 en parallèle, ETag/Last-Modified │  gratuit
 │ 2. Nouveaux seulement  URL canonique déjà vue ? on ignore            │  gratuit
 │ 3. Fraîcheur           article de plus de 72 h ? on ignore           │  gratuit
 │ 4. Préfiltre           mots-clés multilingues (+ campagne, − nomination)│ gratuit
 │ 5. Quasi-doublons      titres proches sur 7 jours (Jaccard ≥ 0,6)    │  gratuit
 │ 6. Tri IA              titre + 280 caractères, 30 par appel, Haiku   │  ~0,001 $/jour
 │ 7. Même campagne       marque + nom de campagne : 1 fiche, n sources │  gratuit
 │ 8. Rédaction IA        25 fiches max, 4 par appel, Sonnet            │  ~0,15 $/jour
 │ 9. Garde-fous          chiffres vérifiés, listes fermées, style      │  gratuit
 │10. Score + seuil       5 critères pondérés, publication si ≥ 3,3/5   │  gratuit
 │11. Édition du jour     brief 5 + radar ≤ 25, diversité imposée       │  gratuit
 └────────────────────────────────────────────────────────────────────┘
                             │
                             ▼
                   D1 (SQLite) : sources, inspirations, éditions, favoris, journal, coûts
                             ▲
             Interface (public/) ── API /api/* ── Cloudflare Access
```

## Économie de tokens

Principe : l'IA ne voit que ce qui a déjà passé tous les filtres gratuits, et seulement le texte utile.

1. **Requêtes conditionnelles** : un flux inchangé renvoie 304, rien n'est relu.
2. **Déduplication avant l'IA** : un article déjà vu (URL canonique) n'est jamais renvoyé au modèle, même s'il réapparaît dans un autre flux.
3. **Préfiltre déterministe** : nominations, résultats financiers, rachats, gains de budgets, nécrologies sont écartés sans IA.
4. **Tri sur titres** : le modèle le moins cher (Haiku 5.5) reçoit 30 titres avec 280 caractères chacun, et ne renvoie que les articles retenus (pas de sortie pour les rejets).
5. **Plafonds** : 60 articles triés et 25 fiches rédigées par jour au maximum (`MAX_TRIAGE_ITEMS`, `MAX_WRITE_ITEMS`).
6. **Texte tronqué** : 2 200 caractères par article pour la rédaction, issus du flux uniquement.
7. **Cache de prompt** : la ligne éditoriale est envoyée avec `cache_control`. Les appels suivants de la même collecte la relisent à environ 10 % du prix (si sa taille dépasse le minimum de cache du modèle ; sinon, surcoût de quelques centimes par mois).
8. **Sélection sans IA** : le brief et le radar du jour sont choisis par du code (score, diversité).
9. **Budget mensuel** : au-delà de `MONTHLY_BUDGET_USD`, l'IA s'arrête, la plateforme reste en ligne.

### Estimation détaillée (prix vérifiés le 8 décembre 2026)

Prix par million de tokens : Haiku 5.5 : 0,10 $ en entrée, 0,50 $ en sortie, 0,01 $ en lecture de cache. Sonnet 5.5 : 2 $ en entrée, 10 $ en sortie, 2,50 $ en écriture de cache, 0,10 $ en lecture de cache.

| Étape | Volume quotidien maximal | Coût par jour |
|---|---|---|
| Tri (Haiku) | 2 appels, ~9 200 tokens entrée, ~1 000 sortie | ~0,0014 $ |
| Rédaction (Sonnet) | 7 appels, ~18 200 tokens entrée + ligne éditoriale en cache, ~11 250 sortie | ~0,155 $ |
| **Total** | **~40 000 tokens** | **~0,16 $, soit ~5 $ par mois** |

Ces chiffres supposent les plafonds atteints chaque jour ; en pratique, les week-ends sont plus légers. À titre de comparaison, envoyer au modèle chaque nouvel article complet (environ 250 par jour) représenterait de l'ordre de 600 000 tokens quotidiens : la chaîne de filtres réduit le volume d'environ un facteur 10 à 15.

Les prix sont dans la variable `PRICES` ; le suivi des coûts de l'admin se base dessus. Les mettre à jour si Anthropic change ses tarifs.

## Intégrité éditoriale (« ne jamais inventer »)

- Les **liens** (article, contenu social) viennent du flux, jamais du modèle. Le lien social est le premier lien TikTok, Instagram, YouTube, X… présent dans le contenu source.
- Les **chiffres** : tout nombre écrit dans le résumé ou les résultats doit figurer dans le texte source (comparaison normalisée : « 1 000 », « 1,000 » et « 1000 » sont équivalents). Une phrase de résumé avec un chiffre introuvable est supprimée ; des résultats non vérifiables sont mis à vide. Une fiche trop amputée n'est pas publiée.
- Région, plateformes, secteur et mécanique sont pris dans des **listes fermées**.
- Le modèle peut **refuser** une fiche (`skip`) si le texte est insuffisant.
- Style maison appliqué par le code : aucun tiret cadratin.

## Droits d'auteur et conditions d'utilisation

- Seuls les **flux RSS publics** sont lus. Aucune page n'est scrappée, aucun paywall contourné.
- Aucun texte intégral n'est stocké : on garde le titre original, l'URL et une **synthèse originale en français** qui renvoie systématiquement vers la source.
- Les visuels des campagnes ne sont pas repris (couvertures générées). Les reprendre supposerait de vérifier les droits au cas par cas.
- Chaque source a un champ « vérifiée » : à cocher après lecture de ses conditions d'utilisation (voir `docs/SOURCES.md`).

## Base de données

| Table | Rôle |
|---|---|
| `sources` | Flux, région par défaut, poids qualité, état de santé (statut, erreurs consécutives, ETag) |
| `raw_items` | Chaque article vu une fois, avec l'étape où il s'est arrêté (traçabilité, déduplication) |
| `inspirations` | Fiches publiées, archive permanente. `score` et `score_detail` restent internes |
| `inspiration_sources` | Autres médias ayant couvert la même campagne |
| `inspirations_fts` | Index plein texte (accents ignorés) |
| `editions` | Brief et radar de chaque jour |
| `runs` | Journal des exécutions (statistiques par étape, erreurs) |
| `llm_calls` | Tokens et coût de chaque appel IA |
| `favorites` | Favoris par adresse e-mail |

## Résilience

- Une source en erreur n'arrête pas la collecte ; ses erreurs consécutives sont comptées et visibles dans l'admin.
- Une collecte déjà en cours bloque le lancement d'une seconde (20 minutes).
- Rattrapage automatique à 05:30 UTC si l'édition manque.
- L'édition est construite même après un échec partiel ; une édition vide n'écrase jamais une édition existante.
- L'interface affiche toujours la dernière édition disponible, avec un bandeau si elle n'est pas du jour.

## Sécurité

- Accès : Cloudflare Access (jeton vérifié dans le Worker) ou cookie JWT du hub. Aucune page, aucun fichier statique n'est servi sans authentification (`run_worker_first`).
- Administration réservée à `ADMIN_EMAILS`.
- Clés en secrets Wrangler uniquement. Rien de sensible côté navigateur.
- Requêtes d'écriture protégées contre le CSRF (en-tête `x-radar` obligatoire).
- En-têtes : CSP stricte, `nosniff`, `frame-ancestors` limité au hub.

## Limites connues

- Certains sites refusent les robots ou n'exposent qu'un résumé d'une ligne dans leur flux : leurs fiches seront plus rares ou plus pauvres. C'est le prix du respect des conditions d'utilisation.
- La couverture Japon, Corée, Chine et Afrique dépend des sources activées : plusieurs candidats sont listés mais restent à vérifier.
- Les synthèses sont rédigées par IA : elles sont contrôlées automatiquement mais il faut toujours relire la source avant de citer un chiffre en reco client.
