# Analyze — Pareto et points chauds : sécurité et frontend

**Responsable :** A (Aymen Settey) ; section 3 du contrat rédigée par M (Malek Fitouri) · **Version analysée :** tag `v0-baseline` · **Phase DMAIC :** Analyze (§3.1 et §3.3)
**Données :** rapports archivés dans `docs/mesures/v0/`, sans nouvelle mesure. Interprétation : `docs/mesures/v0/interpretation/securite.md`.

La ligne des 80 % marque le premier élément où le cumul atteint 80 %. Les éléments en gras sont ceux nécessaires pour l'atteindre.

```bash
python -I scripts/pareto_interface_securite.py --ecrire     # régénère le bloc ci-dessous
python -I scripts/pareto_interface_securite.py --verifier   # IDENTIQUE si le document correspond aux sources
```

## Résultats

<!-- DÉBUT du bloc généré par scripts/pareto_interface_securite.py : ne pas modifier à la main -->

### (a) Pareto des failles des dépendances Python, par paquet

Failles connues signalées par `pip-audit` (`securite/pip-audit.json`).

| Paquet | Failles | Part | % cumulé |
|---|---|---|---|
| **`pillow`** | 77 | 24,4 % | 24,4 % |
| **`pypdf`** | 59 | 18,7 % | 43,0 % |
| **`aiohttp`** | 45 | 14,2 % | 57,3 % |
| **`pyjwt`** | 22 | 7,0 % | 64,2 % |
| **`keras`** | 15 | 4,7 % | 69,0 % |
| **`pyasn1`** | 12 | 3,8 % | 72,8 % |
| **`cryptography`** | 11 | 3,5 % | 76,3 % |
| **`python-multipart`** | 10 | 3,2 % | 79,4 % |
| **`starlette`** | 10 | 3,2 % | 82,6 % ← 80 % |
| `filelock` | 9 | 2,8 % | 85,4 % |
| `urllib3` | 7 | 2,2 % | 87,7 % |
| `msgpack` | 3 | 0,9 % | 88,6 % |
| 20 autres | 36 | 11,4 % | 100,0 % |
| *Total* | *316* | | |

**9 paquets sur 32** (en gras) portent 82,6 % des failles.

```mermaid
xychart-beta
    title "Failles (barres), % cumulé (ligne), seuil 80 %"
    x-axis ["pillow", "pypdf", "aiohttp", "pyjwt", "keras", "pyasn1", "cryptography", "python-multipart", "starlette", "filelock", "urllib3", "msgpack"]
    y-axis "% du total" 0 --> 100
    bar [24.4, 18.7, 14.2, 7.0, 4.7, 3.8, 3.5, 3.2, 3.2, 2.8, 2.2, 0.9]
    line [24.4, 43.0, 57.3, 64.2, 69.0, 72.8, 76.3, 79.4, 82.6, 85.4, 87.7, 88.6]
    line [80.0, 80.0, 80.0, 80.0, 80.0, 80.0, 80.0, 80.0, 80.0, 80.0, 80.0, 80.0]
```

### (b) Pareto de l'excès de complexité du frontend, par fichier

Pour chaque fonction de CCN > 15, on compte ce qui dépasse 15 (`frontend/lizard-ts-alertes.txt`).

| Fichier | Excès de CCN | Part | % cumulé |
|---|---|---|---|
| **`pages/Settings.tsx`** | 43 | 31,4 % | 31,4 % |
| **`pages/Treatments.tsx`** | 26 | 19,0 % | 50,4 % |
| **`pages/UAVInspections.tsx`** | 22 | 16,1 % | 66,4 % |
| **`pages/SatelliteMap.tsx`** | 20 | 14,6 % | 81,0 % ← 80 % |
| `pages/Analysis.tsx` | 14 | 10,2 % | 91,2 % |
| `pages/Dashboard.tsx` | 11 | 8,0 % | 99,3 % |
| `pages/History.tsx` | 1 | 0,7 % | 100,0 % |
| *Total* | *137* | | |

**4 fichiers sur 7** (en gras) portent 81,0 % de l'excès.

```mermaid
xychart-beta
    title "Excès de CCN (barres), % cumulé (ligne), seuil 80 %"
    x-axis ["Settings.tsx", "Treatments.tsx", "UAVInspections.tsx", "SatelliteMap.tsx", "Analysis.tsx", "Dashboard.tsx", "History.tsx"]
    y-axis "% du total" 0 --> 100
    bar [31.4, 19.0, 16.1, 14.6, 10.2, 8.0, 0.7]
    line [31.4, 50.4, 66.4, 81.0, 91.2, 99.3, 100.0]
    line [80.0, 80.0, 80.0, 80.0, 80.0, 80.0, 80.0]
```

<!-- FIN du bloc généré -->

## Lecture

- **(a) 9 paquets sur 32 portent 82,6 % des failles Python.** Mettre à jour `pillow`, `pypdf` et `aiohttp` en supprime déjà 57 %. Mais aucun des paquets n'a de version figée dans `requirements.txt` : figer puis auditer l'ensemble (`requirements.lock`) traite tous les paquets en une fois et empêche leur retour.
- **(b) 4 fichiers sur 7 portent 81 % de l'excès de complexité.** `Settings.tsx` en porte 31 % à lui seul (fonction `Settings`, CCN 48). Ces 4 fichiers sont les seuls qui dépassent le maximum de 30 fixé par le contrat.
- **npm n'a pas de Pareto.** `npm audit` compte des paquets, pas des failles : les 25 paquets valent chacun 1, il n'y a rien à classer. Le fait utile est ailleurs : 21 sur 25 sont des dépendances **indirectes**, que personne n'a choisies (`securite/npm-audit.json`).

## Points chauds et décisions

| Point chaud | Mesure v0 | Décision | Ligne |
|---|---|---|---|
| Dépendances Python | 316 failles, 9 paquets = 82,6 % | **À traiter** : versions figées et auditées, contrôle bloquant | PA-26 |
| Dépendances npm | 19 HIGH ou CRITICAL | **À traiter** : retrait de 2 paquets inutilisés, mise à jour, contrôle bloquant | PA-25 |
| `server/seed.py` | 10 des 12 vulnérabilités Sonar | **À traiter** : une seule correction pour les 10 | PA-28 |
| `Settings.tsx`, `Treatments.tsx`, `UAVInspections.tsx`, `SatelliteMap.tsx` | 81 % de l'excès de complexité, 0 test | **À traiter en dernier** : refactorer sans test de ces écrans serait risqué | PA-31 |
| `utils/`, `services/apiService.ts` | 0 % de couverture | **À traiter d'abord** : logique pure, facile à tester | PA-32 |

Les causes de ces défauts sont analysées dans `ishikawa-securite-frontend.md`.
