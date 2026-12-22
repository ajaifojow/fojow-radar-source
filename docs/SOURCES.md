# Sources

Vérification réalisée le 8 décembre 2026 : lecture du flux, présence d'articles de décembre 2026, présence d'un texte (description ou contenu complet). Les conditions d'utilisation de chaque site restent à relire par un humain avant de cocher « vérifiée » dans l'admin.

## Actives au déploiement (flux valides)

| Source | Région | Flux | Texte disponible |
|---|---|---|---|
| Adweek | Amérique du Nord | adweek.com/feed/ | description |
| Social Media Today | Monde | socialmediatoday.com/feeds/news/ | description courte |
| Marketing Dive | Amérique du Nord | marketingdive.com/feeds/news/ | description |
| Digiday | Amérique du Nord | digiday.com/feed/ | description et contenu |
| Campaign Middle East | Moyen-Orient | campaignme.com/feed/ | extrait |
| Merca2.0 | Amérique latine | merca20.com/feed/ | description et contenu (flux très généraliste) |
| L'ADN | France | ladn.eu/feed/ | description |
| Les Gens d'Internet | France | gensdinternet.fr/feed/ | contenu complet |
| Mediaweek | Océanie | mediaweek.com.au/feed/ | description et contenu |
| Mumbrella | Océanie | mumbrella.com.au/feed | extrait tronqué |
| B&T | Océanie | bandt.com.au/feed/ | description |

## Candidats à vérifier (inactifs)

| Source | Région | Situation au test |
|---|---|---|
| Marketech APAC | Asie du Sud-Est | Flux lu mais copie ancienne : revérifier |
| The Drum | Europe | URL testée refusée : chercher le flux officiel |
| Social Samosa | Inde | URL testée refusée |
| Creative Review | Europe | URL testée refusée |
| Famous Campaigns | Monde | URL testée refusée |
| Mercado Negro | Amérique latine | URL testée refusée |
| Jing Daily | Chine | URL testée refusée |
| J'ai un pote dans la com | France | robots.txt illisible au test |
| Hello Partner (ex-Talking Influence) | Europe | talkinginfluence.com/feed redirige vers hellopartner.com/rss |
| Campaign UK, Campaign Asia, Marketing-Interactive, exchange4media, CB News, AdverTimes, Bizcommunity | divers | URL de flux supposée, non testée |

Un refus lors du test peut venir de l'outil de vérification et non du site : le bouton « tester » de l'admin, exécuté depuis Cloudflare, fait foi.

## À ajouter ensuite

La brief initiale cite aussi Ad Age, Ads of the World, LBB, Contagious, Cannes Lions, D&AD, Effie, Marketing Brew, Influencer Marketing Hub, CreatorIQ, Stratégies, afaqs!, ArabAd. Plusieurs n'ont pas de flux public ou sont payants : ne pas les intégrer sans flux officiel ni accord. Pour mieux couvrir Japon, Corée, Chine et Afrique, prévoir une recherche de médias locaux spécialisés ; le modèle rédige en français quelle que soit la langue source.

## Règles

- Flux RSS ou Atom public uniquement. Pas de scraping de pages, pas de contournement de paywall ou de protection anti-robot.
- Une source qui répond 403 de façon durable est désactivée.
- Le poids (0,5 à 1,5) reflète la qualité éditoriale : les médias d'études de cas et de prix créatifs au-dessus de 1, les flux généralistes en dessous.
