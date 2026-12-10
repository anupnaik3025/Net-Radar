import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router";
import { LocationSearchInput } from "../components/LocationSearchInput";
import { OperatorBadge, SourceDatasetBadge } from "../components/StatusBadge";
import { useNetRadar } from "../hooks/useNetRadar";
import { requestSafeCurrentPosition } from "../services/geolocation";
import { runAuthorizedSpeedTest, type SpeedTestProgress } from "../services/speedTestRunner";
import type { NetworkType, Operator } from "../types/netradar";

interface BrowserConnectionInfo {
  effectiveType?: string;
  downlink?: number;
  rtt?: number;
}

export function SpeedTestPage() {
  const [searchParams] = useSearchParams();
  const { isOnline, preferences, updatePreferences, enqueueOrSubmitMeasurement, localRecords } =
    useNetRadar();

  const [operator, setOperator] = useState<Operator>(preferences.preferredOperator);
  const [networkType, setNetworkType] = useState<NetworkType>("5G");
  const [locationLabel, setLocationLabel] = useState("MG Road & Church Street, Bengaluru");
  const [latInput, setLatInput] = useState("12.9756");
  const [lonInput, setLonInput] = useState("77.6066");
  const [accuracyM, setAccuracyM] = useState<number | null>(null);
  const [locationMessage, setLocationMessage] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState<SpeedTestProgress>({
    phase: "idle",
    percent: 0,
    pingMs: null,
    jitterMs: null,
    downloadMbps: null,
    uploadMbps: null,
    durationMs: 0,
    errorMessage: null,
  });
  const [submitNotice, setSubmitNotice] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    const qLat = Number(searchParams.get("lat"));
    const qLon = Number(searchParams.get("lon"));
    const qLabel = searchParams.get("label");
    if (searchParams.has("lat") && Number.isFinite(qLat) && Number.isFinite(qLon)) {
      setLatInput(qLat.toFixed(5));
      setLonInput(qLon.toFixed(5));
      if (qLabel) setLocationLabel(qLabel);
    }
  }, [searchParams]);

  const netConn =
    typeof navigator !== "undefined"
      ? (navigator as Navigator & { connection?: BrowserConnectionInfo }).connection
      : undefined;

  async function captureGps() {
    if (!preferences.consentLocation) {
      setLocationMessage("Please enable Location Consent below before capturing GPS coordinates.");
      return;
    }
    setLocationMessage("Requesting browser GPS location...");
    try {
      const fix = await requestSafeCurrentPosition(4500);
      setLatInput(fix.lat.toFixed(6));
      setLonInput(fix.lon.toFixed(6));
      setAccuracyM(fix.accuracyM);
      setLocationLabel("Present GPS Coordinates");
      setLocationMessage(`GPS fix acquired (±${fix.accuracyM} m accuracy).`);
    } catch (err) {
      setLocationMessage(
        err instanceof Error
          ? err.message
          : "Location permission denied or unavailable."
      );
    }
  }

  async function startTest() {
    setSubmitNotice(null);
    if (!isOnline) {
      setSubmitNotice("Cannot start speed test offline. Internet connectivity is required.");
      return;
    }
    if (!preferences.consentCrowdUpload) {
      setSubmitNotice("Please enable Measurement Submission consent below before running and saving a test.");
      return;
    }

    const parsedLat = latInput.trim() ? Number(latInput) : null;
    const parsedLon = lonInput.trim() ? Number(lonInput) : null;
    if (
      (parsedLat !== null && (Number.isNaN(parsedLat) || parsedLat < -90 || parsedLat > 90)) ||
      (parsedLon !== null && (Number.isNaN(parsedLon) || parsedLon < -180 || parsedLon > 180))
    ) {
      setSubmitNotice("Coordinates must be valid finite numbers (lat -90..90, lon -180..180).");
      return;
    }

    const controller = new AbortController();
    abortRef.current = controller;
    setRunning(true);

    const outcome = await runAuthorizedSpeedTest((p) => setProgress(p), controller.signal);
    setRunning(false);
    abortRef.current = null;

    const record = await enqueueOrSubmitMeasurement({
      client_measurement_id: crypto.randomUUID(),
      operator,
      network_type: networkType,
      download_mbps: outcome.downloadMbps,
      upload_mbps: outcome.uploadMbps,
      ping_ms: outcome.pingMs,
      jitter_ms: outcome.jitterMs,
      test_duration_ms: outcome.durationMs,
      latitude: preferences.consentLocation ? parsedLat : null,
      longitude: preferences.consentLocation ? parsedLon : null,
      location_accuracy_m: preferences.consentLocation ? accuracyM : null,
      measured_at: new Date().toISOString(),
      test_server: outcome.serverEndpoint,
      test_status: outcome.status,
      source_type: "web_app",
      failure_reason: outcome.failureReason,
      consent_granted: preferences.consentCrowdUpload,
      device_metadata: {
        userAgent: navigator.userAgent.slice(0, 120),
        locationLabel,
      },
    });

    if (record.sync_status === "synced") {
      setSubmitNotice(`Measurement saved to NetRadar database (${record.payload.test_status}) and tagged as a Live Test.`);
    } else if (record.sync_status === "pending") {
      setSubmitNotice("Measurement queued locally in IndexedDB — it will automatically sync when online.");
    } else {
      setSubmitNotice(`Local save failed validation: ${record.error_message || "rejected"}`);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white">
          Live Authorized Speed &amp; Latency Test
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-300 mt-0.5">
          Measures actual round-trip latency, HTTP download throughput, and upload payload timing against NetRadar&apos;s backend.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-12 items-start">
        {/* Left Control Form */}
        <section className="lg:col-span-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-2xs space-y-4">
          <h2 className="text-sm font-bold text-slate-900 dark:text-white">1. Active SIM &amp; Location Setup</h2>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-xs">
              <span className="font-semibold text-slate-700 dark:text-slate-200">Active Operator (SIM / Carrier)</span>
              <select
                aria-label="Mobile operator"
                value={operator}
                onChange={(e) => {
                  const op = e.target.value as Operator;
                  setOperator(op);
                  void updatePreferences({ preferredOperator: op });
                }}
                className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-800 dark:text-slate-100"
              >
                <option value="JIO">Jio</option>
                <option value="AIRTEL">Airtel</option>
                <option value="VI">Vi (Vodafone Idea)</option>
                <option value="BSNL">BSNL</option>
                <option value="OTHER">Global Carrier / Wi-Fi ISP</option>
              </select>
            </label>

            <label className="block text-xs">
              <span className="font-semibold text-slate-700 dark:text-slate-200">Network Band</span>
              <select
                aria-label="Network technology"
                value={networkType}
                onChange={(e) => setNetworkType(e.target.value as NetworkType)}
                className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-800 dark:text-slate-100"
              >
                <option value="5G">5G</option>
                <option value="4G">4G LTE</option>
                <option value="3G">3G</option>
                <option value="2G">2G</option>
                <option value="WIFI">Wi-Fi</option>
              </select>
            </label>
          </div>

          <div className="space-y-1.5">
            <span className="text-xs font-semibold text-slate-700 dark:text-slate-200 block">Pick Test Location</span>
            <LocationSearchInput
              initialQuery={locationLabel}
              onSelectLocation={(loc) => {
                setLocationLabel(loc.display_name);
                setLatInput(loc.latitude.toFixed(5));
                setLonInput(loc.longitude.toFixed(5));
                setAccuracyM(null);
              }}
            />
          </div>

          <div className="grid grid-cols-2 gap-3 text-xs">
            <label>
              <span className="font-semibold text-slate-700 dark:text-slate-200">Latitude</span>
              <input
                type="text"
                value={latInput}
                onChange={(e) => setLatInput(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 font-mono text-xs text-slate-800 dark:text-slate-100"
              />
            </label>
            <label>
              <span className="font-semibold text-slate-700 dark:text-slate-200">Longitude</span>
              <input
                type="text"
                value={lonInput}
                onChange={(e) => setLonInput(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 font-mono text-xs text-slate-800 dark:text-slate-100"
              />
            </label>
          </div>

          <button
            type="button"
            onClick={() => void captureGps()}
            className="w-full rounded-xl border border-sky-200 dark:border-sky-800 bg-sky-50 dark:bg-sky-950/60 px-3 py-2 text-xs font-bold text-sky-700 dark:text-sky-300 hover:bg-sky-100 dark:hover:bg-sky-900/60"
          >
            Use My Present Browser GPS
          </button>

          {locationMessage && <div className="text-[11px] font-medium text-sky-700 dark:text-sky-300">{locationMessage}</div>}

          <div className="space-y-2 border-t border-slate-200 dark:border-slate-800 pt-3 text-xs text-slate-600 dark:text-slate-300">
            <label className="flex items-start gap-2">
              <input
                type="checkbox"
                checked={preferences.consentCrowdUpload}
                onChange={(e) => void updatePreferences({ consentCrowdUpload: e.target.checked })}
                className="mt-0.5 rounded border-slate-300"
              />
              <span>Save completed speed test telemetry to NetRadar.</span>
            </label>
            <label className="flex items-start gap-2">
              <input
                type="checkbox"
                checked={preferences.consentLocation}
                onChange={(e) => void updatePreferences({ consentLocation: e.target.checked })}
                className="mt-0.5 rounded border-slate-300"
              />
              <span>Snap location to public 500m grid cells (coordinates never shown raw).</span>
            </label>
          </div>

          {netConn && (netConn.effectiveType || netConn.downlink || netConn.rtt) && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 p-3 text-[11px] text-slate-600 dark:text-slate-300 flex items-center justify-between">
              <span className="font-semibold text-slate-700 dark:text-slate-200">Browser Connection Hint</span>
              <span className="font-mono">
                {netConn.effectiveType?.toUpperCase() || "—"} · ~{netConn.downlink ?? "—"} Mbps · RTT {netConn.rtt ?? "—"} ms
              </span>
            </div>
          )}

          <div className="flex gap-2">
            <button
              type="button"
              disabled={running || !isOnline}
              onClick={() => void startTest()}
              className="flex-1 rounded-xl bg-sky-600 px-4 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-sky-700 disabled:opacity-50"
            >
              {running ? `Testing (${progress.phase})...` : "Start Live Speed Test"}
            </button>
            {running && (
              <button
                type="button"
                onClick={() => abortRef.current?.abort()}
                className="rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/60 px-4 py-2.5 text-xs font-bold text-rose-700 dark:text-rose-300 hover:bg-rose-100"
              >
                Cancel
              </button>
            )}
          </div>

          {submitNotice && (
            <div className="rounded-xl border border-sky-200 dark:border-sky-800 bg-sky-50 dark:bg-sky-950/60 p-3 text-xs font-medium text-sky-900 dark:text-sky-200">
              {submitNotice}
            </div>
          )}
        </section>

        {/* Right Telemetry Gauge */}
        <section className="lg:col-span-7 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-2xs space-y-5">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">2. Live Telemetry Progress</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">Testing area: {locationLabel}</p>
            </div>
            <span className="rounded-full border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 px-2.5 py-1 font-mono text-xs font-semibold uppercase text-slate-700 dark:text-slate-200">
              {progress.phase} · {progress.percent}%
            </span>
          </div>

          <div className="h-3 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
            <div
              className="h-full bg-gradient-to-r from-sky-500 to-indigo-600 transition-all duration-200"
              style={{ width: `${progress.percent}%` }}
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-4">
              <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">Download Speed</div>
              <div className="mt-1 text-3xl font-extrabold text-emerald-600 dark:text-emerald-400">
                {progress.downloadMbps !== null ? progress.downloadMbps.toFixed(1) : "—"}
                <span className="ml-1 text-sm font-semibold text-slate-500 dark:text-slate-400">Mbps</span>
              </div>
            </div>
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-4">
              <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">Upload Speed</div>
              <div className="mt-1 text-3xl font-extrabold text-sky-600 dark:text-sky-400">
                {progress.uploadMbps !== null ? progress.uploadMbps.toFixed(1) : "—"}
                <span className="ml-1 text-sm font-semibold text-slate-500 dark:text-slate-400">Mbps</span>
              </div>
            </div>
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-4">
              <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">Round-Trip Ping</div>
              <div className="mt-1 text-2xl font-extrabold text-slate-900 dark:text-white">
                {progress.pingMs !== null ? `${progress.pingMs.toFixed(1)} ms` : "—"}
              </div>
            </div>
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-4">
              <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">Latency Jitter</div>
              <div className="mt-1 text-2xl font-extrabold text-slate-900 dark:text-white">
                {progress.jitterMs !== null ? `${progress.jitterMs.toFixed(1)} ms` : "—"}
              </div>
            </div>
          </div>

          {progress.errorMessage && (
            <div className="rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/60 p-3 text-xs font-medium text-rose-800 dark:text-rose-200">
              Test error: {progress.errorMessage}
            </div>
          )}

          {/* Local IndexedDB Recent Runs */}
          <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Your Browser Speed Tests ({localRecords.length})
            </h3>
            {localRecords.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">No speed tests recorded on this browser yet.</p>
            ) : (
              <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                {localRecords.slice(0, 6).map((rec) => (
                  <div
                    key={rec.client_measurement_id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 px-3 py-2 text-xs"
                  >
                    <div className="flex items-center gap-2">
                      <OperatorBadge operator={rec.payload.operator} compact />
                      <span className="font-mono font-semibold text-slate-600 dark:text-slate-300">{rec.payload.network_type}</span>
                      <span className="font-bold text-slate-900 dark:text-white">
                        {rec.payload.download_mbps?.toFixed(1) ?? "—"} / {rec.payload.upload_mbps?.toFixed(1) ?? "—"} Mbps
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <SourceDatasetBadge badge="measured" />
                      <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 capitalize">
                        {rec.sync_status}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
