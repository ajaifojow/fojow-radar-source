# fojow. radar

**Le meilleur de la créativité mondiale, chaque jour.**
Veille créative interne de fojow. (influence et social media). Chaque matin avant 8h (heure de Paris), le radar lit les flux RSS de médias marketing du monde entier, écarte ce qui n'est pas une vraie campagne, rédige des fiches en français et publie un brief de 5 idées plus le radar du jour. Tout est archivé et consultable.

Application autonome sur Cloudflare (Workers, D1, Cron Triggers, Queues), déployable sans toucher au hub.

---

## 1. Avant de commencer

| Élément | Qui | Remarque |
|---|---|---|
| Compte Cloudflare fojow. avec l'offre **Workers Paid (5 $/mois)** | Jessy | Indispensable : l'offre gratuite limite chaque exécution à 10 ms de CPU et 50 sous-requêtes, insuffisant pour lire 30 flux. |
| Node.js 20 ou plus | Jessy | Pour `wrangler`. |
| Clé API Anthropic | Ajai ou Jessy | console.anthropic.com. Mettre aussi un plafond de dépense côté Anthropic. |
| Cloudflare Zero Trust (Access) | Jessy | Pour réserver l'accès aux adresses fojow. Voir section 4. |
| Liste des administrateurs | Ajai | Secret `ADMIN_EMAILS`, demandé au déploiement. |

## 2. Déploiement

### Voie A : sans terminal (recommandée pour un premier déploiement)

1. Mettre ce dossier dans un dépôt GitHub **public** (glisser-déposer des fichiers sur github.com). Aucun secret n'est dans le code.
2. Ouvrir dans le navigateur : `https://deploy.workers.cloudflare.com/?url=https://github.com/<compte>/<dépôt>`
3. Sur la page de Cloudflare : garder les noms proposés (base `fojow-radar`, file `fojow-radar-runs`), vérifier que la commande de déploiement est `npm run deploy`, saisir `ANTHROPIC_API_KEY` et `ADMIN_EMAILS`, puis **Create and deploy**.
   Cloudflare copie le dépôt dans le compte GitHub, crée la base et la file d'attente, applique les migrations (tables, sources, contenu de démonstration) et déploie.
4. Protéger l'accès : section 4.

Le tutoriel illustré pas à pas (présentation « héberger fojow. radar ») suit exactement cette voie.

### Voie B : ligne de commande

```bash
npm install
npx wrangler login
npx wrangler queues create fojow-radar-runs
npx wrangler secret put ANTHROPIC_API_KEY
npx wrangler secret put ADMIN_EMAILS        # ex. ajai@fojow.fr,jessy@fojow.fr
npm run deploy                              # crée la base si besoin, applique les migrations, déploie
```

Dans les deux cas, l'application répond sur `https://fojow-radar-source.<sous-domaine>.workers.dev`. Tant que la section 4 n'est pas faite, elle renvoie « Accès réservé » : c'est voulu.

Premier test : ouvrir `/admin`, cliquer **lancer une collecte**, attendre deux ou trois minutes, recharger. Le journal montre chaque étape (articles vus, préfiltrés, triés, publiés) et le coût.

Pour ne pas charger les 22 campagnes de démonstration, supprimer `migrations/0003_demo.sql` avant le premier déploiement.

## 3. Ce qui tourne tout seul

| Quand (UTC) | Heure de Paris | Action |
|---|---|---|
| `0 4 * * *` | 5h en hiver, 6h en été | Collecte et publication de l'édition |
| `30 5 * * *` | 6h30 / 7h30 | Rattrapage, uniquement si l'édition du jour manque |
| `0 3 * * SUN` | dimanche nuit | Contrôle des liens sources de l'archive (150 par semaine) |

Si une collecte échoue, la plateforme reste consultable : l'interface affiche la dernière édition avec un bandeau. Aucune intervention humaine quotidienne n'est nécessaire.

## 4. Accès et intégration au hub

Je n'ai pas eu accès au code ni à la configuration du hub. Trois cas, selon ce que Jessy utilise aujourd'hui :

**A. Cloudflare Access (recommandé).** Dans Cloudflare : *Workers & Pages* > Worker `fojow-radar-source` > *Settings* > *Domains & Routes* > ligne `workers.dev` > **Enable Cloudflare Access**. Choisir une règle (par exemple les e-mails se terminant par `@fojow.fr`). La fenêtre affiche deux valeurs à ajouter dans *Settings* > *Variables and Secrets* :
- `TEAM_DOMAIN` (de la forme `https://xxx.cloudflareaccess.com`)
- `POLICY_AUD` (longue suite de chiffres et de lettres)

Ces variables sont conservées aux déploiements suivants (`keep_vars = true`). Le Worker vérifie lui-même la signature du jeton Access : même si quelqu'un contournait Access, il serait refusé. Si le hub est déjà derrière Access dans la même équipe, les collaborateurs connectés au hub entrent dans le radar sans se reconnecter.

**B. Le hub a sa propre connexion (cookie ou JWT maison).** Passer `AUTH_MODE = "shared-jwt"` : le radar lit un cookie JWT signé en HS256 contenant un champ `email`. Il faut que le hub pose ce cookie sur le domaine commun (`fojow.workers.dev`, à confirmer selon la façon dont le hub gère ses cookies), puis :
```bash
npx wrangler secret put HUB_JWT_SECRET   # même secret que le hub
```
et renseigner `HUB_COOKIE_NAME`. C'est la seule option qui demande une petite modification côté hub.

**C. Le hub n'a pas d'authentification.** Mettre en place Access (cas A) pour le radar au minimum, et idéalement pour le hub aussi.

**Afficher le radar dans le hub.** Le plus simple : une tuile dans le hub qui pointe vers l'URL du radar. Aucune autre modification du hub. Une intégration en iframe est possible (`HUB_ORIGIN` autorise déjà le hub à l'afficher), mais les cookies d'Access dans une iframe sont parfois bloqués par les navigateurs : à tester avant de choisir cette voie.

## 5. Coûts mensuels estimés

| Poste | Estimation |
|---|---|
| Cloudflare Workers Paid (inclut D1, Cron, Queues aux volumes du radar) | 5 $ |
| Claude, tri des titres (Haiku 5.5), 60 articles max par jour | moins de 0,10 $ |
| Claude, rédaction des fiches (Sonnet 5.5), 15 fiches max par jour | 2,5 à 3 $ |
| **Total** | **environ 8 $ par mois** |

Garde-fou : `MONTHLY_BUDGET_USD = 10`. Au-delà, l'IA s'arrête jusqu'au mois suivant et le radar continue d'afficher l'archive. Pour diviser le coût IA par environ 20, passer `MODEL_WRITE = "claude-haiku-5-5"` (fiches un peu moins fines). Détail du calcul dans `docs/ARCHITECTURE.md`.

## 6. Développement local et tests

```bash
# créer un fichier .dev.vars (jamais commité) contenant :
#   ANTHROPIC_API_KEY=sk-ant-...
#   ENVIRONMENT=dev
#   AUTH_MODE=dev
#   DEV_USER_EMAIL=toi@fojow.fr
#   ADMIN_EMAILS=toi@fojow.fr
npm run db:migrate:local
npx wrangler dev --test-scheduled
# déclencher la collecte : http://localhost:8787/__scheduled?cron=0+4+*+*+*

npm test          # 18 tests : déduplication, préfiltre, anti-invention, lecture RSS/Atom, sélection du brief
npm run typecheck
```

`ANTHROPIC_BASE_URL` (optionnel) permet de passer par Cloudflare AI Gateway pour journaliser et plafonner les appels.

## 7. Structure

```
src/index.ts       routes HTTP, tâches planifiées, file d'attente
src/pipeline.ts    collecte → préfiltre → tri IA → rédaction IA → publication → édition
src/collect.ts     lecture des flux (requêtes conditionnelles), contrôle des liens
src/rss.ts         lecture RSS 2.0 / Atom
src/text.ts        déduplication, préfiltre, garde-fous anti-invention
src/editorial.ts   validation des fiches, score interne, sélection du brief et du radar
src/prompts.ts     ligne éditoriale envoyée au modèle
src/llm.ts         appels Claude, cache de prompt, suivi des coûts, budget
src/auth.ts        Cloudflare Access ou cookie du hub
src/api.ts         API de l'interface et de l'administration
public/            interface collaborateurs (index.html) et administration (admin.html)
migrations/        schéma, sources initiales, contenu de démonstration
docs/              architecture, administration et maintenance, sources
```
