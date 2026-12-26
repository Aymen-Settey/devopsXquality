# Analyze — Ishikawa : sécurité et frontend

**Responsable :** A (Aymen Settey) · **Version analysée :** tag `v0-baseline` · **Phase DMAIC :** Analyze (§3.2)

Deux défauts dominants :
1. **Des secrets et des dépendances vulnérables sont livrés sans que personne ne le voie** : 4 secrets dans l'historique, 19 failles npm HIGH ou CRITICAL, 316 failles Python, 12 vulnérabilités Sonar.
2. **Le frontend ne peut pas être modifié sans risque** : 12 fonctions de CCN > 15 (maximum 48), 10 erreurs de typage, 10 bugs Sonar, 0 test.

Catégories : 6M adaptés au logiciel, les mêmes que `ishikawa-backend.md` et `ishikawa-fiabilite.md`.

## 1. Secrets et dépendances vulnérables

```mermaid
flowchart LR
    subgraph Methodes["Méthodes"]
        M1["Aucune revue avant intégration"]
        M2[".gitignore ajouté après les secrets"]
    end
    subgraph MainOeuvre["Main-d'œuvre"]
        O1["Un seul auteur, aucun responsable sécurité"]
    end
    subgraph Milieu["Milieu"]
        E1["5 services cloud, donc 5 jeux de clés"]
    end
    subgraph Matiere["Matière"]
        C1["Dépendances Python sans version"]
        C2["2 paquets npm jamais importés"]
    end
    subgraph Moyens["Moyens"]
        T1["Ni Gitleaks, ni audit, ni CI"]
    end
    subgraph Mesure["Mesure"]
        X1["Failles jamais comptées avant ce projet"]
    end
    Methodes --> D1
    MainOeuvre --> D1
    Milieu --> D1
    Matiere --> D1
    Moyens --> D1
    Mesure --> D1
    D1(["Failles livrées sans être vues<br/>4 secrets · 19 npm · 316 Python"])
```

| Catégorie | Cause | Fait vérifiable | Pratique DevOps corrective |
|---|---|---|---|
| Méthodes *(organisationnelle)* | **Aucune revue** : personne n'a vu la clé privée entrer dans le dépôt | 0 PR, 0 revue ; clé retirée puis **réintroduite** deux mois plus tard dans un lot de 158 fichiers (`dora.md`) | **Revue de code** et petites PR (PA-01) |
| Méthodes | **`.gitignore` complété après le premier commit** | `server/.env` commité dans `914e580`, retiré dans `e903512` (`dora.md`) | **Gitleaks bloquant** en CI et push protection GitHub (PA-24) |
| Main-d'œuvre *(organisationnelle)* | **Aucun responsable de la sécurité** | 8 commits, un seul auteur (`dora.md`) | **DevSecOps** : la sécurité devient un contrôle automatique de chaque PR (PA-24 à PA-27) |
| Milieu | **5 services cloud**, chacun avec ses clés | Firebase, Cloudinary, Sentinel Hub, OpenWeather, Gemini (`audit-devops.md`, §1) | `server/.env.example` sans valeur, émulateur Firebase local (PA-11) |
| Matière | **Dépendances Python sans version** : on ne sait pas quelle version auditer | Aucune version figée dans `server/requirements.txt` ; 316 failles dans 32 paquets installés | **Versions figées et auditées** : `server/requirements.lock` (PA-26) |
| Matière | **Dépendances npm inutiles** | `pptxgenjs` et `@google/genai` déclarés, importés par aucun fichier TypeScript (`git grep` sur le tag) ; `pptxgenjs` est lui-même signalé HIGH (`npm-audit.json`) | Retrait des paquets inutilisés, Dependabot (PA-25) |
| Moyens | **Aucun outil de contrôle** | Aucun dossier `.github/` dans l'ancien dépôt (`dora.md`) | **CI** avec Gitleaks, `npm audit`, `pip-audit` et Trivy bloquants (PA-27) |
| Mesure | **Failles jamais comptées** | Première mesure le 01/12/2026 (`docs/mesures/v0/securite/`) | Seuils du contrat, vérifiés à chaque PR (PA-03) |

## 2. Frontend risqué à modifier

```mermaid
flowchart LR
    subgraph Methodes["Méthodes"]
        M1["Une page = un seul composant"]
        M2["Aucune revue de code"]
    end
    subgraph MainOeuvre["Main-d'œuvre"]
        O1["Pas de culture de test"]
    end
    subgraph Milieu["Milieu"]
        E1["Date de soutenance prioritaire"]
    end
    subgraph Matiere["Matière"]
        C1["Jusqu'à 45 états dans un composant"]
        C2["Typage affaibli par any"]
    end
    subgraph Moyens["Moyens"]
        T1["Ni Vitest, ni ESLint, ni mode strict"]
    end
    subgraph Mesure["Mesure"]
        X1["Complexité et types jamais vérifiés"]
    end
    Methodes --> D2
    MainOeuvre --> D2
    Milieu --> D2
    Matiere --> D2
    Moyens --> D2
    Mesure --> D2
    D2(["Frontend risqué à modifier<br/>CCN max 48 · 10 erreurs de type · 0 test"])
```

| Catégorie | Cause | Fait vérifiable | Pratique DevOps corrective |
|---|---|---|---|
| Méthodes | **Chaque page est un seul composant** qui porte données, règles et affichage | `Settings.tsx` : 1 732 lignes, fonction de CCN 48 ; `Treatments.tsx` : 1 197 lignes | Découpage en composants, après les tests (PA-31) |
| Méthodes *(organisationnelle)* | **Aucune revue** | 0 PR, 0 revue (`dora.md`) | **Revue de code** (PA-01) |
| Main-d'œuvre *(organisationnelle)* | **Pas de culture de test** | Aucun script `test` dans `package.json` ; D-03 (`audit-devops.md`) | **Tests automatisés** exigés à chaque PR (PA-32) |
| Milieu | **Priorité à la date de soutenance** | Cause probable de D-03 (`audit-devops.md`, §2) | Contrôles bloquants : la qualité ne dépend plus du temps restant |
| Matière | **Trop d'états dans un même composant** | `useState` : 45 lignes dans `Settings.tsx`, 33 dans `Treatments.tsx` (`git grep` sur le tag) | Découpage (PA-31) |
| Matière | **Typage affaibli** | 31 lignes utilisent `any` (`git grep -E ': any\b\|as any\|any\[\]'` sur le tag) | `tsc` bloquant (PA-29) |
| Moyens | **Aucun outil de test ni d'analyse** | Ni Vitest ni ESLint dans `package.json` ; `strict` absent de `tsconfig.json` | Vitest (PA-32), SonarQube Cloud en CI (PA-02) |
| Mesure | **Erreurs de type et complexité jamais mesurées** | 10 erreurs `tsc` et 12 fonctions de CCN > 15 découvertes le 01/12/2026 | `tsc` bloquant (PA-29), Lizard dans la CI (PA-02) |

## Causes racines retenues

1. **Organisation : aucun regard extérieur, humain ou automatique, entre l'écriture et la livraison.** Cause commune aux deux défauts, et la même que dans les périmètres de K et de L. Corrigée par la revue de code et les contrôles bloquants en CI.
2. **Technique, défaut 1 : dépendances ni figées, ni triées, ni suivies.** Corrigée par le fichier de verrouillage, le retrait des paquets inutilisés, Dependabot et les audits bloquants.
3. **Technique, défaut 2 : pages monolithiques sans test.** Corrigée dans cet ordre : tester la logique pure (PA-32), puis découper (PA-31).
