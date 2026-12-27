# Tolérance aux pannes des services externes — v1

> Mesure de L (Ala Eddine Guidara), 26/12/2026. Ligne du contrat qualité : *Tolérance aux pannes — services externes dont la coupure ne provoque ni plantage ni erreur 500*. v0 : **1/5**, seuil v1 : **5/5** (`docs/contrat-qualite.md`, § 1). Mesure v0 : `docs/mesures/v0/fiabilite/tolerance-pannes.md`. Plan d'action : PA-14.

## 1. Résultat en bref

**v1 : 5/5.** Aucune coupure ne provoque d'erreur 500, et l'API reste vivante dans tous les cas.

| Service coupé | Route testée | v0 | **v1** | API vivante | Toléré ? |
|---|---|---|---|---|---|
| **Firebase** | `GET /treatment-plans` | 500 après 290 s | **503 en 10,2 s** | oui | ✅ |
| **Cloudinary** | `POST /analyze` | 500 en 0,05 s, pas de diagnostic | **200 en 6,5 s, diagnostic rendu sans image** (`"imageUrl": null`) | oui | ✅ |
| **Sentinel Hub** | `GET /groves/{id}/ndvi-timeseries` | 500 après 66 s | **503 en 3,0 s** | oui | ✅ |
| **OpenWeather** | `GET /weather` | 500 en 0,02 s, clé d'API dans la réponse | **503 en 0,14 s**, message neutre | oui | ✅ |
| **Gemini** | `POST /smart-recommendation` | 200 (recommandation locale) en 0,8 s | **200** (recommandation locale) en 0,8 s | oui | ✅ |
| | `POST /treatment-plans/ai-generate` | 200 (plan local) en 1,0 s | **200** (plan local) en 2,8 s | oui | ✅ |

Les 503 renvoient un message neutre, sans détail interne :
- « Base de données indisponible. Réessayez plus tard. » ;
- « Service satellite indisponible. Réessayez plus tard. » ;
- « Service météo indisponible. Réessayez plus tard. »

## 2. Preuve que chaque coupure a bien eu lieu

Les journaux de l'API sont dans `brut/<cas>-journal.txt`. Ils ne sont pas versionnés : ce sont des fichiers locaux, déjà masqués, et le tableau en reprend les lignes utiles.

| Cas | Ligne du journal |
|---|---|
| firebase | `RetryError: Timeout of 10.0s exceeded … Connection refused`, puis `Firebase unreachable` |
| cloudinary | `WARNING … Cloudinary upload failed; diagnosis returned without image` |
| sentinel | `DownloadFailedException` vers `identity.dataspace.copernicus.eu`. En référence, l'erreur est différente : `InvalidClientError` |
| openweather | `ConnectionError` vers `api.openweathermap.org` |
| gemini | `Connection refused` vers `generativelanguage.googleapis.com`, puis repli sur les règles locales |

Chaque ligne d'erreur porte l'identifiant de requête `[req=…]` du journal commun (PA-17).

## 3. Ce qui a changé depuis v0

| Service | Correction | PR |
|---|---|---|
| Firebase | Délai Firestore de 10 s (`FIRESTORE_TIMEOUT_SECONDS`) et réponse 503 neutre si la base est injoignable (`services/firestore_tolerance.py`). Mesure intermédiaire : `tolerance-firebase.md` | #56 |
| Cloudinary | Le modèle (local) passe **avant** l'envoi de l'image. Un échec d'envoi est journalisé et le diagnostic est rendu sans image, avec un délai de 10 s (`CLOUDINARY_TIMEOUT_SECONDS`) | #89 |
| Sentinel Hub | Délai de 20 s (`SENTINEL_HUB_TIMEOUT_SECONDS`), mode dégradé et 503 neutre | #43 |
| OpenWeather | Délai de 5 s (`OPENWEATHER_TIMEOUT_SECONDS`), 503 neutre, clé d'API retirée des erreurs | #44 |
| Tous | Plus de `detail=str(e)` : message neutre au client, détail dans le journal (PA-15, M) | #83 |

## 4. Protocole

Le protocole est **identique à v0** (§ 3 du document v0) : mêmes hôtes coupés, mêmes routes, même critère, même script `infra/mesure-v0/tolerance-pannes.sh`. Seules les différences sont listées ici.

- **Image mesurée :** `oliveguard-backend:v1-tp`, construite à partir du `Dockerfile` de `develop` au commit `642c47e` (après la fusion de #89).
- **Authentification :** depuis PA-33, l'API exige un jeton. Le script crée un jeton de l'utilisateur de mesure `mesure-l` avant chaque cas, c'est-à-dire avant toute coupure (§ 6 du document v0).
  - La clé d'API web du projet est saisie avec `read -rs` et n'est jamais écrite dans un fichier.
- **Projet Firebase de mesure :** `oliveguard-mesure-v0`, celui de la mesure v0. Deux réglages ont été faits dans la console le 26/12, sans lien avec le code :
  - **Authentication activée**, sinon l'erreur est `CONFIGURATION_NOT_FOUND` ;
  - **une application web ajoutée**, pour obtenir la clé d'API web du même projet, sinon l'erreur est `CREDENTIAL_MISMATCH`.
- **Données de test :** `tolerance-pannes-donnees.py creer` crée la parcelle, et `supprimer` l'efface ensuite avec tout ce que les routes ont créé. Le nettoyage du 26/12 a effacé :
  - le compte Auth ;
  - la parcelle et ses `vi_timeseries` ;
  - 2 analyses (référence et cas cloudinary) ;
  - 1 image Cloudinary ;
  - 2 alertes.
- **Secrets :** les valeurs du `.env` et le jeton sont remplacés par `***`. J'ai vérifié que ni `appid=<valeur>` ni `AIza` n'apparaissent dans les résultats et les journaux.

## 5. Exécution de référence (aucune coupure)

| Route | Réponse | Remarque |
|---|---|---|
| `GET /treatment-plans` | 200 (1,8 s) | Firestore répond |
| `POST /analyze` | 200 (5,8 s) | diagnostic calculé, image envoyée à Cloudinary |
| `GET /groves/{id}/ndvi-timeseries` | **503** (0,9 s) | `InvalidClientError` : les identifiants Sentinel Hub de l'équipe ne sont plus valides. C'était déjà le cas en v0, où la réponse était **500** |
| `GET /weather` | 200 (0,5 s) | météo réelle |
| `POST /smart-recommendation` | 200 (1,0 s) | **déjà en mode secours** : le modèle `gemini-2.0-flash` n'existe plus (404), comme en v0 |
| `POST /treatment-plans/ai-generate` | 200 (1,7 s) | idem, plan local |

Les deux défauts de la référence v0 sont toujours là (§ 6). Ils ne changent pas les verdicts : la coupure a été vérifiée dans les journaux (§ 2). Ils montrent aussi un progrès : un service mal configuré donne maintenant un 503 neutre, et non plus un 500 avec le message interne.

## 6. Limites

- **Sentinel Hub et Gemini ne fonctionnent pas même sans coupure.** Les identifiants Sentinel Hub sont invalides et le nom du modèle Gemini est obsolète. Pour ces deux services, la mesure montre donc que l'API **tolère la panne**, pas qu'elle rend le service quand il est disponible. Les corriger demande une modification du code ou des secrets : c'est hors du gel du 26/12, à faire après la remise.
- **Un seul type de panne : la connexion refusée.** Un service lent qui ne répond plus n'est pas mesuré par ce script. Les délais (10 s, 10 s, 20 s, 5 s) bornent l'attente dans ce cas aussi. Pour le blocage de l'API par un appel lent, voir `boucle-evenements.md`.
- **Une route par service** (deux pour Gemini), comme en v0 : c'est un minimum, pas une preuve pour les 49 routes.
- **Une exécution par cas.** La durée Firebase (10,2 s) correspond aux 3 essais de la mesure intermédiaire (10,0 s, 10,0 s, 9,1 s).
- **Image sans image :** quand Cloudinary est en panne, l'analyse est enregistrée avec `imageUrl` à `null`. L'historique de l'interface (`History.tsx`) affiche alors une image cassée : c'est une limite d'affichage, notée dans `boucle-evenements.md`.

## 7. Corrections des outils de mesure pendant cette mesure

Ces deux corrections ne touchent que les outils de mesure, pas l'application.

1. **`infra/mesure-v0/tolerance-pannes.sh`** : le fichier d'en-tête du jeton était créé par `mktemp` sous `/tmp/...`. Sous Git Bash (Windows), ce chemin est invisible pour `curl` et `python`, qui sont des programmes Windows natifs. La première exécution du 26/12 a donc échoué (`curl: option -H: error`, `FileNotFoundError`) : ses résultats ont été écartés et la mesure a été refaite. Correction : chemin converti avec `cygpath -m` quand il existe. Le comportement sous Linux est inchangé.
2. **`infra/mesure-v0/tolerance-pannes-donnees.py`** : `supprimer` plantait sur l'analyse créée pendant la coupure Cloudinary. Son `imageUrl` vaut `null`, et `.get("imageUrl", "")` renvoie alors `None` (`TypeError`). C'est la conséquence directe du nouveau comportement de #89. Correction : `.get("imageUrl") or ""`. La relance a terminé le nettoyage.

## 8. Fichiers

- `tolerance-pannes-resultats.tsv` : les 12 appels (cas, service coupé, route, code, durée, API vivante, extrait masqué de la réponse).
- `infra/mesure-v0/tolerance-pannes.sh` : le script de mesure.
- `infra/mesure-v0/tolerance-pannes-donnees.py` : création et suppression des données de test.

Commande utilisée (Git Bash, depuis la racine du dépôt) :
```bash
read -rs FIREBASE_WEB_API_KEY; export FIREBASE_WEB_API_KEY
infra/mesure-v0/tolerance-pannes.sh oliveguard-backend:v1-tp <chemin>/server/.env <chemin>/server/adminsdk.json <dossier de sortie>
```
