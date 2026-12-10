import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router";
import {
  ConfidenceBadge,
  OPERATOR_THEME,
  OperatorBadge,
  PerformanceBadge,
  SignalBars,
  SourceDatasetBadge,
} from "../components/StatusBadge";
import { useNetRadar } from "../hooks/useNetRadar";
import { fetchAreas, fetchHealth, fetchMeasurements, NetRadarApiError } from "../services/apiClient";
import { loadCachedAreas, saveCachedAreas } from "../storage/offlineDb";
import type { AreaSummary, HealthResponse, Measurement, Operator } from "../types/netradar";

export function DashboardPage() {
  const { isOnline, localRecords, pendingCount, isSyncing, syncNow, lastSyncSummary } = useNetRadar();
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

  const stats = useMemo(() => {
    const validDownloads = areas
      .map((a) => a.median_download_mbps)
      .filter((v): v is number => v !== null);
    const validPings = areas
      .map((a) => a.median_ping_ms)
      .filter((v): v is number => v !== null);
    const strongCount = areas.filter((a) => a.performance_category === "strong").length;
    const weakCount = areas.filter((a) => a.is_consistently_weak).length;
    const fastestDl = validDownloads.length ? Math.max(...validDownloads) : null;
    const avgPing = validPings.length
      ? validPings.reduce((acc, v) => acc + v, 0) / validPings.length
      : null;

    const leaderCounts: Record<Operator, number> = {
      JIO: 0,
      AIRTEL: 0,
      VI: 0,
      BSNL: 0,
      OTHER: 0,
    };
    for (const area of areas) {
      if (area.best_operator) {
        leaderCounts[area.best_operator] += 1;
      }
    }

    return { strongCount, weakCount, fastestDl, avgPing, leaderCounts };
  }, [areas]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white">
            Network Intelligence Dashboard
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-300 mt-0.5">
            Live multi-operator signal summary across mapped India &amp; global coverage zones.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Link
            to="/map"
            className="rounded-xl bg-sky-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-sky-700 shadow-xs"
          >
            Explore Network Map
          </Link>
          <Link
            to="/speed-test"
            className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            Run Speed Test
          </Link>
        </div>
      </div>

      {errorMsg && (
        <div className="rounded-xl border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/60 p-3 text-xs font-medium text-amber-900 dark:text-amber-200">
          {errorMsg} {cachedAt ? `(Cached snapshot from ${new Date(cachedAt).toLocaleString()})` : ""}
        </div>
      )}

      {/* Top KPI Cards */}
      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-2xs">
          <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">Mapped Global Zones</div>
          <div className="mt-1.5 text-2xl font-extrabold text-slate-900 dark:text-white">{areas.length}</div>
          <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
            Strong: <span className="font-semibold text-emerald-700 dark:text-emerald-400">{stats.strongCount}</span> · Weak:{" "}
            <span className="font-semibold text-rose-700 dark:text-rose-400">{stats.weakCount}</span>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-2xs">
          <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">Fastest Mapped Hotspot</div>
          <div className="mt-1.5 text-2xl font-extrabold text-emerald-700 dark:text-emerald-400">
            {stats.fastestDl !== null ? `${stats.fastestDl.toFixed(1)} Mbps` : "—"}
          </div>
          <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
            Avg Ping across cells: {stats.avgPing !== null ? `${stats.avgPing.toFixed(0)} ms` : "—"}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-2xs">
          <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">Backend &amp; Storage</div>
          <div className="mt-1.5 text-lg font-extrabold text-slate-900 dark:text-white">
            {health ? (health.database_connected ? "Connected" : "Degraded") : "Offline Cache"}
          </div>
          <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 font-mono">
            {health ? `${health.database_mode} · ${health.thresholds.cell_precision_m}m grid` : "IndexedDB snapshot active"}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-2xs">
          <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">Offline Queue &amp; Sync</div>
          <div className="mt-1.5 flex items-center justify-between">
            <span className="text-2xl font-extrabold text-sky-700 dark:text-sky-400">{pendingCount}</span>
            <button
              type="button"
              onClick={() => void syncNow()}
              disabled={!isOnline || pendingCount === 0 || isSyncing}
              className="rounded-lg border border-sky-200 dark:border-sky-800 bg-sky-50 dark:bg-sky-950/60 px-2.5 py-1 text-xs font-bold text-sky-700 dark:text-sky-300 hover:bg-sky-100 disabled:opacity-40"
            >
              {isSyncing ? "Syncing..." : "Sync Now"}
            </button>
          </div>
          <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
            {lastSyncSummary || `${localRecords.length} local browser test(s)`}
          </div>
        </div>
      </section>

      {/* Operator Area Wins */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-2xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">Top Operator &amp; Carrier Zone Footprint</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">Count of mapped areas where each operator or global regional carrier led median download throughput.</p>
          </div>
          <Link to="/compare" className="text-xs font-bold text-sky-700 dark:text-sky-400 hover:underline">
            Compare operators side-by-side &rarr;
          </Link>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {(["JIO", "AIRTEL", "VI", "BSNL", "OTHER"] as Operator[]).map((op) => {
            const wins = stats.leaderCounts[op];
            const theme = OPERATOR_THEME[op];
            return (
              <div key={op} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/50 p-3 flex items-center justify-between">
                <div className="space-y-1">
                  <OperatorBadge operator={op} carrierLabel={op === "OTHER" ? "Global" : undefined} />
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">Fastest in area</div>
                </div>
                <div className="text-right">
                  <div className="text-xl font-extrabold" style={{ color: theme.hex }}>
                    {wins}
                  </div>
                  <div className="text-[10px] text-slate-400">zones</div>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Mapped Spatial Cells Grid */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">Area Signal Summaries</h2>
          <Link to="/map" className="text-xs font-bold text-sky-700 dark:text-sky-400 hover:underline">
            View all {areas.length} on interactive map &rarr;
          </Link>
        </div>

        {loading && areas.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 text-sm text-slate-500 dark:text-slate-400">
            Loading spatial summaries...
          </div>
        ) : areas.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 text-sm text-slate-600 dark:text-slate-300">
            No mapped cells yet. Run a live speed test to populate your first 500m area cell.
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {areas.slice(0, 9).map((area) => (
              <article
                key={area.area_id}
                className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-2xs hover:shadow-md transition-shadow flex flex-col justify-between gap-3"
              >
                <div className="space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <h3 className="text-sm font-bold text-slate-900 dark:text-white leading-snug break-words">
                        {area.display_name || area.area_key}
                      </h3>
                      <div className="text-[11px] font-mono text-slate-400">
                        {area.centroid_lat.toFixed(4)}, {area.centroid_lon.toFixed(4)} · {area.measurement_count} obs
                      </div>
                    </div>
                    <div className="shrink-0">
                      <SourceDatasetBadge badge={area.source_badge} />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <PerformanceBadge category={area.performance_category} />
                    <SignalBars signalDbm={area.median_signal_dbm} quality={area.signal_quality} />
                  </div>

                  <div className="grid grid-cols-3 gap-2 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-800 p-2.5 text-xs">
                    <div>
                      <div className="text-[10px] text-slate-400">Download</div>
                      <div className="font-bold text-slate-900 dark:text-white">
                        {area.median_download_mbps !== null ? `${area.median_download_mbps.toFixed(1)}` : "—"}
                        <span className="text-[10px] font-normal text-slate-500"> Mbps</span>
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-slate-400">Upload</div>
                      <div className="font-bold text-slate-900 dark:text-white">
                        {area.median_upload_mbps !== null ? `${area.median_upload_mbps.toFixed(1)}` : "—"}
                        <span className="text-[10px] font-normal text-slate-500"> Mbps</span>
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-slate-400">Ping</div>
                      <div className="font-bold text-slate-900 dark:text-white">
                        {area.median_ping_ms !== null ? `${area.median_ping_ms.toFixed(0)}` : "—"}
                        <span className="text-[10px] font-normal text-slate-500"> ms</span>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800">
                  <div className="flex items-center gap-1.5">
                    {area.best_operator ? (
                      <OperatorBadge operator={area.best_operator} carrierLabel={area.carrier_label} compact />
                    ) : (
                      <ConfidenceBadge category={area.confidence_category} />
                    )}
                  </div>
                  <Link
                    to={`/map?lat=${area.centroid_lat.toFixed(5)}&lon=${area.centroid_lon.toFixed(5)}&label=${encodeURIComponent(area.display_name || area.area_key)}`}
                    className="text-xs font-bold text-sky-700 dark:text-sky-400 hover:underline"
                  >
                    Inspect on Map &rarr;
                  </Link>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      {/* Recent Observations Table */}
      <section className="min-w-0 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">Recent Observations</h2>
          <Link to="/analytics" className="text-xs font-bold text-sky-700 dark:text-sky-400 hover:underline">
            Explore full log &rarr;
          </Link>
        </div>

        <div className="w-full overflow-x-auto rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xs">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
              <tr>
                <th className="px-4 py-3 font-semibold">Operator</th>
                <th className="px-4 py-3 font-semibold">Band</th>
                <th className="px-4 py-3 font-semibold">Download</th>
                <th className="px-4 py-3 font-semibold">Upload</th>
                <th className="px-4 py-3 font-semibold">Ping</th>
                <th className="px-4 py-3 font-semibold">Source</th>
                <th className="px-4 py-3 font-semibold">Recorded</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-slate-700 dark:text-slate-300">
              {recentMeasurements.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-6 text-center text-slate-500 dark:text-slate-400">
                    No observations fetched (offline or empty database).
                  </td>
                </tr>
              ) : (
                recentMeasurements.map((m) => (
                  <tr key={m.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-2.5">
                      <OperatorBadge operator={m.operator} compact />
                    </td>
                    <td className="px-4 py-2.5 font-mono text-slate-600 dark:text-slate-300">{m.network_type}</td>
                    <td className="px-4 py-2.5 font-semibold text-slate-900 dark:text-white">
                      {m.download_mbps !== null ? `${m.download_mbps.toFixed(1)} Mbps` : "—"}
                    </td>
                    <td className="px-4 py-2.5">
                      {m.upload_mbps !== null ? `${m.upload_mbps.toFixed(1)} Mbps` : "—"}
                    </td>
                    <td className="px-4 py-2.5">
                      {m.ping_ms !== null ? `${m.ping_ms.toFixed(0)} ms` : "—"}
                    </td>
                    <td className="px-4 py-2.5">
                      <SourceDatasetBadge
                        badge={m.source_type === "external_verified" ? "reference_baseline" : "measured"}
                      />
                    </td>
                    <td className="px-4 py-2.5 text-slate-500 dark:text-slate-400">
                      {new Date(m.measured_at).toLocaleString()}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
