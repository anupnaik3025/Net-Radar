# NetRadar System Architecture

> **Phase:** 1 (Requirements & Architecture Baseline)  
> **Primary Region:** India (`Jio`, `Airtel`, `Vi`, `BSNL`)  
> **Core Principle:** Evidence-based network intelligence — never fabricate speed tests, coordinates, coverage boundaries, or operator rankings.

---

## 1. Architectural Overview

NetRadar follows a **layered, offline-first client–server architecture** separating presentation, synchronization, domain logic, spatial persistence, and deferred ML inference:

```mermaid
flowchart LR
    subgraph Clients["Client Applications (Offline-First)"]
        AND["Android App (Kotlin + Compose + Room + WorkManager)"]
        WEB["Web PWA (React 19 + TypeScript + MapLibre + IndexedDB)"]
    end

    subgraph Edge["Authorized External / Self-Hosted Services"]
        SPEED["Authorized Speed-Test Endpoint"]
        TILES["Compliant Vector / PMTiles Source"]
    end

    subgraph Backend["FastAPI Modular Backend"]
        API["REST API v1 (Validation & Rate Limiting)"]
        SVC["Service Layer (Aggregation, Confidence, Sync Deduplication)"]
        REPO["Repository Layer (SQLAlchemy 2.1 + GeoAlchemy2)"]
    end

    subgraph Data["Persistence & Analytics"]
        PG["PostgreSQL 17 + PostGIS 3.6 (Spatial GIST Indexes)"]
        ML["Optional ML Service (Phase 10 - scikit-learn)"]
    end

    AND <-->|"HTTPS JSON + Idempotent Bulk Sync"| API
    WEB <-->|"HTTPS JSON + IndexedDB Queue"| API
    AND -.->|"Connectivity Required"| SPEED
    WEB -.->|"Connectivity Required"| SPEED
    AND -.->|"Cached / Offline Archive"| TILES
    WEB -.->|"Cached / Offline Archive"| TILES
    API --> SVC --> REPO --> PG
    PG -->|"Eligible Real Data Only"| ML
    ML -->|"Labelled AI Predictions"| SVC
```

---

## 2. Layer Responsibilities

### 2.1 Client Layer (`web/` and `android/`)
- **UI & Visualization:** Interactive geospatial cell map, speed test progress/history, operator comparisons, nearby better-network search, issue reporting, and clear loading/empty/error/offline states.
- **Local Storage:**
  - **Web:** IndexedDB via `idb` (`8.0.x`) + Service Worker / Cache API for cached statistics, offline-capable UI shell, and pending measurement queue.
  - **Android:** Room (`2.8.5` with KSP) storing local measurements, saved area summaries, and `pending` / `synced` / `failed_permanent` upload states.
- **Capture & Constraints:**
  - Web captures authorized HTTP speed-test metrics and browser Geolocation (only with explicit permission).
  - Android captures supported `TelephonyManager` / `SubscriptionManager` radio readings (operator, network type, signal strength when exposed) and Location APIs (permission-gated). Missing/restricted OEM/OS fields remain `null`.

### 2.2 Backend Layer (`backend/app/`)
- **`api/` (Controllers & Routing):** Versioned `/api/v1/*` FastAPI routers, Pydantic v2 (`2.14.x`) request/response contracts, pagination, filtering, authentication/rate-limiting hooks, and uniform error responses.
- **`services/` (Domain Logic):**
  - Measurement ingestion validation & outlier flagging
  - Idempotent bulk deduplication via `client_measurement_id`
  - Configurable geographical grid aggregation (spatial cell binning + median calculations)
  - Dual scoring: **Performance Category** vs. **Data Confidence**
  - Nearby search ranking & weak-area detection requiring repeated observations
- **`repositories/` (Data Access):** SQLAlchemy `2.1` + GeoAlchemy2 `0.21` query encapsulation against PostgreSQL/PostGIS. Raw measurements (`measurements`) and derived aggregates (`area_operator_statistics`) are strictly separated.
- **`core/` (Configuration & Observability):** `pydantic-settings` environment loader, structured logging, configurable thresholds.

### 2.3 Database Layer (`PostgreSQL 17 + PostGIS 3.6`)
- Stores WGS84 (`SRID 4326`) coordinates and area cell polygons with GIST spatial indexing.
- Enforces uniqueness on `client_measurement_id` to guarantee idempotent offline retries.
- Managed via Alembic (`1.20.x`) migrations (Phase 2).

### 2.4 Optional ML Layer (`ml/` — Phase 10 Only)
- Strictly deferred until sufficient, diverse real-world measurements exist.
- Reads only eligible, validated measurements (excluding failed tests and unreviewed extreme outliers).
- Evaluates interpretable `scikit-learn` baselines on held-out spatio-temporal splits; never trained on synthetic data.

---

## 3. Offline Synchronization Flow

```mermaid
sequenceDiagram
    participant User
    participant LocalDB as "Local Store (Room / IndexedDB)"
    participant SyncMgr as "Sync Manager (WorkManager / Web Sync)"
    participant API as "FastAPI /api/v1/measurements/bulk"
    participant DB as "PostgreSQL + PostGIS"

    User->>LocalDB: Record observation or speed test (UUID client_measurement_id, status=pending)
    LocalDB-->>User: Show immediately in local history (marked Pending Sync)
    Note over SyncMgr: Internet connectivity returns
    SyncMgr->>LocalDB: Query records with status=pending
    SyncMgr->>API: POST batch with client_measurement_id keys
    API->>DB: Validate fields & check existing client_measurement_id
    alt New valid record
        DB-->>API: Insert row + record sync status
        API-->>SyncMgr: 200 OK (per-item status=synced)
        SyncMgr->>LocalDB: Update status=synced
    else Duplicate client_measurement_id
        DB-->>API: Already exists (idempotent no-op)
        API-->>SyncMgr: 200 OK (per-item status=duplicate_ignored)
        SyncMgr->>LocalDB: Mark status=synced
    else Permanent validation error
        API-->>SyncMgr: Per-item status=rejected + error_code
        SyncMgr->>LocalDB: Mark status=failed_permanent (stop retrying)
    else Transient network / 5xx failure
        SyncMgr->>LocalDB: Keep status=pending (exponential backoff retry)
    end
```

---

## 4. Confirmed Technology Choices & Rationale

| Layer | Technology | Confirmed Version Baseline | Rationale |
| :--- | :--- | :--- | :--- |
| **Web Frontend** | React + TypeScript + Vite | React `19.3.x`, TS `~5.8`, Vite `8.4.x` | Modern SPA tooling, strong strict typing, fast Rolldown builds |
| **Styling & Charts** | Tailwind CSS + Recharts | Tailwind `4.3.x`, Recharts `3.10.x` | Responsive design system + declarative accessible time-series/bar charts |
| **Web Maps & Offline** | MapLibre GL JS + PMTiles + `idb` | MapLibre `6.20.x`, PMTiles `4.5.0`, `idb` `8.0.x` | WebGL vector cell rendering; PMTiles supports single-archive offline caching without violating OSMF tile-scraping rules |
| **Backend API** | Python + FastAPI + Uvicorn | Python `>=3.11`, FastAPI `0.165.x`, Uvicorn `0.55.x` | Async I/O, automatic OpenAPI docs, Pydantic v2 validation |
| **ORM & Spatial DB** | SQLAlchemy + GeoAlchemy2 + Alembic + PostGIS | SQLAlchemy `2.1.x`, GeoAlchemy2 `0.21.x`, Alembic `1.20.x`, PostGIS `17-3.6` | Native `psycopg3` support, first-class `ST_*` spatial queries and GIST indexes |
| **Android App** | Kotlin + Jetpack Compose + Room + WorkManager | Kotlin `2.4.x`, Compose BOM `2026.11.01`, Room `2.8.5`, WorkManager `2.12.0` | Declarative UI, reliable offline persistence, OS-managed background sync |
| **ML (Phase 10)** | Pandas + NumPy + scikit-learn | Pandas `3.1.x`, NumPy `2.5.x`, scikit-learn `1.9.x` | Interpretable baseline models with reproducible held-out evaluation |

---

## 5. Map Provider & Speed-Test Authorization Decisions

1. **Map Tile Policy Compliance:** OpenStreetMap Foundation's public `tile.openstreetmap.org` servers prohibit bulk downloading and offline tile pre-fetching. Therefore, NetRadar uses **MapLibre GL JS / MapLibre Native** paired with an **authorized vector style or self-hosted/licensed PMTiles archive** (configured via `MAP_STYLE_URL` / `MAP_PMTILES_ARCHIVE_URL`). OSM attribution (`© OpenStreetMap contributors`) will be displayed wherever OSM-derived data is used.
2. **Speed Test Integrity:** Phase 5 will implement an **authorized self-hosted HTTP throughput & latency test endpoint** under `/api/v1/speedtest` (or a documented, explicitly licensed endpoint configured in `.env`), avoiding unauthorized scraping/abuse of consumer speed-test portals.
3. **Cell Aggregation Instead of Fake Coverage Polygons:** Map layers render discrete **geographical grid cells** (e.g., 500m configurable grid) showing observed statistics, sample count, and confidence — never smooth interpolated radio coverage boundaries.
