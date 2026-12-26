"""
OliveGuard — centralised configuration, Firebase/Cloudinary init, and env-var constants.

Every other module imports from here instead of initialising its own clients.
"""

import os
import datetime
from typing import Dict

import logging_config

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from dotenv import load_dotenv
import cloudinary
import firebase_admin
from firebase_admin import credentials, firestore

from services import firestore_tolerance

# ─── Environment ───────────────────────────────────────────────────────────────
load_dotenv()

# Journal commun (heure, niveau, module, identifiant de requête) : logging_config.py, PA-17.
logging_config.configure()


def _env_bool(name: str, default: str = "false") -> bool:
    return os.getenv(name, default).strip().lower() in {"1", "true", "yes", "on"}


# ─── FastAPI App ───────────────────────────────────────────────────────────────
app = FastAPI(title="OliveGuard AI API")
logging_config.install_request_id(app)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# ─── Cloudinary ────────────────────────────────────────────────────────────────
cloudinary.config(
    cloud_name=os.getenv("CLOUDINARY_CLOUD_NAME"),
    api_key=os.getenv("CLOUDINARY_API_KEY"),
    api_secret=os.getenv("CLOUDINARY_API_SECRET"),
)

# ─── Firebase ──────────────────────────────────────────────────────────────────
if not firebase_admin._apps:
    cred = credentials.Certificate(os.getenv("FIREBASE_SERVICE_ACCOUNT_PATH"))
    firebase_admin.initialize_app(cred)

db = firestore.client()

# Short Firestore delays instead of the library's 60-300 s of retries
# (services/firestore_tolerance.py; v0: 500 after 290 s with Firestore cut).
FIRESTORE_TIMEOUT_SECONDS: float = float(os.getenv("FIRESTORE_TIMEOUT_SECONDS", "10"))
firestore_tolerance.limit_delays(db, FIRESTORE_TIMEOUT_SECONDS)

# ─── External API keys ────────────────────────────────────────────────────────
GEMINI_API_KEY: str = os.getenv("GEMINI_API_KEY", "")
OPENWEATHER_API_KEY: str = os.getenv("OPENWEATHER_API_KEY", "")
EXPO_PUSH_URL: str = "https://exp.host/--/api/v2/push/send"

# ─── Security / Auth toggles ──────────────────────────────────────────────────
API_REQUIRE_AUTH: bool = _env_bool("API_REQUIRE_AUTH", "true")
API_ENFORCE_OPERATOR_ROLE: bool = _env_bool("API_ENFORCE_OPERATOR_ROLE", "false")
API_ENABLE_ROLE_MANAGEMENT: bool = _env_bool("API_ENABLE_ROLE_MANAGEMENT", "false")

_raw_operator_roles = os.getenv("API_OPERATOR_ROLES", "admin,operator")
OPERATOR_ROLES: set[str] = {r.strip().lower() for r in _raw_operator_roles.split(",") if r.strip()}
if not OPERATOR_ROLES:
    OPERATOR_ROLES = {"admin", "operator"}

_raw_assignable_roles = os.getenv("API_ASSIGNABLE_ROLES", "user,operator,admin")
ASSIGNABLE_ROLES: set[str] = {
    r.strip().lower().replace(" ", "_")
    for r in _raw_assignable_roles.split(",")
    if r.strip()
} if _raw_assignable_roles else {"user", "operator", "admin"}
if not ASSIGNABLE_ROLES:
    ASSIGNABLE_ROLES = {"user", "operator", "admin"}

# ─── Rate limiting ─────────────────────────────────────────────────────────────
RATE_LIMIT_WINDOW_SECONDS: int = int(os.getenv("API_RATE_LIMIT_WINDOW_SECONDS", "60"))
RATE_LIMIT_SYNC_PER_WINDOW: int = int(os.getenv("API_RATE_LIMIT_SYNC_PER_WINDOW", "10"))
RATE_LIMIT_HEALTH_PER_WINDOW: int = int(os.getenv("API_RATE_LIMIT_HEALTH_PER_WINDOW", "20"))
RATE_LIMIT_ALERTS_PER_WINDOW: int = int(os.getenv("API_RATE_LIMIT_ALERTS_PER_WINDOW", "5"))
RATE_LIMIT_READ_PER_WINDOW: int = int(os.getenv("API_RATE_LIMIT_READ_PER_WINDOW", "60"))

RATE_LIMIT_BUCKETS: Dict[str, list[float]] = {}

# ─── Scheduler / job config ───────────────────────────────────────────────────
API_SCHEDULE_RUN_DUE_REQUIRE_SECRET: bool = _env_bool("API_SCHEDULE_RUN_DUE_REQUIRE_SECRET", "false")
API_SCHEDULE_RUN_DUE_SECRET: str = os.getenv("API_SCHEDULE_RUN_DUE_SECRET", "").strip()
API_SCHEDULE_RUN_DUE_WINDOW_SECONDS: int = int(os.getenv("API_SCHEDULE_RUN_DUE_WINDOW_SECONDS", "120"))
API_OPERATION_JOB_AUTO_RETRY_ENABLED: bool = _env_bool("API_OPERATION_JOB_AUTO_RETRY_ENABLED", "true")
API_OPERATION_JOB_MAX_ATTEMPTS: int = int(os.getenv("API_OPERATION_JOB_MAX_ATTEMPTS", "3"))
API_OPERATION_JOB_BASE_BACKOFF_SECONDS: int = int(os.getenv("API_OPERATION_JOB_BASE_BACKOFF_SECONDS", "30"))
API_OPERATION_JOB_MAX_BACKOFF_SECONDS: int = int(os.getenv("API_OPERATION_JOB_MAX_BACKOFF_SECONDS", "600"))

OPERATION_JOB_ACTIONS: set[str] = {"sync_satellite", "compute_health", "sync_and_compute", "check_alerts"}

# ─── Notification defaults ─────────────────────────────────────────────────────
DEFAULT_PREFERENCES: dict = {
    "pushEnabled": True,
    "severityThreshold": "watch",
    "enabledTypes": {
        "vi_decline": True,
        "disease_detection": True,
        "weather_frost": True,
        "weather_heat": True,
        "weather_fungal": True,
        "weather_storm": True,
    },
    "quietHoursStart": None,
    "quietHoursEnd": None,
    "mutedGroves": [],
}
