import { useCallback, useEffect, useMemo, useRef, useState } from "react";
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
import { fetchAreaDetail, fetchAreas, lookupAreaByCoordinate } from "../services/apiClient";
import { requestSafeCurrentPosition } from "../services/geolocation";
import {
  describeLatency,
  describeSignalBars,
  describeSpeedForPeople,
} from "../services/networkInsights";
import type {
  AreaDetailResponse,
  AreaLookupResponse,
  AreaSummary,
  NetworkType,
  Operator,
} from "../types/netradar";

const OPERATOR_FILTERS: Array<{ value: "" | Operator; label: string; dot?: string }> = [
  { value: "", label: "All Networks" },
  { value: "JIO", label: "Jio", dot: OPERATOR_THEME.JIO.hex },
  { value: "AIRTEL", label: "Airtel", dot: OPERATOR_THEME.AIRTEL.hex },
  { value: "VI", label: "Vi", dot: OPERATOR_THEME.VI.hex },
  { value: "BSNL", label: "BSNL", dot: OPERATOR_THEME.BSNL.hex },
];

const QUICK_HUBS: Array<{ label: string; lat: number; lon: number; zoom: number; country?: string }> = [
  { label: "World View", lat: 20.0, lon: 15.0, zoom: 1.8 },
  { label: "India Overview", lat: 21.0, lon: 78.0, zoom: 4.1 },
  { label: "Bengaluru", lat: 12.9716, lon: 77.5946, zoom: 12.2 },
  { label: "Gokarna", lat: 14.5479, lon: 74.3188, zoom: 13.0 },
  { label: "Mumbai", lat: 19.076, lon: 72.8777, zoom: 11.8 },
  { label: "Delhi", lat: 28.6139, lon: 77.209, zoom: 11.8 },
  { label: "Hyderabad", lat: 17.385, lon: 78.4867, zoom: 12.0 },
  { label: "Chennai", lat: 13.0827, lon: 80.2707, zoom: 12.0 },
  { label: "London", lat: 51.5074, lon: -0.1278, zoom: 11.8 },
  { label: "New York", lat: 40.7128, lon: -74.006, zoom: 11.8 },
  { label: "Tokyo", lat: 35.6762, lon: 139.6503, zoom: 11.8 },
  { label: "Singapore", lat: 1.3521, lon: 103.8198, zoom: 12.0 },
];

function toneClasses(tone: "emerald" | "sky" | "amber" | "rose" | "slate"): string {
  switch (tone) {
    case "emerald":
      return "border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/90 dark:bg-emerald-950/40 text-emerald-900 dark:text-emerald-100";
    case "sky":
      return "border-sky-200 dark:border-sky-800/70 bg-sky-50/90 dark:bg-sky-950/40 text-sky-900 dark:text-sky-100";
    case "amber":
      return "border-amber-200 dark:border-amber-800/70 bg-amber-50/90 dark:bg-amber-950/40 text-amber-900 dark:text-amber-100";
    case "rose":
      return "border-rose-200 dark:border-rose-800/70 bg-rose-50/90 dark:bg-rose-950/40 text-rose-900 dark:text-rose-100";
    default:
      return "border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 text-slate-900 dark:text-slate-100";
  }
}

export function MapExplorerPage() {
  const [searchParams] = useSearchParams();
  const [areas, setAreas] = useState<AreaSummary[]>([]);
  const [operatorFilter, setOperatorFilter] = useState<"" | Operator>("");
  const [networkFilter, setNetworkFilter] = useState<"" | NetworkType>("");
  const [colorMode, setColorMode] = useState<"performance" | "operator">("performance");
  const [selectedAreaId, setSelectedAreaId] = useState<string | null>(null);
  const [areaDetail, setAreaDetail] = useState<AreaDetailResponse | null>(null);
  const [locationLookup, setLocationLookup] = useState<AreaLookupResponse | null>(null);
  const [inspectedLocation, setInspectedLocation] = useState<{
    lat: number;
    lon: number;
    label?: string;
    placeType?: string | null;
  } | null>(null);
  const [focusCenter, setFocusCenter] = useState<{ lat: number; lon: number; zoom?: number } | null>(null);
  const [mapCenter, setMapCenter] = useState<{ lat: number; lon: number }>({
    lat: 12.9716,
    lon: 77.5946,
  });
  const [userLocation, setUserLocation] = useState<{
    lat: number;
    lon: number;
    accuracyM?: number;
  } | null>(null);
  const [locating, setLocating] = useState(false);
  const [locationNotice, setLocationNotice] = useState<string | null>(null);
  const [loadingAreas, setLoadingAreas] = useState(true);
  const [loadingInspect, setLoadingInspect] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const lookupAbortRef = useRef<AbortController | null>(null);
  const initialQueryAppliedRef = useRef(false);

  const loadAreas = useCallback(async () => {
    setLoadingAreas(true);
    setError(null);
    try {
      const resp = await fetchAreas({
        operator: operatorFilter,
        network_type: networkFilter,
      });
      setAreas(resp.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load coverage zones.");
    } finally {
      setLoadingAreas(false);
    }
  }, [operatorFilter, networkFilter]);

  useEffect(() => {
    void loadAreas();
  }, [loadAreas]);

  const inspectCoordinate = useCallback(
    async (
      lat: number,
      lon: number,
      label?: string,
      zoom?: number,
      placeType?: string | null
    ) => {
      lookupAbortRef.current?.abort();
      const controller = new AbortController();
      lookupAbortRef.current = controller;

      setInspectedLocation({ lat, lon, label, placeType });
      setFocusCenter({ lat, lon, zoom: zoom ?? 13.5 });
      setLoadingInspect(true);
      try {
        const lookup = await lookupAreaByCoordinate({ lat, lon, radius_km: 25 }, controller.signal);
        if (controller.signal.aborted) return;
        setLocationLookup(lookup);
        if (lookup.area) {
          setSelectedAreaId(lookup.area.area_id);
          setAreaDetail({
            area: lookup.area,
            operators: lookup.operators,
            regional_carriers: lookup.regional_carriers,
            recent_reports_count: lookup.recent_reports_count,
            methodology_disclaimer: lookup.recommendation_note,
          });
        } else {
          setSelectedAreaId(null);
          setAreaDetail(null);
        }
      } catch (err) {
        if ((err as { name?: string })?.name === "AbortError") return;
        setLocationNotice(
          err instanceof Error ? err.message : "Unable to look up signals at this location right now."
        );
      } finally {
        if (!controller.signal.aborted) {
          setLoadingInspect(false);
        }
      }
    },
    []
  );

  useEffect(() => {
    if (initialQueryAppliedRef.current) return;
    initialQueryAppliedRef.current = true;
    const rawLat = Number(searchParams.get("lat"));
    const rawLon = Number(searchParams.get("lon"));
    if (Number.isFinite(rawLat) && Number.isFinite(rawLon) && Math.abs(rawLat) <= 90 && Math.abs(rawLon) <= 180 && (rawLat !== 0 || rawLon !== 0)) {
      const label = searchParams.get("place") || undefined;
      void inspectCoordinate(rawLat, rawLon, label, 13.5);
    }
  }, [inspectCoordinate, searchParams]);

  const handleSelectArea = useCallback(async (area: AreaSummary) => {
    lookupAbortRef.current?.abort();
    setSelectedAreaId(area.area_id);
    setInspectedLocation({
      lat: area.centroid_lat,
      lon: area.centroid_lon,
      label: area.display_name ?? area.area_key,
      placeType: "Mapped Zone",
    });
    setLocationLookup(null);
    setLoadingInspect(true);
    try {
      const [detail, lookup] = await Promise.all([
        fetchAreaDetail(area.area_id),
        lookupAreaByCoordinate({ lat: area.centroid_lat, lon: area.centroid_lon, radius_km: 25 }),
      ]);
      setAreaDetail(detail);
      setLocationLookup(lookup);
    } catch {
      setAreaDetail(null);
    } finally {
      setLoadingInspect(false);
    }
  }, []);

  const handleDetectLocation = useCallback(async () => {
    setLocating(true);
    setLocationNotice(null);
    try {
      const fix = await requestSafeCurrentPosition(4500);
      setUserLocation({ lat: fix.lat, lon: fix.lon, accuracyM: fix.accuracyM });
      setLocationNotice(`Detected your present spot (±${fix.accuracyM} m).`);
      await inspectCoordinate(fix.lat, fix.lon, "Your Present Location", 14.0, "GPS Location");
    } catch (err) {
      setLocationNotice(err instanceof Error ? err.message : "Could not detect your location.");
    } finally {
      setLocating(false);
    }
  }, [inspectCoordinate]);

  useEffect(() => {
    const hasQueryCoords = Boolean(searchParams.get("lat") && searchParams.get("lon"));
    if (!inspectedLocation && !selectedAreaId && areas.length > 0 && !loadingAreas && !hasQueryCoords) {
      const defaultZone =
        areas.find((a) => (a.display_name || "").includes("MG Road")) ?? areas[0];
      if (defaultZone) {
        void handleSelectArea(defaultZone);
      }
    }
  }, [areas, handleSelectArea, inspectedLocation, loadingAreas, searchParams, selectedAreaId]);

  const inspectorTitle = useMemo(() => {
    if (inspectedLocation?.label && inspectedLocation.label !== "Your Present Location") {
      return inspectedLocation.label;
    }
    if (locationLookup?.resolved_place_name) {
      return locationLookup.resolved_place_name;
    }
    if (areaDetail?.area.display_name) {
      return areaDetail.area.display_name;
    }
    return inspectedLocation?.label || "Select a spot on the map";
  }, [areaDetail, inspectedLocation, locationLookup]);

  const sortedOperators = useMemo(() => {
    const list = areaDetail?.operators ?? locationLookup?.operators ?? [];
    return [...list].sort((a, b) => {
      if (a.status === "available" && b.status !== "available") return -1;
      if (a.status !== "available" && b.status === "available") return 1;
      return (b.median_download_mbps ?? -1) - (a.median_download_mbps ?? -1);
    });
  }, [areaDetail, locationLookup]);

  const activeSpeedInsight = useMemo(() => {
    const dl = areaDetail?.area.median_download_mbps ?? null;
    return describeSpeedForPeople(dl);
  }, [areaDetail]);

  const activeBestOperator = useMemo(() => {
    if (locationLookup?.best_operator) return locationLookup.best_operator;
    return areaDetail?.area.best_operator ?? null;
  }, [areaDetail, locationLookup]);

  const regionalCarriers = areaDetail?.regional_carriers ?? locationLookup?.regional_carriers ?? [];

  return (
    <div className="space-y-4">
      {/* Top Google-Maps-Inspired Command Bar */}
      <section className="relative z-30 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-sm space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center gap-3">
          <div className="flex-1">
            <LocationSearchInput
              placeholder="Search any village, road, apartment, mall, campus, or city..."
              bias={mapCenter}
              onUseMyLocation={() => void handleDetectLocation()}
              onSelectLocation={(loc) => {
                setLocationNotice(null);
                const targetZoom = loc.place_type?.includes("City")
                  ? 12.2
                  : loc.place_type?.includes("Village") || loc.place_type?.includes("Town")
                    ? 13.5
                    : 15.2;
                void inspectCoordinate(
                  loc.latitude,
                  loc.longitude,
                  loc.display_name,
                  targetZoom,
                  loc.place_type
                );
              }}
            />
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void handleDetectLocation()}
              disabled={locating}
              className="inline-flex items-center gap-1.5 rounded-xl bg-sky-600 hover:bg-sky-700 px-3.5 py-2.5 text-xs font-bold text-white shadow-xs transition cursor-pointer disabled:opacity-60"
            >
              <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.2">
                <circle cx="12" cy="12" r="3" />
                <path d="M12 2v3m0 14v3M2 12h3m14 0h3" strokeLinecap="round" />
              </svg>
              <span>{locating ? "Finding GPS..." : "My Present Spot"}</span>
            </button>

            <div className="inline-flex rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-100/90 dark:bg-slate-800 p-1 text-xs font-semibold">
              <button
                type="button"
                onClick={() => setColorMode("performance")}
                aria-pressed={colorMode === "performance"}
                className={`rounded-lg px-2.5 py-1.5 transition cursor-pointer ${
                  colorMode === "performance"
                    ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs"
                    : "text-slate-600 dark:text-slate-300"
                }`}
              >
                Speed Zones
              </button>
              <button
                type="button"
                onClick={() => setColorMode("operator")}
                aria-pressed={colorMode === "operator"}
                className={`rounded-lg px-2.5 py-1.5 transition cursor-pointer ${
                  colorMode === "operator"
                    ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs"
                    : "text-slate-600 dark:text-slate-300"
                }`}
              >
                Operator Zones
              </button>
            </div>
          </div>
        </div>

        {/* Network Filter & Quick Hubs Bar */}
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-2.5 pt-1 border-t border-slate-100 dark:border-slate-800">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 mr-1">
              SIM:
            </span>
            {OPERATOR_FILTERS.map((op) => {
              const active = operatorFilter === op.value;
              return (
                <button
                  key={op.label}
                  type="button"
                  onClick={() => setOperatorFilter(op.value)}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold transition cursor-pointer ${
                    active
                      ? "border-sky-500 bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-200 shadow-2xs"
                      : "border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/70 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                  }`}
                >
                  {op.dot && (
                    <span className="h-2 w-2 rounded-full" style={{ backgroundColor: op.dot }} aria-hidden="true" />
                  )}
                  <span>{op.label}</span>
                </button>
              );
            })}

            <select
              aria-label="Filter by network generation"
              value={networkFilter}
              onChange={(e) => setNetworkFilter(e.target.value as "" | NetworkType)}
              className="ml-1 rounded-full border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1 text-xs font-semibold text-slate-700 dark:text-slate-200 outline-hidden"
            >
              <option value="">All Bands (5G/4G)</option>
              <option value="5G">5G Only</option>
              <option value="4G">4G LTE Only</option>
              <option value="3G">3G Only</option>
              <option value="WIFI">Wi-Fi Only</option>
            </select>
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 shrink-0">
              Jump:
            </span>
            {QUICK_HUBS.map((hub) => (
              <button
                key={hub.label}
                type="button"
                onClick={() => {
                  setLocationNotice(null);
                  if (hub.zoom <= 5) {
                    setInspectedLocation(null);
                    setLocationLookup(null);
                    setSelectedAreaId(null);
                    setAreaDetail(null);
                    setFocusCenter({ lat: hub.lat, lon: hub.lon, zoom: hub.zoom });
                  } else {
                    void inspectCoordinate(hub.lat, hub.lon, hub.label, hub.zoom, "City / Hub");
                  }
                }}
                className="shrink-0 rounded-full border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 px-2.5 py-1 text-[11px] font-semibold text-slate-700 dark:text-slate-300 hover:border-sky-300 hover:bg-sky-50 dark:hover:bg-sky-950/50 transition cursor-pointer"
              >
                {hub.label}
              </button>
            ))}
          </div>
        </div>

        {(locationNotice || error) && (
          <div
            className={`rounded-xl border px-3 py-2 text-xs font-medium ${
              error
                ? "border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-200"
                : "border-sky-200 dark:border-sky-800 bg-sky-50 dark:bg-sky-950/40 text-sky-800 dark:text-sky-200"
            }`}
          >
            {error || locationNotice}
          </div>
        )}
      </section>

      {/* Main Split View: Dominant Google-Maps Canvas + Friendly Signal Inspector */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
        <div className="xl:col-span-8 space-y-2">
          <div className="relative h-[480px] sm:h-[560px] lg:h-[640px] w-full">
            <NetworkMap
              areas={areas}
              selectedAreaId={selectedAreaId}
              focusCenter={focusCenter}
              colorMode={colorMode}
              userLocation={userLocation}
              inspectedLocation={inspectedLocation}
              onSelectArea={(area) => void handleSelectArea(area)}
              onMapClick={(lat, lon) => void inspectCoordinate(lat, lon, undefined, 14.5)}
              onViewportChange={(lat, lon) => setMapCenter({ lat, lon })}
            />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-[11px] text-slate-500 dark:text-slate-400">
            <span>
              Showing <strong className="text-slate-800 dark:text-slate-200">{areas.length}</strong>{" "}
              mapped signal zones globally. Search or click any street, village, or building above.
            </span>
            <span>
              Zoom in for 3D buildings · Switch top-left between <strong>Street Map</strong> &amp;{" "}
              <strong>Satellite</strong>
            </span>
          </div>
        </div>

        {/* Consumer-Friendly Inspector Card */}
        <aside className="xl:col-span-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 shadow-sm space-y-4">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-bold uppercase tracking-wider text-sky-600 dark:text-sky-400">
                  Place Signal Check
                </span>
                {inspectedLocation?.placeType && (
                  <span className="rounded-full bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-2 py-0.5 text-[10px] font-semibold text-slate-600 dark:text-slate-300">
                    {inspectedLocation.placeType}
                  </span>
                )}
              </div>
              <h2 className="text-lg font-extrabold tracking-tight text-slate-900 dark:text-white mt-0.5 break-words">
                {inspectorTitle}
              </h2>
              {inspectedLocation && (
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  GPS {inspectedLocation.lat.toFixed(4)}, {inspectedLocation.lon.toFixed(4)}
                  {areaDetail ? ` · ${areaDetail.area.measurement_count} readings` : ""}
                </p>
              )}
            </div>
            {areaDetail && <SourceDatasetBadge badge={areaDetail.area.source_badge} />}
          </div>

          {loadingInspect ? (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 p-6 text-center text-xs font-medium text-slate-500 dark:text-slate-400">
              Checking local mobile speeds &amp; nearest towers...
            </div>
          ) : areaDetail ? (
            <div className="space-y-4">
              {/* Everyday Speed & Signal Verdict */}
              <div className={`rounded-xl border p-3.5 space-y-2 ${toneClasses(activeSpeedInsight.tone)}`}>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-extrabold">{activeSpeedInsight.headline}</span>
                  <PerformanceBadge category={areaDetail.area.performance_category} />
                </div>
                <p className="text-xs opacity-90 leading-relaxed">{activeSpeedInsight.useCase}</p>
                <div className="pt-1 flex flex-wrap items-center justify-between gap-2 border-t border-black/10 dark:border-white/10 text-xs">
                  <span className="font-semibold">
                    {describeSignalBars(areaDetail.area.median_signal_dbm)}
                  </span>
                  {activeBestOperator && (
                    <span className="inline-flex items-center gap-1 font-bold">
                      Best SIM: <OperatorBadge operator={activeBestOperator} compact />
                    </span>
                  )}
                </div>
              </div>

              {/* Clean Metrics Grid */}
              <div className="grid grid-cols-3 gap-2">
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/50 p-2.5">
                  <div className="text-[10px] font-semibold uppercase text-slate-500 dark:text-slate-400">
                    Download
                  </div>
                  <div className="text-base font-extrabold text-slate-900 dark:text-white mt-0.5">
                    {areaDetail.area.median_download_mbps !== null
                      ? `${areaDetail.area.median_download_mbps.toFixed(1)} Mbps`
                      : "Pending"}
                  </div>
                </div>
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/50 p-2.5">
                  <div className="text-[10px] font-semibold uppercase text-slate-500 dark:text-slate-400">
                    Upload
                  </div>
                  <div className="text-base font-extrabold text-slate-900 dark:text-white mt-0.5">
                    {areaDetail.area.median_upload_mbps !== null
                      ? `${areaDetail.area.median_upload_mbps.toFixed(1)} Mbps`
                      : "Pending"}
                  </div>
                </div>
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/50 p-2.5">
                  <div className="text-[10px] font-semibold uppercase text-slate-500 dark:text-slate-400">
                    Response
                  </div>
                  <div className="text-base font-extrabold text-slate-900 dark:text-white mt-0.5">
                    {areaDetail.area.median_ping_ms !== null
                      ? `${Math.round(areaDetail.area.median_ping_ms)} ms`
                      : "—"}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600 dark:text-slate-300">
                <span>{describeLatency(areaDetail.area.median_ping_ms)}</span>
                <ConfidenceBadge category={areaDetail.area.confidence_category} />
              </div>

              {/* Regional Carriers (global hubs) OR India Operator Breakdown */}
              {regionalCarriers.length > 0 ? (
                <div className="space-y-2">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Local Networks Compared
                  </h3>
                  <div className="space-y-2">
                    {regionalCarriers.map((carrier) => (
                      <div
                        key={carrier.carrier_name}
                        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-3 flex items-center justify-between gap-2"
                      >
                        <div>
                          <div className="text-xs font-bold text-slate-900 dark:text-white">
                            {carrier.carrier_name}
                          </div>
                          <div className="mt-1">
                            <SignalBars signalDbm={carrier.median_signal_dbm} quality={carrier.signal_quality} />
                          </div>
                        </div>
                        <div className="text-right">
                          <div className="text-sm font-extrabold text-slate-900 dark:text-white">
                            {carrier.median_download_mbps !== null
                              ? `${carrier.median_download_mbps.toFixed(1)} Mbps`
                              : "—"}
                          </div>
                          <div className="text-[10px] text-slate-500 dark:text-slate-400">
                            {carrier.measurement_count} readings
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="space-y-2">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Mobile Operator Comparison
                  </h3>
                  <div className="space-y-2">
                    {sortedOperators.map((op) => {
                      const insight = describeSpeedForPeople(op.median_download_mbps);
                      const available = op.status === "available" && op.median_download_mbps !== null;
                      return (
                        <div
                          key={op.operator}
                          className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-3 space-y-1.5"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <OperatorBadge operator={op.operator} compact />
                              <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                                {available ? insight.headline : "Needs 3+ readings"}
                              </span>
                            </div>
                            <span className="text-sm font-extrabold text-slate-900 dark:text-white">
                              {available ? `${op.median_download_mbps!.toFixed(1)} Mbps` : "Pending"}
                            </span>
                          </div>
                          {available && (
                            <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                              <SignalBars signalDbm={op.median_signal_dbm} quality={op.signal_quality} />
                              <span>
                                ↑ {op.median_upload_mbps?.toFixed(1) ?? "—"} Mbps ·{" "}
                                {op.median_ping_ms ? `${Math.round(op.median_ping_ms)} ms` : "—"}
                              </span>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="flex flex-wrap gap-2 pt-1">
                <Link
                  to="/speed-test"
                  className="flex-1 text-center rounded-xl bg-sky-600 hover:bg-sky-700 px-3 py-2 text-xs font-bold text-white transition"
                >
                  Test Speed Here
                </Link>
                <Link
                  to="/reports"
                  className="flex-1 text-center rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 px-3 py-2 text-xs font-bold text-slate-700 dark:text-slate-200 transition"
                >
                  Report Signal Issue
                </Link>
              </div>
            </div>
          ) : locationLookup ? (
            <div className="space-y-4">
              <div className="rounded-xl border border-amber-200 dark:border-amber-800/70 bg-amber-50/80 dark:bg-amber-950/40 p-3.5 text-xs text-amber-900 dark:text-amber-100 leading-relaxed">
                <div className="font-bold mb-1">No Direct Tests Saved Here Yet</div>
                <p>{locationLookup.recommendation_note}</p>
              </div>

              {locationLookup.nearby_areas.length > 0 && (
                <div className="space-y-2">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Closest Measured Areas (Click to Jump)
                  </h3>
                  <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                    {locationLookup.nearby_areas.slice(0, 6).map((near) => (
                      <button
                        key={`${near.area_id}-${near.operator}`}
                        type="button"
                        onClick={() =>
                          void inspectCoordinate(
                            near.centroid_lat,
                            near.centroid_lon,
                            near.display_name ?? near.area_key,
                            13.5,
                            "Mapped Zone"
                          )
                        }
                        className="w-full text-left rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 hover:border-sky-400 p-3 flex items-center justify-between gap-2 transition cursor-pointer"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
                            {near.display_name || "Measured Zone"}
                          </div>
                          <div className="mt-1 flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                            <OperatorBadge operator={near.operator} compact />
                            <span>{near.distance_km.toFixed(1)} km away</span>
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <div className="text-sm font-extrabold text-emerald-700 dark:text-emerald-300">
                            {near.median_download_mbps.toFixed(1)} Mbps
                          </div>
                          <div className="text-[10px] text-slate-500 dark:text-slate-400">
                            {near.measurement_count} samples
                          </div>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {locationLookup.nearest_global_area && (
                <button
                  type="button"
                  onClick={() => {
                    const g = locationLookup.nearest_global_area!;
                    void inspectCoordinate(
                      g.centroid_lat,
                      g.centroid_lon,
                      g.display_name ?? g.area_key,
                      12.8,
                      "Mapped Hub"
                    );
                  }}
                  className="w-full text-left rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 hover:border-sky-400 p-3 transition cursor-pointer"
                >
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Closest Mapped Benchmark Hub
                  </div>
                  <div className="text-xs font-bold text-slate-900 dark:text-white mt-0.5">
                    {locationLookup.nearest_global_area.display_name} ·{" "}
                    {locationLookup.nearest_global_area.median_download_mbps.toFixed(1)} Mbps
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                    {locationLookup.nearest_global_area.distance_km.toFixed(0)} km away — Click to view
                  </div>
                </button>
              )}

              <div className="flex flex-wrap gap-2">
                <Link
                  to="/speed-test"
                  className="flex-1 text-center rounded-xl bg-sky-600 hover:bg-sky-700 px-3 py-2 text-xs font-bold text-white transition"
                >
                  Run 1st Test Here
                </Link>
                <Link
                  to="/reports"
                  className="flex-1 text-center rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 px-3 py-2 text-xs font-bold text-slate-700 dark:text-slate-200 transition"
                >
                  Report Problem
                </Link>
              </div>
            </div>
          ) : (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 p-4 text-xs text-slate-600 dark:text-slate-300 space-y-2">
              <p className="font-semibold text-slate-800 dark:text-slate-100">
                Search any place worldwide or tap anywhere on the map.
              </p>
              <p>
                Find out which SIM works fastest in villages, highways, residential apartments, offices,
                and major cities before you travel or switch operators.
              </p>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
