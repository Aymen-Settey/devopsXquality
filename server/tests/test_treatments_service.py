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
