import { useEffect, useMemo, useRef, useState } from "react";
import { searchLocations } from "../services/apiClient";
import type { LocationSearchItem } from "../types/netradar";

const INSTANT_PRESETS: LocationSearchItem[] = [
  { name: "MG Road & Church Street", display_name: "MG Road & Church Street, Bengaluru, India", place_type: "Area / Locality", state: "Karnataka", country: "India", latitude: 12.9756, longitude: 77.6066, source: "curated", has_coverage_data: true },
  { name: "Indiranagar", display_name: "Indiranagar 100 Feet Rd, Bengaluru, India", place_type: "Area / Locality", state: "Karnataka", country: "India", latitude: 12.9784, longitude: 77.6408, source: "curated", has_coverage_data: true },
  { name: "Koramangala", display_name: "Koramangala 4th Block, Bengaluru, India", place_type: "Area / Locality", state: "Karnataka", country: "India", latitude: 12.9352, longitude: 77.6245, source: "curated", has_coverage_data: true },
  { name: "Mysuru", display_name: "Mysuru Palace & Devaraja Mohalla, Mysuru, India", place_type: "City", state: "Karnataka", country: "India", latitude: 12.3052, longitude: 76.6552, source: "curated", has_coverage_data: true },
  { name: "Bandra West", display_name: "Bandra West & Linking Rd, Mumbai, India", place_type: "Area / Locality", state: "Maharashtra", country: "India", latitude: 19.0596, longitude: 72.8295, source: "curated", has_coverage_data: true },
  { name: "Connaught Place", display_name: "Connaught Place, New Delhi, India", place_type: "Business District", state: "Delhi", country: "India", latitude: 28.6315, longitude: 77.2167, source: "curated", has_coverage_data: true },
  { name: "London", display_name: "Westminster & Soho, Central London, UK", place_type: "City", state: "England", country: "United Kingdom", latitude: 51.5074, longitude: -0.1278, source: "curated", has_coverage_data: true },
  { name: "New York", display_name: "Midtown Manhattan, New York, USA", place_type: "Business District", state: "New York", country: "United States", latitude: 40.7549, longitude: -73.984, source: "curated", has_coverage_data: true },
  { name: "Tokyo", display_name: "Shibuya & Harajuku, Tokyo, Japan", place_type: "City", state: "Tokyo", country: "Japan", latitude: 35.6595, longitude: 139.7004, source: "curated", has_coverage_data: true },
];

interface LocationSearchInputProps {
  placeholder?: string;
  initialQuery?: string;
  bias?: { lat: number; lon: number } | null;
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
  placeholder = "Search any village, area, street, building, or city...",
  initialQuery = "",
  bias = null,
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

  const instantMatches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return INSTANT_PRESETS.slice(0, 7);
    return INSTANT_PRESETS.filter(
      (item) =>
        item.name.toLowerCase().includes(q) ||
        item.display_name.toLowerCase().includes(q) ||
        item.country.toLowerCase().includes(q)
    ).slice(0, 6);
  }, [query]);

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
    }, 110);

    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [query, open, bias]);

  const displayedResults = useMemo(() => {
    if (remoteResults === null) return instantMatches;
    const seen = new Set(
      remoteResults.map((r) => `${r.latitude.toFixed(3)}:${r.longitude.toFixed(3)}:${r.name}`)
    );
    const merged = [...remoteResults];
    for (const item of instantMatches) {
      const key = `${item.latitude.toFixed(3)}:${item.longitude.toFixed(3)}:${item.name}`;
      if (!seen.has(key)) {
        seen.add(key);
        merged.push(item);
      }
    }
    return merged.slice(0, 12);
  }, [remoteResults, instantMatches]);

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
          aria-label="Search village, area, building, or city"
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
          className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 py-2.5 pl-10 pr-20 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 shadow-xs focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/25"
        />

        <div className="absolute right-2 flex items-center gap-1">
          {loading && (
            <span
              className="h-4 w-4 animate-spin rounded-full border-2 border-sky-600 border-t-transparent"
              aria-label="Searching places"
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
              className="rounded-lg px-2 py-1 text-xs font-semibold text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-800 dark:hover:text-slate-200"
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
              className="mb-1 flex w-full items-center gap-2.5 rounded-xl border border-sky-200/80 dark:border-sky-800/70 bg-sky-50/70 dark:bg-sky-950/50 px-3 py-2 text-left text-xs font-bold text-sky-700 dark:text-sky-300 hover:bg-sky-100 dark:hover:bg-sky-900/50"
            >
              <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="2">
                <circle cx="12" cy="12" r="3" />
                <path d="M12 2v3m0 14v3M2 12h3m14 0h3" strokeLinecap="round" />
              </svg>
              <span>Use My Present GPS Location</span>
            </button>
          )}

          {loading && displayedResults.length === 0 ? (
            <div className="px-3 py-3 text-xs text-slate-500 dark:text-slate-400">
              Searching villages, buildings, streets, and cities worldwide...
            </div>
          ) : displayedResults.length === 0 ? (
            <div className="px-3 py-3 text-xs text-slate-500 dark:text-slate-400">
              No places found yet. Try typing at least 2 letters of a village, street, landmark, or building name.
            </div>
          ) : (
            displayedResults.map((item) => (
              <button
                key={`${item.display_name}-${item.latitude.toFixed(4)}`}
                type="button"
                onClick={() => handlePick(item)}
                className="flex w-full items-center justify-between gap-2.5 rounded-xl px-3 py-2 text-left hover:bg-slate-100 dark:hover:bg-slate-800"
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

                {item.has_coverage_data ? (
                  <span className="shrink-0 rounded-full border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/70 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                    Signal Data
                  </span>
                ) : (
                  <span className="shrink-0 rounded-full border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-0.5 text-[10px] font-medium text-slate-600 dark:text-slate-300">
                    Inspect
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
