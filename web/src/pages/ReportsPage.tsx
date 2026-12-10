import { useEffect, useState, type FormEvent } from "react";
import { useSearchParams } from "react-router";
import { LocationSearchInput } from "../components/LocationSearchInput";
import { OperatorBadge, SourceDatasetBadge } from "../components/StatusBadge";
import { useNetRadar } from "../hooks/useNetRadar";
import { fetchReports, NetRadarApiError, submitIssueReport } from "../services/apiClient";
import type { IssueCategory, IssueReport, Operator } from "../types/netradar";

export function ReportsPage() {
  const [searchParams] = useSearchParams();
  const { preferences } = useNetRadar();
  const [reports, setReports] = useState<IssueReport[]>([]);
  const [notice, setNotice] = useState<string>("");
  const [operator, setOperator] = useState<Operator>("JIO");
  const [category, setCategory] = useState<IssueCategory>("slow_speed");
  const [locationLabel, setLocationLabel] = useState("MG Road & Church Street, Bengaluru");
  const [lat, setLat] = useState("12.9756");
  const [lon, setLon] = useState("77.6066");
  const [description, setDescription] = useState("");
  const [consent, setConsent] = useState(preferences.consentLocation);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    const qLat = Number(searchParams.get("lat"));
    const qLon = Number(searchParams.get("lon"));
    const qLabel = searchParams.get("label");
    if (searchParams.has("lat") && Number.isFinite(qLat) && Number.isFinite(qLon)) {
      setLat(qLat.toFixed(5));
      setLon(qLon.toFixed(5));
      if (qLabel) setLocationLabel(qLabel);
    }
  }, [searchParams]);

  async function reload() {
    try {
      const res = await fetchReports();
      setReports(res.items);
      setNotice(res.notice);
    } catch (err) {
      setStatusMsg(err instanceof NetRadarApiError ? err.message : "Failed to load reports.");
    }
  }

  useEffect(() => {
    void reload();
  }, []);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setStatusMsg(null);
    const parsedLat = lat.trim() ? Number(lat) : Number.NaN;
    const parsedLon = lon.trim() ? Number(lon) : Number.NaN;
    if (
      !Number.isFinite(parsedLat) ||
      !Number.isFinite(parsedLon) ||
      parsedLat < -90 ||
      parsedLat > 90 ||
      parsedLon < -180 ||
      parsedLon > 180
    ) {
      setStatusMsg("Enter valid coordinates (Latitude -90..90, Longitude -180..180).");
      return;
    }
    if (!consent) {
      setStatusMsg("Please enable location snapping consent before submitting an issue report.");
      return;
    }
    setSubmitting(true);
    try {
      await submitIssueReport({
        operator,
        latitude: parsedLat,
        longitude: parsedLon,
        category,
        description: description.trim(),
        consent_granted: consent,
      });
      setDescription("");
      setStatusMsg("User report submitted (labelled separately from verified speed measurements).");
      await reload();
    } catch (err) {
      setStatusMsg(err instanceof NetRadarApiError ? err.message : "Failed to submit report.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white">
          Community Connectivity Reports
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-300 mt-0.5">
          Flag call drops, dead zones, or evening congestion. User reports stay cleanly separated from speed measurements.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-12 items-start">
        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="lg:col-span-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-2xs space-y-4"
        >
          <h2 className="text-sm font-bold text-slate-900 dark:text-white">Submit Issue Report</h2>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-xs">
              <span className="font-semibold text-slate-700 dark:text-slate-200">Operator</span>
              <select
                value={operator}
                onChange={(e) => setOperator(e.target.value as Operator)}
                className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-800 dark:text-slate-100"
              >
                <option value="JIO">Jio</option>
                <option value="AIRTEL">Airtel</option>
                <option value="VI">Vi</option>
                <option value="BSNL">BSNL</option>
                <option value="OTHER">Other / Global</option>
              </select>
            </label>

            <label className="block text-xs">
              <span className="font-semibold text-slate-700 dark:text-slate-200">Issue Type</span>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as IssueCategory)}
                className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-800 dark:text-slate-100"
              >
                <option value="slow_speed">Slow Internet</option>
                <option value="no_signal">No Signal / Dead Zone</option>
                <option value="call_drop">Frequent Call Drops</option>
                <option value="high_latency">High Latency / Packet Loss</option>
                <option value="other">Other</option>
              </select>
            </label>
          </div>

          <div className="space-y-1.5">
            <span className="text-xs font-semibold text-slate-700 dark:text-slate-200 block">Location Picker</span>
            <LocationSearchInput
              initialQuery={locationLabel}
              onSelectLocation={(loc) => {
                setLocationLabel(loc.display_name);
                setLat(loc.latitude.toFixed(5));
                setLon(loc.longitude.toFixed(5));
              }}
            />
          </div>

          <div className="grid grid-cols-2 gap-3 text-xs">
            <label>
              <span className="font-semibold text-slate-700 dark:text-slate-200">Latitude</span>
              <input
                type="text"
                value={lat}
                onChange={(e) => setLat(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 font-mono text-xs text-slate-800 dark:text-slate-100"
              />
            </label>
            <label>
              <span className="font-semibold text-slate-700 dark:text-slate-200">Longitude</span>
              <input
                type="text"
                value={lon}
                onChange={(e) => setLon(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 font-mono text-xs text-slate-800 dark:text-slate-100"
              />
            </label>
          </div>

          <label className="block text-xs">
            <span className="font-semibold text-slate-700 dark:text-slate-200">Observation Notes</span>
            <textarea
              required
              minLength={6}
              maxLength={800}
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="e.g., Indoor LTE speeds drop below 1 Mbps near the metro station entrance."
              className="mt-1 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400"
            />
          </label>

          <label className="flex items-start gap-2 text-xs text-slate-600 dark:text-slate-300">
            <input
              type="checkbox"
              checked={consent}
              onChange={(e) => setConsent(e.target.checked)}
              className="mt-0.5 rounded border-slate-300"
            />
            <span>I consent to snapping this report to a public 500m grid cell.</span>
          </label>

          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-xl bg-sky-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-sky-700 shadow-xs disabled:opacity-50"
          >
            {submitting ? "Submitting..." : "Submit Connectivity Report"}
          </button>

          {statusMsg && (
            <div className="rounded-xl border border-sky-200 dark:border-sky-800 bg-sky-50 dark:bg-sky-950/60 p-3 text-xs font-medium text-sky-900 dark:text-sky-200">
              {statusMsg}
            </div>
          )}
        </form>

        <section className="lg:col-span-7 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-2xs space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">Recent Community Reports</h2>
              <p className="text-xs text-amber-800 dark:text-amber-300 mt-0.5">{notice}</p>
            </div>
          </div>

          <div className="space-y-3">
            {reports.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">No connectivity issue reports submitted yet.</p>
            ) : (
              reports.map((rep) => (
                <article
                  key={rep.id}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-4 space-y-2"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2">
                      <OperatorBadge operator={rep.operator} compact />
                      <span className="font-bold text-slate-800 dark:text-slate-200 capitalize">
                        {rep.category.replace("_", " ")}
                      </span>
                    </div>
                    <SourceDatasetBadge badge="user_report" />
                  </div>
                  <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">{rep.description}</p>
                  <div className="flex flex-wrap items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                    <span className="font-mono">Cell: {rep.area_key ?? "N/A"}</span>
                    <span>{new Date(rep.created_at).toLocaleString()}</span>
                  </div>
                </article>
              ))
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
