-- Sources initiales.
-- active = 1 : flux vérifié le 8 décembre 2026 (flux valide, articles de décembre 2026).
-- active = 0 : candidat à vérifier (URL de flux supposée, ou site ayant refusé la lecture automatique).
-- Avant d'activer une source : vérifier le flux (bouton « tester » de l'admin) et ses conditions d'utilisation.

INSERT INTO sources (name, feed_url, site_url, region, lang, weight, active, verified_at, notes) VALUES
-- Vérifiées
('Adweek',               'https://www.adweek.com/feed/',                 'https://www.adweek.com',            'Amérique du Nord', 'en', 1.2, 1, '2026-12-08', 'description seule'),
('Social Media Today',   'https://www.socialmediatoday.com/feeds/news/', 'https://www.socialmediatoday.com',  'Monde',            'en', 0.9, 1, '2026-12-08', 'beaucoup de nouveautés plateformes : le tri les écarte si aucune marque'),
('Marketing Dive',       'https://www.marketingdive.com/feeds/news/',    'https://www.marketingdive.com',     'Amérique du Nord', 'en', 1.1, 1, '2026-12-08', NULL),
('Digiday',              'https://digiday.com/feed/',                    'https://digiday.com',               'Amérique du Nord', 'en', 0.9, 1, '2026-12-08', 'orienté business média'),
('Campaign Middle East', 'https://campaignme.com/feed/',                 'https://campaignme.com',            'Moyen-Orient',     'en', 1.2, 1, '2026-12-08', NULL),
('Merca2.0',             'https://www.merca20.com/feed/',                'https://www.merca20.com',           'Amérique latine',  'es', 1.0, 1, '2026-12-08', 'flux volumineux et généraliste : le préfiltre fait l''essentiel'),
('L''ADN',               'https://www.ladn.eu/feed/',                    'https://www.ladn.eu',               'France',           'fr', 1.0, 1, '2026-12-08', NULL),
('Les Gens d''Internet', 'https://gensdinternet.fr/feed/',               'https://gensdinternet.fr',          'France',           'fr', 1.1, 1, '2026-12-08', 'contenu complet dans le flux'),
('Mediaweek',            'https://www.mediaweek.com.au/feed/',           'https://www.mediaweek.com.au',      'Océanie',          'en', 1.0, 1, '2026-12-08', NULL),
('Mumbrella',            'https://mumbrella.com.au/feed',                'https://mumbrella.com.au',          'Océanie',          'en', 1.0, 1, '2026-12-08', NULL),
('B&T',                  'https://www.bandt.com.au/feed/',               'https://www.bandt.com.au',          'Océanie',          'en', 0.9, 1, '2026-12-08', NULL),
-- Candidats à vérifier
('Marketech APAC',       'https://marketech-apac.com/feed/',             'https://marketech-apac.com',        'Asie du Sud-Est',  'en', 1.2, 0, NULL, 'flux lu mais copie datée de juin 2026 : revérifier la fraîcheur'),
('The Drum',             'https://www.thedrum.com/feeds/all.rss',        'https://www.thedrum.com',           'Europe',           'en', 1.3, 0, NULL, 'URL refusée lors du test : trouver le flux officiel'),
('Social Samosa',        'https://www.socialsamosa.com/feed/',           'https://www.socialsamosa.com',      'Inde',             'en', 1.2, 0, NULL, 'URL refusée lors du test'),
('Creative Review',      'https://www.creativereview.co.uk/feed/',       'https://www.creativereview.co.uk',  'Europe',           'en', 1.2, 0, NULL, 'URL refusée lors du test'),
('Famous Campaigns',     'https://www.famouscampaigns.com/feed/',        'https://www.famouscampaigns.com',   'Monde',            'en', 1.2, 0, NULL, 'URL refusée lors du test'),
('Mercado Negro',        'https://www.mercadonegro.pe/feed/',            'https://www.mercadonegro.pe',       'Amérique latine',  'es', 1.1, 0, NULL, 'URL refusée lors du test'),
('Jing Daily',           'https://jingdaily.com/feed/',                  'https://jingdaily.com',             'Chine',            'en', 1.1, 0, NULL, 'URL refusée lors du test'),
('J''ai un pote dans la com', 'https://www.jaiunpotedanslacom.com/feed', 'https://www.jaiunpotedanslacom.com', 'France',           'fr', 1.2, 0, NULL, 'robots.txt illisible lors du test'),
('Hello Partner (ex-Talking Influence)', 'https://hellopartner.com/rss/', 'https://hellopartner.com',          'Europe',           'en', 1.1, 0, NULL, 'talkinginfluence.com/feed redirige ici'),
('Campaign UK',          'https://www.campaignlive.co.uk/rss/news',      'https://www.campaignlive.co.uk',    'Europe',           'en', 1.3, 0, NULL, 'URL supposée'),
('Campaign Asia',        'https://www.campaignasia.com/rss',             'https://www.campaignasia.com',      'Asie du Sud-Est',  'en', 1.3, 0, NULL, 'URL supposée'),
('Marketing-Interactive','https://www.marketing-interactive.com/rss',    'https://www.marketing-interactive.com', 'Asie du Sud-Est', 'en', 1.2, 0, NULL, 'URL supposée'),
('exchange4media',       'https://www.exchange4media.com/rss',           'https://www.exchange4media.com',    'Inde',             'en', 1.0, 0, NULL, 'URL supposée'),
('CB News',              'https://www.cbnews.fr/rss.xml',                'https://www.cbnews.fr',             'France',           'fr', 1.1, 0, NULL, 'URL supposée'),
('AdverTimes',           'https://www.advertimes.com/feed/',             'https://www.advertimes.com',        'Japon',            'ja', 1.1, 0, NULL, 'URL supposée, contenus en japonais'),
('Bizcommunity Marketing','https://www.bizcommunity.com/rss/196/11.html','https://www.bizcommunity.com',      'Afrique',          'en', 1.0, 0, NULL, 'URL supposée');
