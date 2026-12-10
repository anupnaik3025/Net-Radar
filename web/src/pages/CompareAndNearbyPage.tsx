import { useEffect, useState } from "react";
import { Link } from "react-router";
import { LocationSearchInput } from "../components/LocationSearchInput";
import {
  ConfidenceBadge,
  OperatorBadge,
  PerformanceBadge,
  SignalBars,
  SourceDatasetBadge,
} from "../components/StatusBadge";
import {
  fetchAreas,
  fetchNearbyNetworks,
  lookupAreaByCoordinate,
  NetRadarApiError,
} from "../services/apiClient";
import { requestSafeCurrentPosition } from "../services/geolocation";
import type {
  AreaLookupResponse,
  AreaSummary,
  NearbyResponse,
  Operator,
} from "../types/netradar";

export function CompareAndNearbyPage() {
  const [areas, setAreas] = useState<AreaSummary[]>([]);
  const [locationLabel, setLocationLabel] = useState("MG Road & Church Street, Bengaluru");
  const [lat, setLat] = useState("12.9756");
  const [lon, setLon] = useState("77.6066");
  const [radiusKm, setRadiusKm] = useState("10");
  const [operatorFilter, setOperatorFilter] = useState<Operator | "">("");
  const [lookup, setLookup] = useState<AreaLookupResponse | null>(null);
  const [nearby, setNearby] = useState<NearbyResponse | null>(null);
  const [loadingLookup, setLoadingLookup] = useState(false);
  const [loadingNearby, setLoadingNearby] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  async function runComparisonAndNearby(targetLat: number, targetLon: number, rKm: number, op: Operator | "") {
    setErrorMsg(null);
    setLoadingLookup(true);
    setLoadingNearby(true);
    try {
      const [locRes, nearbyRes] = await Promise.all([
        lookupAreaByCoordinate({ lat: targetLat, lon: targetLon, radius_km: rKm }),
        fetchNearbyNetworks({ lat: targetLat, lon: targetLon, radius_km: rKm, operator: op }),
      ]);
      setLookup(locRes);
      setNearby(nearbyRes);
      if (locRes.area?.display_name) {
        setLocationLabel(locRes.area.display_name);
      }
    } catch (err) {
      setErrorMsg(err instanceof NetRadarApiError ? err.message : "Failed to run comparison & nearby lookup.");
    } finally {
      setLoadingLookup(false);
      setLoadingNearby(false);
    }
  }

  useEffect(() => {
    let cancelled = false;
    async function init() {
      try {
        const res = await fetchAreas();
        if (cancelled) return;
        setAreas(res.items);
        if (res.items.length > 0) {
          const first = res.items[0];
          setLat(String(first.centroid_lat));
          setLon(String(first.centroid_lon));
          setLocationLabel(first.display_name || first.area_key);
          await runComparisonAndNearby(first.centroid_lat, first.centroid_lon, 10, "");
        }
      } catch (err) {
        if (!cancelled) {
          setErrorMsg(err instanceof NetRadarApiError ? err.message : "Failed to load areas.");
        }
      }
    }
    void init();
    return () => {
      cancelled = true;
    };
  }, []);

  function handleSearchNearby() {
    const parsedLat = Number(lat);
    const parsedLon = Number(lon);
    const parsedRadius = Number(radiusKm);
    if (!Number.isFinite(parsedLat) || parsedLat < -90 || parsedLat > 90) {
      setErrorMsg("Latitude must be a valid number between -90 and 90.");
      return;
    }
    if (!Number.isFinite(parsedLon) || parsedLon < -180 || parsedLon > 180) {
      setErrorMsg("Longitude must be a valid number between -180 and 180.");
      return;
    }
    if (!Number.isFinite(parsedRadius) || parsedRadius <= 0 || parsedRadius > 100) {
      setErrorMsg("Radius must be between 0.1 and 100 km.");
      return;
    }
    void runComparisonAndNearby(parsedLat, parsedLon, parsedRadius, operatorFilter);
  }

  async function handleUseCurrentGps() {
    setErrorMsg(null);
    try {
      const fix = await requestSafeCurrentPosition(4500);
      const gLat = Number(fix.lat.toFixed(5));
      const gLon = Number(fix.lon.toFixed(5));
      setLat(String(gLat));
      setLon(String(gLon));
      setLocationLabel("Your Present GPS Location");
      await runComparisonAndNearby(gLat, gLon, Number(radiusKm) || 10, operatorFilter);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Location access unavailable. Search any area in the box above instead."
      );
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white">
            Operator Comparison &amp; Nearby Network Finder
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-300 mt-0.5">
            Compare carriers side-by-side at any global or Indian locality and find faster cells nearby.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void handleUseCurrentGps()}
          className="inline-flex items-center gap-1.5 rounded-xl bg-sky-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-sky-700 shadow-xs"
        >
          Use My Present Location
        </button>
      </div>

      {errorMsg && (
        <div className="rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/60 p-3 text-xs font-medium text-rose-800 dark:text-rose-200">
          {errorMsg}
        </div>
      )}

      {/* Search & Coordinate Selector */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-2xs space-y-4">
        <div className="grid gap-4 lg:grid-cols-12 items-end">
          <div className="lg:col-span-5 space-y-1">
            <label className="text-xs font-bold text-slate-700 dark:text-slate-200">Search City / Locality Worldwide</label>
            <LocationSearchInput
              onSelectLocation={(loc) => {
                setLocationLabel(loc.display_name);
                setLat(loc.latitude.toFixed(5));
                setLon(loc.longitude.toFixed(5));
                void runComparisonAndNearby(loc.latitude, loc.longitude, Number(radiusKm) || 10, operatorFilter);
              }}
            />
          </div>

          <div className="lg:col-span-4 space-y-1">
            <label className="text-xs font-bold text-slate-700 dark:text-slate-200">Or Pick Mapped Zone</label>
            <select
              aria-label="Select mapped area"
              value=""
              onChange={(e) => {
                const picked = areas.find((a) => a.area_id === e.target.value);
                if (!picked) return;
                setLocationLabel(picked.display_name || picked.area_key);
                setLat(String(picked.centroid_lat));
                setLon(String(picked.centroid_lon));
                void runComparisonAndNearby(picked.centroid_lat, picked.centroid_lon, Number(radiusKm) || 10, operatorFilter);
              }}
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2.5 text-xs font-semibold text-slate-700 dark:text-slate-200"
            >
              <option value="">Jump to mapped zone ({areas.length} available)...</option>
              {areas.map((a) => (
                <option key={a.area_id} value={a.area_id}>
                  {a.display_name || a.area_key} ({a.measurement_count} samples)
                </option>
              ))}
            </select>
          </div>

          <div className="lg:col-span-3 flex gap-2">
            <select
              aria-label="Nearby radius km"
              value={radiusKm}
              onChange={(e) => setRadiusKm(e.target.value)}
              className="w-1/2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2.5 text-xs font-semibold text-slate-700 dark:text-slate-200"
            >
              <option value="2">Within 2 km</option>
              <option value="5">Within 5 km</option>
              <option value="10">Within 10 km</option>
              <option value="25">Within 25 km</option>
              <option value="50">Within 50 km</option>
            </select>

            <button
              type="button"
              onClick={handleSearchNearby}
              disabled={loadingNearby}
              className="w-1/2 rounded-xl bg-slate-900 dark:bg-sky-600 px-3 py-2.5 text-xs font-bold text-white hover:bg-slate-800 dark:hover:bg-sky-700 disabled:opacity-50"
            >
              {loadingNearby ? "Checking..." : "Check Spot"}
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 pt-1 text-xs text-slate-500 dark:text-slate-400">
          <span>
            Active Spot: <strong className="text-slate-900 dark:text-white">{locationLabel}</strong>
          </span>
          <span className="font-mono">
            ({Number(lat).toFixed(4)}, {Number(lon).toFixed(4)})
          </span>
          <select
            aria-label="Filter nearby by operator"
            value={operatorFilter}
            onChange={(e) => setOperatorFilter(e.target.value as Operator | "")}
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2 py-1 text-xs text-slate-700 dark:text-slate-200"
          >
            <option value="">All Operators Nearby</option>
            <option value="JIO">Jio</option>
            <option value="AIRTEL">Airtel</option>
            <option value="VI">Vi</option>
            <option value="BSNL">BSNL</option>
          </select>
        </div>
      </section>

      {/* Side-by-side matrix */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-2xs space-y-4">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Multi-Operator Matrix — {locationLabel}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">{lookup?.recommendation_note}</p>
          </div>
          {lookup?.area && <SourceDatasetBadge badge={lookup.area.source_badge} />}
        </div>

        {loadingLookup ? (
          <div className="py-6 text-xs text-slate-500 dark:text-slate-400">Loading operator signal matrix...</div>
        ) : lookup ? (
          (lookup.regional_carriers?.length ?? 0) > 0 && !lookup.operators.some((o) => o.status === "available") ? (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {lookup.regional_carriers!.map((carrier, idx) => (
                <div
                  key={carrier.carrier_name}
                  className={`rounded-2xl border p-4 space-y-3 ${
                    idx === 0
                      ? "border-emerald-300 dark:border-emerald-800 bg-emerald-50/40 dark:bg-emerald-950/30 ring-1 ring-emerald-200 dark:ring-emerald-900"
                      : "border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <OperatorBadge operator="OTHER" carrierLabel={carrier.carrier_name} />
                    {idx === 0 && (
                      <span className="rounded-full bg-emerald-600 px-2 py-0.5 text-[10px] font-bold text-white">
                        FASTEST
                      </span>
                    )}
                  </div>
                  <SignalBars signalDbm={carrier.median_signal_dbm} quality={carrier.signal_quality} />
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-700 p-2">
                      <div className="text-[10px] text-slate-400">Download</div>
                      <div className="font-extrabold text-slate-900 dark:text-white">
                        {carrier.median_download_mbps?.toFixed(1) ?? "—"} Mbps
                      </div>
                    </div>
                    <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-700 p-2">
                      <div className="text-[10px] text-slate-400">Upload</div>
                      <div className="font-extrabold text-slate-900 dark:text-white">
                        {carrier.median_upload_mbps?.toFixed(1) ?? "—"} Mbps
                      </div>
                    </div>
                    <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-700 p-2">
                      <div className="text-[10px] text-slate-400">Ping</div>
                      <div className="font-bold text-slate-900 dark:text-white">
                        {carrier.median_ping_ms?.toFixed(0) ?? "—"} ms
                      </div>
                    </div>
                    <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-700 p-2">
                      <div className="text-[10px] text-slate-400">Jitter</div>
                      <div className="font-bold text-slate-900 dark:text-white">
                        {carrier.median_jitter_ms?.toFixed(1) ?? "—"} ms
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {lookup.operators.map((op) => {
                const isWinner = lookup.best_operator === op.operator;
                const bands = Object.entries(op.network_distribution)
                  .map(([net, count]) => `${net}: ${count}`)
                  .join(" · ");
                return (
                  <div
                    key={op.operator}
                    className={`rounded-2xl border p-4 space-y-3 ${
                      isWinner
                        ? "border-emerald-300 dark:border-emerald-800 bg-emerald-50/40 dark:bg-emerald-950/30 ring-1 ring-emerald-200 dark:ring-emerald-900"
                        : "border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <OperatorBadge operator={op.operator} />
                      {isWinner ? (
                        <span className="rounded-full bg-emerald-600 px-2 py-0.5 text-[10px] font-bold text-white">
                          FASTEST
                        </span>
                      ) : (
                        <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">{op.measurement_count} obs</span>
                      )}
                    </div>

                    <SignalBars signalDbm={op.median_signal_dbm} quality={op.signal_quality} />

                    {op.status === "insufficient_data" ? (
                      <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 p-3 text-xs text-slate-500 dark:text-slate-400">
                        Insufficient valid observations ({op.measurement_count}) inside this 500m grid cell.
                      </div>
                    ) : (
                      <>
                        <div className="grid grid-cols-2 gap-2 text-xs">
                          <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-700 p-2">
                            <div className="text-[10px] text-slate-400">Download</div>
                            <div className="font-extrabold text-slate-900 dark:text-white">
                              {op.median_download_mbps?.toFixed(1) ?? "—"} Mbps
                            </div>
                          </div>
                          <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-700 p-2">
                            <div className="text-[10px] text-slate-400">Upload</div>
                            <div className="font-extrabold text-slate-900 dark:text-white">
                              {op.median_upload_mbps?.toFixed(1) ?? "—"} Mbps
                            </div>
                          </div>
                          <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-700 p-2">
                            <div className="text-[10px] text-slate-400">Ping</div>
                            <div className="font-bold text-slate-900 dark:text-white">
                              {op.median_ping_ms?.toFixed(0) ?? "—"} ms
                            </div>
                          </div>
                          <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-700 p-2">
                            <div className="text-[10px] text-slate-400">Jitter</div>
                            <div className="font-bold text-slate-900 dark:text-white">
                              {op.median_jitter_ms?.toFixed(1) ?? "—"} ms
                            </div>
                          </div>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <PerformanceBadge category={op.performance_category} />
                          <ConfidenceBadge category={op.confidence_category} />
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          {bands || "Mixed"} · {op.freshness_label}
                        </div>
                      </>
                    )}
                  </div>
                );
              })}
            </div>
          )
        ) : null}
      </section>

      {/* Nearby Better Networks */}
      <section className="min-w-0 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-2xs space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">Nearby Stronger Options</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {nearby?.message || "Search a coordinate above to rank measured operator-grid pairs within radius."}
            </p>
          </div>
        </div>

        {nearby && nearby.results.length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-950/60 border-y border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="px-3 py-2.5 font-semibold">Area</th>
                  <th className="px-3 py-2.5 font-semibold">Operator</th>
                  <th className="px-3 py-2.5 font-semibold">Distance</th>
                  <th className="px-3 py-2.5 font-semibold">Signal</th>
                  <th className="px-3 py-2.5 font-semibold">Median DL</th>
                  <th className="px-3 py-2.5 font-semibold">Ping</th>
                  <th className="px-3 py-2.5 font-semibold">Samples</th>
                  <th className="px-3 py-2.5 font-semibold">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-slate-700 dark:text-slate-300">
                {nearby.results.map((r) => (
                  <tr key={`${r.area_id}-${r.operator}`} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="px-3 py-2.5 font-semibold text-slate-900 dark:text-white">
                      {r.display_name || r.area_key}
                    </td>
                    <td className="px-3 py-2.5">
                      <OperatorBadge operator={r.operator} compact />
                    </td>
                    <td className="px-3 py-2.5 font-mono text-slate-600 dark:text-slate-300">{r.distance_km.toFixed(2)} km</td>
                    <td className="px-3 py-2.5">
                      <SignalBars signalDbm={r.median_signal_dbm} />
                    </td>
                    <td className="px-3 py-2.5 font-bold text-emerald-700 dark:text-emerald-400">
                      {r.median_download_mbps.toFixed(1)} Mbps
                    </td>
                    <td className="px-3 py-2.5">
                      {r.median_ping_ms !== null ? `${r.median_ping_ms.toFixed(0)} ms` : "—"}
                    </td>
                    <td className="px-3 py-2.5 text-slate-500 dark:text-slate-400">{r.measurement_count}</td>
                    <td className="px-3 py-2.5">
                      <Link
                        to={`/map?lat=${r.centroid_lat.toFixed(5)}&lon=${r.centroid_lon.toFixed(5)}&label=${encodeURIComponent(r.display_name || r.area_key)}`}
                        className="font-bold text-sky-700 dark:text-sky-400 hover:underline"
                      >
                        View on Map
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
