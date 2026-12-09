import { useEffect, useMemo, useRef } from "react";
import {
  addProtocol,
  Map as MapLibreMap,
  NavigationControl,
  setWorkerUrl,
  type GeoJSONSource,
  type MapLayerMouseEvent,
  type StyleSpecification,
} from "maplibre-gl";
import maplibreWorkerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?url";
import { Protocol } from "pmtiles";
import type { AreaSummary } from "../types/netradar";

const INDIA_CITIES = {
  type: "FeatureCollection" as const,
  features: [
    { name: "Bengaluru", coords: [77.5946, 12.9716] },
    { name: "Mumbai", coords: [72.8777, 19.076] },
    { name: "New Delhi", coords: [77.209, 28.6139] },
    { name: "Hyderabad", coords: [78.4867, 17.385] },
    { name: "Chennai", coords: [80.2707, 13.0827] },
    { name: "Pune", coords: [73.8567, 18.5204] },
    { name: "Kolkata", coords: [88.3639, 22.5726] },
  ].map((c) => ({
    type: "Feature" as const,
    properties: { name: c.name },
    geometry: { type: "Point" as const, coordinates: c.coords },
  })),
};

function buildOfflineGridGeoJson() {
  const features = [];
  for (let lat = 6; lat <= 38; lat += 2) {
    features.push({
      type: "Feature" as const,
      properties: {},
      geometry: {
        type: "LineString" as const,
        coordinates: [
          [66, lat],
          [98, lat],
        ],
      },
    });
  }
  for (let lon = 68; lon <= 98; lon += 2) {
    features.push({
      type: "Feature" as const,
      properties: {},
      geometry: {
        type: "LineString" as const,
        coordinates: [
          [lon, 6],
          [lon, 38],
        ],
      },
    });
  }
  return { type: "FeatureCollection" as const, features };
}

function buildFallbackStyle(): StyleSpecification {
  return {
    version: 8,
    name: "netradar-offline-grid",
    sources: {
      graticule: {
        type: "geojson",
        data: buildOfflineGridGeoJson(),
      },
      cities: {
        type: "geojson",
        data: INDIA_CITIES,
      },
    },
    layers: [
      {
        id: "bg",
        type: "background",
        paint: { "background-color": "#07111f" },
      },
      {
        id: "graticule-lines",
        type: "line",
        source: "graticule",
        paint: {
          "line-color": "#16263f",
          "line-width": 1,
        },
      },
      {
        id: "city-dots",
        type: "circle",
        source: "cities",
        paint: {
          "circle-radius": 4,
          "circle-color": "#38bdf8",
          "circle-stroke-width": 1.5,
          "circle-stroke-color": "#0f172a",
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
  onSelectArea: (area: AreaSummary) => void;
}

export function NetworkMap({
  areas,
  selectedAreaId,
  focusCenter,
  onSelectArea,
}: NetworkMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const areasRef = useRef<AreaSummary[]>(areas);
  const onSelectRef = useRef(onSelectArea);

  areasRef.current = areas;
  onSelectRef.current = onSelectArea;

  const areasGeoJson = useMemo(
    () => ({
      type: "FeatureCollection" as const,
      features: areas.map((area) => ({
        type: "Feature" as const,
        id: area.area_id,
        properties: {
          area_id: area.area_id,
          area_key: area.area_key,
          performance_category: area.performance_category,
          confidence_category: area.confidence_category,
          measurement_count: area.measurement_count,
          selected: area.area_id === selectedAreaId ? 1 : 0,
        },
        geometry: area.geojson,
      })),
    }),
    [areas, selectedAreaId]
  );

  const areasGeoJsonRef = useRef(areasGeoJson);
  areasGeoJsonRef.current = areasGeoJson;
  const mapLoadedRef = useRef(false);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    if (!pmtilesRegistered) {
      setWorkerUrl(maplibreWorkerUrl);
      const protocol = new Protocol();
      addProtocol("pmtiles", protocol.tile);
      pmtilesRegistered = true;
    }

    const customStyle = import.meta.env.VITE_MAP_STYLE_URL?.trim();
    const map = new MapLibreMap({
      container: containerRef.current,
      style: customStyle || buildFallbackStyle(),
      center: [78.5, 20.5],
      zoom: 4.3,
      attributionControl: false,
    });

    map.addControl(new NavigationControl({ showCompass: false }), "top-right");

    map.on("load", () => {
      mapLoadedRef.current = true;
      map.addSource("netradar-cells", {
        type: "geojson",
        data: areasGeoJsonRef.current,
      });

      map.addLayer({
        id: "netradar-cells-fill",
        type: "fill",
        source: "netradar-cells",
        paint: {
          "fill-color": [
            "match",
            ["get", "performance_category"],
            "strong",
            "#10b981",
            "moderate",
            "#f59e0b",
            "weak",
            "#f43f5e",
            "#64748b",
          ],
          "fill-opacity": [
            "case",
            ["==", ["get", "selected"], 1],
            0.78,
            0.52,
          ],
        },
      });

      map.addLayer({
        id: "netradar-cells-outline",
        type: "line",
        source: "netradar-cells",
        paint: {
          "line-color": [
            "case",
            ["==", ["get", "selected"], 1],
            "#22d3ee",
            "#e2e8f0",
          ],
          "line-width": ["case", ["==", ["get", "selected"], 1], 2.5, 1],
        },
      });

      map.on("click", "netradar-cells-fill", (ev: MapLayerMouseEvent) => {
        const feat = ev.features?.[0];
        const areaId = feat?.properties?.area_id as string | undefined;
        if (!areaId) return;
        const found = areasRef.current.find((a) => a.area_id === areaId);
        if (found) onSelectRef.current(found);
      });

      map.on("mouseenter", "netradar-cells-fill", () => {
        map.getCanvas().style.cursor = "pointer";
      });
      map.on("mouseleave", "netradar-cells-fill", () => {
        map.getCanvas().style.cursor = "";
      });
    });

    mapRef.current = map;
    return () => {
      mapLoadedRef.current = false;
      map.remove();
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapLoadedRef.current) return;
    const src = map.getSource("netradar-cells") as GeoJSONSource | undefined;
    if (src) {
      src.setData(areasGeoJson);
    }
  }, [areasGeoJson]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !focusCenter) return;
    map.flyTo({
      center: [focusCenter.lon, focusCenter.lat],
      zoom: focusCenter.zoom ?? 12.5,
      duration: 600,
    });
  }, [focusCenter]);

  const hasCustomStyle = Boolean(import.meta.env.VITE_MAP_STYLE_URL?.trim());

  return (
    <div className="relative h-[460px] w-full overflow-hidden rounded-xl border border-slate-800 bg-slate-900">
      <div ref={containerRef} className="h-full w-full" />

      {/* Legend */}
      <div className="pointer-events-auto absolute bottom-3 left-3 max-w-xs rounded-lg border border-slate-700/80 bg-slate-950/90 p-3 text-[11px] text-slate-200 backdrop-blur">
        <div className="font-semibold text-white mb-1.5">Cell Performance Legend</div>
        <div className="grid grid-cols-2 gap-x-3 gap-y-1">
          <div className="flex items-center gap-1.5">
            <span className="inline-block h-3 w-3 rounded-sm bg-emerald-500" />
            <span>▲ Strong</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="inline-block h-3 w-3 rounded-sm bg-amber-500" />
            <span>● Moderate</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="inline-block h-3 w-3 rounded-sm bg-rose-500" />
            <span>▼ Weak (5+ obs)</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="inline-block h-3 w-3 rounded-sm bg-slate-500" />
            <span>? Insufficient data</span>
          </div>
        </div>
        <p className="mt-2 text-[10px] text-slate-400 leading-snug">
          Cells aggregate historical measurements, not official coverage limits. Blank areas indicate unknown/unmeasured locations.
        </p>
      </div>

      <div className="pointer-events-none absolute top-3 left-3 max-w-[calc(100%-64px)] rounded bg-slate-950/85 px-2.5 py-1 text-[10px] text-slate-300 border border-slate-800 backdrop-blur">
        {hasCustomStyle ? "© OpenStreetMap contributors" : "Offline Reference Grid (configure VITE_MAP_STYLE_URL for street tiles)"}
      </div>
    </div>
  );
}
