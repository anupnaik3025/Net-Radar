# NetRadar

**Smart Network Intelligence, Offline Coverage Mapping & Performance Analysis Platform**  
*Find the Strongest Network. Discover the Fastest Connection.*

> **Project Status:** **Phase 1 (Requirements, Architecture & Project Skeleton)** complete. Later phases (Backend API, Web UI, Android App, Offline Sync, Analytics, ML) will be built incrementally after Phase 1 review.

---

## Problem Statement

Mobile users across India frequently experience inconsistent cellular performance while commuting, studying, or working across different localities. Existing speed-test tools typically measure a single moment on a single connection, while carrier coverage maps often fail to reflect real-world observed throughput and latency at specific places and times.

**NetRadar** addresses this by collecting consent-based measurements, aggregating them into privacy-preserving geographical cells, comparing supported operators (**Jio, Airtel, Vi, BSNL**) with transparent confidence indicators, and providing offline access with reliable synchronization when connectivity returns.

---

## Core Principle: Evidence-Based Intelligence

NetRadar never fabricates speed-test results, coordinates, coverage boundaries, operator rankings, or AI accuracy metrics:
- Areas without enough samples display **Insufficient data** rather than guessing weak or missing coverage.
- Offline mode displays previously saved maps/statistics and queues permitted local observations; real throughput tests always require active internet connectivity.
- Performance categories are kept separate from **Data Confidence** (sample count, recency, GPS accuracy, consistency, and spread).
- Machine learning (Phase 10) is deferred until sufficient real data exists and every prediction is clearly labelled **AI prediction** with generation timestamp and uncertainty.

---

## Key Features (Planned Across Phases 2–12)

1. **Interactive Network Map:** Aggregated spatial grid cells with operator, network generation (`2G`/`3G`/`4G`/`5G`), and date-range filters plus sample-count and confidence panels.
2. **Authorized Speed Test:** Measures download, upload, ping, jitter, duration, endpoint, and timestamp; logs failed/incomplete runs truthfully.
3. **Native Android Cellular Telemetry:** Reads supported `TelephonyManager` and permission-gated location values via Kotlin + Jetpack Compose, handling OS/device restrictions gracefully.
4. **Operator Comparison & Nearby Discovery:** Median-based comparisons across Jio, Airtel, Vi, and BSNL, plus configurable radius search for nearby stronger areas.
5. **Weak Network Detection & User Reports:** Multi-observation criteria for weak areas alongside clearly separated user-submitted issue reports.
6. **Offline-First Storage & Sync:** Room + WorkManager on Android and IndexedDB + Service Workers on Web, using `client_measurement_id` UUIDs for idempotent deduplication.
7. **Historical Analytics & Gated ML:** Time-series visualizations (Phase 9) and held-out-evaluated `scikit-learn` baselines (Phase 10).

---

## System Architecture

```mermaid
flowchart LR
    subgraph Clients["Offline-First Clients"]
        AND["Android App (Kotlin, Jetpack Compose, Room, WorkManager)"]
        WEB["Web App (React 19, TypeScript, MapLibre, IndexedDB)"]
    end

    subgraph Backend["FastAPI Modular Backend"]
        API["REST API v1 (/api/v1/*)"]
        SVC["Services (Validation, Cell Aggregation, Confidence, Dedup)"]
        REPO["Repositories (SQLAlchemy 2.1 + GeoAlchemy2)"]
    end

    DB["PostgreSQL 17 + PostGIS 3.6"]
    ML["Optional ML Module (Phase 10 - scikit-learn)"]

    AND <-->|"HTTPS + Bulk Sync"| API
    WEB <-->|"HTTPS + Offline Queue"| API
    API --> SVC --> REPO --> DB
    DB --> ML
```

For full component diagrams, offline sync sequences, and design rationale, see [docs/architecture.md](./docs/architecture.md).

---

## Confirmed Technology Stack

| Layer | Technologies & Confirmed Versions |
| :--- | :--- |
| **Web Frontend** | React `19.3.x`, TypeScript `~5.8`, Vite `8.4.x`, Tailwind CSS `4.3.x`, React Router `8.5.x`, MapLibre GL JS `6.20.x`, PMTiles `4.5.0`, Recharts `3.10.x`, `idb` `8.0.x` |
| **Backend API** | Python `>=3.11`, FastAPI `0.165.x`, Uvicorn `0.55.x`, Pydantic `2.14.x`, `pydantic-settings` `2.16.x`, SQLAlchemy `2.1.x`, GeoAlchemy2 `0.21.x`, Alembic `1.20.x`, `psycopg` `>=3.2` |
| **Database** | PostgreSQL `17` + PostGIS `3.6` (`postgis/postgis:17-3.6`, SRID `4326`) |
| **Android App** | Kotlin `2.4.x`, AGP `9.x`, Jetpack Compose BOM `2026.11.01`, Room `2.8.5`, WorkManager `2.12.0`, Ktor `3.6.2` / Retrofit `3.0.0`, MapLibre Native |
| **ML (Phase 10)** | Pandas `3.1.x`, NumPy `2.5.x`, scikit-learn `1.9.x`, Matplotlib |
| **Testing & CI** | Pytest `9.2.x`, `httpx` `0.29.x`, GitHub Actions, Docker Compose |

---

## Repository Structure

```text
NetRadar/
├── README.md
├── .env.example
├── .gitignore
├── docs/
│   ├── project-report.md
│   ├── architecture.md
│   ├── api-specification.md
│   ├── database-design.md
│   ├── privacy-and-data-methodology.md
│   ├── implementation-plan.md
│   └── screenshots/
├── web/
│   ├── package.json
│   └── src/
│       ├── components/ pages/ features/ services/ hooks/ storage/ types/
├── backend/
│   ├── requirements.txt
│   ├── app/
│   │   ├── main.py
│   │   └── api/ core/ models/ schemas/ services/ repositories/
│   ├── migrations/
│   └── tests/
├── android/
│   ├── README.md
│   └── app/
├── ml/
│   ├── README.md
│   ├── requirements.txt
│   └── data/ notebooks/ training/ evaluation/
├── infrastructure/
│   └── docker-compose.yml
└── .github/
    └── workflows/
```

---

## Setup & Environment Configuration

1. Copy the root environment template (never commit `.env` or real secrets):
   ```bash
   cp .env.example .env
   ```
2. Update placeholder values (`CHANGE_ME_*`) in `.env` for your local PostgreSQL password, generated `SECRET_KEY`, and authorized map/speed-test endpoints.
3. Review local runtime prerequisites in [docs/implementation-plan.md](./docs/implementation-plan.md):
   - **Database (Phase 2+):** Docker Desktop (for `infrastructure/docker-compose.yml`) or local PostgreSQL 17 + PostGIS 3.6
   - **Backend (Phase 2+):** Python `3.11+` (`cd backend && python -m venv .venv`)
   - **Web (Phase 3+):** Node.js LTS (`cd web && npm install`)
   - **Android (Phase 7+):** Android Studio + JDK + Android SDK

---

## Documentation Index

- **Architecture & Offline Sync:** [docs/architecture.md](./docs/architecture.md)
- **Database Schema & PostGIS Indexes:** [docs/database-design.md](./docs/database-design.md)
- **REST API v1 Contract:** [docs/api-specification.md](./docs/api-specification.md)
- **Privacy, Validation & Limitations:** [docs/privacy-and-data-methodology.md](./docs/privacy-and-data-methodology.md)
- **Implementation Plan & Environment Audit:** [docs/implementation-plan.md](./docs/implementation-plan.md)
- **Project Report Skeleton:** [docs/project-report.md](./docs/project-report.md)
- **Screenshots:** `docs/screenshots/` *(populated during Phases 3–12 as UI screens are implemented)*

---

## Data Methodology, Privacy & Limitations

- **Consent & Minimization:** Location and crowd uploads require explicit opt-in; public map cells aggregate measurements and enforce minimum sample thresholds. Contacts, messages, and unrelated device data are never collected.
- **Single-SIM Constraint:** An Android device only measures its currently active SIM/network; operator comparison depends on multi-contributor data across Jio, Airtel, Vi, and BSNL.
- **Map Tile Policy Compliance:** Public `tile.openstreetmap.org` servers prohibit offline bulk downloading; NetRadar targets compliant MapLibre vector/PMTiles archives with proper `© OpenStreetMap contributors` attribution.
- **No Unverified Claims:** No nationwide coverage or prediction accuracy claims are made unless backed by measured evaluation results.

---

## Testing & Verification

- **Phase 1 (Current):** Repository structure, documentation completeness, `.env.example` placeholder hygiene, and Git initialization check.
- **Phase 2+ Testing Plan:** Automated `pytest` API/validation/deduplication suites, offline/online sync transition tests, map filter tests, and Android permission/Room tests (full 14-point checklist tracked in [docs/implementation-plan.md](./docs/implementation-plan.md)).

---

## Roadmap

- [x] **Phase 1:** Requirements, architecture, schema/API docs, `.env.example`, repository skeleton, Git setup
- [ ] **Phase 2:** FastAPI backend, SQLAlchemy + PostGIS models, Alembic migrations, tests
- [ ] **Phase 3:** React + TypeScript web shell connected to backend API
- [ ] **Phase 4:** MapLibre interactive spatial cells & filters
- [ ] **Phase 5:** Authorized speed test & measurement history
- [ ] **Phase 6:** Operator comparison, weak-area detection & nearby search
- [ ] **Phase 7:** Native Kotlin + Jetpack Compose Android app
- [ ] **Phase 8:** Offline maps, local queue & idempotent sync
- [ ] **Phase 9:** Historical analytics dashboards
- [ ] **Phase 10:** Gated, evaluated `scikit-learn` prediction module
- [ ] **Phase 11:** Security, privacy & end-to-end QA
- [ ] **Phase 12:** Screenshots, demo video, CI workflows & portfolio release

---

## Contributing & License

- Contributions should follow the modular separation (`api/` -> `services/` -> `repositories/`) and preserve evidence-based data rules.
- **License:** TBD (recommended MIT or Apache-2.0 for open-source portfolio release; confirm before adding `LICENSE`).
