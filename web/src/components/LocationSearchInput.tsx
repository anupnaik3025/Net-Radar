import { useEffect, useRef, useState } from "react";
import { searchLocations } from "../services/apiClient";
import type { LocationSearchItem } from "../types/netradar";

const OFFLINE_QUICK_LOCATIONS: LocationSearchItem[] = [
  {
    name: "Bengaluru MG Road",
    display_name: "MG Road & Church Street, Bengaluru",
    state: "Karnataka",
    country: "India",
    latitude: 12.9756,
    longitude: 77.6066,
    source: "curated",
    has_coverage_data: true,
  },
  {
    name: "Indiranagar",
    display_name: "Indiranagar 100 Feet Rd, Bengaluru",
    state: "Karnataka",
    country: "India",
    latitude: 12.9784,
    longitude: 77.6408,
    source: "curated",
    has_coverage_data: true,
  },
  {
    name: "Mysuru",
    display_name: "Mysuru Palace & Devaraja Mohalla, Mysuru",
    state: "Karnataka",
    country: "India",
    latitude: 12.3052,
    longitude: 76.6552,
    source: "curated",
    has_coverage_data: true,
  },
  {
    name: "Bandra West",
    display_name: "Bandra West & Linking Rd, Mumbai",
    state: "Maharashtra",
    country: "India",
    latitude: 19.0596,
    longitude: 72.8295,
    source: "curated",
    has_coverage_data: true,
  },
  {
    name: "Connaught Place",
    display_name: "Connaught Place, New Delhi",
    state: "Delhi",
    country: "India",
    latitude: 28.6315,
    longitude: 77.2167,
    source: "curated",
    has_coverage_data: true,
  },
  {
    name: "HITEC City",
    display_name: "HITEC City & Madhapur, Hyderabad",
    state: "Telangana",
    country: "India",
    latitude: 17.4435,
    longitude: 78.3772,
    source: "curated",
    has_coverage_data: true,
  },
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
  placeholder = "Search area, neighborhood, or city (e.g. Indiranagar, Mysuru, Bandra)...",
  initialQuery = "",
  onSelectLocation,
  className = "",
}: LocationSearchInputProps) {
  const [query, setQuery] = useState(initialQuery);
  const [results, setResults] = useState<LocationSearchItem[]>([]);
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

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      setLoading(true);
      try {
        const res = await searchLocations(query.trim(), 8);
        if (!cancelled) setResults(res.results);
      } catch {
        if (!cancelled) {
          const q = query.trim().toLowerCase();
          setResults(
            OFFLINE_QUICK_LOCATIONS.filter(
              (item) =>
                !q ||
                item.name.toLowerCase().includes(q) ||
                item.display_name.toLowerCase().includes(q)
            )
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }, 200);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [query, open]);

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
            setOpen(true);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && results.length > 0) {
              e.preventDefault();
              handlePick(results[0]);
            }
          }}
          placeholder={placeholder}
          className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pl-9 pr-16 text-sm text-slate-900 placeholder:text-slate-400 shadow-2xs focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/20"
        />
        {query && (
          <button
            type="button"
            onClick={() => {
              setQuery("");
              setOpen(true);
            }}
            className="absolute right-2.5 rounded-md px-2 py-0.5 text-xs font-medium text-slate-500 hover:bg-slate-100 hover:text-slate-700"
          >
            Clear
          </button>
        )}
      </div>

      {open && (
        <div className="absolute left-0 right-0 z-40 mt-1.5 max-h-72 overflow-y-auto rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl">
          {loading && results.length === 0 ? (
            <div className="px-3 py-2.5 text-xs text-slate-500">Searching India &amp; global locations...</div>
          ) : results.length === 0 ? (
            <div className="px-3 py-2.5 text-xs text-slate-500">
              No matching location found. Try another locality name or click directly on the map.
            </div>
          ) : (
            results.map((item) => (
              <button
                key={`${item.display_name}-${item.latitude.toFixed(4)}`}
                type="button"
                onClick={() => handlePick(item)}
                className="flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left transition hover:bg-sky-50"
              >
                <div className="min-w-0">
                  <div className="truncate text-xs font-semibold text-slate-900">{item.display_name}</div>
                  <div className="text-[11px] text-slate-500">
                    {item.state ? `${item.state}, ` : ""}
                    {item.country} · {item.latitude.toFixed(4)}, {item.longitude.toFixed(4)}
                  </div>
                </div>
                {item.has_coverage_data ? (
                  <span className="shrink-0 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                    Signals Mapped
                  </span>
                ) : (
                  <span className="shrink-0 rounded-full border border-slate-200 bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-600">
                    Lookup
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
