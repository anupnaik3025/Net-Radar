import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router";
import { LocationSearchInput } from "../components/LocationSearchInput";
import { OPERATOR_THEME, OperatorBadge, SignalBars } from "../components/StatusBadge";
import { useNetRadar } from "../hooks/useNetRadar";
import { lookupAreaByCoordinate } from "../services/apiClient";
import { requestSafeCurrentPosition } from "../services/geolocation";
import {
  isAndroidNativeApp,
  readLiveAndroidCellularTelemetry,
  type AndroidCellularSnapshot,
} from "../services/nativeAndroidBridge";
import { describeLatency, describeSpeedForPeople } from "../services/networkInsights";
import { runAuthorizedSpeedTest, type SpeedTestProgress } from "../services/speedTestRunner";
import type { MeasurementCreatePayload, NetworkType, Operator } from "../types/netradar";

const SIM_OPTIONS: Array<{ value: Operator; title: string; subtitle: string }> = [
  { value: "JIO", title: "Jio", subtitle: "True 5G / 4G" },
  { value: "AIRTEL", title: "Airtel", subtitle: "5G Plus / 4G" },
  { value: "VI", title: "Vi", subtitle: "Vodafone Idea" },
  { value: "BSNL", title: "BSNL", subtitle: "4G / 3G" },
  { value: "OTHER", title: "Global / Wi-Fi", subtitle: "Broadband or Intl SIM" },
];

const BAND_OPTIONS: Array<{ value: NetworkType; label: string }> = [
  { value: "5G", label: "5G" },
  { value: "4G", label: "4G LTE" },
  { value: "3G", label: "3G" },
  { value: "WIFI", label: "Wi-Fi" },
];

const INITIAL_PROGRESS: SpeedTestProgress = {
  phase: "idle",
  percent: 0,
  pingMs: null,
  jitterMs: null,
  downloadMbps: null,
  uploadMbps: null,
  durationMs: 0,
  errorMessage: null,
};

function generateMeasurementId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `nr-${Date.now()}-${Math.random().toString(16).slice(2, 10)}`;
}

export function SpeedTestPage() {
  const { preferences, localRecords, isOnline, updatePreferences, enqueueOrSubmitMeasurement } =
    useNetRadar();

  const [operator, setOperator] = useState<Operator>(preferences.preferredOperator || "JIO");
  const [networkType, setNetworkType] = useState<NetworkType>("5G");
  const [selectedSpotName, setSelectedSpotName] = useState<string>("");
  const [selectedSpotType, setSelectedSpotType] = useState<string | null>(null);
  const [spotCoords, setSpotCoords] = useState<{ lat: number; lon: number; accuracyM?: number } | null>(
    null
  );
  const [manualLat, setManualLat] = useState("");
  const [manualLon, setManualLon] = useState("");
  const [showAdvancedCoords, setShowAdvancedCoords] = useState(false);

  const [locatingGps, setLocatingGps] = useState(false);
  const [spotNotice, setSpotNotice] = useState<string | null>(null);
  const [progress, setProgress] = useState<SpeedTestProgress>(INITIAL_PROGRESS);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [androidTelemetry, setAndroidTelemetry] = useState<AndroidCellularSnapshot | null>(null);
  const nativeAndroid = isAndroidNativeApp();
  const abortRef = useRef<AbortController | null>(null);

  const refreshAndroidTelemetry = useCallback(async () => {
    if (!nativeAndroid) return;
    const snap = await readLiveAndroidCellularTelemetry();
    if (!snap) return;
    setAndroidTelemetry(snap);
    if (snap.mappedOperator) {
      setOperator(snap.mappedOperator);
    }
    if (snap.networkType && snap.networkType !== "UNKNOWN") {
      setNetworkType(snap.networkType);
    }
  }, [nativeAndroid]);

  useEffect(() => {
    void refreshAndroidTelemetry();
  }, [refreshAndroidTelemetry]);

  const running =
    progress.phase === "ping" || progress.phase === "download" || progress.phase === "upload";

  const handleOperatorPick = (nextOp: Operator) => {
    setOperator(nextOp);
    void updatePreferences({ preferredOperator: nextOp });
  };

  const handleAutoDetectSpot = async () => {
    setLocatingGps(true);
    setSpotNotice(null);
    setErrorMsg(null);
    try {
      const fix = await requestSafeCurrentPosition(4500);
      setSpotCoords({ lat: fix.lat, lon: fix.lon, accuracyM: fix.accuracyM });
      setManualLat(fix.lat.toFixed(5));
      setManualLon(fix.lon.toFixed(5));

      let label = `Your Current Spot (±${fix.accuracyM} m)`;
      try {
        const lookup = await lookupAreaByCoordinate({ lat: fix.lat, lon: fix.lon, radius_km: 15 });
        if (lookup.resolved_place_name) {
          label = lookup.resolved_place_name;
        } else if (lookup.area?.display_name) {
          label = lookup.area.display_name;
        }
      } catch {
        // Keep clean GPS label if reverse lookup fails offline
      }

      setSelectedSpotName(label);
      setSelectedSpotType("Present GPS");
      if (!preferences.consentLocation) {
        void updatePreferences({ consentLocation: true });
      }
      setSpotNotice(`Detected location: ${label}`);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Could not access GPS. Search your village, street, or area below instead."
      );
    } finally {
      setLocatingGps(false);
    }
  };

  const handleStartTest = async () => {
    setErrorMsg(null);
    setSaveMessage(null);

    if (!isOnline) {
      setErrorMsg("Internet connection is required to run an active speed test.");
      return;
    }

    let lat: number | null = spotCoords?.lat ?? null;
    let lon: number | null = spotCoords?.lon ?? null;
    if (showAdvancedCoords && manualLat.trim() && manualLon.trim()) {
      const parsedLat = Number(manualLat);
      const parsedLon = Number(manualLon);
      if (
        !Number.isFinite(parsedLat) ||
        !Number.isFinite(parsedLon) ||
        parsedLat < -90 ||
        parsedLat > 90 ||
        parsedLon < -180 ||
        parsedLon > 180
      ) {
        setErrorMsg("Manual coordinates must be valid degrees (Lat -90..90, Lon -180..180).");
        return;
      }
      lat = parsedLat;
      lon = parsedLon;
    }

    if (preferences.consentLocation && (lat === null || lon === null)) {
      setErrorMsg("Please search and pick your area/village (or tap Auto-Detect My Spot) first.");
      return;
    }

    const controller = new AbortController();
    abortRef.current = controller;

    setProgress({ ...INITIAL_PROGRESS, phase: "ping", percent: 5 });
    const outcome = await runAuthorizedSpeedTest((next) => setProgress(next), controller.signal);

    const liveSignalSnap = nativeAndroid ? await readLiveAndroidCellularTelemetry() : null;
    if (liveSignalSnap) {
      setAndroidTelemetry(liveSignalSnap);
    }

    const payload: MeasurementCreatePayload = {
      client_measurement_id: generateMeasurementId(),
      operator,
      network_type: networkType,
      download_mbps: outcome.downloadMbps,
      upload_mbps: outcome.uploadMbps,
      ping_ms: outcome.pingMs,
      jitter_ms: outcome.jitterMs,
      test_duration_ms: outcome.durationMs,
      signal_value: liveSignalSnap?.signalDbm ?? null,
      signal_unit: liveSignalSnap?.signalDbm !== null && liveSignalSnap?.signalDbm !== undefined ? "dBm" : null,
      latitude: preferences.consentLocation ? lat : null,
      longitude: preferences.consentLocation ? lon : null,
      location_accuracy_m: preferences.consentLocation ? (spotCoords?.accuracyM ?? 50) : null,
      measured_at: new Date().toISOString(),
      test_server: outcome.serverEndpoint,
      test_status: outcome.status,
      source_type: nativeAndroid ? "android_app" : "web_app",
      failure_reason: outcome.failureReason,
      consent_granted: preferences.consentLocation,
      device_metadata: {
        userAgent: typeof navigator !== "undefined" ? navigator.userAgent : "unknown",
        platform: nativeAndroid ? "android_native" : "web",
        carrierName: liveSignalSnap?.carrierName || undefined,
        spotName: selectedSpotName || undefined,
      },
    };

    const record = await enqueueOrSubmitMeasurement(payload);
    if (outcome.status === "completed") {
      setSaveMessage(
        record.sync_status === "synced"
          ? "Speed test finished & added to the live community atlas ✓"
          : "Speed test saved in your browser history (will sync automatically when online)."
      );
    } else {
      setErrorMsg(outcome.failureReason ?? "Test ended before completion.");
    }
  };

  const completedInsight = useMemo(() => {
    if (progress.phase !== "completed") return null;
    return describeSpeedForPeople(progress.downloadMbps);
  }, [progress.downloadMbps, progress.phase]);

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
        <div>
          <span className="text-[11px] font-bold uppercase tracking-wider text-sky-600 dark:text-sky-400">
            Live Mobile &amp; Wi-Fi Benchmark
          </span>
          <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white mt-0.5">
            Active SIM &amp; Location Speed Test
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-300 mt-1">
            Pick your SIM, search your village or neighborhood spot, and measure real internet speed.
          </p>
        </div>
        <Link
          to="/map"
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition self-start"
        >
          View Network Map &rarr;
        </Link>
      </div>

      {nativeAndroid && (
        <div className="rounded-2xl border border-sky-200 dark:border-sky-800/80 bg-sky-50/80 dark:bg-sky-950/40 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="text-[11px] font-bold uppercase tracking-wider text-sky-700 dark:text-sky-300">
              Android Live SIM &amp; Cellular Sensor
            </div>
            <div className="text-xs font-semibold text-slate-800 dark:text-slate-100 flex flex-wrap items-center gap-2">
              <span>
                Carrier: <strong>{androidTelemetry?.carrierName || operator}</strong>
              </span>
              <span>·</span>
              <span>
                Band: <strong>{androidTelemetry?.networkType || networkType}</strong>
              </span>
              {androidTelemetry?.signalDbm !== null && androidTelemetry?.signalDbm !== undefined && (
                <>
                  <span>·</span>
                  <SignalBars signalDbm={androidTelemetry.signalDbm} />
                </>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={() => void refreshAndroidTelemetry()}
            className="rounded-xl bg-sky-600 hover:bg-sky-700 px-3 py-1.5 text-xs font-bold text-white cursor-pointer self-start sm:self-auto"
          >
            Refresh SIM Signal
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Step 1: Easy SIM + Spot Setup */}
        <section className="lg:col-span-6 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm space-y-5">
          {/* Active SIM Cards */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                1. Which SIM or network are you testing?
              </h2>
              <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                Active: {OPERATOR_THEME[operator].label}
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {SIM_OPTIONS.map((item) => {
                const selected = operator === item.value;
                const theme = OPERATOR_THEME[item.value];
                return (
                  <button
                    key={item.value}
                    type="button"
                    onClick={() => handleOperatorPick(item.value)}
                    disabled={running}
                    className={`rounded-xl border p-2.5 text-left transition cursor-pointer disabled:opacity-60 ${
                      selected
                        ? "border-sky-500 ring-2 ring-sky-500/20 bg-sky-50/70 dark:bg-sky-950/50"
                        : "border-slate-200 dark:border-slate-700/90 bg-slate-50/70 dark:bg-slate-800/50 hover:border-slate-300 dark:hover:border-slate-600"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-xs font-extrabold text-slate-900 dark:text-white">
                        {item.title}
                      </span>
                      <span
                        className="h-2.5 w-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: theme.hex }}
                        aria-hidden="true"
                      />
                    </div>
                    <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">
                      {item.subtitle}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Network Generation Pills */}
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-white mb-2">
              2. Connection Band
            </h2>
            <div className="flex flex-wrap gap-2">
              {BAND_OPTIONS.map((band) => {
                const active = networkType === band.value;
                return (
                  <button
                    key={band.value}
                    type="button"
                    disabled={running}
                    onClick={() => setNetworkType(band.value)}
                    className={`rounded-full border px-3.5 py-1.5 text-xs font-bold transition cursor-pointer disabled:opacity-60 ${
                      active
                        ? "border-sky-600 bg-sky-600 text-white shadow-2xs"
                        : "border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700"
                    }`}
                  >
                    {band.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Easy Google-Maps-Style Spot & GPS Picker */}
          <div className="space-y-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                3. Pick Your Spot or Village
              </h2>
              <button
                type="button"
                onClick={() => void handleAutoDetectSpot()}
                disabled={locatingGps || running}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-sky-600 hover:bg-sky-700 px-3 py-1.5 text-xs font-bold text-white transition cursor-pointer disabled:opacity-60"
              >
                <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2.2">
                  <circle cx="12" cy="12" r="3" />
                  <path d="M12 2v3m0 14v3M2 12h3m14 0h3" strokeLinecap="round" />
                </svg>
                <span>{locatingGps ? "Finding GPS..." : "Auto-Detect My Spot"}</span>
              </button>
            </div>

            <LocationSearchInput
              placeholder="Search your village, road, building, mall, or area..."
              bias={spotCoords ? { lat: spotCoords.lat, lon: spotCoords.lon } : undefined}
              onUseMyLocation={() => void handleAutoDetectSpot()}
              onSelectLocation={(loc) => {
                setSpotCoords({ lat: loc.latitude, lon: loc.longitude, accuracyM: 50 });
                setManualLat(loc.latitude.toFixed(5));
                setManualLon(loc.longitude.toFixed(5));
                setSelectedSpotName(loc.display_name);
                setSelectedSpotType(loc.place_type ?? "Picked Place");
                setSpotNotice(null);
                setErrorMsg(null);
                if (!preferences.consentLocation) {
                  void updatePreferences({ consentLocation: true });
                }
              }}
            />

            {selectedSpotName ? (
              <div className="rounded-xl border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/80 dark:bg-emerald-950/40 px-3.5 py-2.5 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
                    Selected Testing Spot {selectedSpotType ? `· ${selectedSpotType}` : ""}
                  </div>
                  <div className="text-xs font-bold text-slate-900 dark:text-white truncate mt-0.5">
                    {selectedSpotName}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedSpotName("");
                    setSelectedSpotType(null);
                    setSpotCoords(null);
                    setManualLat("");
                    setManualLon("");
                  }}
                  className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 hover:underline shrink-0 cursor-pointer"
                >
                  Clear
                </button>
              </div>
            ) : (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Type your village, apartment, tech park, or street above to tag this test on the map.
              </p>
            )}

            {spotNotice && !selectedSpotName && (
              <p className="text-xs text-sky-700 dark:text-sky-300">{spotNotice}</p>
            )}

            <div>
              <button
                type="button"
                onClick={() => setShowAdvancedCoords((prev) => !prev)}
                className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 hover:text-sky-600 dark:hover:text-sky-400 cursor-pointer"
              >
                {showAdvancedCoords
                  ? "Hide exact GPS coordinates"
                  : "Enter exact GPS coordinates manually (optional)"}
              </button>
              {showAdvancedCoords && (
                <div className="mt-2 grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={manualLat}
                    onChange={(e) => setManualLat(e.target.value)}
                    placeholder="Latitude (e.g. 12.9716)"
                    className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                  />
                  <input
                    type="text"
                    value={manualLon}
                    onChange={(e) => setManualLon(e.target.value)}
                    placeholder="Longitude (e.g. 77.5946)"
                    className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                  />
                </div>
              )}
            </div>
          </div>

          {/* Simple Privacy Controls */}
          <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
            <label className="flex items-start gap-2.5 cursor-pointer text-slate-700 dark:text-slate-200">
              <input
                type="checkbox"
                checked={preferences.consentLocation}
                onChange={(e) => void updatePreferences({ consentLocation: e.target.checked })}
                className="mt-0.5 rounded border-slate-300 text-sky-600"
              />
              <span>
                Include approximate area (rounded to 500m grid for privacy) so others can see how{" "}
                <strong>{OPERATOR_THEME[operator].label}</strong> performs here.
              </span>
            </label>
            <label className="flex items-start gap-2.5 cursor-pointer text-slate-700 dark:text-slate-200">
              <input
                type="checkbox"
                checked={preferences.consentCrowdUpload}
                onChange={(e) => void updatePreferences({ consentCrowdUpload: e.target.checked })}
                className="mt-0.5 rounded border-slate-300 text-sky-600"
              />
              <span>Share anonymous test result with the public NetRadar coverage atlas.</span>
            </label>
          </div>
        </section>

        {/* Step 2: Live Runner & Consumer Verdict */}
        <section className="lg:col-span-6 space-y-4">
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Speed Meter
                </span>
                <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
                  {running
                    ? `Testing ${progress.phase.toUpperCase()}...`
                    : progress.phase === "completed"
                      ? "Test Complete"
                      : "Ready to Measure Real Speed"}
                </h2>
              </div>
              <OperatorBadge operator={operator} />
            </div>

            {/* Progress Bar */}
            <div className="space-y-1.5">
              <div className="h-2.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-sky-500 to-emerald-500 transition-all duration-200"
                  style={{ width: `${progress.percent}%` }}
                />
              </div>
              <div className="flex justify-between text-[11px] font-medium text-slate-500 dark:text-slate-400">
                <span>
                  {progress.phase === "idle"
                    ? "Press Start to run real ping, download & upload probes"
                    : `Phase: ${progress.phase}`}
                </span>
                <span>{progress.percent}%</span>
              </div>
            </div>

            {/* Live Numbers */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-3">
                <div className="text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400">
                  Download
                </div>
                <div className="text-xl font-extrabold text-slate-900 dark:text-white mt-0.5">
                  {progress.downloadMbps !== null ? progress.downloadMbps.toFixed(1) : "—"}
                </div>
                <div className="text-[10px] text-slate-400">Mbps</div>
              </div>
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-3">
                <div className="text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400">
                  Upload
                </div>
                <div className="text-xl font-extrabold text-slate-900 dark:text-white mt-0.5">
                  {progress.uploadMbps !== null ? progress.uploadMbps.toFixed(1) : "—"}
                </div>
                <div className="text-[10px] text-slate-400">Mbps</div>
              </div>
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-3">
                <div className="text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400">
                  Ping
                </div>
                <div className="text-xl font-extrabold text-slate-900 dark:text-white mt-0.5">
                  {progress.pingMs !== null ? Math.round(progress.pingMs) : "—"}
                </div>
                <div className="text-[10px] text-slate-400">ms</div>
              </div>
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-3">
                <div className="text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400">
                  Jitter
                </div>
                <div className="text-xl font-extrabold text-slate-900 dark:text-white mt-0.5">
                  {progress.jitterMs !== null ? progress.jitterMs.toFixed(1) : "—"}
                </div>
                <div className="text-[10px] text-slate-400">ms</div>
              </div>
            </div>

            {errorMsg && (
              <div className="rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 px-3.5 py-2.5 text-xs font-medium text-rose-700 dark:text-rose-200">
                {errorMsg}
              </div>
            )}

            {saveMessage && (
              <div className="rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 px-3.5 py-2.5 text-xs font-medium text-emerald-800 dark:text-emerald-200">
                {saveMessage}
              </div>
            )}

            <div className="flex flex-wrap gap-2.5">
              {!running ? (
                <button
                  type="button"
                  onClick={() => void handleStartTest()}
                  className="flex-1 rounded-xl bg-sky-600 hover:bg-sky-700 px-5 py-3 text-sm font-extrabold text-white shadow-sm transition cursor-pointer"
                >
                  Start {OPERATOR_THEME[operator].label} {networkType} Speed Test
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => abortRef.current?.abort()}
                  className="flex-1 rounded-xl bg-rose-600 hover:bg-rose-700 px-5 py-3 text-sm font-extrabold text-white shadow-sm transition cursor-pointer"
                >
                  Stop Test
                </button>
              )}
            </div>

            {completedInsight && (
              <div className="rounded-xl border border-sky-200 dark:border-sky-800/70 bg-sky-50/70 dark:bg-sky-950/30 p-3.5 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-sky-700 dark:text-sky-300">
                    What This Speed Means For You
                  </span>
                  <span className="text-xs font-extrabold text-slate-900 dark:text-white">
                    {completedInsight.headline}
                  </span>
                </div>
                <p className="text-xs text-slate-700 dark:text-slate-200 leading-relaxed">
                  {completedInsight.useCase}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Response time: {describeLatency(progress.pingMs)}
                </p>
              </div>
            )}
          </div>

          {/* Friendly Recent History */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm space-y-3">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              Your Recent Speed Tests ({localRecords.length})
            </h2>
            {localRecords.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                No speed tests recorded from this browser yet. Run one above to build your local log.
              </p>
            ) : (
              <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                {localRecords.slice(0, 8).map((rec) => {
                  const summary = describeSpeedForPeople(rec.payload.download_mbps);
                  const spotLabel =
                    typeof rec.payload.device_metadata?.spotName === "string"
                      ? rec.payload.device_metadata.spotName
                      : rec.payload.latitude !== null
                        ? "Tagged Map Spot"
                        : "Anonymous Test";
                  return (
                    <div
                      key={rec.client_measurement_id}
                      className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40 p-3 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <OperatorBadge operator={rec.payload.operator} compact />
                          <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                            {rec.payload.network_type}
                          </span>
                          <span className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                            · {spotLabel}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                          {summary.headline} ·{" "}
                          {rec.sync_status === "synced" ? "Shared on map ✓" : "Saved locally"}
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="text-sm font-extrabold text-slate-900 dark:text-white">
                          {rec.payload.download_mbps !== null
                            ? `${rec.payload.download_mbps.toFixed(1)} Mbps`
                            : rec.payload.test_status}
                        </div>
                        <div className="text-[10px] text-slate-500 dark:text-slate-400">
                          {rec.payload.ping_ms !== null ? `${Math.round(rec.payload.ping_ms)} ms` : ""}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
