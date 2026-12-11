# NetRadar Android Application (`com.netradar.app`)

NetRadar for Android packages the interactive 3D Signal Atlas (`3D Modern`, `OSM All Details`, `Satellite`), SIM Color Zones, click-anywhere place/institution inspector, Speed Test, and Community Signal Reports inside a native Capacitor Android project with direct hardware telephony & GPS integration.

## Native Android Capabilities
- **Live SIM & Cellular Signal Bridge (`NetRadarTelephonyPlugin.java`)**: Reads the active SIM carrier name (`Jio`, `Airtel`, `Vi`, `BSNL`, or global carrier), active band (`5G NR`, `4G LTE`, `3G`, `2G`, `WIFI`), and real cellular `dBm` signal strength (Android 10+ `CellSignalStrengthNr` / `CellSignalStrengthLte`) with explicit runtime permissions. Unavailable or restricted telemetry is reported honestly as `null`.
- **Native GPS Location**: Uses `@capacitor/geolocation` with fine/coarse Android permissions.
- **Native Shell Polish**: Syncs Light/Dark system status bar styling (`@capacitor/status-bar`) and Android hardware back navigation (`@capacitor/app`).
- **Dynamic Server Selector**: Tap the top **API** pill inside the Android app to point to an Android emulator host (`http://10.0.2.2:8000/api/v1`), a laptop LAN server (`http://192.168.x.x:8000/api/v1`), or a hosted HTTPS API.

## Build & Run

### 1. Sync Web Bundle into Android
```powershell
cd c:\Users\hp\Pictures\Net-Radar\web
npm install
npm run android:sync
```

### 2. Run in Android Studio / Emulator or Build APK
1. Open `c:\Users\hp\Pictures\Net-Radar\android` in **Android Studio**.
2. Let Gradle sync (`Gradle 9.8.2`, Android Gradle Plugin `9.4.1`, Compile SDK `37`, Min SDK `26`).
3. Start the NetRadar backend with LAN access:
   ```powershell
   cd c:\Users\hp\Pictures\Net-Radar\backend
   .\.venv\Scripts\uvicorn.exe app.main:app --host 0.0.0.0 --port 8000
   ```
4. Click **Run** to launch on an emulator (`10.0.2.2:8000/api/v1`) or physical phone, OR build a debug APK via **Build > Build Bundle(s) / APK(s) > Build APK(s)** (or `./gradlew assembleDebug` when JDK 21 and Android SDK 37 are installed).

### 3. Automated GitHub Actions APK Build
Pushes to `main` touching `web/` or `android/` trigger `.github/workflows/android-apk.yml`, which compiles and uploads **`NetRadar-debug-apk`** (`app-debug.apk`) as a downloadable workflow artifact.
