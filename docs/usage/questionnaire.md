# Questionnaire de qualité à l'usage — OliveGuard v0

> Mesure **v0** de la qualité à l'usage (ISO/IEC 25010 : satisfaction et efficience). Diffusé le 04/12/2026, clôture le 08/12/2026 au matin (résultats présentés à la mi-parcours du 09/12). La même grille sera rejouée sur v1 (staging).
>
> Échelle SUS : Brooke, J. (1996), *SUS: a "quick and dirty" usability scale*. Version française validée **F-SUS** : Gronier, G. & Baudet, A. (2021), *Psychometric Evaluation of the F-SUS*, International Journal of Human–Computer Interaction. Les 10 items sont repris **mot pour mot** : les reformuler invaliderait le score.

## Protocole

L'application v0 n'est pas déployée : les participants ne peuvent pas la tester seuls en ligne. Chaque passation est donc **animée** :

1. Le participant utilise v0 (tag `v0-baseline`) sur le poste de l'animateur.
2. L'animateur lit chaque tâche, **chronomètre** du « vous pouvez commencer » jusqu'à la réussite ou l'abandon (limite : 5 min), et note le résultat dans la section 2 du formulaire.
3. L'animateur n'aide pas pendant une tâche. Une aide demandée compte comme un échec.
4. Le participant remplit ensuite seul les sections 3 à 5.

Cible : **≥ 5 participants** (agriculteurs ou oléiculteurs en priorité, sinon étudiants d'une autre équipe mis en situation). Le profil est noté pour distinguer les deux groupes dans l'analyse.

Réglages Google Forms : ne **pas** collecter les adresses e-mail, aucune question sur le nom. Réponses anonymes.

---

## Section 1 — Profil

Le formulaire est créé par script : `docs/usage/creer-formulaire.gs` (Google Apps Script), pour que la mesure v1 réutilise exactement le même formulaire.

0. **Identifiant de passation** (rempli par l'animateur : P1, P2…), pour relier les temps notés et les réponses SUS d'un même participant.
1. **Vous êtes :** Agriculteur / oléiculteur · Technicien ou ingénieur agricole · Étudiant · Autre
2. **Utilisez-vous une application sur smartphone ou ordinateur pour votre activité agricole ?** Jamais · Parfois · Souvent
3. **Votre aisance avec le numérique (1 = très faible, 5 = très bonne) :** 1 · 2 · 3 · 4 · 5

## Section 2 — Tâches (rempli par l'animateur)

Pour chaque tâche : **réussite** (Réussie / Réussie avec difficulté / Échec ou abandon) et **temps en secondes** (réponse courte, nombre).

| # | Consigne lue au participant |
|---|---|
| T1 | « Vous avez une photo d'une feuille d'olivier. Faites-la analyser par l'application et trouvez le diagnostic. » |
| T2 | « Retrouvez le résultat d'une analyse faite précédemment. » |
| T3 | « Vous venez de traiter une parcelle. Enregistrez ce traitement dans l'application. » |
| T4 | « Sur la carte, trouvez où se situe votre parcelle et quelle information elle affiche. » |

Champ libre animateur : **observations** (hésitations, erreurs, commentaires spontanés).

## Section 3 — Échelle SUS (F-SUS)

Consigne : *« Pour chaque affirmation, indiquez votre degré d'accord, de 1 (pas du tout d'accord) à 5 (tout à fait d'accord). Répondez spontanément. »*

1. Je pense que j'aimerais utiliser ce système fréquemment.
2. J'ai trouvé ce système inutilement complexe.
3. J'ai trouvé ce système facile à utiliser.
4. Je pense que j'aurais besoin de l'aide d'un technicien pour être capable d'utiliser ce système.
5. J'ai trouvé que les différentes fonctions de ce système ont été bien intégrées.
6. J'ai trouvé qu'il y avait trop d'incohérences dans ce système.
7. J'imagine que la plupart des gens seraient capables d'apprendre à utiliser ce système très rapidement.
8. J'ai trouvé ce système très lourd à utiliser.
9. Je me suis senti(e) très en confiance en utilisant ce système.
10. J'ai eu besoin d'apprendre beaucoup de choses avant de pouvoir utiliser ce système.

Dans Google Forms : une question « Grille à choix multiples », 10 lignes, colonnes 1 à 5, réponse obligatoire sur chaque ligne.

## Section 4 — Irritants

1. **Qu'est-ce qui vous a le plus gêné ou ralenti ?** (paragraphe)
2. **Y a-t-il un moment où vous ne saviez pas quoi faire ensuite ? Lequel ?** (paragraphe)

## Section 5 — Pour finir

1. **Recommanderiez-vous OliveGuard à un autre oléiculteur ?** Oui · Peut-être · Non
2. **Une remarque ?** (paragraphe, facultatif)

---

## Calcul et rendu

- **Score SUS** par participant : items impairs → (réponse − 1), items pairs → (5 − réponse), somme × 2,5 → score sur 100. Moyenne et écart-type sur l'ensemble.
- Lecture : 68 = moyenne de référence (Sauro, 2011) ; < 50 = utilisabilité insuffisante ; ≥ 80 = bonne.
- **Efficience** : temps médian et taux de réussite par tâche.
- Rendus versionnés dans `docs/usage/` : ce questionnaire, l'export brut des réponses (CSV), l'analyse et les actions qui en découlent (`PA-xx`).
