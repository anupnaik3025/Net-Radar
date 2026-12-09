import { useEffect, useState, type FormEvent } from "react";
import { fetchReports, NetRadarApiError, submitIssueReport } from "../services/apiClient";
import { useNetRadar } from "../hooks/useNetRadar";
import type { IssueCategory, IssueReport, Operator } from "../types/netradar";

export function ReportsPage() {
  const { preferences } = useNetRadar();
  const [reports, setReports] = useState<IssueReport[]>([]);
  const [notice, setNotice] = useState<string>("");
  const [operator, setOperator] = useState<Operator>("JIO");
  const [category, setCategory] = useState<IssueCategory>("slow_speed");
  const [lat, setLat] = useState("12.9716");
  const [lon, setLon] = useState("77.5946");
  const [description, setDescription] = useState("");
  const [consent, setConsent] = useState(preferences.consentLocation);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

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
        <h1 className="text-2xl font-bold text-white">Network Issue Reports</h1>
        <p className="text-sm text-slate-400">
          Report connectivity problems in an area. Reports are clearly tagged as unverified user observations and never mixed with measured throughput medians.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="rounded-xl border border-slate-800 bg-slate-900/60 p-5 space-y-4"
        >
          <h2 className="text-sm font-semibold text-white">Submit Issue Report</h2>

          <label className="block text-xs">
            <span className="text-slate-300">Operator</span>
            <select
              value={operator}
              onChange={(e) => setOperator(e.target.value as Operator)}
              className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
            >
              <option value="JIO">Jio</option>
              <option value="AIRTEL">Airtel</option>
              <option value="VI">Vi</option>
              <option value="BSNL">BSNL</option>
              <option value="OTHER">Other</option>
            </select>
          </label>

          <label className="block text-xs">
            <span className="text-slate-300">Issue Category</span>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as IssueCategory)}
              className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
            >
              <option value="slow_speed">Slow Speed</option>
              <option value="no_signal">No Signal / Drops</option>
              <option value="call_drop">Call Drops</option>
              <option value="high_latency">High Latency</option>
              <option value="other">Other</option>
            </select>
          </label>

          <div className="grid grid-cols-2 gap-2">
            <label className="block text-xs">
              <span className="text-slate-400">Latitude</span>
              <input
                value={lat}
                onChange={(e) => setLat(e.target.value)}
                className="mt-1 w-full rounded border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white font-mono"
              />
            </label>
            <label className="block text-xs">
              <span className="text-slate-400">Longitude</span>
              <input
                value={lon}
                onChange={(e) => setLon(e.target.value)}
                className="mt-1 w-full rounded border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white font-mono"
              />
            </label>
          </div>

          <label className="block text-xs">
            <span className="text-slate-300">Description</span>
            <textarea
              required
              minLength={5}
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe time of day, indoor/outdoor context, and symptoms..."
              className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
            />
          </label>

          <label className="flex items-start gap-2 text-xs text-slate-300">
            <input
              type="checkbox"
              checked={consent}
              onChange={(e) => setConsent(e.target.checked)}
              className="mt-0.5"
            />
            <span>I consent to snap this report to an approximate 500m area cell.</span>
          </label>

          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-lg bg-cyan-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-cyan-400 disabled:opacity-50"
          >
            {submitting ? "Submitting..." : "Submit User Report"}
          </button>

          {statusMsg && <div className="text-xs text-cyan-200">{statusMsg}</div>}
        </form>

        <section className="lg:col-span-2 rounded-xl border border-slate-800 bg-slate-900/60 p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-white">Submitted User Reports</h2>
            <span className="rounded-full border border-amber-500/40 bg-amber-500/15 px-2.5 py-0.5 text-[11px] text-amber-200">
              Unverified User Submissions
            </span>
          </div>
          {notice && <p className="text-xs text-slate-400">{notice}</p>}

          {reports.length === 0 ? (
            <div className="rounded-lg border border-dashed border-slate-700 p-6 text-center text-xs text-slate-400">
              No issue reports submitted yet.
            </div>
          ) : (
            <div className="space-y-2.5">
              {reports.map((rep) => (
                <div
                  key={rep.id}
                  className="rounded-lg border border-slate-800 bg-slate-950/70 p-3 text-xs space-y-1"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-white">
                      {rep.operator} · {rep.category}
                    </span>
                    <span className="rounded border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[10px] text-amber-200">
                      User Report
                    </span>
                  </div>
                  <p className="text-slate-300">{rep.description}</p>
                  <div className="text-[11px] text-slate-400">
                    Cell: {rep.area_key ?? "N/A"} · {new Date(rep.created_at).toLocaleString()}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
