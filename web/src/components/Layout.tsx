import { useState } from "react";
import { NavLink, Outlet } from "react-router";
import { useNetRadar } from "../hooks/useNetRadar";

const NAV_ITEMS = [
  { to: "/", label: "Overview", end: true },
  { to: "/dashboard", label: "Dashboard", end: false },
  { to: "/map", label: "Network Map", end: false },
  { to: "/speed-test", label: "Speed Test", end: false },
  { to: "/compare", label: "Compare & Nearby", end: false },
  { to: "/analytics", label: "Analytics & Explorer", end: false },
  { to: "/reports", label: "User Reports", end: false },
  { to: "/methodology", label: "Methodology", end: false },
];

export function Layout() {
  const { isOnline, pendingCount, isSyncing, syncNow, preferences } = useNetRadar();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  return (
    <div className="min-h-screen flex flex-col bg-slate-950 text-slate-100">
      <header className="sticky top-0 z-30 border-b border-slate-800/80 bg-slate-950/95 backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3">
          <div className="flex items-center gap-3">
            <NavLink to="/" className="flex items-center gap-2.5">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-cyan-500/20 border border-cyan-400/40 text-cyan-300 font-bold text-sm">
                NR
              </span>
              <div>
                <div className="text-sm font-semibold tracking-tight text-white">NetRadar</div>
                <div className="text-[11px] text-slate-400 hidden sm:block">
                  Evidence-Based Network Intelligence
                </div>
              </div>
            </NavLink>
          </div>

          <nav className="hidden lg:flex items-center gap-1">
            {NAV_ITEMS.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  `rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                    isActive
                      ? "bg-cyan-500/15 text-cyan-300 border border-cyan-500/30"
                      : "text-slate-300 hover:bg-slate-800/70 hover:text-white"
                  }`
                }
              >
                {item.label}
              </NavLink>
            ))}
          </nav>

          <div className="flex items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium ${
                isOnline
                  ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300"
                  : "border-amber-500/40 bg-amber-500/15 text-amber-300"
              }`}
            >
              <span aria-hidden="true">{isOnline ? "●" : "◌"}</span>
              <span>{isOnline ? "Online" : "Offline"}</span>
            </span>

            {pendingCount > 0 && (
              <button
                type="button"
                onClick={() => void syncNow()}
                disabled={!isOnline || isSyncing}
                className="rounded-full border border-cyan-500/40 bg-cyan-500/15 px-2.5 py-1 text-xs font-medium text-cyan-200 hover:bg-cyan-500/25 disabled:opacity-50"
              >
                {isSyncing ? "Syncing..." : `Sync Pending (${pendingCount})`}
              </button>
            )}

            {preferences.contributionPaused && (
              <span className="hidden sm:inline-flex rounded-full border border-slate-700 bg-slate-800 px-2.5 py-1 text-[11px] text-slate-300">
                Uploads Paused
              </span>
            )}

            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              className="lg:hidden rounded-lg border border-slate-700 px-2.5 py-1.5 text-xs text-slate-200"
              aria-label="Toggle navigation menu"
            >
              Menu
            </button>
          </div>
        </div>

        {mobileMenuOpen && (
          <nav className="lg:hidden border-t border-slate-800 px-4 py-2 grid grid-cols-2 gap-1.5 bg-slate-900">
            {NAV_ITEMS.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                onClick={() => setMobileMenuOpen(false)}
                className={({ isActive }) =>
                  `rounded-lg px-3 py-2 text-xs font-medium ${
                    isActive ? "bg-cyan-500/20 text-cyan-300" : "text-slate-300 hover:bg-slate-800"
                  }`
                }
              >
                {item.label}
              </NavLink>
            ))}
          </nav>
        )}

        {!isOnline && (
          <div className="border-t border-amber-500/30 bg-amber-950/50 px-4 py-2 text-center text-xs text-amber-200">
            Offline mode active — displaying cached area snapshots and local history. Speed tests require an active connection; queued measurements will sync when online returns.
          </div>
        )}
      </header>

      <main className="flex-1 mx-auto w-full max-w-7xl px-4 py-6">
        <Outlet />
      </main>

      <footer className="border-t border-slate-800/80 bg-slate-950 px-4 py-5 text-xs text-slate-400">
        <div className="mx-auto flex max-w-7xl flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            NetRadar — Aggregated grid observations represent historical measurements, not official carrier coverage boundaries.
          </div>
          <div className="flex items-center gap-4">
            <span>Operators: Jio · Airtel · Vi · BSNL</span>
            <NavLink to="/methodology" className="text-cyan-400 hover:underline">
              Privacy & Limitations
            </NavLink>
          </div>
        </div>
      </footer>
    </div>
  );
}
