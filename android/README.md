# NetRadar Android Application (Phase 7 Skeleton)

> **Status:** Phase 1 Skeleton — Native Android app implementation begins in **Phase 7** and **Phase 8**.

## Confirmed Technology Baseline
- **Language:** Kotlin (`2.4.x`)
- **UI Toolkit:** Jetpack Compose (Compose BOM `2026.11.01`, Material 3)
- **Build System:** Android Gradle Plugin (`9.x`) + Gradle `9.x`
- **Local Persistence:** Room (`2.8.5` with KSP) for measurements, saved areas, and pending sync queue
- **Background Synchronization:** WorkManager (`2.12.0`) with exponential backoff and network constraints
- **Networking:** Ktor Client (`3.6.2`) or Retrofit (`3.0.0`) over HTTPS
- **Maps:** MapLibre Native Android SDK (configured with compliant vector/PMTiles offline packages)
- **Telephony & Location:** Standard Android `TelephonyManager` / `SubscriptionManager` + Location APIs (permission-gated)

## Scope & Honest Limitations
- A single-SIM device measures only the active network it is connected to; cross-operator comparison relies on aggregated server data from multiple contributors.
- Speed tests require active connectivity; offline mode displays cached data and queues permitted local signal/location observations.
- Android OS versions restrict background telephony access; unavailable or restricted signal fields are recorded as `null`/unavailable rather than fabricated.
