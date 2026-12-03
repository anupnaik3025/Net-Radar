# NetRadar REST API Specification (v1 Baseline)

> **Phase:** 1 (Endpoint Contract Specification)  
> **Base Path:** `/api/v1`  
> **Documentation:** FastAPI OpenAPI (`/docs`, `/redoc`) — implemented in Phase 2+

---

## 1. Conventions & Error Envelope

- **Content-Type:** `application/json` (UTF-8)
- **Timestamps:** ISO-8601 UTC (`YYYY-MM-DDTHH:MM:SSZ`)
- **Pagination:** `limit` (default `50`, max `200`) and `offset` (default `0`)
- **Supported Operators:** `JIO`, `AIRTEL`, `VI`, `BSNL`, `OTHER`
- **Supported Network Types:** `2G`, `3G`, `4G`, `5G`, `WIFI`, `UNKNOWN`

### Standard Error Response
```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Human-readable explanation",
    "details": [
      {
        "field": "latitude",
        "issue": "Must be between -90.0 and 90.0"
      }
    ],
    "request_id": "req_01J..."
  }
}
```

---

## 2. Endpoint Summary

| Method | Endpoint | Purpose | Phase |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/health` | Service & PostGIS database liveness check | Phase 2 |
| `POST` | `/api/v1/measurements` | Submit single validated measurement | Phase 2 / 5 |
| `POST` | `/api/v1/measurements/bulk` | Idempotent offline batch sync | Phase 2 / 8 |
| `GET` | `/api/v1/measurements` | Query filtered measurements (authorized/scoped) | Phase 2 / 5 |
| `GET` | `/api/v1/areas` | Aggregated spatial grid summaries for map | Phase 4 |
| `GET` | `/api/v1/areas/{area_id}` | Detailed statistics for one spatial cell | Phase 4 |
| `GET` | `/api/v1/areas/{area_id}/operators` | Side-by-side Jio/Airtel/Vi/BSNL comparison | Phase 6 |
| `GET` | `/api/v1/nearby` | Discover nearby areas with better measured speed/latency | Phase 6 |
| `GET` | `/api/v1/analytics/history` | Time-series & distribution analytics | Phase 9 |
| `POST` | `/api/v1/reports` | Submit user network issue report (labelled user report) | Phase 5 / 6 |
| `GET` | `/api/v1/sync/status` | Inspect sync record status by `client_id` list | Phase 8 |
| `GET` | `/api/v1/predictions` | Retrieve clearly labelled AI predictions (if model active) | Phase 10 |

---

## 3. Core Endpoint Contracts

### 3.1 `POST /api/v1/measurements`
Submits one measurement. Uses `client_measurement_id` (UUID v4) for idempotency.

**Validation Rules:**
- `download_mbps`, `upload_mbps`, `ping_ms`, `jitter_ms` must be finite non-negative numbers within configured physical bounds (or `null` when `test_status` is `failed`, `incomplete`, or `signal_only`).
- `latitude` in `[-90, 90]`, `longitude` in `[-180, 180]`, both required together if location is provided.
- `measured_at` cannot be more than a small clock-skew tolerance (e.g., 5 minutes) in the future.
- `test_status = "failed"` or `"incomplete"` is stored for diagnostics/audit, **never** converted into zero-speed success metrics for area averages.

### 3.2 `POST /api/v1/measurements/bulk`
Accepts up to `100` queued records from offline storage. Returns per-item outcome so the client removes only `accepted`, `duplicate_ignored`, or `rejected` (permanent validation error) items from the retry queue:

```json
{
  "results": [
    {
      "client_measurement_id": "550e8400-e29b-41d4-a716-446655440000",
      "status": "accepted",
      "server_id": "9a1f...",
      "error_code": null
    },
    {
      "client_measurement_id": "550e8400-e29b-41d4-a716-446655440001",
      "status": "duplicate_ignored",
      "server_id": "7c2d...",
      "error_code": null
    }
  ]
}
```

### 3.3 `GET /api/v1/areas`
**Query Parameters:** `bbox` (`min_lon,min_lat,max_lon,max_lat`), `operator`, `network_type`, `start_date`, `end_date`, `min_confidence`.
- Returns aggregated grid cells with `performance_category`, `confidence_category`, `measurement_count`, `median_download_mbps`, `median_upload_mbps`, `median_ping_ms`, `last_measured_at`, and `source_badge: "measured"`.
- Cells below `MIN_SAMPLES_FOR_AREA_DISPLAY` return `performance_category: "insufficient_data"` and suppress granular speed metrics for privacy and statistical honesty.

### 3.4 `GET /api/v1/areas/{area_id}/operators`
Compares `JIO`, `AIRTEL`, `VI`, and `BSNL` in the selected area.
- Every operator entry is always returned; any operator lacking sufficient eligible samples returns `status: "insufficient_data"` rather than being inferred as weak or absent.

### 3.5 `GET /api/v1/nearby`
**Query Parameters:** `lat`, `lon`, `radius_km` (configurable, bounded), `operator` (optional), `min_confidence`.
- Returns nearby areas sorted by measured median download/latency and confidence, including distance from query point, sample count, and last measurement timestamp.
- If no area in the radius meets sample thresholds, returns an empty list with explicit `insufficient_nearby_data: true` metadata.

### 3.6 `GET /api/v1/predictions` (Phase 10)
Returns `[]` (or `503` / `model_ready: false` status) until an evaluated Phase 10 model is trained on real data. Every returned record MUST carry:
- `result_type: "ai_prediction"`
- `generated_at`
- `uncertainty_score` & `confidence_label`
- `model_version` & `evaluation_reference`
