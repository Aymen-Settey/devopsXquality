"""Tests de services/operations.py et routers/operations.py : tâches d'opération, planifications, métriques.

Les fonctions du service sont appelées directement, et les routes par TestClient. Firestore,
l'authentification (auth), les traitements de verger (services.grove_ops), les transactions
Firestore et les threads sont remplacés par des faux en mémoire, avec la même méthode que
tests/test_treatments.py, dont le faux Firestore est réutilisé. utils est le vrai module (pur).
Aucun réseau, aucune base réelle, aucun thread réel.
"""

import asyncio
import datetime
import importlib
import sys
import types
from pathlib import Path

import pytest
from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient

SERVER_DIR = Path(__file__).resolve().parents[1]
TESTS_DIR = Path(__file__).resolve().parent
sys.path.insert(0, str(SERVER_DIR))
sys.path.insert(0, str(TESTS_DIR))

from services.errors import INTERNAL_ERROR  # noqa: E402
from test_treatments import _DocRef, _FakeDb, _Query, _Snap  # noqa: E402

UTC = datetime.timezone.utc


# ---------------------------------------------------------------------------
# Faux Firestore étendu : set(merge) sur les documents, get(transaction) et transactions
# ---------------------------------------------------------------------------

class _OpsDocRef(_DocRef):
    def get(self, transaction=None):
        return _Snap(self.id, self._db.docs.get(self.path), self)

    def set(self, data, merge=False):  # le code testé écrit toujours avec merge=True
        self._db.sets.append((self.path, dict(data), merge))
        self._db.docs.setdefault(self.path, {}).update(data)


class _OpsQuery(_Query):
    def document(self, doc_id):
        return _OpsDocRef(self._db, self._path + (doc_id,))


class _Transaction:
    def __init__(self, db):
        self._db = db

    def set(self, ref, data, merge=False):
        self._db.transaction_sets.append(ref.path)
        ref.set(data, merge=merge)


class _OpsDb(_FakeDb):
    def __init__(self, docs=None, failing=()):
        super().__init__(docs, failing)
        self.sets = []
        self.transaction_sets = []

    def collection(self, name):
        return _OpsQuery(self, (name,))

    def transaction(self):
        return _Transaction(self)


# ---------------------------------------------------------------------------
# Chargement du service et du routeur avec les faux modules
# ---------------------------------------------------------------------------

class _State:
    """Comportement des faux modules (auth, grove_ops) et traces des appels."""

    def __init__(self):
        self.groves = {"g1": {"userId": "u1"}, "g-libre": {}, "g-autre": {"userId": "u2"}}
        self.resolve_error = None
        self.role_error = None
        self.scheduler_error = None
        self.limited = set()
        self.grove_errors = {}
        self.retry_error = None
        self.rate_limits = []
        self.audits = []
        self.grove_calls = []
        self.scheduled = []
        self.scheduler_checks = []


def _fake_auth(state):
    auth = types.ModuleType("auth")

    def resolve_request_user_id(request, claimed_user_id=None, required=False):
        if state.resolve_error is not None:
            raise state.resolve_error
        return claimed_user_id

    def require_operator_role(request, user_id):
        if state.role_error is not None:
            raise state.role_error

    def verify_schedule_run_due_scheduler_access(request, trigger):
        state.scheduler_checks.append(trigger)
        if state.scheduler_error is not None:
            raise state.scheduler_error

    def get_grove_and_authorize(request, grove_id):
        if grove_id not in state.groves:
            raise HTTPException(status_code=404, detail="Grove not found")
        return None, dict(state.groves[grove_id]), ""

    def enforce_rate_limit(scope, key, max_calls, window_seconds=60):
        state.rate_limits.append((scope, key, max_calls))
        if scope in state.limited:
            raise HTTPException(status_code=429, detail="Too many requests")

    auth.resolve_request_user_id = resolve_request_user_id
    auth.require_operator_role = require_operator_role
    auth.verify_schedule_run_due_scheduler_access = verify_schedule_run_due_scheduler_access
    auth.get_grove_and_authorize = get_grove_and_authorize
    auth.enforce_rate_limit = enforce_rate_limit
    auth.audit_operation = lambda action, user_id, status, metadata=None: state.audits.append(
        (action, user_id, status, metadata))
    return auth


def _fake_grove_ops(state):
    grove_ops = types.ModuleType("services.grove_ops")

    def core(name):
        def run(arg):
            state.grove_calls.append((name, arg))
            if name in state.grove_errors:
                raise state.grove_errors[name]
            return {"core": name, "arg": arg, "at": datetime.datetime(2026, 12, 1, tzinfo=UTC)}
        return run

    grove_ops.run_sync_satellite_core = core("sync")
    grove_ops.run_grove_health_core = core("health")
    grove_ops.run_check_alerts_core = core("alerts")
    return grove_ops


@pytest.fixture
def load(monkeypatch):
    """Charge services.operations et routers.operations ; renvoie (client, service, routeur, état)."""

    def _load(db):
        state = _State()
        monkeypatch.setitem(sys.modules, "config", types.SimpleNamespace(
            db=db, API_REQUIRE_AUTH=False,
            OPERATION_JOB_ACTIONS={"sync_satellite", "compute_health", "sync_and_compute", "check_alerts"},
            RATE_LIMIT_SYNC_PER_WINDOW=10, RATE_LIMIT_HEALTH_PER_WINDOW=20,
            RATE_LIMIT_ALERTS_PER_WINDOW=5, RATE_LIMIT_READ_PER_WINDOW=60,
            API_OPERATION_JOB_AUTO_RETRY_ENABLED=True, API_OPERATION_JOB_MAX_ATTEMPTS=3,
            API_OPERATION_JOB_BASE_BACKOFF_SECONDS=30, API_OPERATION_JOB_MAX_BACKOFF_SECONDS=600,
        ))
        monkeypatch.setitem(sys.modules, "auth", _fake_auth(state))
        monkeypatch.setitem(sys.modules, "services.grove_ops", _fake_grove_ops(state))
        firestore = types.ModuleType("firebase_admin.firestore")
        firestore.transactional = lambda func: func  # la logique transactionnelle s'exécute telle quelle
        firebase_admin = types.ModuleType("firebase_admin")
        firebase_admin.firestore = firestore
        monkeypatch.setitem(sys.modules, "firebase_admin", firebase_admin)
        monkeypatch.setitem(sys.modules, "firebase_admin.firestore", firestore)

        for name in ("services.operations", "routers.operations"):
            monkeypatch.delitem(sys.modules, name, raising=False)
        service = importlib.import_module("services.operations")
        router = importlib.import_module("routers.operations")

        state.real_schedule = service.schedule_operation_job_processing

        def schedule(job_id, delay_seconds=0):
            state.scheduled.append((job_id, delay_seconds))
            if state.retry_error is not None:
                raise state.retry_error

        monkeypatch.setattr(service, "schedule_operation_job_processing", schedule)
        app = FastAPI()
        app.include_router(router.router)
        return TestClient(app), service, router, state

    yield _load
    for name in ("services.operations", "routers.operations"):
        sys.modules.pop(name, None)


def _now():
    return datetime.datetime.now(UTC)


def _ago(**delta):
    return _now() - datetime.timedelta(**delta)


def _job(**fields):
    base = {"userId": "u1", "action": "check_alerts", "status": "queued", "payload": {}, "createdAt": _ago(hours=1)}
    base.update(fields)
    return base


def _proche(ecart, attendu):
    """Deux appels successifs à datetime.now() : écart attendu à quelques secondes près."""
    return abs(ecart - attendu) < datetime.timedelta(seconds=5)


def _audit(state, action):
    """Dernier audit de cette action (les tâches de fond ajoutent les leurs après la réponse)."""
    return [a for a in state.audits if a[0] == action][-1]


def _sets(db, path):
    return [data for p, data, _ in db.sets if p == tuple(path.split("/"))]


# ---------------------------------------------------------------------------
# Service : validation, limites de débit, création, délai, threads, file d'erreurs
# ---------------------------------------------------------------------------

@pytest.mark.parametrize(
    "action, grove_id, status, detail",
    [
        ("inconnue", None, 400, "Unsupported operation action."),
        ("sync_satellite", None, 400, "groveId is required for grove-scoped jobs."),
        ("compute_health", "g-autre", 403, "Grove does not belong to userId."),
        ("sync_and_compute", "absent", 404, "Grove not found"),
    ],
)
def test_validation_action_refusee(load, action, grove_id, status, detail):
    _, service, _, _ = load(_OpsDb())

    with pytest.raises(HTTPException) as exc:
        service.validate_operation_action_payload(None, "u1", action, grove_id)

    assert (exc.value.status_code, exc.value.detail) == (status, detail)


def test_validation_action_acceptee(load):
    _, service, _, _ = load(_OpsDb())

    assert service.validate_operation_action_payload(None, "u1", "sync_satellite", "g1") == {"groveId": "g1"}
    assert service.validate_operation_action_payload(None, "u1", "compute_health", "g-libre") == {"groveId": "g-libre"}
    assert service.validate_operation_action_payload(None, "u1", "check_alerts", "g-autre") == {}


@pytest.mark.parametrize(
    "action, attendu",
    [
        ("sync_satellite", ("job-start-sync", "u1:g1", 10)),
        ("sync_and_compute", ("job-start-sync", "u1:g1", 10)),
        ("compute_health", ("job-start-health", "u1:g1", 20)),
        ("check_alerts", ("job-start-alerts", "u1", 5)),
    ],
)
def test_limite_de_debit_par_famille_d_action(load, action, attendu):
    _, service, _, state = load(_OpsDb())

    service.enforce_operation_start_rate_limit("u1", action, {"groveId": "g1"})

    assert state.rate_limits == [attendu]


def test_limite_de_debit_sans_verger(load):
    _, service, _, state = load(_OpsDb())

    service.enforce_operation_start_rate_limit("u1", "compute_health", {})

    assert state.rate_limits == [("job-start-health", "u1:", 20)]


def test_creation_de_tache_valeurs_par_defaut(load):
    db = _OpsDb()
    _, service, _, _ = load(db)

    job_id = service.create_operation_job("u1", "check_alerts", attempt=0)

    doc = db.data(f"operation_jobs/{job_id}")
    assert job_id == "auto-1"
    assert (doc["status"], doc["payload"], doc["attempt"], doc["maxAttempts"], doc["autoRetryEnabled"]) == (
        "queued", {}, 1, 3, True)
    assert doc["retryOf"] is None and doc["rootJobId"] is None and doc["willRetry"] is False
    assert doc["createdAt"].tzinfo is not None
    assert all(doc[k] is None for k in ("startedAt", "completedAt", "deadLetteredAt", "deadLetterId"))


def test_creation_de_tache_valeurs_explicites(load):
    db = _OpsDb()
    _, service, _, _ = load(db)
    echeance = _now()

    job_id = service.create_operation_job(
        "u1", "sync_satellite", payload={"groveId": "g1"}, retry_of="j0", attempt=2, max_attempts=0,
        auto_retry_enabled=0, root_job_id="r", next_retry_at=echeance, retry_backoff_seconds=30)

    doc = db.data(f"operation_jobs/{job_id}")
    assert (doc["payload"], doc["retryOf"], doc["attempt"], doc["maxAttempts"], doc["autoRetryEnabled"]) == (
        {"groveId": "g1"}, "j0", 2, 1, False)
    assert (doc["rootJobId"], doc["nextRetryAt"], doc["retryBackoffSeconds"]) == ("r", echeance, 30)


@pytest.mark.parametrize("tentative, delai", [(1, 30), (2, 30), (3, 60), (4, 120), (5, 240), (6, 480), (7, 600), (12, 600)])
def test_delai_avant_nouvelle_tentative(load, tentative, delai):
    _, service, _, _ = load(_OpsDb())

    assert service.compute_operation_job_backoff_seconds(tentative) == delai


def test_programmation_sans_delai_lance_un_thread(load, monkeypatch):
    _, service, _, state = load(_OpsDb())
    lances = []

    class Thread:
        def __init__(self, target, daemon):
            lances.append(("thread", daemon))
            self.target = target

        def start(self):
            self.target()

    monkeypatch.setattr(service, "threading", types.SimpleNamespace(Thread=Thread))
    monkeypatch.setattr(service, "process_operation_job", lambda job_id: lances.append(("traitement", job_id)))

    state.real_schedule("j1", delay_seconds=0)

    assert lances == [("thread", True), ("traitement", "j1")]


def test_programmation_avec_delai_lance_un_minuteur_et_journalise_l_erreur(load, monkeypatch, caplog):
    _, service, _, state = load(_OpsDb())
    lances = []

    class Timer:
        def __init__(self, delay, target):
            lances.append(("timer", delay))
            self.target = target
            self.daemon = False

        def start(self):
            lances.append(("daemon", self.daemon))
            self.target()

    def traitement_en_erreur(job_id):
        raise RuntimeError("panne")

    monkeypatch.setattr(service, "threading", types.SimpleNamespace(Timer=Timer))
    monkeypatch.setattr(service, "process_operation_job", traitement_en_erreur)

    state.real_schedule("j1", delay_seconds=45)

    assert lances == [("timer", 45), ("daemon", True)]
    # PA-17 : l'erreur passe par le journal (services/errors.log_error), avec sa trace.
    assert "Error processing a scheduled operation job" in caplog.text and "panne" in caplog.text


def test_envoi_en_file_d_erreurs(load):
    db = _OpsDb()
    _, service, _, _ = load(db)
    cree = datetime.datetime(2026, 12, 1, tzinfo=UTC)

    dl_id = service.send_operation_job_to_dead_letter("j1", {"action": "x", "createdAt": cree}, "raison")

    doc = db.data(f"operation_jobs_dead_letter/{dl_id}")
    assert (doc["action"], doc["createdAt"], doc["jobId"], doc["reason"]) == ("x", cree.isoformat(), "j1", "raison")
    assert isinstance(doc["deadLetteredAt"], datetime.datetime)


def test_cle_de_fenetre(load):
    _, service, _, _ = load(_OpsDb())

    assert service.schedule_run_window_key(datetime.datetime(2026, 12, 25, 9, 7)) == "202612250907"


# ---------------------------------------------------------------------------
# Service : réservation d'une planification due (transaction)
# ---------------------------------------------------------------------------

NOW = datetime.datetime(2026, 12, 25, 9, 0, tzinfo=UTC)


@pytest.mark.parametrize(
    "schedule, raison",
    [
        (None, "not-found"),
        ({"userId": "u2", "nextRunAt": NOW}, "forbidden"),
        ({"userId": "u1", "enabled": False, "nextRunAt": NOW}, "disabled"),
        ({"userId": "u1"}, "not-due"),
        ({"userId": "u1", "nextRunAt": "2026-12-25"}, "not-due"),
        ({"userId": "u1", "nextRunAt": NOW + datetime.timedelta(minutes=1)}, "not-due"),
        ({"userId": "u1", "nextRunAt": NOW, "lastRunWindowKey": "202612250900"}, "already-claimed-window"),
        ({"userId": "u1", "nextRunAt": NOW, "intervalHours": 169}, "invalid-interval"),
        ({"userId": "u1", "nextRunAt": NOW, "intervalHours": -1}, "invalid-interval"),
    ],
)
def test_reservation_refusee(load, schedule, raison):
    db = _OpsDb({"operation_schedules/s1": schedule} if schedule is not None else {})
    _, service, _, _ = load(db)

    assert service.claim_due_schedule_for_run("s1", "u1", NOW, "manual") == {"claimed": False, "reason": raison}
    assert db.sets == []


def test_reservation_reussie(load):
    db = _OpsDb({"operation_schedules/s1": {
        "userId": "u1", "nextRunAt": NOW - datetime.timedelta(hours=1), "intervalHours": 0,
        "lastRunWindowKey": "202612250800", "action": "compute_health", "payload": {"groveId": "g1"}}})
    _, service, _, _ = load(db)

    claim = service.claim_due_schedule_for_run("s1", "u1", NOW, "scheduler")

    assert claim == {"claimed": True, "action": "compute_health", "payload": {"groveId": "g1"},
                     "intervalHours": 24, "runWindowKey": "202612250900"}  # 0 → 24 h par défaut
    assert db.transaction_sets == [("operation_schedules", "s1")]
    assert _sets(db, "operation_schedules/s1") == [{
        "lastRunAt": NOW, "nextRunAt": NOW + datetime.timedelta(hours=24), "updatedAt": NOW,
        "lastRunWindowKey": "202612250900", "lastRunSource": "scheduler", "lastRunError": None}]


def test_reservation_sans_action_ni_charge(load):
    db = _OpsDb({"operation_schedules/s1": {"userId": "u1", "nextRunAt": NOW, "intervalHours": 168}})
    _, service, _, _ = load(db)

    claim = service.claim_due_schedule_for_run("s1", "u1", NOW, "manual")

    assert (claim["action"], claim["payload"], claim["intervalHours"]) == ("", {}, 168)


# ---------------------------------------------------------------------------
# Service : métriques
# ---------------------------------------------------------------------------

def test_metriques_comptes_durees_et_ventilation(load):
    debut = _ago(minutes=10)
    db = _OpsDb({
        "operation_jobs/j1": _job(action="sync_satellite", status="completed", startedAt=debut,
                                  completedAt=debut + datetime.timedelta(seconds=60), createdAt=_ago(hours=1)),
        "operation_jobs/j2": _job(action="compute_health", status="failed", errorMessage="e1",
                                  deadLetteredAt=_ago(hours=1), createdAt=_ago(hours=2)),
        "operation_jobs/j3": _job(status="failed", willRetry=True, createdAt=_ago(hours=3)),
        "operation_jobs/j4": _job(action="sync_and_compute", status="running", createdAt=_ago(hours=4)),
        "operation_jobs/j5": _job(action=None, status="queued", createdAt=_ago(hours=5)),
        "operation_jobs/j6": _job(status="completed", createdAt=_ago(days=10)),
        "operation_jobs/j7": _job(userId="u2", status="completed"),
        "operation_jobs/j8": _job(action="sync_satellite", status="cancelled", createdAt=_ago(hours=6)),
        "operation_jobs/j9": _job(action="sync_satellite", status="completed", createdAt=_ago(hours=7)),
        "operation_jobs/j10": _job(action="sync_satellite", status=None, createdAt=_ago(hours=8),
                                   startedAt=debut, completedAt=debut),
    })
    _, service, _, _ = load(db)

    m = service.compute_operation_metrics("u1", days=7)

    assert (m["days"], m["total"], m["completed"], m["failed"], m["running"], m["queued"], m["deadLettered"]) == (
        7, 8, 2, 1, 1, 1, 1)
    assert m["successRate"] == 66.67
    assert m["averageDurationSeconds"] == 60.0
    assert m["byAction"]["sync_satellite"] == {"total": 4, "completed": 2, "failed": 0, "running": 0, "queued": 0,
                                               "deadLettered": 0}
    assert m["byAction"]["compute_health"]["failed"] == 1 and m["byAction"]["compute_health"]["deadLettered"] == 1
    assert m["byAction"]["check_alerts"] == {"total": 1, "completed": 0, "failed": 0, "running": 0, "queued": 0,
                                             "deadLettered": 0}  # échec suivi d'une nouvelle tentative
    assert m["byAction"]["unknown"]["queued"] == 1
    assert m["byAction"]["sync_and_compute"]["running"] == 1
    assert m["recentFailures"] == [{"id": "j2", "action": "compute_health", "errorMessage": "e1",
                                    "createdAt": db.data("operation_jobs/j2")["createdAt"].isoformat()}]


def test_metriques_sans_tache(load):
    _, service, _, _ = load(_OpsDb())

    m = service.compute_operation_metrics("u1", days=3)

    assert m == {"days": 3, "total": 0, "completed": 0, "failed": 0, "running": 0, "queued": 0,
                 "deadLettered": 0, "successRate": 0.0, "averageDurationSeconds": None,
                 "byAction": {}, "recentFailures": []}


def test_metriques_cinq_echecs_au_plus_et_dates_sans_horodatage(load):
    db = _OpsDb({f"operation_jobs/j{i}": _job(status="failed", createdAt=f"2000-01-0{i}") for i in range(1, 8)})
    _, service, _, _ = load(db)

    m = service.compute_operation_metrics("u1")

    assert m["total"] == 7  # date sans timestamp() : la tâche n'est pas filtrée par la fenêtre
    assert [f["id"] for f in m["recentFailures"]] == ["j7", "j6", "j5", "j4", "j3"]
    assert m["successRate"] == 0.0


# ---------------------------------------------------------------------------
# Service : traitement d'une tâche
# ---------------------------------------------------------------------------

def test_traitement_tache_absente(load):
    db = _OpsDb()
    _, service, _, state = load(db)

    service.process_operation_job("absente")

    assert db.sets == [] and state.audits == []


def test_traitement_nouvelle_tentative_pas_encore_due(load):
    db = _OpsDb({"operation_jobs/j1": _job(nextRetryAt=_now() + datetime.timedelta(minutes=5))})
    _, service, _, state = load(db)

    service.process_operation_job("j1")

    assert db.sets == [] and state.grove_calls == []


@pytest.mark.parametrize(
    "action, appels, resultat",
    [
        ("sync_satellite", [("sync", "g1")], {"core": "sync", "arg": "g1", "at": "2026-12-01T00:00:00+00:00"}),
        ("compute_health", [("health", "g1")], {"core": "health", "arg": "g1", "at": "2026-12-01T00:00:00+00:00"}),
        ("sync_and_compute", [("sync", "g1"), ("health", "g1")], {
            "sync": {"core": "sync", "arg": "g1", "at": "2026-12-01T00:00:00+00:00"},
            "health": {"core": "health", "arg": "g1", "at": "2026-12-01T00:00:00+00:00"}}),
        ("check_alerts", [("alerts", "u1")], {"core": "alerts", "arg": "u1", "at": "2026-12-01T00:00:00+00:00"}),
    ],
)
def test_traitement_reussi_par_action(load, action, appels, resultat):
    db = _OpsDb({"operation_jobs/j1": _job(action=action, payload={"groveId": "g1"}, nextRetryAt=_ago(minutes=1))})
    _, service, _, state = load(db)

    service.process_operation_job("j1")

    assert state.grove_calls == appels
    en_cours, termine = _sets(db, "operation_jobs/j1")
    assert en_cours["status"] == "running" and en_cours["nextRetryAt"] is None
    assert termine["status"] == "completed" and termine["result"] == resultat
    assert db.data("operation_jobs/j1")["status"] == "completed"
    assert state.audits == [("operation-job", "u1", "success",
                             {"jobId": "j1", "action": action, "attempt": 1, "maxAttempts": 3})]


@pytest.mark.parametrize("action", ["sync_satellite", "compute_health", "sync_and_compute"])
def test_traitement_sans_verger_echoue(load, action):
    db = _OpsDb({"operation_jobs/j1": _job(action=action, autoRetryEnabled=False)})
    _, service, _, state = load(db)

    service.process_operation_job("j1")

    assert db.data("operation_jobs/j1")["errorMessage"] == f"Missing groveId for {action} job."
    assert state.grove_calls == []


def test_echec_programme_une_nouvelle_tentative(load):
    db = _OpsDb({"operation_jobs/j1": _job(action="inconnue", attempt=1, maxAttempts=3)})
    _, service, _, state = load(db)

    service.process_operation_job("j1")

    echec = _sets(db, "operation_jobs/j1")[-1]
    assert echec["status"] == "failed" and echec["errorMessage"] == "Unsupported operation action: inconnue"
    assert (echec["willRetry"], echec["retryJobId"], echec["retryBackoffSeconds"]) == (True, "auto-1", 30)
    assert echec["nextRetryAt"] == echec["completedAt"] + datetime.timedelta(seconds=30)
    assert echec["retryScheduledAt"] == echec["completedAt"]
    assert (echec["deadLetteredAt"], echec["deadLetterId"], echec["retryScheduleError"]) == (None, None, None)
    assert (echec["rootJobId"], echec["autoRetryEnabled"]) == ("j1", True)
    nouvelle = db.data("operation_jobs/auto-1")
    assert (nouvelle["retryOf"], nouvelle["attempt"], nouvelle["rootJobId"], nouvelle["status"]) == ("j1", 2, "j1", "queued")
    assert nouvelle["nextRetryAt"] == echec["nextRetryAt"]
    assert state.scheduled == [("auto-1", 30)]
    action, user, statut, meta = state.audits[-1]
    assert (action, user, statut) == ("operation-job", "u1", "error")
    assert meta["nextRetryAt"] == echec["nextRetryAt"].isoformat()
    assert (meta["willRetry"], meta["retryJobId"], meta["error"]) == (True, "auto-1", "Unsupported operation action: inconnue")


def test_echec_a_la_derniere_tentative_file_d_erreurs(load):
    db = _OpsDb({"operation_jobs/j1": _job(attempt=3, maxAttempts=3, rootJobId="r0")})
    _, service, _, state = load(db)
    state.grove_errors["alerts"] = RuntimeError("API en panne")

    service.process_operation_job("j1")

    echec = _sets(db, "operation_jobs/j1")[-1]
    assert (echec["willRetry"], echec["deadLetterReason"], echec["deadLetterId"]) == (False, "max-attempts-exceeded", "auto-1")
    assert echec["deadLetteredAt"] == echec["completedAt"] and echec["rootJobId"] == "r0"
    assert db.data("operation_jobs_dead_letter/auto-1")["reason"] == "max-attempts-exceeded"
    assert state.scheduled == []
    assert state.audits[-1][3]["nextRetryAt"] is None


def test_echec_de_la_programmation_de_la_nouvelle_tentative(load):
    db = _OpsDb({"operation_jobs/j1": _job()})
    _, service, _, state = load(db)
    state.grove_errors["alerts"] = RuntimeError("API en panne")
    state.retry_error = RuntimeError("minuteur indisponible")

    service.process_operation_job("j1")

    echec = _sets(db, "operation_jobs/j1")[-1]
    assert (echec["willRetry"], echec["retryJobId"], echec["nextRetryAt"], echec["retryBackoffSeconds"]) == (
        False, None, None, None)
    assert (echec["retryScheduleError"], echec["deadLetterReason"]) == (INTERNAL_ERROR, "retry-schedule-failed")
    assert echec["retryScheduledAt"] is None
    # La tâche de nouvelle tentative avait déjà été créée (auto-1) ; la file d'erreurs reçoit auto-2.
    assert db.data("operation_jobs/auto-1")["attempt"] == 2
    assert echec["deadLetterId"] == "auto-2"


def test_echec_sans_nouvelle_tentative_automatique(load):
    db = _OpsDb({"operation_jobs/j1": _job(autoRetryEnabled=False, attempt=5, maxAttempts=2)})
    _, service, _, state = load(db)
    state.grove_errors["alerts"] = RuntimeError("API en panne")

    service.process_operation_job("j1")

    echec = _sets(db, "operation_jobs/j1")[-1]
    assert (echec["willRetry"], echec["deadLetterId"], echec["deadLetterReason"]) == (False, None, None)
    assert (echec["attempt"], echec["maxAttempts"], echec["autoRetryEnabled"]) == (5, 2, False)
    assert state.scheduled == [] and len(db.adds) == 0


def test_traitement_valeurs_par_defaut_de_la_tache(load):
    db = _OpsDb({"operation_jobs/j1": {"action": "check_alerts", "attempt": 0, "maxAttempts": 0}})
    _, service, _, state = load(db)

    service.process_operation_job("j1")

    assert state.grove_calls == [("alerts", "anonymous")]
    assert state.audits == [("operation-job", "anonymous", "success",
                             {"jobId": "j1", "action": "check_alerts", "attempt": 1, "maxAttempts": 3})]


def test_enfilage_renvoie_la_tache_formatee_et_planifie_le_traitement(load):
    db = _OpsDb()
    _, service, _, _ = load(db)
    taches = []
    background = types.SimpleNamespace(add_task=lambda f, *args: taches.append((f, args)))

    job = service.enqueue_operation_job(background, "u1", "check_alerts", payload={"a": 1}, attempt=2)

    assert (job["id"], job["status"], job["payload"], job["attempt"]) == ("auto-1", "queued", {"a": 1}, 2)
    assert isinstance(job["createdAt"], str)
    assert taches == [(service.process_operation_job, ("auto-1",))]


# ---------------------------------------------------------------------------
# Routeur : tâches
# ---------------------------------------------------------------------------

def test_demarrage_de_tache_et_traitement_en_tache_de_fond(load):
    db = _OpsDb()
    client, _, _, state = load(db)

    r = client.post("/jobs/operations/start", json={"userId": "u1", "action": "sync_satellite", "groveId": "g1"})

    assert r.status_code == 200
    assert (r.json()["id"], r.json()["status"], r.json()["payload"]) == ("auto-1", "queued", {"groveId": "g1"})
    assert db.data("operation_jobs/auto-1")["status"] == "completed"  # tâche de fond exécutée après la réponse
    assert ("job-start-sync", "u1:g1", 10) in state.rate_limits
    assert ("operation-job-start", "u1", "success",
            {"jobId": "auto-1", "action": "sync_satellite", "payload": {"groveId": "g1"}}) in state.audits


def test_demarrage_refuse_est_audite(load):
    client, _, _, state = load(_OpsDb())

    r = client.post("/jobs/operations/start", json={"userId": "u1", "action": "compute_health", "groveId": "absent"})

    assert r.status_code == 404
    assert state.audits == [("operation-job-start", "u1", "error",
                             {"action": "compute_health", "payload": {"groveId": "absent"}, "error": "Grove not found"})]


def test_demarrage_erreur_interne_500(load, caplog):
    client, _, _, state = load(_OpsDb())
    state.resolve_error = RuntimeError("jeton illisible")

    r = client.post("/jobs/operations/start", json={"userId": "u1", "action": "check_alerts"})

    assert (r.status_code, r.json()["detail"]) == (500, INTERNAL_ERROR)
    assert state.audits[-1][:3] == ("operation-job-start", "anonymous", "error")
    assert "Error creating operation job" in caplog.text and "jeton illisible" in caplog.text


def test_lecture_d_une_tache(load):
    db = _OpsDb({"operation_jobs/j1": _job(), "operation_jobs/j2": _job(userId="u2")})
    client, _, _, state = load(db)

    assert client.get("/jobs/operations/j1", params={"userId": "u1"}).json()["id"] == "j1"
    assert client.get("/jobs/operations/absent", params={"userId": "u1"}).status_code == 404
    assert client.get("/jobs/operations/j2", params={"userId": "u1"}).status_code == 403
    state.resolve_error = RuntimeError("panne")
    assert client.get("/jobs/operations/j1", params={"userId": "u1"}).status_code == 500


def test_liste_des_taches(load):
    db = _OpsDb({"operation_jobs/j1": _job(createdAt=_ago(hours=2)), "operation_jobs/j2": _job(createdAt=_ago(hours=1)),
                 "operation_jobs/j3": _job(userId="u2")})
    client, _, _, state = load(db)

    r = client.get("/jobs/operations", params={"userId": "u1", "limit": 5})

    assert [j["id"] for j in r.json()["jobs"]] == ["j2", "j1"] and r.json()["count"] == 2
    assert ("job-list", "u1", 60) in state.rate_limits
    state.resolve_error = RuntimeError("panne")
    assert client.get("/jobs/operations", params={"userId": "u1"}).status_code == 500


def test_relance_d_une_tache_en_echec(load):
    db = _OpsDb({"operation_jobs/j1": _job(status="failed", payload={"groveId": "g1"}, action="compute_health",
                                           maxAttempts=5, autoRetryEnabled=False, rootJobId="r0")})
    client, _, _, state = load(db)

    r = client.post("/jobs/operations/j1/retry", json={"userId": "u1"})

    assert r.status_code == 200
    nouvelle = db.data("operation_jobs/auto-1")
    assert (nouvelle["retryOf"], nouvelle["attempt"], nouvelle["maxAttempts"], nouvelle["autoRetryEnabled"],
            nouvelle["rootJobId"]) == ("j1", 1, 5, False, "r0")
    assert ("operation-job-retry", "u1", "success", {
        "sourceJobId": "j1", "newJobId": "auto-1", "action": "compute_health", "rootJobId": "r0",
        "maxAttempts": 5, "autoRetryEnabled": False}) in state.audits


@pytest.mark.parametrize(
    "job, status, detail",
    [
        (None, 404, "Operation job not found."),
        (_job(userId="u2", status="failed"), 403, "You do not have access to this operation job."),
        (_job(status="completed"), 400, "Only failed jobs can be retried."),
        (_job(status="failed", action="inconnue"), 400, "Unsupported operation action."),
    ],
)
def test_relance_refusee(load, job, status, detail):
    client, _, _, state = load(_OpsDb({"operation_jobs/j1": job} if job else {}))

    r = client.post("/jobs/operations/j1/retry", json={"userId": "u1"})

    assert (r.status_code, r.json()["detail"]) == (status, detail)
    assert state.audits[-1] == ("operation-job-retry", "u1", "error", {"sourceJobId": "j1", "error": detail})


def test_relance_erreur_interne_500(load):
    client, _, _, state = load(_OpsDb())
    state.role_error = RuntimeError("panne")

    assert client.post("/jobs/operations/j1/retry", json={"userId": "u1"}).status_code == 500
    assert state.audits[-1] == ("operation-job-retry", "u1", "error", {"sourceJobId": "j1", "error": INTERNAL_ERROR})


# ---------------------------------------------------------------------------
# Routeur : planifications
# ---------------------------------------------------------------------------

@pytest.mark.parametrize("actif", [True, False])
def test_creation_de_planification(load, actif):
    db = _OpsDb()
    client, _, _, state = load(db)

    r = client.post("/jobs/operations/schedules",
                    json={"userId": "u1", "action": "check_alerts", "intervalHours": 6, "enabled": actif})

    assert r.status_code == 200 and r.json()["id"] == "auto-1"
    doc = db.data("operation_schedules/auto-1")
    assert (doc["enabled"], doc["intervalHours"], doc["payload"], doc["lastJobId"]) == (actif, 6, {}, None)
    if actif:
        assert doc["nextRunAt"] == doc["createdAt"] + datetime.timedelta(hours=6)
    else:
        assert doc["nextRunAt"] is None
    assert state.audits[-1] == ("operation-schedule-create", "u1", "success",
                                {"scheduleId": "auto-1", "action": "check_alerts", "intervalHours": 6, "enabled": actif})


@pytest.mark.parametrize("intervalle", [0, 169])
def test_creation_de_planification_intervalle_invalide(load, intervalle):
    client, _, _, state = load(_OpsDb())

    r = client.post("/jobs/operations/schedules", json={"userId": "u1", "action": "check_alerts", "intervalHours": intervalle})

    assert (r.status_code, r.json()["detail"]) == (400, "intervalHours must be between 1 and 168.")
    assert state.audits[-1][2] == "error"


def test_creation_de_planification_erreur_interne_500(load):
    client, _, _, state = load(_OpsDb())
    state.limited.add("schedule-create")
    assert client.post("/jobs/operations/schedules",
                       json={"userId": "u1", "action": "check_alerts", "intervalHours": 6}).status_code == 429
    state.limited.clear()
    state.role_error = RuntimeError("panne")
    assert client.post("/jobs/operations/schedules",
                       json={"userId": "u1", "action": "check_alerts", "intervalHours": 6}).status_code == 500
    assert state.audits[-1] == ("operation-schedule-create", "u1", "error", {"action": "check_alerts", "error": INTERNAL_ERROR})


def test_liste_des_planifications_triees(load):
    db = _OpsDb({"operation_schedules/s1": {"userId": "u1", "createdAt": _ago(days=2)},
                 "operation_schedules/s2": {"userId": "u1", "createdAt": _ago(days=1)},
                 "operation_schedules/s3": {"userId": "u1"},
                 "operation_schedules/s4": {"userId": "u2", "createdAt": _ago(days=1)}})
    _, _, router, state = load(db)

    r = asyncio.run(router.list_operation_schedules(None, userId="u1", limit=20))

    assert [s["id"] for s in r["schedules"]] == ["s2", "s1", "s3"] and r["count"] == 3
    state.resolve_error = RuntimeError("panne")
    with pytest.raises(HTTPException) as exc:
        asyncio.run(router.list_operation_schedules(None, userId="u1", limit=20))
    assert exc.value.status_code == 500


def test_routes_get_schedules_et_metrics_atteintes_avant_job_id(load):
    """GET /jobs/operations/schedules et /metrics sont déclarées avant /jobs/operations/{job_id}, qui les captait."""
    db = _OpsDb({"operation_schedules/s1": {"userId": "u1", "createdAt": _ago(days=2)},
                 "operation_schedules/s2": {"userId": "u1", "createdAt": _ago(days=1)},
                 "operation_schedules/s3": {"userId": "u2", "createdAt": _ago(days=1)},
                 "operation_jobs/j1": _job(status="completed"),
                 "operation_jobs/j2": _job(status="failed", errorMessage="e")})
    client, _, _, state = load(db)

    r = client.get("/jobs/operations/schedules", params={"userId": "u1"})
    assert r.status_code == 200
    assert [s["id"] for s in r.json()["schedules"]] == ["s2", "s1"] and r.json()["count"] == 2

    r = client.get("/jobs/operations/metrics", params={"userId": "u1", "days": 7})
    assert r.status_code == 200
    assert (r.json()["days"], r.json()["total"], r.json()["completed"], r.json()["failed"], r.json()["successRate"]) == (
        7, 2, 1, 1, 50.0)
    assert ("schedule-list", "u1", 60) in state.rate_limits and ("job-metrics", "u1", 60) in state.rate_limits

    assert client.get("/jobs/operations/j1", params={"userId": "u1"}).json()["id"] == "j1"
    assert client.get("/jobs/operations/absent", params={"userId": "u1"}).status_code == 404


def test_mise_a_jour_de_planification(load):
    db = _OpsDb({"operation_schedules/s1": {"userId": "u1", "intervalHours": 12, "enabled": True}})
    client, _, _, state = load(db)

    r = client.put("/jobs/operations/schedules/s1", json={"userId": "u1", "intervalHours": 2})
    doc = db.data("operation_schedules/s1")
    assert r.status_code == 200 and doc["intervalHours"] == 2
    assert _proche(doc["nextRunAt"] - doc["updatedAt"], datetime.timedelta(hours=2))

    r = client.put("/jobs/operations/schedules/s1", json={"userId": "u1", "enabled": False})
    assert r.status_code == 200 and db.data("operation_schedules/s1")["nextRunAt"] is None
    assert state.audits[-1][:3] == ("operation-schedule-update", "u1", "success")
    assert set(state.audits[-1][3]["updates"]) == {"updatedAt", "enabled", "nextRunAt"}


def test_mise_a_jour_reactivation_avec_intervalle_par_defaut(load):
    db = _OpsDb({"operation_schedules/s1": {"userId": "u1", "enabled": False}})
    client, _, _, _ = load(db)

    client.put("/jobs/operations/schedules/s1", json={"userId": "u1", "enabled": True})

    doc = db.data("operation_schedules/s1")
    assert _proche(doc["nextRunAt"] - doc["updatedAt"], datetime.timedelta(hours=24))


@pytest.mark.parametrize(
    "schedule, corps, status, detail",
    [
        (None, {"enabled": True}, 404, "Schedule not found."),
        ({"userId": "u2"}, {"enabled": True}, 403, "You do not have access to this schedule."),
        ({"userId": "u1"}, {}, 400, "Provide intervalHours and/or enabled to update."),
        ({"userId": "u1"}, {"intervalHours": 200}, 400, "intervalHours must be between 1 and 168."),
    ],
)
def test_mise_a_jour_refusee(load, schedule, corps, status, detail):
    client, _, _, state = load(_OpsDb({"operation_schedules/s1": schedule} if schedule else {}))

    r = client.put("/jobs/operations/schedules/s1", json={"userId": "u1", **corps})

    assert (r.status_code, r.json()["detail"]) == (status, detail)
    assert state.audits[-1] == ("operation-schedule-update", "u1", "error", {"scheduleId": "s1", "error": detail})


def test_mise_a_jour_erreur_interne_500(load):
    client, _, _, state = load(_OpsDb())
    state.role_error = RuntimeError("panne")

    assert client.put("/jobs/operations/schedules/s1", json={"userId": "u1", "enabled": True}).status_code == 500
    assert state.audits[-1][3] == {"scheduleId": "s1", "error": INTERNAL_ERROR}


def test_suppression_de_planification(load):
    db = _OpsDb({"operation_schedules/s1": {"userId": "u1"}, "operation_schedules/s2": {"userId": "u2"}})
    client, _, _, state = load(db)

    assert client.delete("/jobs/operations/schedules/s1", params={"userId": "u1"}).json() == {"success": True, "scheduleId": "s1"}
    assert db.data("operation_schedules/s1") is None
    assert client.delete("/jobs/operations/schedules/s1", params={"userId": "u1"}).status_code == 404
    assert client.delete("/jobs/operations/schedules/s2", params={"userId": "u1"}).status_code == 403
    state.role_error = RuntimeError("panne")
    assert client.delete("/jobs/operations/schedules/s2", params={"userId": "u1"}).status_code == 500
    assert [a[2] for a in state.audits] == ["success", "error", "error", "error"]


@pytest.mark.parametrize("actif", [True, False])
def test_execution_immediate_d_une_planification(load, actif):
    db = _OpsDb({"operation_schedules/s1": {"userId": "u1", "action": "compute_health", "payload": {"groveId": "g1"},
                                            "intervalHours": 3, "enabled": actif}})
    client, _, _, state = load(db)

    r = client.post("/jobs/operations/schedules/s1/run", json={"userId": "u1"})

    assert r.status_code == 200
    assert r.json()["job"]["id"] == "auto-1" and r.json()["schedule"]["lastJobId"] == "auto-1"
    doc = db.data("operation_schedules/s1")
    assert doc["nextRunAt"] == (doc["lastRunAt"] + datetime.timedelta(hours=3) if actif else None)
    assert ("job-start-health", "u1:g1", 20) in state.rate_limits
    assert ("operation-schedule-run", "u1", "success", {"scheduleId": "s1", "jobId": "auto-1", "action": "compute_health"}) in state.audits


def test_execution_immediate_refusee_ou_en_erreur(load):
    db = _OpsDb({"operation_schedules/s2": {"userId": "u2"}, "operation_schedules/s3": {"userId": "u1", "action": "x"}})
    client, _, _, state = load(db)

    assert client.post("/jobs/operations/schedules/s1/run", json={"userId": "u1"}).status_code == 404
    assert client.post("/jobs/operations/schedules/s2/run", json={"userId": "u1"}).status_code == 403
    assert client.post("/jobs/operations/schedules/s3/run", json={"userId": "u1"}).status_code == 400
    state.role_error = RuntimeError("panne")
    assert client.post("/jobs/operations/schedules/s3/run", json={"userId": "u1"}).status_code == 500
    assert state.audits[-1] == ("operation-schedule-run", "u1", "error", {"scheduleId": "s3", "error": INTERNAL_ERROR})


# ---------------------------------------------------------------------------
# Routeur : exécution des planifications dues
# ---------------------------------------------------------------------------

def _planifications():
    return {
        "operation_schedules/s1": {"userId": "u1", "enabled": True, "nextRunAt": _ago(hours=2), "action": "check_alerts",
                                   "intervalHours": 6},
        "operation_schedules/s2": {"userId": "u1", "enabled": True, "nextRunAt": _ago(hours=3), "action": "compute_health",
                                   "payload": {"groveId": "g1"}, "intervalHours": 6},
        "operation_schedules/s3": {"userId": "u1", "enabled": True, "nextRunAt": _now() + datetime.timedelta(hours=1)},
        "operation_schedules/s4": {"userId": "u1", "enabled": False, "nextRunAt": _ago(hours=5)},
        "operation_schedules/s5": {"userId": "u2", "enabled": True, "nextRunAt": _ago(hours=5)},
        "operation_schedules/s6": {"userId": "u1", "enabled": True, "nextRunAt": _ago(hours=1), "intervalHours": -1,
                                   "action": "check_alerts"},
        "operation_schedules/s7": {"userId": "u1", "enabled": True, "nextRunAt": _ago(minutes=30),
                                   "action": "sync_satellite", "payload": {"groveId": "absent"}, "intervalHours": 6},
        "operation_schedules/s8": {"userId": "u1", "enabled": True, "nextRunAt": "pas une date"},
    }


def test_execution_des_planifications_dues(load):
    db = _OpsDb(_planifications())
    client, _, _, state = load(db)

    r = client.post("/jobs/operations/schedules/run-due", json={"userId": "u1"})

    assert r.status_code == 200
    body = r.json()
    assert body["processed"] == 4  # s2, s1, s6, s7 (triées par échéance)
    assert body["createdJobs"] == [{"scheduleId": "s2", "jobId": "auto-1", "action": "compute_health"},
                                   {"scheduleId": "s1", "jobId": "auto-2", "action": "check_alerts"}]
    assert body["skipped"] == [{"scheduleId": "s6", "reason": "invalid-interval"}]
    assert body["failures"] == [{"scheduleId": "s7", "action": "sync_satellite", "error": "404: Grove not found"}]
    tache = db.data("operation_jobs/auto-1")
    assert tache["payload"]["scheduleId"] == "s2" and len(tache["payload"]["runWindowKey"]) == 12
    s7 = db.data("operation_schedules/s7")
    assert (s7["lastRunError"], s7["lastRunWindowKey"], s7["lastRunSource"]) == ("404: Grove not found", None, None)
    assert db.data("operation_schedules/s2")["lastJobId"] == "auto-1"
    assert db.data("operation_schedules/s2")["lastRunError"] is None
    assert _audit(state, "operation-schedule-run-due") == ("operation-schedule-run-due", "u1", "success", {
        "trigger": "manual", "requestedMax": 10, "dueSchedules": 4, "createdJobs": 2,
        "failedSchedules": 1, "skippedSchedules": 1})


@pytest.mark.parametrize("demande, retenu", [(1, 1), (0, 1), (100, 50)])
def test_execution_des_planifications_dues_limite(load, demande, retenu):
    client, _, _, state = load(_OpsDb(_planifications()))

    r = client.post("/jobs/operations/schedules/run-due", json={"userId": "u1", "maxSchedules": demande})

    assert r.json()["processed"] == min(retenu, 4)
    assert _audit(state, "operation-schedule-run-due")[3]["requestedMax"] == retenu


def test_execution_des_planifications_dues_limite_de_debit_par_planification(load):
    client, _, _, state = load(_OpsDb(_planifications()))
    state.limited.add("job-start-alerts")

    body = client.post("/jobs/operations/schedules/run-due", json={"userId": "u1"}).json()

    assert [f["scheduleId"] for f in body["failures"]] == ["s1", "s7"]
    assert body["failures"][0]["error"] == "429: Too many requests"


def test_execution_des_planifications_dues_par_le_planificateur(load):
    client, _, _, state = load(_OpsDb(_planifications()))

    r = client.post("/jobs/operations/schedules/run-due", json={"userId": " u1 ", "trigger": "scheduler"})

    assert r.status_code == 200 and state.scheduler_checks == ["scheduler"]
    assert _audit(state, "operation-schedule-run-due")[3]["trigger"] == "scheduler"


@pytest.mark.parametrize(
    "corps, reglage, status",
    [
        ({"userId": "  ", "trigger": "scheduler"}, None, 400),
        ({"userId": "u1", "trigger": "scheduler"}, ("scheduler_error", HTTPException(status_code=403, detail="no")), 403),
        ({"userId": "u1"}, ("role_error", HTTPException(status_code=403, detail="no")), 403),
        ({"userId": "u1"}, ("resolve_error", RuntimeError("panne")), 500),
    ],
)
def test_execution_des_planifications_dues_refusee(load, corps, reglage, status):
    client, _, _, state = load(_OpsDb(_planifications()))
    if reglage:
        setattr(state, *reglage)

    r = client.post("/jobs/operations/schedules/run-due", json=corps)

    assert r.status_code == status
    action, _, statut, meta = _audit(state, "operation-schedule-run-due")
    assert (action, statut, meta["trigger"]) == ("operation-schedule-run-due", "error", corps.get("trigger", "manual"))


def test_execution_des_planifications_dues_limite_globale(load):
    client, _, _, state = load(_OpsDb(_planifications()))
    state.limited.add("schedule-run-due")

    assert client.post("/jobs/operations/schedules/run-due", json={"userId": "u1"}).status_code == 429


# ---------------------------------------------------------------------------
# Routeur : métriques et historique
# ---------------------------------------------------------------------------

def test_route_des_metriques(load):
    db = _OpsDb({"operation_jobs/j1": _job(status="completed")})
    _, _, router, state = load(db)

    assert asyncio.run(router.get_operation_metrics(None, userId="u1", days=7))["completed"] == 1
    assert ("job-metrics", "u1", 60) in state.rate_limits
    state.resolve_error = RuntimeError("panne")
    with pytest.raises(HTTPException) as exc:
        asyncio.run(router.get_operation_metrics(None, userId="u1", days=7))
    assert exc.value.status_code == 500


def test_historique_des_operations(load):
    db = _OpsDb({
        "operation_logs/o1": {"userId": "u1", "date": datetime.datetime(2026, 12, 2, tzinfo=UTC)},
        "operation_logs/o2": {"userId": "u1", "date": datetime.datetime(2026, 12, 3, tzinfo=UTC), "type": "x"},
        "operation_logs/o3": {"userId": "u2", "date": datetime.datetime(2026, 12, 1, tzinfo=UTC)},
    })
    client, _, _, state = load(db)

    r = client.get("/operations/history", params={"userId": "u1", "limit": 10})

    assert r.json() == {"operations": [
        {"userId": "u1", "date": "2026-12-03T00:00:00+00:00", "type": "x", "id": "o2"},
        {"userId": "u1", "date": "2026-12-02T00:00:00+00:00", "id": "o1"},
    ], "count": 2}
    state.limited.add("operations-history")
    assert client.get("/operations/history", params={"userId": "u1"}).status_code == 429
    state.limited.clear()
    state.resolve_error = RuntimeError("panne")
    assert client.get("/operations/history", params={"userId": "u1"}).status_code == 500


def test_historique_date_texte_ou_absente(load):
    db = _OpsDb({"operation_logs/o1": {"userId": "u1", "date": 5}, "operation_logs/o2": {"userId": "u1", "date": 7}})
    client, _, _, _ = load(db)

    r = client.get("/operations/history", params={"userId": "u1"})

    assert [o["date"] for o in r.json()["operations"]] == ["7", "5"]
