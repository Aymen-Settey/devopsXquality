"""Tests unitaires purs de services/operation_rules.py (sans Firestore, sans FastAPI, sans horloge).

Les règles extraites de services/operations.py et de routers/operations.py (PA-19) sont testées
directement, à partir de données en mémoire. Le comportement des routes et du service reste
couvert par tests/test_operations.py.
"""

import datetime
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from services import operation_rules as rules  # noqa: E402

UTC = datetime.timezone.utc
NOW = datetime.datetime(2026, 12, 25, 9, 0, tzinfo=UTC)


def _h(hours):
    return NOW - datetime.timedelta(hours=hours)


# ─── Métriques ────────────────────────────────────────────────────────────────

def test_fenetre_garde_les_recentes_et_les_dates_inutilisables():
    docs = [("a", {"createdAt": _h(1)}), ("b", {"createdAt": _h(48)}), ("c", {"createdAt": "texte"}),
            ("d", {}), ("e", {"createdAt": _h(24), "id": "x"})]

    jobs = rules.jobs_in_window(docs, cutoff=_h(24))

    assert [j["id"] for j in jobs] == ["a", "c", "d", "x"]  # « id » du document prioritaire, comme avant


def test_comptes_par_statut():
    jobs = [{"status": "completed"}, {"status": "failed"}, {"status": "failed", "willRetry": True},
            {"status": "running"}, {"status": "queued", "deadLetteredAt": NOW}, {}]

    assert rules.status_counts(jobs) == {"total": 6, "completed": 1, "failed": 1, "running": 1, "queued": 1,
                                         "deadLettered": 1}


def test_ventilation_par_action():
    jobs = [
        {"action": "sync", "status": "completed"},
        {"action": "sync", "status": "failed", "willRetry": True, "deadLetteredAt": NOW},
        {"action": "sync", "status": "cancelled"},
        {"status": "total"},  # un statut égal à une clé de compteur est compté, comme avant
        {"action": "", "status": None},
    ]

    vente = rules.action_breakdown(jobs)

    assert vente["sync"] == {"total": 3, "completed": 1, "failed": 0, "running": 0, "queued": 0, "deadLettered": 1}
    assert vente["unknown"]["total"] == 3


def test_durees_des_taches_terminees():
    debut = _h(1)
    jobs = [
        {"status": "completed", "startedAt": debut, "completedAt": debut + datetime.timedelta(seconds=90)},
        {"status": "completed", "startedAt": debut, "completedAt": debut - datetime.timedelta(seconds=5)},
        {"status": "completed", "startedAt": "texte", "completedAt": debut},
        {"status": "completed", "startedAt": debut},
        {"status": "running", "startedAt": debut, "completedAt": debut},
    ]

    assert rules.completed_durations(jobs) == [90.0, 0.0]


def test_echecs_recents_limites_et_dates_converties():
    jobs = [{"id": f"j{i}", "status": "failed", "action": None, "errorMessage": f"e{i}", "createdAt": _h(i)}
            for i in range(7)]
    jobs.insert(0, {"id": "relance", "status": "failed", "willRetry": True})

    echecs = rules.recent_failures(jobs)

    assert [e["id"] for e in echecs] == ["j0", "j1", "j2", "j3", "j4"]
    assert echecs[0] == {"id": "j0", "action": "unknown", "errorMessage": "e0", "createdAt": NOW.isoformat()}


@pytest.mark.parametrize("reussies, echouees, taux", [(2, 1, 66.67), (0, 0, 0.0), (0, 3, 0.0), (5, 0, 100.0)])
def test_taux_de_reussite(reussies, echouees, taux):
    assert rules.success_rate(reussies, echouees) == taux


def test_duree_moyenne():
    assert rules.average_duration([1.0, 2.0, 2.0]) == 1.67
    assert rules.average_duration([]) is None


def test_reponse_des_metriques():
    jobs = [{"id": "a", "status": "completed", "action": "sync"}, {"id": "b", "status": "failed", "action": "sync"}]

    m = rules.metrics_response(7, jobs)

    assert list(m) == ["days", "total", "completed", "failed", "running", "queued", "deadLettered", "successRate",
                       "averageDurationSeconds", "byAction", "recentFailures"]
    assert (m["days"], m["total"], m["successRate"], m["averageDurationSeconds"]) == (7, 2, 50.0, None)
    assert [f["id"] for f in m["recentFailures"]] == ["b"]


# ─── Traitement d'une tâche ───────────────────────────────────────────────────

def test_reglages_par_defaut():
    assert rules.job_settings({}, "j1", 3, True) == {
        "user_id": "anonymous", "action": None, "payload": {}, "attempt": 1, "max_attempts": 3,
        "auto_retry": True, "root_job_id": "j1"}


def test_reglages_explicites():
    job = {"userId": "u1", "action": "a", "payload": {"x": 1}, "attempt": "2", "maxAttempts": -4,
           "autoRetryEnabled": 0, "rootJobId": 7}

    assert rules.job_settings(job, "j1", 3, True) == {
        "user_id": "u1", "action": "a", "payload": {"x": 1}, "attempt": 2, "max_attempts": 1,
        "auto_retry": False, "root_job_id": "7"}


def test_reglages_valeur_illisible_leve():
    with pytest.raises(ValueError):
        rules.job_settings({"attempt": "deux"}, "j1", 3, True)


def test_nouvelle_tentative_pas_encore_due():
    lectures = []

    def horloge():
        lectures.append(1)
        return NOW

    assert rules.retry_not_due(NOW + datetime.timedelta(seconds=1), horloge) is True
    assert rules.retry_not_due(NOW, horloge) is False
    assert len(lectures) == 2
    assert rules.retry_not_due(None, horloge) is False
    assert rules.retry_not_due("texte", horloge) is False
    assert len(lectures) == 2  # l'horloge n'est lue que pour une date utilisable


def test_mises_a_jour_en_cours_et_terminee():
    assert rules.running_update(NOW) == {"status": "running", "startedAt": NOW, "errorMessage": None,
                                         "willRetry": False, "retryJobId": None, "nextRetryAt": None}
    termine = rules.completed_update(NOW, {"r": 1})
    assert (termine["status"], termine["completedAt"], termine["result"]) == ("completed", NOW, {"r": 1})


def _settings(**kw):
    base = {"user_id": "u1", "action": "a", "payload": {}, "attempt": 1, "max_attempts": 3, "auto_retry": True,
            "root_job_id": "r"}
    base.update(kw)
    return base


@pytest.mark.parametrize(
    "tentative, maximum, auto, relance, epuise",
    [(1, 3, True, True, False), (2, 3, True, True, False), (3, 3, True, False, True),
     (5, 3, True, False, True), (1, 3, False, False, False), (3, 3, False, False, False)],
)
def test_decision_relance_ou_file_d_erreurs(tentative, maximum, auto, relance, epuise):
    s = _settings(attempt=tentative, max_attempts=maximum, auto_retry=auto)

    assert (rules.should_retry(s), rules.attempts_exhausted(s)) == (relance, epuise)


def test_audit_de_succes():
    assert rules.success_audit("j1", _settings()) == {"jobId": "j1", "action": "a", "attempt": 1, "maxAttempts": 3}


def test_issue_par_defaut_et_surchargee():
    assert rules.failure_outcome() == {"should_retry": False, "retry_job_id": None, "next_retry_time": None,
                                       "retry_backoff_seconds": None, "dead_letter_id": None,
                                       "dead_letter_reason": None, "retry_schedule_error": None}
    assert rules.failure_outcome(should_retry=True, retry_job_id="n")["retry_job_id"] == "n"


def test_mise_a_jour_d_echec_avec_relance():
    suivante = NOW + datetime.timedelta(seconds=30)
    issue = rules.failure_outcome(should_retry=True, retry_job_id="n", next_retry_time=suivante, retry_backoff_seconds=30)

    u = rules.failure_update(NOW, "boom", _settings(), issue)

    assert (u["status"], u["errorMessage"], u["willRetry"], u["retryJobId"], u["nextRetryAt"]) == (
        "failed", "boom", True, "n", suivante)
    assert (u["retryScheduledAt"], u["deadLetteredAt"], u["rootJobId"]) == (NOW, None, "r")


def test_mise_a_jour_d_echec_en_file_d_erreurs():
    issue = rules.failure_outcome(dead_letter_id="dl", dead_letter_reason="max-attempts-exceeded")

    u = rules.failure_update(NOW, "boom", _settings(attempt=3), issue)

    assert (u["willRetry"], u["retryScheduledAt"], u["deadLetteredAt"], u["deadLetterId"]) == (False, None, NOW, "dl")
    assert u["attempt"] == 3


def test_audit_d_echec():
    suivante = NOW + datetime.timedelta(seconds=30)
    avec = rules.failure_audit("j1", _settings(), rules.failure_outcome(next_retry_time=suivante), "boom")
    sans = rules.failure_audit("j1", _settings(), rules.failure_outcome(retry_schedule_error="x"), "boom")

    assert avec["nextRetryAt"] == suivante.isoformat() and avec["error"] == "boom"
    assert sans["nextRetryAt"] is None and sans["retryScheduleError"] == "x"
    assert list(avec) == ["jobId", "action", "attempt", "maxAttempts", "willRetry", "retryJobId", "nextRetryAt",
                          "deadLetterId", "retryScheduleError", "error"]


# ─── Planifications dues ──────────────────────────────────────────────────────

@pytest.mark.parametrize("demande, retenu", [(0, 1), (-3, 1), (1, 1), (10, 10), (50, 50), (51, 50), ("7", 7)])
def test_nombre_de_planifications_borne(demande, retenu):
    assert rules.clamp_max_schedules(demande) == retenu


def test_planifications_dues_triees_et_limitees():
    docs = [("s1", {"nextRunAt": _h(1)}), ("s2", {"nextRunAt": _h(3)}), ("s3", {"nextRunAt": NOW}),
            ("s4", {"nextRunAt": NOW + datetime.timedelta(minutes=1)}), ("s5", {}), ("s6", {"nextRunAt": "texte"}),
            ("s7", {"nextRunAt": _h(2)})]

    assert rules.due_schedules(docs, NOW, 10) == ["s2", "s7", "s1", "s3"]
    assert rules.due_schedules(docs, NOW, 2) == ["s2", "s7"]
    assert rules.due_schedules([], NOW, 5) == []


def test_planification_ignoree():
    assert rules.skipped_entry("s1", {"reason": "disabled"}) == {"scheduleId": "s1", "reason": "disabled"}
    assert rules.skipped_entry("s1", {}) == {"scheduleId": "s1", "reason": "not-claimed"}


def test_charge_de_la_tache_planifiee_modifiee_sur_place():
    charge = {"groveId": "g1"}

    assert rules.mark_scheduled_payload(charge, "s1", "202612250900") is charge
    assert charge == {"groveId": "g1", "scheduleId": "s1", "runWindowKey": "202612250900"}
    assert rules.mark_scheduled_payload({}, "s1", "") == {"scheduleId": "s1"}


def test_mises_a_jour_de_la_planification():
    plus_tard = NOW + datetime.timedelta(seconds=2)
    assert rules.run_due_success_update("j1", NOW) == {"lastJobId": "j1", "updatedAt": NOW, "lastRunError": None}
    assert rules.run_due_failure_update(NOW, plus_tard, "boom") == {
        "nextRunAt": NOW, "updatedAt": plus_tard, "lastRunError": "boom", "lastRunWindowKey": None, "lastRunSource": None}


def test_resume_et_reponse_de_l_execution():
    issue = {"createdJobs": [{"j": 1}, {"j": 2}], "failures": [{"f": 1}], "skipped": []}

    assert rules.run_due_summary("manual", 10, 3, issue) == {
        "trigger": "manual", "requestedMax": 10, "dueSchedules": 3, "createdJobs": 2, "failedSchedules": 1,
        "skippedSchedules": 0}
    assert rules.run_due_response(3, issue) == {"processed": 3, "createdJobs": [{"j": 1}, {"j": 2}],
                                                "failures": [{"f": 1}], "skipped": []}
