import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { Link } from "react-router";
import { LocationSearchInput } from "../components/LocationSearchInput";
import { OPERATOR_THEME, OperatorBadge } from "../components/StatusBadge";
import { fetchReports, lookupAreaByCoordinate, submitIssueReport } from "../services/apiClient";
import { requestSafeCurrentPosition } from "../services/geolocation";
import type { IssueCategory, IssueReport, Operator } from "../types/netradar";

const CARRIER_CHOICES: Array<{ value: Operator; label: string }> = [
  { value: "JIO", label: "Jio" },
  { value: "AIRTEL", label: "Airtel" },
  { value: "VI", label: "Vi" },
  { value: "BSNL", label: "BSNL" },
  { value: "OTHER", label: "Other SIM" },
];

const ISSUE_META: Record<
  IssueCategory,
  { title: string; subtitle: string; meaning: string; badgeClass: string }
> = {
  slow_speed: {
    title: "Slow Internet Speed",
    subtitle: "Videos buffer, websites or UPI apps load slowly",
    meaning: "Download throughput is struggling in this spot right now.",
    badgeClass:
      "border-amber-200 dark:border-amber-800/80 bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300",
  },
  call_drop: {
    title: "Frequent Call Drops",
    subtitle: "Phone calls disconnect or voice breaks up",
    meaning: "Voice handoff or tower reception is unstable inside buildings or on this road.",
    badgeClass:
      "border-orange-200 dark:border-orange-800/80 bg-orange-50 dark:bg-orange-950/60 text-orange-800 dark:text-orange-300",
  },
  no_signal: {
    title: "No Mobile Signal",
    subtitle: "Dead zone or Emergency Calls Only",
    meaning: "Phones struggle to hold even basic tower reception here.",
    badgeClass:
      "border-rose-200 dark:border-rose-800/80 bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300",
  },
  high_latency: {
    title: "High Delay / Lag",
    subtitle: "Video calls, live TV or online games freeze",
    meaning: "Network response time delays make real-time calls laggy.",
    badgeClass:
      "border-indigo-200 dark:border-indigo-800/80 bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300",
  },
  other: {
    title: "Other Signal Problem",
    subtitle: "5G/4G switching or intermittent outage",
    meaning: "User-reported coverage disruption in this neighborhood.",
    badgeClass:
      "border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300",
  },
};

function formatFriendlyTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "Recently";
  const diffSec = Math.max(0, Math.round((Date.now() - date.getTime()) / 1000));
  if (diffSec < 60) return "Just now";
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)} min ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)} hr ago`;
  return date.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

function formatReadablePlace(report: IssueReport): string {
  const rawName = report.area_name?.trim();
  if (rawName && !rawName.startsWith("Grid ") && !rawName.startsWith("cell_")) {
    return rawName;
  }
  if (report.approx_latitude !== null && report.approx_longitude !== null) {
    return `Nearby Area (${report.approx_latitude.toFixed(3)}, ${report.approx_longitude.toFixed(3)})`;
  }
  return "Reported Neighborhood Spot";
}

export function ReportsPage() {
  const [reports, setReports] = useState<IssueReport[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [notice, setNotice] = useState("");
  const [operatorFilter, setOperatorFilter] = useState<"" | Operator>("");
  const [categoryFilter, setCategoryFilter] = useState<"" | IssueCategory>("");
  const [loading, setLoading] = useState(true);

  const [operator, setOperator] = useState<Operator>("JIO");
  const [category, setCategory] = useState<IssueCategory>("slow_speed");
  const [selectedPlaceName, setSelectedPlaceName] = useState("");
  const [selectedCoords, setSelectedCoords] = useState<{ lat: number; lon: number } | null>(null);
  const [manualLat, setManualLat] = useState("");
  const [manualLon, setManualLon] = useState("");
  const [showManualCoords, setShowManualCoords] = useState(false);

  const [description, setDescription] = useState("");
  const [consent, setConsent] = useState(true);
  const [locating, setLocating] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const loadReports = useCallback(async () => {
    setLoading(true);
    try {
      const resp = await fetchReports({
        operator: operatorFilter || undefined,
        limit: 80,
      });
      setReports(resp.items);
      setTotalCount(resp.total);
      setNotice(resp.notice);
    } catch {
      setReports([]);
    } finally {
      setLoading(false);
    }
  }, [operatorFilter]);

  useEffect(() => {
    void loadReports();
  }, [loadReports]);

  const visibleReports = useMemo(() => {
    if (!categoryFilter) return reports;
    return reports.filter((r) => r.category === categoryFilter);
  }, [categoryFilter, reports]);

  const summaryStats = useMemo(() => {
    const opCounts = new Map<Operator, number>();
    const catCounts = new Map<IssueCategory, number>();
    for (const item of reports) {
      opCounts.set(item.operator, (opCounts.get(item.operator) ?? 0) + 1);
      catCounts.set(item.category, (catCounts.get(item.category) ?? 0) + 1);
    }
    let topOp: Operator | null = null;
    let topOpCount = 0;
    for (const [op, count] of opCounts.entries()) {
      if (count > topOpCount) {
        topOp = op;
        topOpCount = count;
      }
    }
    let topCat: IssueCategory | null = null;
    let topCatCount = 0;
    for (const [cat, count] of catCounts.entries()) {
      if (count > topCatCount) {
        topCat = cat;
        topCatCount = count;
      }
    }
    return { topOp, topOpCount, topCat, topCatCount };
  }, [reports]);

  const handleUseMySpot = async () => {
    setLocating(true);
    setFeedback(null);
    try {
      const fix = await requestSafeCurrentPosition(4500);
      setSelectedCoords({ lat: fix.lat, lon: fix.lon });
      setManualLat(fix.lat.toFixed(5));
      setManualLon(fix.lon.toFixed(5));
      let place = `Your Current Spot (±${fix.accuracyM} m)`;
      try {
        const lookup = await lookupAreaByCoordinate({ lat: fix.lat, lon: fix.lon, radius_km: 15 });
        if (lookup.resolved_place_name) {
          place = lookup.resolved_place_name;
        } else if (lookup.area?.display_name) {
          place = lookup.area.display_name;
        }
      } catch {
        // Keep friendly GPS text if lookup unavailable
      }
      setSelectedPlaceName(place);
    } catch (err) {
      setFeedback({
        type: "err",
        text:
          err instanceof Error
            ? err.message
            : "Could not read GPS. Search your village, road, or neighborhood below.",
      });
    } finally {
      setLocating(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFeedback(null);

    let lat = selectedCoords?.lat ?? null;
    let lon = selectedCoords?.lon ?? null;
    if (showManualCoords && manualLat.trim() && manualLon.trim()) {
      const pLat = Number(manualLat);
      const pLon = Number(manualLon);
      if (
        !Number.isFinite(pLat) ||
        !Number.isFinite(pLon) ||
        pLat < -90 ||
        pLat > 90 ||
        pLon < -180 ||
        pLon > 180
      ) {
        setFeedback({ type: "err", text: "Please enter valid latitude and longitude values." });
        return;
      }
      lat = pLat;
      lon = pLon;
    }

    if (lat === null || lon === null) {
      setFeedback({
        type: "err",
        text: "Please search and pick your area, village, or building (or tap Use My Present Spot).",
      });
      return;
    }

    if (description.trim().length < 5) {
      setFeedback({
        type: "err",
        text: "Please write a brief note (at least 5 characters) describing what happened.",
      });
      return;
    }

    if (!consent) {
      setFeedback({
        type: "err",
        text: "Please tick the consent box to post the approximate area for this issue report.",
      });
      return;
    }

    setSubmitting(true);
    try {
      await submitIssueReport({
        operator,
        latitude: lat,
        longitude: lon,
        category,
        description: description.trim(),
        place_name: selectedPlaceName.trim() || undefined,
        consent_granted: consent,
      });
      setDescription("");
      setFeedback({
        type: "ok",
        text: "Thank you! Your report is now visible in the community feed.",
      });
      await loadReports();
    } catch (err) {
      setFeedback({
        type: "err",
        text: err instanceof Error ? err.message : "Could not submit report right now.",
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
        <div>
          <span className="text-[11px] font-bold uppercase tracking-wider text-sky-600 dark:text-sky-400">
            Community Signal Tracker
          </span>
          <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white mt-0.5">
            Community Signal Reports
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-300 mt-1">
            See where everyday users are facing slow internet, call drops, or no signal — or share a
            quick 10-second report to warn others nearby.
          </p>
        </div>
        <Link
          to="/map"
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition self-start"
        >
          Open Network Map &rarr;
        </Link>
      </div>

      {/* Plain-English Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-2xs">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
            Community Reports Logged
          </div>
          <div className="text-2xl font-extrabold text-slate-900 dark:text-white mt-1">
            {totalCount}
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Real experiences shared by people across areas
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-2xs">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
            Most Mentioned Network
          </div>
          <div className="mt-1.5 flex items-center gap-2">
            {summaryStats.topOp ? (
              <>
                <OperatorBadge operator={summaryStats.topOp} />
                <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                  ({summaryStats.topOpCount} reports)
                </span>
              </>
            ) : (
              <span className="text-lg font-extrabold text-slate-500">None yet</span>
            )}
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Carrier with the most user complaints in current view
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-2xs">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
            Most Common Problem
          </div>
          <div className="text-lg font-extrabold text-slate-900 dark:text-white mt-1">
            {summaryStats.topCat ? ISSUE_META[summaryStats.topCat].title : "All Clear"}
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {summaryStats.topCat
              ? `${summaryStats.topCatCount} people flagged this issue`
              : "Submit the first report below if a spot struggles"}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Easy Report Form */}
        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="lg:col-span-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm space-y-4"
        >
          <div>
            <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
              Report a Signal Problem
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Takes 10 seconds — no sign-up required.
            </p>
          </div>

          {/* 1. Operator Picker */}
          <div className="space-y-1.5">
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-200">
              1. Which SIM or network is having trouble?
            </label>
            <div className="grid grid-cols-3 sm:grid-cols-5 lg:grid-cols-3 gap-1.5">
              {CARRIER_CHOICES.map((c) => {
                const active = operator === c.value;
                return (
                  <button
                    key={c.value}
                    type="button"
                    onClick={() => setOperator(c.value)}
                    className={`rounded-xl border px-2.5 py-2 text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer ${
                      active
                        ? "border-sky-500 bg-sky-50 dark:bg-sky-950/60 text-sky-800 dark:text-sky-200 ring-2 ring-sky-500/20"
                        : "border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 text-slate-700 dark:text-slate-300"
                    }`}
                  >
                    <span
                      className="h-2 w-2 rounded-full shrink-0"
                      style={{ backgroundColor: OPERATOR_THEME[c.value].hex }}
                      aria-hidden="true"
                    />
                    <span>{c.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 2. Spot Picker */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-200">
                2. Where did this happen?
              </label>
              <button
                type="button"
                onClick={() => void handleUseMySpot()}
                disabled={locating}
                className="inline-flex items-center gap-1 rounded-lg bg-sky-600 hover:bg-sky-700 px-2.5 py-1 text-[11px] font-bold text-white transition cursor-pointer disabled:opacity-60"
              >
                <span>{locating ? "Finding GPS..." : "Use My Present Spot"}</span>
              </button>
            </div>

            <LocationSearchInput
              placeholder="Search your village, road, building, or area..."
              bias={selectedCoords}
              onUseMyLocation={() => void handleUseMySpot()}
              onSelectLocation={(loc) => {
                setSelectedCoords({ lat: loc.latitude, lon: loc.longitude });
                setManualLat(loc.latitude.toFixed(5));
                setManualLon(loc.longitude.toFixed(5));
                setSelectedPlaceName(loc.display_name);
                setFeedback(null);
              }}
            />

            {selectedPlaceName && (
              <div className="rounded-xl border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/80 dark:bg-emerald-950/40 px-3 py-2 flex items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-emerald-900 dark:text-emerald-200 truncate">
                  Spot: {selectedPlaceName}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedPlaceName("");
                    setSelectedCoords(null);
                  }}
                  className="text-[11px] font-bold text-slate-600 dark:text-slate-300 hover:underline shrink-0 cursor-pointer"
                >
                  Clear
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={() => setShowManualCoords((prev) => !prev)}
              className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 hover:text-sky-600 cursor-pointer"
            >
              {showManualCoords
                ? "Hide manual coordinates"
                : "Enter exact coordinates manually (optional)"}
            </button>
            {showManualCoords && (
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  value={manualLat}
                  onChange={(e) => setManualLat(e.target.value)}
                  placeholder="Latitude"
                  className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                />
                <input
                  type="text"
                  value={manualLon}
                  onChange={(e) => setManualLon(e.target.value)}
                  placeholder="Longitude"
                  className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                />
              </div>
            )}
          </div>

          {/* 3. Problem Type Cards */}
          <div className="space-y-1.5">
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-200">
              3. What problem are you experiencing?
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
              {(Object.keys(ISSUE_META) as IssueCategory[]).map((key) => {
                const meta = ISSUE_META[key];
                const active = category === key;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setCategory(key)}
                    className={`rounded-xl border p-2.5 text-left transition cursor-pointer ${
                      active
                        ? "border-sky-500 bg-sky-50/80 dark:bg-sky-950/50 ring-2 ring-sky-500/20"
                        : "border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-800/50 hover:border-slate-300"
                    }`}
                  >
                    <div className="text-xs font-extrabold text-slate-900 dark:text-white">
                      {meta.title}
                    </div>
                    <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
                      {meta.subtitle}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 4. Note */}
          <div className="space-y-1.5">
            <label
              htmlFor="report-description"
              className="block text-xs font-bold text-slate-700 dark:text-slate-200"
            >
              4. Brief note for other people
            </label>
            <textarea
              id="report-description"
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Example: Calls drop indoors near the main bus stand and mobile data pauses in the evening..."
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 outline-hidden focus:border-sky-500"
            />
          </div>

          <label className="flex items-start gap-2.5 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={consent}
              onChange={(e) => setConsent(e.target.checked)}
              className="mt-0.5 rounded border-slate-300 text-sky-600"
            />
            <span>
              Share approximate area (rounded to 500m privacy zone) so everyone can see local problem
              spots.
            </span>
          </label>

          {feedback && (
            <div
              className={`rounded-xl border px-3 py-2.5 text-xs font-semibold ${
                feedback.type === "ok"
                  ? "border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200"
                  : "border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-200"
              }`}
            >
              {feedback.text}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-xl bg-sky-600 hover:bg-sky-700 px-4 py-3 text-sm font-extrabold text-white shadow-sm transition cursor-pointer disabled:opacity-60"
          >
            {submitting ? "Posting Report..." : "Submit Signal Report"}
          </button>
        </form>

        {/* Understandable Community Feed */}
        <section className="lg:col-span-7 space-y-3">
          {/* Filters */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-2xs space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
                Recent Community Reports ({visibleReports.length})
              </h2>
              <select
                aria-label="Filter reports by problem type"
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value as "" | IssueCategory)}
                className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 outline-hidden"
              >
                <option value="">All Problems</option>
                <option value="slow_speed">Slow Internet Speed</option>
                <option value="call_drop">Frequent Call Drops</option>
                <option value="no_signal">No Mobile Signal</option>
                <option value="high_latency">High Delay / Lag</option>
                <option value="other">Other Signal Problem</option>
              </select>
            </div>

            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => setOperatorFilter("")}
                className={`rounded-full border px-3 py-1 text-xs font-semibold transition cursor-pointer ${
                  operatorFilter === ""
                    ? "border-sky-500 bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-200"
                    : "border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"
                }`}
              >
                All Carriers
              </button>
              {CARRIER_CHOICES.map((c) => (
                <button
                  key={c.value}
                  type="button"
                  onClick={() => setOperatorFilter(c.value)}
                  className={`rounded-full border px-3 py-1 text-xs font-semibold inline-flex items-center gap-1.5 transition cursor-pointer ${
                    operatorFilter === c.value
                      ? "border-sky-500 bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-200"
                      : "border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"
                  }`}
                >
                  <span
                    className="h-2 w-2 rounded-full"
                    style={{ backgroundColor: OPERATOR_THEME[c.value].hex }}
                  />
                  <span>{c.label}</span>
                </button>
              ))}
            </div>

            {notice && (
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {notice} Speed-test averages on the{" "}
                <Link to="/map" className="font-semibold text-sky-600 dark:text-sky-400 hover:underline">
                  Network Map
                </Link>{" "}
                remain separate.
              </p>
            )}
          </div>

          {loading ? (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center text-xs font-medium text-slate-500">
              Loading community reports...
            </div>
          ) : visibleReports.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center space-y-2">
              <div className="text-sm font-bold text-slate-900 dark:text-white">
                No matching reports in this filter
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Switch filters above or use the form on the left to post the first signal report for
                your street or village.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {visibleReports.map((report) => {
                const meta = ISSUE_META[report.category] ?? ISSUE_META.other;
                const readablePlace = formatReadablePlace(report);
                return (
                  <article
                    key={report.id}
                    className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-2xs space-y-2.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${meta.badgeClass}`}
                        >
                          {meta.title}
                        </span>
                        <OperatorBadge operator={report.operator} compact />
                      </div>
                      <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                        {formatFriendlyTime(report.created_at)}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 text-sm font-extrabold text-slate-900 dark:text-white">
                        <svg
                          viewBox="0 0 24 24"
                          className="h-4 w-4 text-rose-500 shrink-0"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2"
                        >
                          <path d="M12 21s7-5.5 7-11a7 7 0 1 0-14 0c0 5.5 7 11 7 11z" />
                          <circle cx="12" cy="10" r="2.2" />
                        </svg>
                        <span>{readablePlace}</span>
                      </div>
                      {report.approx_latitude !== null && report.approx_longitude !== null && (
                        <Link
                          to={`/map?lat=${report.approx_latitude}&lon=${report.approx_longitude}&place=${encodeURIComponent(readablePlace)}`}
                          className="text-[11px] font-bold text-sky-600 dark:text-sky-400 hover:underline shrink-0"
                        >
                          View on Map &rarr;
                        </Link>
                      )}
                    </div>

                    <p className="text-xs text-slate-700 dark:text-slate-200 leading-relaxed">
                      “{report.description}”
                    </p>

                    <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 px-3 py-2 text-[11px] text-slate-600 dark:text-slate-300 flex items-center justify-between gap-2">
                      <span>
                        <strong>What this means:</strong> {meta.meaning}
                      </span>
                      <span className="shrink-0 font-semibold text-emerald-700 dark:text-emerald-300">
                        {report.status === "open" ? "Active Note" : report.status}
                      </span>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
