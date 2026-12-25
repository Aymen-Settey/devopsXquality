/**
 * Crée le formulaire Google Forms du questionnaire de qualité à l'usage (docs/usage/questionnaire.md).
 * Versionné pour que la mesure v1 réutilise exactement le même formulaire.
 *
 * Utilisation : script.google.com → Nouveau projet → coller ce fichier → exécuter creerFormulaire
 * → autoriser l'accès à Google Forms → les liens s'affichent dans le journal d'exécution.
 *
 * API utilisée : FormApp (Google Apps Script), d'après la documentation de référence de Google
 * (developers.google.com/apps-script/reference/forms).
 * Échelle SUS : version française F-SUS (Gronier & Baudet, 2021), items repris mot pour mot.
 */
function creerFormulaire() {
  const VERSION = 'v0'; // passer à 'v1' pour la re-mesure sur staging

  const form = FormApp.create("OliveGuard — Qualité à l'usage (" + VERSION + ')');
  form.setDescription(
    "Évaluation de l'application OliveGuard dans le cadre d'un projet universitaire (ISAMM). " +
    'Les réponses sont anonymes : aucun nom ni adresse e-mail n\'est collecté. Durée : environ 20 minutes.'
  );
  form.setCollectEmail(false);
  form.setLimitOneResponsePerUser(false); // pas de connexion Google exigée
  form.setProgressBar(true);
  form.setShowLinkToRespondAgain(false);

  const obligatoire = (item) => item.setRequired(true);
  const secondes = FormApp.createTextValidation()
    .setHelpText('Nombre entier de secondes (0 à 300).')
    .requireNumberBetween(0, 300)
    .build();

  // Section 1 — Profil
  obligatoire(form.addTextItem()
    .setTitle('Identifiant de passation (rempli par l\'animateur : P1, P2…)'));
  obligatoire(form.addMultipleChoiceItem()
    .setTitle('Vous êtes :')
    .setChoiceValues(['Agriculteur / oléiculteur', 'Technicien ou ingénieur agricole', 'Étudiant'])
    .showOtherOption(true));
  obligatoire(form.addMultipleChoiceItem()
    .setTitle('Utilisez-vous une application sur smartphone ou ordinateur pour votre activité agricole ?')
    .setChoiceValues(['Jamais', 'Parfois', 'Souvent']));
  obligatoire(form.addScaleItem()
    .setTitle('Votre aisance avec le numérique')
    .setBounds(1, 5)
    .setLabels('Très faible', 'Très bonne'));

  // Section 2 — Tâches (remplie par l'animateur)
  form.addPageBreakItem()
    .setTitle('Section 2 — Tâches (remplie par l\'animateur)')
    .setHelpText(
      "L'animateur lit la consigne, chronomètre jusqu'à la réussite ou l'abandon (limite : 5 min = 300 s) " +
      "et n'aide pas pendant la tâche. Une aide demandée compte comme un échec."
    );
  const taches = [
    ['T1', "« Vous avez une photo d'une feuille d'olivier. Faites-la analyser par l'application et trouvez le diagnostic. »"],
    ['T2', '« Retrouvez le résultat d\'une analyse faite précédemment. »'],
    ['T3', '« Vous venez de traiter une parcelle. Enregistrez ce traitement dans l\'application. »'],
    ['T4', '« Sur la carte, trouvez où se situe votre parcelle et quelle information elle affiche. »'],
  ];
  taches.forEach(([id, consigne]) => {
    form.addSectionHeaderItem().setTitle(id).setHelpText('Consigne : ' + consigne);
    obligatoire(form.addMultipleChoiceItem()
      .setTitle(id + ' — Résultat')
      .setChoiceValues(['Réussie', 'Réussie avec difficulté', 'Échec ou abandon']));
    obligatoire(form.addTextItem()
      .setTitle(id + ' — Temps (secondes)')
      .setValidation(secondes));
  });
  form.addParagraphTextItem()
    .setTitle('Observations de l\'animateur')
    .setHelpText('Hésitations, erreurs, commentaires spontanés.');

  // Section 3 — Échelle SUS (F-SUS)
  form.addPageBreakItem()
    .setTitle('Section 3 — Votre avis sur l\'application')
    .setHelpText(
      'Pour chaque affirmation, indiquez votre degré d\'accord, de 1 (pas du tout d\'accord) ' +
      'à 5 (tout à fait d\'accord). Répondez spontanément.'
    );
  obligatoire(form.addGridItem()
    .setTitle('Échelle d\'utilisabilité')
    .setRows([
      "Je pense que j'aimerais utiliser ce système fréquemment.",
      "J'ai trouvé ce système inutilement complexe.",
      "J'ai trouvé ce système facile à utiliser.",
      "Je pense que j'aurais besoin de l'aide d'un technicien pour être capable d'utiliser ce système.",
      "J'ai trouvé que les différentes fonctions de ce système ont été bien intégrées.",
      "J'ai trouvé qu'il y avait trop d'incohérences dans ce système.",
      "J'imagine que la plupart des gens seraient capables d'apprendre à utiliser ce système très rapidement.",
      "J'ai trouvé ce système très lourd à utiliser.",
      'Je me suis senti(e) très en confiance en utilisant ce système.',
      "J'ai eu besoin d'apprendre beaucoup de choses avant de pouvoir utiliser ce système.",
    ])
    .setColumns(["1 — Pas du tout d'accord", '2', '3', '4', "5 — Tout à fait d'accord"]));

  // Section 4 — Irritants
  form.addPageBreakItem().setTitle('Section 4 — Ce qui vous a gêné');
  obligatoire(form.addParagraphTextItem()
    .setTitle('Qu\'est-ce qui vous a le plus gêné ou ralenti ?'));
  obligatoire(form.addParagraphTextItem()
    .setTitle('Y a-t-il un moment où vous ne saviez pas quoi faire ensuite ? Lequel ?'));

  // Section 5 — Pour finir
  form.addPageBreakItem().setTitle('Section 5 — Pour finir');
  obligatoire(form.addMultipleChoiceItem()
    .setTitle('Recommanderiez-vous OliveGuard à un autre oléiculteur ?')
    .setChoiceValues(['Oui', 'Peut-être', 'Non']));
  form.addParagraphTextItem().setTitle('Une remarque ? (facultatif)');

  form.setConfirmationMessage('Merci pour votre participation !');

  Logger.log('Modifier : ' + form.getEditUrl());
  Logger.log('Répondre : ' + form.getPublishedUrl());
}
