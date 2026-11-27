# OliveGuard — AI-Powered Olive Disease Detection

OliveGuard is a smart agriculture web application that uses deep learning to detect olive leaf diseases from photos. Upload a leaf image to get an instant diagnosis with confidence score, severity level, and actionable treatment recommendations.

**Detectable conditions:**
- ✅ Healthy
- 🟠 Aculus olearius (olive mite)
- 🔴 Olive Peacock Spot (*Spilocaea oleagina*)

---

## Architecture Overview

```
Frontend (React + Vite + TypeScript)
        │  REST API calls
        ▼
Backend  (FastAPI — server/main.py)
        │  TF model inference
        ├─► TensorFlow model (EfficientNetB0 + CBAM attention)
        │  image storage
        ├─► Cloudinary
        │  result storage
        └─► Firebase Firestore
```

---

## ML Model

| Property | Value |
|---|---|
| Backbone | EfficientNetB0 (ImageNet pretrained) |
| Attention | CBAM (Channel + Spatial) |
| Classifier head | GAP → BN → Dense(256) → Dense(128) → Softmax(3) |
| Loss | CategoricalCrossentropy + label smoothing 0.1 |
| Training | 3-phase progressive unfreezing (head warmup → partial unfreeze → full fine-tune) |
| Input | 224×224 RGB, raw [0, 255] (EfficientNetB0 normalises internally) |
| Dataset | ~3,400 olive leaf images (3 classes) |
| Test accuracy | **95.74%** |
| Val accuracy (best) | **99.26%** |

Training notebook: [`ml/olive_disease_training.ipynb`](ml/olive_disease_training.ipynb) (designed for Google Colab with GPU).

---

## Project Structure

```
├── components/
│   └── Sidebar.tsx
├── pages/
│   ├── Analysis.tsx          # AI diagnosis page
│   ├── Dashboard.tsx
│   ├── History.tsx
│   ├── Login.tsx / Signup.tsx
│   └── SatelliteMap.tsx
├── services/
│   └── apiService.ts
├── server/
│   ├── main.py               # FastAPI inference server
│   ├── requirements.txt
│   └── models/
│       ├── olive_model_best.keras          # full saved model
│       └── olive_model_weights.weights.h5  # weights-only (lighter)
├── ml/
│   └── olive_disease_training.ipynb
├── firebaseConfig.ts
└── firestore.rules
```

---

## Prerequisites

- **Node.js** ≥ 18
- **Python** ≥ 3.10
- A trained model file in `server/models/` (run the Colab notebook, then download `olive_model_best.keras`)
- Firebase project with Firestore enabled
- Cloudinary account

---

## Running Locally

### 1 — Frontend

```bash
npm install
npm run dev
```

The app runs at `http://localhost:5173` by default.

### 2 — Backend (FastAPI inference server)

```bash
cd server
pip install -r requirements.txt
python main.py
```

The API runs at `http://localhost:8000`. The single inference endpoint is:

```
POST /analyze
  Body (multipart/form-data):
    file    — image file
    userId  — Firebase user ID
```

---


## Environment Variables

### Frontend (React/Vite)

Create a `.env` file in the project root (next to `package.json`) with:

```env
VITE_FIREBASE_API_KEY=your_firebase_api_key
VITE_FIREBASE_AUTH_DOMAIN=your_project.firebaseapp.com
VITE_FIREBASE_PROJECT_ID=your_project_id
VITE_FIREBASE_STORAGE_BUCKET=your_project.appspot.com
VITE_FIREBASE_MESSAGING_SENDER_ID=your_sender_id
VITE_FIREBASE_APP_ID=your_app_id
```

You can copy and fill in `.env.example` as a template.

### Backend (FastAPI server)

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

When `API_REQUIRE_AUTH=true`, protected endpoints require a valid Firebase ID token in the `Authorization: Bearer <token>` header.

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

---

## Training Your Own Model

Open [`ml/olive_disease_training.ipynb`](ml/olive_disease_training.ipynb) in Google Colab (GPU runtime recommended).

The notebook will:
1. Download the dataset from Kaggle
2. Run EDA and visualise class distribution
3. Build EfficientNetB0 + CBAM model
4. Train in 3 progressive phases
5. Evaluate with confusion matrix, classification report, and TTA
6. Generate Grad-CAM visualisations
7. Save `olive_model_best.keras` and `olive_model_weights.weights.h5`

Download both output files and place them in `server/models/`.

> **Note:** The model expects raw `[0, 255]` pixel values. Do **not** rescale to `[0, 1]` before inference — EfficientNetB0 handles normalisation internally.

---

## Tech Stack

| Layer | Technology |
|---|---|
| Frontend | React 19, TypeScript, Vite 6, React Router 7 |
| Charts | Recharts |
| Icons | Lucide React |
| Backend | FastAPI, Uvicorn |
| ML | TensorFlow / Keras, EfficientNetB0, CBAM |
| Image storage | Cloudinary |
| Database | Firebase Firestore |
| Auth | Firebase Authentication |
