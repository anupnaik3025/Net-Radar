import { Link, useNavigate } from "react-router";
import { LocationSearchInput } from "../components/LocationSearchInput";
import { OperatorBadge } from "../components/StatusBadge";

const FEATURE_CARDS = [
  {
    title: "Real-World Street & Signal Atlas",
    body: "Explore Jio, Airtel, Vi, and BSNL speeds and cellular dBm ratings overlaid on interactive CARTO street maps across Indian cities.",
  },
  {
    title: "Check Any Location or Present GPS",
    body: "Search any neighborhood, click any street on the map, or snap to your present GPS coordinates to find the strongest network nearby.",
  },
  {
    title: "Live Speed Test & Offline Sync",
    body: "Run real HTTP throughput, latency, and jitter measurements that queue locally in IndexedDB when offline and sync automatically later.",
  },
  {
    title: "Transparent Baseline + Crowd Evidence",
    body: "Baseline reference benchmarks are tagged separately from live speed tests and unverified user reports — zero hidden scores.",
  },
];

export function LandingPage() {
  const navigate = useNavigate();

  return (
    <div className="space-y-8">
      {/* Hero Banner */}
      <section className="relative overflow-hidden rounded-3xl border border-slate-200 bg-gradient-to-br from-sky-50 via-white to-indigo-50/80 p-6 sm:p-10 shadow-xs">
        <div className="max-w-3xl space-y-5">
          <div className="inline-flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-sky-200 bg-white px-3 py-1 text-xs font-bold text-sky-700 shadow-2xs">
              <span className="h-2 w-2 rounded-full bg-emerald-500" />
              Live Street Map · 500m Precision Grid
            </span>
            <div className="flex items-center gap-1.5">
              <OperatorBadge operator="JIO" compact />
              <OperatorBadge operator="AIRTEL" compact />
              <OperatorBadge operator="VI" compact />
              <OperatorBadge operator="BSNL" compact />
            </div>
          </div>

          <h1 className="text-3xl font-extrabold tracking-tight text-slate-900 sm:text-5xl leading-tight">
            Check every area&apos;s real mobile network signal before you travel or switch SIMs.
          </h1>

          <p className="text-base text-slate-600 leading-relaxed max-w-2xl">
            Compare <strong className="text-slate-900">Jio, Airtel, Vi, and BSNL</strong> download/upload speeds, ping latency, and cellular signal strength (<span className="font-mono font-semibold text-slate-800">dBm</span>) across cities, search any locality, or inspect your live GPS position.
          </p>

          {/* Direct Search Jump */}
          <div className="pt-1 max-w-xl space-y-2">
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-500">
              Instant Area Lookup — Jump Straight to Network Map
            </label>
            <LocationSearchInput
              placeholder="Type a city or area (e.g. Indiranagar, Mysuru, Bandra, Connaught Place)..."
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
              Open Real-World Map
            </Link>
            <Link
              to="/compare"
              className="rounded-xl border border-slate-300 bg-white px-5 py-2.5 text-sm font-bold text-slate-800 hover:bg-slate-50 transition"
            >
              Compare Operators Nearby
            </Link>
            <Link
              to="/speed-test"
              className="rounded-xl border border-sky-200 bg-sky-50 px-5 py-2.5 text-sm font-bold text-sky-800 hover:bg-sky-100 transition"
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
            className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs hover:shadow-md transition-shadow"
          >
            <h2 className="text-sm font-bold text-slate-900">{card.title}</h2>
            <p className="mt-2 text-xs text-slate-600 leading-relaxed">{card.body}</p>
          </article>
        ))}
      </section>

      {/* Operator & Quick Links Row */}
      <section className="grid gap-4 md:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs space-y-2">
          <div className="text-xs font-bold uppercase tracking-wider text-sky-700">1. Signal Grade</div>
          <h3 className="text-base font-bold text-slate-900">Cellular Strength + Speed</h3>
          <p className="text-xs text-slate-600 leading-relaxed">
            View visual 5-bar RSSI/RSRP signal levels alongside median download/upload throughput and latency jitter.
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs space-y-2">
          <div className="text-xs font-bold uppercase tracking-wider text-indigo-700">2. Anytime Lookup</div>
          <h3 className="text-base font-bold text-slate-900">Click Anywhere on the Map</h3>
          <p className="text-xs text-slate-600 leading-relaxed">
            Tap any grid cell for full metrics, or click any blank street to discover the strongest verified network within 15 km.
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs space-y-2">
          <div className="text-xs font-bold uppercase tracking-wider text-emerald-700">3. Offline First</div>
          <h3 className="text-base font-bold text-slate-900">Cached Snapshots &amp; Queue</h3>
          <p className="text-xs text-slate-600 leading-relaxed">
            No mobile data right now? Browse previously loaded area snapshots and sync your queued measurements once back online.
          </p>
        </div>
      </section>
    </div>
  );
}
