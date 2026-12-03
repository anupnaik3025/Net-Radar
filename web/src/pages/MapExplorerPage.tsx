import { useEffect, useState } from "react";
import { NetworkMap } from "../components/NetworkMap";
import { ConfidenceBadge, PerformanceBadge } from "../components/StatusBadge";
import { fetchAreaDetail, fetchAreas, NetRadarApiError } from "../services/apiClient";
import { loadCachedAreas, saveCachedAreas } from "../storage/offlineDb";
import type {
  AreaDetailResponse,
  AreaSummary,
  NetworkType,
  Operator,
} from "../types/netradar";

const CITY_PRESETS = [
  { label: "All India", lat: 20.5, lon: 78.5, zoom: 4.3 },
  { label: "Bengaluru", lat: 12.9716, lon: 77.5946, zoom: 12.5 },
  { label: "Mumbai", lat: 19.076, lon: 72.8777, zoom: 12.5 },
  { label: "New Delhi", lat: 28.6139, lon: 77.209, zoom: 12.5 },
  { label: "Hyderabad", lat: 17.385, lon: 78.4867, zoom: 12.5 },
  { label: "Chennai", lat: 13.0827, lon: 80.2707, zoom: 12.5 },
];

export function MapExplorerPage() {
  const [areas, setAreas] = useState<AreaSummary[]>([]);
  const [selectedArea, setSelectedArea] = useState<AreaSummary | null>(null);
  const [detail, setDetail] = useState<AreaDetailResponse | null>(null);
  const [operatorFilter, setOperatorFilter] = useState<Operator | "">("");
  const [networkFilter, setNetworkFilter] = useState<NetworkType | "">("");
  const [daysFilter, setDaysFilter] = useState<string>("");
  const [focusCenter, setFocusCenter] = useState<{ lat: number; lon: number; zoom?: number } | null>(
    null
  );
  const [loading, setLoading] = useState(true);
  const [detailLoading, setDetailLoading] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [methodologyNote, setMethodologyNote] = useState<string>("");

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      setNotice(null);
      let start_date: string | undefined;
      if (daysFilter) {
        const dt = new Date(Date.now() - Number(daysFilter) * 86400_000);
        start_date = dt.toISOString();
      }
      try {
        const res = await fetchAreas({
          operator: operatorFilter,
          network_type: networkFilter,
          start_date,
        });
        if (cancelled) return;
        setAreas(res.items);
        setMethodologyNote(res.methodology_note);
        if (!operatorFilter && !networkFilter && !daysFilter) {
          await saveCachedAreas(res.items);
        }
      } catch (err) {
        if (cancelled) return;
        const cached = await loadCachedAreas();
        setAreas(cached.areas);
        setNotice(
          err instanceof NetRadarApiError
            ? `Live API unavailable (${err.message}); showing cached cells.`
            : "Unable to fetch live map cells."
        );
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [operatorFilter, networkFilter, daysFilter]);

  useEffect(() => {
    if (!selectedArea) {
      setDetail(null);
      return;
    }
    let cancelled = false;
    async function loadDetail() {
      if (!selectedArea) return;
      setDetailLoading(true);
      try {
        const d = await fetchAreaDetail(selectedArea.area_id);
        if (!cancelled) setDetail(d);
      } catch {
        if (!cancelled) setDetail(null);
      } finally {
        if (!cancelled) setDetailLoading(false);
      }
    }
    void loadDetail();
    return () => {
      cancelled = true;
    };
  }, [selectedArea]);

  function locateMe() {
    if (!navigator.geolocation) {
      setNotice("Browser geolocation is not supported on this device.");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setFocusCenter({
          lat: pos.coords.latitude,
          lon: pos.coords.longitude,
          zoom: 13,
        });
      },
      (err) => {
        setNotice(`Location access not granted (${err.message}). Map remains usable without location.`);
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-white">Interactive Network Map</h1>
          <p className="text-sm text-slate-400">
            Click any spatial grid cell to inspect sample count, speed medians, confidence, and operator breakdown.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <select
            aria-label="Filter by operator"
            value={operatorFilter}
            onChange={(e) => setOperatorFilter(e.target.value as Operator | "")}
            className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-slate-100"
          >
            <option value="">All Operators</option>
            <option value="JIO">Jio</option>
            <option value="AIRTEL">Airtel</option>
            <option value="VI">Vi</option>
            <option value="BSNL">BSNL</option>
          </select>

          <select
            aria-label="Filter by network generation"
            value={networkFilter}
            onChange={(e) => setNetworkFilter(e.target.value as NetworkType | "")}
            className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-slate-100"
          >
            <option value="">All Generations</option>
            <option value="5G">5G</option>
            <option value="4G">4G</option>
            <option value="3G">3G</option>
            <option value="2G">2G</option>
          </select>

          <select
            aria-label="Filter by date range"
            value={daysFilter}
            onChange={(e) => setDaysFilter(e.target.value)}
            className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-slate-100"
          >
            <option value="">All Time</option>
            <option value="7">Last 7 Days</option>
            <option value="30">Last 30 Days</option>
          </select>

          <button
            type="button"
            onClick={locateMe}
            className="rounded-lg border border-cyan-500/40 bg-cyan-500/15 px-3 py-1.5 text-xs font-medium text-cyan-200 hover:bg-cyan-500/25"
          >
            Locate Me
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs text-slate-400">Jump to:</span>
        {CITY_PRESETS.map((city) => (
          <button
            key={city.label}
            type="button"
            onClick={() => setFocusCenter({ lat: city.lat, lon: city.lon, zoom: city.zoom })}
            className="rounded-md border border-slate-800 bg-slate-900 px-2.5 py-1 text-xs text-slate-300 hover:border-cyan-500/40 hover:text-white"
          >
            {city.label}
          </button>
        ))}
      </div>

      {notice && (
        <div className="rounded-xl border border-amber-500/40 bg-amber-950/40 p-3 text-xs text-amber-200">
          {notice}
        </div>
      )}

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="lg:col-span-2 space-y-2">
          <NetworkMap
            areas={areas}
            selectedAreaId={selectedArea?.area_id ?? null}
            focusCenter={focusCenter}
            onSelectArea={(area) => {
              setSelectedArea(area);
              setFocusCenter({ lat: area.centroid_lat, lon: area.centroid_lon, zoom: 13.5 });
            }}
          />
          {methodologyNote && (
            <p className="text-xs text-slate-400">{methodologyNote}</p>
          )}
        </div>

        <aside className="rounded-xl border border-slate-800 bg-slate-900/60 p-4 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-white">Area Detail Panel</h2>
            <span className="text-xs text-slate-400">
              {loading ? "Loading..." : `${areas.length} cell(s)`}
            </span>
          </div>

          {!selectedArea ? (
            <div className="space-y-3">
              <p className="text-xs text-slate-400">
                Select a cell on the map or pick an observed cell below to inspect evidence details.
              </p>
              {areas.slice(0, 5).map((area) => (
                <button
                  key={area.area_id}
                  type="button"
                  onClick={() => {
                    setSelectedArea(area);
                    setFocusCenter({ lat: area.centroid_lat, lon: area.centroid_lon, zoom: 13.5 });
                  }}
                  className="w-full text-left rounded-lg border border-slate-800 bg-slate-950/70 p-2.5 hover:border-cyan-500/40"
                >
                  <div className="text-xs font-semibold text-white">
                    {area.display_name || area.area_key}
                  </div>
                  <div className="mt-1 flex items-center justify-between text-[11px] text-slate-400">
                    <span>{area.measurement_count} obs</span>
                    <span>{area.performance_category}</span>
                  </div>
                </button>
              ))}
            </div>
          ) : (
            <div className="space-y-4">
              <div>
                <div className="text-sm font-semibold text-white">
                  {selectedArea.display_name || selectedArea.area_key}
                </div>
                <div className="text-[11px] text-slate-400 font-mono">{selectedArea.area_key}</div>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  <PerformanceBadge category={selectedArea.performance_category} />
                  <ConfidenceBadge category={selectedArea.confidence_category} />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="rounded-lg bg-slate-950 p-2.5 border border-slate-800">
                  <div className="text-slate-400">Median Download</div>
                  <div className="mt-0.5 font-mono font-semibold text-white">
                    {selectedArea.median_download_mbps !== null
                      ? `${selectedArea.median_download_mbps.toFixed(1)} Mbps`
                      : "Suppressed"}
                  </div>
                </div>
                <div className="rounded-lg bg-slate-950 p-2.5 border border-slate-800">
                  <div className="text-slate-400">Median Upload</div>
                  <div className="mt-0.5 font-mono font-semibold text-white">
                    {selectedArea.median_upload_mbps !== null
                      ? `${selectedArea.median_upload_mbps.toFixed(1)} Mbps`
                      : "Suppressed"}
                  </div>
                </div>
                <div className="rounded-lg bg-slate-950 p-2.5 border border-slate-800">
                  <div className="text-slate-400">Median Latency</div>
                  <div className="mt-0.5 font-mono font-semibold text-white">
                    {selectedArea.median_ping_ms !== null
                      ? `${selectedArea.median_ping_ms.toFixed(0)} ms`
                      : "—"}
                  </div>
                </div>
                <div className="rounded-lg bg-slate-950 p-2.5 border border-slate-800">
                  <div className="text-slate-400">Observations</div>
                  <div className="mt-0.5 font-mono font-semibold text-white">
                    {selectedArea.measurement_count}
                  </div>
                </div>
              </div>

              {selectedArea.confidence_reasons.length > 0 && (
                <div>
                  <div className="text-xs font-medium text-slate-300 mb-1">Confidence Basis</div>
                  <ul className="space-y-1 text-[11px] text-slate-400">
                    {selectedArea.confidence_reasons.map((r) => (
                      <li key={r}>• {r}</li>
                    ))}
                  </ul>
                </div>
              )}

              <div>
                <div className="text-xs font-medium text-slate-300 mb-1.5">
                  Operator Breakdown {detailLoading ? "(loading...)" : ""}
                </div>
                {detail && (
                  <div className="space-y-1.5">
                    {detail.operators.map((op) => (
                      <div
                        key={op.operator}
                        className="flex items-center justify-between rounded border border-slate-800 bg-slate-950/70 px-2.5 py-1.5 text-xs"
                      >
                        <span className="font-medium text-white">{op.operator}</span>
                        {op.status === "available" ? (
                          <span className="font-mono text-slate-200">
                            {op.median_download_mbps?.toFixed(1) ?? "—"} Mbps ({op.measurement_count})
                          </span>
                        ) : (
                          <span className="text-slate-400">Insufficient data ({op.measurement_count})</span>
                        )}
                      </div>
                    ))}
                    <div className="text-[11px] text-slate-400 pt-1">
                      User issue reports in this cell: {detail.recent_reports_count}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
