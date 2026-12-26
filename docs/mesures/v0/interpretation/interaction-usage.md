# Interprétation v0 — Capacité d'interaction, performance web et qualité à l'usage

**Responsable :** A (Aymen Settey) · **Version mesurée :** tag `v0-baseline` (commit `86d6ff5`) · **Mesures :** 01/12/2026 (archive `docs/mesures/v0/frontend/`, poste Windows) et 06/12/2026 (deux mesures dans le conteneur d'analyse, `docs/mesures/reproductibilite/perf-v0-poste-A-2026-12-06/`)
**Caractéristiques :** capacité d'interaction (inclusivité) et efficacité de performance (comportement temporel, utilisation des ressources), ISO/IEC 25010:2023 ; qualité à l'usage (efficacité, efficience, satisfaction), ISO 9241-11:2018 et ISO/IEC 25019:2023.

Ce document s'appuie uniquement sur les rapports archivés (Lighthouse 12.8.2, pa11y 9.1.1, `bundle.csv`), sur `docs/mesures/v0/sonar/problemes-facettes.json`, sur les réponses au questionnaire (`docs/usage/reponses-v0.csv`) et sur le code du tag. Les seuils cités sont ceux du contrat qualité (`docs/contrat-qualite.md`, §4).

---

## 1. Synthèse

| Métrique | Valeur v0 | Outil | Famille | Sous-caractéristique | Seuil v1 |
|---|---|---|---|---|---|
| Score Lighthouse accessibilité | `/login` **95** · `/signup` 100 | Lighthouse 12.8.2 | web | inclusivité | 100 par page |
| Violations axe-core | **1** (`/login`) · 0 | pa11y 9.1.1 | web | inclusivité | 0 |
| Champs sans étiquette (`typescript:S6853`) | **16** | SonarQube 26.11 | web (analyse statique) | inclusivité | 0 |
| Score Lighthouse performance (mobile) | médianes **53 à 60** ; passages 46 à 69 | Lighthouse 12.8.2 | web | comportement temporel | ≥ 80 par page |
| Premier affichage (FCP) et plus grand élément (LCP) | **≈ 12 s** sur les deux pages | Lighthouse 12.8.2 | web | comportement temporel | (suivi) |
| Plus gros fichier JS, gzip | **429 339 octets**, un seul fichier | `bundle.csv` | web | utilisation des ressources | ≤ 215 000 |
| Score SUS moyen | **62,5** (5 participants) | questionnaire | qualité à l'usage | satisfaction | ≥ 68 |
| Tâches T1 à T4 réussies | **18/20** (90 %) | questionnaire | qualité à l'usage | efficacité | ≥ 95 % |
| Temps médian de T3 | **150 s** | questionnaire | qualité à l'usage | efficience | ≤ 120 s |

**Lecture en une phrase.** Les pages publiques paraissent accessibles (95–100), mais l'analyse du code trouve 16 champs sans étiquette, surtout dans une page connectée que Lighthouse ne voit pas. Et l'application est lente à afficher, pour une raison simple : elle envoie tout son code et une feuille de style compilée dans le navigateur avant le premier affichage. Les 5 participants lui donnent un SUS de 62,5, sous la moyenne de référence.

---

## 2. Détail par métrique

### 2.1 Accessibilité : Lighthouse et axe-core

- **Un seul audit en échec, sur une seule page** : `color-contrast` sur `/login`. Le texte « Protected by OliveGuard Security » (12 px, couleur `#94a3b8`, la classe Tailwind `text-slate-400`) sur fond blanc a un contraste de **2,56:1**, alors que le critère WCAG 2.x 1.4.3 (niveau AA) demande **4,5:1** (`axe-login.json`, `lighthouse-login-*.json`). axe et Lighthouse signalent le même défaut : ils reposent sur le même moteur (axe-core).
- **Correction** : une couleur de texte plus foncée, sans changement fonctionnel. C'est le seul écart entre 95 et 100.
- **Ce que ce score ne dit pas.** Lighthouse et axe ne testent que les deux pages publiques, et un test automatique ne détecte qu'une partie des problèmes d'accessibilité. D'où la ligne suivante, et le questionnaire.

### 2.2 Champs de formulaire sans étiquette : `typescript:S6853`

- **16 occurrences** dans l'archive v0. Répartition par fichier (SonarQube Cloud, `develop`, 06/12/2026) : `pages/Treatments.tsx` **11**, `pages/Signup.tsx` 3, `pages/Login.tsx` 2.
- Un champ dont l'étiquette n'est pas associée (attribut `htmlFor` / `id`, ou étiquette englobante) n'est pas annoncé par un lecteur d'écran. Sur `/signup`, Lighthouse donne pourtant 100 : ses audits automatiques ne voient pas ces 3 cas.
- **11 des 16 sont dans `Treatments.tsx`**, la page d'enregistrement des traitements, derrière la connexion. C'est la page de la tâche T3 du questionnaire, et une page que Lighthouse ne peut pas mesurer en v0.
- Sonar classe cette règle en CODE_SMELL (impact fiabilité) : elle n'entre pas dans les 16 *bugs* de la note de fiabilité. Le nombre 16 est une coïncidence (voir la section 1 du contrat).

### 2.3 Performance : comportement temporel

**Conditions.** Lighthouse simule un téléphone sur réseau mobile lent : délai aller-retour 150 ms, débit descendant 1,47 Mbit/s, processeur ralenti 4 fois (`configSettings.throttling` des rapports).

| Indicateur (`/login`, passage 2 de l'archive) | v0 | Lecture |
|---|---|---|
| FCP, LCP | **12,0 s** | rien ne s'affiche pendant 12 s |
| Speed Index | 12,0 s | |
| Délai avant interactivité | 14,0 s | |
| Total Blocking Time | **190 ms** (score 0,9) | le calcul n'est **pas** le problème |
| Cumulative Layout Shift | **0** | la mise en page est stable |
| Poids total transféré | **2 251 Kio** | |

`/signup` donne des valeurs proches : FCP 11,9 s, délai avant interactivité 13,1 s, TBT 170 ms.

**Le temps est du téléchargement.** 2 251 Kio à 1,47 Mbit/s représentent environ 12,5 s, soit le FCP mesuré. Les audits de Lighthouse désignent les causes :

1. **Un seul fichier JS de 1,6 Mo, dont 71 % est inutile sur `/login`** : 1 143 172 octets non utilisés sur 1 615 269 (`unused-javascript`). La page de connexion télécharge toute l'application, carte et graphiques compris.
2. **Quatre ressources bloquent l'affichage** (économie estimée : **3,3 s**) : le script Tailwind chargé depuis un CDN, la police Inter (Google Fonts), la feuille de style de Leaflet (unpkg) et `index.css`.
3. **Tailwind est compilé dans le navigateur.** `index.html` charge `cdn.tailwindcss.com` (408 Ko), qui génère le CSS à chaque chargement de page. La documentation de Tailwind réserve ce mode au développement ; en production, le CSS doit être généré au build.
4. **La feuille de style de la carte est chargée sur la page de connexion**, alors que la carte n'apparaît qu'une fois connecté.
5. **Firebase Auth** charge au démarrage deux scripts Google (`gapi`, `iframe.js`), environ 205 Ko.

**Variabilité.** Le score dépend du poste, même à outils identiques : médianes de 54 (`/login`) et 53 (`/signup`) sous Windows, de 55 à 60 dans le conteneur sur le poste de A, de 63 à 70 sur celui de K ; passages isolés de 46 à 69 sur le poste de A. Le contrat impose donc de mesurer v0 et v1 le même jour, sur le même poste. Les valeurs en secondes (12 s) sont plus parlantes que le score, mais varient de la même façon : elles servent à expliquer, pas à fixer le seuil.

### 2.4 Utilisation des ressources : le bundle

- `bundle.csv` : **1 fichier**, 1 615 000 octets, 429 339 compressés. Aucun découpage par page.
- Contrairement au score de performance, cette mesure est **déterministe** : le même code donne le même nombre d'octets sur l'archive Windows et dans le conteneur. C'est la mesure la plus fiable pour prouver l'effet du chargement des pages à la demande.

### 2.5 Lignes mesurées mais écartées du contrat

- **SEO 82** : `meta-description` et `robots-txt` absents. Le référencement n'est pas une caractéristique de l'ISO/IEC 25010, et les pages utiles sont derrière la connexion. Correction prévue (balises), sans ligne de contrat.
- **Bonnes pratiques 96** : `errors-in-console`, pour deux requêtes en échec. `favicon.ico` répond 404 : défaut réel, mineur. `getProjectConfig` répond 400 : c'est un **artefact de la mesure**, car le build utilise une clé Firebase factice (aucun secret dans les mesures).

### 2.6 Qualité à l'usage

Protocole : passations animées sur `v0-baseline`, tâches T1 à T4 chronométrées (limite 300 s), puis l'échelle F-SUS (`docs/usage/questionnaire.md`). **5 participants** : 3 étudiants, 1 oléiculteur, 1 technicien ou ingénieur agricole. Calcul : `python -I scripts/analyser_usage.py docs/usage/reponses-v0.csv`.

**Satisfaction.** SUS moyen **62,5**, sous la référence de 68. Écart-type 22,8 ; intervalle à 95 % : **34 à 91**.

| Participant | Profil | Aisance numérique | SUS |
|---|---|---|---|
| P1 | Étudiant | 4/5 | 75,0 |
| P2 | Oléiculteur | 3/5 | 42,5 |
| P3 | Technicien ou ingénieur agricole | 5/5 | 92,5 |
| P4 | Étudiant | 2/5 | 37,5 |
| P5 | Étudiant | 4/5 | 65,0 |

La moyenne cache deux groupes : les deux participants les moins à l'aise avec le numérique (P2, P4) donnent les deux notes les plus basses. C'est justement le public visé par l'application.

**Efficacité et efficience.**

| Tâche | Réussie | Dont sans difficulté | Temps médian |
|---|---|---|---|
| T1 — analyser une photo | 5/5 | 2 | 118 s |
| T2 — retrouver une analyse | 4/5 | 3 | 100 s |
| T3 — enregistrer un traitement | 4/5 | **1** | **150 s** |
| T4 — lire la carte | 5/5 | 1 | 164 s |
| *Toutes* | *18/20 (90 %)* | *7/20* | |

**Irritants cités** (questions ouvertes et observations de l'animateur) :

1. **Formulaire de traitement** : champs obligatoires et validation peu clairs (P2, P4, P5). C'est la page aux 11 champs sans étiquette (§ 2.2).
2. **Navigation** : retrouver l'historique ou l'enregistrement d'un traitement n'est pas évident (P1, P4, P5).
3. **Icônes et vocabulaire** : icônes sans texte, libellés à relire (P1, P4, P5).
4. **Aucune confirmation visible** après une action (P2, P3).

---

## 3. Ce que ces mesures désignent

| Défaut mesuré | Cause directe (dans le code v0) | Correction, sans changement fonctionnel | Ligne du contrat |
|---|---|---|---|
| Contraste 2,56:1 | `text-slate-400` sur fond blanc | couleur plus foncée | a11y 100, axe 0 |
| 16 champs sans étiquette | `<label>` sans `htmlFor` : dans `Treatments.tsx`, 11 `<label>` et aucun `htmlFor` | associer chaque étiquette à son champ | S6853 0 |
| 12 s avant affichage | 1 fichier JS de 1,6 Mo, 71 % inutile sur `/login` | pages chargées à la demande (`React.lazy`) | perf ≥ 80, JS ≤ 215 000 |
| T3 : 150 s, 1 réussite sans difficulté sur 5 | champs obligatoires non signalés, aucune confirmation après l'enregistrement (`Treatments.tsx`) | libellés explicites, champs obligatoires signalés | SUS ≥ 68, T3 ≤ 120 s |
| 3,3 s de blocage | Tailwind compilé dans le navigateur, CSS externes dans `<head>` | Tailwind compilé au build ; CSS de la carte chargé avec la carte | perf ≥ 80 |

Ces lignes alimentent le Pareto et l'Ishikawa de la phase Analyze, puis le plan d'action (`PA-xx`).

## 4. Limites de la mesure

- **Pages publiques seulement** pour Lighthouse et axe. Les pages connectées seront mesurées sur staging (S5) ; d'ici là, `S6853` et le questionnaire couvrent une partie de l'écart.
- **Réseau simulé.** Le ralentissement de Lighthouse est un modèle, pas un vrai réseau mobile : les secondes indiquent un ordre de grandeur et servent à comparer v0 et v1 dans les mêmes conditions.
- **Performance dépendante du poste** (§ 2.3).
- **Qualité à l'usage, petit échantillon** : avec 5 participants, le SUS se lit comme une tendance, pas comme une preuve statistique.
- **Horodatage des réponses.** Les 5 formulaires ont été enregistrés le 08/12/2026 entre 20 h 42 et 21 h 22. Pour P2 et P4, l'intervalle depuis le formulaire précédent (6 et 8 min) est plus court que la durée de leurs tâches (12 et 14 min) : ces formulaires n'ont donc pas pu être remplis en direct, l'un après l'autre. Les conditions exactes de saisie ne sont pas consignées.
- **Profils.** 3 participants sur 5 sont étudiants : l'échantillon représente mal le public visé.
- **Anonymat.** L'export (`docs/usage/reponses-v0.csv`) est identique aux réponses reçues, à une exception près : un identifiant qui était un prénom est remplacé par « P5 ».
