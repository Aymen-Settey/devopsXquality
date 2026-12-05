# Contrat qualité — OliveGuard

> Modèle de référence : **ISO/IEC 25010:2023**.
> Chaque ligne donne une mesure reproductible, l'outil qui la produit, la valeur v0 (tag `v0-baseline`) et le seuil visé en v1.
> **Règle de l'équipe : v0 doit rater chaque seuil.** Un seuil que v0 respecte déjà ne prouve rien.
> Les valeurs v0 et v1 sont mesurées avec le même outil, à la même version (`scripts/mesurer.sh`).
> Toute modification d'un seuil passe par un commit qui la justifie.

Chaque membre rédige la section de sa caractéristique. A assemble et vérifie la cohérence de l'ensemble.

## 1. Fiabilité — L (Ala Eddine Guidara)

Pourquoi cette caractéristique : l'utilisateur s'appuie sur le diagnostic pour traiter ses arbres. Or l'API dépend de cinq services externes, et n'a ni contrôle de santé ni journalisation structurée (`docs/fiche-de-cadrage.md`).

Sous-caractéristiques de la Fiabilité dans ISO/IEC 25010:2023 : absence de défaillance, disponibilité, tolérance aux pannes, récupérabilité.

| Sous-caractéristique | Mesure | Outil / commande | v0 | Seuil v1 |
|---|---|---|---|---|
| Absence de défaillance | Note de fiabilité SonarQube | SonarQube local 26.11 (`infra/analyse/compose.sonarqube.yaml`), `scripts/mesurer.sh … sonar` | **C** (16 bugs) — `docs/mesures/v0/sonar/mesures.txt` | **A** (0 bug) |
| Disponibilité | Endpoint de santé et smoke test après démarrage | `curl -f http://localhost:8000/health` dans le job CI `conteneurs-smoke` et dans `scripts/deploy.sh` | **0** endpoint ; **0 %** des démarrages vérifiés | `/health` répond 200 ; **100 %** des démarrages vérifiés |
| Disponibilité | Services « healthy » au démarrage | `docker compose up -d --wait` | **0/3** (aucun conteneur, aucun healthcheck) | **3/3** healthy |
| Tolérance aux pannes | Services externes (Firebase, Cloudinary, Sentinel Hub, OpenWeather, Gemini) dont la coupure ne provoque ni plantage ni erreur 500 | tests en mode `EXTERNAL_APIS=mock` (avec K) | à mesurer | **5/5** |
| Récupérabilité | Temps de retour à l'état sain après un déploiement en échec | `scripts/deploy.sh` (rollback), chronométré | aucun mécanisme de retour arrière | **≤ 2 min** |
| Récupérabilité / analysabilité | Appels `print()` dans le code serveur ; modules utilisant `logging` | `git grep -c "print(" v0-baseline -- 'server/*.py'` ; `git grep -l "import logging" v0-baseline -- 'server/*.py'` | **75** `print()` ; **0** module `logging` | **0** `print()` ; journalisation par `logging` (fichiers partagés avec K) |
| *Indicateur DevOps hors ISO* | Étapes manuelles et durée pour démarrer l'application | protocole de `docs/mesures/v0/conteneurs/demarrage-manuel.md` | **16 étapes** ; **1 h 29 min** (52 min de temps actif) | **≤ 3 étapes** (clone, `.env`, `docker compose up`) |
| *Indicateur DevOps hors ISO* | Taille de l'image Docker du backend | `docker image ls` | à mesurer (image naïve mono-stage) | **↓ ≥ 40 %** par rapport à l'image naïve |

Notes :

- **Ligne écartée : les « appels HTTP sans timeout ».** Les 7 appels HTTP directs du backend v0 (météo, notifications Expo) ont déjà un `timeout=` (`git grep -n "timeout=" v0-baseline -- 'server/*.py'`). v0 respecte donc ce seuil, et la ligne ne prouverait rien.
- **Origine des 16 bugs Sonar, à confirmer.** La règle `typescript:S6853` (libellés de formulaires : `Login.tsx`, `Signup.tsx`, `Settings.tsx`) apparaît exactement 16 fois (`docs/mesures/v0/sonar/problemes-facettes.json`). Si cela se confirme, les bugs viennent du frontend, et le responsable de leur correction reste à désigner.
- **Valeurs « à mesurer ».** Elles seront complétées avant la mi-parcours (image naïve), puis avec les tests d'intégration de K (tolérance aux pannes).

## 2. Maintenabilité backend — K (Khouloud Hammadi)

*À compléter par K.*

## 3. Sécurité et maintenabilité frontend — M (Malek Fitouri)

*À compléter par M.*

## 4. Accessibilité, performance web et qualité à l'usage — A (Aymen Settey)

*À compléter par A.*
