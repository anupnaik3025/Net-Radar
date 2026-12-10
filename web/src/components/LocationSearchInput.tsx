import { useEffect, useMemo, useRef, useState } from "react";
import { searchLocations } from "../services/apiClient";
import type { AreaSummary, LocationSearchItem } from "../types/netradar";

const INSTANT_PRESETS: LocationSearchItem[] = [
  { name: "MG Road & Church Street", display_name: "MG Road & Church Street, Bengaluru, Karnataka", place_type: "Area / Locality", state: "Karnataka", country: "India", latitude: 12.9756, longitude: 77.6066, source: "curated", has_coverage_data: true },
  { name: "Indiranagar", display_name: "Indiranagar 100 Feet Rd, Bengaluru, Karnataka", place_type: "Area / Locality", state: "Karnataka", country: "India", latitude: 12.9784, longitude: 77.6408, source: "curated", has_coverage_data: true },
  { name: "Koramangala", display_name: "Koramangala 4th Block, Bengaluru, Karnataka", place_type: "Area / Locality", state: "Karnataka", country: "India", latitude: 12.9352, longitude: 77.6245, source: "curated", has_coverage_data: true },
  { name: "Whitefield ITPL", display_name: "Whitefield ITPL Main Rd, Bengaluru, Karnataka", place_type: "Tech Hub", state: "Karnataka", country: "India", latitude: 12.9698, longitude: 77.75, source: "curated", has_coverage_data: true },
  { name: "IISc Campus", display_name: "IISc Campus & Malleshwaram, Bengaluru, Karnataka", place_type: "University / Campus", state: "Karnataka", country: "India", latitude: 13.0219, longitude: 77.5671, source: "curated", has_coverage_data: true },
  { name: "RV College of Engineering", display_name: "RV College of Engineering, Mysuru Rd, Bengaluru", place_type: "College / Campus", state: "Karnataka", country: "India", latitude: 12.9237, longitude: 77.4987, source: "curated", has_coverage_data: true },
  { name: "Manyata Tech Park", display_name: "Manyata Tech Park & Nagawara, Bengaluru", place_type: "Tech Hub", state: "Karnataka", country: "India", latitude: 13.0451, longitude: 77.6203, source: "curated", has_coverage_data: true },
  { name: "Gokarna", display_name: "Gokarna Main Town & Mahabaleshwar Rd, Karnataka", place_type: "Town", state: "Karnataka", country: "India", latitude: 14.544, longitude: 74.3184, source: "curated", has_coverage_data: true },
  { name: "Manipal MIT Campus", display_name: "Manipal MIT Campus & Tiger Circle, Udupi, Karnataka", place_type: "University / Campus", state: "Karnataka", country: "India", latitude: 13.3525, longitude: 74.7928, source: "curated", has_coverage_data: true },
  { name: "NITK Surathkal", display_name: "NITK Surathkal Campus & Beach, Mangaluru, Karnataka", place_type: "University / Campus", state: "Karnataka", country: "India", latitude: 13.0108, longitude: 74.7943, source: "curated", has_coverage_data: true },
  { name: "Karwar", display_name: "Karwar Harbour & Govt Engg College, Karnataka", place_type: "City", state: "Karnataka", country: "India", latitude: 14.8185, longitude: 74.1416, source: "curated", has_coverage_data: true },
  { name: "Kumta", display_name: "Kumta Town & Gibb School Circle, Karnataka", place_type: "Town", state: "Karnataka", country: "India", latitude: 14.4285, longitude: 74.4189, source: "curated", has_coverage_data: true },
  { name: "Udupi", display_name: "Udupi City & Sri Krishna Math Rd, Karnataka", place_type: "City", state: "Karnataka", country: "India", latitude: 13.3409, longitude: 74.7421, source: "curated", has_coverage_data: true },
  { name: "Mangaluru", display_name: "Hampankatta & Lalbagh, Mangaluru, Karnataka", place_type: "City", state: "Karnataka", country: "India", latitude: 12.8703, longitude: 74.8426, source: "curated", has_coverage_data: true },
  { name: "Mysuru", display_name: "Mysuru Palace & Devaraja Mohalla, Mysuru, Karnataka", place_type: "City", state: "Karnataka", country: "India", latitude: 12.3052, longitude: 76.6552, source: "curated", has_coverage_data: true },
  { name: "Hubballi", display_name: "Vidyanagar & Gokul Rd, Hubballi, Karnataka", place_type: "City", state: "Karnataka", country: "India", latitude: 15.3647, longitude: 75.124, source: "curated", has_coverage_data: true },
  { name: "Bandra West", display_name: "Bandra West & Linking Rd, Mumbai, Maharashtra", place_type: "Area / Locality", state: "Maharashtra", country: "India", latitude: 19.0596, longitude: 72.8295, source: "curated", has_coverage_data: true },
  { name: "IIT Bombay Powai", display_name: "IIT Bombay & Powai Lake, Mumbai, Maharashtra", place_type: "University / Campus", state: "Maharashtra", country: "India", latitude: 19.1334, longitude: 72.9133, source: "curated", has_coverage_data: true },
  { name: "Connaught Place", display_name: "Connaught Place, New Delhi, India", place_type: "Business District", state: "Delhi", country: "India", latitude: 28.6315, longitude: 77.2167, source: "curated", has_coverage_data: true },
  { name: "DU North Campus", display_name: "Delhi University North Campus, New Delhi, India", place_type: "University / Campus", state: "Delhi", country: "India", latitude: 28.688, longitude: 77.2111, source: "curated", has_coverage_data: true },
  { name: "HITEC City Hyderabad", display_name: "HITEC City & Madhapur, Hyderabad, Telangana", place_type: "Tech Hub", state: "Telangana", country: "India", latitude: 17.4435, longitude: 78.3772, source: "curated", has_coverage_data: true },
  { name: "T. Nagar Chennai", display_name: "T. Nagar Panagal Park, Chennai, Tamil Nadu", place_type: "Area / Locality", state: "Tamil Nadu", country: "India", latitude: 13.0418, longitude: 80.2341, source: "curated", has_coverage_data: true },
  { name: "London", display_name: "Westminster & Soho, Central London, UK", place_type: "City", state: "England", country: "United Kingdom", latitude: 51.5074, longitude: -0.1278, source: "curated", has_coverage_data: true },
  { name: "New York", display_name: "Midtown Manhattan, New York, USA", place_type: "Business District", state: "New York", country: "United States", latitude: 40.7549, longitude: -73.984, source: "curated", has_coverage_data: true },
  { name: "Tokyo", display_name: "Shibuya & Harajuku, Tokyo, Japan", place_type: "City", state: "Tokyo", country: "Japan", latitude: 35.6595, longitude: 139.7004, source: "curated", has_coverage_data: true },
];

function approxDistanceKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const dLat = (lat2 - lat1) * 111.0;
  const dLon = (lon2 - lon1) * 111.0 * Math.cos(((lat1 + lat2) / 2) * (Math.PI / 180));
  return Math.sqrt(dLat * dLat + dLon * dLon);
}

interface LocationSearchInputProps {
  placeholder?: string;
  initialQuery?: string;
  bias?: { lat: number; lon: number } | null;
  localAreas?: AreaSummary[];
  onUseMyLocation?: () => void;
  onSelectLocation: (loc: {
    name: string;
    display_name: string;
    latitude: number;
    longitude: number;
    place_type?: string | null;
  }) => void;
  className?: string;
}

export function LocationSearchInput({
  placeholder = "Start typing any village, school, college, hospital, building, or city...",
  initialQuery = "",
  bias = null,
  localAreas = [],
  onUseMyLocation,
  onSelectLocation,
  className = "",
}: LocationSearchInputProps) {
  const [query, setQuery] = useState(initialQuery);
  const [remoteResults, setRemoteResults] = useState<LocationSearchItem[] | null>(null);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setQuery(initialQuery);
  }, [initialQuery]);

  useEffect(() => {
    function handleOutsideClick(ev: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(ev.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", handleOutsideClick);
    return () => document.removeEventListener("mousedown", handleOutsideClick);
  }, []);

  const instantPool = useMemo(() => {
    const combined: LocationSearchItem[] = [];
    const seen = new Set<string>();

    for (const area of localAreas) {
      const displayName = (area.display_name || area.area_key).trim();
      const shortName = displayName.split(",")[0].trim();
      const key = `${area.centroid_lat.toFixed(2)}:${area.centroid_lon.toFixed(2)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      combined.push({
        name: shortName,
        display_name: displayName,
        place_type: "Mapped Zone",
        state: null,
        country: "Signal Coverage Data",
        latitude: area.centroid_lat,
        longitude: area.centroid_lon,
        source: "measured_area",
        has_coverage_data: true,
      });
    }

    for (const preset of INSTANT_PRESETS) {
      const key = `${preset.latitude.toFixed(2)}:${preset.longitude.toFixed(2)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      combined.push(preset);
    }

    return combined;
  }, [localAreas]);

  const instantMatches = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = !q
      ? instantPool
      : instantPool.filter(
          (item) =>
            item.name.toLowerCase().includes(q) ||
            item.display_name.toLowerCase().includes(q) ||
            item.country.toLowerCase().includes(q) ||
            (item.place_type || "").toLowerCase().includes(q)
        );

    const scored = [...filtered].sort((a, b) => {
      if (q) {
        const aStarts = a.name.toLowerCase().startsWith(q) ? 0 : 1;
        const bStarts = b.name.toLowerCase().startsWith(q) ? 0 : 1;
        if (aStarts !== bStarts) return aStarts - bStarts;
      }
      if (bias) {
        const dA = approxDistanceKm(bias.lat, bias.lon, a.latitude, a.longitude);
        const dB = approxDistanceKm(bias.lat, bias.lon, b.latitude, b.longitude);
        return dA - dB;
      }
      return 0;
    });

    return scored.slice(0, 8);
  }, [bias, instantPool, query]);

  useEffect(() => {
    if (!open) return;
    const trimmed = query.trim();
    const controller = new AbortController();

    const timer = window.setTimeout(async () => {
      setLoading(true);
      try {
        const res = await searchLocations(trimmed, 12, controller.signal, bias);
        if (!controller.signal.aborted) {
          setRemoteResults(res.results);
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
        if (!controller.signal.aborted) {
          setRemoteResults(null);
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }, 60);

    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [query, open, bias]);

  const displayedResults = useMemo(() => {
    const q = query.trim().toLowerCase();
    const validRemote = (remoteResults ?? []).filter((r) => {
      if (!q) return true;
      return (
        r.name.toLowerCase().includes(q) ||
        r.display_name.toLowerCase().includes(q) ||
        r.source === "coordinate"
      );
    });

    const seen = new Set<string>();
    const merged: LocationSearchItem[] = [];

    // Show instant prefix-matched local/curated items first, then stream in live OSM buildings/villages/institutions!
    for (const item of [...instantMatches, ...validRemote]) {
      const key = `${item.latitude.toFixed(3)}:${item.longitude.toFixed(3)}:${item.name.toLowerCase()}`;
      if (seen.has(key)) continue;
      seen.add(key);
      merged.push(item);
      if (merged.length >= 12) break;
    }

    if (merged.length === 0 && remoteResults) {
      return remoteResults.slice(0, 12);
    }
    return merged;
  }, [instantMatches, query, remoteResults]);

  function handlePick(item: LocationSearchItem) {
    setQuery(item.display_name);
    setOpen(false);
    onSelectLocation({
      name: item.name,
      display_name: item.display_name,
      latitude: item.latitude,
      longitude: item.longitude,
      place_type: item.place_type,
    });
  }

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      <div className="relative flex items-center">
        <span className="pointer-events-none absolute left-3.5 text-sky-600 dark:text-sky-400" aria-hidden="true">
          <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.2">
            <circle cx="11" cy="11" r="7" />
            <path d="m20 20-3.5-3.5" strokeLinecap="round" />
          </svg>
        </span>
        <input
          type="text"
          value={query}
          aria-label="Search school, college, village, hospital, building, or city"
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && displayedResults.length > 0) {
              e.preventDefault();
              handlePick(displayedResults[0]);
            }
          }}
          placeholder={placeholder}
          className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 py-2.5 pl-10 pr-20 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 shadow-xs focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/25"
        />

        <div className="absolute right-2 flex items-center gap-1">
          {loading && (
            <span
              className="h-4 w-4 animate-spin rounded-full border-2 border-sky-600 border-t-transparent"
              aria-label="Finding places"
            />
          )}
          {query && (
            <button
              type="button"
              onClick={() => {
                setQuery("");
                setRemoteResults(null);
                setOpen(true);
              }}
              className="rounded-lg px-2 py-1 text-xs font-semibold text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
            >
              Clear
            </button>
          )}
        </div>
      </div>

      {open && (
        <div className="absolute left-0 right-0 z-50 mt-1.5 max-h-80 overflow-y-auto rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-1.5 shadow-2xl">
          {onUseMyLocation && (
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                onUseMyLocation();
              }}
              className="mb-1 flex w-full items-center gap-2.5 rounded-xl border border-sky-200/80 dark:border-sky-800/70 bg-sky-50/70 dark:bg-sky-950/50 px-3 py-2 text-left text-xs font-bold text-sky-700 dark:text-sky-300 hover:bg-sky-100 dark:hover:bg-sky-900/50 cursor-pointer"
            >
              <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="2">
                <circle cx="12" cy="12" r="3" />
                <path d="M12 2v3m0 14v3M2 12h3m14 0h3" strokeLinecap="round" />
              </svg>
              <span>Use My Present GPS Location</span>
            </button>
          )}

          {!query.trim() && (
            <div className="px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
              Nearby &amp; Suggested Places — Start typing any name
            </div>
          )}

          {loading && displayedResults.length === 0 ? (
            <div className="px-3 py-3 text-xs text-slate-500 dark:text-slate-400">
              Searching schools, colleges, villages, hospitals, and buildings worldwide...
            </div>
          ) : displayedResults.length === 0 ? (
            <div className="px-3 py-3 text-xs text-slate-500 dark:text-slate-400">
              No exact match yet — keep typing a village, institution, building, or area name.
            </div>
          ) : (
            displayedResults.map((item) => {
              const distLabel = bias
                ? `${approxDistanceKm(bias.lat, bias.lon, item.latitude, item.longitude).toFixed(
                    approxDistanceKm(bias.lat, bias.lon, item.latitude, item.longitude) >= 100 ? 0 : 1
                  )} km`
                : null;
              return (
                <button
                  key={`${item.display_name}-${item.latitude.toFixed(4)}-${item.longitude.toFixed(4)}`}
                  type="button"
                  onClick={() => handlePick(item)}
                  className="flex w-full items-center justify-between gap-2.5 rounded-xl px-3 py-2 text-left hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    <span
                      className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${
                        item.has_coverage_data
                          ? "bg-emerald-100 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300"
                          : "bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-300"
                      }`}
                      aria-hidden="true"
                    >
                      <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="currentColor">
                        <path d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7zm0 9.5a2.5 2.5 0 0 1 0-5 2.5 2.5 0 0 1 0 5z" />
                      </svg>
                    </span>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="truncate text-xs font-bold text-slate-900 dark:text-white">
                          {item.name}
                        </span>
                        {item.place_type && (
                          <span className="rounded-md bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 text-[10px] font-medium text-slate-600 dark:text-slate-300">
                            {item.place_type}
                          </span>
                        )}
                      </div>
                      <div className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                        {item.display_name}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {distLabel && (
                      <span className="hidden sm:inline text-[10px] font-medium text-slate-400 dark:text-slate-500">
                        {distLabel}
                      </span>
                    )}
                    {item.has_coverage_data ? (
                      <span className="rounded-full border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/70 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                        Signal Data
                      </span>
                    ) : (
                      <span className="rounded-full border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-0.5 text-[10px] font-medium text-slate-600 dark:text-slate-300">
                        Check Signal
                      </span>
                    )}
                  </div>
                </button>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}
