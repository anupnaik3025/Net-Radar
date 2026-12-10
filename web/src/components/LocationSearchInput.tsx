import { useEffect, useMemo, useRef, useState } from "react";
import { searchLocations } from "../services/apiClient";
import type { LocationSearchItem } from "../types/netradar";

const INSTANT_GLOBAL_LOCATIONS: LocationSearchItem[] = [
  { name: "Bengaluru MG Road", display_name: "MG Road & Church Street, Bengaluru", state: "Karnataka", country: "India", latitude: 12.9756, longitude: 77.6066, source: "curated", has_coverage_data: true },
  { name: "Indiranagar", display_name: "Indiranagar 100 Feet Rd, Bengaluru", state: "Karnataka", country: "India", latitude: 12.9784, longitude: 77.6408, source: "curated", has_coverage_data: true },
  { name: "Koramangala", display_name: "Koramangala 4th Block, Bengaluru", state: "Karnataka", country: "India", latitude: 12.9352, longitude: 77.6245, source: "curated", has_coverage_data: true },
  { name: "Whitefield", display_name: "Whitefield ITPL Main Rd, Bengaluru", state: "Karnataka", country: "India", latitude: 12.9698, longitude: 77.7500, source: "curated", has_coverage_data: true },
  { name: "Electronic City", display_name: "Electronic City Phase 1, Bengaluru", state: "Karnataka", country: "India", latitude: 12.8452, longitude: 77.6602, source: "curated", has_coverage_data: true },
  { name: "Mysuru", display_name: "Mysuru Palace & Devaraja Mohalla, Mysuru", state: "Karnataka", country: "India", latitude: 12.3052, longitude: 76.6552, source: "curated", has_coverage_data: true },
  { name: "Mangaluru", display_name: "Hampankatta & Lalbagh, Mangaluru", state: "Karnataka", country: "India", latitude: 12.8703, longitude: 74.8426, source: "curated", has_coverage_data: true },
  { name: "Bandra West", display_name: "Bandra West & Linking Rd, Mumbai", state: "Maharashtra", country: "India", latitude: 19.0596, longitude: 72.8295, source: "curated", has_coverage_data: true },
  { name: "Andheri East", display_name: "Andheri East & MIDC, Mumbai", state: "Maharashtra", country: "India", latitude: 19.1136, longitude: 72.8697, source: "curated", has_coverage_data: true },
  { name: "Connaught Place", display_name: "Connaught Place, New Delhi", state: "Delhi", country: "India", latitude: 28.6315, longitude: 77.2167, source: "curated", has_coverage_data: true },
  { name: "HITEC City", display_name: "HITEC City & Madhapur, Hyderabad", state: "Telangana", country: "India", latitude: 17.4435, longitude: 78.3772, source: "curated", has_coverage_data: true },
  { name: "T. Nagar", display_name: "T. Nagar Panagal Park, Chennai", state: "Tamil Nadu", country: "India", latitude: 13.0418, longitude: 80.2341, source: "curated", has_coverage_data: true },
  { name: "Hinjewadi", display_name: "Hinjewadi Rajiv Gandhi Infotech Park, Pune", state: "Maharashtra", country: "India", latitude: 18.5913, longitude: 73.7389, source: "curated", has_coverage_data: true },
  { name: "Park Street", display_name: "Park Street & Esplanade, Kolkata", state: "West Bengal", country: "India", latitude: 22.5535, longitude: 88.3526, source: "curated", has_coverage_data: true },
  { name: "New York Midtown", display_name: "Midtown Manhattan, New York", state: "New York", country: "United States", latitude: 40.7549, longitude: -73.9840, source: "curated", has_coverage_data: true },
  { name: "San Francisco", display_name: "SoMa & Market St, San Francisco", state: "California", country: "United States", latitude: 37.7785, longitude: -122.4056, source: "curated", has_coverage_data: true },
  { name: "London", display_name: "Westminster & Soho, Central London", state: "England", country: "United Kingdom", latitude: 51.5074, longitude: -0.1278, source: "curated", has_coverage_data: true },
  { name: "Paris", display_name: "Châtelet & Les Halles, Paris", state: "Île-de-France", country: "France", latitude: 48.8589, longitude: 2.3470, source: "curated", has_coverage_data: true },
  { name: "Berlin", display_name: "Mitte & Alexanderplatz, Berlin", state: "Berlin", country: "Germany", latitude: 52.5200, longitude: 13.4050, source: "curated", has_coverage_data: true },
  { name: "Dubai", display_name: "Downtown Dubai & DIFC, Dubai", state: "Dubai", country: "United Arab Emirates", latitude: 25.1972, longitude: 55.2744, source: "curated", has_coverage_data: true },
  { name: "Singapore", display_name: "Marina Bay & Raffles Place, Singapore", state: "Central", country: "Singapore", latitude: 1.2834, longitude: 103.8607, source: "curated", has_coverage_data: true },
  { name: "Tokyo", display_name: "Shibuya & Harajuku, Tokyo", state: "Tokyo", country: "Japan", latitude: 35.6595, longitude: 139.7004, source: "curated", has_coverage_data: true },
  { name: "Seoul", display_name: "Gangnam Station, Seoul", state: "Seoul", country: "South Korea", latitude: 37.4979, longitude: 127.0276, source: "curated", has_coverage_data: true },
  { name: "Sydney", display_name: "Circular Quay & CBD, Sydney", state: "New South Wales", country: "Australia", latitude: -33.8688, longitude: 151.2093, source: "curated", has_coverage_data: true },
  { name: "Toronto", display_name: "Financial District, Toronto", state: "Ontario", country: "Canada", latitude: 43.6487, longitude: -79.3854, source: "curated", has_coverage_data: true },
  { name: "São Paulo", display_name: "Avenida Paulista, São Paulo", state: "São Paulo", country: "Brazil", latitude: -23.5614, longitude: -46.6559, source: "curated", has_coverage_data: true },
  { name: "Johannesburg", display_name: "Sandton CBD, Johannesburg", state: "Gauteng", country: "South Africa", latitude: -26.1076, longitude: 28.0567, source: "curated", has_coverage_data: true },
];

interface LocationSearchInputProps {
  placeholder?: string;
  initialQuery?: string;
  onSelectLocation: (loc: {
    name: string;
    display_name: string;
    latitude: number;
    longitude: number;
  }) => void;
  className?: string;
}

export function LocationSearchInput({
  placeholder = "Search any city, area, or place worldwide (e.g. Indiranagar, London, Tokyo, New York)...",
  initialQuery = "",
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

  // Synchronous 0ms local preset matches on every keystroke for instant UI responsiveness.
  const instantMatches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return INSTANT_GLOBAL_LOCATIONS.slice(0, 8);
    return INSTANT_GLOBAL_LOCATIONS.filter(
      (item) =>
        item.name.toLowerCase().includes(q) ||
        item.display_name.toLowerCase().includes(q) ||
        item.country.toLowerCase().includes(q)
    ).slice(0, 8);
  }, [query]);

  useEffect(() => {
    if (!open) return;
    const trimmed = query.trim();
    const controller = new AbortController();

    const timer = window.setTimeout(async () => {
      setLoading(true);
      try {
        const res = await searchLocations(trimmed, 10, controller.signal);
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
    }, 110);

    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [query, open]);

  const displayedResults = useMemo(() => {
    if (remoteResults === null) return instantMatches;
    // Merge remote API results ahead of instant matches without duplicate coordinates
    const seen = new Set(
      remoteResults.map((r) => `${r.latitude.toFixed(3)}:${r.longitude.toFixed(3)}`)
    );
    const merged = [...remoteResults];
    for (const item of instantMatches) {
      const key = `${item.latitude.toFixed(3)}:${item.longitude.toFixed(3)}`;
      if (!seen.has(key)) {
        seen.add(key);
        merged.push(item);
      }
    }
    return merged.slice(0, 10);
  }, [remoteResults, instantMatches]);

  function handlePick(item: LocationSearchItem) {
    setQuery(item.display_name);
    setOpen(false);
    onSelectLocation({
      name: item.name,
      display_name: item.display_name,
      latitude: item.latitude,
      longitude: item.longitude,
    });
  }

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      <div className="relative flex items-center">
        <span className="pointer-events-none absolute left-3 text-slate-400" aria-hidden="true">
          <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2">
            <circle cx="11" cy="11" r="7" />
            <path d="m20 20-3.5-3.5" strokeLinecap="round" />
          </svg>
        </span>
        <input
          type="text"
          value={query}
          aria-label="Search area or city"
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            setQuery(e.target.value);
            setRemoteResults(null);
            setOpen(true);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && displayedResults.length > 0) {
              e.preventDefault();
              handlePick(displayedResults[0]);
            }
          }}
          placeholder={placeholder}
          className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 py-2.5 pl-9 pr-16 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 shadow-2xs focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/20"
        />
        {query && (
          <button
            type="button"
            onClick={() => {
              setQuery("");
              setRemoteResults(null);
              setOpen(true);
            }}
            className="absolute right-2.5 rounded-md px-2 py-0.5 text-xs font-medium text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700 dark:hover:text-slate-200"
          >
            Clear
          </button>
        )}
      </div>

      {open && (
        <div className="absolute left-0 right-0 z-40 mt-1.5 max-h-72 overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-1.5 shadow-xl">
          {loading && displayedResults.length === 0 ? (
            <div className="px-3 py-2.5 text-xs text-slate-500 dark:text-slate-400">
              Searching global locations...
            </div>
          ) : displayedResults.length === 0 ? (
            <div className="px-3 py-2.5 text-xs text-slate-500 dark:text-slate-400">
              No matching location found. Try a city, landmark, or `lat, lon` pair.
            </div>
          ) : (
            displayedResults.map((item) => (
              <button
                key={`${item.display_name}-${item.latitude.toFixed(4)}`}
                type="button"
                onClick={() => handlePick(item)}
                className="flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left transition hover:bg-sky-50 dark:hover:bg-slate-800"
              >
                <div className="min-w-0">
                  <div className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                    {item.display_name}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    {item.state ? `${item.state}, ` : ""}
                    {item.country} · {item.latitude.toFixed(4)}, {item.longitude.toFixed(4)}
                  </div>
                </div>
                {item.has_coverage_data ? (
                  <span className="shrink-0 rounded-full border border-emerald-200 dark:border-emerald-800/80 bg-emerald-50 dark:bg-emerald-950/70 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                    Signals Mapped
                  </span>
                ) : (
                  <span className="shrink-0 rounded-full border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 px-2 py-0.5 text-[10px] font-medium text-slate-600 dark:text-slate-300">
                    Jump &amp; Inspect
                  </span>
                )}
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
}
