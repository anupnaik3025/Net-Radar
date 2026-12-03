# NetRadar — Computer Science Engineering Project Report (Phase 1 Baseline)

> **Status:** Living Document — Phase 1 covers problem definition, architecture, schema design, and methodology. Empirical results, screenshots, and ML evaluation sections will be populated only as Phases 2–12 are built and tested.

---

## 1. Title & Tagline
**NetRadar** — *Smart Network Intelligence, Offline Coverage Mapping & Performance Analysis Platform*  
**Tagline:** *Find the Strongest Network. Discover the Fastest Connection.*

## 2. Abstract
Mobile subscribers in India frequently encounter uneven cellular quality across campuses, transit routes, workplaces, and residential areas. Single-shot speed-test tools provide isolated snapshots without geographical aggregation, multi-operator comparison, historical context, or offline usability. NetRadar addresses these gaps through an evidence-based, offline-first platform combining a React/TypeScript Progressive Web App, a native Kotlin/Jetpack Compose Android application, a FastAPI/PostgreSQL+PostGIS spatial backend, and an optional, strictly gated machine-learning evaluation module.

## 3. Problem Statement & Objectives
- Aggregate consent-based observations across **Jio, Airtel, Vi, and BSNL** into anonymized spatial grid cells.
- Measure and record download speed, upload speed, ping, jitter, network technology (`2G`/`3G`/`4G`/`5G`), available signal metrics, timestamp, and GPS accuracy.
- Separate **Performance Category** (`Strong`, `Moderate`, `Weak`, `Insufficient data`) from **Data Confidence** (`High`, `Medium`, `Low`).
- Enable offline viewing of saved maps/statistics and idempotent queue-based synchronization when connectivity resumes.
- Communicate device, OS, and statistical limitations honestly without fabricating coverage or performance claims.

## 4. Methodology & System Architecture
Detailed technical design is documented in:
- [Architecture Specification](./architecture.md)
- [Database Design](./database-design.md)
- [API Specification](./api-specification.md)
- [Privacy & Data Methodology](./privacy-and-data-methodology.md)

## 5. Implementation Progress & Verification *(Populated Incrementally)*
- **Phases 1–6 (Completed):** Repository skeleton, architecture/DB/API/privacy docs, FastAPI backend (`10` passing `pytest` tests, Alembic `0001_initial_schema` migration, SQLite local fallback + PostGIS primary support), and React/TypeScript/MapLibre/Recharts/IndexedDB web application (`typecheck`, Vitest, and Vite production build verified).
- **Phases 7–12 (Planned Next):** Native Android Kotlin/Compose/Room app, offline PMTiles map bundles, expanded historical reporting, gated ML baseline, full security/QA checklist, and portfolio release artifacts.
