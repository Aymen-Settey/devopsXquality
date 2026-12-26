# Interprétation v0 — Sécurité et maintenabilité du frontend

**Rédaction :** A (Aymen Settey), à partir de la section 3 du contrat (M, Malek Fitouri) · **Version mesurée :** tag `v0-baseline` · **Mesures :** 01/12/2026 (`docs/mesures/v0/`)
**Caractéristiques :** sécurité (confidentialité, intégrité, résistance) et maintenabilité (modularité, analysabilité, testabilité), ISO/IEC 25010:2023. Seuils : contrat qualité, § 3.

## 1. Synthèse

| Métrique | Valeur v0 | Outil | Sous-caractéristique | Seuil v1 |
|---|---|---|---|---|
| Secrets dans l'historique | **4** | Gitleaks 8.24.2 | confidentialité | 0 |
| Paquets npm vulnérables, HIGH ou CRITICAL | **19** (25 au total) | `npm audit` | intégrité | 0 |
| Failles du dépôt, CRITICAL et HIGH | **3** et **27** (51 au total) | Trivy 0.58.2 | intégrité | 0 critical, 0 high corrigeable |
| Failles des paquets Python | **316** dans 32 paquets | pip-audit | intégrité | 0 corrigeable |
| Vulnérabilités dans notre code | **12**, note E | SonarQube 26.11 | intégrité, résistance | 0 |
| Erreurs de typage | **10** | `tsc --noEmit` | analysabilité | 0 |
| Fonctions TypeScript de CCN > 15 | **12**, maximum 48 | Lizard 1.26.1 | modularité | ≤ 4, maximum ≤ 30 |
| Couverture des tests frontend | **0 %** | — | testabilité | ≥ 60 % sur 3 modules |

**Lecture en une phrase.** Le risque le plus grave n'est pas dans le code écrit par l'équipe, mais autour : une clé d'administration publiée dans l'historique et des dépendances que personne ne suivait.

## 2. Détail par métrique

- **Secrets : 4.** La clé privée du compte de service Firebase (2 fois), une clé d'API web et un secret de `server/.env`. La première donne un accès administrateur à toutes les données. Elle est restée valable **284 jours** après sa publication (`dora.md`) : retirer un fichier de Git ne révoque pas la clé.
- **npm : 19.** 4 paquets vulnérables sur 25 sont des choix directs (`pptxgenjs`, `react-router-dom`, `vite`, `zod`) ; les 21 autres sont des dépendances indirectes. Deux paquets déclarés, `pptxgenjs` et `@google/genai`, ne sont importés par aucun fichier TypeScript.
- **Trivy et npm audit mesurent la même chose** en v0 : Trivy ne lit que `package-lock.json`, car `requirements.txt` n'a pas de versions. Les deux nombres ne s'additionnent pas. Trivy compte des failles, `npm audit` compte des paquets.
- **pip-audit : 316.** 9 paquets en portent 82,6 % (`docs/analyse/pareto-securite-frontend.md`). Une faille compte une fois par paquet installé : ce nombre mesure un retard de mise à jour, pas 316 façons d'attaquer l'application.
- **SonarQube : note E pour 3 causes.** 10 des 12 vulnérabilités viennent d'un seul fichier, `server/seed.py`, un script de données de démonstration où l'aléa n'a aucun rôle de sécurité. Les deux autres : l'API écoute sur toutes les interfaces (`server/main.py`), et la feuille de style de Leaflet est chargée depuis un CDN sans contrôle d'intégrité (`index.html`). La note est donc plus sévère que le risque réel.
- **Complexité : 4 fichiers portent 81 % de l'excès**, `Settings.tsx` en tête. Sans test, les découper est risqué.

## 3. Limites de la mesure

- **Gitleaks porte sur l'ancien dépôt.** Le nouveau repart d'un commit propre : il ne contient plus ces secrets.
- **Les bases de failles évoluent chaque jour.** La même version du code donne plus de failles en janvier qu'en décembre. v0 et v1 doivent être comparées avec la date de mesure.
- **Ces outils ne testent pas l'application en marche.** Le contrôle d'accès de l'API n'est pas mesuré ici. La fuite de la clé OpenWeather dans une erreur 500 a été trouvée par la mesure de tolérance aux pannes, pas par ces outils (`fiabilite.md`).
