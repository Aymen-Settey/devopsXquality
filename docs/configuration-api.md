# Configuration de l'API

> Partie du README de v0, déplacée ici sans changement de contenu. Toutes les variables, avec leur valeur par défaut, sont dans [`server/.env.example`](../server/.env.example).

## Backend (FastAPI server)

Create a `.env` file inside `server/` with:

```env
CLOUDINARY_CLOUD_NAME=your_cloud_name
CLOUDINARY_API_KEY=your_api_key
CLOUDINARY_API_SECRET=your_api_secret
FIREBASE_SERVICE_ACCOUNT_PATH=adminsdk.json

# Phase 2 hardening (recommended for production)
API_REQUIRE_AUTH=true
API_ENFORCE_OPERATOR_ROLE=true
API_OPERATOR_ROLES=admin,operator
API_ENABLE_ROLE_MANAGEMENT=true
API_ASSIGNABLE_ROLES=user,operator,admin
API_RATE_LIMIT_WINDOW_SECONDS=60
API_RATE_LIMIT_SYNC_PER_WINDOW=10
API_RATE_LIMIT_HEALTH_PER_WINDOW=20
API_RATE_LIMIT_ALERTS_PER_WINDOW=5
API_RATE_LIMIT_READ_PER_WINDOW=60

# Optional hardening for cron-based schedule execution
API_SCHEDULE_RUN_DUE_REQUIRE_SECRET=true
API_SCHEDULE_RUN_DUE_SECRET=replace_with_long_random_secret
API_SCHEDULE_RUN_DUE_WINDOW_SECONDS=120

# Optional auto-retry/dead-letter policy for operation jobs
API_OPERATION_JOB_AUTO_RETRY_ENABLED=true
API_OPERATION_JOB_MAX_ATTEMPTS=3
API_OPERATION_JOB_BASE_BACKOFF_SECONDS=30
API_OPERATION_JOB_MAX_BACKOFF_SECONDS=600
```

`API_REQUIRE_AUTH` is `true` by default: every endpoint except `GET /health` requires a valid Firebase ID token in the `Authorization: Bearer <token>` header (401 otherwise). A `userId` that does not match the token is refused (403), in the query string or in a form. On the treatment routes, a plan (`plan_id`) or a grove (`grove_id`) owned by another user is refused too (403). So is a form that names someone else's grove (`groveId`) or analysis (`analysisId`). The only other exception is `POST /jobs/operations/schedules/run-due` called by the scheduler, when `API_SCHEDULE_RUN_DUE_REQUIRE_SECRET=true`: the shared secret replaces the token.

When `API_ENFORCE_OPERATOR_ROLE=true`, sensitive operational endpoints require an operator role in addition to auth:
- `POST /groves/{grove_id}/sync-satellite`
- `GET /groves/{grove_id}/health`
- `POST /alerts/check`
- `POST /weather/check-alerts`

Role sources supported:
- Firebase custom claims: `role` or `roles`
- Firestore user document (`users/{uid}`): `role` (string), `roles` (array), or `isAdmin: true`

Admin role management endpoints (enabled when `API_ENABLE_ROLE_MANAGEMENT=true`):
- `GET /users/role?targetUserId=<uid>`
- `PUT /users/role` with body `{ "targetUserId": "...", "role": "user|operator|admin" }`

Phase 3 operation-jobs endpoints (for queued/running/completed workflow):
- `POST /jobs/operations/start`
- `GET /jobs/operations/{job_id}`
- `GET /jobs/operations`
- `POST /jobs/operations/{job_id}/retry`

Phase 4 automation and observability endpoints:
- `POST /jobs/operations/schedules`
- `GET /jobs/operations/schedules`
- `PUT /jobs/operations/schedules/{schedule_id}`
- `DELETE /jobs/operations/schedules/{schedule_id}`
- `POST /jobs/operations/schedules/{schedule_id}/run`
- `POST /jobs/operations/schedules/run-due`
- `GET /jobs/operations/metrics`

Schedule notes:
- `intervalHours` must be between `1` and `168`
- `groveId` is required for grove-scoped actions (`sync_satellite`, `compute_health`, `sync_and_compute`)
- `check_alerts` schedules run across all groves owned by the user

To run due schedules automatically in production, call `POST /jobs/operations/schedules/run-due` from a secure cron trigger.

When scheduler hardening is enabled (`API_SCHEDULE_RUN_DUE_REQUIRE_SECRET=true`):
- request body must include `"trigger": "scheduler"`
- include header `x-operation-scheduler-secret: <API_SCHEDULE_RUN_DUE_SECRET>`
- include header `x-operation-scheduler-ts: <unix_timestamp_seconds>` (must be within the allowed window)

Manual UI-triggered execution continues to use `"trigger": "manual"` (default).

Operation-job retry behavior:
- when auto-retry is enabled, failed jobs are retried with exponential backoff
- after the max attempt count is reached, jobs are marked as dead-lettered and copied to `operation_jobs_dead_letter`

Supported job actions:
- `sync_satellite`
- `compute_health`
- `sync_and_compute`
- `check_alerts`

Job statuses:
- `queued`, `running`, `completed`, `failed`

Example user role document:

```json
{
        "role": "operator",
        "roles": ["operator"],
        "isAdmin": false
}
```
