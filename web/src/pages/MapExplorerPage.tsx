import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { LocationSearchInput } from "../components/LocationSearchInput";
import { NetworkMap, type ZoneColorMode } from "../components/NetworkMap";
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
  describeActivityReadiness,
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

const GUIDE_STORAGE_KEY = "netradar_map_guide_dismissed";

const OPERATOR_FILTERS: Array<{ value: "" | Operator; label: string; dot?: string }> = [
  { value: "", label: "All Networks" },
  { value: "JIO", label: "Jio", dot: OPERATOR_THEME.JIO.hex },
  { value: "AIRTEL", label: "Airtel", dot: OPERATOR_THEME.AIRTEL.hex },
  { value: "VI", label: "Vi", dot: OPERATOR_THEME.VI.hex },
  { value: "BSNL", label: "BSNL", dot: OPERATOR_THEME.BSNL.hex },
];

const ZONE_OPTIONS: Array<{ value: ZoneColorMode; label: string }> = [
  { value: "operator", label: "SIM Color Zones" },
  { value: "performance", label: "Speed Zones" },
  { value: "off", label: "Zones Off" },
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

function readInitialGuideOpen(): boolean {
  try {
    return localStorage.getItem(GUIDE_STORAGE_KEY) !== "1";
  } catch {
    return true;
  }
}

export function MapExplorerPage() {
  const [searchParams] = useSearchParams();
  const [areas, setAreas] = useState<AreaSummary[]>([]);
  const [operatorFilter, setOperatorFilter] = useState<"" | Operator>("");
  const [networkFilter, setNetworkFilter] = useState<"" | NetworkType>("");
  const [colorMode, setColorMode] = useState<ZoneColorMode>("operator");
  const [showGuide, setShowGuide] = useState<boolean>(readInitialGuideOpen);
  const [showOverlayCard, setShowOverlayCard] = useState<boolean>(true);

  const [selectedAreaId, setSelectedAreaId] = useState<string | null>(null);
  const [areaDetail, setAreaDetail] = useState<AreaDetailResponse | null>(null);
  const [closestRefDetail, setClosestRefDetail] = useState<{
    detail: AreaDetailResponse;
    distanceKm: number;
  } | null>(null);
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
  const asideRef = useRef<HTMLElement | null>(null);

  const dismissGuide = () => {
    setShowGuide(false);
    try {
      localStorage.setItem(GUIDE_STORAGE_KEY, "1");
    } catch {
      // Ignore storage restriction
    }
  };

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
      setShowOverlayCard(true);
      if (zoom !== undefined) {
        setFocusCenter({ lat, lon, zoom });
      }
      setLoadingInspect(true);
      setClosestRefDetail(null);

      try {
        const lookup = await lookupAreaByCoordinate({ lat, lon, radius_km: 50 }, controller.signal);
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
          const closestByDistance = [...lookup.nearby_areas].sort(
            (a, b) => a.distance_km - b.distance_km
          );
          const closest = closestByDistance[0] ?? lookup.nearest_global_area ?? null;
          if (closest) {
            try {
              const refDetail = await fetchAreaDetail(closest.area_id);
              if (!controller.signal.aborted) {
                setClosestRefDetail({ detail: refDetail, distanceKm: closest.distance_km });
              }
            } catch {
              // Fall back cleanly
            }
          }
        }
      } catch (err) {
        if (controller.signal.aborted || (err instanceof DOMException && err.name === "AbortError")) {
          return;
        }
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
    if (
      Number.isFinite(rawLat) &&
      Number.isFinite(rawLon) &&
      Math.abs(rawLat) <= 90 &&
      Math.abs(rawLon) <= 180 &&
      (rawLat !== 0 || rawLon !== 0)
    ) {
      const label = searchParams.get("place") || undefined;
      void inspectCoordinate(rawLat, rawLon, label, 14.5);
    }
  }, [inspectCoordinate, searchParams]);

  const handleSelectArea = useCallback(async (area: AreaSummary) => {
    lookupAbortRef.current?.abort();
    setSelectedAreaId(area.area_id);
    setClosestRefDetail(null);
    setShowOverlayCard(true);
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
        lookupAreaByCoordinate({ lat: area.centroid_lat, lon: area.centroid_lon, radius_km: 50 }),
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
      await inspectCoordinate(fix.lat, fix.lon, "Your Present Location", 14.5, "GPS Location");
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
        areas.find((a) => (a.display_name || "").includes("MG Road & Church Street, Bengaluru")) ??
        areas.find((a) => (a.display_name || "").includes("Bengaluru")) ??
        areas[0];
      if (defaultZone) {
        void handleSelectArea(defaultZone);
      }
    }
  }, [areas, handleSelectArea, inspectedLocation, loadingAreas, searchParams, selectedAreaId]);

  const usingNearbyEstimate = !areaDetail && closestRefDetail !== null;
  const effectiveDetail = areaDetail ?? closestRefDetail?.detail ?? null;
  const placeDetails = locationLookup?.place_details ?? null;

  const inspectorTitle = useMemo(() => {
    if (inspectedLocation?.label && inspectedLocation.label !== "Your Present Location") {
      return inspectedLocation.label;
    }
    if (placeDetails?.title) {
      return placeDetails.title;
    }
    if (locationLookup?.resolved_place_name) {
      return locationLookup.resolved_place_name;
    }
    if (areaDetail?.area.display_name) {
      return areaDetail.area.display_name;
    }
    return inspectedLocation?.label || "Tap any building, institution, or village";
  }, [areaDetail, inspectedLocation, locationLookup, placeDetails]);

  const inspectorType = inspectedLocation?.placeType || placeDetails?.place_type || null;

  const sortedOperators = useMemo(() => {
    const list = effectiveDetail?.operators ?? locationLookup?.operators ?? [];
    return [...list].sort((a, b) => {
      if (operatorFilter) {
        if (a.operator === operatorFilter && b.operator !== operatorFilter) return -1;
        if (b.operator === operatorFilter && a.operator !== operatorFilter) return 1;
      }
      if (a.status === "available" && b.status !== "available") return -1;
      if (a.status !== "available" && b.status === "available") return 1;
      return (b.median_download_mbps ?? -1) - (a.median_download_mbps ?? -1);
    });
  }, [effectiveDetail, locationLookup, operatorFilter]);

  const focusedOperatorSummary = useMemo(() => {
    if (!operatorFilter) return null;
    return sortedOperators.find((op) => op.operator === operatorFilter) ?? null;
  }, [operatorFilter, sortedOperators]);

  const activeDownloadMbps =
    focusedOperatorSummary?.median_download_mbps ?? effectiveDetail?.area.median_download_mbps ?? null;
  const activePingMs =
    focusedOperatorSummary?.median_ping_ms ?? effectiveDetail?.area.median_ping_ms ?? null;

  const activeSpeedInsight = useMemo(
    () => describeSpeedForPeople(activeDownloadMbps),
    [activeDownloadMbps]
  );

  const activityReadiness = useMemo(
    () => describeActivityReadiness(activeDownloadMbps, activePingMs),
    [activeDownloadMbps, activePingMs]
  );

  const activeBestOperator = useMemo(() => {
    if (areaDetail && locationLookup?.best_operator) return locationLookup.best_operator;
    return effectiveDetail?.area.best_operator ?? null;
  }, [areaDetail, effectiveDetail, locationLookup]);

  const regionalCarriers =
    effectiveDetail?.regional_carriers ?? locationLookup?.regional_carriers ?? [];

  const inspectedZoneColor = useMemo(() => {
    if (colorMode === "performance") {
      const perf = effectiveDetail?.area.performance_category;
      if (perf === "strong") return "#10b981";
      if (perf === "moderate") return "#f59e0b";
      if (perf === "weak") return "#f43f5e";
      return "#0284c7";
    }
    const op = operatorFilter || activeBestOperator || "OTHER";
    return OPERATOR_THEME[op]?.hex ?? "#0284c7";
  }, [activeBestOperator, colorMode, effectiveDetail, operatorFilter]);

  const addressRows = useMemo(() => {
    if (!placeDetails) return [];
    const items: Array<{ label: string; value: string }> = [];
    if (placeDetails.road) items.push({ label: "Street / Road", value: placeDetails.road });
    if (placeDetails.locality) items.push({ label: "Area / Village", value: placeDetails.locality });
    if (placeDetails.city_or_taluk) items.push({ label: "City / Taluk", value: placeDetails.city_or_taluk });
    if (placeDetails.district && placeDetails.district !== placeDetails.city_or_taluk) {
      items.push({ label: "District", value: placeDetails.district });
    }
    if (placeDetails.state || placeDetails.postcode) {
      items.push({
        label: "State & PIN",
        value: [placeDetails.state, placeDetails.postcode].filter(Boolean).join(" · "),
      });
    }
    if (placeDetails.country) items.push({ label: "Country", value: placeDetails.country });
    return items;
  }, [placeDetails]);

  const mapOverlayCard =
    showOverlayCard && inspectedLocation ? (
      <div className="rounded-2xl border border-slate-200/95 dark:border-slate-700 bg-white/95 dark:bg-slate-900/95 p-3.5 shadow-2xl backdrop-blur space-y-2.5 text-slate-900 dark:text-slate-100">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              {inspectorType && (
                <span className="rounded-md bg-sky-100 dark:bg-sky-900/70 px-1.5 py-0.5 text-[10px] font-bold text-sky-800 dark:text-sky-200">
                  {inspectorType}
                </span>
              )}
              {usingNearbyEstimate && closestRefDetail && (
                <span className="rounded-md bg-amber-100 dark:bg-amber-900/70 px-1.5 py-0.5 text-[10px] font-bold text-amber-800 dark:text-amber-200">
                  Tower Est · {closestRefDetail.distanceKm.toFixed(1)} km
                </span>
              )}
            </div>
            <div className="text-xs font-extrabold truncate mt-0.5">{inspectorTitle}</div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-2 leading-snug">
              {placeDetails?.full_address ||
                locationLookup?.resolved_place_name ||
                `GPS ${inspectedLocation.lat.toFixed(4)}, ${inspectedLocation.lon.toFixed(4)}`}
            </div>
          </div>
          <button
            type="button"
            onClick={() => setShowOverlayCard(false)}
            aria-label="Minimize place popup"
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700 cursor-pointer shrink-0"
          >
            ✕
          </button>
        </div>

        {loadingInspect ? (
          <div className="text-[11px] font-medium text-slate-500">Checking place &amp; all SIMs...</div>
        ) : effectiveDetail ? (
          <>
            <div className="flex items-center justify-between gap-2 rounded-xl bg-slate-50 dark:bg-slate-800/80 px-2.5 py-1.5 text-[11px]">
              <span className="font-extrabold text-emerald-700 dark:text-emerald-300">
                {activeSpeedInsight.headline}
                {activeDownloadMbps !== null ? ` · ${activeDownloadMbps.toFixed(1)} Mbps` : ""}
              </span>
              {activeBestOperator && <OperatorBadge operator={activeBestOperator} compact />}
            </div>

            {regionalCarriers.length > 0 ? (
              <div className="grid grid-cols-2 gap-1.5">
                {regionalCarriers.slice(0, 4).map((c) => (
                  <div
                    key={c.carrier_name}
                    className="rounded-lg border border-slate-200/80 dark:border-slate-700 px-2 py-1 text-[10px] flex items-center justify-between gap-1"
                  >
                    <span className="font-semibold truncate">{c.carrier_name}</span>
                    <span className="font-bold shrink-0">
                      {c.median_download_mbps !== null ? `${c.median_download_mbps.toFixed(0)}M` : "—"}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <div className="grid grid-cols-4 gap-1">
                {sortedOperators.slice(0, 4).map((op) => (
                  <div
                    key={op.operator}
                    className="rounded-lg border border-slate-200/80 dark:border-slate-700 px-1.5 py-1 text-center"
                  >
                    <div className="text-[9px] font-extrabold text-slate-500 dark:text-slate-400">
                      {op.operator}
                    </div>
                    <div className="text-[11px] font-extrabold">
                      {op.median_download_mbps !== null ? `${Math.round(op.median_download_mbps)}M` : "—"}
                    </div>
                  </div>
                ))}
              </div>
            )}

            <button
              type="button"
              onClick={() => asideRef.current?.scrollIntoView({ behavior: "smooth", block: "start" })}
              className="w-full rounded-lg bg-sky-600 hover:bg-sky-700 py-1.5 text-[11px] font-bold text-white transition cursor-pointer"
            >
              See Complete Place &amp; Signal Details &rarr;
            </button>
          </>
        ) : (
          <div className="text-[11px] text-slate-600 dark:text-slate-300">
            GPS {inspectedLocation.lat.toFixed(4)}, {inspectedLocation.lon.toFixed(4)}
          </div>
        )}
      </div>
    ) : null;

  return (
    <div className="space-y-4">
      {/* Interactive Onboarding Guidance Banner */}
      {showGuide && (
        <section className="rounded-2xl border border-sky-200 dark:border-sky-800/80 bg-gradient-to-r from-sky-50 via-white to-indigo-50/70 dark:from-sky-950/50 dark:via-slate-900 dark:to-indigo-950/40 p-4 shadow-2xs">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-2.5">
            <div className="flex items-center gap-2">
              <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-sky-600 text-xs font-extrabold text-white">
                ?
              </span>
              <h2 className="text-sm font-extrabold text-slate-900 dark:text-white">
                Quick Guide: How to Explore Full Place &amp; Signal Info on NetRadar Map
              </h2>
            </div>
            <button
              type="button"
              onClick={dismissGuide}
              className="self-start sm:self-auto rounded-lg border border-sky-200 dark:border-sky-700 bg-white dark:bg-slate-800 px-2.5 py-1 text-[11px] font-bold text-slate-700 dark:text-slate-200 hover:bg-sky-50 dark:hover:bg-slate-700 cursor-pointer"
            >
              Got it, Hide Guide
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 text-xs">
            <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white/90 dark:bg-slate-900/80 p-3">
              <div className="font-extrabold text-sky-700 dark:text-sky-300">
                1. Start Typing Any Place
              </div>
              <p className="text-slate-600 dark:text-slate-300 mt-0.5 leading-snug">
                Type 1+ letters of a school, college, hospital, village, or street in Search for
                instant suggestions.
              </p>
            </div>
            <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white/90 dark:bg-slate-900/80 p-3">
              <div className="font-extrabold text-emerald-700 dark:text-emerald-300">
                2. Click Anywhere for Full Info
              </div>
              <p className="text-slate-600 dark:text-slate-300 mt-0.5 leading-snug">
                Tap any building or spot to highlight its Signal Zone and view exact street/PIN
                address, activity readiness, and <strong>Jio, Airtel, Vi &amp; BSNL</strong> speeds.
              </p>
            </div>
            <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white/90 dark:bg-slate-900/80 p-3">
              <div className="font-extrabold text-indigo-700 dark:text-indigo-300">
                3. Switch SIM &amp; Detail Mode
              </div>
              <p className="text-slate-600 dark:text-slate-300 mt-0.5 leading-snug">
                Select your SIM below to color zones for your carrier, toggle zone overlays, or view{" "}
                <strong>3D Modern</strong>, <strong>OSM All Details</strong>, and{" "}
                <strong>Satellite</strong>.
              </p>
            </div>
          </div>
        </section>
      )}

      {/* Clean Search & Control Command Bar */}
      <section className="relative z-30 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-sm space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center gap-3">
          <div className="flex-1">
            <LocationSearchInput
              placeholder="Start typing any school, college, village, hospital, building, or street..."
              bias={mapCenter}
              localAreas={areas}
              onUseMyLocation={() => void handleDetectLocation()}
              onSelectLocation={(loc) => {
                setLocationNotice(null);
                const targetZoom = loc.place_type?.includes("City")
                  ? 12.6
                  : loc.place_type?.includes("Village") || loc.place_type?.includes("Town")
                    ? 13.8
                    : 15.6;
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
              {ZONE_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setColorMode(opt.value)}
                  aria-pressed={colorMode === opt.value}
                  className={`rounded-lg px-2.5 py-1.5 transition cursor-pointer ${
                    colorMode === opt.value
                      ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs"
                      : "text-slate-600 dark:text-slate-300"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {!showGuide && (
              <button
                type="button"
                onClick={() => setShowGuide(true)}
                className="inline-flex items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer"
              >
                <span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-sky-100 dark:bg-sky-900 text-[10px] font-extrabold text-sky-700 dark:text-sky-300">
                  ?
                </span>
                <span>Guide</span>
              </button>
            )}
          </div>
        </div>

        {/* Choose SIM & Band Filter Row */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 mr-1">
              Choose SIM:
            </span>
            {OPERATOR_FILTERS.map((op) => {
              const active = operatorFilter === op.value;
              return (
                <button
                  key={op.label}
                  type="button"
                  onClick={() => {
                    setOperatorFilter(op.value);
                    if (op.value !== "") {
                      setColorMode("operator");
                    }
                  }}
                  style={
                    active && op.dot
                      ? { borderColor: op.dot, backgroundColor: `${op.dot}18` }
                      : undefined
                  }
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-bold transition cursor-pointer ${
                    active
                      ? op.dot
                        ? "text-slate-900 dark:text-white shadow-2xs ring-1 ring-black/5 dark:ring-white/10"
                        : "border-sky-500 bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-200 shadow-2xs"
                      : "border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/70 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                  }`}
                >
                  {op.dot && (
                    <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: op.dot }} aria-hidden="true" />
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

          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            Click any place to see address, activity readiness &amp; all SIM speeds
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

      {/* Main Split View: Side-by-Side starting at lg (1024px+) + On-Map Floating Quick Card */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        <div className="lg:col-span-7 space-y-2">
          <div className="relative h-[470px] sm:h-[540px] lg:h-[640px] w-full">
            <NetworkMap
              areas={areas}
              selectedAreaId={selectedAreaId}
              focusCenter={focusCenter}
              colorMode={colorMode}
              activeOperator={operatorFilter}
              userLocation={userLocation}
              inspectedLocation={inspectedLocation}
              inspectedZoneColor={inspectedZoneColor}
              overlayCard={mapOverlayCard}
              onSelectArea={(area) => void handleSelectArea(area)}
              onMapClick={(lat, lon, featureLabel, featureType) =>
                void inspectCoordinate(lat, lon, featureLabel, undefined, featureType)
              }
              onViewportChange={(lat, lon) => setMapCenter({ lat, lon })}
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-[11px] text-slate-500 dark:text-slate-400">
            <span>
              Loaded{" "}
              <strong className="text-slate-800 dark:text-slate-200">{areas.length}</strong>{" "}
              {operatorFilter
                ? `${OPERATOR_THEME[operatorFilter].label} signal zones`
                : "multi-carrier signal zones"}{" "}
              across cities, towns, colleges &amp; villages.
            </span>
            <span>
              Switch top-left to <strong>OSM All Details</strong> for every institution, building
              &amp; rural lane
            </span>
          </div>
        </div>

        {/* Full Selected Place & All-SIM Information Panel */}
        <aside
          ref={asideRef}
          className="lg:col-span-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 shadow-sm space-y-4"
        >
          {/* Place Header & Full Structured Address */}
          <div className="space-y-2">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-sky-600 dark:text-sky-400">
                    Full Place &amp; Signal Information
                  </span>
                  {inspectorType && (
                    <span className="rounded-full bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-2 py-0.5 text-[10px] font-semibold text-slate-600 dark:text-slate-300">
                      {inspectorType}
                    </span>
                  )}
                </div>
                <h2 className="text-lg font-extrabold tracking-tight text-slate-900 dark:text-white mt-0.5 break-words">
                  {inspectorTitle}
                </h2>
              </div>
              {effectiveDetail && (
                <div className="shrink-0">
                  {usingNearbyEstimate ? (
                    <span className="inline-flex items-center rounded-full border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/60 px-2 py-0.5 text-[10px] font-bold text-amber-800 dark:text-amber-300">
                      Nearest Tower ({closestRefDetail!.distanceKm.toFixed(1)} km)
                    </span>
                  ) : (
                    <SourceDatasetBadge badge={effectiveDetail.area.source_badge} />
                  )}
                </div>
              )}
            </div>

            {(placeDetails?.full_address || locationLookup?.resolved_place_name) && (
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                {placeDetails?.full_address || locationLookup?.resolved_place_name}
              </p>
            )}

            {addressRows.length > 0 && (
              <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-2.5 text-[11px]">
                {addressRows.map((row) => (
                  <div key={row.label} className="min-w-0">
                    <span className="block text-[9px] font-bold uppercase tracking-wider text-slate-400">
                      {row.label}
                    </span>
                    <span className="font-semibold text-slate-800 dark:text-slate-200 truncate block">
                      {row.value}
                    </span>
                  </div>
                ))}
              </div>
            )}

            {inspectedLocation && (
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                <span>
                  GPS {inspectedLocation.lat.toFixed(5)}, {inspectedLocation.lon.toFixed(5)}
                </span>
                {locationLookup && (
                  <span>
                    Community Issue Reports Nearby:{" "}
                    <strong className="text-slate-700 dark:text-slate-200">
                      {locationLookup.recent_reports_count}
                    </strong>
                  </span>
                )}
              </div>
            )}
          </div>

          {loadingInspect ? (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 p-6 text-center text-xs font-medium text-slate-500 dark:text-slate-400">
              Resolving street address, landmarks &amp; all SIM speeds at this location...
            </div>
          ) : effectiveDetail ? (
            <div className="space-y-4">
              {usingNearbyEstimate && (
                <div className="rounded-xl border border-sky-200 dark:border-sky-800/70 bg-sky-50/70 dark:bg-sky-950/40 p-3 text-xs text-sky-900 dark:text-sky-100 leading-relaxed">
                  <strong>Signal Zone Highlighted:</strong> No direct speed test logged at this exact
                  coordinate yet — showing all-SIM speeds from the closest measured tower area:{" "}
                  <strong>{closestRefDetail!.detail.area.display_name}</strong> (
                  {closestRefDetail!.distanceKm.toFixed(1)} km away).
                </div>
              )}

              {/* Everyday Speed & Signal Verdict */}
              <div className={`rounded-xl border p-3.5 space-y-2 ${toneClasses(activeSpeedInsight.tone)}`}>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-extrabold">
                    {operatorFilter
                      ? `${OPERATOR_THEME[operatorFilter].label}: ${activeSpeedInsight.headline}`
                      : activeSpeedInsight.headline}
                  </span>
                  <PerformanceBadge
                    category={
                      focusedOperatorSummary?.performance_category ??
                      effectiveDetail.area.performance_category
                    }
                  />
                </div>
                <p className="text-xs opacity-90 leading-relaxed">{activeSpeedInsight.useCase}</p>
                <div className="pt-1 flex flex-wrap items-center justify-between gap-2 border-t border-black/10 dark:border-white/10 text-xs">
                  <span className="font-semibold">
                    {describeSignalBars(
                      focusedOperatorSummary?.median_signal_dbm ??
                        effectiveDetail.area.median_signal_dbm
                    )}
                  </span>
                  {activeBestOperator && (
                    <span className="inline-flex items-center gap-1 font-bold">
                      Best SIM: <OperatorBadge operator={activeBestOperator} compact />
                    </span>
                  )}
                </div>
              </div>

              {/* Practical Activity Readiness Grid */}
              <div className="space-y-1.5">
                <h3 className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  What Works Smoothly Here
                </h3>
                <div className="grid grid-cols-2 gap-1.5">
                  {activityReadiness.map((act) => (
                    <div
                      key={act.label}
                      className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 px-2.5 py-2 flex items-center justify-between gap-1 text-[11px]"
                    >
                      <span className="font-semibold text-slate-700 dark:text-slate-200 truncate">
                        {act.label}
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold shrink-0 ${
                          act.status === "Great"
                            ? "bg-emerald-100 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300"
                            : act.status === "OK"
                              ? "bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300"
                              : "bg-rose-100 dark:bg-rose-950/70 text-rose-700 dark:text-rose-300"
                        }`}
                      >
                        {act.status}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Speed Metrics Grid */}
              <div className="grid grid-cols-3 gap-2">
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/50 p-2.5">
                  <div className="text-[10px] font-semibold uppercase text-slate-500 dark:text-slate-400">
                    Download
                  </div>
                  <div className="text-base font-extrabold text-slate-900 dark:text-white mt-0.5">
                    {activeDownloadMbps !== null ? `${activeDownloadMbps.toFixed(1)} Mbps` : "Pending"}
                  </div>
                </div>
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/50 p-2.5">
                  <div className="text-[10px] font-semibold uppercase text-slate-500 dark:text-slate-400">
                    Upload
                  </div>
                  <div className="text-base font-extrabold text-slate-900 dark:text-white mt-0.5">
                    {(focusedOperatorSummary?.median_upload_mbps ??
                      effectiveDetail.area.median_upload_mbps) !== null
                      ? `${(
                          focusedOperatorSummary?.median_upload_mbps ??
                          effectiveDetail.area.median_upload_mbps
                        )!.toFixed(1)} Mbps`
                      : "Pending"}
                  </div>
                </div>
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/50 p-2.5">
                  <div className="text-[10px] font-semibold uppercase text-slate-500 dark:text-slate-400">
                    Response
                  </div>
                  <div className="text-base font-extrabold text-slate-900 dark:text-white mt-0.5">
                    {activePingMs !== null ? `${Math.round(activePingMs)} ms` : "—"}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600 dark:text-slate-300">
                <span>{describeLatency(activePingMs)}</span>
                <ConfidenceBadge
                  category={
                    focusedOperatorSummary?.confidence_category ??
                    effectiveDetail.area.confidence_category
                  }
                />
              </div>

              {/* All Networks Breakdown */}
              {regionalCarriers.length > 0 ? (
                <div className="space-y-2">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    All Networks in This Area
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
                            <SignalBars
                              signalDbm={carrier.median_signal_dbm}
                              quality={carrier.signal_quality}
                            />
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
                    All SIM Networks in This Zone
                  </h3>
                  <div className="space-y-2">
                    {sortedOperators.map((op) => {
                      const insight = describeSpeedForPeople(op.median_download_mbps);
                      const available =
                        op.status === "available" && op.median_download_mbps !== null;
                      const isChosenSim = operatorFilter === op.operator;
                      return (
                        <div
                          key={op.operator}
                          className={`rounded-xl border p-3 space-y-1.5 ${
                            isChosenSim
                              ? "border-sky-400 bg-sky-50/60 dark:bg-sky-950/40"
                              : "border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40"
                          }`}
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
                              <SignalBars
                                signalDbm={op.median_signal_dbm}
                                quality={op.signal_quality}
                              />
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
                  {usingNearbyEstimate ? "Run 1st On-Spot Test" : "Test Speed Here"}
                </Link>
                <Link
                  to="/reports"
                  className="flex-1 text-center rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 px-3 py-2 text-xs font-bold text-slate-700 dark:text-slate-200 transition"
                >
                  Report Signal Issue
                </Link>
              </div>
            </div>
          ) : (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 p-4 text-xs text-slate-600 dark:text-slate-300 space-y-2">
              <p className="font-semibold text-slate-800 dark:text-slate-100">
                Click any school, college, hospital, building, or village on the map.
              </p>
              <p>
                A colored Signal Zone will highlight right around that place and display full address
                and all SIM speeds side by side.
              </p>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
