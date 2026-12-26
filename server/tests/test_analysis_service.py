"""Tests unitaires purs de services/analysis.py (sans Firestore, sans FastAPI, sans réseau).

Les règles extraites de routers/analysis.py (PA-19) sont testées directement, à partir de
données en mémoire. Le comportement des routes reste couvert par tests/test_analysis.py.
"""

import datetime
import sys
from pathlib import Path

import numpy as np
import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from services import analysis as rules  # noqa: E402

CLASSES = ["Healthy", "Aculus olearius", "Peacock Spot"]
INFO = {"description": "Taches.", "severity": "Medium"}
NOW = datetime.datetime(2026, 12, 25, 9, 0, tzinfo=datetime.timezone.utc)
CARRE = [[10.0, 36.0], [11.0, 36.0], [11.0, 37.0], [10.0, 37.0]]


# ─── Analyse d'image ──────────────────────────────────────────────────────────

def test_maladie_la_plus_probable():
    assert rules.disease_from_prediction(np.array([0.1, 0.2, 0.7]), CLASSES) == ("Peacock Spot", pytest.approx(0.7))


def test_indice_hors_liste_maladie_inconnue():
    nom, confiance = rules.disease_from_prediction(np.array([0.1, 0.1, 0.1, 0.7]), CLASSES)
    assert (nom, confiance) == ("Unknown", pytest.approx(0.7))
    assert isinstance(confiance, float)


def test_info_maladie_connue_et_valeur_par_defaut():
    assert rules.disease_info("Peacock Spot", {"Peacock Spot": INFO}) is INFO
    assert rules.disease_info("Unknown", {}) == {"description": "Unknown disease or pest detected.", "severity": "Low"}


@pytest.mark.parametrize(
    "coords, attendu",
    [
        ([CARRE], [tuple(c) for c in CARRE]),
        (CARRE, [tuple(c) for c in CARRE]),
        ([{"lng": 1, "lat": 2}, {"lat": 3}], [(1, 2), (0, 3)]),
    ],
    ids=["geojson", "liste-plate", "objets-avec-defauts"],
)
def test_contour_du_verger(coords, attendu):
    assert rules.grove_ring(coords) == attendu


def test_verger_contenant_le_point_premier_trouve():
    vergers = [
        ("sans-geometrie", {}),
        ("vide", {"geometry": {"coordinates": []}}),
        ("deux-points", {"geometry": {"coordinates": [[10, 36], [11, 37]]}}),
        ("loin", {"geometry": {"coordinates": [[[0, 0], [1, 0], [1, 1]]]}}),
        ("bon", {"name": "Nord", "geometry": {"coordinates": [CARRE]}}),
        ("aussi", {"name": "Bis", "geometry": {"coordinates": [CARRE]}}),
    ]
    assert rules.grove_containing(36.5, 10.5, vergers) == ("bon", "Nord")


def test_aucun_verger_ne_contient_le_point():
    assert rules.grove_containing(1.0, 1.0, [("a", {"geometry": {"coordinates": [CARRE]}})]) is None


def test_contour_malforme_interrompt_la_recherche():
    vergers = [("a", {"geometry": {"coordinates": [[]]}}), ("b", {"geometry": {"coordinates": [CARRE]}})]
    with pytest.raises(IndexError):
        rules.grove_containing(36.5, 10.5, vergers)


def _record(**kw):
    args = dict(user_id="u", disease_name="Peacock Spot", confidence=0.87, info=INFO, image_url="https://i",
                now=NOW, latitude=None, longitude=None, grove_id=None)
    args.update(kw)
    return rules.build_analysis_record(**args)


def test_enregistrement_sans_position_ni_verger():
    assert _record() == {"userId": "u", "diseaseName": "Peacock Spot", "confidence": 0.87, "severity": "Medium",
                         "description": "Taches.", "imageUrl": "https://i", "timestamp": NOW}


def test_enregistrement_avec_position_et_verger():
    r = _record(latitude=0.0, longitude=10.0, grove_id="g1")
    assert r["location"] == {"lat": 0.0, "lng": 10.0}  # 0 est une position valide
    assert r["groveId"] == "g1"


def test_enregistrement_position_incomplete_ignoree():
    assert "location" not in _record(latitude=36.0)


def _alert(**kw):
    args = dict(user_id="u", grove_id=None, grove_name="Field scan", disease_name="Peacock Spot",
                confidence=0.874, info=INFO, image_url="https://i", now=NOW)
    args.update(kw)
    return rules.build_disease_alert(**args)


def test_alerte_gravite_moyenne_veille():
    a = _alert()
    assert a["severity"] == "watch" and a["groveId"] == ""
    assert a["message"] == "Peacock Spot detected with 87% confidence. Use AI recommendation for treatment guidance."
    assert a["metadata"] == {"diseaseName": "Peacock Spot", "confidence": 0.874, "imageUrl": "https://i"}
    assert (a["date"], a["read"], a["deviation"]) == (NOW, False, 0)


def test_alerte_gravite_haute_anomalie():
    assert _alert(info={"description": "d", "severity": "High"}, grove_id="g1")["severity"] == "anomaly"


def test_notification_de_maladie():
    assert rules.disease_push("u", _alert()) == (
        "u", "disease_detection", "watch", "Disease Detected: Peacock Spot",
        "87% confidence. Use AI recommendation for treatment guidance.")


def test_reponse_analyse():
    assert rules.analysis_response("id-1", _record(grove_id="g1")) == {
        "analysisId": "id-1", "diseaseName": "Peacock Spot", "confidence": 0.87, "severity": "Medium",
        "description": "Taches.", "imageUrl": "https://i"}


# ─── Recommandation ───────────────────────────────────────────────────────────

METEO = {"temp": 38, "humidity": 85, "wind": 3, "description": "clear sky"}


def test_ligne_meteo():
    assert rules.weather_line(METEO) == "Temperature: 38\u00b0C, Humidity: 85%, Wind: 3 m/s, Conditions: clear sky"
    assert rules.weather_line(None) == ""


def test_traitements_recents_cinq_plus_recents():
    logs = [{"product": f"P{i}", "date": f"2026-12-0{i}T10:00"} for i in range(1, 8)]
    assert rules.recent_treatments_brief(logs) == (
        "Recent treatments: P7 (2026-12-07), P6 (2026-12-06), P5 (2026-12-05), P4 (2026-12-04), P3 (2026-12-03)")
    assert rules.recent_treatments_brief([]) == ""
    assert rules.recent_treatments_brief([{}]) == "Recent treatments:  ()"


def test_tendance_ndvi():
    vi = [{"date": "2026-12-01", "ndvi": {"mean": 0.5}}, {"date": "2026-12-03", "ndvi": {"mean": 0.61234}},
          {"date": "2026-12-04", "ndvi": 0.7}, {"date": "2026-12-02", "ndvi": {}}]
    assert rules.ndvi_trend(vi) == "NDVI trend: 0.612 \u2192 0.000 \u2192 0.500"
    assert rules.ndvi_trend([{"date": "x", "ndvi": 1}]) == ""


def _prompt(**kw):
    args = dict(disease_name="Peacock Spot", confidence=0.87, severity="High", grove_name="", grove_area=0,
                season="Winter", month_year="December 2026", weather_ctx="", scans_ctx="", treatments_ctx="",
                ndvi_ctx="")
    args.update(kw)
    return rules.build_recommendation_prompt(**args)


def test_prompt_minimal():
    p = _prompt()
    assert "Diagnosis: Peacock Spot (87.0% confidence, High severity)\n\nSeason: Winter (December 2026)\n\n" in p
    assert "Grove:" not in p and "Weather:" not in p
    assert "- Practical quantities\n" in p
    assert p.endswith("- Include monitoring/inspection steps between treatment steps")


def test_prompt_complet():
    p = _prompt(grove_name="Nord", grove_area=2.5, weather_ctx="Temperature: 38", scans_ctx="Recent scans: X",
                treatments_ctx="Recent treatments: Y", ndvi_ctx="NDVI trend: 0.5")
    assert ("Grove: Nord (2.5 ha)\nSeason: Winter (December 2026)\nWeather: Temperature: 38\n"
            "Recent scans: X\nRecent treatments: Y\nNDVI trend: 0.5\n") in p
    assert "Include product quantities for 2.5 ha if relevant." in p
    assert "- Product quantities for 2.5 hectares\n" in p


def test_reponse_gemini():
    contexte = {"season": "Winter"}
    assert rules.gemini_recommendation({"advice": "A", "steps": [1]}, contexte) == {
        "recommendation": "A", "steps": [1], "source": "gemini", "context": contexte}
    assert rules.gemini_recommendation({}, contexte)["recommendation"] == ""
    assert rules.gemini_recommendation({}, contexte)["steps"] == []


@pytest.mark.parametrize("donnees", [[1, 2], "texte", 3])
def test_reponse_gemini_non_objet_leve(donnees):
    with pytest.raises(AttributeError):
        rules.gemini_recommendation(donnees, {})


def test_etapes_locales_titres_jours_priorites():
    actions = ["Spray copper \u2014 1%", "Prune (dense)", "A" * 60, "D", "E", "F", "G"]
    steps = rules.local_steps(actions, 0, None)
    assert [s["title"] for s in steps] == ["Spray copper", "Prune", "A" * 50, "D", "E", "F", "G"]
    assert [s["dayOffset"] for s in steps] == [0, 3, 7, 14, 21, 35, 42]
    assert [s["priority"] for s in steps] == ["high", "medium", "medium", "low", "low", "low", "low"]
    assert steps[0]["description"] == "Spray copper \u2014 1%"


@pytest.mark.parametrize(
    "surface, meteo, suffixe",
    [
        (2.5, None, " Coverage: 2.5 hectares."),
        (0, {"temp": 36}, " Apply in early morning or evening due to high temperature."),
        (1, {"temp": 38}, " Coverage: 1 hectares. Apply in early morning or evening due to high temperature."),
        (0, {"temp": 35}, ""),
        (0, {}, ""),
        (0, {"humidity": 90}, ""),
    ],
    ids=["surface", "chaleur", "les-deux", "35-pas-chaud", "meteo-vide", "sans-temperature"],
)
def test_etapes_locales_notes(surface, meteo, suffixe):
    assert rules.local_steps(["Action"], surface, meteo)[0]["description"] == "Action" + suffixe


def test_actions_locales_et_maladie_inconnue():
    table = {"Healthy": {"actions": ["H"]}, "Peacock Spot": {"actions": ["P"]}}
    assert rules.local_actions("Peacock Spot", table) == ["P"]
    assert rules.local_actions("Inconnue", table) == ["H"]


def test_reponse_locale():
    assert rules.recommendation_response("R", [], {"c": 1}) == {
        "recommendation": "R", "steps": [], "source": "local", "context": {"c": 1}}
