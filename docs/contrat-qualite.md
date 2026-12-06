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

Pourquoi ces caractéristiques : OliveGuard manipule des comptes d'utilisateurs, des positions GPS de parcelles et des clés d'accès à cinq services cloud. Une clé exposée ou une dépendance vulnérable touche directement les données des agriculteurs (défaut D-01 de l'audit). Côté frontend, 12 fonctions dépassent une complexité de 15 et il n'existe aucun test : on ne peut pas modifier ce code sans risque.

Sous-caractéristiques de ISO/IEC 25010:2023 retenues :
- Sécurité : confidentialité, intégrité.
- Maintenabilité : modularité, analysabilité, testabilité.

| Sous-caractéristique | Mesure | Outil / commande | v0 | Seuil v1 |
|---|---|---|---|---|
| Confidentialité | Secrets détectés dans l'historique | Gitleaks v8.24.2 (`scripts/mesurer.sh … gitleaks`) | **4** (ancien dépôt) — `docs/mesures/v0/securite/gitleaks-resume.txt` | **0**, hors faux positifs déclarés dans `.gitleaksignore` |
| Intégrité | Dépendances npm de gravité HIGH et CRITICAL | `npm audit` | **19** (16 high, 3 critical) — `securite/npm-audit.json` | **0** |
| Intégrité | Vulnérabilités critiques des dépendances | Trivy v0.58.2 (`fs`) | **3 critical**, 27 high (51 au total) — `securite/trivy-fs.txt` | **0 critical**, 0 high corrigeable |
| Intégrité | Failles connues des paquets Python installés | `pip-audit` | **316** occurrences dans **32** paquets, dont 314 corrigeables — `securite/pip-audit.json` | **0 faille corrigeable** ; exception documentée seulement si une mise à jour empêche de charger le modèle |
| Analysabilité | Erreurs de typage | `npx tsc --noEmit` | **10** — `docs/mesures/v0/README.md` | **0**, vérifié et bloquant en CI |
| Modularité | Fonctions TypeScript de complexité cyclomatique > 15 | Lizard (`-C 15`) | **12** ; maximum **48** (`Settings`) — `frontend/lizard-ts-alertes.txt` | **≤ 4** fonctions > 15 ; maximum **≤ 30** |
| Testabilité | Couverture des tests frontend | Vitest (`utils/geo.ts`, `utils/schemas.ts`, mapping de `services/apiService.ts`) | **0 %** (aucun test) | **≥ 60 %** sur ces trois modules |

Pourquoi ces seuils :

- **Secrets, 0.** Une clé publiée l'est pour toujours, même effacée ensuite. Aucun secret n'est toléré.
- **npm, 0.** Ces 19 failles sont les plus graves et se corrigent en mettant à jour les paquets.
- **Trivy, 0 critical.** Une faille critique peut donner le contrôle de l'application. On corrige celles qui ont un correctif.
- **pip-audit, 0 corrigeable.** 314 failles sur 316 ont un correctif. Si une mise à jour (`keras` 3.15 ou `pillow` 13) empêche de charger le modèle d'IA, on garde l'ancienne version et on l'explique par écrit.
- **tsc, 0 et bloquant.** Chaque erreur de typage est un bogue possible. Le robot doit les repérer avant qu'elles entrent dans le code.
- **Complexité, ≤ 4 et ≤ 30.** Une fonction trop complexe est difficile à comprendre et à modifier. On traite d'abord les pires cas, sans refactorer les douze à l'aveugle, faute de tests.
- **Couverture, ≥ 60 %.** Ces trois fichiers contiennent des calculs simples à tester. 60 % de code utile testé vaut mieux qu'un chiffre gonflé par des tests vides.

Notes :

- **Sonar.** La note de sécurité Sonar (E, 12 vulnérabilités) est partagée avec K : 11 des 12 problèmes sont dans le backend (10 dans le script de données `server/seed.py`, 1 dans `server/main.py`) et 1 dans `index.html`.
- **Gitleaks.** La valeur v0 vient de l'ancien dépôt. Sur le nouveau dépôt, la CI ne détecte que 5 faux positifs (commandes `curl` et jetons d'exemple).
- **tsc.** Le rapport v0 compte 10 erreurs ; la branche `develop` actuelle en compte 12.

## 4. Accessibilité, performance web et qualité à l'usage — A (Aymen Settey)

*À compléter par A.*
