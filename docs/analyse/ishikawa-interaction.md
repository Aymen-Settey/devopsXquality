# Analyze — Ishikawa : interaction et performance web

**Responsable :** A (Aymen Settey) · **Version analysée :** tag `v0-baseline` · **Phase DMAIC :** Analyze (§3.2)

Deux défauts dominants :
1. **L'application est lente à afficher** : premier affichage ≈ 12 s sur réseau mobile simulé, performance Lighthouse de 53 à 60.
2. **L'application est difficile à utiliser sans aide** : SUS 62,5 (référence : 68), 16 champs sans étiquette, une seule réussite sans difficulté sur 5 pour l'enregistrement d'un traitement (T3).

Catégories : 6M adaptés au logiciel, les mêmes que `ishikawa-backend.md` et `ishikawa-fiabilite.md`.

## 1. Premier affichage trop lent

```mermaid
flowchart LR
    subgraph Methodes["Méthodes"]
        M1["Configuration de développement livrée telle quelle"]
    end
    subgraph MainOeuvre["Main-d'œuvre"]
        O1["Un seul auteur, sur un poste rapide"]
    end
    subgraph Milieu["Milieu"]
        E1["4 ressources chargées avant l'affichage"]
    end
    subgraph Matiere["Matière"]
        C1["Un seul fichier JS de 1,6 Mo"]
        C2["Carte et graphiques inclus dans /login"]
    end
    subgraph Moyens["Moyens"]
        T1["Tailwind compilé dans le navigateur"]
    end
    subgraph Mesure["Mesure"]
        X1["Performance jamais mesurée"]
    end
    Methodes --> D1
    MainOeuvre --> D1
    Milieu --> D1
    Matiere --> D1
    Moyens --> D1
    Mesure --> D1
    D1(["Premier affichage ≈ 12 s<br/>Performance 53 à 60"])
```

| Catégorie | Cause | Fait vérifiable | Pratique corrective |
|---|---|---|---|
| Méthodes *(organisationnelle)* | **La configuration de développement est livrée telle quelle** : aucun build de production n'a jamais été déployé | 0 déploiement en 61 jours (`dora.md`) ; `cdn.tailwindcss.com` dans `index.html` | **Déploiement continu** vers un staging (PA-04) |
| Main-d'œuvre *(organisationnelle)* | **Application essayée seulement sur le poste de son auteur** | Un seul auteur (`dora.md`), aucun environnement hors de son poste (`audit-devops.md`, §1) | Mesure sur staging, réseau mobile simulé |
| Milieu | **4 ressources bloquent l'affichage**, dont 3 sur des serveurs externes | Google Fonts, CDN Tailwind, unpkg et `index.css` : 3,3 s estimées (`interaction-usage.md`, § 2.3) | Ressources générées au build (PA-09) |
| Matière | **Toute l'application dans un seul fichier** | 70,1 % des octets de `/login` (`pareto-interaction.md`) ; 71 % du fichier inutile sur cette page | Pages chargées à la demande (PA-08) |
| Matière | **Carte et graphiques chargés dès la connexion** | Aucun `React.lazy` dans le code du tag (`git grep`) | Idem (PA-08) |
| Moyens | **Tailwind compilé dans le navigateur** | 17,7 % des octets de `/login` ; usage que Tailwind réserve au développement (avertissement affiché dans la console) | Tailwind compilé au build (PA-09) |
| Mesure | **Performance jamais mesurée** | Première mesure Lighthouse le 01/12/2026 | Taille du bundle affichée à chaque PR (PA-02) |

## 2. Application difficile à utiliser sans aide

```mermaid
flowchart LR
    subgraph Methodes["Méthodes"]
        M1["Interface jamais testée par des utilisateurs"]
        M2["Aucune revue de code"]
    end
    subgraph MainOeuvre["Main-d'œuvre"]
        O1["Conçue par un développeur qui connaît le parcours"]
    end
    subgraph Milieu["Milieu"]
        E1["Public peu à l'aise avec le numérique"]
    end
    subgraph Matiere["Matière"]
        C1["Champs obligatoires non signalés"]
        C2["Étiquettes non reliées aux champs"]
        C3["Aucune confirmation après une action"]
    end
    subgraph Moyens["Moyens"]
        T1["Aucun contrôle d'accessibilité"]
    end
    subgraph Mesure["Mesure"]
        X1["Lighthouse ne voit que les pages publiques"]
    end
    Methodes --> D2
    MainOeuvre --> D2
    Milieu --> D2
    Matiere --> D2
    Moyens --> D2
    Mesure --> D2
    D2(["Difficile à utiliser sans aide<br/>SUS 62,5 · T3 : 150 s"])
```

| Catégorie | Cause | Fait vérifiable | Pratique corrective |
|---|---|---|---|
| Méthodes *(organisationnelle)* | **Interface jamais testée par des utilisateurs** | Premier questionnaire le 08/12/2026 (`docs/usage/reponses-v0.csv`) | Même questionnaire rejoué sur v1 (PA-10) |
| Méthodes *(organisationnelle)* | **Aucune revue** | 0 PR, 0 revue (`dora.md`) | **Revue de code** (PA-01) |
| Main-d'œuvre | **Conçue par un développeur qui connaît déjà le parcours** | P1 et P4 ne savent pas où retrouver l'analyse ; P2 et P4 ne savent pas quoi saisir dans le formulaire de traitement (`reponses-v0.csv`) | Libellés explicites (PA-10) |
| Milieu | **Public peu à l'aise avec le numérique** | `docs/fiche-de-cadrage.md` ; aisance notée 2 ou 3 sur 5 par P2 et P4, qui ont aussi les deux SUS les plus bas (42,5 et 37,5) | Seuils d'usage dans le contrat (§ 4) |
| Matière | **Champs obligatoires non signalés** | Aucun attribut `required` dans `Treatments.tsx` (`git grep`) ; cité par P2 et P5 | Champs obligatoires signalés (PA-10) |
| Matière | **Étiquettes non reliées aux champs** | 16 `typescript:S6853`, dont 11 dans `Treatments.tsx` | `htmlFor` et `id` (PA-07) |
| Matière | **Aucune confirmation après une analyse ou un traitement** | Aucun `toast.success` dans `Analysis.tsx` ni `Treatments.tsx`, seulement des messages d'erreur (`git grep` sur le tag) ; cité par P2 et P3 | Confirmation visible après une action (PA-10) |
| Moyens | **Aucun contrôle d'accessibilité** | 1 violation axe, contraste 2,56:1 (`axe-login.json`) | Lighthouse CI avec seuil bloquant (PA-03) |
| Mesure | **Pages connectées jamais mesurées** | Lighthouse donne 100 à `/signup`, qui a 3 champs sans étiquette (`interaction-usage.md`, § 2.2) | Règle Sonar `S6853` et mesure sur staging |

## Causes racines retenues

1. **Organisation : l'application n'a jamais quitté le poste de son auteur.** Ni déploiement, ni utilisateur, ni mesure : rien ne montrait la lenteur ou la difficulté d'usage. Corrigée par le déploiement continu, le questionnaire et les seuils du contrat.
2. **Technique, défaut 1 : aucune étape de build pour la production.** Un seul fichier JS et Tailwind compilé dans le navigateur font 87,8 % du téléchargement de `/login`.
3. **Technique, défaut 2 : l'interface ne dit pas ce qu'elle attend ni ce qu'elle a fait.** Champs obligatoires, étiquettes et confirmations manquent, surtout dans `Treatments.tsx`.
