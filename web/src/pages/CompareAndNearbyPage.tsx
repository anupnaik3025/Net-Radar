import { useEffect, useState } from "react";
import { ConfidenceBadge, PerformanceBadge } from "../components/StatusBadge";
import {
  fetchAreaOperators,
  fetchAreas,
  fetchNearbyNetworks,
  NetRadarApiError,
} from "../services/apiClient";
import type {
  AreaOperatorsResponse,
  AreaSummary,
  NearbyResponse,
  Operator,
} from "../types/netradar";

export function CompareAndNearbyPage() {
  const [areas, setAreas] = useState<AreaSummary[]>([]);
  const [selectedAreaId, setSelectedAreaId] = useState<string>("");
  const [comparison, setComparison] = useState<AreaOperatorsResponse | null>(null);
  const [lat, setLat] = useState("12.9716");
  const [lon, setLon] = useState("77.5946");
  const [radiusKm, setRadiusKm] = useState("5");
  const [operatorFilter, setOperatorFilter] = useState<Operator | "">("");
  const [nearby, setNearby] = useState<NearbyResponse | null>(null);
  const [loadingNearby, setLoadingNearby] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function loadAreas() {
      try {
        const res = await fetchAreas();
        if (cancelled) return;
        setAreas(res.items);
        if (res.items.length > 0) {
          setSelectedAreaId(res.items[0].area_id);
          setLat(String(res.items[0].centroid_lat));
          setLon(String(res.items[0].centroid_lon));
        }
      } catch (err) {
        if (!cancelled) {
          setErrorMsg(
            err instanceof NetRadarApiError ? err.message : "Failed to load areas for comparison."
          );
        }
      }
    }
    void loadAreas();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!selectedAreaId) {
      setComparison(null);
      return;
    }
    let cancelled = false;
    async function loadCmp() {
      try {
        const res = await fetchAreaOperators(selectedAreaId);
        if (!cancelled) setComparison(res);
      } catch {
        if (!cancelled) setComparison(null);
      }
    }
    void loadCmp();
    return () => {
      cancelled = true;
    };
  }, [selectedAreaId]);

  async function searchNearby() {
    setErrorMsg(null);
    const parsedLat = lat.trim() ? Number(lat) : Number.NaN;
    const parsedLon = lon.trim() ? Number(lon) : Number.NaN;
    if (
      !Number.isFinite(parsedLat) ||
      !Number.isFinite(parsedLon) ||
      parsedLat < -90 ||
      parsedLat > 90 ||
      parsedLon < -180 ||
      parsedLon > 180
    ) {
      setErrorMsg("Enter valid finite coordinates (Latitude -90..90, Longitude -180..180).");
      return;
    }
    setLoadingNearby(true);
    try {
      const res = await fetchNearbyNetworks({
        lat: parsedLat,
        lon: parsedLon,
        radius_km: Number(radiusKm),
        operator: operatorFilter,
      });
      setNearby(res);
    } catch (err) {
      setErrorMsg(err instanceof NetRadarApiError ? err.message : "Nearby search failed.");
    } finally {
      setLoadingNearby(false);
    }
  }

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold text-white">Operator Comparison & Nearby Discovery</h1>
        <p className="text-sm text-slate-400">
          Compare Jio, Airtel, Vi, and BSNL using median observations and search nearby cells for stronger measured networks.
        </p>
      </div>

      {errorMsg && (
        <div className="rounded-xl border border-amber-500/40 bg-amber-950/40 p-3 text-xs text-amber-200">
          {errorMsg}
        </div>
      )}

      {/* Operator Comparison */}
      <section className="rounded-xl border border-slate-800 bg-slate-900/60 p-5 space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-base font-semibold text-white">
              Area Operator Comparison (Jio · Airtel · Vi · BSNL)
            </h2>
            <p className="text-xs text-slate-400">
              Operators without sufficient valid samples display <strong>Insufficient data</strong>.
            </p>
          </div>
          <select
            aria-label="Select area cell"
            value={selectedAreaId}
            onChange={(e) => setSelectedAreaId(e.target.value)}
            className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
          >
            {areas.length === 0 ? (
              <option value="">No measured areas yet</option>
            ) : (
              areas.map((a) => (
                <option key={a.area_id} value={a.area_id}>
                  {a.display_name || a.area_key} ({a.measurement_count} obs)
                </option>
              ))
            )}
          </select>
        </div>

        {!comparison ? (
          <div className="rounded-lg border border-dashed border-slate-700 p-6 text-center text-xs text-slate-400">
            Select or record measurements in an area cell to compare Jio, Airtel, Vi, and BSNL.
          </div>
        ) : (
          <div className="space-y-3">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {comparison.operators.map((op) => (
                <div
                  key={op.operator}
                  className="rounded-xl border border-slate-800 bg-slate-950/80 p-4 space-y-2.5"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-bold text-white">{op.operator}</span>
                    <span className="text-[11px] text-slate-400">{op.measurement_count} obs</span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <PerformanceBadge category={op.performance_category} />
                    <ConfidenceBadge category={op.confidence_category} />
                  </div>
                  {op.status === "insufficient_data" ? (
                    <p className="text-xs text-slate-400 pt-1">
                      Insufficient data — cannot rank or claim performance for {op.operator} in this cell.
                    </p>
                  ) : (
                    <div className="space-y-1 text-xs text-slate-300 font-mono pt-1">
                      <div>Download: {op.median_download_mbps?.toFixed(1) ?? "—"} Mbps</div>
                      <div>Upload: {op.median_upload_mbps?.toFixed(1) ?? "—"} Mbps</div>
                      <div>Ping: {op.median_ping_ms?.toFixed(0) ?? "—"} ms</div>
                      <div>Jitter: {op.median_jitter_ms?.toFixed(1) ?? "—"} ms</div>
                      <div className="text-[11px] font-sans text-slate-400 pt-1">
                        {op.freshness_label}
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
            <p className="text-[11px] text-slate-400">{comparison.methodology_disclaimer}</p>
          </div>
        )}
      </section>

      {/* Nearby Network Search */}
      <section className="rounded-xl border border-slate-800 bg-slate-900/60 p-5 space-y-4">
        <div>
          <h2 className="text-base font-semibold text-white">Best Network Nearby</h2>
          <p className="text-xs text-slate-400">
            Search nearby spatial cells within a configurable radius based strictly on recorded observations.
          </p>
        </div>

        <div className="grid gap-3 sm:grid-cols-5 items-end">
          <label className="block text-xs">
            <span className="text-slate-400">Latitude</span>
            <input
              value={lat}
              onChange={(e) => setLat(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white font-mono"
            />
          </label>
          <label className="block text-xs">
            <span className="text-slate-400">Longitude</span>
            <input
              value={lon}
              onChange={(e) => setLon(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white font-mono"
            />
          </label>
          <label className="block text-xs">
            <span className="text-slate-400">Radius (km)</span>
            <select
              value={radiusKm}
              onChange={(e) => setRadiusKm(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
            >
              <option value="1">1 km</option>
              <option value="3">3 km</option>
              <option value="5">5 km</option>
              <option value="10">10 km</option>
              <option value="25">25 km</option>
            </select>
          </label>
          <label className="block text-xs">
            <span className="text-slate-400">Operator Filter</span>
            <select
              value={operatorFilter}
              onChange={(e) => setOperatorFilter(e.target.value as Operator | "")}
              className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
            >
              <option value="">Any Operator</option>
              <option value="JIO">Jio</option>
              <option value="AIRTEL">Airtel</option>
              <option value="VI">Vi</option>
              <option value="BSNL">BSNL</option>
            </select>
          </label>
          <button
            type="button"
            onClick={() => void searchNearby()}
            disabled={loadingNearby}
            className="rounded-lg bg-cyan-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-cyan-400 disabled:opacity-50"
          >
            {loadingNearby ? "Searching..." : "Find Nearby"}
          </button>
        </div>

        {nearby && (
          <div className="space-y-3">
            <div className="text-xs text-slate-300">{nearby.message}</div>
            {nearby.results.length > 0 && (
              <div className="overflow-x-auto rounded-lg border border-slate-800">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-950 text-slate-400">
                    <tr>
                      <th className="px-3 py-2">Area</th>
                      <th className="px-3 py-2">Operator</th>
                      <th className="px-3 py-2">Distance</th>
                      <th className="px-3 py-2">Download</th>
                      <th className="px-3 py-2">Ping</th>
                      <th className="px-3 py-2">Observations</th>
                      <th className="px-3 py-2">Confidence</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800 bg-slate-950/60">
                    {nearby.results.map((r) => (
                      <tr key={`${r.area_id}-${r.operator}`}>
                        <td className="px-3 py-2 text-white">{r.display_name || r.area_key}</td>
                        <td className="px-3 py-2 font-semibold text-cyan-300">{r.operator}</td>
                        <td className="px-3 py-2 font-mono">{r.distance_km} km</td>
                        <td className="px-3 py-2 font-mono text-emerald-300">
                          {r.median_download_mbps.toFixed(1)} Mbps
                        </td>
                        <td className="px-3 py-2 font-mono">
                          {r.median_ping_ms !== null ? `${r.median_ping_ms.toFixed(0)} ms` : "—"}
                        </td>
                        <td className="px-3 py-2 font-mono">{r.measurement_count}</td>
                        <td className="px-3 py-2">
                          <ConfidenceBadge category={r.confidence_category} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
