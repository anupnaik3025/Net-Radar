import { useEffect, useState } from "react";
import { Link } from "react-router";
import { fetchAreas, fetchHealth, fetchMeasurements, NetRadarApiError } from "../services/apiClient";
import { loadCachedAreas, saveCachedAreas } from "../storage/offlineDb";
import { useNetRadar } from "../hooks/useNetRadar";
import type { AreaSummary, HealthResponse, Measurement } from "../types/netradar";
import { ConfidenceBadge, PerformanceBadge } from "../components/StatusBadge";

export function DashboardPage() {
  const { isOnline, localRecords, pendingCount, isSyncing, syncNow, lastSyncSummary } =
    useNetRadar();
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [areas, setAreas] = useState<AreaSummary[]>([]);
  const [recentMeasurements, setRecentMeasurements] = useState<Measurement[]>([]);
  const [cachedAt, setCachedAt] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      setErrorMsg(null);
      try {
        const [h, a, m] = await Promise.all([
          fetchHealth(),
          fetchAreas(),
          fetchMeasurements({ limit: 8 }),
        ]);
        if (cancelled) return;
        setHealth(h);
        setAreas(a.items);
        setRecentMeasurements(m.items);
        const savedAt = await saveCachedAreas(a.items);
        setCachedAt(savedAt);
      } catch (err) {
        if (cancelled) return;
        const cached = await loadCachedAreas();
        setAreas(cached.areas);
        setCachedAt(cached.updated_at);
        setErrorMsg(
          err instanceof NetRadarApiError
            ? `Backend unreachable (${err.message}). Showing cached local data.`
            : "Failed to load live dashboard metrics."
        );
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [isOnline]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-white">Network Intelligence Dashboard</h1>
          <p className="text-sm text-slate-400">
            Live database status, local offline queue, and measured cell summaries.
          </p>
        </div>
        <div className="flex gap-2">
          <Link
            to="/speed-test"
            className="rounded-lg bg-cyan-500 px-3.5 py-2 text-xs font-semibold text-slate-950 hover:bg-cyan-400"
          >
            + Run Speed Test
          </Link>
          <button
            type="button"
            onClick={() => void syncNow()}
            disabled={!isOnline || isSyncing || pendingCount === 0}
            className="rounded-lg border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800 disabled:opacity-50"
          >
            {isSyncing ? "Syncing..." : `Sync Queue (${pendingCount})`}
          </button>
        </div>
      </div>

      {errorMsg && (
        <div className="rounded-xl border border-amber-500/40 bg-amber-950/40 p-4 text-xs text-amber-200">
          {errorMsg} {cachedAt ? `(Cached snapshot from ${new Date(cachedAt).toLocaleString()})` : ""}
        </div>
      )}

      {lastSyncSummary && (
        <div className="rounded-xl border border-cyan-500/30 bg-cyan-950/30 p-3 text-xs text-cyan-200">
          Sync status: {lastSyncSummary}
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
          <div className="text-xs text-slate-400">Backend & Storage</div>
          <div className="mt-1 text-lg font-semibold text-white">
            {loading ? "Checking..." : health ? "Connected" : "Offline / Unreachable"}
          </div>
          <div className="mt-1 text-xs text-slate-400">
            Mode: {health ? health.database_mode : "IndexedDB Cache"}
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
          <div className="text-xs text-slate-400">Observed Grid Cells</div>
          <div className="mt-1 text-lg font-semibold text-white">{areas.length}</div>
          <div className="mt-1 text-xs text-slate-400">
            Min samples for display: {health?.thresholds.min_samples_display ?? 3}
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
          <div className="text-xs text-slate-400">Local IndexedDB Records</div>
          <div className="mt-1 text-lg font-semibold text-white">{localRecords.length}</div>
          <div className="mt-1 text-xs text-slate-400">
            Pending upload: {pendingCount}
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
          <div className="text-xs text-slate-400">Weak Classification Rule</div>
          <div className="mt-1 text-lg font-semibold text-white">
            {health?.thresholds.min_samples_weak ?? 5}+ observations
          </div>
          <div className="mt-1 text-xs text-slate-400">
            Threshold: &lt;{health?.thresholds.weak_download_mbps ?? 3} Mbps
          </div>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-xl border border-slate-800 bg-slate-900/50 p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-semibold text-white">Measured Geographical Cells</h2>
            <Link to="/map" className="text-xs text-cyan-400 hover:underline">
              Inspect on Map →
            </Link>
          </div>
          {loading ? (
            <div className="text-xs text-slate-400 py-8 text-center">Loading cell summaries...</div>
          ) : areas.length === 0 ? (
            <div className="rounded-lg border border-dashed border-slate-700 p-6 text-center text-xs text-slate-400">
              No measurements recorded yet. Run a speed test with consent enabled to populate your first geographical cell.
            </div>
          ) : (
            <div className="space-y-3">
              {areas.slice(0, 6).map((area) => (
                <div
                  key={area.area_id}
                  className="rounded-lg border border-slate-800 bg-slate-950/70 p-3 flex flex-col gap-2"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs font-semibold text-white">
                      {area.display_name || area.area_key}
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      <PerformanceBadge category={area.performance_category} />
                      <ConfidenceBadge category={area.confidence_category} />
                    </div>
                  </div>
                  <div className="text-xs text-slate-400 flex flex-wrap gap-x-4 gap-y-1">
                    <span>Samples: {area.measurement_count}</span>
                    <span>
                      Median DL:{" "}
                      {area.median_download_mbps !== null
                        ? `${area.median_download_mbps.toFixed(1)} Mbps`
                        : "Suppressed (< min samples)"}
                    </span>
                    <span>
                      Ping: {area.median_ping_ms !== null ? `${area.median_ping_ms.toFixed(0)} ms` : "—"}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="rounded-xl border border-slate-800 bg-slate-900/50 p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-semibold text-white">Recent Server Measurements</h2>
            <Link to="/analytics" className="text-xs text-cyan-400 hover:underline">
              Explore All →
            </Link>
          </div>
          {loading ? (
            <div className="text-xs text-slate-400 py-8 text-center">Loading recent tests...</div>
          ) : recentMeasurements.length === 0 ? (
            <div className="rounded-lg border border-dashed border-slate-700 p-6 text-center text-xs text-slate-400">
              No server measurements found yet.
            </div>
          ) : (
            <div className="space-y-2">
              {recentMeasurements.map((m) => (
                <div
                  key={m.id}
                  className="rounded-lg border border-slate-800 bg-slate-950/70 px-3 py-2.5 text-xs flex items-center justify-between gap-2"
                >
                  <div>
                    <div className="font-semibold text-white">
                      {m.operator} · {m.network_type}{" "}
                      <span className="ml-1 rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-300">
                        {m.test_status}
                      </span>
                    </div>
                    <div className="text-slate-400 mt-0.5">
                      {new Date(m.measured_at).toLocaleString()}
                    </div>
                  </div>
                  <div className="text-right font-mono text-slate-200">
                    <div>
                      {m.download_mbps !== null ? `${m.download_mbps.toFixed(1)} Mbps` : "No speed"}
                    </div>
                    <div className="text-[11px] text-slate-400">
                      {m.ping_ms !== null ? `${m.ping_ms.toFixed(0)} ms` : "—"}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
