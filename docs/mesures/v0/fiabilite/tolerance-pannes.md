# Tolérance aux pannes des services externes — v0

> Mesure de L (Ala Eddine Guidara), 07/12/2026. Ligne du contrat qualité : *Tolérance aux pannes — services externes dont la coupure ne provoque ni plantage ni erreur 500* (`docs/contrat-qualite.md`, §1).

## 1. Résultat en bref

**v0 : 1/5.** Seule la coupure de Gemini est tolérée. Les 4 autres coupures provoquent une erreur 500, parfois après plusieurs minutes d'attente.

| Service coupé | Route testée | Réponse | Durée | API vivante | Toléré ? |
|---|---|---|---|---|---|
| **Firebase** | `GET /treatment-plans` | **500** | **290 s** (aucune réponse avant 90 s) | oui | ❌ |
| **Cloudinary** | `POST /analyze` | **500** | 0,05 s | oui | ❌ |
| **Sentinel Hub** | `GET /groves/{id}/ndvi-timeseries` | **500** | **66 s** | oui | ❌ |
| **OpenWeather** | `GET /weather` | **500** | 0,02 s | oui | ❌ |
| **Gemini** | `POST /smart-recommendation` | 200 (recommandation locale) | 0,8 s | oui | ✅ |
| | `POST /treatment-plans/ai-generate` | 200 (plan local) | 1,0 s | oui | ✅ |

Seuil v1 du contrat : **5/5**.

L'API ne s'arrête jamais (« API vivante : oui » partout) : le défaut n'est pas le plantage, c'est la **propagation de la panne** à l'utilisateur, sous forme d'erreur 500, et pour deux services, une **attente de plus d'une minute**.

## 2. Ce que montrent les résultats

1. **Cloudinary bloque le diagnostic.** `POST /analyze` envoie la photo à Cloudinary **avant** de lancer le modèle, qui est pourtant local. Si Cloudinary est en panne, l'agriculteur n'obtient pas son diagnostic, alors que l'API aurait tout pour le calculer.
2. **Attentes très longues.** Sans Firebase, la requête reste bloquée **4 min 50 s** : la bibliothèque Firestore réessaie jusqu'à son délai de 300 s (journal : `Timeout of 300.0s exceeded … 503 failed to connect`). Sans Sentinel Hub, l'attente est de 66 s (nouvelles tentatives de `sentinelhub`). Avec le délai de 90 s du protocole, la coupure de Firebase n'avait donné **aucune réponse** ; elle a été relancée avec un délai de 300 s pour connaître sa durée réelle (ligne `firebase-300s` des résultats).
3. **Gemini est le seul service avec un plan de secours** (`generate_local_recommendation`, `LOCAL_RECOMMENDATIONS`) : la panne est absorbée et l'utilisateur reçoit une recommandation locale.
4. **Les erreurs 500 divulguent des détails internes.** Les réponses contiennent le message technique complet (`detail=str(e)`) : noms d'hôtes, URL internes, et pour OpenWeather **la clé d'API elle-même** (`…&appid=<clé>&units=metric`). La clé est masquée (`***`) dans les fichiers de ce dossier, mais v0 l'envoie en clair au client. Ce point relève aussi de la **Sécurité** (section de M).

## 3. Protocole

Fixé **avant** la mesure, et automatisé par `infra/mesure-v0/tolerance-pannes.sh`.

- **API mesurée :** l'image `oliveguard-backend:naif-v0` (code du tag `v0-baseline`, `docs/mesures/v0/conteneurs/image-naive.md`), lancée avec les secrets du clone de mesure local (`--env-file`, clé Firebase montée en lecture seule).
- **Coupure d'un service :** ses noms d'hôte sont redirigés vers `127.0.0.1` dans le conteneur (`docker run --add-host <hôte>:127.0.0.1`), où rien n'écoute : la connexion est refusée, comme lors d'une panne franche. Les 4 autres services restent joignables. Le code de v0 n'est pas modifié.

  | Service | Hôtes coupés |
  |---|---|
  | Firebase | `firestore.googleapis.com`, `oauth2.googleapis.com` |
  | Cloudinary | `api.cloudinary.com` |
  | Sentinel Hub | `sh.dataspace.copernicus.eu`, `identity.dataspace.copernicus.eu` |
  | OpenWeather | `api.openweathermap.org` |
  | Gemini | `generativelanguage.googleapis.com` |

- **Routes :** une route par service (deux pour Gemini), qui appelle ce service. L'authentification est désactivée par défaut en v0 (`API_REQUIRE_AUTH=false`) : aucun jeton n'est nécessaire.
- **Critère :** un service est toléré si **toutes** ses routes répondent **sans code 500** et si l'API reste vivante. Une réponse 200 en mode dégradé ou un 503 comptent comme tolérés.
- **Référence :** une exécution sans coupure appelle toutes les routes (lignes `reference`).
- **Données de test :** une parcelle fictive (`mesure-l-parcelle`, contour d’environ 3 ha près de Sfax) créée dans le Firestore du projet de mesure par `infra/mesure-v0/tolerance-pannes-donnees.py creer`, puis supprimée avec tout ce que les routes ont créé (`… supprimer` : parcelle, analyse, alerte, image Cloudinary).
- **Image de test :** un carré vert de 224 × 224 pixels, généré par le script (aucune vraie photo).
- **Secrets :** toute valeur du `.env` est remplacée par `***` dans les réponses et journaux enregistrés ; vérifié sur `tolerance-pannes-resultats.tsv` (0 valeur du `.env` présente).

## 4. Exécution de référence (aucune coupure)

| Route | Réponse | Remarque |
|---|---|---|
| `GET /treatment-plans` | 200 | Firestore répond |
| `POST /analyze` | 200 (5,1 s) | diagnostic calculé, image envoyée à Cloudinary |
| `GET /groves/{id}/ndvi-timeseries` | **500** | `invalid_client` : les identifiants Sentinel Hub de l'équipe ne sont plus valides |
| `GET /weather` | 200 | météo réelle |
| `POST /smart-recommendation` | 200 | **déjà en mode secours** : v0 appelle le modèle `gemini-2.0-flash`, qui n'existe plus (`404 NOT_FOUND`, journal) |
| `POST /treatment-plans/ai-generate` | 200 | idem, plan local |

Deux services ne fonctionnaient donc pas **même sans coupure**. Cela ne change pas les verdicts — ils portent sur le comportement de l'API quand le service est indisponible, et la coupure a été vérifiée dans les journaux (`Connection refused` pour Gemini, `ConnectionError` vers `identity.dataspace.copernicus.eu` pour Sentinel Hub) — mais ce sont deux défauts de v0 en soi.

## 5. Limites

- **Un seul type de panne :** la connexion refusée (panne franche). Un service lent ou qui ne répond plus (paquets perdus) n'est pas mesuré ; les attentes seraient au moins aussi longues.
- **Une route par service** (deux pour Gemini) : d'autres routes utilisent les mêmes services (49 routes au total). Le résultat est un minimum : une route qui échoue suffit à rater le critère.
- **Firebase :** le projet de mesure est le projet personnel de L, sans les index de l'équipe (`GET /alerts` échoue pour cette raison, route écartée). Les routes retenues n'ont pas besoin d'index.
- **Durées :** une exécution par cas ; les durées longues (290 s, 66 s) viennent des délais des bibliothèques et ne dépendent pas du réseau.

## 6. Comment refaire la mesure (v0 ou v1)

```bash
# 1. données de test (dans l'image, avec les secrets du poste)
docker run --rm --env-file server/.env -v "$PWD/server/adminsdk.json:/app/adminsdk.json:ro" \
  -v "$PWD/infra/mesure-v0:/mesure:ro" oliveguard-backend:naif-v0 python /mesure/tolerance-pannes-donnees.py creer
# 2. mesure (6 exécutions, ~5 min ; CAS=firebase MAX_TIME=300 pour la durée réelle de Firebase)
infra/mesure-v0/tolerance-pannes.sh oliveguard-backend:naif-v0 server/.env server/adminsdk.json /tmp/tp
# 3. nettoyage
docker run --rm … python /mesure/tolerance-pannes-donnees.py supprimer
```

En v1, la même mesure se lance sur l'image v1. Depuis PA-33 (#74), l'API exige une connexion : sans jeton, chaque route répond 401, et la mesure ne dirait rien de la tolérance. Le script crée donc un jeton de l'utilisateur de mesure `mesure-l` avant chaque cas, et l'envoie à chaque appel :

```bash
# clé d'API web du projet (valeur de VITE_FIREBASE_API_KEY), dans la session seulement
read -rs FIREBASE_WEB_API_KEY; export FIREBASE_WEB_API_KEY
infra/mesure-v0/tolerance-pannes.sh <image v1> server/.env server/adminsdk.json /tmp/tp-v1
# le nettoyage (… supprimer) efface aussi le compte Auth « mesure-l »
```

- Le jeton est créé **avant** le lancement de l'API, donc avant toute coupure : il ne dépend pas du service coupé.
- Il reste dans un fichier temporaire lisible par l'utilisateur seul, supprimé à la fin. Il n'apparaît ni dans la ligne de commande de `curl`, ni dans les résultats (il est masqué comme les valeurs du `.env`).
- Sans `FIREBASE_WEB_API_KEY`, aucun jeton n'est envoyé : c'est le protocole v0, inchangé.
- **Écart avec v0 :** l'API v1 vérifie le jeton à chaque appel, ce qui demande les certificats publics de Google (`www.googleapis.com`). Cet hôte n'est pas dans la liste des hôtes coupés pour Firebase (`firestore.googleapis.com`, `oauth2.googleapis.com`) : la liste reste celle de v0.

Le mode `EXTERNAL_APIS=mock` (à créer, avec K) permettra en plus de jouer la mesure en CI sans services réels.

## 7. Fichiers

- `tolerance-pannes-resultats.tsv` : les 13 appels (cas, service coupé, route, code, durée, API vivante, extrait masqué de la réponse).
- `infra/mesure-v0/tolerance-pannes.sh` : script de mesure.
- `infra/mesure-v0/tolerance-pannes-donnees.py` : création et suppression des données de test.
