import { useEffect, useMemo, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { useNetRadar } from "../hooks/useNetRadar";
import {
  fetchAnalyticsHistory,
  fetchMeasurements,
  NetRadarApiError,
} from "../services/apiClient";
import { loadCachedHistory, saveCachedHistory } from "../storage/offlineDb";
import type {
  AnalyticsHistoryResponse,
  Measurement,
  Operator,
} from "../types/netradar";

export function AnalyticsAndExplorerPage() {
  const { localRecords, pendingCount, syncNow, isOnline, isSyncing } = useNetRadar();
  const [operatorFilter, setOperatorFilter] = useState<Operator | "">("");
  const [statusFilter, setStatusFilter] = useState<string>("");
  const [history, setHistory] = useState<AnalyticsHistoryResponse | null>(null);
  const [measurements, setMeasurements] = useState<Measurement[]>([]);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setNotice(null);
      try {
        const [hist, meas] = await Promise.all([
          fetchAnalyticsHistory({ operator: operatorFilter }),
          fetchMeasurements({ operator: operatorFilter, test_status: statusFilter, limit: 50 }),
        ]);
        if (cancelled) return;
        setHistory(hist);
        setMeasurements(meas.items);
        if (!operatorFilter) {
          await saveCachedHistory(hist);
        }
      } catch (err) {
        if (cancelled) return;
        const cached = await loadCachedHistory();
        setHistory(cached);
        setMeasurements([]);
        setNotice(
          err instanceof NetRadarApiError
            ? `Backend unavailable (${err.message}); showing cached historical snapshot if available.`
            : "Failed to load analytics."
        );
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [operatorFilter, statusFilter, isOnline]);

  const operatorChartData = useMemo(() => {
    if (!history) return [];
    return Object.entries(history.operator_counts).map(([operator, count]) => ({
      operator,
      count,
    }));
  }, [history]);

  return (
    <div className="space-y-7">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-white">Historical Analytics & Explorer</h1>
          <p className="text-sm text-slate-400">
            Observed time-series medians, technology distributions, measurement log, and offline queue.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <select
            value={operatorFilter}
            onChange={(e) => setOperatorFilter(e.target.value as Operator | "")}
            className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-white"
          >
            <option value="">All Operators</option>
            <option value="JIO">Jio</option>
            <option value="AIRTEL">Airtel</option>
            <option value="VI">Vi</option>
            <option value="BSNL">BSNL</option>
          </select>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-white"
          >
            <option value="">All Statuses</option>
            <option value="completed">Completed</option>
            <option value="failed">Failed</option>
            <option value="incomplete">Incomplete</option>
          </select>
        </div>
      </div>

      {notice && (
        <div className="rounded-xl border border-amber-500/40 bg-amber-950/40 p-3 text-xs text-amber-200">
          {notice}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
          <h2 className="text-sm font-semibold text-white mb-1">
            Daily Median Download & Ping
          </h2>
          <p className="text-[11px] text-slate-400 mb-3">
            Valid samples: {history?.total_valid_measurements ?? 0}
          </p>
          {!history || history.series.length === 0 ? (
            <div className="h-56 flex items-center justify-center text-xs text-slate-400 border border-dashed border-slate-800 rounded-lg">
              No historical time-series observations yet.
            </div>
          ) : (
            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={history.series}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                  <XAxis dataKey="bucket_date" stroke="#94a3b8" fontSize={11} />
                  <YAxis stroke="#94a3b8" fontSize={11} />
                  <Tooltip
                    contentStyle={{ backgroundColor: "#0f172a", borderColor: "#334155", fontSize: 12 }}
                  />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Line
                    type="monotone"
                    dataKey="median_download_mbps"
                    name="Download (Mbps)"
                    stroke="#10b981"
                    strokeWidth={2}
                  />
                  <Line
                    type="monotone"
                    dataKey="median_ping_ms"
                    name="Ping (ms)"
                    stroke="#38bdf8"
                    strokeWidth={2}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>

        <section className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
          <h2 className="text-sm font-semibold text-white mb-1">
            Valid Sample Count by Operator
          </h2>
          <p className="text-[11px] text-slate-400 mb-3">
            {history?.methodology_note ?? "Computed from eligible server measurements"}
          </p>
          {operatorChartData.length === 0 ? (
            <div className="h-56 flex items-center justify-center text-xs text-slate-400 border border-dashed border-slate-800 rounded-lg">
              No operator count records available yet.
            </div>
          ) : (
            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={operatorChartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                  <XAxis dataKey="operator" stroke="#94a3b8" fontSize={11} />
                  <YAxis stroke="#94a3b8" fontSize={11} allowDecimals={false} />
                  <Tooltip
                    contentStyle={{ backgroundColor: "#0f172a", borderColor: "#334155", fontSize: 12 }}
                  />
                  <Bar dataKey="count" name="Observations" fill="#22d3ee" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>
      </div>

      {/* Offline Queue Inspector */}
      <section className="rounded-xl border border-slate-800 bg-slate-900/60 p-5 space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold text-white">Local Offline Queue (IndexedDB)</h2>
            <p className="text-xs text-slate-400">
              {localRecords.length} local record(s) · {pendingCount} pending sync
            </p>
          </div>
          <button
            type="button"
            onClick={() => void syncNow()}
            disabled={!isOnline || isSyncing || pendingCount === 0}
            className="rounded-lg border border-cyan-500/40 bg-cyan-500/15 px-3 py-1.5 text-xs font-medium text-cyan-200 disabled:opacity-50"
          >
            {isSyncing ? "Syncing..." : "Sync Pending Now"}
          </button>
        </div>
        {localRecords.length === 0 ? (
          <p className="text-xs text-slate-400">Local queue is empty.</p>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-slate-800">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-950 text-slate-400">
                <tr>
                  <th className="px-3 py-2">Client ID</th>
                  <th className="px-3 py-2">Operator</th>
                  <th className="px-3 py-2">Test Status</th>
                  <th className="px-3 py-2">Sync State</th>
                  <th className="px-3 py-2">Updated</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800 bg-slate-950/60">
                {localRecords.slice(0, 15).map((r) => (
                  <tr key={r.client_measurement_id}>
                    <td className="px-3 py-2 font-mono text-[11px]">
                      {r.client_measurement_id.slice(0, 8)}...
                    </td>
                    <td className="px-3 py-2">{r.payload.operator}</td>
                    <td className="px-3 py-2">{r.payload.test_status}</td>
                    <td className="px-3 py-2">{r.sync_status}</td>
                    <td className="px-3 py-2 text-slate-400">
                      {new Date(r.updated_at).toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Server Measurement Explorer */}
      <section className="rounded-xl border border-slate-800 bg-slate-900/60 p-5 space-y-3">
        <h2 className="text-sm font-semibold text-white">Server Measurement Explorer</h2>
        {measurements.length === 0 ? (
          <p className="text-xs text-slate-400">No measurements match the selected filters.</p>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-slate-800">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-950 text-slate-400">
                <tr>
                  <th className="px-3 py-2">Operator</th>
                  <th className="px-3 py-2">Gen</th>
                  <th className="px-3 py-2">Download</th>
                  <th className="px-3 py-2">Upload</th>
                  <th className="px-3 py-2">Ping</th>
                  <th className="px-3 py-2">Status</th>
                  <th className="px-3 py-2">Area Cell</th>
                  <th className="px-3 py-2">Measured</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800 bg-slate-950/60">
                {measurements.map((m) => (
                  <tr key={m.id}>
                    <td className="px-3 py-2 font-semibold text-white">{m.operator}</td>
                    <td className="px-3 py-2">{m.network_type}</td>
                    <td className="px-3 py-2 font-mono">
                      {m.download_mbps !== null ? `${m.download_mbps.toFixed(1)} Mbps` : "—"}
                    </td>
                    <td className="px-3 py-2 font-mono">
                      {m.upload_mbps !== null ? `${m.upload_mbps.toFixed(1)} Mbps` : "—"}
                    </td>
                    <td className="px-3 py-2 font-mono">
                      {m.ping_ms !== null ? `${m.ping_ms.toFixed(0)} ms` : "—"}
                    </td>
                    <td className="px-3 py-2">
                      {m.test_status}
                      {m.is_outlier_flagged ? " (outlier flagged)" : ""}
                    </td>
                    <td className="px-3 py-2 font-mono text-[11px] text-slate-400">
                      {m.area_key ?? "No location"}
                    </td>
                    <td className="px-3 py-2 text-slate-400">
                      {new Date(m.measured_at).toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
