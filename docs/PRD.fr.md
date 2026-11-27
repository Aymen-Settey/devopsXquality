# OliveGuard — Document d'Exigences Produit (PRD)

**Version du document :** 1.0
**Date :** avril 2026
**Auteur :** Aymen Settey
**Destinataire :** Encadrant du projet

---

## 1. Résumé exécutif

OliveGuard est une plateforme d'agriculture intelligente propulsée par l'IA, conçue pour surveiller la santé des oliveraies à trois échelles complémentaires : diagnostic de maladies au niveau de la feuille, surveillance satellitaire au niveau de la parcelle, et suivi des traitements sur le terrain. Le système cible les oléiculteurs méditerranéens — en particulier en Tunisie — qui manquent actuellement d'outils abordables et accessibles pour la détection précoce des maladies et la gestion structurée des traitements.

Le cœur de la plateforme est un classificateur d'apprentissage profond (EfficientNetB0 + attention CBAM) entraîné sur environ 3 400 images de feuilles d'olivier pour identifier l'**Œil-de-Paon** (*Spilocaea oleagina*) et **Aculus olearius** (acarien de l'olivier), atteignant **95,74 % de précision en test** et **99,26 % de meilleure précision en validation**. Autour de ce modèle, OliveGuard ajoute une application web et mobile interactive qui couvre l'ensemble du flux de travail de l'agriculteur : enregistrer des parcelles, capturer des photos de feuilles avec GPS, diagnostiquer instantanément, recevoir des plans de traitement générés par IA (via Gemini 2.0 Flash), suivre l'exécution étape par étape, et surveiller les tendances des indices de végétation à partir d'imagerie satellitaire Sentinel-2. Ce PRD documente l'ensemble des fonctionnalités actuelles en v0.x, les itérations d'ingénierie récentes, l'architecture technique et la feuille de route pour la prochaine phase.

---

## 2. Problème et motivation

L'oléiculture est un pilier de l'agriculture méditerranéenne. La Tunisie à elle seule compte environ 100 millions d'oliviers et tire une part majeure de son PIB agricole des exportations d'huile d'olive. La production subit cependant une pression constante due à des maladies fongiques (Œil-de-Paon), à des attaques de ravageurs (Aculus olearius, mouche de l'olive), ainsi qu'à des menaces émergentes comme *Xylella fastidiosa* et *Verticillium dahliae* qui ont dévasté les oliveraies en Italie du Sud et en Espagne.

Les petits exploitants font face à trois lacunes chroniques :

1. **Accès au diagnostic.** L'identification précise des maladies nécessite traditionnellement la visite d'un agronome — lente, coûteuse et inégalement disponible en zones rurales.
2. **Discipline de traitement.** Même lorsqu'un diagnostic est obtenu, les agriculteurs suivent rarement un protocole structuré en plusieurs étapes et ne conservent aucun historique de ce qui a été appliqué, quand, ni avec quel résultat.
3. **Alerte précoce.** Les foyers de maladie ne deviennent visibles que lorsque les dégâts sont déjà importants. Les indices de végétation satellitaires peuvent détecter un stress plusieurs semaines à l'avance, mais leur traitement requiert une expertise technique que la plupart des agriculteurs n'ont pas.

OliveGuard répond à ces trois lacunes dans un outil unique : l'agriculteur téléverse une photo d'une feuille suspecte, reçoit un diagnostic instantané avec un score de confiance, obtient un plan de traitement généré par IA et contextualisé selon la météo et la saison, et — en parallèle — le système surveille ses parcelles enregistrées via Sentinel-2 à la recherche de signaux d'anomalie précoces. La motivation et la littérature connexe sont documentées en détail dans [`research.md`](research.md).

---

## 3. Utilisateurs cibles et personas

| Persona | Description | Besoins principaux |
|---|---|---|
| **Petit oléiculteur** | Possède 1 à 30 ha d'oliveraies en Tunisie (Sfax, Sousse, Kairouan). Faible littératie numérique mais équipé d'un smartphone. | Diagnostic simple par photo, étapes suivantes claires, rappels. |
| **Gestionnaire de coopérative agricole** | Supervise des dizaines de fermes membres. A besoin d'une visibilité agrégée. | Tableaux de bord multi-parcelles, historique des traitements, rapports. |
| **Agronome / conseiller** | Expert de terrain accompagnant plusieurs agriculteurs. Vérifie les suggestions de l'IA. | Recommandations IA comme aide à la décision ; export PDF des diagnostics pour les dossiers clients. |

---

## 4. Vue d'ensemble du produit

OliveGuard est livré sous forme d'application web réactive (principale) et d'une application mobile Expo React-Native (MVP). Toutes les données transitent par un backend FastAPI qui héberge le moteur d'inférence ML et orchestre Firebase Firestore, Cloudinary, OpenWeather, Sentinel Hub et Google Generative AI.

![Tableau de bord](docs/screenshots/01-dashboard.png)

*Figure 1 — Tableau de bord : vue d'ensemble de la ferme avec graphique d'activité sur 7 jours, donut de distribution des maladies et aperçu de la santé par parcelle.*

Le tableau de bord présente à l'agriculteur un résumé en temps réel du nombre total de scans, du pourcentage de feuilles saines, des détections de maladies et de l'état de santé de chaque parcelle enregistrée (saine / à surveiller / anomalie / aucune donnée).

---

## 5. Fonctionnalités principales

### 5.1 Tableau de bord

L'écran d'accueil ([pages/Dashboard.tsx](pages/Dashboard.tsx)) agrège les données de toutes les parcelles et de tous les scans d'un utilisateur :

- **Indicateurs clés (KPIs) :** total des analyses, pourcentage de feuilles saines, nombre de détections de maladies, temps écoulé depuis le dernier scan.
- **Graphique d'activité sur 7 jours** (barres empilées Recharts) : scans quotidiens par classe de maladie.
- **Donut de santé de la plantation :** part de chaque classe dans les scans récents.
- **Aperçu de la santé des parcelles :** une carte par parcelle enregistrée avec badge de santé et dernière valeur NDVI.

La page est en lecture seule ; toutes les visualisations proviennent des collections `analysis_history`, `groves` et `alerts`.

### 5.2 Diagnostic IA des maladies

![Page Analyse](docs/screenshots/02-analysis.png)

*Figure 2 — Diagnostic IA : flux téléversement-et-analyse avec panneaux d'entrée et de résultats côte à côte.*

[pages/Analysis.tsx](pages/Analysis.tsx) est la page la plus importante du produit. L'agriculteur :

1. Sélectionne une photo de feuille d'olivier (glisser-déposer ou sélecteur de fichiers).
2. Épingle éventuellement l'emplacement de l'arbre via le composant `LocationPicker` (sélection de parcelle + clic pour placer un marqueur sur une carte satellite Leaflet).
3. Clique sur **Lancer l'analyse**, ce qui envoie l'image par POST à `/analyze` sur le backend FastAPI.
4. Reçoit en environ 200 ms : nom de la maladie, pourcentage de confiance, gravité (Aucune / Faible / Moyenne / Élevée), description, et 3 à 5 actions recommandées.
5. Peut cliquer sur **Obtenir un conseil IA** pour recevoir une recommandation détaillée générée par Gemini ainsi qu'un plan de traitement structuré en 5 à 7 étapes.
6. Révise les étapes IA dans une fenêtre modale de confirmation et les enregistre dans Firestore en tant que plan de traitement actif.
7. Peut exporter le diagnostic complet au format PDF via `utils/exportPdf.ts`.

Le backend détecte automatiquement à quelle parcelle appartient le scan en exécutant un test Shapely de point-dans-polygone contre les géométries de parcelles de l'utilisateur (server/main.py:281–301). Si le scan n'est pas sain, une alerte est créée automatiquement.

### 5.3 Gestion satellite et parcelles

![Carte satellite](docs/screenshots/03-satellite-map.png)

*Figure 3 — Gestion satellite et parcelles : liste des parcelles, légende des épingles de carte (Saine / Maladie / Traitée) et panneau de détail de parcelle avec widget météo.*

[pages/SatelliteMap.tsx](pages/SatelliteMap.tsx) est le centre géospatial de l'application. Elle prend en charge :

- **Enregistrement de parcelles :** tracer des polygones directement sur la carte satellite Esri World Imagery via [components/map/DrawPolygon.tsx](components/map/DrawPolygon.tsx) ; la superficie en hectares est calculée automatiquement avec Turf.js.
- **Marqueurs de scan** ([components/map/AnalysisMarker.tsx](components/map/AnalysisMarker.tsx)) : chaque scan avec données GPS apparaît sous forme de point coloré — **rouge** pour une maladie non traitée, **vert avec coche** pour les arbres sains ou traités avec succès. Les plans archivés masquent entièrement leur marqueur de la carte.
- **Polygones de santé des parcelles** ([components/map/GrovePolygon.tsx](components/map/GrovePolygon.tsx)) : la couleur du contour du polygone reflète l'état de santé calculé (vert / jaune / rouge / gris).
- **Séries temporelles NDVI / NDRE / EVI / NDMI** : à la demande, l'utilisateur peut cliquer sur **Synchroniser les 6 derniers mois** de données Sentinel-2 via Sentinel Hub (API CDSE). La série résultante est tracée dans [components/charts/VITimeSeriesChart.tsx](components/charts/VITimeSeriesChart.tsx).
- **Superposition cartographique NDVI :** une image d'indice de végétation colorisée peut être activée en superposition sur la parcelle pour toute date mise en cache.
- **Widget météo** ([components/WeatherWidget.tsx](components/WeatherWidget.tsx)) : conditions actuelles + prévisions à 5 jours au centroïde de la parcelle via OpenWeather.

### 5.4 Planification et suivi des traitements

![Traitements](docs/screenshots/04-treatments.png)

*Figure 4 — Plans de traitement : plans actifs, terminés et archivés côte à côte, avec coordonnées de l'arbre et barres de progression des étapes.*

[pages/Treatments.tsx](pages/Treatments.tsx) est l'endroit où l'agriculteur exécute ce que l'IA recommande. La page comporte deux onglets :

- **Onglet Plans.** Liste chaque plan de traitement avec le nom de la parcelle, le nom de la maladie, le badge d'état (**Actif** / **Terminé** / **Archivé**), les coordonnées GPS de l'arbre ciblé, la barre de progression et un lien « Voir sur la carte » qui renvoie directement à la page ScanDetail de cet arbre.
- **Onglet Journal de traitement.** Journal libre de toute activité de terrain (pulvérisation, fertilisation, taille, irrigation, traitement biologique, autre) avec capture automatique de la météo au centroïde de la parcelle.

Détails clés du flux :

- Chaque plan se déplie pour afficher ses 4 à 7 étapes avec titre, description, date d'échéance (code couleur : vert = à l'heure, jaune = dû aujourd'hui, rouge = en retard), priorité, produit, quantité.
- Les étapes doivent être complétées **dans l'ordre** (le backend l'impose séquentiellement dans server/main.py:1413–1421).
- Compléter une étape ouvre une fenêtre modale pour ajouter des notes, téléverser une photo vers Cloudinary et enregistrer le produit/la quantité. Les coordonnées GPS de complétion sont capturées et la **distance par rapport au point de scan d'origine** est calculée via la formule de haversine puis stockée.
- Lorsque toutes les étapes d'un plan sont marquées comme faites, un bouton vert **Terminer le traitement** apparaît. En le cliquant, le plan passe à l'état `completed` (terminé).
- Une fois terminé, un plan peut être **archivé**. Les plans archivés sont masqués de la carte satellite afin que l'agriculteur puisse garder sa carte visuellement propre après que les arbres ont été guéris, tandis que l'enregistrement du scan sous-jacent reste visible dans l'Historique et dans ScanDetail à des fins d'audit.
- Désarchiver restaure le plan à l'état terminé et réaffiche le marqueur.

### 5.5 Historique et détail des scans

![Historique](docs/screenshots/05-history.png)

*Figure 5 — Historique : grille réactive de cartes regroupant tous les scans avec image, nom de la maladie, badge de gravité, confiance et un extrait de description.*

[pages/History.tsx](pages/History.tsx) liste tous les scans passés avec de puissants filtres : recherche plein texte, préréglage de date (aujourd'hui / semaine / mois) ou plage personnalisée, gravité, et état de santé (sain / malade / tout). Cliquer sur n'importe quelle carte mène à [pages/ScanDetail.tsx](pages/ScanDetail.tsx), qui affiche :

- L'image originale de la feuille avec l'étiquette de maladie et le pourcentage de confiance.
- La description complète, les recommandations numérotées.
- Les métadonnées : date du scan, parcelle, GPS, identifiant du scan.
- Une carte Leaflet épinglée précisément à l'emplacement du scan avec la superposition du polygone de parcelle.
- Actions : **Exporter en PDF**, **Voir le plan de traitement** (lien profond vers Treatments), **Retour à l'historique**.

### 5.6 Alertes

Un sous-système d'alertes indépendant (backend dans `server/anomaly.py` et le bloc d'alertes météo dans `main.py`) génère quatre types d'alertes :

- **Détection de maladie** — chaque fois qu'un scan non sain est créé.
- **Déclin des indices de végétation (VI decline)** — détection d'anomalie basée sur le z-score sur des références NDVI/NDRE glissantes.
- **Alertes météorologiques** — gel (<2 °C), stress thermique (>40 °C), humidité élevée (>85 % — risque fongique), vent fort (>13,9 m/s).

Les utilisateurs peuvent configurer des seuils de gravité, des heures calmes, des parcelles mises en sourdine et des bascules par type. Les jetons push Expo sont enregistrés pour l'application mobile afin que les alertes puissent se déclencher même lorsque l'utilisateur ne regarde pas l'application.

### 5.7 Inspections UAV

[pages/UAVInspections.tsx](pages/UAVInspections.tsx) est le module de gestion des missions de drone, faisant le lien entre la détection d’anomalies satellitaires et le diagnostic au niveau du terrain. Lorsqu’une alerte de déclin VI ou météorologique se déclenche pour une parcelle, l’agriculteur peut créer une mission d’inspection UAV directement depuis le panneau d’alertes.

**Web (disposition maître–détail en ligne) :**

La page utilise une grille responsive à trois colonnes. La colonne 1 affiche les alertes en attente avec une action « Créer une mission » en un clic. La colonne 2 liste toutes les cartes d’inspection (défilables, groupées par récence). Lorsqu’une carte est sélectionnée, la colonne 2 se compresse et un panneau de détail s’ouvre en colonne 3 affichant :

- **Statut du cycle de vie** — quatre boutons (Planifié → En cours → Terminé / Annulé) avec l’état actif mis en évidence.
- **Pipeline de traitement** — quatre boutons de statut (Non téléversé → Téléversé → En traitement → Révisé).
- **Résumé des résultats** — cartes de statistiques (Arbres analysés, Anomalies, Sains, Confiance moy.) plus des champs de formulaire éditables et une action Enregistrer le résumé.
- **Téléversement d’artefacts** — champ d’upload pour joindre des orthomosaïques, rapports ou images ; les artefacts sont enregistrés dans Firestore avec leurs métadonnées (nom de fichier, type MIME, taille, source, horodatage).
- **Liste des artefacts existants** — chaque artefact affiche un badge de statut (téléversé / en traitement / révisé).
- **Notes** — notes textuelles libres de mission.

**Mobile (écran de détail navigable) :**

[oliveguard-mobile/app/mission-detail.tsx](oliveguard-mobile/app/mission-detail.tsx) est un écran dédié pushé via Expo Router. Il reflète toutes les sections du panneau de détail web plus des sources d’upload spécifiques au mobile : Caméra (via `expo-image-picker`), Galerie et Sélecteur de documents. Les fichiers en attente sont listés avant enregistrement avec des boutons de suppression individuels. Le retour haptique confirme les changements de statut et les sauvegardes réussies.

**Modèle de données — collection `uav_inspections` :**

| Champ | Type | Description |
|---|---|---|
| `groveId` | string | Parcelle cible |
| `groveName` | string | Nom de parcelle dénormalisé |
| `status` | `planned \| in_progress \| completed \| cancelled` | Étape du cycle de vie |
| `processingStatus` | `not_uploaded \| uploaded \| processing \| reviewed` | Étape du pipeline d’artefacts |
| `plannedDate` | chaîne ISO | Date de vol planifiée |
| `triggerAlertId` | string? | Alerte d’origine (si créée depuis le panneau d’alertes) |
| `artifacts` | `InspectionArtifact[]` | Fichiers téléversés avec métadonnées |
| `resultsSummary` | `InspectionResultsSummary?` | Arbres analysés, nombre d’anomalies, sains, confiance |
| `notes` | string | Notes textuelles de mission |
| `createdAt` | Firestore Timestamp | Horodatage de création |

---

## 6. Spécifications IA / ML

### 6.1 Modèle de détection des maladies

| Propriété | Valeur |
|---|---|
| Backbone | EfficientNetB0 (pré-entraîné sur ImageNet) |
| Attention | CBAM (canal + spatial) |
| Tête de classification | GAP → BN → Dense(256) → Dense(128) → Softmax(3) |
| Fonction de perte | CategoricalCrossentropy avec label smoothing 0,1 |
| Entraînement | Dégel progressif en 3 phases (tête → partiel → complet) |
| Entrée | RGB 224×224, pixels bruts [0, 255] (EfficientNetB0 normalise en interne) |
| Jeu de données | ~3 400 images de feuilles d'olivier, 3 classes |
| **Précision en test** | **95,74 %** |
| **Meilleure précision en validation** | **99,26 %** |
| Latence d'inférence | ~200 ms / image (FastAPI + TensorFlow sur CPU) |
| Classes | Saine · Œil-de-Paon (*Spilocaea oleagina*) · Aculus olearius |

Le notebook d'entraînement se trouve dans `ml/olive_disease_training.ipynb` et est conçu pour Google Colab avec GPU. Le fichier de modèle final `server/models/olive_model_best.keras` est chargé au démarrage de FastAPI.

### 6.2 Recommandations de traitement intelligentes

L'endpoint `/smart-recommendation` compose une requête à partir de : nom de la maladie, confiance, gravité, météo actuelle, saison, historique récent de la parcelle et tendance NDVI la plus récente. Il appelle **Google Generative AI (Gemini 2.0 Flash)** et analyse une réponse JSON structurée contenant `advice` (texte narratif) et `steps` (tableau de `{title, description, dayOffset, priority}`). Une base de connaissances locale déterministe (playbooks de maladies codés en dur) sert de solution de repli si Gemini est indisponible ou limité par un quota.

### 6.3 Analyse satellitaire de la végétation

Les données Sentinel-2 sont récupérées via l'API Process de Sentinel Hub contre le Copernicus Data Space Ecosystem. Pour chaque polygone de parcelle, le backend calcule :

- **NDVI** — vigueur générale
- **NDRE** — stress chlorophyllien / azote
- **EVI** — verdure corrigée de l'atmosphère
- **NDMI** — humidité de la canopée

Les pixels nuageux sont masqués via la couche de classification de scène (Scene Classification Layer) de Sentinel-2 avant le calcul des statistiques. Les résultats sont mis en cache dans une sous-collection Firestore `groves/{id}/vi_timeseries` afin que les lectures répétées soient gratuites. Un simple détecteur d'anomalies par z-score compare les 3 lectures les plus récentes à une référence glissante de 90 jours et déclenche une alerte `vi_decline` si l'écart dépasse 2 σ.

---

## 7. Stack technique

| Couche | Technologie |
|---|---|
| Frontend | React 19, TypeScript 5, Vite 6, React Router 7 |
| Cartographie | Leaflet 1.9 + React-Leaflet 5, Turf.js |
| Graphiques | Recharts 3 |
| Styles | Tailwind CSS (palette personnalisée « olive », mode sombre complet) |
| Icônes | Lucide React |
| Validation | Zod |
| Backend | FastAPI + Uvicorn (Python ≥ 3.10) |
| ML | TensorFlow / Keras, EfficientNetB0 + CBAM |
| Géospatial | Shapely, SDK Sentinel Hub |
| Stockage d'images | Cloudinary |
| Base de données | Firebase Firestore |
| Authentification | Firebase Authentication |
| APIs externes | OpenWeather, Google Generative AI (Gemini 2.0 Flash), Sentinel Hub (CDSE) |
| Notifications (web) | Sonner — notifications toast avec couleurs riches et bouton de fermeture |
| Notifications (mobile) | react-native-toast-message — notifications snackbar non bloquantes |
| Mobile | Expo 54 + React Native 0.81 + Expo Router 6 + Zustand (partage le backend Firebase) |

---

## 8. Modèle de données (Firestore)

| Collection | Rôle | Champs clés |
|---|---|---|
| `users` | Profil utilisateur et préférences de notification | `pushToken`, `notificationPrefs` |
| `groves` | Parcelles d'oliveraies enregistrées | `userId`, `name`, `geometry` (Polygone GeoJSON), `areaHectares`, `healthStatus`, `lastNdvi` |
| `groves/{id}/vi_timeseries` | Statistiques Sentinel-2 mises en cache par date | `date`, `ndvi/ndre/evi/ndmi` {mean,min,max,std}, `cloudCoverage` |
| `analysis_history` | Chaque scan de maladie | `diseaseName`, `confidence`, `severity`, `imageUrl`, `location`, `groveId`, `timestamp` |
| `treatment_plans` | Plans générés par IA ou manuels | `groveId`, `diseaseName`, `analysisId`, `status` (active/completed/archived), `scanLocation` |
| `treatment_plans/{id}/steps` | Étapes individuelles | `title`, `dueDate`, `completed`, `product`, `quantity`, `photoUrl`, `completionLocation`, `distanceFromScan` |
| `treatment_logs` | Activités de terrain consignées manuellement | `treatmentType`, `product`, `quantity`, `weather`, `photoUrl` |
| `alerts` | Alertes maladie, déclin VI et météo | `type`, `severity`, `message`, `groveId`, `read` |
| `uav_inspections` | Missions d’inspection par drone | `groveId`, `groveName`, `status`, `processingStatus`, `plannedDate`, `triggerAlertId`, `artifacts[]`, `resultsSummary`, `notes`, `createdAt` |

---

## 9. Surface de l'API backend

Le backend FastAPI expose ~25 endpoints regroupés par domaine :

**Diagnostic et IA**
- `POST /analyze` — téléverser une image de feuille, exécuter l'inférence TF, persister dans `analysis_history`, détecter automatiquement la parcelle, déclencher des alertes.
- `POST /smart-recommendation` — conseil narratif généré par Gemini + étapes de traitement structurées.

**Satellite et santé des parcelles**
- `GET /groves/{id}/ndvi-timeseries` — série NDVI/NDRE/EVI/NDMI sur 6 mois.
- `GET /groves/{id}/ndvi-map?date=` — superposition raster NDVI colorisée.
- `POST /groves/{id}/sync-satellite` — récupérer et mettre en cache 6 mois de statistiques Sentinel-2.
- `GET /groves/{id}/health` — état de santé calculé de la parcelle.
- `GET /groves/{id}/timeline` — chronologie unifiée anti-chronologique des scans, logs, alertes et étapes.

**Plans de traitement**
- `POST /treatment-plans/ai-generate` — prévisualiser les étapes générées par IA (non persistées).
- `POST /treatment-plans/confirm` — persister le plan révisé par l'agriculteur.
- `GET /treatment-plans` — lister les plans d'un utilisateur.
- `PUT /treatment-plans/{id}/steps/{stepId}` — mettre à jour / terminer une étape.
- `POST /treatment-plans/{id}/steps/{stepId}/upload-photo` — téléversement Cloudinary.
- `DELETE /treatment-plans/{id}/steps/{stepId}` — supprimer une étape.
- `PUT /treatment-plans/{id}/complete` — l'agriculteur confirme la complétion du plan.
- `PUT /treatment-plans/{id}/archive` — masquer doucement de la carte.
- `PUT /treatment-plans/{id}/unarchive` — restaurer.
- `DELETE /treatment-plans/{id}` — suppression définitive.

**Journaux de traitement**
- `POST /treatment-logs` — entrée manuelle (capture automatiquement la météo).
- `GET /treatment-logs` — liste avec filtre optionnel par parcelle.

**Alertes et météo**
- `GET /alerts` — lister les alertes d'un utilisateur.
- `PUT /alerts/{id}/read` — marquer comme lu.
- `POST /weather/check-alerts` — évaluer la météo actuelle au niveau d'une parcelle et déclencher des alertes.
- `GET /weather?lat&lon` — conditions actuelles + prévisions à 5 jours.

**Préférences utilisateur**
- `POST /users/push-token` — enregistrer le jeton push Expo.
- `GET/PUT /users/{id}/preferences` — préférences de notification.

---

## 10. Récemment livré (points forts de la v1.0)

Cette section documente les itérations d'ingénierie les plus récentes.

### 10.1 v1.0 — UAV, Notifications et polish mobile

- **Module complet d'inspection UAV (web).** Remplacement du stub précédent par une disposition maître–détail en ligne. Panneau d'alertes → liste de missions → panneau de détail cohabitent dans une seule grille responsive avec des zones de défilement indépendantes. Les statuts de cycle de vie et de traitement sont gérés via des grilles de boutons avec mise en évidence. Résumé des résultats, téléversement d'artefacts et notes sont intégrés directement dans le panneau de détail — aucune surcouche plein écran ni modale.
- **Écran de détail de mission UAV (mobile).** Nouvel écran navigable par push (`mission-detail.tsx`) via Expo Router avec toutes les sections de détail : boutons de cycle de vie, boutons de traitement, résumé des résultats avec champs éditables, upload via Caméra / Galerie / Sélecteur de documents, liste de fichiers en attente avec suppression individuelle, liste d'artefacts enregistrés, et notes. Retour haptique via `expo-haptics` à chaque changement de statut et sauvegarde.
- **Système de notifications toast.** Remplacement de tous les appels natifs `alert()` du navigateur sur le web par des toasts **Sonner** (`toast.error`, `toast.warning`, `toast.info`, `toast.success`) pour des retours non bloquants et rejetables. Sur mobile, remplacement des appels `Alert.alert` de type notification par des snackbars **react-native-toast-message** sur tous les écrans (diagnostic, traitements, journal de traitement, UAV, paramètres). Les dialogues de confirmation nécessitant un choix de l'utilisateur (Supprimer une parcelle, Déconnexion, Annuler une étape, Vider le cache) restent en `Alert.alert` natif pour une friction intentionnelle.
- **Restructuration de l'écran Plus (mobile).** Suppression du wrapper `SafeAreaView` qui créait des bandes grises entre l'en-tête de l'onglet et le contenu. Refonte de la carte de profil avec un avatar circulaire affichant les initiales de l'utilisateur, un badge de rôle « Farm Manager », et un pied de page avec icône Sprout. Groupement propre des sections avec labels en majuscules.

### 10.2 v0.9 — Suivi des traitements et précision cartographique

- **Marqueurs de carte sensibles aux traitements.** Les marqueurs de scan sur la carte satellite deviennent désormais verts avec une coche lorsque le plan de traitement associé atteint l'état `completed`. Une nouvelle entrée « Traitée » a été ajoutée à la légende à côté de « Saine » et « Maladie ».
- **Archivage des plans.** Les plans terminés peuvent être archivés pour masquer le marqueur correspondant de la carte satellite, offrant à l'agriculteur un moyen de garder la carte visuellement propre une fois les arbres guéris. Les plans archivés peuvent être désarchivés pour restaurer le marqueur. La page ScanDetail affiche toujours l'emplacement du scan indépendamment du statut d'archivage, de sorte que la piste d'audit de l'historique est préservée.
- **Confirmation manuelle « Terminer le traitement ».** Auparavant, les plans passaient automatiquement à `completed` dès que la dernière étape était marquée comme faite. Cela provoquait un saut d'UX surprenant. Désormais, un bouton vert visible apparaît dans la carte du plan une fois toutes les étapes terminées, et l'agriculteur confirme explicitement la complétion.
- **Repli de résolution plan ↔ scan.** Les anciens plans dans Firestore étaient enregistrés sans `analysisId`. La page Treatments se replie désormais sur une correspondance par `groveId` + `diseaseName` lorsque `analysisId` est manquant, afin que les liens profonds « Voir sur la carte » fonctionnent même pour les données héritées.
- **Correction du placement des épingles de carte.** Les marqueurs `divIcon` de Leaflet étaient rendus avec un décalage d'environ 2 px par rapport à leurs coordonnées GPS réelles car le div interne utilisait le dimensionnement par défaut `content-box` (largeur 28 px + bordure 2 px = 32 px rendus). L'ajout de `box-sizing: border-box` et d'un `popupAnchor` correct fait reposer les marqueurs exactement sur le point GPS enregistré. Le même correctif a été appliqué à [pages/ScanDetail.tsx](pages/ScanDetail.tsx).
- **Complétion d'étape consciente du GPS.** Lorsque l'agriculteur termine une étape sur le terrain, l'application capture le GPS de l'appareil et calcule la distance de haversine par rapport à l'emplacement du scan d'origine. Les distances ≤ 50 m sont affichées en vert, > 50 m en orange, donnant à l'agriculteur un retour sur le fait qu'il a bien atteint l'arbre ciblé.
- **Génération de plans de traitement IA avec révision de l'agriculteur.** L'IA n'engage plus automatiquement un plan ; l'agriculteur révise les 5 à 7 étapes dans une fenêtre modale de confirmation et peut éditer les titres, descriptions et horaires avant d'enregistrer.

---

## 11. Feuille de route

**v1.0 — Mise en production**
- Étendre le classificateur de maladies au-delà de 3 classes (ajouter *Xylella fastidiosa* et *Verticillium dahliae* selon les priorités de `research.md`).
- Localisation complète en arabe et en français (chaînes d'UI + exports PDF).
- Flux mobiles offline-first : mise en cache du dernier scan, mise en file d'attente des téléversements au retour de la connectivité.
- Durcir les règles de sécurité Firestore et ajouter des tests d'intégration de bout en bout.

**v1.1 — Intégration multi-échelle (pont avec la recherche)**
- Implémenter l'architecture à trois niveaux proposée dans `research.md` : anomalie Sentinel-2 → mission UAV ciblée → diagnostic au niveau de la feuille.
- Détection d'anomalie temporelle à l'aide de TCN/LSTM sur des séquences NDVI/NDRE/NDMI.
- Boucle de rétroaction par apprentissage actif : les diagnostics confirmés au niveau de la feuille ré-étiquettent les pixels satellitaires pour le ré-entraînement.

**v1.2 — Fonctionnalités coopératives**
- Comptes coopératifs partagés : un gestionnaire supervise plusieurs sous-comptes agriculteurs.
- Tableau de bord d'agronome pour surveiller plusieurs comptes agriculteurs avec des flux de triage.
- Rapports coopératifs exportables (PDF/CSV) pour la traçabilité et les audits de certification.

---

## 12. Limitations et risques connus

| Risque | Impact | Mitigation |
|---|---|---|
| Seulement 3 classes de maladies prises en charge | Faux négatifs pour les maladies hors du jeu d'entraînement | Afficher clairement la « confiance » et les avertissements « hors distribution » ; étendre le jeu de données en v1.0. |
| La résolution Sentinel-2 de 10 m est grossière pour des arbres individuels | Le NDVI peut moyenner un arbre avec le sol environnant | Le niveau UAV de la feuille de route v1.1 fournit une imagerie à l'échelle centimétrique lors du déclenchement d'anomalie. |
| Coût de l'API Gemini à l'échelle | Dérive budgétaire si l'usage augmente | Mise en cache agressive des prompts, base de connaissances locale de secours déjà en place. |
| Quotas du niveau gratuit Firebase | Limitation à >50 k lectures par jour | Migrer les chemins de lecture lourds vers les bundles Firestore ou la mise en cache ; surveiller via le tableau de bord Firebase. |
| Jeu d'entraînement restreint (~3 400 images) | Risque de sur-apprentissage à des éclairages/arrière-plans spécifiques | Augmentation de données, TTA à l'inférence, expansion planifiée du jeu de données avec des photos de terrain issues de l'application elle-même (apprentissage actif). |

---

## 13. Annexe — Exécution locale

```bash
# Frontend (serveur de dev Vite sur http://localhost:3000)
npm install
npm run dev

# Backend (FastAPI sur http://localhost:8000)
cd server
pip install -r requirements.txt
python main.py
```

Les variables d'environnement requises sont documentées dans [`README.md`](README.md). Un fichier de modèle entraîné à `server/models/olive_model_best.keras` est requis pour l'inférence ; il est produit en exécutant `ml/olive_disease_training.ipynb` dans Google Colab (runtime GPU recommandé) et en téléchargeant la sortie.

---

*Fin du document.*
