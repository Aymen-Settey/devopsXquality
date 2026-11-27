# OliveGuard — Product Requirements Document

**Document version:** 1.0
**Date:** April 2026
**Author:** Aymen Settey
**Audience:** Project supervisor

---

## 1. Executive Summary

OliveGuard is an AI-powered smart agriculture platform for monitoring the health of olive groves at three complementary scales: leaf-level disease diagnosis, grove-level satellite surveillance, and field-level treatment tracking. The system targets Mediterranean olive farmers — particularly in Tunisia — who currently lack affordable, accessible tools for early disease detection and structured treatment management.

The core of the platform is a deep-learning classifier (EfficientNetB0 + CBAM attention) trained on ~3,400 olive leaf images to identify **Peacock Spot** (*Spilocaea oleagina*) and **Aculus olearius** (olive mite), achieving **95.74% test accuracy** and **99.26% best validation accuracy**. Around this model, OliveGuard layers an interactive web and mobile application that covers the full farmer workflow: register groves, capture leaf photos with GPS, diagnose instantly, receive AI-generated treatment plans (via Gemini 2.0 Flash), track step-by-step execution, and monitor vegetation-index trends from Sentinel-2 satellite imagery. This PRD documents the current v0.x feature set, recent engineering iterations, technical architecture, and roadmap for the next phase.

---

## 2. Problem & Motivation

Olive cultivation is a cornerstone of Mediterranean agriculture. Tunisia alone hosts roughly 100 million olive trees and derives a major share of agricultural GDP from olive oil exports. Production is, however, under constant pressure from fungal diseases (Peacock Spot), pest outbreaks (Aculus olearius, olive fly), and emerging threats such as *Xylella fastidiosa* and *Verticillium dahliae* that have devastated groves in southern Italy and Spain.

Smallholder farmers face three chronic gaps:

1. **Diagnostic access.** Accurate disease identification traditionally requires a visit from an agronomist — slow, costly, and unevenly available in rural areas.
2. **Treatment discipline.** Even when a diagnosis is obtained, farmers rarely follow a structured multi-step treatment protocol and have no record of what was applied, when, or with what result.
3. **Early warning.** Disease outbreaks become visible only when damage is already significant. Satellite vegetation indices can detect stress weeks earlier, but processing them requires technical expertise most farmers lack.

OliveGuard addresses all three gaps in a single tool: a farmer uploads a photo of a suspicious leaf, receives an instant diagnosis with confidence score, gets an AI-generated treatment plan contextualized by weather and season, and — in parallel — the system monitors their registered grove parcels via Sentinel-2 for early anomaly signals. The motivation and related literature are documented in depth in [`research.md`](research.md).

---

## 3. Target Users & Personas

| Persona | Description | Primary needs |
|---|---|---|
| **Smallholder olive farmer** | Owns 1–30 ha of olive groves in Tunisia (Sfax, Sousse, Kairouan). Low digital literacy but smartphone-equipped. | Simple photo-based diagnosis, clear next steps, reminders. |
| **Agricultural cooperative manager** | Oversees dozens of member farms. Needs aggregate visibility. | Multi-grove dashboards, treatment history, reporting. |
| **Agronomist / advisor** | Field expert supporting multiple farmers. Cross-checks AI suggestions. | AI recommendations as decision support; PDF export of diagnoses for client records. |

---

## 4. Product Overview

OliveGuard is delivered as a responsive web application (primary) and an Expo React-Native mobile app (MVP). All data flows through a FastAPI backend that hosts the ML inference engine and orchestrates Firebase Firestore, Cloudinary, OpenWeather, Sentinel Hub, and Google Generative AI.

![Dashboard](docs/screenshots/01-dashboard.png)

*Figure 1 — Dashboard: farm overview with 7-day activity chart, disease distribution donut, and per-grove health overview.*

The Dashboard presents a farmer with a real-time summary of total scans, percentage of healthy leaves, disease detections, and the health status of each registered grove (healthy / watch / anomaly / no data).

---

## 5. Core Features

### 5.1 Dashboard

The home screen ([pages/Dashboard.tsx](pages/Dashboard.tsx)) aggregates data across all of a user's groves and scans:

- **KPIs:** Total analyses, healthy-leaf percentage, disease-detection count, time since last scan.
- **7-day activity chart** (Recharts stacked bar): daily scan counts per disease class.
- **Orchard health donut:** per-class share of recent scans.
- **Grove Health Overview:** one card per registered grove with health badge and last NDVI reading.

The page is read-only; all visualizations derive from `analysis_history`, `groves`, and `alerts` collections.

### 5.2 AI Disease Diagnosis

![Analysis page](docs/screenshots/02-analysis.png)

*Figure 2 — AI Diagnosis: upload-and-analyze workflow with side-by-side input and results panels.*

[pages/Analysis.tsx](pages/Analysis.tsx) is the single most important page in the product. The farmer:

1. Selects an olive leaf photo (drag-drop or file picker).
2. Optionally pins the tree location via the `LocationPicker` component (grove selection + click-to-pin on a Leaflet satellite map).
3. Clicks **Run Analysis**, which POSTs the image to `/analyze` on the FastAPI backend.
4. Receives within ~200 ms: disease name, confidence %, severity (None / Low / Medium / High), description, and 3–5 recommended actions.
5. Optionally clicks **Get AI Advice** to receive a Gemini-generated detailed recommendation plus a structured 5–7-step treatment plan.
6. Reviews the AI steps in a confirmation modal and saves them to Firestore as an active treatment plan.
7. Can export the full diagnosis as a PDF report via `utils/exportPdf.ts`.

The backend auto-detects which grove the scan belongs to by running a Shapely point-in-polygon check against the user's grove geometries (server/main.py:281–301). If the scan is not healthy, an alert is automatically created.

### 5.3 Satellite & Grove Management

![Satellite map](docs/screenshots/03-satellite-map.png)

*Figure 3 — Satellite & Grove Management: grove list, map pins legend (Healthy / Disease / Treated), and grove detail panel with weather widget.*

[pages/SatelliteMap.tsx](pages/SatelliteMap.tsx) is the geospatial hub of the app. It supports:

- **Grove registration:** draw polygons directly on the Esri World Imagery basemap using [components/map/DrawPolygon.tsx](components/map/DrawPolygon.tsx); area in hectares is auto-computed with Turf.js.
- **Scan markers** ([components/map/AnalysisMarker.tsx](components/map/AnalysisMarker.tsx)): every scan with GPS data shows as a colored dot — **red** for untreated disease, **green with checkmark** for healthy or successfully treated trees. Archived plans hide their marker from the map entirely.
- **Grove health polygons** ([components/map/GrovePolygon.tsx](components/map/GrovePolygon.tsx)): polygon border color reflects computed health status (green / yellow / red / grey).
- **NDVI / NDRE / EVI / NDMI time-series**: on demand, the user can **Sync Last 6 Months** of Sentinel-2 data via Sentinel Hub (CDSE API). The resulting time-series is plotted in [components/charts/VITimeSeriesChart.tsx](components/charts/VITimeSeriesChart.tsx).
- **NDVI map overlay:** a color-mapped vegetation-index image can be toggled on top of the grove for any cached date.
- **Weather widget** ([components/WeatherWidget.tsx](components/WeatherWidget.tsx)): current conditions + 5-day forecast at the grove centroid via OpenWeather.

### 5.4 Treatment Planning & Tracking

![Treatments](docs/screenshots/04-treatments.png)

*Figure 4 — Treatment Plans: active, completed, and archived plans side-by-side, with tree coordinates and step progress bars.*

[pages/Treatments.tsx](pages/Treatments.tsx) is where the farmer executes what the AI recommends. The page has two tabs:

- **Plans tab.** Lists every treatment plan with grove name, disease name, status badge (**Active** / **Completed** / **Archived**), GPS coordinates of the target tree, progress bar, and "View on Map" link that deep-links to the ScanDetail page for that tree.
- **Treatment Log tab.** Free-form manual log of any field activity (spray, fertilizer, pruning, irrigation, biological, other) with weather auto-captured from the grove centroid.

Key workflow details:

- Each plan expands to show its 4–7 steps with title, description, due date (color-coded: green = on time, yellow = due today, red = overdue), priority, product, quantity.
- Steps must be completed **in order** (backend enforces sequentially in server/main.py:1413–1421).
- Completing a step opens a modal to add notes, upload a photo to Cloudinary, and record product/quantity. Completion GPS is captured and the **distance from the original scan point** is calculated via haversine formula and stored.
- When all steps of a plan are marked done, a green **Complete Treatment** button appears. Clicking it transitions the plan to `status: 'completed'`.
- Once completed, a plan can be **Archived**. Archived plans are hidden from the satellite map so the farmer can keep the map clean, while the underlying scan record remains visible in History and ScanDetail for audit purposes.
- Unarchive restores the plan to completed status and shows the marker again.

### 5.5 Scan History & Detail

![History](docs/screenshots/05-history.png)

*Figure 5 — History: responsive card grid of all scans with image, disease name, severity badge, confidence, and a short description excerpt.*

[pages/History.tsx](pages/History.tsx) lists all past scans with powerful filters: full-text search, date preset (today / week / month) or custom range, severity, and health status (healthy / diseased / all). Clicking any card navigates to [pages/ScanDetail.tsx](pages/ScanDetail.tsx), which shows:

- Original leaf image with disease label and confidence %.
- Full description, numbered recommendations.
- Metadata: scan date, grove, GPS, scan ID.
- A Leaflet map pinned exactly at the scan location with the grove polygon overlay.
- Actions: **Export PDF**, **View Treatment Plan** (deep-links into Treatments), **Back to History**.

### 5.6 Alerts

An independent alerts subsystem (backend in `server/anomaly.py` and the weather alert block in `main.py`) generates four types of alerts:

- **Disease detection** — whenever a non-healthy scan is created.
- **VI decline** — z-score-based anomaly detection on rolling NDVI/NDRE baselines.
- **Weather alerts** — frost (<2°C), heat stress (>40°C), high humidity (>85% — fungal risk), strong wind (>13.9 m/s).

Users can configure severity thresholds, quiet hours, muted groves, and per-type toggles. Expo push tokens are registered for the mobile app so alerts can fire even when the user isn't looking at the app.

### 5.7 UAV Inspections

[pages/UAVInspections.tsx](pages/UAVInspections.tsx) is the drone-mission management module, bridging satellite-level anomaly detection with field-level diagnosis. When a VI-decline or weather alert fires for a grove, the farmer can create a UAV inspection mission directly from the alerts panel.

**Web (inline master–detail layout):**

The page uses a responsive three-column grid. Column 1 shows pending alerts with a one-click "Create Mission" action. Column 2 lists all inspection cards (scrollable, grouped by recency). When a card is selected, column 2 compresses and a detail panel opens in column 3 showing:

- **Lifecycle status** — four buttons (Planned → In Progress → Completed / Cancelled) with the active state highlighted.
- **Processing pipeline** — four status buttons (No Upload → Uploaded → Processing → Reviewed).
- **Results summary** — stat cards (Trees Analyzed, Anomaly, Healthy, Avg Confidence) plus editable form fields and a Save Summary action.
- **Upload artifacts** — file input to attach orthomosaics, reports, or imagery; artifacts are registered to Firestore with metadata (filename, MIME type, size, source, upload timestamp).
- **Existing artifacts list** — each artifact shows status badge (uploaded / processing / reviewed).
- **Notes** — free-text mission notes.

**Mobile (push-navigated detail screen):**

[oliveguard-mobile/app/mission-detail.tsx](oliveguard-mobile/app/mission-detail.tsx) is a full dedicated screen pushed via Expo Router. It mirrors all web detail-panel sections plus mobile-specific upload sources: Camera (via `expo-image-picker`), Gallery, and Document Picker. Pending files are listed before registration with individual remove buttons. Haptic feedback confirms status changes and successful saves.

**Data model — `uav_inspections` collection:**

| Field | Type | Description |
|---|---|---|
| `groveId` | string | Target grove |
| `groveName` | string | Denormalized grove name |
| `status` | `planned \| in_progress \| completed \| cancelled` | Lifecycle stage |
| `processingStatus` | `not_uploaded \| uploaded \| processing \| reviewed` | Artifact pipeline stage |
| `plannedDate` | ISO string | Scheduled flight date |
| `triggerAlertId` | string? | Originating alert (if created from alert panel) |
| `artifacts` | `InspectionArtifact[]` | Uploaded files with metadata |
| `resultsSummary` | `InspectionResultsSummary?` | Trees analyzed, anomaly count, healthy count, confidence |
| `notes` | string | Free-text mission notes |
| `createdAt` | Firestore Timestamp | Creation timestamp |

---

## 6. AI / ML Specifications

### 6.1 Disease Detection Model

| Property | Value |
|---|---|
| Backbone | EfficientNetB0 (ImageNet pretrained) |
| Attention | CBAM (Channel + Spatial) |
| Classifier head | GAP → BN → Dense(256) → Dense(128) → Softmax(3) |
| Loss | CategoricalCrossentropy with label smoothing 0.1 |
| Training | 3-phase progressive unfreezing (head → partial → full fine-tune) |
| Input | 224×224 RGB, raw [0, 255] pixels (EfficientNetB0 normalizes internally) |
| Dataset | ~3,400 olive leaf images, 3 classes |
| **Test accuracy** | **95.74%** |
| **Best val. accuracy** | **99.26%** |
| Inference latency | ~200 ms / image (FastAPI + TensorFlow on CPU) |
| Classes | Healthy · Peacock Spot (*Spilocaea oleagina*) · Aculus olearius |

The training notebook lives at `ml/olive_disease_training.ipynb` and is designed for Google Colab with GPU. The final model file `server/models/olive_model_best.keras` is loaded at FastAPI startup.

### 6.2 Smart Treatment Recommendations

The `/smart-recommendation` endpoint composes a prompt from: disease name, confidence, severity, current weather, season, recent grove history, and latest NDVI trend. It calls **Google Generative AI (Gemini 2.0 Flash)** and parses a structured JSON response containing `advice` (narrative text) and `steps` (array of `{title, description, dayOffset, priority}`). A deterministic local knowledge base (hardcoded disease playbooks) is used as fallback if Gemini is unavailable or quota-limited.

### 6.3 Satellite Vegetation Analysis

Sentinel-2 data are fetched via the Sentinel Hub Process API against the Copernicus Data Space Ecosystem. For each grove polygon the backend computes:

- **NDVI** — general vigor
- **NDRE** — chlorophyll / nitrogen stress
- **EVI** — atmospheric-corrected greenness
- **NDMI** — canopy moisture

Cloud pixels are masked via the Sentinel-2 Scene Classification Layer before statistics are computed. Results are cached in a Firestore subcollection `groves/{id}/vi_timeseries` so repeated reads are free. A simple z-score anomaly detector compares the most recent 3 readings against a 90-day rolling baseline and raises a `vi_decline` alert if the deviation exceeds 2σ.

---

## 7. Tech Stack

| Layer | Technology |
|---|---|
| Frontend | React 19, TypeScript 5, Vite 6, React Router 7 |
| Maps | Leaflet 1.9 + React-Leaflet 5, Turf.js |
| Charts | Recharts 3 |
| Styling | Tailwind CSS (custom `olive` color palette, full dark mode) |
| Icons | Lucide React |
| Validation | Zod |
| Backend | FastAPI + Uvicorn (Python ≥ 3.10) |
| ML | TensorFlow / Keras, EfficientNetB0 + CBAM |
| Geospatial | Shapely, Sentinel Hub SDK |
| Image storage | Cloudinary |
| Database | Firebase Firestore |
| Auth | Firebase Authentication |
| External APIs | OpenWeather, Google Generative AI (Gemini 2.0 Flash), Sentinel Hub (CDSE) |
| Notifications (web) | Sonner — toast notifications with rich colors and close button |
| Notifications (mobile) | react-native-toast-message — non-blocking snackbar notifications |
| Mobile | Expo 54 + React Native 0.81 + Expo Router 6 + Zustand (shares Firebase backend) |

---

## 8. Data Model (Firestore)

| Collection | Purpose | Key fields |
|---|---|---|
| `users` | User profile and notification preferences | `pushToken`, `notificationPrefs` |
| `groves` | Registered olive grove parcels | `userId`, `name`, `geometry` (GeoJSON Polygon), `areaHectares`, `healthStatus`, `lastNdvi` |
| `groves/{id}/vi_timeseries` | Cached Sentinel-2 statistics per date | `date`, `ndvi/ndre/evi/ndmi` {mean,min,max,std}, `cloudCoverage` |
| `analysis_history` | Every disease scan | `diseaseName`, `confidence`, `severity`, `imageUrl`, `location`, `groveId`, `timestamp` |
| `treatment_plans` | AI-generated or manual plans | `groveId`, `diseaseName`, `analysisId`, `status` (active/completed/archived), `scanLocation` |
| `treatment_plans/{id}/steps` | Individual steps | `title`, `dueDate`, `completed`, `product`, `quantity`, `photoUrl`, `completionLocation`, `distanceFromScan` |
| `treatment_logs` | Manually logged field activities | `treatmentType`, `product`, `quantity`, `weather`, `photoUrl` |
| `alerts` | Disease, VI-decline and weather alerts | `type`, `severity`, `message`, `groveId`, `read` |
| `uav_inspections` | Drone inspection missions | `groveId`, `groveName`, `status`, `processingStatus`, `plannedDate`, `triggerAlertId`, `artifacts[]`, `resultsSummary`, `notes`, `createdAt` |

---

## 9. Backend API Surface

The FastAPI backend exposes ~25 endpoints grouped by concern:

**Diagnosis & AI**
- `POST /analyze` — upload leaf image, run TF inference, persist to `analysis_history`, auto-detect grove, raise alerts.
- `POST /smart-recommendation` — Gemini-generated narrative advice + structured treatment steps.

**Satellite & Grove health**
- `GET /groves/{id}/ndvi-timeseries` — 6-month NDVI/NDRE/EVI/NDMI series.
- `GET /groves/{id}/ndvi-map?date=` — color-mapped NDVI raster overlay.
- `POST /groves/{id}/sync-satellite` — fetch & cache 6 months of Sentinel-2 statistics.
- `GET /groves/{id}/health` — computed grove health status.
- `GET /groves/{id}/timeline` — unified reverse-chronological timeline of scans, logs, alerts, steps.

**Treatment plans**
- `POST /treatment-plans/ai-generate` — preview AI-generated steps (not persisted).
- `POST /treatment-plans/confirm` — persist farmer-reviewed plan.
- `GET /treatment-plans` — list plans for a user.
- `PUT /treatment-plans/{id}/steps/{stepId}` — update/complete a step.
- `POST /treatment-plans/{id}/steps/{stepId}/upload-photo` — Cloudinary upload.
- `DELETE /treatment-plans/{id}/steps/{stepId}` — delete single step.
- `PUT /treatment-plans/{id}/complete` — farmer confirms all-steps-done.
- `PUT /treatment-plans/{id}/archive` — soft-hide from map.
- `PUT /treatment-plans/{id}/unarchive` — restore.
- `DELETE /treatment-plans/{id}` — hard delete.

**Treatment logs**
- `POST /treatment-logs` — manual log entry (auto-captures weather).
- `GET /treatment-logs` — list with optional grove filter.

**Alerts & Weather**
- `GET /alerts` — list alerts for a user.
- `PUT /alerts/{id}/read` — mark read.
- `POST /weather/check-alerts` — evaluate current weather at a grove and raise alerts.
- `GET /weather?lat&lon` — current conditions + 5-day forecast.

**User preferences**
- `POST /users/push-token` — register Expo push token.
- `GET/PUT /users/{id}/preferences` — notification preferences.

---

## 10. Recently Shipped (v1.0 highlights)

This section documents the most recent iterations of engineering work.

### 10.1 v1.0 — UAV, Notifications & Mobile Polish

- **Full UAV inspection module (web).** Replaced the previous planning-only stub with an inline master–detail layout. Alerts panel → mission list → detail panel all live in a single responsive grid with independent scroll areas. Lifecycle and processing statuses are managed via highlighted button grids. Results summary, artifact upload, and notes are embedded directly in the detail panel — no full-screen overlays or modals.
- **UAV Mission Detail screen (mobile).** New push-navigated screen (`mission-detail.tsx`) via Expo Router with all detail sections: lifecycle buttons, processing buttons, results summary with editable form fields, upload via Camera / Gallery / Document Picker, pending-file list with individual remove, registered artifacts list, and notes. Haptic feedback via `expo-haptics` on every status change and save.
- **Toast notification system.** Replaced all native browser `alert()` calls on web with **Sonner** toasts (`toast.error`, `toast.warning`, `toast.info`, `toast.success`) for non-blocking, dismissible feedback. On mobile, replaced notification-style `Alert.alert` calls with **react-native-toast-message** snackbars across all screens (diagnosis, treatments, treatment log, UAV, settings). Confirmation dialogs that require user choice (Delete Grove, Sign Out, Undo Step, Clear Cache) remain as native `Alert.alert` for intentional friction.
- **More screen restructure (mobile).** Removed `SafeAreaView` wrapper that created gray bands between tab header and content. Redesigned profile card with circular avatar showing user initials, "Farm Manager" role badge, and a Sprout icon footer. Clean section grouping with uppercase labels.

### 10.2 v0.9 — Treatment Tracking & Map Precision

- **Treatment-aware map markers.** Scan markers on the Satellite Map now turn green with a checkmark when the linked treatment plan reaches `completed` status. A new "Treated" legend entry was added next to "Healthy" and "Disease".
- **Plan archiving.** Completed plans can be archived to hide the corresponding marker from the satellite map, giving the farmer a way to keep the map visually clean after trees are cured. Archived plans can be unarchived to restore the marker. The ScanDetail page always shows the scan location regardless of archive status, so the history audit trail is preserved.
- **Manual "Complete Treatment" confirmation.** Previously, plans auto-transitioned to `completed` the moment the last step was marked done. This caused a surprising UX jump. Now a prominent green button appears in the plan card once all steps are done, and the farmer explicitly confirms completion.
- **Plan ↔ scan resolution fallback.** Older plans in Firestore were saved without an `analysisId`. The Treatments page now falls back to matching plans to scans by `groveId` + `diseaseName` when `analysisId` is missing, so "View on Map" deep-links work even for legacy data.
- **Map pin placement fix.** Leaflet `divIcon` markers were rendered ~2 px offset from their true GPS coordinates because the inner div used default `content-box` sizing (28 px width + 2 px border = 32 px rendered). Adding `box-sizing: border-box` and a proper `popupAnchor` makes markers sit exactly on the recorded GPS point. The same fix was applied to [pages/ScanDetail.tsx](pages/ScanDetail.tsx).
- **GPS-aware step completion.** When the farmer completes a step in the field, the app captures the device GPS and computes the haversine distance from the original scan location. Distances ≤ 50 m are shown in green, > 50 m in orange, giving the farmer feedback on whether they actually reached the targeted tree.
- **AI treatment-plan generation with farmer review.** The AI no longer auto-commits a plan; the farmer reviews the 5–7 steps in a confirmation modal and can edit titles, descriptions, and timing before saving.

---

## 11. Roadmap

**v1.0 — Production readiness**
- Expand the disease classifier beyond 3 classes (add *Xylella fastidiosa* and *Verticillium dahliae* per `research.md` priorities).
- Full Arabic and French localization (UI strings + PDF exports).
- Offline-first mobile flows: cache last scan, queue uploads when connectivity returns.
- Harden Firestore security rules and add end-to-end integration tests.

**v1.1 — Multi-scale integration (research bridge)**
- Implement the three-tier architecture proposed in `research.md`: Sentinel-2 anomaly → UAV targeted mission → leaf-level diagnosis.
- Temporal anomaly detection using TCN/LSTM on NDVI/NDRE/NDMI sequences.
- Active-learning feedback loop: confirmed leaf-level diagnoses re-label the satellite pixels for retraining.

**v1.2 — Cooperative features**
- Shared cooperative accounts: one manager oversees many farmer sub-accounts.
- Agronomist dashboard for monitoring multiple farmer accounts with triage workflows.
- Exportable cooperative-level reports (PDF/CSV) for traceability and certification audits.

---

## 12. Known Limitations & Risks

| Risk | Impact | Mitigation |
|---|---|---|
| Only 3 disease classes supported | False negatives for diseases outside the training set | Clearly show "confidence" and "out-of-distribution" warnings; expand dataset in v1.0. |
| Sentinel-2 10 m pixel is coarse for individual trees | NDVI may average a tree with surrounding soil | Roadmap v1.1 UAV tier provides cm-scale imagery on anomaly triggers. |
| Gemini API cost at scale | Budget creep if usage grows | Aggressive prompt-caching, local fallback knowledge base already in place. |
| Firebase free-tier quotas | Rate limiting at >50 k daily reads | Migrate heavy read paths to Firestore bundles or caching; monitor via Firebase dashboard. |
| Training set is small (~3,400 images) | Risk of overfitting to specific lighting/backgrounds | Augmentation, TTA at inference, planned dataset expansion with field photos from the app itself (active learning). |

---

## 13. Appendix — Running Locally

```bash
# Frontend (Vite dev server at http://localhost:3000)
npm install
npm run dev

# Backend (FastAPI at http://localhost:8000)
cd server
pip install -r requirements.txt
python main.py
```

Required environment variables are documented in [`README.md`](README.md). A trained model file at `server/models/olive_model_best.keras` is required for inference; it is produced by running `ml/olive_disease_training.ipynb` in Google Colab (GPU runtime recommended) and downloading the output.

---

*End of document.*
