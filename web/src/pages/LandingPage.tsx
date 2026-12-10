import { Link, useNavigate } from "react-router";
import { LocationSearchInput } from "../components/LocationSearchInput";
import { OperatorBadge } from "../components/StatusBadge";

const FEATURE_CARDS = [
  {
    title: "Real-World Color-Zone Signal Atlas",
    body: "Explore color-coded Jio, Airtel, Vi, BSNL, and global carrier coverage zones over interactive CARTO street maps in Light or Dark mode.",
  },
  {
    title: "Fast Global & Present-GPS Lookup",
    body: "Search any neighborhood, city, or coordinate worldwide in milliseconds, or snap to your present GPS position to see which SIM is strongest right there.",
  },
  {
    title: "Authorized Speed Test & Offline Sync",
    body: "Run real HTTP download, upload, ping, and jitter tests that store locally in IndexedDB when offline and sync automatically when online.",
  },
  {
    title: "Transparent Baseline + Crowd Evidence",
    body: "Reference baseline benchmarks, live crowd speed tests, and user issue reports are tagged separately so metrics remain honest and verifiable.",
  },
];

export function LandingPage() {
  const navigate = useNavigate();

  return (
    <div className="space-y-8">
      {/* Hero Banner */}
      <section className="relative overflow-hidden rounded-3xl border border-slate-200 dark:border-slate-800 bg-gradient-to-br from-sky-50 via-white to-indigo-50/80 dark:from-slate-900 dark:via-slate-950 dark:to-indigo-950/50 p-6 sm:p-10 shadow-xs">
        <div className="max-w-3xl space-y-5">
          <div className="inline-flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-sky-200 dark:border-sky-800 bg-white dark:bg-slate-900 px-3 py-1 text-xs font-bold text-sky-700 dark:text-sky-300 shadow-2xs">
              <span className="h-2 w-2 rounded-full bg-emerald-500" />
              Global Street Map · 500m Color Zones
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              <OperatorBadge operator="JIO" compact />
              <OperatorBadge operator="AIRTEL" compact />
              <OperatorBadge operator="VI" compact />
              <OperatorBadge operator="BSNL" compact />
              <OperatorBadge operator="OTHER" carrierLabel="Global" compact />
            </div>
          </div>

          <h1 className="text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white sm:text-5xl leading-tight">
            Check any area&apos;s real mobile signal before you travel or choose a network.
          </h1>

          <p className="text-base text-slate-600 dark:text-slate-300 leading-relaxed max-w-2xl">
            Compare <strong className="text-slate-900 dark:text-white">Jio, Airtel, Vi, BSNL, and global carriers</strong> across continents with download/upload speeds, latency, and cellular signal strength (<span className="font-mono font-semibold text-slate-800 dark:text-sky-300">dBm</span>), or test your own connection live.
          </p>

          {/* Direct Search Jump */}
          <div className="pt-1 max-w-xl space-y-2">
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Instant Area Lookup — Search Any City or Neighborhood Worldwide
            </label>
            <LocationSearchInput
              onSelectLocation={(loc) => {
                navigate(
                  `/map?lat=${loc.latitude.toFixed(5)}&lon=${loc.longitude.toFixed(5)}&label=${encodeURIComponent(loc.display_name)}`
                );
              }}
            />
          </div>

          <div className="flex flex-wrap gap-3 pt-2">
            <Link
              to="/map"
              className="rounded-xl bg-sky-600 px-5 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-sky-700 transition"
            >
              Open Global Network Map
            </Link>
            <Link
              to="/compare"
              className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-5 py-2.5 text-sm font-bold text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 transition"
            >
              Compare Operators Nearby
            </Link>
            <Link
              to="/speed-test"
              className="rounded-xl border border-sky-200 dark:border-sky-800 bg-sky-50 dark:bg-sky-950/60 px-5 py-2.5 text-sm font-bold text-sky-800 dark:text-sky-300 hover:bg-sky-100 dark:hover:bg-sky-900/60 transition"
            >
              Run Speed Test
            </Link>
          </div>
        </div>
      </section>

      {/* Capability Grid */}
      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {FEATURE_CARDS.map((card) => (
          <article
            key={card.title}
            className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-2xs hover:shadow-md transition-shadow"
          >
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">{card.title}</h2>
            <p className="mt-2 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">{card.body}</p>
          </article>
        ))}
      </section>

      {/* Operator & Quick Links Row */}
      <section className="grid gap-4 md:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-2xs space-y-2">
          <div className="text-xs font-bold uppercase tracking-wider text-sky-700 dark:text-sky-400">1. Color-Coded Zones</div>
          <h3 className="text-base font-bold text-slate-900 dark:text-white">Visual Signal Strength + Speed</h3>
          <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
            Switch seamlessly between Speed Grade zones and Operator dominance zones alongside 5-bar RSSI/RSRP signal levels.
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-2xs space-y-2">
          <div className="text-xs font-bold uppercase tracking-wider text-indigo-700 dark:text-indigo-400">2. Worldwide Atlas</div>
          <h3 className="text-base font-bold text-slate-900 dark:text-white">Pick Any City or Street</h3>
          <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
            Tap India metros, Tier-2 towns, or global hubs (London, New York, Tokyo, Singapore, Dubai, Sydney) to inspect local carriers.
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-2xs space-y-2">
          <div className="text-xs font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">3. Light/Dark &amp; Offline</div>
          <h3 className="text-base font-bold text-slate-900 dark:text-white">Comfortable Any Device</h3>
          <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
            Responsive across desktop, tablet, and phone with a single-click Light/Dark theme switch and IndexedDB offline resilience.
          </p>
        </div>
      </section>
    </div>
  );
}
