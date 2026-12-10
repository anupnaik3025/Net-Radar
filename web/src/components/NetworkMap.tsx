import { useEffect, useMemo, useRef, useState } from "react";
import {
  addProtocol,
  Map as MapLibreMap,
  Marker,
  NavigationControl,
  Popup,
  setWorkerUrl,
  type GeoJSONSource,
  type MapLayerMouseEvent,
  type StyleSpecification,
} from "maplibre-gl";
import maplibreWorkerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?url";
import { Protocol } from "pmtiles";
import { useTheme } from "../hooks/useTheme";
import type { AreaSummary } from "../types/netradar";

const CARTO_VOYAGER_LIGHT_STYLE =
  "https://basemaps.cartocdn.com/gl/voyager-gl-style/style.json";
const CARTO_DARK_MATTER_STYLE =
  "https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json";

const GLOBAL_CITY_MARKERS = {
  type: "FeatureCollection" as const,
  features: [
    { name: "Bengaluru", coords: [77.5946, 12.9716] },
    { name: "Mumbai", coords: [72.8777, 19.076] },
    { name: "New Delhi", coords: [77.209, 28.6139] },
    { name: "London", coords: [-0.1278, 51.5074] },
    { name: "New York", coords: [-73.984, 40.7549] },
    { name: "Tokyo", coords: [139.7004, 35.6595] },
    { name: "Singapore", coords: [103.8607, 1.2834] },
    { name: "Dubai", coords: [55.2744, 25.1972] },
    { name: "Sydney", coords: [151.2093, -33.8688] },
    { name: "São Paulo", coords: [-46.6559, -23.5614] },
  ].map((c) => ({
    type: "Feature" as const,
    properties: { name: c.name },
    geometry: { type: "Point" as const, coordinates: c.coords },
  })),
};

function buildOfflineGridGeoJson() {
  const features = [];
  for (let lat = -60; lat <= 75; lat += 15) {
    features.push({
      type: "Feature" as const,
      properties: {},
      geometry: {
        type: "LineString" as const,
        coordinates: [
          [-170, lat],
          [170, lat],
        ],
      },
    });
  }
  for (let lon = -150; lon <= 150; lon += 30) {
    features.push({
      type: "Feature" as const,
      properties: {},
      geometry: {
        type: "LineString" as const,
        coordinates: [
          [lon, -70],
          [lon, 75],
        ],
      },
    });
  }
  return { type: "FeatureCollection" as const, features };
}

function buildFallbackStyle(isDark: boolean): StyleSpecification {
  return {
    version: 8,
    name: isDark ? "netradar-offline-dark" : "netradar-offline-light",
    sources: {
      graticule: {
        type: "geojson",
        data: buildOfflineGridGeoJson(),
      },
      cities: {
        type: "geojson",
        data: GLOBAL_CITY_MARKERS,
      },
    },
    layers: [
      {
        id: "bg",
        type: "background",
        paint: { "background-color": isDark ? "#081226" : "#eaf0f7" },
      },
      {
        id: "graticule-lines",
        type: "line",
        source: "graticule",
        paint: {
          "line-color": isDark ? "#1e293b" : "#cbd5e1",
          "line-width": 1,
        },
      },
      {
        id: "city-dots",
        type: "circle",
        source: "cities",
        paint: {
          "circle-radius": 4,
          "circle-color": "#0284c7",
          "circle-stroke-width": 1.5,
          "circle-stroke-color": isDark ? "#0f172a" : "#ffffff",
        },
      },
    ],
  };
}

let pmtilesRegistered = false;

interface NetworkMapProps {
  areas: AreaSummary[];
  selectedAreaId: string | null;
  focusCenter: { lat: number; lon: number; zoom?: number } | null;
  colorMode?: "performance" | "operator";
  userLocation?: { lat: number; lon: number; accuracyM?: number } | null;
  inspectedLocation?: { lat: number; lon: number; label?: string } | null;
  onSelectArea: (area: AreaSummary) => void;
  onMapClick?: (lat: number, lon: number) => void;
}

function createGpsElement(): HTMLDivElement {
  const wrap = document.createElement("div");
  wrap.className = "relative flex h-6 w-6 items-center justify-center";
  wrap.innerHTML =
    '<span class="nr-gps-ring absolute h-6 w-6 rounded-full bg-sky-500/45"></span>' +
    '<span class="relative h-3.5 w-3.5 rounded-full border-2 border-white bg-sky-600 shadow-md"></span>';
  return wrap;
}

function createPinElement(): HTMLDivElement {
  const wrap = document.createElement("div");
  wrap.className = "flex h-7 w-7 -translate-y-3 items-center justify-center";
  wrap.innerHTML =
    '<svg viewBox="0 0 24 24" class="h-7 w-7 drop-shadow-md" fill="#4f46e5" stroke="#ffffff" stroke-width="1.6">' +
    '<path d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7z"/>' +
    '<circle cx="12" cy="9" r="2.6" fill="#ffffff" stroke="none"/>' +
    "</svg>";
  return wrap;
}

function buildZoneColorExpression(colorMode: "performance" | "operator") {
  if (colorMode === "operator") {
    return [
      "match",
      ["get", "best_operator"],
      "JIO",
      "#0284c7",
      "AIRTEL",
      "#e11d48",
      "VI",
      "#7c3aed",
      "BSNL",
      "#0d9488",
      "OTHER",
      "#6366f1",
      "#64748b",
    ];
  }
  return [
    "match",
    ["get", "performance_category"],
    "strong",
    "#10b981",
    "moderate",
    "#f59e0b",
    "weak",
    "#f43f5e",
    "#64748b",
  ];
}

export function NetworkMap({
  areas,
  selectedAreaId,
  focusCenter,
  colorMode = "performance",
  userLocation = null,
  inspectedLocation = null,
  onSelectArea,
  onMapClick,
}: NetworkMapProps) {
  const { isDark } = useTheme();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const hoverPopupRef = useRef<Popup | null>(null);
  const userMarkerRef = useRef<Marker | null>(null);
  const pinMarkerRef = useRef<Marker | null>(null);

  const areasRef = useRef<AreaSummary[]>(areas);
  const onSelectRef = useRef(onSelectArea);
  const onMapClickRef = useRef(onMapClick);
  const colorModeRef = useRef(colorMode);
  const isDarkRef = useRef(isDark);
  const prevThemeRef = useRef<boolean>(isDark);
  const mapLoadedRef = useRef(false);
  const fellBackRef = useRef(false);
  const skipNextCanvasClickRef = useRef(false);

  const [basemapStatus, setBasemapStatus] = useState<"vector" | "offline">("vector");

  areasRef.current = areas;
  onSelectRef.current = onSelectArea;
  onMapClickRef.current = onMapClick;
  colorModeRef.current = colorMode;
  isDarkRef.current = isDark;

  const areasGeoJson = useMemo(
    () => ({
      type: "FeatureCollection" as const,
      features: areas.map((area) => ({
        type: "Feature" as const,
        id: area.area_id,
        properties: {
          area_id: area.area_id,
          area_key: area.area_key,
          display_name: area.display_name || area.area_key,
          performance_category: area.performance_category,
          confidence_category: area.confidence_category,
          measurement_count: area.measurement_count,
          best_operator: area.best_operator || "NONE",
          carrier_label: area.carrier_label || "",
          median_download_mbps: area.median_download_mbps,
          median_signal_dbm: area.median_signal_dbm,
          selected: area.area_id === selectedAreaId ? 1 : 0,
        },
        geometry: area.geojson,
      })),
    }),
    [areas, selectedAreaId]
  );

  const pointsGeoJson = useMemo(
    () => ({
      type: "FeatureCollection" as const,
      features: areas.map((area) => {
        const shortName = (area.display_name || area.area_key).split(",")[0];
        const speedTag =
          area.median_download_mbps !== null ? `${Math.round(area.median_download_mbps)} Mbps` : "Low sample";
        return {
          type: "Feature" as const,
          properties: {
            area_id: area.area_id,
            area_key: area.area_key,
            display_name: area.display_name || area.area_key,
            short_label: `${shortName} · ${speedTag}`,
            performance_category: area.performance_category,
            best_operator: area.best_operator || "NONE",
            carrier_label: area.carrier_label || "",
            median_download_mbps: area.median_download_mbps,
            median_signal_dbm: area.median_signal_dbm,
            measurement_count: area.measurement_count,
            selected: area.area_id === selectedAreaId ? 1 : 0,
          },
          geometry: {
            type: "Point" as const,
            coordinates: [area.centroid_lon, area.centroid_lat],
          },
        };
      }),
    }),
    [areas, selectedAreaId]
  );

  const areasGeoJsonRef = useRef(areasGeoJson);
  const pointsGeoJsonRef = useRef(pointsGeoJson);
  areasGeoJsonRef.current = areasGeoJson;
  pointsGeoJsonRef.current = pointsGeoJson;

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    if (!pmtilesRegistered) {
      setWorkerUrl(maplibreWorkerUrl);
      const protocol = new Protocol();
      addProtocol("pmtiles", protocol.tile);
      pmtilesRegistered = true;
    }

    const configuredStyle = import.meta.env.VITE_MAP_STYLE_URL?.trim();
    const useLiveStyle = typeof navigator !== "undefined" ? navigator.onLine : true;
    const defaultVectorStyle = isDarkRef.current ? CARTO_DARK_MATTER_STYLE : CARTO_VOYAGER_LIGHT_STYLE;
    const initialStyle = useLiveStyle
      ? configuredStyle || defaultVectorStyle
      : buildFallbackStyle(isDarkRef.current);

    if (!useLiveStyle) {
      fellBackRef.current = true;
      setBasemapStatus("offline");
    }

    const map = new MapLibreMap({
      container: containerRef.current,
      style: initialStyle,
      center: [45, 22],
      zoom: 1.85,
      attributionControl: false,
    });

    map.addControl(new NavigationControl({ showCompass: true, visualizePitch: true }), "top-right");

    const popup = new Popup({
      closeButton: false,
      closeOnClick: false,
      offset: 12,
    });
    hoverPopupRef.current = popup;

    const attachOverlayLayers = () => {
      mapLoadedRef.current = true;
      if (!map.getSource("netradar-cells")) {
        map.addSource("netradar-cells", {
          type: "geojson",
          data: areasGeoJsonRef.current,
        });
      } else {
        (map.getSource("netradar-cells") as GeoJSONSource).setData(areasGeoJsonRef.current);
      }

      if (!map.getSource("netradar-points")) {
        map.addSource("netradar-points", {
          type: "geojson",
          data: pointsGeoJsonRef.current,
        });
      } else {
        (map.getSource("netradar-points") as GeoJSONSource).setData(pointsGeoJsonRef.current);
      }

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const colorExpr = buildZoneColorExpression(colorModeRef.current) as any;

      // Soft outer regional coverage color zone
      if (!map.getLayer("netradar-zone-outer")) {
        map.addLayer({
          id: "netradar-zone-outer",
          type: "circle",
          source: "netradar-points",
          paint: {
            "circle-radius": ["interpolate", ["linear"], ["zoom"], 1, 14, 4.5, 22, 10, 46, 13, 82],
            "circle-color": colorExpr,
            "circle-blur": 0.45,
            "circle-opacity": isDarkRef.current ? 0.34 : 0.26,
          },
        });
      }

      // Inner crisp signal coverage zone
      if (!map.getLayer("netradar-zone-mid")) {
        map.addLayer({
          id: "netradar-zone-mid",
          type: "circle",
          source: "netradar-points",
          paint: {
            "circle-radius": ["interpolate", ["linear"], ["zoom"], 1, 8, 4.5, 13, 10, 28, 13, 48],
            "circle-color": colorExpr,
            "circle-blur": 0.15,
            "circle-opacity": isDarkRef.current ? 0.48 : 0.38,
          },
        });
      }

      if (!map.getLayer("netradar-cells-fill")) {
        map.addLayer({
          id: "netradar-cells-fill",
          type: "fill",
          source: "netradar-cells",
          paint: {
            "fill-color": colorExpr,
            "fill-opacity": ["case", ["==", ["get", "selected"], 1], 0.72, 0.48],
          },
        });
      }

      if (!map.getLayer("netradar-cells-outline")) {
        map.addLayer({
          id: "netradar-cells-outline",
          type: "line",
          source: "netradar-cells",
          paint: {
            "line-color": [
              "case",
              ["==", ["get", "selected"], 1],
              isDarkRef.current ? "#38bdf8" : "#312e81",
              isDarkRef.current ? "#0f172a" : "#ffffff",
            ],
            "line-width": ["case", ["==", ["get", "selected"], 1], 3, 1.5],
          },
        });
      }

      if (!map.getLayer("netradar-area-dots")) {
        map.addLayer({
          id: "netradar-area-dots",
          type: "circle",
          source: "netradar-points",
          paint: {
            "circle-radius": [
              "interpolate",
              ["linear"],
              ["zoom"],
              1,
              ["case", ["==", ["get", "selected"], 1], 9, 5.5],
              6,
              ["case", ["==", ["get", "selected"], 1], 10, 6.5],
              12,
              ["case", ["==", ["get", "selected"], 1], 11, 8],
            ],
            "circle-color": colorExpr,
            "circle-stroke-width": ["case", ["==", ["get", "selected"], 1], 3, 2],
            "circle-stroke-color": isDarkRef.current ? "#0f172a" : "#ffffff",
          },
        });
      }

      if (!map.getLayer("netradar-area-labels")) {
        map.addLayer({
          id: "netradar-area-labels",
          type: "symbol",
          source: "netradar-points",
          minzoom: 3.5,
          layout: {
            "text-field": ["get", "short_label"],
            "text-font": ["Open Sans Bold", "Open Sans Regular"],
            "text-size": ["interpolate", ["linear"], ["zoom"], 3.5, 10, 10, 11.5],
            "text-offset": [0, 1.35],
            "text-anchor": "top",
          },
          paint: {
            "text-color": isDarkRef.current ? "#f8fafc" : "#0f172a",
            "text-halo-color": isDarkRef.current ? "#020617" : "#ffffff",
            "text-halo-width": 1.6,
          },
        });
      }
    };

    const handleAreaSelectClick = (ev: MapLayerMouseEvent) => {
      const feat = ev.features?.[0];
      const areaId = feat?.properties?.area_id as string | undefined;
      if (!areaId) return;
      const found = areasRef.current.find((a) => a.area_id === areaId);
      if (found) {
        skipNextCanvasClickRef.current = true;
        onSelectRef.current(found);
      }
    };

    const showHoverTooltip = (ev: MapLayerMouseEvent) => {
      map.getCanvas().style.cursor = "pointer";
      const props = ev.features?.[0]?.properties;
      if (!props) return;
      const dl =
        props.median_download_mbps !== null && props.median_download_mbps !== undefined
          ? `${Number(props.median_download_mbps).toFixed(1)} Mbps`
          : "Insufficient samples";
      const sig =
        props.median_signal_dbm !== null && props.median_signal_dbm !== undefined
          ? `${Math.round(Number(props.median_signal_dbm))} dBm`
          : "Signal N/A";
      const best =
        props.best_operator === "OTHER" && props.carrier_label
          ? String(props.carrier_label)
          : props.best_operator && props.best_operator !== "NONE"
            ? String(props.best_operator)
            : "—";
      popup
        .setLngLat(ev.lngLat)
        .setHTML(
          `<div class="text-xs leading-snug">
            <div class="font-bold">${String(props.display_name || props.area_key)}</div>
            <div class="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] opacity-85">
              <span><strong>${dl}</strong></span>
              <span>·</span>
              <span>${sig}</span>
              <span>·</span>
              <span>Best: <strong>${best}</strong></span>
            </div>
            <div class="mt-0.5 text-[10px] opacity-70">${Number(props.measurement_count)} sample(s) · Click for full details</div>
          </div>`
        )
        .addTo(map);
    };

    const hideHoverTooltip = () => {
      map.getCanvas().style.cursor = "crosshair";
      popup.remove();
    };

    map.on("load", () => {
      map.getCanvas().style.cursor = "crosshair";
      attachOverlayLayers();

      for (const layerId of [
        "netradar-cells-fill",
        "netradar-area-dots",
        "netradar-zone-mid",
      ]) {
        map.on("click", layerId, handleAreaSelectClick);
        map.on("mouseenter", layerId, showHoverTooltip);
        map.on("mouseleave", layerId, hideHoverTooltip);
      }
    });

    map.on("style.load", () => {
      attachOverlayLayers();
    });

    map.on("click", (ev) => {
      if (skipNextCanvasClickRef.current) {
        skipNextCanvasClickRef.current = false;
        return;
      }
      onMapClickRef.current?.(ev.lngLat.lat, ev.lngLat.lng);
    });

    map.on("error", () => {
      if (!mapLoadedRef.current && !fellBackRef.current) {
        fellBackRef.current = true;
        setBasemapStatus("offline");
        map.setStyle(buildFallbackStyle(isDarkRef.current));
      }
    });

    mapRef.current = map;

    const resizeObserver =
      typeof ResizeObserver !== "undefined" && containerRef.current
        ? new ResizeObserver(() => {
            map.resize();
          })
        : null;
    if (resizeObserver && containerRef.current) {
      resizeObserver.observe(containerRef.current);
    }

    return () => {
      resizeObserver?.disconnect();
      popup.remove();
      userMarkerRef.current?.remove();
      pinMarkerRef.current?.remove();
      mapLoadedRef.current = false;
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // Switch basemap seamlessly when Light / Dark mode toggles.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || prevThemeRef.current === isDark) return;
    prevThemeRef.current = isDark;
    const configuredStyle = import.meta.env.VITE_MAP_STYLE_URL?.trim();
    if (fellBackRef.current) {
      map.setStyle(buildFallbackStyle(isDark), { diff: false });
    } else if (!configuredStyle) {
      map.setStyle(isDark ? CARTO_DARK_MATTER_STYLE : CARTO_VOYAGER_LIGHT_STYLE, { diff: false });
    }
  }, [isDark]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapLoadedRef.current) return;
    (map.getSource("netradar-cells") as GeoJSONSource | undefined)?.setData(areasGeoJson);
    (map.getSource("netradar-points") as GeoJSONSource | undefined)?.setData(pointsGeoJson);
  }, [areasGeoJson, pointsGeoJson]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapLoadedRef.current) return;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const expr = buildZoneColorExpression(colorMode) as any;
    for (const circleLayer of ["netradar-zone-outer", "netradar-zone-mid", "netradar-area-dots"]) {
      if (map.getLayer(circleLayer)) map.setPaintProperty(circleLayer, "circle-color", expr);
    }
    if (map.getLayer("netradar-cells-fill")) {
      map.setPaintProperty("netradar-cells-fill", "fill-color", expr);
    }
  }, [colorMode]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (!userLocation) {
      userMarkerRef.current?.remove();
      userMarkerRef.current = null;
      return;
    }
    if (!userMarkerRef.current) {
      userMarkerRef.current = new Marker({ element: createGpsElement() })
        .setLngLat([userLocation.lon, userLocation.lat])
        .setPopup(
          new Popup({ offset: 14 }).setHTML(
            `<div class="text-xs"><strong class="text-sky-600">Your Present Location</strong><div class="text-[11px] opacity-80 mt-0.5">${userLocation.lat.toFixed(4)}, ${userLocation.lon.toFixed(4)}${userLocation.accuracyM ? ` (±${Math.round(userLocation.accuracyM)}m)` : ""}</div></div>`
          )
        )
        .addTo(map);
    } else {
      userMarkerRef.current.setLngLat([userLocation.lon, userLocation.lat]);
    }
  }, [userLocation]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (!inspectedLocation) {
      pinMarkerRef.current?.remove();
      pinMarkerRef.current = null;
      return;
    }
    if (!pinMarkerRef.current) {
      pinMarkerRef.current = new Marker({ element: createPinElement() })
        .setLngLat([inspectedLocation.lon, inspectedLocation.lat])
        .addTo(map);
    } else {
      pinMarkerRef.current.setLngLat([inspectedLocation.lon, inspectedLocation.lat]);
    }
  }, [inspectedLocation]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !focusCenter) return;
    map.flyTo({
      center: [focusCenter.lon, focusCenter.lat],
      zoom: focusCenter.zoom ?? 13.0,
      duration: 450,
    });
  }, [focusCenter]);

  return (
    <div className="relative h-[390px] sm:h-[520px] lg:h-[580px] w-full min-w-0 overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800 bg-[#eaf0f7] dark:bg-slate-900 shadow-sm">
      <div ref={containerRef} className="h-full w-full min-w-0" />

      {/* Map status chip */}
      <div className="pointer-events-none absolute top-3 left-3 max-w-[calc(100%-60px)] truncate rounded-full border border-slate-200/90 dark:border-slate-700 bg-white/95 dark:bg-slate-900/90 px-3 py-1 text-[11px] font-medium text-slate-700 dark:text-slate-200 shadow-xs backdrop-blur">
        {basemapStatus === "vector" ? (
          <>
            <span className="sm:hidden">Global CARTO Map · Tap any place</span>
            <span className="hidden sm:inline">
              Global Street Atlas ({isDark ? "Dark" : "Daylight"}) · Click any colored zone or place to inspect
            </span>
          </>
        ) : (
          "Offline Global Grid · Cached zone overlays active"
        )}
      </div>

      {/* Floating Legend */}
      <div className="pointer-events-auto absolute bottom-3 left-3 max-w-[295px] rounded-xl border border-slate-200/90 dark:border-slate-700 bg-white/95 dark:bg-slate-900/90 p-3 text-[11px] text-slate-700 dark:text-slate-200 shadow-lg backdrop-blur">
        <div className="font-bold text-slate-900 dark:text-white mb-1.5 flex items-center justify-between gap-2">
          <span>{colorMode === "operator" ? "Operator Color Zones" : "Signal Zone Speed Grade"}</span>
          <span className="text-[10px] font-normal text-slate-500 dark:text-slate-400">Global Atlas</span>
        </div>

        {colorMode === "operator" ? (
          <div className="grid grid-cols-2 gap-x-3 gap-y-1">
            <div className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-sky-600" />
              <span>Jio Zone</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-rose-600" />
              <span>Airtel Zone</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-violet-600" />
              <span>Vi Zone</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-teal-600" />
              <span>BSNL Zone</span>
            </div>
            <div className="flex items-center gap-1.5 col-span-2">
              <span className="h-2.5 w-2.5 rounded-full bg-indigo-500" />
              <span>Global Regional Carrier Zone</span>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-x-3 gap-y-1">
            <div className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-emerald-500" />
              <span>Strong (&ge;25 Mbps)</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-amber-500" />
              <span>Moderate</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-rose-500" />
              <span>Weak (5+ tests)</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-slate-500" />
              <span>Low samples</span>
            </div>
          </div>
        )}

        <div className="mt-2 pt-2 border-t border-slate-200/80 dark:border-slate-700/80 flex items-center gap-3 text-[10px] text-slate-500 dark:text-slate-400">
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-sky-600" /> Present GPS
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-indigo-600" /> Picked Pin
          </span>
        </div>
      </div>
    </div>
  );
}
