import { Link } from "react-router";

const CAPABILITIES = [
  {
    title: "Spatial Cell Network Map",
    desc: "Explore 500m aggregated observation cells across Jio, Airtel, Vi, and BSNL with sample counts and independent confidence ratings.",
    to: "/map",
    cta: "Open Map Explorer",
  },
  {
    title: "Authorized Speed Test",
    desc: "Measure real download, upload, latency, and jitter against the self-hosted NetRadar endpoint with truthful failure handling.",
    to: "/speed-test",
    cta: "Run Speed Test",
  },
  {
    title: "Operator Comparison & Nearby",
    desc: "Compare supported Indian operators using median statistics and locate nearby areas with stronger observed connectivity.",
    to: "/compare",
    cta: "Compare Operators",
  },
  {
    title: "Offline Queue & Analytics",
    desc: "View cached area intelligence offline, browse historical charts, and queue local records for duplicate-safe synchronization.",
    to: "/analytics",
    cta: "View Analytics",
  },
];

export function LandingPage() {
  return (
    <div className="space-y-8">
      <section className="rounded-2xl border border-slate-800 bg-gradient-to-br from-slate-900 via-slate-950 to-cyan-950/30 p-6 sm:p-10">
        <div className="inline-flex items-center gap-2 rounded-full border border-cyan-500/30 bg-cyan-500/10 px-3 py-1 text-xs font-medium text-cyan-300">
          India Mobile Network Intelligence · Jio · Airtel · Vi · BSNL
        </div>
        <h1 className="mt-4 text-3xl sm:text-4xl font-bold tracking-tight text-white">
          Find the Strongest Network. Discover the Fastest Connection.
        </h1>
        <p className="mt-3 max-w-3xl text-sm sm:text-base text-slate-300 leading-relaxed">
          NetRadar is an evidence-based, offline-first network intelligence platform. It aggregates
          consent-based throughput, latency, and signal observations into anonymized spatial cells
          — separating observed performance from data confidence and never inventing missing coverage.
        </p>
        <div className="mt-6 flex flex-wrap gap-3">
          <Link
            to="/map"
            className="rounded-lg bg-cyan-500 px-4 py-2.5 text-sm font-semibold text-slate-950 hover:bg-cyan-400 transition"
          >
            Explore Network Map
          </Link>
          <Link
            to="/speed-test"
            className="rounded-lg border border-slate-700 bg-slate-900 px-4 py-2.5 text-sm font-medium text-slate-100 hover:bg-slate-800 transition"
          >
            Run Speed Test
          </Link>
          <Link
            to="/methodology"
            className="rounded-lg border border-slate-800 px-4 py-2.5 text-sm font-medium text-slate-300 hover:bg-slate-900 transition"
          >
            Methodology & Limitations
          </Link>
        </div>
      </section>

      <section className="grid gap-4 sm:grid-cols-2">
        {CAPABILITIES.map((item) => (
          <div
            key={item.title}
            className="flex flex-col justify-between rounded-xl border border-slate-800 bg-slate-900/60 p-5"
          >
            <div>
              <h2 className="text-base font-semibold text-white">{item.title}</h2>
              <p className="mt-2 text-sm text-slate-300 leading-relaxed">{item.desc}</p>
            </div>
            <div className="mt-4">
              <Link
                to={item.to}
                className="text-xs font-semibold text-cyan-400 hover:text-cyan-300 hover:underline"
              >
                {item.cta} →
              </Link>
            </div>
          </div>
        ))}
      </section>

      <section className="rounded-xl border border-slate-800 bg-slate-900/40 p-5">
        <h2 className="text-sm font-semibold text-white">Core Evidence-First Commitments</h2>
        <ul className="mt-3 grid gap-2 text-xs text-slate-300 sm:grid-cols-2">
          <li>• Missing data is explicitly labelled <strong>Insufficient data</strong>, never assumed dead.</li>
          <li>• Speed tests require live internet connectivity and log failures honestly.</li>
          <li>• Weak-area flags require repeated observations rather than one bad reading.</li>
          <li>• Public map grids suppress speed medians below minimum sample thresholds.</li>
        </ul>
      </section>
    </div>
  );
}
