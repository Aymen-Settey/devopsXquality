"""Tests unitaires purs de services/treatments.py (règles métier des étapes de traitement).

Ces fonctions ont été extraites de routers/treatments.py::update_treatment_step (PA-19) :
elles ne touchent ni Firestore ni FastAPI, donc aucun faux module n'est nécessaire.
Le comportement de la route elle-même reste vérifié par tests/test_treatments.py.
"""

import datetime
import sys
from pathlib import Path

import pytest

SERVER_DIR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(SERVER_DIR))

from services import treatments as rules  # noqa: E402

NOW = datetime.datetime(2026, 12, 25, 10, 0, tzinfo=datetime.timezone.utc)


# --- previous_steps_incomplete ---------------------------------------------

def test_etape_precedente_non_terminee_bloque():
    steps = [{"order": 0, "completed": True}, {"order": 1, "completed": False}, {"order": 2}]
    assert rules.previous_steps_incomplete(2, steps) is True


def test_etapes_precedentes_terminees_ne_bloquent_pas():
    steps = [{"order": 0, "completed": True}, {"order": 1, "completed": True}, {"order": 3, "completed": False}]
    assert rules.previous_steps_incomplete(2, steps) is False


def test_etape_sans_ordre_comptee_comme_ordre_zero():
    assert rules.previous_steps_incomplete(1, [{"completed": False}]) is True
    assert rules.previous_steps_incomplete(0, [{"completed": False}]) is False


# --- build_step_update -----------------------------------------------------

def test_completion_ajoute_la_date():
    assert rules.build_step_update({"completed": True}, NOW) == {"completed": True, "completedAt": NOW}


def test_annulation_efface_la_date():
    assert rules.build_step_update({"completed": False}, NOW) == {"completed": False, "completedAt": None}


def test_champs_none_ignores_et_champs_fournis_copies():
    fields = {"completed": None, "title": "Taille", "description": None, "notes": "",
              "dueDate": "2026-12-30", "photoUrl": None, "product": None, "quantity": None}
    assert rules.build_step_update(fields, NOW) == {"title": "Taille", "notes": "", "dueDate": "2026-12-30"}


def test_produit_et_quantite_vides_stockes_en_chaine_vide():
    update = rules.build_step_update({"product": "", "quantity": "2 kg"}, NOW)
    assert update == {"product": "", "quantity": "2 kg"}


def test_aucun_champ_donne_un_dict_vide():
    assert rules.build_step_update({}, NOW) == {}


# --- completion_location / distance_from_scan ------------------------------

def test_point_de_completion():
    assert rules.completion_location(36.8, 10.1, NOW) == {"lat": 36.8, "lng": 10.1, "timestamp": NOW}


@pytest.mark.parametrize("lat, lng", [(None, 10.1), (36.8, None), (None, None)])
def test_point_de_completion_incomplet(lat, lng):
    assert rules.completion_location(lat, lng, NOW) is None


def test_distance_arrondie_au_dixieme_avec_les_bons_arguments():
    appels = []

    def fausse_distance(*args):
        appels.append(args)
        return 1111.949

    d = rules.distance_from_scan({"lat": 36.8, "lng": 10.1}, 36.81, 10.1, fausse_distance)

    assert d == 1111.9
    assert appels == [(36.8, 10.1, 36.81, 10.1)]


@pytest.mark.parametrize("scan", [None, {}, {"lat": 36.8}, {"lat": 0, "lng": 10.1}, {"lat": 36.8, "lng": None}])
def test_distance_absente_sans_point_de_scan_valide(scan):
    def interdite(*args):
        raise AssertionError("la distance ne doit pas être calculée")

    assert rules.distance_from_scan(scan, 36.81, 10.1, interdite) is None


def test_champ_distance_ajoute_seulement_si_calculable():
    assert rules.distance_field({"lat": 36.8, "lng": 10.1}, 36.81, 10.1, lambda *a: 12.34) == {"distanceFromScan": 12.3}
    assert rules.distance_field(None, 36.81, 10.1, lambda *a: 12.34) == {}


# --- should_reopen_plan ----------------------------------------------------

@pytest.mark.parametrize(
    "plan, attendu",
    [(None, False), ({"status": "active"}, False), ({"status": "archived"}, False), ({"status": "completed"}, True)],
)
def test_reouverture_du_plan(plan, attendu):
    assert rules.should_reopen_plan(plan) is attendu


# --- treatment_type_from_title ---------------------------------------------

@pytest.mark.parametrize(
    "titre, attendu",
    [
        ("Spray now", "spray"), ("FUNGICIDE", "spray"), ("acaricide", "spray"),
        ("Sulfur dust", "spray"), ("Copper", "spray"),
        ("Prune", "pruning"), ("Pruning", "pruning"), ("Remove leaves", "pruning"),
        ("Mites", "biological"), ("Biological control", "biological"), ("Predator release", "biological"),
        ("Fertilize", "fertilizer"), ("Nitrogen", "fertilizer"),
        ("Inspect", "other"), ("", "other"), (None, "other"),
    ],
)
def test_type_selon_le_titre(titre, attendu):
    assert rules.treatment_type_from_title(titre) == attendu


def test_priorite_du_premier_type_trouve():
    # « copper » (spray) passe avant « pruning », et « remov » (pruning) avant « mite ».
    assert rules.treatment_type_from_title("Copper then pruning") == "spray"
    assert rules.treatment_type_from_title("Remove mites") == "pruning"


# --- build_treatment_log ---------------------------------------------------

PLAN = {"userId": "u1", "groveId": "g1", "groveName": "Oliveraie Nord", "diseaseName": "Peacock Spot"}


def test_journal_avec_valeurs_par_defaut():
    log = rules.build_treatment_log(PLAN, {"title": "Sanitation pruning"}, {}, "p1", "s1", NOW)

    assert log == {
        "userId": "u1", "groveId": "g1", "groveName": "Oliveraie Nord", "date": NOW,
        "treatmentType": "pruning", "product": "Sanitation pruning", "quantity": "",
        "targetDisease": "Peacock Spot", "notes": "Completed step: Sanitation pruning",
        "photoUrl": None, "weather": None, "createdAt": NOW, "planId": "p1", "stepId": "s1",
    }


def test_journal_avec_valeurs_saisies():
    fields = {"product": "Bouillie", "quantity": "2 kg", "notes": "Vent faible", "photoUrl": "https://x/p.jpg"}
    log = rules.build_treatment_log(PLAN, {"title": "Copper"}, fields, "p1", "s1", NOW)

    assert (log["product"], log["quantity"], log["notes"], log["photoUrl"]) == (
        "Bouillie", "2 kg", "Vent faible", "https://x/p.jpg")
    assert log["treatmentType"] == "spray"


def test_journal_etape_sans_titre():
    log = rules.build_treatment_log({}, {}, {}, "p1", "s1", NOW)
    assert (log["product"], log["notes"], log["treatmentType"], log["userId"]) == (
        "", "Completed step: ", "other", None)


# --- serialize_step --------------------------------------------------------

def test_serialisation_dates_et_id():
    data = {"title": "T", "dueDate": NOW, "completedAt": NOW}
    out = rules.serialize_step(data, "s1")

    assert out == {"title": "T", "dueDate": NOW.isoformat(), "completedAt": NOW.isoformat(), "id": "s1"}
    assert data["dueDate"] is NOW  # l'entrée n'est pas modifiée


def test_serialisation_laisse_chaines_et_none():
    out = rules.serialize_step({"dueDate": "2026-12-30", "completedAt": None}, "s1")
    assert out == {"dueDate": "2026-12-30", "completedAt": None, "id": "s1"}


# ===========================================================================
# Génération du plan (extrait de ai_generate_treatment_plan)
# ===========================================================================

@pytest.mark.parametrize(
    "mois, saison",
    [(12, "Winter"), (1, "Winter"), (2, "Winter"), (3, "Spring"), (5, "Spring"),
     (6, "Summer"), (8, "Summer"), (9, "Autumn"), (11, "Autumn")],
)
def test_saison_selon_le_mois(mois, saison):
    assert rules.season_for_month(mois) == saison


METEO_OW = {"main": {"temp": 38, "humidity": 85}, "wind": {"speed": 3}, "weather": [{"description": "clear sky"}]}


def test_lecture_de_la_reponse_meteo():
    assert rules.parse_weather(METEO_OW) == {"temp": 38, "humidity": 85, "wind": 3, "description": "clear sky"}


def test_reponse_meteo_incomplete_leve_une_erreur():
    with pytest.raises(KeyError):
        rules.parse_weather({"main": {"temp": 20}})


def test_ligne_meteo_du_prompt():
    meteo = rules.parse_weather(METEO_OW)
    assert rules.weather_context(meteo) == "Weather: 38\u00b0C, 85% humidity, 3 m/s wind, clear sky"
    assert rules.weather_context(None) == ""


def test_analyses_recentes_triees_et_limitees_a_cinq():
    scans = [{"diseaseName": f"M{i}", "timestamp": f"2026-12-0{i}T08:00:00"} for i in range(1, 7)]
    assert rules.scans_context(scans) == (
        "Recent scans: M6 (2026-12-06), M5 (2026-12-05), M4 (2026-12-04), M3 (2026-12-03), M2 (2026-12-02)")
    assert rules.scans_context([]) == ""


def test_analyse_avec_date_objet_tronquee_au_jour():
    assert rules.scans_context([{"diseaseName": "X", "timestamp": NOW}]) == "Recent scans: X (2026-12-25)"


def test_traitements_recents():
    logs = [{"product": "A", "date": "2026-12-01"}, {"product": "B", "date": "2026-12-09T10:00:00"}]
    assert rules.treatments_context(logs) == "Recent treatments: B on 2026-12-09, A on 2026-12-01"
    assert rules.treatments_context([]) == ""


def test_tendance_ndvi_recente_vers_ancienne():
    records = [
        {"date": "2026-12-01", "ndvi": {"mean": 0.58}},
        {"date": "2026-12-05", "ndvi": {"mean": 0.61234}},
        {"date": "2026-12-03", "ndvi": 0.7},  # pas un dict : ignorée
        {"date": "2026-12-04", "ndvi": {}},  # dict sans moyenne : compte 0
    ]
    assert rules.ndvi_context(records) == "NDVI trend (recent\u2192old): 0.612 \u2192 0.000 \u2192 0.580"
    assert rules.ndvi_context([{"date": "2026-12-01", "ndvi": 0.5}]) == ""


PROMPT_ARGS = dict(
    disease_name="Peacock Spot", confidence=0.874, severity="High", grove_name="Oliveraie Nord",
    grove_area=2.5, season="Winter", month_year="December 2026", weather_ctx="Weather: 20\u00b0C",
    scans_ctx="", treatments_ctx="Recent treatments: Cuivre on 2026-12-03", ndvi_ctx="",
)


def test_prompt_avec_contexte_et_sections_vides():
    prompt = rules.build_treatment_prompt(**PROMPT_ARGS)

    assert prompt.startswith("You are an expert olive tree agronomist.")
    assert "Disease: Peacock Spot (87% confidence, High severity)" in prompt
    assert "Location: Oliveraie Nord (2.5 ha)\nSeason: Winter (December 2026)\nWeather: 20\u00b0C\n" in prompt
    assert "Grove History:\n- No previous scans\nRecent treatments: Cuivre on 2026-12-03\n- No NDVI data available\n" in prompt
    assert "appropriate for 2.5 hectares" in prompt
    assert "- Consider Winter season timing" in prompt
    assert prompt.endswith("Return ONLY the JSON array, no other text.")


def test_prompt_exige_des_arguments_nommes():
    with pytest.raises(TypeError):
        rules.build_treatment_prompt("Peacock Spot")  # pylint: disable=missing-kwoa


@pytest.mark.parametrize(
    "texte",
    ['```json\n[{"title": "A"}]\n```', 'Plan :\n```\n[{"title": "A"}]\n```\nFin', '  [{"title": "A"}]\n'],
)
def test_lecture_reponse_gemini(texte):
    assert rules.parse_gemini_steps(texte) == [{"title": "A"}]


def test_reponse_gemini_non_liste_renvoyee_telle_quelle():
    # Comportement actuel conservé (décision de K) : pas de validation de schéma.
    assert rules.parse_gemini_steps('{"title": "A"}') == {"title": "A"}


def test_reponse_gemini_invalide_leve_une_erreur():
    with pytest.raises(ValueError):
        rules.parse_gemini_steps("ceci n'est pas du JSON")


@pytest.mark.parametrize(
    "meteo, surface, attendu",
    [
        (None, 0, "Base."),
        ({"temp": 35, "humidity": 80}, 0, "Base."),  # seuils stricts : 35 et 80 ne déclenchent rien
        ({"temp": 35.5, "humidity": 50}, 0,
         "Base. Note: High temperature (35.5\u00b0C) \u2014 apply in early morning or evening."),
        ({"temp": 20, "humidity": 81}, 0,
         "Base. Note: High humidity (81%) \u2014 monitor for secondary fungal issues."),
        ({}, 1.5, "Base. Coverage: 1.5 hectares."),
    ],
)
def test_description_completee_selon_meteo_et_surface(meteo, surface, attendu):
    assert rules.describe_step("Base.", meteo, surface) == attendu


def test_plan_de_secours_selon_le_calendrier():
    calendrier = {"Maladie": [
        {"title": "T0", "description": "D0", "dayOffset": 0},
        {"title": "T1", "description": "D1", "dayOffset": 7},
    ]}
    etapes = rules.fallback_steps("Maladie", {"temp": 40, "humidity": 50}, 0, calendrier)

    assert [(e["title"], e["dayOffset"], e["priority"]) for e in etapes] == [("T0", 0, "high"), ("T1", 7, "medium")]
    assert etapes[0]["description"].startswith("D0 Note: High temperature (40")
    assert calendrier["Maladie"][0]["description"] == "D0"  # calendrier non modifié


def test_plan_de_secours_maladie_inconnue():
    etapes = rules.fallback_steps("Inconnue", None, 0, {})
    assert [e["title"] for e in etapes] == ["Consult agronomist", "Apply recommended treatment", "Monitor and re-assess"]
    assert [e["priority"] for e in etapes] == ["high", "medium", "medium"]


def test_contexte_du_plan():
    assert rules.plan_context(None, "Winter", "Oliveraie Nord", 2.5) == {
        "weather": None, "season": "Winter", "groveName": "Oliveraie Nord", "groveArea": 2.5}


# ===========================================================================
# Journal manuel (extrait de create_treatment_log)
# ===========================================================================

def test_centre_de_l_anneau():
    geom = {"type": "Polygon", "coordinates": [[[10.0, 36.0], [11.0, 36.0], [11.0, 37.0], [10.0, 37.0]]]}
    assert rules.ring_centroid(geom) == (36.5, 10.5)


@pytest.mark.parametrize(
    "geom",
    [{}, {"coordinates": [[]]}, {"coordinates": [[[10.0, 36.0], [11.0, 36.0]]]}],
    ids=["sans-coordonnees", "anneau-vide", "deux-sommets"],
)
def test_pas_de_centre_sous_trois_sommets(geom):
    assert rules.ring_centroid(geom) == (None, None)


def test_meteo_du_journal():
    assert rules.log_weather(METEO_OW) == {"temp": 38, "humidity": 85, "windSpeed": 3, "description": "clear sky"}


def test_document_du_journal_manuel():
    log = rules.build_manual_log(
        user_id="u1", grove_id="g1", grove_name="N", date="2026-12-20", treatment_type="spray",
        product="Cuivre", quantity="2 kg", target_disease=None, notes=None, photo_url=None,
        weather=None, now=NOW)
    assert log == {
        "userId": "u1", "groveId": "g1", "groveName": "N", "date": "2026-12-20", "treatmentType": "spray",
        "product": "Cuivre", "quantity": "2 kg", "targetDisease": None, "notes": None, "photoUrl": None,
        "weather": None, "createdAt": NOW,
    }


# ===========================================================================
# Chronologie du verger (extrait de grove_timeline)
# ===========================================================================

@pytest.mark.parametrize(
    "valeur, attendu",
    [(NOW, NOW.isoformat()), ("2026-12-01", "2026-12-01"), (None, ""), (0, ""), ("", ""), (12, "12")],
)
def test_date_d_evenement(valeur, attendu):
    assert rules.iso_date(valeur) == attendu


def test_evenement_detection():
    e = rules.detection_event("a1", {"diseaseName": "Peacock Spot", "confidence": 0.9, "severity": "High",
                                      "timestamp": NOW, "imageUrl": "https://x/i.jpg"})
    assert e == {"type": "detection", "date": NOW.isoformat(), "title": "Peacock Spot",
                 "description": "Detected with 90% confidence. Severity: High",
                 "metadata": {"analysisId": "a1", "imageUrl": "https://x/i.jpg"}}
    defaut = rules.detection_event("a2", {})
    assert (defaut["title"], defaut["description"], defaut["date"]) == (
        "Unknown", "Detected with 0% confidence. Severity: N/A", "")


def test_evenement_traitement():
    e = rules.treatment_event("l1", {"product": "Cuivre", "treatmentType": "spray", "quantity": "2 kg", "date": "2026-12-03"})
    assert (e["type"], e["title"], e["description"], e["metadata"]) == (
        "treatment", "Cuivre", "spray \u2014 2 kg", {"logId": "l1", "photoUrl": None})
    assert rules.treatment_event("l2", {})["title"] == "Treatment"


def test_evenement_alerte():
    e = rules.alert_event("al1", {"groveName": "Nord", "message": "Gel", "severity": "high", "date": "2026-12-04"})
    assert (e["title"], e["description"], e["metadata"]) == ("Nord alert", "Gel", {"alertId": "al1", "severity": "high"})
    assert rules.alert_event("al2", {})["title"] == "Grove alert"


def test_evenement_etape_terminee():
    e = rules.plan_step_event("p1", {"diseaseName": "Peacock Spot"}, "s0",
                              {"title": "Taille", "description": "d", "completedAt": NOW, "dueDate": "2026-12-30"})
    assert (e["date"], e["title"], e["description"], e["metadata"]) == (
        NOW.isoformat(), "Taille", "Plan: Peacock Spot \u2014 d", {"planId": "p1", "stepId": "s0"})
    # Sans completedAt : la date prévue est utilisée.
    assert rules.plan_step_event("p1", {}, "s1", {"dueDate": "2026-12-30"})["date"] == "2026-12-30"


@pytest.mark.parametrize(
    "ndvi, description",
    [({"mean": 0.61234}, "NDVI value: 0.6123"), (0.5, "NDVI value: 0.5000"), (None, "NDVI value: N/A"),
     ({}, "NDVI value: N/A")],
)
def test_evenement_ndvi(ndvi, description):
    e = rules.ndvi_event({"date": "2026-12-05", "ndvi": ndvi})
    assert (e["type"], e["title"], e["description"], e["metadata"]) == ("ndvi", "NDVI Reading", description, {"ndvi": ndvi})


def test_evenement_ndvi_non_numerique_leve_une_erreur():
    with pytest.raises(ValueError):
        rules.ndvi_event({"ndvi": {"mean": "illisible"}})


def test_fusion_tri_decroissant_stable_et_limite():
    events = [{"date": "2026-12-01", "n": 1}, {"date": "", "n": 2}, {"date": "2026-12-05", "n": 3},
              {"date": "2026-12-01", "n": 4}, {"date": None, "n": 5}]
    assert [e["n"] for e in rules.merge_timeline(events, 50)] == [3, 1, 4, 2, 5]
    assert [e["n"] for e in rules.merge_timeline(events, 2)] == [3, 1]
    assert rules.merge_timeline([], 10) == []
    assert events[0]["n"] == 1  # liste d'entrée non modifiée
