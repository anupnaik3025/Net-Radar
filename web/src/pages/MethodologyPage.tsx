import { useNetRadar } from "../hooks/useNetRadar";

export function MethodologyPage() {
  const { preferences, updatePreferences, clearLocalData, localRecords } = useNetRadar();

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="text-2xl font-bold text-white">Methodology, Privacy & Limitations</h1>
        <p className="text-sm text-slate-400">
          How NetRadar processes measurements, separates performance from evidence confidence, and protects contributor privacy.
        </p>
      </div>

      <section className="rounded-xl border border-slate-800 bg-slate-900/60 p-5 space-y-3">
        <h2 className="text-base font-semibold text-white">Privacy & Local Storage Controls</h2>
        <label className="flex items-center gap-2.5 text-xs text-slate-300">
          <input
            type="checkbox"
            checked={preferences.contributionPaused}
            onChange={(e) => void updatePreferences({ contributionPaused: e.target.checked })}
          />
          <span>Pause background/automatic uploads (keep measurements local only)</span>
        </label>
        <label className="flex items-center gap-2.5 text-xs text-slate-300">
          <input
            type="checkbox"
            checked={preferences.consentCrowdUpload}
            onChange={(e) => void updatePreferences({ consentCrowdUpload: e.target.checked })}
          />
          <span>Allow voluntary measurement uploads</span>
        </label>
        <label className="flex items-center gap-2.5 text-xs text-slate-300">
          <input
            type="checkbox"
            checked={preferences.consentLocation}
            onChange={(e) => void updatePreferences({ consentLocation: e.target.checked })}
          />
          <span>Allow approximate location attachment (snapped to 500m grid cells publicly)</span>
        </label>

        <div className="pt-2">
          <button
            type="button"
            onClick={() => void clearLocalData()}
            className="rounded-lg border border-rose-500/40 bg-rose-500/15 px-3.5 py-2 text-xs font-medium text-rose-200 hover:bg-rose-500/25"
          >
            Clear Local IndexedDB Cache & Queue ({localRecords.length} record(s))
          </button>
        </div>
      </section>

      <section className="rounded-xl border border-slate-800 bg-slate-900/60 p-5 space-y-3 text-xs text-slate-300 leading-relaxed">
        <h2 className="text-base font-semibold text-white">Performance vs. Confidence</h2>
        <p>
          <strong>Performance Category</strong> (Strong, Moderate, Weak, Insufficient Data) is computed using configurable median download speed and median latency thresholds — never official carrier guarantees. Weak classification requires repeated observations (default 5+) rather than a single slow reading.
        </p>
        <p>
          <strong>Data Confidence</strong> (High, Medium, Low, Insufficient) is calculated independently from sample count, recency, GPS horizontal accuracy, source reliability, throughput consistency, and spatial spread within the cell.
        </p>
      </section>

      <section className="rounded-xl border border-slate-800 bg-slate-900/60 p-5 space-y-2 text-xs text-slate-300 leading-relaxed">
        <h2 className="text-base font-semibold text-white">Honest Product Limitations</h2>
        <ul className="space-y-1.5 list-disc pl-4">
          <li>A phone or browser measures only its currently active internet connection; multi-operator comparison across Jio, Airtel, Vi, and BSNL relies on crowd observations across devices.</li>
          <li>Download and upload speed tests require live connectivity; offline mode serves cached snapshots and local history only.</li>
          <li>An empty or unmeasured area on the map means <strong>unknown</strong>, never confirmed absence of cellular signal.</li>
          <li>Public map views aggregate observations into coarse spatial cells and suppress speed metrics below minimum sample counts to protect contributor privacy.</li>
          <li>AI predictions are disabled until Phase 10, once sufficient representative real measurements have been collected and evaluated on a held-out split.</li>
        </ul>
      </section>
    </div>
  );
}
