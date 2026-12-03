# NetRadar Implementation Plan & Environment Audit

> **Current Progress:** Phases 1–6 (Setup, Backend API + DB + Migrations, Web UI, MapLibre Grid Explorer, Authorized Speed Test, Operator Comparison & Nearby Discovery, CI) implemented and verified locally. Phases 7–12 remain next.

---

## 1. Local Toolchain Status

| Tool / Runtime | Status | Used For |
| :--- | :--- | :--- |
| `git` (`2.56.0`) | Installed | Source control & GitHub sync |
| `python` (`3.12.10`) | Installed | Backend API, Alembic, `pytest` |
| `node` (`v26.14.0`) / `npm` | Installed | Web Vite build, TypeScript, Vitest |
| `docker` / PostgreSQL | Optional locally | PostgreSQL 17 + PostGIS 3.6 (`sqlite_fallback` active locally; CI runs full PostGIS) |
| Android Studio / JDK / SDK | Not installed | Planned for Phases 7–8 native Android implementation |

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
