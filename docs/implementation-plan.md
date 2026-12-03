# NetRadar Implementation Plan & Environment Audit

> **Current Phase:** Phase 1 — Requirements and Project Setup (Complete for Review)

---

## 1. Workspace & Toolchain Audit (Observed Baseline)

During Phase 1 inspection of the current Windows environment (`c:\Users\hp\Pictures`), the following runtime availability was observed:

| Tool / Runtime | Observed Status | Required For | Next Setup Action |
| :--- | :--- | :--- | :--- |
| `git` | Installed (`2.56.0.windows.4`) | Source control (Phases 1–12) | Ready |
| `python` (`>=3.11`) | Missing / Windows Store stub inaccessible | Backend (Phase 2+) & ML (Phase 10) | Install Python 3.12+ from python.org or `winget` |
| `node` & `npm` | Not found on `PATH` | Web frontend (Phase 3+) | Install Node.js LTS (v22/v24) |
| `docker` | Not found on `PATH` | PostgreSQL + PostGIS local container (Phase 2+) | Install Docker Desktop or native PostgreSQL 17 + PostGIS 3.6 |
| `java` / `gradle` / `adb` | Not found on `PATH` | Android app (Phase 7–8) | Install Android Studio + JDK 17/21 + Android SDK |

> **Blocker Note:** Phase 1 (documentation, repository skeleton, environment configuration, and Git initialization) completes with zero external runtime blockers. **Before starting Phase 2**, Python 3.11+ and PostgreSQL + PostGIS (via Docker Desktop or local installer) must be installed and verified.

---

## 2. External Service Requirements

| Service / Resource | Purpose | Cost / Policy Notes | Configuration Variable |
| :--- | :--- | :--- | :--- |
| **PostgreSQL + PostGIS** | Primary spatial database | Free / open-source (local Docker or self-hosted) | `DATABASE_URL` |
| **Vector Map / PMTiles Host** | Basemap & offline map archives | Must permit caching/offline use (do NOT scrape `tile.openstreetmap.org`); include OSM attribution | `MAP_STYLE_URL`, `MAP_PMTILES_ARCHIVE_URL` |
| **Authorized Speed-Test Endpoint** | Download/upload/ping/jitter testing | Self-hosted FastAPI endpoint (Phase 5) or explicitly authorized server | `SPEEDTEST_BASE_URL` |

No paid external services are required or added in Phase 1. Any future paid service requires explicit user approval.

---

## 3. Twelve-Phase Incremental Roadmap

| Phase | Milestone | Key Deliverables | Gate / Exit Criteria |
| :--- | :--- | :--- | :--- |
| **Phase 1** | Requirements & Project Setup | Repo skeleton, `.env.example`, `README.md`, architecture/DB/API/privacy docs, Git init | Approved by reviewer |
| **Phase 2** | Backend Foundation | FastAPI app, SQLAlchemy + PostGIS models, Alembic migrations, `/health`, `/measurements`, pytest suite | DB persistence & validation tests pass |
| **Phase 3** | Web App Foundation | React + Vite + Tailwind shell, routing, API client, loading/empty/error/offline states | Web connects cleanly to Phase 2 API |
| **Phase 4** | Map & Area Aggregation | MapLibre grid cells, operator/date/generation filters, detail drawer, confidence badges | Real DB cells filtered & rendered accurately |
| **Phase 5** | Speed Test & Ingestion | Authorized HTTP throughput + latency measurement, failure handling, measurement history | Failed vs completed tests handled truthfully |
| **Phase 6** | Operator Comparison & Nearby | Jio/Airtel/Vi/BSNL side-by-side comparison, nearby search, weak-area detection, issue reports | `Insufficient data` & multi-sample rules verified |
| **Phase 7** | Native Android App | Kotlin + Compose screens, permissions, `TelephonyManager` + Location capture, Room storage | Permission denial & unsupported fields handled safely |
| **Phase 8** | Offline Maps & Sync | PMTiles/cached map packages, IndexedDB/Room pending queue, WorkManager sync + dedup | Offline/online transition & duplicate sync tests pass |
| **Phase 9** | Historical Analytics | Recharts time-series, technology mix, data-quality reporting with sample counts | Charts match DB aggregates accurately |
| **Phase 10** | Machine Learning (Optional) | Data sufficiency audit, interpretable `scikit-learn` baseline, held-out eval, AI labels | Never trains on synthetic data; shows uncertainty |
| **Phase 11** | Security & Testing | Full end-to-end validation, rate-limit/auth audit, privacy boundary checks | All 14 checklist items verified |
| **Phase 12** | Portfolio Release | Screenshots, diagrams, demo video, GitHub Actions CI, presentation deck | Clean public portfolio release |
