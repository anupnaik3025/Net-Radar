import { useState } from "react";
import { NavLink, Outlet } from "react-router";
import { useNetRadar } from "../hooks/useNetRadar";

const NAV_ITEMS = [
  { to: "/", label: "Overview", end: true },
  { to: "/map", label: "Network Map", end: false },
  { to: "/dashboard", label: "Dashboard", end: false },
  { to: "/compare", label: "Compare & Nearby", end: false },
  { to: "/speed-test", label: "Speed Test", end: false },
  { to: "/analytics", label: "Analytics", end: false },
  { to: "/reports", label: "Reports", end: false },
  { to: "/methodology", label: "Methodology", end: false },
];

export function Layout() {
  const { isOnline, pendingCount, isSyncing, syncNow, preferences } = useNetRadar();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  return (
    <div className="min-h-screen w-full overflow-x-clip flex flex-col bg-[#F4F7FB] text-slate-900">
      <header className="sticky top-0 z-30 border-b border-slate-200/90 bg-white/95 backdrop-blur-md shadow-[0_1px_12px_rgba(15,23,42,0.04)]">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-3">
          <NavLink to="/" className="flex items-center gap-2.5 shrink-0">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-sky-600 to-indigo-600 text-white shadow-sm">
              <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2">
                <circle cx="12" cy="12" r="2.2" fill="currentColor" />
                <path d="M16.2 7.8a6 6 0 0 1 0 8.4" strokeLinecap="round" />
                <path d="M19.1 4.9a10 10 0 0 1 0 14.2" strokeLinecap="round" />
                <path d="M7.8 16.2a6 6 0 0 1 0-8.4" strokeLinecap="round" />
                <path d="M4.9 19.1a10 10 0 0 1 0-14.2" strokeLinecap="round" />
              </svg>
            </span>
            <div>
              <div className="text-sm font-extrabold tracking-tight text-slate-900 leading-none">
                NetRadar
              </div>
              <div className="text-[11px] font-medium text-slate-500 mt-0.5 hidden sm:block">
                India Multi-Operator Signal Atlas
              </div>
            </div>
          </NavLink>

          <nav className="hidden lg:flex items-center gap-1 rounded-xl bg-slate-100/80 p-1 border border-slate-200/70">
            {NAV_ITEMS.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  `rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-all ${
                    isActive
                      ? "bg-white text-sky-700 shadow-xs border border-slate-200/80"
                      : "text-slate-600 hover:text-slate-900 hover:bg-white/60"
                  }`
                }
              >
                {item.label}
              </NavLink>
            ))}
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold ${
                isOnline
                  ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                  : "border-amber-200 bg-amber-50 text-amber-800"
              }`}
            >
              <span
                className={`h-2 w-2 rounded-full ${isOnline ? "bg-emerald-500" : "bg-amber-500"}`}
                aria-hidden="true"
              />
              <span>{isOnline ? "Live" : "Offline"}</span>
            </span>

            {pendingCount > 0 && (
              <button
                type="button"
                onClick={() => void syncNow()}
                disabled={!isOnline || isSyncing}
                className="rounded-full border border-sky-200 bg-sky-50 px-2.5 py-1 text-xs font-semibold text-sky-700 hover:bg-sky-100 disabled:opacity-50"
              >
                {isSyncing ? "Syncing..." : `Sync (${pendingCount})`}
              </button>
            )}

            {preferences.contributionPaused && (
              <span className="hidden sm:inline-flex rounded-full border border-slate-200 bg-slate-100 px-2.5 py-1 text-[11px] font-medium text-slate-600">
                Paused
              </span>
            )}

            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              className="lg:hidden rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 shadow-2xs"
              aria-label="Toggle navigation menu"
            >
              {mobileMenuOpen ? "Close" : "Menu"}
            </button>
          </div>
        </div>

        {mobileMenuOpen && (
          <nav className="lg:hidden border-t border-slate-200 bg-white px-4 py-3 grid grid-cols-2 gap-1.5 shadow-md">
            {NAV_ITEMS.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                onClick={() => setMobileMenuOpen(false)}
                className={({ isActive }) =>
                  `rounded-lg px-3 py-2 text-xs font-semibold ${
                    isActive
                      ? "bg-sky-50 text-sky-700 border border-sky-200"
                      : "text-slate-600 hover:bg-slate-50 border border-transparent"
                  }`
                }
              >
                {item.label}
              </NavLink>
            ))}
          </nav>
        )}

        {!isOnline && (
          <div className="border-t border-amber-200 bg-amber-50 px-4 py-2 text-center text-xs font-medium text-amber-900">
            Offline mode active — displaying cached area snapshots and local history. Queued speed tests will sync once online returns.
          </div>
        )}
      </header>

      <main className="flex-1 mx-auto w-full min-w-0 max-w-7xl px-4 py-6">
        <Outlet />
      </main>

      <footer className="border-t border-slate-200 bg-white px-4 py-5 text-xs text-slate-500">
        <div className="mx-auto flex max-w-7xl flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            NetRadar · Evidence-based 500m cellular signal &amp; throughput atlas (Reference Baseline + Live Crowd Tests).
          </div>
          <div className="flex items-center gap-4 font-medium">
            <span className="text-slate-600">Jio · Airtel · Vi · BSNL</span>
            <NavLink to="/methodology" className="text-sky-700 hover:underline">
              Privacy &amp; Methodology
            </NavLink>
          </div>
        </div>
      </footer>
    </div>
  );
}
