# NetRadar Database Design

> **Phase:** 1 (Schema & Spatial Indexing Specification)  
> **Engine:** PostgreSQL `17` + PostGIS `3.6` (`SRID 4326` / WGS84)  
> **Migration Tool:** Alembic `1.20.x` (initialized in Phase 2)

---

## 1. Entity-Relationship Overview

```mermaid
erDiagram
    users ||--o{ measurements : submits
    users ||--o{ issue_reports : files
    areas ||--o{ area_operator_statistics : summarizes
    areas ||--o{ predictions : forecasts

    users {
        uuid id PK
        varchar display_name
        varchar auth_identifier UK
        boolean consent_location
        boolean consent_crowd_upload
        boolean contribution_paused
        timestamptz created_at
        timestamptz deleted_at
    }

    measurements {
        uuid id PK
        uuid client_measurement_id UK
        uuid user_id FK
        varchar operator
        varchar network_type
        numeric download_mbps
        numeric upload_mbps
        numeric ping_ms
        numeric jitter_ms
        integer signal_value
        varchar signal_unit
        geometry location_point
        numeric location_accuracy_m
        timestamptz measured_at
        timestamptz received_at
        varchar test_server
        varchar test_status
        varchar source_type
        boolean is_outlier_flagged
        jsonb device_metadata
    }

    areas {
        uuid id PK
        varchar area_key UK
        geometry geometry
        varchar display_name
        integer grid_precision_m
        timestamptz created_at
    }

    area_operator_statistics {
        uuid id PK
        uuid area_id FK
        varchar operator
        varchar network_type
        integer measurement_count
        numeric median_download_mbps
        numeric median_upload_mbps
        numeric median_ping_ms
        numeric median_jitter_ms
        varchar performance_category
        varchar confidence_category
        varchar aggregation_method
        timestamptz calculated_at
        timestamptz date_window_start
        timestamptz date_window_end
    }

    issue_reports {
        uuid id PK
        uuid user_id FK
        varchar operator
        geometry approximate_location
        varchar area_key
        varchar category
        text description
        timestamptz created_at
        varchar status
    }

    predictions {
        uuid id PK
        uuid area_id FK
        varchar operator
        varchar predicted_metric
        numeric predicted_value
        varchar model_version
        timestamptz generated_at
        numeric uncertainty_score
        varchar confidence_label
        varchar evaluation_reference
    }

    sync_records {
        uuid id PK
        uuid client_id
        varchar record_type
        varchar status
        timestamptz received_at
        varchar error_code
    }
```

---

## 2. Table Specifications & Constraints

### 2.1 `users`
Supports optional accounts and anonymous/guest contributions while preserving explicit privacy & consent flags.

| Column | Type | Constraints / Notes |
| :--- | :--- | :--- |
| `id` | `UUID` | Primary key |
| `display_name` | `VARCHAR(80)` | Optional user label |
| `auth_identifier` | `VARCHAR(255)` | Unique nullable identifier (email or token subject) |
| `consent_location` | `BOOLEAN` | Default `false`; explicit opt-in required |
| `consent_crowd_upload` | `BOOLEAN` | Default `false`; required before uploading crowd data |
| `contribution_paused` | `BOOLEAN` | Default `false`; user pause toggle |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` |
| `deleted_at` | `TIMESTAMPTZ` | Nullable soft-deletion timestamp supporting erasure workflows |

### 2.2 `measurements`
Stores raw individual observations and speed-test records. **Raw records are never overwritten by derived aggregates.**

| Column | Type | Constraints / Notes |
| :--- | :--- | :--- |
| `id` | `UUID` | Server primary key |
| `client_measurement_id` | `UUID` | `UNIQUE NOT NULL` — idempotency key preventing duplicate offline sync inserts |
| `user_id` | `UUID` | Nullable `FK -> users.id` (`ON DELETE SET NULL` or user erasure policy) |
| `operator` | `VARCHAR(16)` | Check constraint: `('JIO', 'AIRTEL', 'VI', 'BSNL', 'OTHER')` |
| `network_type` | `VARCHAR(16)` | Check constraint: `('2G', '3G', '4G', '5G', 'WIFI', 'UNKNOWN')` |
| `download_mbps` | `NUMERIC(8,3)` | Nullable (e.g., signal-only offline capture or failed speed test); `>= 0` |
| `upload_mbps` | `NUMERIC(8,3)` | Nullable; `>= 0` |
| `ping_ms` | `NUMERIC(8,2)` | Nullable; `>= 0` |
| `jitter_ms` | `NUMERIC(8,2)` | Nullable; `>= 0` |
| `signal_value` | `INTEGER` | Nullable (e.g., RSRP/RSSI in dBm when Android API exposes it) |
| `signal_unit` | `VARCHAR(16)` | Nullable (e.g., `'dBm'`, `'asu'`) |
| `location_point` | `GEOMETRY(Point, 4326)` | Nullable; spatial point stored with GIST index |
| `location_accuracy_m` | `NUMERIC(8,2)` | Nullable; `>= 0` |
| `measured_at` | `TIMESTAMPTZ` | `NOT NULL`; validated not unreasonably in the future |
| `received_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` |
| `test_server` | `VARCHAR(255)` | Nullable for signal-only observations |
| `test_status` | `VARCHAR(24)` | `('completed', 'failed', 'incomplete', 'signal_only')` |
| `source_type` | `VARCHAR(24)` | `('android_app', 'web_app', 'external_verified', 'synthetic_demo')` |
| `is_outlier_flagged` | `BOOLEAN` | Default `false`; flagged outliers excluded from clean aggregates until reviewed |
| `device_metadata` | `JSONB` | Minimal non-identifying metadata (app version, OS API level, platform) |

**Indexes:**
- `uq_measurements_client_measurement_id` (`UNIQUE (client_measurement_id)`)
- `idx_measurements_location_gist` (`GIST (location_point)`)
- `idx_measurements_operator_time` (`(operator, measured_at DESC)`)
- `idx_measurements_status_source` (`(test_status, source_type)`)

### 2.3 `areas`
Represents discrete geographical grid cells (e.g., 500m configurable square/hex grid cells) used to anonymize exact user paths and aggregate observations.

| Column | Type | Constraints / Notes |
| :--- | :--- | :--- |
| `id` | `UUID` | Primary key |
| `area_key` | `VARCHAR(64)` | `UNIQUE NOT NULL` deterministic cell identifier (e.g., quantized grid key) |
| `geometry` | `GEOMETRY(Polygon, 4326)` | `NOT NULL`, GIST-indexed cell boundary |
| `display_name` | `VARCHAR(160)` | Optional locality label |
| `grid_precision_m` | `INTEGER` | `NOT NULL DEFAULT 500` |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` |

### 2.4 `area_operator_statistics`
Materialized/computed summaries per `(area_id, operator, network_type, window)`. Always derived exclusively from eligible `completed` measurements (never from `failed`, `incomplete`, or `synthetic_demo`).

| Column | Type | Constraints / Notes |
| :--- | :--- | :--- |
| `id` | `UUID` | Primary key |
| `area_id` | `UUID` | `NOT NULL FK -> areas.id` |
| `operator` | `VARCHAR(16)` | `NOT NULL` |
| `network_type` | `VARCHAR(16)` | Nullable (`NULL` represents all cellular generations combined) |
| `measurement_count` | `INTEGER` | `NOT NULL CHECK (measurement_count >= 0)` |
| `median_download_mbps` | `NUMERIC(8,3)` | Nullable when insufficient samples |
| `median_upload_mbps` | `NUMERIC(8,3)` | Nullable |
| `median_ping_ms` | `NUMERIC(8,2)` | Nullable |
| `median_jitter_ms` | `NUMERIC(8,2)` | Nullable |
| `performance_category` | `VARCHAR(24)` | `('strong', 'moderate', 'weak', 'insufficient_data')` |
| `confidence_category` | `VARCHAR(16)` | `('high', 'medium', 'low', 'insufficient')` |
| `aggregation_method` | `VARCHAR(64)` | e.g., `'median_iqr_filtered_v1'` |
| `calculated_at` | `TIMESTAMPTZ` | `NOT NULL` |
| `date_window_start` | `TIMESTAMPTZ` | `NOT NULL` |
| `date_window_end` | `TIMESTAMPTZ` | `NOT NULL` |

**Unique Constraint:** `(area_id, operator, COALESCE(network_type, 'ALL'), date_window_start, date_window_end)` (via functional unique index).

### 2.5 `issue_reports`
User-submitted problem reports. **Always clearly separated from verified measurements.**

| Column | Type | Constraints / Notes |
| :--- | :--- | :--- |
| `id` | `UUID` | Primary key |
| `user_id` | `UUID` | Nullable `FK -> users.id` |
| `operator` | `VARCHAR(16)` | `NOT NULL` |
| `approximate_location` | `GEOMETRY(Point, 4326)` | Quantized/cell-snapped approximate coordinates |
| `area_key` | `VARCHAR(64)` | Nullable cell key |
| `category` | `VARCHAR(32)` | `('no_signal', 'slow_speed', 'call_drop', 'high_latency', 'other')` |
| `description` | `TEXT` | Bounded length (e.g., max 1000 chars) |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` |
| `status` | `VARCHAR(24)` | `('submitted', 'reviewed', 'resolved', 'archived')` |

### 2.6 `predictions` (Phase 10 Only)
Stores model outputs strictly labelled as AI predictions with uncertainty and evaluation links.

| Column | Type | Constraints / Notes |
| :--- | :--- | :--- |
| `id` | `UUID` | Primary key |
| `area_id` | `UUID` | `NOT NULL FK -> areas.id` |
| `operator` | `VARCHAR(16)` | `NOT NULL` |
| `predicted_metric` | `VARCHAR(32)` | e.g., `'median_download_mbps'`, `'weak_probability'` |
| `predicted_value` | `NUMERIC(10,4)` | `NOT NULL` |
| `model_version` | `VARCHAR(64)` | `NOT NULL` |
| `generated_at` | `TIMESTAMPTZ` | `NOT NULL` |
| `uncertainty_score` | `NUMERIC(6,4)` | Prediction interval / standard error / probability entropy |
| `confidence_label` | `VARCHAR(16)` | `('high', 'medium', 'low')` |
| `evaluation_reference` | `VARCHAR(128)` | Link/ID to held-out evaluation report |

### 2.7 `sync_records`
Tracks server-side bulk synchronization batches and per-record rejection diagnostics.

| Column | Type | Constraints / Notes |
| :--- | :--- | :--- |
| `id` | `UUID` | Primary key |
| `client_id` | `UUID` | Client measurement/report ID |
| `record_type` | `VARCHAR(24)` | `('measurement', 'issue_report')` |
| `status` | `VARCHAR(24)` | `('accepted', 'duplicate_ignored', 'rejected')` |
| `received_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` |
| `error_code` | `VARCHAR(64)` | Nullable machine-readable rejection reason |

---

## 3. Privacy & Data Separation Rules

1. **Public Query Guardrail:** Public endpoints (`/api/v1/areas`, `/api/v1/areas/{area_id}`) return aggregated cell data only when `measurement_count >= MIN_SAMPLES_FOR_AREA_DISPLAY`. Raw coordinates from individual users are never exposed on public map views.
2. **Demo Data Isolation:** Any synthetic data created purely for UI development (`source_type = 'synthetic_demo'`) must never be mixed into real `area_operator_statistics` or ML training datasets.
