# Analyze — Pareto et points chauds : interaction et performance web

**Responsable :** A (Aymen Settey) · **Version analysée :** tag `v0-baseline` · **Phase DMAIC :** Analyze (§3.1 et §3.3)
**Données :** rapports archivés dans `docs/mesures/v0/`, sans nouvelle mesure. Interprétation : `docs/mesures/v0/interpretation/interaction-usage.md`.

La ligne des 80 % marque le premier élément où le cumul atteint 80 %. Les éléments en gras sont ceux nécessaires pour l'atteindre.

```bash
python -I scripts/pareto_interface_securite.py --ecrire     # régénère le bloc ci-dessous
python -I scripts/pareto_interface_securite.py --verifier   # IDENTIQUE si le document correspond aux sources
```

## Résultats

<!-- DÉBUT du bloc généré par scripts/pareto_interface_securite.py : ne pas modifier à la main -->

### (a) Pareto des octets téléchargés par `/login`, par ressource

Audit `network-requests` de Lighthouse (`frontend/lighthouse-login-2.json`), octets transférés. Le serveur de mesure ne compresse pas le JS de l'application.

| Ressource | Octets | Part | % cumulé |
|---|---|---|---|
| **Application (fichier JS unique)** | 1 615 721 | 70,1 % | 70,1 % |
| **Tailwind (CDN)** | 408 456 | 17,7 % | 87,8 % ← 80 % |
| Firebase Auth (scripts Google) | 221 661 | 9,6 % | 97,4 % |
| Police Inter | 49 737 | 2,2 % | 99,6 % |
| Page et divers | 5 455 | 0,2 % | 99,8 % |
| CSS de la carte (Leaflet) | 4 060 | 0,2 % | 100,0 % |
| *Total* | *2 305 090* | | |

**2 ressources sur 6** (en gras) font 87,8 % du téléchargement.

```mermaid
xychart-beta
    title "Octets (barres), % cumulé (ligne), seuil 80 %"
    x-axis ["Application fichier JS unique", "Tailwind CDN", "Firebase Auth scripts Google", "Police Inter", "Page et divers", "CSS de la carte Leaflet"]
    y-axis "% du total" 0 --> 100
    bar [70.1, 17.7, 9.6, 2.2, 0.2, 0.2]
    line [70.1, 87.8, 97.4, 99.6, 99.8, 100.0]
    line [80.0, 80.0, 80.0, 80.0, 80.0, 80.0]
```

### (b) Pareto des champs sans étiquette (`typescript:S6853`), par fichier

Total contrôlé avec `sonar/problemes-facettes.json`.

| Fichier | Champs | Part | % cumulé |
|---|---|---|---|
| **`pages/Treatments.tsx`** | 11 | 68,8 % | 68,8 % |
| **`pages/Signup.tsx`** | 3 | 18,8 % | 87,5 % ← 80 % |
| `pages/Login.tsx` | 2 | 12,5 % | 100,0 % |
| *Total* | *16* | | |

**2 fichiers sur 3** (en gras) portent 87,5 % des champs.

```mermaid
xychart-beta
    title "Champs (barres), % cumulé (ligne), seuil 80 %"
    x-axis ["Treatments.tsx", "Signup.tsx", "Login.tsx"]
    y-axis "% du total" 0 --> 100
    bar [68.8, 18.8, 12.5]
    line [68.8, 87.5, 100.0]
    line [80.0, 80.0, 80.0]
```

<!-- FIN du bloc généré -->

## Lecture

- **(a) Deux ressources font 87,8 % du téléchargement de `/login`** : le fichier JS unique de l'application et Tailwind chargé depuis un CDN. Le reste (police, scripts Google, CSS de la carte) ne changerait presque rien.
- **(b) `Treatments.tsx` porte 11 des 16 champs sans étiquette.** C'est aussi la page de la tâche T3 du questionnaire, celle dont le temps médian sert de cible (150 s, une seule réussite sans difficulté sur 5).
- **Limite de (b)** : avec 3 fichiers, le tri sert surtout à fixer l'ordre de correction. Les 16 champs seront tous corrigés.

## Points chauds et décisions

| Point chaud | Mesure v0 | Décision | Ligne |
|---|---|---|---|
| Fichier JS unique | 70,1 % du téléchargement, 71 % inutile sur `/login` | **À traiter**, priorité 1 : pages chargées à la demande | PA-08 |
| Tailwind par CDN | 17,7 % du téléchargement, bloque l'affichage | **À traiter**, priorité 2 : CSS généré au build | PA-09 |
| `pages/Treatments.tsx` | 11 champs sans étiquette ; T3 : 150 s | **À traiter**, priorité 1 : étiquettes et champs obligatoires signalés | PA-07, PA-10 |
| `pages/Login.tsx` | contraste 2,56:1, 2 champs | **À traiter** : correction courte | PA-06, PA-07 |

Les causes de ces défauts sont analysées dans `ishikawa-interaction.md`.
