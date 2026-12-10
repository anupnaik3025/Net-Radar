# NetRadar

**Smart Network Intelligence, Offline Coverage Mapping & Performance Analysis Platform**  
*Find the Strongest Network. Discover the Fastest Connection.*

> **Project Status:** **Phases 1–6 (Backend API, Spatial Aggregation, Interactive Web App, Authorized Speed Test, Operator Comparison & Nearby Search, and CI)** implemented and verified locally. **Phases 7–12** (Native Android Jetpack Compose/Room app, PMTiles offline map packages, full ML evaluation, portfolio screenshots) remain next.

---

## Problem Statement

Mobile users across India frequently experience inconsistent cellular performance while commuting, studying, or working across different localities. Existing speed-test tools typically measure a single moment on a single connection, while carrier coverage maps often fail to reflect real-world observed throughput and latency at specific places and times.

**NetRadar** collects consent-based measurements, aggregates them into privacy-preserving spatial cells, compares **Jio, Airtel, Vi, and BSNL** using medians and confidence ratings, and preserves local IndexedDB records offline for idempotent synchronization when connectivity resumes.

---

## Implemented Capabilities (Phases 1–6)

1. **FastAPI + Spatial Persistence Backend (`backend/`):**
   - Versioned `/api/v1/*` endpoints with OpenAPI docs (`/docs`), sliding-window rate limiting, structured request-ID logging, and uniform error envelopes.
   - Dual-dialect spatial storage: **PostgreSQL 17 + PostGIS 3.6** (`GEOMETRY(..., 4326)` via GeoAlchemy2 + Alembic migrations) as the primary production schema, plus an explicit **SQLite fallback** for zero-setup local dev and automated `pytest` execution.
   - Strict validation (finite values, coordinate pairing, clock-skew bounds, explicit consent enforcement), `client_measurement_id` idempotency across single & bulk sync, outlier flagging, cellular `dBm` signal classification (`classify_signal_strength`), `GZipMiddleware` compression, and separation of raw measurements from derived area aggregates, reference baseline benchmarks, and user reports.
   - **Fast Global Location Search & Coordinate Signal Lookup (`GET /api/v1/locations/search`, `GET /api/v1/areas/lookup`):** Pooled/cached Open-Meteo geocoding + 70+ curated Indian neighborhoods & global cities + direct `lat, lon` coordinate parsing, paired with instant per-coordinate India (`Jio`/`Airtel`/`Vi`/`BSNL`) and global regional carrier breakdowns (`regional_carriers`).
   - **Transparent Global Reference Baseline (`backend/app/seed_data.py`):** Seeds 544 multi-carrier reference observations across 42 India & global multi-continent zones (`external_verified`, `dataset_tier="reference_baseline"`) idempotently on an empty local dev database, explicitly tagged as **Baseline Ref** apart from **Live Test** crowd measurements.
2. **Dual-Theme Telecom Atlas Web Application (`web/`):**
   - **Light & Dark Mode Switcher (`ThemeProvider`, `useTheme`):** Persistent Sun/Moon navbar switch across all pages, charts, popups, and MapLibre styles.
   - **Real-World Global Color-Zone Map (`/map`):** Dynamically switches between **CARTO Voyager** (Light) and **CARTO Dark Matter** (Dark) street vector maps with automatic offline grid fallback, concentric **Speed Zones** and **Operator Color Zones** (`Jio`, `Airtel`, `Vi`, `BSNL`, `Global Regional Carriers`), 0ms instant-filter Location Search bar, pulsing **My Present Location** GPS beacon, click-anywhere coordinate inspection, and full carrier/signal details.
   - **Authorized Speed Test (`/speed-test`):** Real HTTP latency/jitter, streaming download, and upload throughput probes against `/api/v1/speedtest/*` with location search, GPS capture, and offline IndexedDB queuing.
   - **Operator Comparison & Nearby Search (`/compare`):** Median-based multi-operator comparison displaying **Insufficient data** whenever samples are missing, plus configurable-radius nearby stronger-network discovery.
   - **Analytics, Explorer & Offline Queue (`/analytics`):** Recharts per-operator daily throughput trends & colored sample bar charts, signal-graded measurement explorer, and IndexedDB pending queue/cache viewer.
   - **User Issue Reports (`/reports`) & Methodology (`/methodology`):** Unverified user reports clearly separated from verified measurements, plus privacy consent & local cache deletion controls.

---

## System Architecture

```mermaid
flowchart LR
    subgraph Clients["Offline-First Clients"]
        WEB["Web App (React 19, TypeScript, MapLibre, Recharts, IndexedDB)"]
        AND["Android App (Phase 7-8 Planned: Kotlin, Compose, Room, WorkManager)"]
    end

    subgraph Backend["FastAPI Modular Backend"]
        API["REST API v1 (/api/v1/* + /speedtest/*)"]
        SVC["Services (Validation, 500m Grid Aggregation, Confidence, Dedup)"]
        REPO["Repositories (SQLAlchemy 2.1 + GeoAlchemy2)"]
    end

    DB["PostgreSQL 17 + PostGIS 3.6 (or SQLite Local Fallback)"]
    ML["Optional ML Module (Phase 10 Planned - scikit-learn)"]

    WEB <-->|"HTTPS + Bulk Sync"| API
    AND -.->|"Phase 7-8"| API
    API --> SVC --> REPO --> DB
    DB -.->|"Phase 10"| ML
```

---

## Quick Start (Local Development)

### 1. Environment Configuration
```bash
cp .env.example .env
```
*(Without Docker/PostgreSQL running, the backend automatically uses an explicit local SQLite fallback at `backend/netradar_local.db` unless `DATABASE_URL` points to PostgreSQL.)*

### 2. Backend API (Python 3.11+)
```bash
cd backend
python -m venv .venv
# Windows PowerShell:
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
alembic upgrade head
uvicorn app.main:app --reload --port 8000
```
Open API documentation at `http://127.0.0.1:8000/docs`.

### 3. Web Frontend (Node.js LTS)
```bash
cd web
npm install
npm run dev
```
Open the web interface at `http://127.0.0.1:5173`. Vite proxies `/api/*` directly to `http://127.0.0.1:8000`.

### 4. Full Docker Compose Stack (PostgreSQL + PostGIS)
```bash
docker compose -f infrastructure/docker-compose.yml up --build
```

---

## Testing Commands

```bash
# Backend integration & validation suite
cd backend
pytest -v

# Web TypeScript check, unit tests & production bundle
cd web
npm run typecheck
npm test
npm run build
```

---

## Documentation Index

- **Architecture & Offline Sync:** [docs/architecture.md](./docs/architecture.md)
- **Database Schema & Migrations:** [docs/database-design.md](./docs/database-design.md)
- **REST API v1 Specification:** [docs/api-specification.md](./docs/api-specification.md)
- **Privacy, Validation & Limitations:** [docs/privacy-and-data-methodology.md](./docs/privacy-and-data-methodology.md)
- **Implementation Plan & Roadmap:** [docs/implementation-plan.md](./docs/implementation-plan.md)
- **Project Report:** [docs/project-report.md](./docs/project-report.md)

---

## Honest Limitations

- A phone or browser measures only its currently active internet connection; multi-operator comparison depends on measurements collected across devices using Jio, Airtel, Vi, and BSNL.
- Real speed tests require live internet connectivity; offline mode shows cached area snapshots and local history only.
- Empty areas on the map indicate **unknown / insufficient data**, never confirmed lack of coverage.
- Native Android telephony capture (`Phase 7`), downloadable PMTiles offline map packages (`Phase 8`), and gated ML forecasting (`Phase 10`) are planned next and not yet implemented.
