import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  addProtocol,
  Map as MapLibreMap,
  Marker,
  NavigationControl,
  Popup,
  setWorkerUrl,
  type GeoJSONSource,
  type LayerSpecification,
  type MapLayerMouseEvent,
  type StyleSpecification,
} from "maplibre-gl";
import maplibreWorkerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?url";
import { Protocol } from "pmtiles";
import { useTheme } from "../hooks/useTheme";
import type { AreaSummary, Operator } from "../types/netradar";

const OPENFREEMAP_LIBERTY_STYLE = "https://tiles.openfreemap.org/styles/liberty";
const CARTO_DARK_MATTER_STYLE =
  "https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json";

export type BasemapViewMode = "street" | "osm" | "satellite";
export type ZoneColorMode = "operator" | "performance" | "off";

const SIM_COLOR_RAMPS: Record<
  Operator,
  { name: string; strong: string; moderate: string; weak: string }
> = {
  JIO: { name: "Jio", strong: "#0284c7", moderate: "#38bdf8", weak: "#93c5fd" },
  AIRTEL: { name: "Airtel", strong: "#e11d48", moderate: "#fb7185", weak: "#fda4af" },
  VI: { name: "Vi", strong: "#7c3aed", moderate: "#a78bfa", weak: "#c4b5fd" },
  BSNL: { name: "BSNL", strong: "#0d9488", moderate: "#2dd4bf", weak: "#99f6e4" },
  OTHER: { name: "Global", strong: "#4f46e5", moderate: "#818cf8", weak: "#c7d2fe" },
};

let cachedModernLibertyStyle: StyleSpecification | null = null;
let pendingLibertyPromise: Promise<StyleSpecification | string> | null = null;

async function getModern3DStreetStyle(): Promise<StyleSpecification | string> {
  if (cachedModernLibertyStyle) {
    return structuredClone(cachedModernLibertyStyle);
  }
  if (!pendingLibertyPromise) {
    pendingLibertyPromise = fetch(OPENFREEMAP_LIBERTY_STYLE)
      .then((res) => {
        if (!res.ok) throw new Error(`Style HTTP ${res.status}`);
        return res.json() as Promise<StyleSpecification>;
      })
      .then((style) => {
        const layers = [...style.layers];
        const enhancedLayers: LayerSpecification[] = [];

        for (const layer of layers) {
          const clone = structuredClone(layer) as Record<string, unknown>;
          const id = String(clone.id ?? "");

          if (id === "park") {
            clone.paint = { ...(clone.paint as Record<string, unknown>), "fill-color": "#c7f0d2", "fill-opacity": 0.75 };
          } else if (id === "landuse_school") {
            clone.paint = { ...(clone.paint as Record<string, unknown>), "fill-color": "#fef3c7", "fill-opacity": 0.88 };
          } else if (id === "landuse_hospital") {
            clone.paint = { ...(clone.paint as Record<string, unknown>), "fill-color": "#ffe4e6", "fill-opacity": 0.88 };
          } else if (id === "building") {
            clone.minzoom = 12;
            clone.paint = {
              ...(clone.paint as Record<string, unknown>),
              "fill-color": "#e2e8f0",
              "fill-outline-color": "#cbd5e1",
            };
          } else if (id === "building-3d") {
            clone.minzoom = 12.5;
            clone.paint = {
              ...(clone.paint as Record<string, unknown>),
              "fill-extrusion-color": "#e6ecf5",
              "fill-extrusion-opacity": 0.9,
            };
          } else if (id === "poi_r1") {
            clone.minzoom = 11.5;
          } else if (id === "poi_r7") {
            clone.minzoom = 12.2;
          } else if (id === "poi_r20") {
            clone.minzoom = 13.0;
          } else if (id === "label_village") {
            clone.minzoom = 7.5;
          } else if (id === "label_other") {
            clone.minzoom = 9.5;
          }
          enhancedLayers.push(clone as LayerSpecification);
        }

        const matchesCategory = (cats: string[]) => [
          "any",
          ["in", ["get", "class"], ["literal", cats]],
          ["in", ["get", "subclass"], ["literal", cats]],
        ];

        const eduFilter = matchesCategory([
          "school",
          "college",
          "university",
          "library",
          "kindergarten",
        ]);
        const healthFilter = matchesCategory([
          "hospital",
          "clinic",
          "doctors",
          "pharmacy",
          "dentist",
        ]);
        const civicFilter = matchesCategory([
          "town_hall",
          "courthouse",
          "police",
          "post_office",
          "fire_station",
          "place_of_worship",
          "community_centre",
          "embassy",
        ]);
        const marketFilter = matchesCategory([
          "mall",
          "supermarket",
          "marketplace",
          "shop",
          "bank",
          "atm",
          "hotel",
          "lodging",
          "fuel",
          "restaurant",
          "cafe",
          "fast_food",
          "park",
          "stadium",
          "sports_centre",
          "museum",
          "theatre",
          "cinema",
          "attraction",
        ]);
        const textFieldExpr = [
          "coalesce",
          ["get", "name:en"],
          ["get", "name:latin"],
          ["get", "name"],
        ];

        const customPoiLayers: Record<string, unknown>[] = [
          {
            id: "nr-poi-schools-dots",
            type: "circle",
            source: "openmaptiles",
            "source-layer": "poi",
            minzoom: 11.2,
            filter: eduFilter,
            paint: {
              "circle-radius": ["interpolate", ["linear"], ["zoom"], 11.2, 4, 15, 6.5],
              "circle-color": "#d97706",
              "circle-stroke-width": 1.6,
              "circle-stroke-color": "#ffffff",
            },
          },
          {
            id: "nr-poi-schools-labels",
            type: "symbol",
            source: "openmaptiles",
            "source-layer": "poi",
            minzoom: 11.4,
            filter: eduFilter,
            layout: {
              "text-field": textFieldExpr,
              "text-font": ["Noto Sans Bold"],
              "text-size": ["interpolate", ["linear"], ["zoom"], 11.4, 10, 15, 12],
              "text-offset": [0, 1.15],
              "text-anchor": "top",
              "text-max-width": 10,
              "text-padding": 2,
            },
            paint: {
              "text-color": "#92400e",
              "text-halo-color": "#ffffff",
              "text-halo-width": 1.6,
            },
          },
          {
            id: "nr-poi-health-dots",
            type: "circle",
            source: "openmaptiles",
            "source-layer": "poi",
            minzoom: 11.6,
            filter: healthFilter,
            paint: {
              "circle-radius": ["interpolate", ["linear"], ["zoom"], 11.6, 3.8, 15, 6],
              "circle-color": "#e11d48",
              "circle-stroke-width": 1.5,
              "circle-stroke-color": "#ffffff",
            },
          },
          {
            id: "nr-poi-health-labels",
            type: "symbol",
            source: "openmaptiles",
            "source-layer": "poi",
            minzoom: 12.0,
            filter: healthFilter,
            layout: {
              "text-field": textFieldExpr,
              "text-font": ["Noto Sans Bold"],
              "text-size": 10.5,
              "text-offset": [0, 1.15],
              "text-anchor": "top",
              "text-max-width": 9,
              "text-padding": 2,
            },
            paint: {
              "text-color": "#be123c",
              "text-halo-color": "#ffffff",
              "text-halo-width": 1.5,
            },
          },
          {
            id: "nr-poi-civic-dots",
            type: "circle",
            source: "openmaptiles",
            "source-layer": "poi",
            minzoom: 11.8,
            filter: civicFilter,
            paint: {
              "circle-radius": 3.8,
              "circle-color": "#4f46e5",
              "circle-stroke-width": 1.4,
              "circle-stroke-color": "#ffffff",
            },
          },
          {
            id: "nr-poi-civic-labels",
            type: "symbol",
            source: "openmaptiles",
            "source-layer": "poi",
            minzoom: 12.2,
            filter: civicFilter,
            layout: {
              "text-field": textFieldExpr,
              "text-font": ["Noto Sans Bold"],
              "text-size": 10.2,
              "text-offset": [0, 1.1],
              "text-anchor": "top",
              "text-max-width": 9,
              "text-padding": 2,
            },
            paint: {
              "text-color": "#3730a3",
              "text-halo-color": "#ffffff",
              "text-halo-width": 1.5,
            },
          },
          {
            id: "nr-poi-commerce-dots",
            type: "circle",
            source: "openmaptiles",
            "source-layer": "poi",
            minzoom: 12.5,
            filter: marketFilter,
            paint: {
              "circle-radius": 3.4,
              "circle-color": "#059669",
              "circle-stroke-width": 1.2,
              "circle-stroke-color": "#ffffff",
            },
          },
          {
            id: "nr-poi-commerce-labels",
            type: "symbol",
            source: "openmaptiles",
            "source-layer": "poi",
            minzoom: 12.8,
            filter: marketFilter,
            layout: {
              "text-field": textFieldExpr,
              "text-font": ["Noto Sans Regular"],
              "text-size": 10,
              "text-offset": [0, 1.05],
              "text-anchor": "top",
              "text-max-width": 9,
              "text-padding": 2,
            },
            paint: {
              "text-color": "#065f46",
              "text-halo-color": "#ffffff",
              "text-halo-width": 1.4,
            },
          },
        ];

        const nextStyle: StyleSpecification = {
          ...style,
          name: "netradar-modern-3d-poi",
          layers: [...enhancedLayers, ...(customPoiLayers as LayerSpecification[])],
        };
        cachedModernLibertyStyle = nextStyle;
        return structuredClone(nextStyle);
      })
      .catch(() => OPENFREEMAP_LIBERTY_STYLE);
  }
  return pendingLibertyPromise;
}

function buildOsmFullDetailStyle(): StyleSpecification {
  return {
    version: 8,
    name: "netradar-osm-full-detail",
    sources: {
      osm: {
        type: "raster",
        tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"],
        tileSize: 256,
        maxzoom: 19,
      },
    },
    layers: [{ id: "osm-detail-tiles", type: "raster", source: "osm" }],
  };
}

function buildSatelliteStyle(): StyleSpecification {
  return {
    version: 8,
    name: "netradar-esri-satellite",
    sources: {
      satellite: {
        type: "raster",
        tiles: [
          "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
        ],
        tileSize: 256,
        maxzoom: 19,
      },
      labels: {
        type: "raster",
        tiles: [
          "https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}",
        ],
        tileSize: 256,
        maxzoom: 19,
      },
    },
    layers: [
      { id: "satellite-base", type: "raster", source: "satellite" },
      { id: "satellite-labels", type: "raster", source: "labels", paint: { "raster-opacity": 0.92 } },
    ],
  };
}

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
      graticule: { type: "geojson", data: buildOfflineGridGeoJson() },
    },
    layers: [
      { id: "bg", type: "background", paint: { "background-color": isDark ? "#081226" : "#eaf0f7" } },
      {
        id: "graticule-lines",
        type: "line",
        source: "graticule",
        paint: { "line-color": isDark ? "#1e293b" : "#cbd5e1", "line-width": 1 },
      },
    ],
  };
}

function createCircleRing(lat: number, lon: number, radiusMeters: number, steps = 40): number[][] {
  const coords: number[][] = [];
  const dLat = radiusMeters / 111320;
  const dLon = radiusMeters / (111320 * Math.max(0.15, Math.cos((lat * Math.PI) / 180)));
  for (let i = 0; i <= steps; i += 1) {
    const theta = (i / steps) * 2 * Math.PI;
    coords.push([lon + dLon * Math.cos(theta), lat + dLat * Math.sin(theta)]);
  }
  return coords;
}

function buildInspectedZoneGeoJson(
  loc: { lat: number; lon: number; label?: string } | null,
  colorHex: string
) {
  if (!loc) {
    return { type: "FeatureCollection" as const, features: [] };
  }
  return {
    type: "FeatureCollection" as const,
    features: [
      {
        type: "Feature" as const,
        properties: { role: "outer", color: colorHex },
        geometry: {
          type: "Polygon" as const,
          coordinates: [createCircleRing(loc.lat, loc.lon, 1100)],
        },
      },
      {
        type: "Feature" as const,
        properties: { role: "inner", color: colorHex },
        geometry: {
          type: "Polygon" as const,
          coordinates: [createCircleRing(loc.lat, loc.lon, 520)],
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
  colorMode?: ZoneColorMode;
  activeOperator?: "" | Operator;
  userLocation?: { lat: number; lon: number; accuracyM?: number } | null;
  inspectedLocation?: { lat: number; lon: number; label?: string } | null;
  inspectedZoneColor?: string | null;
  overlayCard?: ReactNode;
  onSelectArea: (area: AreaSummary) => void;
  onMapClick?: (lat: number, lon: number, featureLabel?: string, featureType?: string) => void;
  onViewportChange?: (lat: number, lon: number) => void;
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
  wrap.className = "flex h-8 w-8 -translate-y-3.5 items-center justify-center";
  wrap.innerHTML =
    '<svg viewBox="0 0 24 24" class="h-8 w-8 drop-shadow-lg" fill="#ea4335" stroke="#ffffff" stroke-width="1.5">' +
    '<path d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7z"/>' +
    '<circle cx="12" cy="9" r="2.7" fill="#ffffff" stroke="none"/>' +
    "</svg>";
  return wrap;
}

function buildZoneColorExpression(
  colorMode: ZoneColorMode,
  activeOperator: "" | Operator
) {
  if (colorMode === "performance") {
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

  if (activeOperator) {
    const ramp = SIM_COLOR_RAMPS[activeOperator] ?? SIM_COLOR_RAMPS.OTHER;
    return [
      "match",
      ["get", "performance_category"],
      "strong",
      ramp.strong,
      "moderate",
      ramp.moderate,
      "weak",
      ramp.weak,
      ramp.moderate,
    ];
  }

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
    "#4f46e5",
    "#64748b",
  ];
}

function formatOsmPoiCategory(osmClass: string | undefined): string {
  switch ((osmClass || "").toLowerCase()) {
    case "university":
    case "college":
      return "College / University";
    case "school":
    case "kindergarten":
      return "School / Campus";
    case "library":
      return "Library / Institute";
    case "hospital":
    case "clinic":
    case "doctors":
      return "Hospital / Clinic";
    case "place_of_worship":
      return "Temple / Worship";
    case "town_hall":
    case "courthouse":
    case "police":
    case "post_office":
      return "Government / Civic";
    case "mall":
    case "supermarket":
    case "marketplace":
    case "shop":
      return "Shop / Market";
    case "rail":
    case "bus":
    case "airport":
      return "Transit Hub";
    case "park":
      return "Park / Ground";
    default:
      return "Institution / Landmark";
  }
}

const GLOBAL_ZONE_LAYER_IDS = [
  "netradar-zone-outer",
  "netradar-zone-mid",
  "netradar-cells-fill",
  "netradar-cells-outline",
  "netradar-area-dots",
  "netradar-area-labels",
] as const;

export function NetworkMap({
  areas,
  selectedAreaId,
  focusCenter,
  colorMode = "operator",
  activeOperator = "",
  userLocation = null,
  inspectedLocation = null,
  inspectedZoneColor = "#0284c7",
  overlayCard = null,
  onSelectArea,
  onMapClick,
  onViewportChange,
}: NetworkMapProps) {
  const { isDark } = useTheme();
  const [mapMode, setMapMode] = useState<BasemapViewMode>("street");

  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const hoverPopupRef = useRef<Popup | null>(null);
  const userMarkerRef = useRef<Marker | null>(null);
  const pinMarkerRef = useRef<Marker | null>(null);

  const areasRef = useRef<AreaSummary[]>(areas);
  const onSelectRef = useRef(onSelectArea);
  const onMapClickRef = useRef(onMapClick);
  const onViewportChangeRef = useRef(onViewportChange);
  const colorModeRef = useRef(colorMode);
  const activeOperatorRef = useRef(activeOperator);
  const isDarkRef = useRef(isDark);
  const mapModeRef = useRef(mapMode);
  const prevStyleKeyRef = useRef<string>(`${isDark ? "dark" : "light"}:${mapMode}`);
  const mapLoadedRef = useRef(false);
  const fellBackRef = useRef(false);
  const skipNextCanvasClickRef = useRef(false);

  const [basemapStatus, setBasemapStatus] = useState<"live" | "offline">("live");

  areasRef.current = areas;
  onSelectRef.current = onSelectArea;
  onMapClickRef.current = onMapClick;
  onViewportChangeRef.current = onViewportChange;
  colorModeRef.current = colorMode;
  activeOperatorRef.current = activeOperator;
  isDarkRef.current = isDark;
  mapModeRef.current = mapMode;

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
          area.median_download_mbps !== null
            ? `${Math.round(area.median_download_mbps)} Mbps`
            : "Low sample";
        const simTag = activeOperator
          ? `${SIM_COLOR_RAMPS[activeOperator].name} · ${speedTag}`
          : `${shortName} · ${speedTag}`;
        return {
          type: "Feature" as const,
          properties: {
            area_id: area.area_id,
            area_key: area.area_key,
            display_name: area.display_name || area.area_key,
            short_label: simTag,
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
    [activeOperator, areas, selectedAreaId]
  );

  const inspectedZoneGeoJson = useMemo(
    () => buildInspectedZoneGeoJson(inspectedLocation, inspectedZoneColor || "#0284c7"),
    [inspectedLocation, inspectedZoneColor]
  );

  const areasGeoJsonRef = useRef(areasGeoJson);
  const pointsGeoJsonRef = useRef(pointsGeoJson);
  const inspectedZoneGeoJsonRef = useRef(inspectedZoneGeoJson);
  areasGeoJsonRef.current = areasGeoJson;
  pointsGeoJsonRef.current = pointsGeoJson;
  inspectedZoneGeoJsonRef.current = inspectedZoneGeoJson;

  async function resolveBasemapStyle(
    darkMode: boolean,
    layerMode: BasemapViewMode
  ): Promise<string | StyleSpecification> {
    if (fellBackRef.current) return buildFallbackStyle(darkMode);
    if (layerMode === "satellite") return buildSatelliteStyle();
    if (layerMode === "osm") return buildOsmFullDetailStyle();
    const configuredStyle = import.meta.env.VITE_MAP_STYLE_URL?.trim();
    if (configuredStyle) return configuredStyle;
    if (darkMode) return CARTO_DARK_MATTER_STYLE;
    return getModern3DStreetStyle();
  }

  useEffect(() => {
    let disposed = false;
    if (!containerRef.current || mapRef.current) return;

    if (!pmtilesRegistered) {
      setWorkerUrl(maplibreWorkerUrl);
      const protocol = new Protocol();
      addProtocol("pmtiles", protocol.tile);
      pmtilesRegistered = true;
    }

    const useLiveStyle = typeof navigator !== "undefined" ? navigator.onLine : true;
    if (!useLiveStyle) {
      fellBackRef.current = true;
      setBasemapStatus("offline");
    }

    void resolveBasemapStyle(isDarkRef.current, mapModeRef.current).then((initialStyle) => {
      if (disposed || !containerRef.current) return;

      const map = new MapLibreMap({
        container: containerRef.current,
        style: initialStyle,
        center: [77.61, 12.9716],
        zoom: 12.2,
        pitch: 28,
        attributionControl: false,
      });

      map.addControl(new NavigationControl({ showCompass: true, visualizePitch: true }), "top-right");

      const popup = new Popup({ closeButton: false, closeOnClick: false, offset: 12 });
      hoverPopupRef.current = popup;

      const attachOverlayLayers = () => {
        mapLoadedRef.current = true;
        if (!map.getSource("netradar-cells")) {
          map.addSource("netradar-cells", { type: "geojson", data: areasGeoJsonRef.current });
        } else {
          (map.getSource("netradar-cells") as GeoJSONSource).setData(areasGeoJsonRef.current);
        }

        if (!map.getSource("netradar-points")) {
          map.addSource("netradar-points", { type: "geojson", data: pointsGeoJsonRef.current });
        } else {
          (map.getSource("netradar-points") as GeoJSONSource).setData(pointsGeoJsonRef.current);
        }

        if (!map.getSource("netradar-inspected-zone")) {
          map.addSource("netradar-inspected-zone", {
            type: "geojson",
            data: inspectedZoneGeoJsonRef.current,
          });
        } else {
          (map.getSource("netradar-inspected-zone") as GeoJSONSource).setData(
            inspectedZoneGeoJsonRef.current
          );
        }

        const isHidden = colorModeRef.current === "off";
        const vis = isHidden ? "none" : "visible";
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const colorExpr = buildZoneColorExpression(colorModeRef.current, activeOperatorRef.current) as any;

        if (!map.getLayer("netradar-zone-outer")) {
          map.addLayer({
            id: "netradar-zone-outer",
            type: "circle",
            source: "netradar-points",
            layout: { visibility: vis },
            paint: {
              "circle-radius": [
                "interpolate",
                ["linear"],
                ["zoom"],
                1, 16,
                4.5, 30,
                9, 54,
                12, 108,
                14, 175,
              ],
              "circle-color": colorExpr,
              "circle-blur": 0.55,
              "circle-opacity":
                isDarkRef.current || mapModeRef.current !== "street" ? 0.34 : 0.25,
            },
          });
        }

        if (!map.getLayer("netradar-zone-mid")) {
          map.addLayer({
            id: "netradar-zone-mid",
            type: "circle",
            source: "netradar-points",
            layout: { visibility: vis },
            paint: {
              "circle-radius": [
                "interpolate",
                ["linear"],
                ["zoom"],
                1, 9,
                4.5, 16,
                9, 32,
                12, 62,
                14, 96,
              ],
              "circle-color": colorExpr,
              "circle-blur": 0.24,
              "circle-opacity":
                isDarkRef.current || mapModeRef.current !== "street" ? 0.44 : 0.34,
            },
          });
        }

        if (!map.getLayer("netradar-cells-fill")) {
          map.addLayer({
            id: "netradar-cells-fill",
            type: "fill",
            source: "netradar-cells",
            layout: { visibility: vis },
            paint: {
              "fill-color": colorExpr,
              "fill-opacity": ["case", ["==", ["get", "selected"], 1], 0.42, 0.3],
            },
          });
        }

        if (!map.getLayer("netradar-cells-outline")) {
          map.addLayer({
            id: "netradar-cells-outline",
            type: "line",
            source: "netradar-cells",
            layout: { visibility: vis },
            paint: {
              "line-color": [
                "case",
                ["==", ["get", "selected"], 1],
                isDarkRef.current ? "#38bdf8" : "#1e1b4b",
                ["==", ["get", "performance_category"], "weak"],
                "#e11d48",
                "#ffffff",
              ],
              "line-width": ["case", ["==", ["get", "selected"], 1], 3, 1.5],
            },
          });
        }

        // Clicked-place dedicated Signal Zone highlight (stays visible even in Zones Off mode!)
        if (!map.getLayer("netradar-inspected-outer")) {
          map.addLayer({
            id: "netradar-inspected-outer",
            type: "fill",
            source: "netradar-inspected-zone",
            filter: ["==", ["get", "role"], "outer"],
            paint: {
              "fill-color": ["get", "color"],
              "fill-opacity": 0.16,
            },
          });
        }

        if (!map.getLayer("netradar-inspected-fill")) {
          map.addLayer({
            id: "netradar-inspected-fill",
            type: "fill",
            source: "netradar-inspected-zone",
            filter: ["==", ["get", "role"], "inner"],
            paint: {
              "fill-color": ["get", "color"],
              "fill-opacity": 0.32,
            },
          });
        }

        if (!map.getLayer("netradar-inspected-outline")) {
          map.addLayer({
            id: "netradar-inspected-outline",
            type: "line",
            source: "netradar-inspected-zone",
            filter: ["==", ["get", "role"], "inner"],
            paint: {
              "line-color": ["get", "color"],
              "line-width": 2.6,
              "line-dasharray": [2, 1.5],
            },
          });
        }

        if (!map.getLayer("netradar-area-dots")) {
          map.addLayer({
            id: "netradar-area-dots",
            type: "circle",
            source: "netradar-points",
            layout: { visibility: vis },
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
                ["case", ["==", ["get", "selected"], 1], 11.5, 8],
              ],
              "circle-color": colorExpr,
              "circle-stroke-width": ["case", ["==", ["get", "selected"], 1], 3, 2],
              "circle-stroke-color": isDarkRef.current ? "#0f172a" : "#ffffff",
            },
          });
        }

        if (mapModeRef.current === "street" && !fellBackRef.current && !map.getLayer("netradar-area-labels")) {
          const fontStack = isDarkRef.current
            ? ["Open Sans Bold", "Open Sans Regular"]
            : ["Noto Sans Bold"];
          map.addLayer({
            id: "netradar-area-labels",
            type: "symbol",
            source: "netradar-points",
            minzoom: 5.0,
            layout: {
              visibility: vis,
              "text-field": ["get", "short_label"],
              "text-font": fontStack,
              "text-size": ["interpolate", ["linear"], ["zoom"], 5, 10, 11, 11.5],
              "text-offset": [0, 1.35],
              "text-anchor": "top",
              "text-padding": 3,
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
        const simLabel = activeOperatorRef.current
          ? SIM_COLOR_RAMPS[activeOperatorRef.current].name
          : props.best_operator === "OTHER" && props.carrier_label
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
                <span>${activeOperatorRef.current ? "SIM" : "Best"}: <strong>${simLabel}</strong></span>
              </div>
              <div class="mt-0.5 text-[10px] opacity-70">${Number(props.measurement_count)} sample(s) · Tap to view all SIM speeds</div>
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

        for (const layerId of ["netradar-cells-fill", "netradar-area-dots", "netradar-zone-mid"]) {
          map.on("click", layerId, handleAreaSelectClick);
          map.on("mouseenter", layerId, showHoverTooltip);
          map.on("mouseleave", layerId, hideHoverTooltip);
        }
      });

      map.on("style.load", () => {
        if (!map.getSource("netradar-cells")) {
          attachOverlayLayers();
        }
      });

      map.on("click", (ev) => {
        if (skipNextCanvasClickRef.current) {
          skipNextCanvasClickRef.current = false;
          return;
        }
        let featureLabel: string | undefined;
        let featureType: string | undefined;
        try {
          const candidateLayers = [
            "nr-poi-schools-labels",
            "nr-poi-schools-dots",
            "nr-poi-health-labels",
            "nr-poi-health-dots",
            "nr-poi-civic-labels",
            "nr-poi-civic-dots",
            "nr-poi-commerce-labels",
            "nr-poi-commerce-dots",
            "poi_r1",
            "poi_r7",
            "poi_r20",
            "poi_transit",
          ].filter((lid) => Boolean(map.getLayer(lid)));
          if (candidateLayers.length > 0) {
            const hits = map.queryRenderedFeatures(ev.point, { layers: candidateLayers });
            const hit = hits.find(
              (h) =>
                h.properties &&
                (h.properties["name:en"] || h.properties["name:latin"] || h.properties.name)
            );
            if (hit?.properties) {
              featureLabel = String(
                hit.properties["name:en"] || hit.properties["name:latin"] || hit.properties.name
              );
              featureType = formatOsmPoiCategory(
                String(hit.properties.subclass || hit.properties.class || "")
              );
            }
          }
        } catch {
          // Ignore query failure on raster styles
        }

        if (onMapClickRef.current) {
          onMapClickRef.current(ev.lngLat.lat, ev.lngLat.lng, featureLabel, featureType);
        }
      });

      map.on("moveend", () => {
        if (onViewportChangeRef.current) {
          const c = map.getCenter();
          onViewportChangeRef.current(c.lat, c.lng);
        }
      });

      map.on("error", () => {
        if (!fellBackRef.current) {
          fellBackRef.current = true;
          setBasemapStatus("offline");
          map.setStyle(buildFallbackStyle(isDarkRef.current));
        }
      });

      mapRef.current = map;
    });

    return () => {
      disposed = true;
      userMarkerRef.current?.remove();
      pinMarkerRef.current?.remove();
      hoverPopupRef.current?.remove();
      mapRef.current?.remove();
      mapRef.current = null;
      mapLoadedRef.current = false;
    };
  }, []);

  // Switch basemap style cleanly
  useEffect(() => {
    const map = mapRef.current;
    const styleKey = `${isDark ? "dark" : "light"}:${mapMode}`;
    if (!map || prevStyleKeyRef.current === styleKey) return;
    prevStyleKeyRef.current = styleKey;
    fellBackRef.current = false;
    setBasemapStatus("live");
    void resolveBasemapStyle(isDark, mapMode).then((nextStyle) => {
      mapRef.current?.setStyle(nextStyle);
    });
  }, [isDark, mapMode]);

  // Update GeoJSON sources when data or inspected spot changes
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapLoadedRef.current) return;
    (map.getSource("netradar-cells") as GeoJSONSource | undefined)?.setData(areasGeoJson);
    (map.getSource("netradar-points") as GeoJSONSource | undefined)?.setData(pointsGeoJson);
    (map.getSource("netradar-inspected-zone") as GeoJSONSource | undefined)?.setData(
      inspectedZoneGeoJson
    );
  }, [areasGeoJson, pointsGeoJson, inspectedZoneGeoJson]);

  // Update zone visibility & colors dynamically when Zone Mode, SIM, or Theme changes
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapLoadedRef.current) return;
    const isHidden = colorMode === "off";
    const vis = isHidden ? "none" : "visible";
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const expr = buildZoneColorExpression(colorMode, activeOperator) as any;
    const zoneOpacityOuter = isDark || mapMode !== "street" ? 0.34 : 0.25;
    const zoneOpacityMid = isDark || mapMode !== "street" ? 0.44 : 0.34;
    try {
      for (const lid of GLOBAL_ZONE_LAYER_IDS) {
        if (map.getLayer(lid)) {
          map.setLayoutProperty(lid, "visibility", vis);
        }
      }
      if (!isHidden) {
        if (map.getLayer("netradar-zone-outer")) {
          map.setPaintProperty("netradar-zone-outer", "circle-color", expr);
          map.setPaintProperty("netradar-zone-outer", "circle-opacity", zoneOpacityOuter);
        }
        if (map.getLayer("netradar-zone-mid")) {
          map.setPaintProperty("netradar-zone-mid", "circle-color", expr);
          map.setPaintProperty("netradar-zone-mid", "circle-opacity", zoneOpacityMid);
        }
        if (map.getLayer("netradar-cells-fill")) {
          map.setPaintProperty("netradar-cells-fill", "fill-color", expr);
        }
        if (map.getLayer("netradar-area-dots")) {
          map.setPaintProperty("netradar-area-dots", "circle-color", expr);
        }
      }
    } catch {
      // Ignore while style transition runs
    }
  }, [activeOperator, colorMode, isDark, mapMode]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !focusCenter) return;
    const targetZoom = focusCenter.zoom ?? 14.0;
    map.flyTo({
      center: [focusCenter.lon, focusCenter.lat],
      zoom: targetZoom,
      pitch: targetZoom >= 12.5 ? 35 : targetZoom >= 9 ? 18 : 0,
      duration: 850,
    });
  }, [focusCenter]);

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

  const activeRamp = activeOperator ? SIM_COLOR_RAMPS[activeOperator] : null;

  return (
    <div className="relative h-full w-full overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-900 shadow-sm">
      <div
        ref={containerRef}
        className={`h-full w-full ${mapMode === "osm" && isDark ? "brightness-90 contrast-105" : ""}`}
        aria-label="Global Network Signal Atlas"
      />

      {/* Top-Left 3-Mode Layer Switcher */}
      <div className="pointer-events-auto absolute top-3 left-3 flex flex-wrap items-center gap-2 pr-14">
        <div className="inline-flex rounded-xl border border-slate-200/90 dark:border-slate-700 bg-white/95 dark:bg-slate-900/90 p-1 text-[10px] sm:text-[11px] font-bold shadow-md backdrop-blur">
          <button
            type="button"
            onClick={() => setMapMode("street")}
            aria-pressed={mapMode === "street"}
            className={`rounded-lg px-2 sm:px-2.5 py-1 cursor-pointer transition ${
              mapMode === "street"
                ? "bg-sky-600 text-white shadow-2xs"
                : "text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
            }`}
          >
            3D Modern
          </button>
          <button
            type="button"
            onClick={() => setMapMode("osm")}
            aria-pressed={mapMode === "osm"}
            className={`rounded-lg px-2 sm:px-2.5 py-1 cursor-pointer transition ${
              mapMode === "osm"
                ? "bg-sky-600 text-white shadow-2xs"
                : "text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
            }`}
          >
            OSM All Details
          </button>
          <button
            type="button"
            onClick={() => setMapMode("satellite")}
            aria-pressed={mapMode === "satellite"}
            className={`rounded-lg px-2 sm:px-2.5 py-1 cursor-pointer transition ${
              mapMode === "satellite"
                ? "bg-sky-600 text-white shadow-2xs"
                : "text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
            }`}
          >
            Satellite
          </button>
        </div>

        <span className="hidden md:inline-flex items-center rounded-full border border-slate-200/90 dark:border-slate-700 bg-white/95 dark:bg-slate-900/90 px-3 py-1 text-[11px] font-medium text-slate-700 dark:text-slate-200 shadow-xs backdrop-blur">
          {basemapStatus === "live"
            ? mapMode === "satellite"
              ? "Satellite + Hybrid Labels"
              : mapMode === "osm"
                ? "Complete OSM · Every school, college, shop, institution & village"
                : "3D Buildings, Schools, Colleges, Temples, Hospitals & Villages"
            : "Offline Global Grid"}
        </span>
      </div>

      {/* Dynamic Floating Legend */}
      <div className="pointer-events-auto absolute bottom-3 left-3 max-w-[335px] rounded-xl border border-slate-200/90 dark:border-slate-700 bg-white/95 dark:bg-slate-900/92 p-3 text-[11px] text-slate-700 dark:text-slate-200 shadow-lg backdrop-blur">
        {colorMode === "off" ? (
          <div className="space-y-1">
            <div className="font-extrabold text-slate-900 dark:text-white">
              Clean Map View (Area Signal Zones Hidden)
            </div>
            <p className="text-[10px] text-slate-500 dark:text-slate-400">
              Click any institution, building, or village to highlight its personal Signal Zone.
            </p>
          </div>
        ) : (
          <>
            <div className="font-extrabold text-slate-900 dark:text-white mb-1.5 flex items-center justify-between gap-2">
              <span>
                {colorMode === "performance"
                  ? "Speed Grade Zones"
                  : activeRamp
                    ? `${activeRamp.name} Network Color Zones`
                    : "All SIMs — Dominant Carrier"}
              </span>
              <span className="text-[10px] font-semibold text-sky-600 dark:text-sky-400">
                Live Zones
              </span>
            </div>

            {colorMode === "performance" ? (
              <div className="grid grid-cols-2 gap-x-3 gap-y-1">
                <div className="flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-sm bg-emerald-500" />
                  <span>Strong (&ge;25 Mbps)</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-sm bg-amber-500" />
                  <span>Moderate (4G)</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-sm bg-rose-500" />
                  <span>Weak Signal</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-sm bg-slate-500" />
                  <span>Low samples</span>
                </div>
              </div>
            ) : activeRamp ? (
              <div className="space-y-1">
                <div className="flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: activeRamp.strong }} />
                  <span>Strong {activeRamp.name} (5G / Fast)</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: activeRamp.moderate }} />
                  <span>Good {activeRamp.name} (4G Everyday)</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span
                    className="h-2.5 w-2.5 rounded-full border border-rose-500"
                    style={{ backgroundColor: activeRamp.weak }}
                  />
                  <span>Weak {activeRamp.name} (Low bars / Slow)</span>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-x-3 gap-y-1">
                <div className="flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-sky-600" />
                  <span>Jio Best</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-rose-600" />
                  <span>Airtel Best</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-violet-600" />
                  <span>Vi Best</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-teal-600" />
                  <span>BSNL Best</span>
                </div>
                <div className="flex items-center gap-1.5 col-span-2">
                  <span className="h-2.5 w-2.5 rounded-full bg-indigo-500" />
                  <span>Global Carrier Zone</span>
                </div>
              </div>
            )}

            <div className="mt-2 pt-2 border-t border-slate-200/80 dark:border-slate-700/80 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[10px] text-slate-500 dark:text-slate-400">
              {mapMode === "street" && !isDark && (
                <>
                  <span className="inline-flex items-center gap-1">
                    <span className="h-2 w-2 rounded-full bg-amber-600" /> Schools/Colleges
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="h-2 w-2 rounded-full bg-indigo-600" /> Civic/Temples
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="h-2 w-2 rounded-full bg-rose-600" /> Hospitals
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="h-2 w-2 rounded-full bg-emerald-600" /> Shops/Parks
                  </span>
                </>
              )}
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-full bg-[#ea4335]" /> Selected Zone
              </span>
            </div>
          </>
        )}
      </div>

      {/* On-Map Clicked Place Full Quick Info Card (desktop/tablet) */}
      {overlayCard && (
        <div className="pointer-events-auto hidden sm:block absolute bottom-3 right-3 z-20 w-[260px] md:w-[325px] max-w-[calc(100%-18.5rem)]">
          {overlayCard}
        </div>
      )}
    </div>
  );
}
