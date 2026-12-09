import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { LocationSearchInput } from "../components/LocationSearchInput";
import { NetworkMap } from "../components/NetworkMap";
import {
  ConfidenceBadge,
  OPERATOR_THEME,
  OperatorBadge,
  PerformanceBadge,
  SignalBars,
  SourceDatasetBadge,
} from "../components/StatusBadge";
import {
  fetchAreas,
  lookupAreaByCoordinate,
  NetRadarApiError,
} from "../services/apiClient";
import { requestSafeCurrentPosition } from "../services/geolocation";
import { loadCachedAreas, saveCachedAreas } from "../storage/offlineDb";
import type {
  AreaLookupResponse,
  AreaSummary,
  NetworkType,
  Operator,
} from "../types/netradar";

const QUICK_HUBS = [
  { label: "All India", lat: 20.5, lon: 78.5, zoom: 4.5, inspect: false },
  { label: "MG Road Bengaluru", lat: 12.9756, lon: 77.6066, zoom: 13.5, inspect: true },
  { label: "Indiranagar", lat: 12.9784, lon: 77.6408, zoom: 13.5, inspect: true },
  { label: "Mysuru", lat: 12.3052, lon: 76.6552, zoom: 13.2, inspect: true },
  { label: "Bandra Mumbai", lat: 19.0596, lon: 72.8295, zoom: 13.2, inspect: true },
  { label: "Connaught Place", lat: 28.6315, lon: 77.2167, zoom: 13.2, inspect: true },
  { label: "HITEC City", lat: 17.4435, lon: 78.3772, zoom: 13.2, inspect: true },
  { label: "Chennai T. Nagar", lat: 13.0418, lon: 80.2341, zoom: 13.2, inspect: true },
  { label: "Hinjewadi Pune", lat: 18.5913, lon: 73.7389, zoom: 13.2, inspect: true },
];

export function MapExplorerPage() {
  const [searchParams] = useSearchParams();
  const [areas, setAreas] = useState<AreaSummary[]>([]);
  const [selectedAreaId, setSelectedAreaId] = useState<string | null>(null);
  const [lookup, setLookup] = useState<AreaLookupResponse | null>(null);
  const [inspectedLabel, setInspectedLabel] = useState<string>("");
  const [operatorFilter, setOperatorFilter] = useState<Operator | "">("");
  const [networkFilter, setNetworkFilter] = useState<NetworkType | "">("");
  const [daysFilter, setDaysFilter] = useState<string>("");
  const [colorMode, setColorMode] = useState<"performance" | "operator">("performance");
  const [focusCenter, setFocusCenter] = useState<{ lat: number; lon: number; zoom?: number } | null>(null);
  const [userLocation, setUserLocation] = useState<{ lat: number; lon: number; accuracyM?: number } | null>(null);
  const [inspectedLocation, setInspectedLocation] = useState<{ lat: number; lon: number; label?: string } | null>(null);
  const [loading, setLoading] = useState(true);
  const [lookupLoading, setLookupLoading] = useState(false);
  const [locatingGps, setLocatingGps] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [methodologyNote, setMethodologyNote] = useState<string>("");

  async function inspectCoordinate(
    lat: number,
    lon: number,
    options?: { label?: string; zoom?: number; areaId?: string | null }
  ) {
    setNotice(null);
    setLookupLoading(true);
    setInspectedLocation({ lat, lon, label: options?.label });
    if (options?.label) setInspectedLabel(options.label);
    if (options?.zoom) setFocusCenter({ lat, lon, zoom: options.zoom });
    if (options?.areaId !== undefined) setSelectedAreaId(options.areaId);

    try {
      const res = await lookupAreaByCoordinate({ lat, lon, radius_km: 15 });
      setLookup(res);
      if (res.area) {
        setSelectedAreaId(res.area.area_id);
        setInspectedLabel(res.area.display_name || options?.label || res.target_area_key);
      } else if (!options?.label) {
        setSelectedAreaId(null);
        setInspectedLabel(`Custom Pin (${lat.toFixed(4)}, ${lon.toFixed(4)})`);
      } else {
        setSelectedAreaId(null);
      }
    } catch {
      setNotice("Live lookup unavailable offline; select a cached area polygon directly on the map.");
    } finally {
      setLookupLoading(false);
    }
  }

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
            : "Offline cache active — displaying stored area snapshots."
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

  // Honor URL search params (?lat=...&lon=...&label=...) on mount / navigation
  useEffect(() => {
    const qLat = Number(searchParams.get("lat"));
    const qLon = Number(searchParams.get("lon"));
    const qLabel = searchParams.get("label") || "";
    if (searchParams.has("lat") && Number.isFinite(qLat) && Number.isFinite(qLon)) {
      void inspectCoordinate(qLat, qLon, {
        label: qLabel || `Selected Spot (${qLat.toFixed(4)}, ${qLon.toFixed(4)})`,
        zoom: 13.5,
      });
    }
  }, [searchParams]);

  async function locateMyPresentPosition() {
    setLocatingGps(true);
    setNotice(null);
    try {
      const fix = await requestSafeCurrentPosition(4500);
      setUserLocation({ lat: fix.lat, lon: fix.lon, accuracyM: fix.accuracyM });
      await inspectCoordinate(fix.lat, fix.lon, {
        label: "Your Present Location (GPS)",
        zoom: 13.5,
      });
    } catch (err) {
      setNotice(
        err instanceof Error
          ? `${err.message} Search any area above or click directly on the map.`
          : "Location permission unavailable. Search any area above or click the map directly."
      );
    } finally {
      setLocatingGps(false);
    }
  }

  const activeLat = lookup?.query_lat ?? inspectedLocation?.lat ?? 12.9756;
  const activeLon = lookup?.query_lon ?? inspectedLocation?.lon ?? 77.6066;
  const activeLabel = inspectedLabel || lookup?.area?.display_name || "Bengaluru";

  return (
    <div className="space-y-5">
      {/* Top Command Bar */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-xs space-y-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">
              Live Multi-Operator Network Map
            </h1>
            <p className="text-sm text-slate-600 mt-0.5">
              Inspect Jio, Airtel, Vi &amp; BSNL signal strength (dBm), 5G/4G speeds across areas, or check your present GPS location.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void locateMyPresentPosition()}
              disabled={locatingGps}
              className="inline-flex items-center gap-1.5 rounded-xl bg-sky-600 px-3.5 py-2 text-xs font-bold text-white shadow-xs hover:bg-sky-700 disabled:opacity-60 cursor-pointer"
            >
              <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2">
                <circle cx="12" cy="12" r="3" />
                <path d="M12 2v3m0 14v3M2 12h3m14 0h3" strokeLinecap="round" />
              </svg>
              {locatingGps ? "Locating GPS..." : "My Present Location"}
            </button>

            <div className="inline-flex rounded-xl border border-slate-200 bg-slate-100 p-0.5 text-xs font-semibold">
              <button
                type="button"
                aria-pressed={colorMode === "performance"}
                onClick={() => setColorMode("performance")}
                className={`rounded-lg px-2.5 py-1.5 transition cursor-pointer ${
                  colorMode === "performance"
                    ? "bg-white text-slate-900 shadow-2xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                Speed View
              </button>
              <button
                type="button"
                aria-pressed={colorMode === "operator"}
                onClick={() => setColorMode("operator")}
                className={`rounded-lg px-2.5 py-1.5 transition cursor-pointer ${
                  colorMode === "operator"
                    ? "bg-white text-slate-900 shadow-2xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                Best Operator View
              </button>
            </div>
          </div>
        </div>

        {/* Search + Filter row */}
        <div className="grid gap-3 lg:grid-cols-12 items-center">
          <div className="lg:col-span-6">
            <LocationSearchInput
              onSelectLocation={(loc) => {
                void inspectCoordinate(loc.latitude, loc.longitude, {
                  label: loc.display_name,
                  zoom: 13.5,
                });
              }}
            />
          </div>

          <div className="lg:col-span-6 flex flex-wrap gap-2 lg:justify-end">
            <select
              aria-label="Filter by operator"
              value={operatorFilter}
              onChange={(e) => setOperatorFilter(e.target.value as Operator | "")}
              className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 focus:border-sky-500 focus:outline-none"
            >
              <option value="">All 4 Operators</option>
              <option value="JIO">Jio Only</option>
              <option value="AIRTEL">Airtel Only</option>
              <option value="VI">Vi Only</option>
              <option value="BSNL">BSNL Only</option>
            </select>

            <select
              aria-label="Filter by network generation"
              value={networkFilter}
              onChange={(e) => setNetworkFilter(e.target.value as NetworkType | "")}
              className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 focus:border-sky-500 focus:outline-none"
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
              className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 focus:border-sky-500 focus:outline-none"
            >
              <option value="">All Time</option>
              <option value="7">Last 7 Days</option>
              <option value="30">Last 30 Days</option>
            </select>
          </div>
        </div>

        {/* Quick location chips */}
        <div className="flex flex-wrap items-center gap-1.5 pt-1">
          <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-400 mr-1">
            Quick Check:
          </span>
          {QUICK_HUBS.map((hub) => (
            <button
              key={hub.label}
              type="button"
              onClick={() => {
                if (hub.inspect) {
                  void inspectCoordinate(hub.lat, hub.lon, { label: hub.label, zoom: hub.zoom });
                } else {
                  setInspectedLocation(null);
                  setSelectedAreaId(null);
                  setLookup(null);
                  setFocusCenter({ lat: hub.lat, lon: hub.lon, zoom: hub.zoom });
                }
              }}
              className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 hover:border-sky-300 hover:bg-sky-50 hover:text-sky-700 transition"
            >
              {hub.label}
            </button>
          ))}
        </div>
      </section>

      {notice && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs font-medium text-amber-900">
          {notice}
        </div>
      )}

      {/* Map + Signal Command Inspector */}
      <div className="grid gap-5 lg:grid-cols-12 items-start">
        <div className="min-w-0 w-full lg:col-span-7 xl:col-span-8 space-y-2.5">
          <NetworkMap
            areas={areas}
            selectedAreaId={selectedAreaId}
            focusCenter={focusCenter}
            colorMode={colorMode}
            userLocation={userLocation}
            inspectedLocation={inspectedLocation}
            onSelectArea={(area) => {
              void inspectCoordinate(area.centroid_lat, area.centroid_lon, {
                label: area.display_name || area.area_key,
                zoom: 13.5,
                areaId: area.area_id,
              });
            }}
            onMapClick={(lat, lon) => {
              void inspectCoordinate(lat, lon);
            }}
          />

          <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-xs text-slate-500">
            <span>
              {loading
                ? "Loading spatial coverage grid..."
                : `Showing ${areas.length} aggregated 500m grid zone(s) across India.`}
            </span>
            <span className="truncate">{methodologyNote}</span>
          </div>
        </div>

        {/* Right Side Panel: All Operators & Signal Lookup */}
        <aside className="min-w-0 w-full lg:col-span-5 xl:col-span-4 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-xs space-y-4">
          {lookupLoading ? (
            <div className="py-12 text-center space-y-2">
              <div className="mx-auto h-7 w-7 animate-spin rounded-full border-2 border-sky-600 border-t-transparent" />
              <div className="text-xs font-medium text-slate-500">
                Checking operator signals &amp; nearby coverage...
              </div>
            </div>
          ) : !lookup ? (
            <div className="space-y-4">
              <div>
                <span className="inline-flex items-center rounded-full bg-sky-50 border border-sky-200 px-2.5 py-0.5 text-[11px] font-semibold text-sky-700">
                  Location Signal Inspector
                </span>
                <h2 className="mt-2 text-lg font-bold text-slate-900">
                  Check Any Area on the Map
                </h2>
                <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                  Search any city or neighborhood above, click <strong>My Present Location</strong>, or click any zone or street directly on the map to compare <strong>Jio</strong>, <strong>Airtel</strong>, <strong>Vi</strong>, and <strong>BSNL</strong>.
                </p>
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-2">
                <div className="text-xs font-bold text-slate-800">
                  Top Mapped Hotspots ({areas.slice(0, 5).length})
                </div>
                <div className="space-y-1.5">
                  {areas.slice(0, 5).map((area) => (
                    <button
                      key={area.area_id}
                      type="button"
                      onClick={() =>
                        void inspectCoordinate(area.centroid_lat, area.centroid_lon, {
                          label: area.display_name || area.area_key,
                          zoom: 13.5,
                          areaId: area.area_id,
                        })
                      }
                      className="flex w-full items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-left hover:border-sky-300 hover:bg-sky-50/40 transition"
                    >
                      <div className="min-w-0">
                        <div className="truncate text-xs font-semibold text-slate-900">
                          {area.display_name || area.area_key}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {area.median_download_mbps ? `${area.median_download_mbps.toFixed(1)} Mbps` : "Low samples"} ·{" "}
                          {area.best_operator ? `Best: ${area.best_operator}` : `${area.measurement_count} obs`}
                        </div>
                      </div>
                      <SignalBars signalDbm={area.median_signal_dbm} showValue={false} />
                    </button>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Location Header */}
              <div className="border-b border-slate-200 pb-3 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="text-[11px] font-mono text-slate-500">
                      {lookup.query_lat.toFixed(4)}, {lookup.query_lon.toFixed(4)} · {lookup.target_area_key}
                    </div>
                    <h2 className="text-base font-extrabold text-slate-900 leading-snug break-words mt-0.5">
                      {activeLabel}
                    </h2>
                  </div>
                  <div className="shrink-0">
                    {lookup.area && <SourceDatasetBadge badge={lookup.area.source_badge} />}
                  </div>
                </div>

                {lookup.area ? (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <PerformanceBadge category={lookup.area.performance_category} />
                    <ConfidenceBadge category={lookup.area.confidence_category} />
                    <span className="rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-semibold text-slate-600">
                      {lookup.area.measurement_count} samples
                    </span>
                  </div>
                ) : (
                  <div className="rounded-xl border border-amber-200 bg-amber-50 p-2.5 text-xs text-amber-900">
                    {lookup.recommendation_note}
                  </div>
                )}

                {lookup.best_operator && (
                  <div
                    className="rounded-xl border p-2.5 flex items-center justify-between gap-2"
                    style={{
                      backgroundColor: "#F0FDF4",
                      borderColor: "#BBF7D0",
                    }}
                  >
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold text-emerald-800">Strongest Operator Here:</span>
                      <OperatorBadge operator={lookup.best_operator} />
                    </div>
                    <span
                      className="text-xs font-bold"
                      style={{ color: OPERATOR_THEME[lookup.best_operator].hex }}
                    >
                      Recommended
                    </span>
                  </div>
                )}
              </div>

              {/* All 4 Operators Breakdown */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                    All Operators Signal &amp; Speed
                  </h3>
                  <span className="text-[11px] text-slate-400">
                    {lookup.recent_reports_count} issue report(s)
                  </span>
                </div>

                <div className="space-y-2">
                  {lookup.operators.map((op) => {
                    const isWinner = lookup.best_operator === op.operator;
                    const nets = Object.entries(op.network_distribution)
                      .map(([k, v]) => `${k} (${v})`)
                      .join(", ");
                    return (
                      <div
                        key={op.operator}
                        className={`rounded-xl border p-3 transition ${
                          isWinner
                            ? "border-emerald-300 bg-emerald-50/40"
                            : "border-slate-200 bg-slate-50/70"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <OperatorBadge operator={op.operator} />
                            {isWinner && (
                              <span className="rounded bg-emerald-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
                                BEST
                              </span>
                            )}
                          </div>
                          <SignalBars signalDbm={op.median_signal_dbm} quality={op.signal_quality} />
                        </div>

                        {op.status === "insufficient_data" ? (
                          <div className="mt-2 flex items-center justify-between text-[11px] text-slate-500">
                            <span>Insufficient samples in this 500m cell</span>
                            <span className="font-mono">{op.measurement_count} obs</span>
                          </div>
                        ) : (
                          <div className="mt-2.5 grid grid-cols-3 gap-2 text-xs">
                            <div className="rounded-lg bg-white border border-slate-200/80 px-2 py-1.5">
                              <div className="text-[10px] text-slate-400">Download</div>
                              <div className="font-bold text-slate-900">
                                {op.median_download_mbps?.toFixed(1) ?? "—"} <span className="text-[10px] font-normal">Mbps</span>
                              </div>
                            </div>
                            <div className="rounded-lg bg-white border border-slate-200/80 px-2 py-1.5">
                              <div className="text-[10px] text-slate-400">Upload</div>
                              <div className="font-bold text-slate-900">
                                {op.median_upload_mbps?.toFixed(1) ?? "—"} <span className="text-[10px] font-normal">Mbps</span>
                              </div>
                            </div>
                            <div className="rounded-lg bg-white border border-slate-200/80 px-2 py-1.5">
                              <div className="text-[10px] text-slate-400">Ping</div>
                              <div className="font-bold text-slate-900">
                                {op.median_ping_ms?.toFixed(0) ?? "—"} <span className="text-[10px] font-normal">ms</span>
                              </div>
                            </div>
                          </div>
                        )}

                        {op.status === "available" && (
                          <div className="mt-1.5 flex items-center justify-between text-[10px] text-slate-500">
                            <span>{nets || "Mixed bands"} · {op.measurement_count} samples</span>
                            <span>{op.freshness_label}</span>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Nearby Stronger Cells if any */}
              {lookup.nearby_areas.length > 0 && !lookup.exact_match && (
                <div className="space-y-1.5 pt-1">
                  <div className="text-xs font-bold uppercase tracking-wider text-slate-500">
                    Closest Measured Areas (Within 15 km)
                  </div>
                  <div className="space-y-1.5 max-h-44 overflow-y-auto pr-1">
                    {lookup.nearby_areas.slice(0, 4).map((near) => (
                      <button
                        key={`${near.area_key}-${near.operator}`}
                        type="button"
                        onClick={() =>
                          void inspectCoordinate(near.centroid_lat, near.centroid_lon, {
                            label: near.display_name || near.area_key,
                            zoom: 13.5,
                            areaId: near.area_id,
                          })
                        }
                        className="flex w-full items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-left text-xs hover:border-sky-300 hover:bg-sky-50"
                      >
                        <div className="min-w-0">
                          <div className="truncate font-semibold text-slate-800">
                            {near.display_name || near.area_key}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {near.distance_km} km away · {near.operator} · {near.median_download_mbps.toFixed(1)} Mbps
                          </div>
                        </div>
                        <SignalBars signalDbm={near.median_signal_dbm} showValue={false} />
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Contextual Quick Actions */}
              <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-200">
                <Link
                  to={`/speed-test?lat=${activeLat.toFixed(5)}&lon=${activeLon.toFixed(5)}&label=${encodeURIComponent(activeLabel)}`}
                  className="inline-flex items-center justify-center rounded-xl bg-sky-600 px-3 py-2 text-xs font-bold text-white hover:bg-sky-700 text-center"
                >
                  Run Speed Test Here
                </Link>
                <Link
                  to={`/reports?lat=${activeLat.toFixed(5)}&lon=${activeLon.toFixed(5)}&label=${encodeURIComponent(activeLabel)}`}
                  className="inline-flex items-center justify-center rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 text-center"
                >
                  Report Issue Here
                </Link>
              </div>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
