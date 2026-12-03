import { useRef, useState } from "react";
import { useNetRadar } from "../hooks/useNetRadar";
import { runAuthorizedSpeedTest, type SpeedTestProgress } from "../services/speedTestRunner";
import type { NetworkType, Operator } from "../types/netradar";

export function SpeedTestPage() {
  const { isOnline, preferences, updatePreferences, enqueueOrSubmitMeasurement, localRecords } =
    useNetRadar();

  const [operator, setOperator] = useState<Operator>(preferences.preferredOperator);
  const [networkType, setNetworkType] = useState<NetworkType>("5G");
  const [latInput, setLatInput] = useState("12.9716");
  const [lonInput, setLonInput] = useState("77.5946");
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

  function captureGps() {
    if (!preferences.consentLocation) {
      setLocationMessage("Please enable Location Consent below before capturing GPS coordinates.");
      return;
    }
    if (!navigator.geolocation) {
      setLocationMessage("Geolocation API is unavailable in this browser.");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLatInput(pos.coords.latitude.toFixed(6));
        setLonInput(pos.coords.longitude.toFixed(6));
        setAccuracyM(Math.round(pos.coords.accuracy));
        setLocationMessage(`GPS fix acquired (±${Math.round(pos.coords.accuracy)} m accuracy).`);
      },
      (err) => {
        setLocationMessage(`Location permission denied or unavailable (${err.message}).`);
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  }

  async function startTest() {
    setSubmitNotice(null);
    if (!isOnline) {
      setSubmitNotice("Cannot start speed test offline. Internet connectivity is required.");
      return;
    }
    if (!preferences.consentCrowdUpload) {
      setSubmitNotice("Please grant measurement submission consent below before running and saving a test.");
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
        platform: "web",
        user_agent_family: navigator.userAgent.slice(0, 80),
      },
    });

    if (outcome.status === "completed") {
      setSubmitNotice(
        record.sync_status === "synced"
          ? "Speed test completed, validated, and synced to NetRadar database."
          : "Speed test completed and saved in IndexedDB (pending sync)."
      );
    } else {
      setSubmitNotice(
        `Test ended as '${outcome.status}': ${outcome.failureReason ?? "incomplete"} — logged honestly without fake speeds.`
      );
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-white">Authorized Network Speed Test</h1>
        <p className="text-sm text-slate-400">
          Measures real HTTP throughput, round-trip latency, and jitter against the authorized NetRadar server endpoint.
        </p>
      </div>

      {!isOnline && (
        <div className="rounded-xl border border-amber-500/40 bg-amber-950/40 p-4 text-xs text-amber-200">
          Offline mode detected: Real download/upload speed tests require an internet connection. Your previously saved tests remain visible below.
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        <section className="lg:col-span-2 rounded-xl border border-slate-800 bg-slate-900/60 p-5 space-y-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block text-xs">
              <span className="text-slate-300 font-medium">Connected Operator</span>
              <select
                value={operator}
                onChange={(e) => {
                  const op = e.target.value as Operator;
                  setOperator(op);
                  void updatePreferences({ preferredOperator: op });
                }}
                className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              >
                <option value="JIO">Jio</option>
                <option value="AIRTEL">Airtel</option>
                <option value="VI">Vi</option>
                <option value="BSNL">BSNL</option>
                <option value="OTHER">Other</option>
              </select>
            </label>

            <label className="block text-xs">
              <span className="text-slate-300 font-medium">Connection Generation</span>
              <select
                value={networkType}
                onChange={(e) => setNetworkType(e.target.value as NetworkType)}
                className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              >
                <option value="5G">5G</option>
                <option value="4G">4G / LTE</option>
                <option value="3G">3G</option>
                <option value="2G">2G</option>
                <option value="WIFI">Wi-Fi (labelled separately)</option>
                <option value="UNKNOWN">Unknown</option>
              </select>
            </label>
          </div>

          <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-medium text-slate-200">
                Consent & Privacy Controls
              </div>
            </div>
            <label className="flex items-start gap-2.5 text-xs text-slate-300">
              <input
                type="checkbox"
                checked={preferences.consentCrowdUpload}
                onChange={(e) => void updatePreferences({ consentCrowdUpload: e.target.checked })}
                className="mt-0.5 rounded border-slate-600"
              />
              <span>
                I consent to record and submit this measurement (operator, network type, speeds, latency, timestamp) to NetRadar.
              </span>
            </label>
            <label className="flex items-start gap-2.5 text-xs text-slate-300">
              <input
                type="checkbox"
                checked={preferences.consentLocation}
                onChange={(e) => void updatePreferences({ consentLocation: e.target.checked })}
                className="mt-0.5 rounded border-slate-600"
              />
              <span>
                I consent to associate approximate coordinates with this test (snapped to 500m grid cells on public maps).
              </span>
            </label>

            {preferences.consentLocation && (
              <div className="grid gap-3 pt-2 sm:grid-cols-3 items-end">
                <label className="block text-xs">
                  <span className="text-slate-400">Latitude</span>
                  <input
                    value={latInput}
                    onChange={(e) => setLatInput(e.target.value)}
                    className="mt-1 w-full rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white font-mono"
                  />
                </label>
                <label className="block text-xs">
                  <span className="text-slate-400">Longitude</span>
                  <input
                    value={lonInput}
                    onChange={(e) => setLonInput(e.target.value)}
                    className="mt-1 w-full rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white font-mono"
                  />
                </label>
                <button
                  type="button"
                  onClick={captureGps}
                  className="rounded-lg border border-cyan-500/40 bg-cyan-500/15 px-3 py-1.5 text-xs font-medium text-cyan-200 hover:bg-cyan-500/25"
                >
                  Use Browser GPS
                </button>
              </div>
            )}
            {locationMessage && <div className="text-[11px] text-cyan-300">{locationMessage}</div>}
          </div>

          {/* Progress Bar & Live Metrics */}
          <div className="space-y-3">
            <div className="flex items-center justify-between text-xs">
              <span className="uppercase tracking-wider text-slate-400">
                Phase: <strong className="text-cyan-300">{progress.phase}</strong>
              </span>
              <span className="font-mono text-slate-300">{progress.percent}%</span>
            </div>
            <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-800">
              <div
                className="h-full bg-cyan-500 transition-all duration-150"
                style={{ width: `${progress.percent}%` }}
              />
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2">
              <div className="rounded-lg border border-slate-800 bg-slate-950 p-3">
                <div className="text-[11px] text-slate-400">Download</div>
                <div className="mt-1 text-lg font-mono font-bold text-emerald-300">
                  {progress.downloadMbps !== null ? `${progress.downloadMbps.toFixed(2)}` : "—"}
                </div>
                <div className="text-[10px] text-slate-500">Mbps</div>
              </div>
              <div className="rounded-lg border border-slate-800 bg-slate-950 p-3">
                <div className="text-[11px] text-slate-400">Upload</div>
                <div className="mt-1 text-lg font-mono font-bold text-cyan-300">
                  {progress.uploadMbps !== null ? `${progress.uploadMbps.toFixed(2)}` : "—"}
                </div>
                <div className="text-[10px] text-slate-500">Mbps</div>
              </div>
              <div className="rounded-lg border border-slate-800 bg-slate-950 p-3">
                <div className="text-[11px] text-slate-400">Ping (Median)</div>
                <div className="mt-1 text-lg font-mono font-bold text-white">
                  {progress.pingMs !== null ? `${progress.pingMs.toFixed(1)}` : "—"}
                </div>
                <div className="text-[10px] text-slate-500">ms</div>
              </div>
              <div className="rounded-lg border border-slate-800 bg-slate-950 p-3">
                <div className="text-[11px] text-slate-400">Jitter</div>
                <div className="mt-1 text-lg font-mono font-bold text-white">
                  {progress.jitterMs !== null ? `${progress.jitterMs.toFixed(1)}` : "—"}
                </div>
                <div className="text-[10px] text-slate-500">ms</div>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => void startTest()}
              disabled={running || !isOnline}
              className="rounded-lg bg-cyan-500 px-5 py-2.5 text-sm font-semibold text-slate-950 hover:bg-cyan-400 disabled:opacity-50"
            >
              {running ? "Testing..." : "Start Authorized Speed Test"}
            </button>
            {running && (
              <button
                type="button"
                onClick={() => abortRef.current?.abort()}
                className="rounded-lg border border-rose-500/50 bg-rose-500/15 px-4 py-2.5 text-xs font-medium text-rose-200"
              >
                Cancel Test
              </button>
            )}
          </div>

          {submitNotice && (
            <div className="rounded-lg border border-slate-700 bg-slate-950 p-3 text-xs text-slate-200">
              {submitNotice}
            </div>
          )}

          <p className="text-[11px] text-slate-400 leading-relaxed">
            Note: Results reflect transfer throughput between your device and the configured NetRadar server at this moment; they depend on device hardware, server proximity, background traffic, and radio conditions.
          </p>
        </section>

        <aside className="rounded-xl border border-slate-800 bg-slate-900/60 p-4 space-y-3">
          <h2 className="text-sm font-semibold text-white">Local Measurement History</h2>
          {localRecords.length === 0 ? (
            <p className="text-xs text-slate-400">No tests recorded from this browser yet.</p>
          ) : (
            <div className="space-y-2 max-h-[420px] overflow-y-auto pr-1">
              {localRecords.slice(0, 12).map((r) => (
                <div
                  key={r.client_measurement_id}
                  className="rounded-lg border border-slate-800 bg-slate-950/70 p-2.5 text-xs"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-white">
                      {r.payload.operator} · {r.payload.network_type}
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
                        r.sync_status === "synced"
                          ? "bg-emerald-500/15 text-emerald-300"
                          : r.sync_status === "pending"
                            ? "bg-amber-500/15 text-amber-300"
                            : "bg-rose-500/15 text-rose-300"
                      }`}
                    >
                      {r.sync_status}
                    </span>
                  </div>
                  <div className="mt-1 text-slate-300 font-mono">
                    {r.payload.test_status === "completed"
                      ? `↓ ${r.payload.download_mbps?.toFixed(1) ?? "—"} · ↑ ${r.payload.upload_mbps?.toFixed(1) ?? "—"} Mbps · ${r.payload.ping_ms?.toFixed(0) ?? "—"} ms`
                      : `Status: ${r.payload.test_status}`}
                  </div>
                  {r.error_message && (
                    <div className="mt-1 text-[10px] text-rose-300">{r.error_message}</div>
                  )}
                </div>
              ))}
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
