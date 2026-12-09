import { useEffect, useMemo, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { OPERATOR_THEME, OperatorBadge, SignalBars, SourceDatasetBadge } from "../components/StatusBadge";
import { useNetRadar } from "../hooks/useNetRadar";
import {
  fetchAnalyticsHistory,
  fetchMeasurements,
  NetRadarApiError,
} from "../services/apiClient";
import { loadCachedHistory, saveCachedHistory } from "../storage/offlineDb";
import type { AnalyticsHistoryResponse, Measurement, Operator } from "../types/netradar";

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
      count: Number(count),
    }));
  }, [history]);

  const dailyOperatorChartData = useMemo(() => {
    if (!history) return [];
    const byDate = new Map<string, Record<string, string | number | null>>();
    for (const row of history.series) {
      let entry = byDate.get(row.bucket_date);
      if (!entry) {
        entry = { bucket_date: row.bucket_date };
        byDate.set(row.bucket_date, entry);
      }
      entry[row.operator] = row.median_download_mbps;
    }
    return Array.from(byDate.values()).sort((a, b) =>
      String(a.bucket_date).localeCompare(String(b.bucket_date))
    );
  }, [history]);

  const chartOperators: Operator[] = operatorFilter
    ? [operatorFilter]
    : ["JIO", "AIRTEL", "VI", "BSNL"];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">
            Historical Analytics &amp; Measurement Explorer
          </h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Observed daily throughput medians, operator volume distribution, signal log, and local offline queue.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <select
            aria-label="Filter analytics by operator"
            value={operatorFilter}
            onChange={(e) => setOperatorFilter(e.target.value as Operator | "")}
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700"
          >
            <option value="">All Operators</option>
            <option value="JIO">Jio</option>
            <option value="AIRTEL">Airtel</option>
            <option value="VI">Vi</option>
            <option value="BSNL">BSNL</option>
          </select>

          <select
            aria-label="Filter measurements by status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700"
          >
            <option value="">All Test Statuses</option>
            <option value="completed">Completed</option>
            <option value="failed">Failed</option>
            <option value="incomplete">Incomplete</option>
            <option value="signal_only">Signal Only</option>
          </select>
        </div>
      </div>

      {notice && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs font-medium text-amber-900">
          {notice}
        </div>
      )}

      {/* Charts */}
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="min-w-0 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs space-y-3">
          <h2 className="text-sm font-bold text-slate-900">Daily Median Download by Operator (Mbps)</h2>
          {dailyOperatorChartData.length === 0 ? (
            <div className="h-64 flex items-center justify-center text-xs text-slate-500">
              No time-series points available for current filter.
            </div>
          ) : (
            <div className="h-64 w-full min-w-0">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={dailyOperatorChartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="bucket_date" stroke="#64748b" fontSize={11} />
                  <YAxis stroke="#64748b" fontSize={11} unit=" Mbps" />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "#ffffff",
                      borderColor: "#cbd5e1",
                      borderRadius: "0.75rem",
                      fontSize: "12px",
                      color: "#0f172a",
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: "12px" }} />
                  {chartOperators.map((op) => (
                    <Line
                      key={op}
                      type="monotone"
                      dataKey={op}
                      name={`${OPERATOR_THEME[op].label} (Mbps)`}
                      stroke={OPERATOR_THEME[op].hex}
                      strokeWidth={2.5}
                      dot={{ r: 3.5 }}
                      connectNulls
                      isAnimationActive={false}
                    />
                  ))}
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>

        <section className="min-w-0 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs space-y-3">
          <h2 className="text-sm font-bold text-slate-900">Samples by Mobile Operator</h2>
          {operatorChartData.length === 0 ? (
            <div className="h-64 flex items-center justify-center text-xs text-slate-500">
              No operator count summary available yet.
            </div>
          ) : (
            <div className="h-64 w-full min-w-0">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={operatorChartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="operator" stroke="#64748b" fontSize={11} />
                  <YAxis stroke="#64748b" fontSize={11} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "#ffffff",
                      borderColor: "#cbd5e1",
                      borderRadius: "0.75rem",
                      fontSize: "12px",
                      color: "#0f172a",
                    }}
                  />
                  <Bar
                    dataKey="count"
                    name="Observations"
                    radius={[8, 8, 0, 0]}
                    isAnimationActive={false}
                  >
                    {operatorChartData.map((entry) => (
                      <Cell
                        key={entry.operator}
                        fill={OPERATOR_THEME[entry.operator as Operator]?.hex ?? "#0284c7"}
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>
      </div>

      {/* Offline Queue */}
      <section className="min-w-0 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-slate-900">
              Local IndexedDB Queue ({localRecords.length} stored, {pendingCount} pending sync)
            </h2>
            <p className="text-xs text-slate-500">
              Browser speed tests queued here automatically sync to the server with duplicate-safe UUIDs.
            </p>
          </div>
          <button
            type="button"
            disabled={!isOnline || pendingCount === 0 || isSyncing}
            onClick={() => void syncNow()}
            className="rounded-xl border border-sky-200 bg-sky-50 px-3 py-1.5 text-xs font-bold text-sky-700 hover:bg-sky-100 disabled:opacity-50"
          >
            {isSyncing ? "Syncing..." : "Flush Pending Sync"}
          </button>
        </div>

        {localRecords.length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-y border-slate-200 text-slate-500">
                <tr>
                  <th className="px-3 py-2 font-semibold">Client ID</th>
                  <th className="px-3 py-2 font-semibold">Operator</th>
                  <th className="px-3 py-2 font-semibold">Throughput</th>
                  <th className="px-3 py-2 font-semibold">Sync State</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {localRecords.map((rec) => (
                  <tr key={rec.client_measurement_id}>
                    <td className="px-3 py-2 font-mono text-[11px] text-slate-500">
                      {rec.client_measurement_id.slice(0, 14)}...
                    </td>
                    <td className="px-3 py-2">
                      <OperatorBadge operator={rec.payload.operator} compact />{" "}
                      <span className="ml-1 font-mono text-slate-500">{rec.payload.network_type}</span>
                    </td>
                    <td className="px-3 py-2 font-semibold text-slate-900">
                      {rec.payload.download_mbps?.toFixed(1) ?? "—"} / {rec.payload.upload_mbps?.toFixed(1) ?? "—"} Mbps
                    </td>
                    <td className="px-3 py-2 font-semibold capitalize text-emerald-700">
                      {rec.sync_status}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Raw Observations */}
      <section className="min-w-0 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-slate-900">Raw Measurements Explorer (Latest 50)</h2>
          <span className="text-xs text-slate-500">{history?.methodology_note}</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-y border-slate-200 text-slate-500">
              <tr>
                <th className="px-3 py-2.5 font-semibold">Operator</th>
                <th className="px-3 py-2.5 font-semibold">Band</th>
                <th className="px-3 py-2.5 font-semibold">Signal</th>
                <th className="px-3 py-2.5 font-semibold">DL (Mbps)</th>
                <th className="px-3 py-2.5 font-semibold">UL (Mbps)</th>
                <th className="px-3 py-2.5 font-semibold">Ping</th>
                <th className="px-3 py-2.5 font-semibold">Dataset</th>
                <th className="px-3 py-2.5 font-semibold">Timestamp</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {measurements.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-3 py-6 text-center text-slate-500">
                    No raw measurements available.
                  </td>
                </tr>
              ) : (
                measurements.map((m) => (
                  <tr key={m.id} className="hover:bg-slate-50/70">
                    <td className="px-3 py-2">
                      <OperatorBadge operator={m.operator} compact />
                    </td>
                    <td className="px-3 py-2 font-mono text-slate-600">{m.network_type}</td>
                    <td className="px-3 py-2">
                      <SignalBars signalDbm={m.signal_value} />
                    </td>
                    <td className="px-3 py-2 font-bold text-slate-900">
                      {m.download_mbps !== null ? m.download_mbps.toFixed(1) : "—"}
                    </td>
                    <td className="px-3 py-2">
                      {m.upload_mbps !== null ? m.upload_mbps.toFixed(1) : "—"}
                    </td>
                    <td className="px-3 py-2">
                      {m.ping_ms !== null ? `${m.ping_ms.toFixed(0)} ms` : "—"}
                    </td>
                    <td className="px-3 py-2">
                      <SourceDatasetBadge
                        badge={m.source_type === "external_verified" ? "reference_baseline" : "measured"}
                      />
                    </td>
                    <td className="px-3 py-2 text-slate-500">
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
