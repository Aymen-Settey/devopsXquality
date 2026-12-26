# Fiche de cadrage — OliveGuard

**Module :** DevOps & IaC × Qualité du Logiciel — ISAMM, 3INLOG, 2026-2027
**Dépôt :** `devopsXquality` (GitHub) — référence figée : tag `v0-baseline`

## 1. L'application

| | |
|---|---|
| **Nom** | OliveGuard — détection des maladies de l'olivier par IA |
| **Origine** | Projet de fin d'année (PFA), 2ᵉ année INLOG, 2025-2026 |
| **Auteur initial** | Aymen Settey (membre A) |
| **Stack** | Frontend React 19 + Vite + TypeScript · API Python FastAPI · modèle TensorFlow (EfficientNetB0 + CBAM) · persistance Firestore + Firebase Auth · images sur Cloudinary · API externes Sentinel Hub, OpenWeather, Gemini |
| **Construction** | `npm` (frontend), `pip` (backend) |

**Fonctions (périmètre figé, aucun ajout) :** diagnostic d'une feuille par photo, historique des analyses, carte satellite des parcelles (indices de végétation), suivi des traitements, inspections par drone, alertes météo.

## 2. Taille (mesurée sur `v0-baseline`)

| | Fichiers | Lignes | Éléments |
|---|---|---|---|
| Frontend (TS/TSX) | 29 | 9 526 | 21 composants/pages React, 68 interfaces/types |
| Backend (Python) | 28 | 5 836 | 19 classes, 49 endpoints REST |
| **Total** | **57** | **≈ 15 400** | — |

## 3. Périmètre retenu

- **Inclus :** application web React et API FastAPI.
- **Exclus :** application mobile Expo, notebook d'entraînement du modèle, rapport du PFA.
- **Persistance et orchestration :** Firestore et Firebase Auth sont des services cloud. Ils seront exécutés localement par la **Firebase Emulator Suite** (Firestore + Auth), en conteneur, avec un volume de persistance. `docker compose up` démarrera donc trois services : frontend, API, base de données. Les services externes (Cloudinary, Sentinel Hub, OpenWeather, Gemini) seront remplacés par des simulations, activées par variable d'environnement, en CI et en démonstration. **Nous demandons la validation explicite de ce choix.**

## 4. État DevOps initial

| Point | État |
|---|---|
| Gestion de versions | 8 commits, un seul auteur, sans convention ni pull request ; ~40 fichiers jamais commités ; une clé privée Firebase présente dans l'historique. |
| Tests | Aucun test versionné, aucune mesure de couverture. |
| Conteneurisation | Aucune : installation manuelle, dépendances Python non figées, cinq comptes cloud nécessaires. |
| CI/CD | Aucun pipeline ; application jamais déployée hors du poste du développeur. |
| Documentation | Un README partiellement obsolète (port, variables, pages) ; pas de guide de contribution. |

Détail : `docs/audit-devops.md`.

## 5. Caractéristiques ISO/IEC 25010:2023 retenues

| Caractéristique | Pourquoi |
|---|---|
| **Maintenabilité** | ≈ 15 400 lignes sans aucun test, avec des fichiers très volumineux (`Settings.tsx` 1 732 lignes, `Treatments.tsx` 1 197, `routers/treatments.py` 733) : l'analysabilité, la testabilité et la modifiabilité sont les plus exposées. |
| **Sécurité** | L'application gère des comptes et des données d'exploitation. Quatre secrets ont été commités dans l'historique de l'ancien dépôt (dont la clé privée d'un compte de service), et la configuration Vite prévoit d'injecter une clé d'API dans le bundle client. |
| **Fiabilité** | L'utilisateur s'appuie sur le diagnostic pour traiter ses arbres. L'API dépend de cinq services externes et n'a ni contrôle de santé ni journalisation structurée. |
| **Capacité d'interaction** (accessibilité) | Le public visé (agriculteurs) n'est pas forcément à l'aise avec le numérique et utilise l'application sur le terrain. C'est mesurable automatiquement (Lighthouse, axe-core). Le choix sera confirmé par le questionnaire. |

**Qualité à l'usage** (modèle distinct) : satisfaction (échelle SUS) et efficience (temps par tâche), mesurées sur l'environnement de staging.

Outils de mesure prévus : SonarQube (ISO 5055), Radon / Lizard / cohesion (métriques orientées objet, Python), Lighthouse et axe-core (web), métriques DORA.

## 6. Équipe

Chaque membre porte un pilier DevOps et une caractéristique de qualité, et écrit l'étape de CI qui contrôle sa caractéristique.

| Membre | Pilier DevOps | Qualité |
|---|---|---|
| **A — Aymen Settey** (**chef de projet**) | Workflow Git, CI/CD, Quality Gate, DORA | Capacité d'interaction, qualité à l'usage |
| **L — Ala Eddine Guidara** | Conteneurs, IaC, déploiement, supervision | Fiabilité |
| **K — Khouloud Hammadi** | Analyse reproductible, tests en CI | Maintenabilité (backend) |
| **M — Malek Fitouri** | DevSecOps | Sécurité, maintenabilité (frontend) |
