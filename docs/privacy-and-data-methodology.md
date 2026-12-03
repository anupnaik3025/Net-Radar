# NetRadar Privacy, Data Quality & Methodology

> **Phase:** 1 (Governance & Analytical Rules)

---

## 1. Evidence-First Principle

NetRadar **must never** fabricate speed-test metrics, GPS coordinates, radio coverage boundaries, operator rankings, or ML accuracy claims.

| Condition | Correct Behavior | Prohibited Behavior |
| :--- | :--- | :--- |
| Offline speed test triggered | Show clear message that internet is required; show saved history | Generating mock speeds or pretending offline test ran |
| Area has 0–2 measurements | Label **Insufficient data** | Labelling area a "dead zone" or "no coverage" |
| One operator lacks data in an area | Show **Insufficient data** for that operator | Ranking it last or assuming 0 Mbps |
| Android restricts signal APIs | Store `signal_value = null` and display `Unavailable on device/OS` | Synthesizing dBm numbers |
| ML prediction displayed (Phase 10) | Label **AI prediction** + timestamp + uncertainty | Displaying predictions alongside measured medians unlabelled |

---

## 2. Performance Category vs. Data Confidence

NetRadar separates **observed performance** from **evidence strength**:

### 2.1 Performance Category (Configurable Thresholds)
Thresholds live in backend configuration (`.env` / settings) and are presented as **project-defined indicators**, not official TRAI/operator ratings:
- **Strong measured performance:** Sufficient valid samples with high median download and responsive median latency.
- **Moderate measured performance:** Sufficient valid samples falling between strong and weak thresholds.
- **Weak measured performance:** Requires **repeated observations** (`measurement_count >= MIN_SAMPLES_FOR_WEAK_CLASSIFICATION`) over the selected window before labelling an area weak.
- **Insufficient data:** Sample count below minimum display threshold.

### 2.2 Data Confidence Score
Evaluated independently from speed using:
1. **Sample count (`measurement_count`)**
2. **Measurement recency** (age since `last_measured_at`)
3. **Location accuracy** (`location_accuracy_m` distribution)
4. **Source reliability** (verified active speed test vs. passive signal observation)
5. **Observation consistency** (interquartile range / dispersion)
6. **Geographic spread** across the cell

An area can therefore show **Weak performance + High confidence** (many consistent recent weak tests) or **Fast observed speed + Low confidence** (a single recent test).

---

## 3. Data Validation & Outlier Pipeline

1. **Ingress Validation:** Reject non-finite values (`NaN`, `Inf`), negative speeds/latencies, impossible coordinates, and unreasonably future timestamps.
2. **Failed / Incomplete Tests:** Stored with `test_status = 'failed'` or `'incomplete'` for diagnostic visibility, never averaged into successful throughput medians.
3. **Outlier Flagging:** Implausible spikes relative to physical link characteristics are flagged (`is_outlier_flagged = true`) for inspection rather than silently dropped or allowed to distort averages. Using **medians** further protects area stats against extreme points.
4. **Idempotency:** Duplicate submissions with the same `client_measurement_id` return success without double-counting observations.

---

## 4. Privacy & Consent Architecture

- **Explicit Opt-In:** Users must grant explicit consent before location collection or crowd upload (`consent_location`, `consent_crowd_upload`).
- **Read-Only Browsing:** Users can browse the map, compare operators, and view area statistics without submitting measurements.
- **Data Minimization:** Never access contacts, SMS, call logs, IMEI/IMSI, or unrelated device identifiers. Store only minimal platform/OS/app version metadata.
- **Spatial & Sample Anonymization:** Public map views aggregate observations into coarse spatial grid cells (default `500m`) and enforce minimum sample thresholds (`MIN_SAMPLES_FOR_AREA_DISPLAY`) so individual travel paths are not exposed.
- **Pause & Deletion Controls:** Users can pause contributions anytime and request deletion/dissociation of submitted account measurements.

---

## 5. Known Product Limitations (Communicated in UI & Docs)

1. A single-SIM Android phone only measures its active connected operator; multi-operator comparison requires crowd contributions across Jio, Airtel, Vi, and BSNL.
2. GPS fixes can succeed offline depending on hardware/environment, with varying horizontal accuracy (`location_accuracy_m`), and GPS coordinates do not prove indoor vs. outdoor coverage.
3. Android restricts background telephony reads and signal details differently across API levels and OEMs.
4. Offline maps require pre-downloaded/cached map archives compliant with OpenStreetMap / tile provider terms.
5. Crowd-sourced measurements contain natural sampling bias (device class, time of day, location density, and test server distance).
