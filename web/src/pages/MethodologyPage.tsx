import { SignalBars, SourceDatasetBadge } from "../components/StatusBadge";
import { useNetRadar } from "../hooks/useNetRadar";

export function MethodologyPage() {
  const { preferences, updatePreferences, clearLocalData, localRecords } = useNetRadar();

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white">
          Methodology, Signal Grades &amp; Privacy Controls
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-300 mt-0.5">
          How NetRadar aggregates 500m grid signals, grades cellular strength, and separates reference benchmarks from live user tests.
        </p>
      </div>

      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-2xs space-y-3">
        <h2 className="text-base font-bold text-slate-900 dark:text-white">Privacy &amp; Offline Storage Controls</h2>
        <label className="flex items-center gap-2.5 text-xs text-slate-700 dark:text-slate-300">
          <input
            type="checkbox"
            checked={preferences.contributionPaused}
            onChange={(e) => void updatePreferences({ contributionPaused: e.target.checked })}
          />
          <span>Pause background uploads (retain measurements strictly in local browser storage)</span>
        </label>
        <label className="flex items-center gap-2.5 text-xs text-slate-700 dark:text-slate-300">
          <input
            type="checkbox"
            checked={preferences.consentCrowdUpload}
            onChange={(e) => void updatePreferences({ consentCrowdUpload: e.target.checked })}
          />
          <span>Allow voluntary measurement uploads</span>
        </label>
        <label className="flex items-center gap-2.5 text-xs text-slate-700 dark:text-slate-300">
          <input
            type="checkbox"
            checked={preferences.consentLocation}
            onChange={(e) => void updatePreferences({ consentLocation: e.target.checked })}
          />
          <span>Allow 500m grid location snapping (raw user GPS points never published)</span>
        </label>

        <div className="pt-2">
          <button
            type="button"
            onClick={() => void clearLocalData()}
            className="rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/60 px-3.5 py-2 text-xs font-bold text-rose-700 dark:text-rose-300 hover:bg-rose-100"
          >
            Clear Local IndexedDB Cache &amp; Queue ({localRecords.length} record(s))
          </button>
        </div>
      </section>

      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-2xs space-y-3 text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
        <h2 className="text-base font-bold text-slate-900 dark:text-white">Dataset Transparency</h2>
        <div className="flex flex-wrap items-center gap-2">
          <SourceDatasetBadge badge="reference_baseline" />
          <span>Initial multi-city India &amp; Global reference baseline so all operators and continents can be inspected out-of-the-box.</span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <SourceDatasetBadge badge="measured" />
          <span>Live speed &amp; latency observations run directly by users on NetRadar.</span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <SourceDatasetBadge badge="user_report" />
          <span>Qualitative issue reports stored completely apart from median speed calculations.</span>
        </div>
      </section>

      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-2xs space-y-3 text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
        <h2 className="text-base font-bold text-slate-900 dark:text-white">Signal Strength (dBm) &amp; Performance Scale</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-3 flex items-center justify-between">
            <span><strong>Excellent:</strong> &ge; -85 dBm (strong indoor/outdoor 5G/4G)</span>
            <SignalBars signalDbm={-76} showValue={false} />
          </div>
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-3 flex items-center justify-between">
            <span><strong>Good:</strong> -86 to -98 dBm (reliable streaming &amp; voice)</span>
            <SignalBars signalDbm={-90} showValue={false} />
          </div>
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-3 flex items-center justify-between">
            <span><strong>Fair:</strong> -99 to -110 dBm (edge coverage / fallback)</span>
            <SignalBars signalDbm={-104} showValue={false} />
          </div>
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-3 flex items-center justify-between">
            <span><strong>Poor:</strong> &lt; -110 dBm (frequent drop risk)</span>
            <SignalBars signalDbm={-114} showValue={false} />
          </div>
        </div>
        <p>
          <strong>Low-sample Suppression:</strong> Areas with fewer than 3 valid readings suppress throughput medians and display <em>Insufficient Data</em> so isolated fluke tests never mislead travelers.
        </p>
      </section>
    </div>
  );
}
