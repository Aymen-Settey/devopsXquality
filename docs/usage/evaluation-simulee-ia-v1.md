# Évaluation v1 simulée par IA

> **Simulation, pas une mesure auprès d'utilisateurs.** Aucun utilisateur réel n'a participé à cette évaluation. Les résultats, les nombres d'actions et les scores « SUS simulé par IA » ne sont **ni comparés au SUS de v0 (62,5), ni utilisés pour la cible du contrat (≥ 68)**, et n'entrent ni dans `reponses-v1.csv` ni dans le tableau de bord. Mesure réelle : `passations-v1.md`.
>
> Plan de mesure de A, partie 4b. Parcours lancé par L le 26/12/2026 sur la pile locale (commit `642c47e`). Prompt : celui du plan de A, complété par L (règles, format de rendu). Texte produit par l'outil et repris **sans modification**, sauf ce titre, cet encadré, l'étiquette « — simulé par IA » ajoutée au tableau « Total des actions », et les sections 7 et 8, ajoutées à la fin.
>
> Déroulement, et deux essais écartés : sur claude.ai (navigateur dans le cloud), `localhost` était inaccessible ; dans le navigateur intégré de Claude Desktop, la connexion échouait (« Failed to sign in. Please check your network or credentials. »), alors que le même compte fonctionne dans Chrome. Le parcours a donc été fait avec l'extension Claude in Chrome, la session ayant été ouverte par L. L'écran de connexion n'a pas été évalué dans le parcours.

## 1. En-tête

- **Outil** : Claude in Chrome (panneau latéral), dans le Chrome de l'utilisateur. Le navigateur intégré demandé n'était pas disponible.
- **Modèle** : Claude Opus 5.6 (`claude-opus-5-6`)
- **Date** : 26 décembre 2026
- **Commit mesuré** : 642c47e (indiqué par l'utilisateur, non vérifié)
- **Application** : OliveGuard, http://localhost:3000, session déjà ouverte à l'arrivée
- **Zone visible de la page** : 894 × 487 pixels

**Aucun utilisateur réel n'a participé à cette évaluation.**

Comptage : un clic, une saisie ou un défilement = 1 action. Le choix de la photo et le choix dans une liste déroulante comptent chacun pour 1 action.

## 2. Tâches par profil

### Profil A : oléiculteur, peu à l'aise (2/5)

**Tâches — simulé par IA**

| Tâche | Résultat | Actions | Hésitations (écran et libellé exacts) | Message final |
|---|---|---:|---|---|
| T1. Analyser une photo | Réussie avec difficulté | 11 | « Farm Overview » : aucun bouton visible pour analyser une photo, il faut ouvrir le menu sans texte. « AI Disease Diagnosis » : après l'ajout de la photo, « Run Analysis » disparaît et deux étapes non annoncées apparaissent, « Step 1: Select grove » puis « Step 2: Pin the tree ». Le défilement de la page a changé le zoom de la carte. | Résultat : « Aculus olearius », « Confidence: 40.2% », « Severity: Medium ». Message de confirmation non capturé pour ce profil. |
| T2. Retrouver une analyse | Réussie | 5 | « Analysis History » : photos des analyses du jour non affichées (icône d'image cassée), cartes « Aculus olearius » à 40 % difficiles à distinguer autrement que par l'heure. | Pas de message. Fiche affichée : « Aculus olearius », « Confidence: 40.2% \| Severity: Medium », 26 décembre 2026, 9:03 PM. |
| T3. Enregistrer un traitement | Réussie avec difficulté | 16 | Menu : « Treatments » en partie caché, il faut faire défiler. « Treatment Plans » : s'ouvre sur « Plans », sans bouton d'ajout. « New Treatment Log » : premier « Save Log » sans parcelle, rien ne change dans la zone visible. L'erreur « Select a grove » est plus haut, hors de l'écran. | « Treatment saved. » |
| T4. Trouver la parcelle sur la carte | Réussie avec difficulté | 11 | Menu : aucun libellé « carte », il faut deviner « Satellite & IoT ». « Satellite & Grove Management » : les repères ronds ouvrent des analyses (« Aculus olearius », « View Scan », « Treatments ») sans nom de parcelle. Le cadre vert n'est visible qu'après plusieurs zooms. | Pas de message. Bulle : « Sfax North Grove », « 12.5 ha », « Healthy », « NDVI 0.765 ». |

### Profil B : étudiant, à l'aise (4/5)

**Tâches — simulé par IA**

| Tâche | Résultat | Actions | Hésitations (écran et libellé exacts) | Message final |
|---|---|---:|---|---|
| T1. Analyser une photo | Réussie | 7 | « AI Disease Diagnosis » : après « Run Analysis », le résultat est sous la zone visible. Rien n'invite à descendre vers « Analysis Results ». | « Analysis saved to your history. » Résultat : « Aculus olearius », 40.2%, « Severity: Medium ». |
| T2. Retrouver une analyse | Réussie | 5 | Aucune hésitation notable. Le filtre « Healthy » fonctionne (« Showing 7 of 7 results »). | Pas de message. Fiche affichée : « Healthy », « Confidence: 82.2% \| Severity: None », Kairouan Estate. |
| T3. Enregistrer un traitement | Réussie | 13 | « Treatment Plans » : il faut passer de « Plans » à « Treatment Log ». Après l'enregistrement, la nouvelle ligne est en deuxième position et son produit est coupé (« Copper sulf… »). | « Treatment saved. » |
| T4. Trouver la parcelle sur la carte | Réussie avec difficulté | 8 | « Satellite & Grove Management » : « Sousse Olive Farm » saisi dans « Search for a location... » ne donne ni résultat ni message. Il faut zoomer jusqu'au cadre vert. | Pas de message. Bulle : « Sousse Olive Farm », « 8.3 ha », « Healthy », « NDVI 0.764 ». |

### Profil C : technicien agricole, très à l'aise (5/5)

**Tâches — simulé par IA**

| Tâche | Résultat | Actions | Hésitations (écran et libellé exacts) | Message final |
|---|---|---:|---|---|
| T1. Analyser une photo | Réussie | 7 | « Step 1: Select grove » : « Sfax Gargour » affiche « 0 ha ». « Step 2: Pin the tree » : son tracé visible est un simple trait, et un point placé à côté est accepté sans avertissement. | « Analysis saved to your history. » Résultat : « Aculus olearius », 40.2%, « Severity: Medium ». |
| T2. Retrouver une analyse | Réussie | 6 | Aucune hésitation notable. La recherche « Peacock » donne « Showing 3 of 3 results ». | Pas de message. Fiche affichée : « Peacock Spot », « Confidence: 75.8% \| Severity: Medium », Sfax North Grove. |
| T3. Enregistrer un traitement | Réussie | 15 | « Treatment Log » : la maladie saisie dans « Target Disease (optional) » n'a pas de colonne dans la liste. | « Treatment saved. » |
| T4. Trouver la parcelle sur la carte | Réussie | 5 | « Satellite & Grove Management » : le panneau de la parcelle affiche « Latest NDVI 0.535 » et « Last sync Never », deux informations difficiles à concilier. | Pas de message. Bulle : « Kairouan Estate », « 22.0 ha », « Healthy », « NDVI 0.535 ». |

### Total des actions — simulé par IA

| Profil | T1 | T2 | T3 | T4 | Total |
|---|---:|---:|---:|---:|---:|
| A | 11 | 5 | 16 | 11 | 43 |
| B | 7 | 5 | 13 | 8 | 33 |
| C | 7 | 6 | 15 | 5 | 33 |

Le profil C a rempli un champ facultatif de plus que B en T3, ce qui explique ses deux actions supplémentaires.

## 3. Irritants de v0

La v0 n'a pas été observée. L'état est jugé d'après la description de l'irritant et ce qui est visible en v1.

**Irritants de v0 — simulé par IA**

| Irritant | État | Ce qui a été observé |
|---|---|---|
| 1. Champs obligatoires et validation peu clairs dans le formulaire de traitement | En partie corrigé | **Corrigé** : phrase « Fields marked with * are required. », astérisques sur « Grove », « Treatment Type » et « Product », mention « (optional) » ailleurs, erreurs en rouge « Select a grove » et « Product name is required (at least 2 characters) ». **Reste** : dans la fenêtre testée, les erreurs s'affichent hors de la zone visible et la page n'y remonte pas. Elles restent affichées une fois les champs remplis. « Date » n'a ni astérisque ni « (optional) ». |
| 2. Historique ou enregistrement d'un traitement difficile à trouver | En partie corrigé | **Corrigé** : entrée de menu « Treatments », onglet « Treatment Log », bouton « Add Log » et liste des traitements. **Reste** : l'écran s'ouvre sur « Plans » sous le titre « Treatment Plans », et l'entrée de menu demande un défilement dans la fenêtre testée. |
| 3. Icônes sans texte et libellés peu clairs | En partie corrigé | **Corrigé** : texte à côté des icônes du menu et des types de traitement (« Spray », « Fertilizer », etc.). **Reste** : menu, cloche, corbeille et icônes des filtres de « Analysis History » sans texte. Libellés techniques : « Satellite & IoT », « UAV Inspections », « NDVI », « Add Log ». |
| 4. Aucune confirmation visible après une action | Corrigé pour les deux actions testées | « Treatment saved. » vu avec les trois profils, « Analysis saved to your history. » vu avec B et C. Les autres actions (suppression, synchronisation, ajout de parcelle) n'ont pas été testées. |

## 4. Questionnaire SUS

Les notes sont des jugements du modèle, pas des réponses recueillies.

### Profil A

**SUS simulé par IA**

| Question | Note | Justification |
|---|---:|---|
| 1. Utiliser fréquemment | 3 | Le diagnostic par photo est utile, mais y arriver a demandé 11 actions. |
| 2. Inutilement complexe | 4 | Deux étapes non annoncées, « Select grove » et « Pin the tree », s'ajoutent après la photo. |
| 3. Facile à utiliser | 2 | Trois tâches sur quatre n'ont été réussies qu'avec difficulté. |
| 4. Besoin d'un technicien | 4 | Trouver la carte sous « Satellite & IoT » et zoomer jusqu'au cadre vert demanderait une aide. |
| 5. Fonctions bien intégrées | 3 | L'analyse rejoint l'historique et la carte, mais ses repères ne nomment pas la parcelle. |
| 6. Trop d'incohérences | 3 | Des analyses « Aculus olearius » apparaissent sur une parcelle annoncée « Healthy ». |
| 7. Apprentissage rapide | 3 | L'historique est simple, mais la carte et le journal des traitements le sont moins. |
| 8. Très lourd à utiliser | 3 | Le traitement a demandé 16 actions, dont un enregistrement refusé. |
| 9. En confiance | 2 | Après le premier « Save Log », rien de visible n'a indiqué l'erreur. |
| 10. Beaucoup à apprendre | 3 | Il faut comprendre « Treatment Log », « NDVI » et le zoom de la carte. |

**Score : (8 + 8) × 2,5 = 40 / 100**

### Profil B

**SUS simulé par IA**

| Question | Note | Justification |
|---|---:|---|
| 1. Utiliser fréquemment | 3 | L'outil est pratique, mais la recherche sur la carte n'a pas aidé. |
| 2. Inutilement complexe | 3 | Le journal des traitements demande de quitter d'abord l'onglet « Plans ». |
| 3. Facile à utiliser | 4 | Trois tâches sur quatre ont été réussies sans difficulté. |
| 4. Besoin d'un technicien | 2 | Toutes les tâches ont été terminées sans aide. |
| 5. Fonctions bien intégrées | 4 | L'analyse enregistrée apparaît dans l'historique et sur la carte. |
| 6. Trop d'incohérences | 3 | « Search for a location... » ne reconnaît pas une parcelle enregistrée. |
| 7. Apprentissage rapide | 4 | Le menu et les filtres de l'historique se comprennent vite. |
| 8. Très lourd à utiliser | 2 | L'analyse et l'historique demandent 7 et 5 actions. |
| 9. En confiance | 3 | Les confirmations rassurent, mais le résultat de l'analyse apparaît hors de l'écran. |
| 10. Beaucoup à apprendre | 2 | Seul le repérage des parcelles sur la carte a demandé un essai. |

**Score : (13 + 13) × 2,5 = 65 / 100**

### Profil C

**SUS simulé par IA**

| Question | Note | Justification |
|---|---:|---|
| 1. Utiliser fréquemment | 4 | L'analyse, l'historique et le journal couvrent des besoins de suivi courants. |
| 2. Inutilement complexe | 2 | Les étapes parcelle et arbre ont un sens pour un suivi technique. |
| 3. Facile à utiliser | 4 | Les quatre tâches ont été réussies sans difficulté. |
| 4. Besoin d'un technicien | 1 | Aucune aide n'a été nécessaire. |
| 5. Fonctions bien intégrées | 3 | La maladie visée est saisie, mais n'apparaît pas dans la liste des traitements. |
| 6. Trop d'incohérences | 4 | Le NDVI est affiché avec « Last sync Never », et « Sfax Gargour » fait « 0 ha ». |
| 7. Apprentissage rapide | 4 | Le parcours est régulier une fois les écrans connus. |
| 8. Très lourd à utiliser | 2 | La parcelle a été trouvée sur la carte en 5 actions. |
| 9. En confiance | 2 | Un diagnostic à 40.2 % est affiché sans avertissement, et un arbre placé à côté du tracé est accepté. |
| 10. Beaucoup à apprendre | 1 | Les termes techniques sont familiers à ce profil. |

**Score : (12 + 15) × 2,5 = 67,5 / 100**

### Récapitulatif — SUS simulé par IA

| Profil | Score |
|---|---:|
| A | 40 |
| B | 65 |
| C | 67,5 |

Ces scores ne doivent pas être présentés comme une mesure auprès d'utilisateurs.

## 5. Problèmes d'utilisation, du plus gênant au moins gênant

1. **Erreur de saisie hors de l'écran.** « New Treatment Log », bouton « Save Log » : « Select a grove » s'affiche plus haut, sans retour automatique vers le champ. L'utilisateur peut croire que le bouton ne marche pas.
2. **Diagnostic peu sûr présenté sans réserve.** « Analysis Results » : « Aculus olearius », « Confidence: 40.2% » et « Severity: Medium » s'affichent en rouge, sans mise en garde sur la confiance.
3. **Parcelles difficiles à trouver sur la carte.** « Satellite & Grove Management » : le cadre n'est visible qu'après zoom, et les repères ronds ouvrent des analyses sans nom de parcelle. Aucune liste des parcelles n'a été vue sur cet écran.
4. **Recherche muette.** « Search for a location... » : « Sousse Olive Farm » ne donne ni résultat ni message.
5. **Carte cachée derrière un libellé technique.** Menu : « Satellite & IoT ».
6. **État de santé contradictoire.** Bulle « Sfax North Grove » : « Healthy », alors qu'un repère rouge d'analyse se trouve dans son cadre. Le panneau affiche aussi « Latest NDVI 0.765 » avec « Last sync Never ».
7. **Étapes d'analyse non annoncées.** « AI Disease Diagnosis » : « Step 1: Select grove » et « Step 2: Pin the tree » n'apparaissent qu'après la photo, à la place de « Run Analysis ».
8. **Résultat hors de l'écran.** « AI Disease Diagnosis » : « Analysis Results » est sous la zone visible après « Run Analysis ».
9. **Journal des traitements en second plan.** « Treatment Plans » : l'écran s'ouvre sur « Plans » et « Add Log » n'est visible que dans « Treatment Log ».
10. **Erreurs qui restent après correction.** « New Treatment Log » : « Select a grove » et « Product name is required (at least 2 characters) » restent affichés quand les champs sont remplis.
11. **Interface en anglais.** Tous les écrans parcourus, par exemple « Treatment Log » et « Severity: Medium ». Aucun choix de langue n'a été vu, mais « Settings » n'a pas été ouvert.
12. **Photos absentes de l'historique.** « Analysis History » : icône d'image cassée sur les cartes « Aculus olearius » du 26 décembre 2026 qui ont été affichées.
13. **Défilement capté par la carte.** « Step 2: Pin the tree » : faire défiler la page change le zoom.
14. **Point placé à côté du tracé accepté.** « Step 2: Pin the tree », parcelle « Sfax Gargour » (« 0 ha ») : aucun avertissement.
15. **Panneau de parcelle coupé.** « Satellite & Grove Management » : le panneau « Sync Last 6 Months » dépasse en haut de la carte, et recouvre la recherche et une partie de la bulle.
16. **Icônes sans texte.** Menu et cloche de l'en-tête, corbeille des cartes de « Analysis History ».
17. **Liste des traitements incomplète.** « Treatment Log » : « Grove » et « Product » sont coupés (« Sfax North … », « Copper sulf… »), et « Target Disease » n'a pas de colonne.
18. **Nouveau traitement pas toujours en tête.** « Treatment Log » : les lignes de B et C sont apparues sous celle de A, à la même date.
19. **Faute de texte.** « Farm Overview » : « analysises » au lieu de « analyses ».

## 6. Limites

- **Profils joués à la suite.** B et C profitent de ce qui a été appris avec A. La baisse du nombre d'actions ne mesure donc pas seulement l'aisance du profil.
- **Données partagées.** Les données créées par un profil sont visibles par les suivants. Le parcours a ajouté trois analyses (Sfax North Grove, Sousse Olive Farm, Sfax Gargour) et trois traitements dont le produit contient « test IA profil A », « B » ou « C ». Rien n'a été supprimé.
- **Une IA ne remplace pas un utilisateur réel.** Les hésitations, les résultats et les notes SUS sont des jugements du modèle.
- **Petite fenêtre.** Les défilements et les éléments hors de l'écran dépendent en partie de la zone visible de 894 × 487 pixels. Ils peuvent être moins gênants sur un grand écran.
- **Photo.** L'utilisateur a joint la photo à la conversation, et l'outil l'a placée directement dans le formulaire. Le clic sur « Click to upload image » et la fenêtre de choix du fichier n'ont pas été évalués.
- **Repérage technique.** L'outil a lu la structure de la page pour localiser certains champs. La page d'analyse a aussi été rechargée une fois pendant T1 de A à cause d'une panne de l'outil. Cette recharge n'est pas comptée. Ni le code du projet, ni l'API, ni la documentation n'ont été consultés.
- **Retours au départ.** Le passage au tableau de bord avant B et C, et les vérifications des irritants, ne sont pas comptés dans les actions.
- **Même photo trois fois.** Le résultat identique (40.2 %) ne renseigne pas sur la qualité du modèle de diagnostic. L'exactitude du diagnostic n'a pas été évaluée.
- **Parcelles choisies par l'IA.** « Votre parcelle » n'étant pas précisée, une parcelle existante a été choisie à chaque fois.
- **Actions non réalisées.** Connexion (session déjà ouverte), suppression (interdite par la consigne), ouverture des notifications, « AI Advice », « Export PDF », « Check All Groves », « Add Grove », synchronisation satellite, « UAV Inspections », « Settings », mode clair et affichage mobile.
- **Infobulles.** Aucune n'est apparue sur les captures au survol de la cloche, de la corbeille ou d'un produit coupé. Les captures peuvent ne pas montrer celles du navigateur.

## 7. Vérifications dans le code (Claude Code, pas un contrôle humain)

Faites par Claude Code dans le dépôt, sur le commit `642c47e`, pour savoir si certains constats correspondent au code. Elles ne remplacent pas le contrôle humain du § 8.

| Constat de l'IA | Vérification | Résultat |
|---|---|---|
| Problème 19 : « analysises » au lieu de « analyses » | `pages/Dashboard.tsx`, l. 252 : `analysis{total !== 1 ? 'es' : ''}` | **Confirmé** |
| Irritant 1 : « Fields marked with * are required. » | `components/treatments/LogFormCard.tsx`, l. 13 | **Confirmé** |
| Irritant 1 : « Date » n'a ni astérisque ni « (optional) » | `LogFormCard.tsx`, l. 16 : `<Field id="log-date" label="Date">`, sans `required` | **Confirmé** |
| Calculs | Scores SUS simulés recalculés (40 ; 65 ; 67,5) et totaux d'actions (43 ; 33 ; 33) | **Justes** |

## 8. Contrôle humain (L)

Fait par L le 26/12/2026 dans son Chrome, fenêtre en plein écran : la zone de la page est bien plus grande que les 894 × 487 pixels de l'IA. Pour le problème n° 1, une capture d'écran a été conservée hors du dépôt.

| Vérification | Ce que L a fait | Ce que L a vu | Verdict |
|---|---|---|---|
| **T3 refaite par L** | Enregistrer un traitement | Message « Treatment saved. », le même que celui vu par l'IA pour les trois profils | Réussie |
| **Problème n° 1** : erreur de saisie hors de l'écran | « Add Log », aucune parcelle choisie, produit « a », puis « Save Log » | « Select a grove » et « Product name is required (at least 2 characters) » s'affichent en rouge sous leurs champs, **visibles sans défiler** | **Non confirmé sur grand écran.** Le problème vu par l'IA vient très probablement de sa petite fenêtre. Il reste possible sur un petit écran (ordinateur portable réduit, mobile), ce qui n'a pas été testé. |
| **Problème n° 10** : erreurs qui restent après correction | Parcelle choisie et produit corrigé en « test L », sans enregistrer | Les deux messages rouges **restent affichés** ; « Save Log » enregistre ensuite (« Treatment saved. ») | **Confirmé** |
| **Problème n° 4** : recherche muette | « Satellite & IoT », « Sousse Olive Farm » saisi dans « Search for a location... », puis Entrée | **Rien** : ni résultat ni message | **Confirmé** |

Les 16 autres problèmes du § 5 sont des constats de l'IA. Seul le n° 19 est recoupé dans le code (§ 7) ; les autres restent à reproduire à la main avant toute correction.
