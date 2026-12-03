# Audit DevOps de l'existant

**Objet :** état DevOps de l'application OliveGuard **telle qu'elle existait avant ce projet**, c'est-à-dire l'ancien dépôt `zitouni` (projet PFA). Le code de cet état a été importé tel quel et figé sous le tag `v0-baseline`.

**Sources :** historique Git de l'ancien dépôt (copie locale conservée par l'équipe), fichiers du tag `v0-baseline`, README d'origine.

**Périmètre audité :** application web React/Vite et API FastAPI. L'application mobile est hors périmètre.

> Les valeurs marquées **[à compléter]** seront renseignées par les mesures de la phase Measure (DORA v0, temps d'installation), puis reportées ici.

---

## 1. État des lieux, point par point

| Point | Ce qui existe | Ce qui manque | Ce que cela coûte à l'équipe |
|---|---|---|---|
| **Workflow Git** | Un dépôt GitHub avec les branches `main` et `develop`. | **8 commits** sur toute la vie du projet, **un seul auteur**. Messages sans convention (`first commit`, `second commit`, `first commit*`). Aucune pull request, aucune revue de code, aucune protection de branche. Au moment de l'import, **~40 fichiers modifiés n'avaient jamais été commités** : le code réellement exécuté n'était pas versionné. Fichiers générés suivis par Git : 41 fichiers `__pycache__`/rapport sur 228, plus deux modèles de 50 Mo chacun. | Aucune traçabilité : impossible de dire quelle version a été démontrée. Le travail n'existe que sur un poste, sans revue, donc avec un risque de perte. L'historique est trop pauvre pour calculer DORA ou repérer les points chauds. Le dépôt est alourdi (~100 Mo). |
| **Tests automatisés** | Un fichier de tests pytest (`server/tests/test_uav_smoke.py`), **non versionné** dans l'ancien dépôt. | Aucun test versionné. Pas de script `test` dans `package.json`, aucun outil de test frontend. Pas de test d'intégration, pas de mesure de couverture. | Chaque modification se vérifie à la main dans le navigateur. Les régressions sont découvertes tard (à la démonstration ou par l'utilisateur), sans filet de sécurité pour refactorer. |
| **Gestion des dépendances** | `package-lock.json` versionné pour le frontend. | `server/requirements.txt` : **17 paquets, aucune version figée** (dont `tensorflow`, `rasterio`, `deepforest`). | Deux installations à des dates différentes donnent des environnements différents (incompatibilités TensorFlow/NumPy possibles). Le build backend n'est pas reproductible. |
| **Conteneurisation** | Rien. | Aucun `Dockerfile`, aucun fichier Compose. Aucune base de données locale : Firestore et Firebase Auth ne sont accessibles que dans le cloud. | Installation manuelle de Node, Python ≥ 3.10, TensorFlow et des bibliothèques géospatiales, plus la création de comptes Firebase, Cloudinary, Sentinel Hub, OpenWeather et Gemini. Temps d'installation sur un poste neuf : **[à compléter]**. Effet « ça marche sur ma machine ». |
| **Intégration continue** | Rien. | Aucun workflow GitHub Actions. Ni build, ni tests, ni analyse automatique sur push ou PR. | Rien n'empêche de fusionner du code qui ne compile pas ou qui dégrade la qualité. Les erreurs sont détectées tard et à la main. |
| **Déploiement** | `firebase.json`, qui ne déploie que les règles et index Firestore. | Aucun déploiement de l'application (frontend et API). Pas de tag, pas de release, pas d'artefact versionné, pas d'environnement de staging. L'application ne tournait que sur le poste du développeur. | Livrer est manuel et non reproductible. Fréquence de déploiement mesurée (DORA v0) : **0** mise en production en 61 jours d'activité (`docs/mesures/v0/dora.md`). |
| **Supervision** | La route `/groves/{grove_id}/health` existe, mais c'est une route **métier** (santé agronomique d'une parcelle), pas un contrôle de disponibilité. | Aucun endpoint de santé applicatif. Aucun smoke test. Journalisation par **75 appels `print()`**, sans module `logging`, sans niveau ni format structuré. | Impossible de savoir automatiquement si l'API répond. Les erreurs en exécution sont difficiles à retrouver et à diagnostiquer. |
| **Documentation** | `README.md` (architecture, modèle ML, lancement local, variables d'environnement), PRD, `.env.example` pour le frontend. | Le README a divergé du code : port frontend annoncé `5173` alors que `vite.config.ts` impose `3000` ; les variables backend `SENTINEL_HUB_CLIENT_ID/SECRET`, `OPENWEATHER_API_KEY` et `GEMINI_API_KEY` ne sont pas documentées ; l'arborescence ne mentionne pas les pages Settings, Treatments ni UAVInspections. Pas de `server/.env.example`, pas de guide de contribution. | Un nouveau membre ne peut pas lancer l'application avec le seul README. La connaissance reste dans la tête de l'auteur. |
| **Gestion des secrets** | `.gitignore` exclut `.env`. Le frontend lit sa configuration Firebase depuis des variables d'environnement. | `server/adminsdk.json` (**clé privée** d'un compte de service Firebase) a été commité dès le premier commit. Il a été retiré par un commit intitulé « security: stop tracking… », puis **réintroduit** par un commit ultérieur et poussé sur `origin/develop`. `server/.env` (secrets du backend) a été commité au premier commit puis retiré, mais reste lisible dans l'historique. La clé d'API web Firebase était écrite en dur dans `firebaseConfig.ts` au premier commit. `vite.config.ts` déclare l'injection de `GEMINI_API_KEY` dans le bundle JavaScript ; la mesure v0 montre qu'elle n'y est **pas** copiée aujourd'hui, car aucun code frontend n'y fait référence (`docs/mesures/v0/README.md`). Aucun scan de secrets. Gitleaks sur l'ancien dépôt : **4 fuites**. | Toute personne ayant accès au dépôt obtient un accès administrateur au projet Firebase : lecture et écriture de toutes les données, en contournant les règles Firestore. Retirer un fichier ne l'efface pas de l'historique : les clés doivent être révoquées et l'historique abandonné. L'injection déclarée de la clé Gemini est un piège : la première référence ajoutée côté client copierait la clé dans le bundle, lisible par tout visiteur. |

---

## 2. Défauts DevOps prioritaires

Ces défauts alimentent le Pareto, l'Ishikawa et le plan d'action de la phase Analyze. Chaque action DevOps de la phase Improve doit se rattacher à l'un d'eux.

| ID | Défaut | Preuve | Cause probable (à confirmer par l'Ishikawa) | Responsable |
|---|---|---|---|---|
| **D-01** | Secrets exposés dans l'historique, risque d'exposition dans le bundle client | Gitleaks : 4 fuites (`adminsdk.json` ×2, `server/.env`, `firebaseConfig.ts`) ; injection de `GEMINI_API_KEY` déclarée dans `vite.config.ts` (non effective en v0) | Travail en solo sans revue ; aucun contrôle automatique ; `.gitignore` ajouté après coup | M |
| **D-02** | Environnement non reproductible | Ni Docker ni Compose ; dépendances Python non figées ; dépendance à 5 services cloud | Pas d'Infrastructure as Code ; aucun besoin de démarrer ailleurs que sur un poste | L |
| **D-03** | Aucune vérification automatique | 0 test versionné, 0 CI, couverture inconnue | Pression de la date de soutenance ; pas de culture de test | K (tests), A (CI) |
| **D-04** | Processus de versionnement indiscipliné | 8 commits, 1 auteur, ~40 fichiers non commités, 0 PR | Travail en solo sur une branche ; pas de convention ni de revue | A |
| **D-05** | Ni déploiement ni supervision | Aucune release, aucun staging, pas d'endpoint de santé, journalisation par `print()` | L'application n'était destinée qu'à la démonstration | L |
| **D-06** | Documentation divergente du code | Port, variables et arborescence obsolètes dans le README | Documentation écrite une fois, jamais revue avec le code | A |

---

## 3. Mesures déjà prises au démarrage du projet (semaine 1)

Ces mesures relèvent de l'hygiène de départ, pas de la phase Improve : elles ne modifient pas le code applicatif.

| Mesure | Défaut visé | État |
|---|---|---|
| Nouveau dépôt créé à partir d'un instantané propre, **sans l'ancien historique** : la clé et l'ancien `.env` ne sont jamais entrés dans ce dépôt | D-01 | Fait |
| Révocation de la clé du compte de service dans la console Google Cloud et génération d'une nouvelle clé, partagée hors Git | D-01 | **30/11/2026** |
| Rotation des identifiants Cloudinary (clé et secret d'API) présents dans l'ancien `server/.env`, lisibles dans l'historique de l'ancien dépôt | D-01 | **03/12/2026** |
| `.gitignore` renforcé (identifiants Firebase, caches Python, données d'exécution, outils locaux) | D-01, D-04 | Fait |
| `.gitattributes` (fins de ligne LF, pour des scripts exécutables dans les conteneurs) | D-02 | Fait |
| Branches `main` / `develop` ; protections : PR obligatoire, 1 approbation, checks requis, pas de push direct ni de force-push | D-04 | Fait — capture d'écran des règles à joindre au rapport |
| Modèle de pull request reliant chaque PR à une ligne du plan d'action et à une métrique | D-04 | Fait |
