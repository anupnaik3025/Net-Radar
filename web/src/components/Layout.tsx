import { useEffect, useState } from "react";
import { NavLink, Outlet } from "react-router";
import { App as CapApp } from "@capacitor/app";
import { StatusBar, Style } from "@capacitor/status-bar";
import { useNetRadar } from "../hooks/useNetRadar";
import { useTheme } from "../hooks/useTheme";
import {
  getAndroidBackendApiUrl,
  isAndroidNativeApp,
  setAndroidBackendApiUrl,
} from "../services/nativeAndroidBridge";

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
  const { isDark, toggleTheme } = useTheme();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [androidServerOpen, setAndroidServerOpen] = useState(false);
  const [serverUrlInput, setServerUrlInput] = useState(() =>
    isAndroidNativeApp() ? getAndroidBackendApiUrl() : ""
  );
  const nativeAndroid = isAndroidNativeApp();

  useEffect(() => {
    if (!nativeAndroid) return;
    StatusBar.setStyle({ style: isDark ? Style.Dark : Style.Light }).catch(() => {});
    StatusBar.setBackgroundColor({ color: isDark ? "#0f172a" : "#ffffff" }).catch(() => {});
  }, [isDark, nativeAndroid]);

  useEffect(() => {
    if (!nativeAndroid) return;
    const listenerPromise = CapApp.addListener("backButton", ({ canGoBack }) => {
      if (canGoBack) {
        window.history.back();
      } else {
        void CapApp.exitApp();
      }
    });
    return () => {
      void listenerPromise.then((handle) => handle.remove());
    };
  }, [nativeAndroid]);

  return (
    <div className="min-h-screen w-full overflow-x-clip flex flex-col bg-[#F4F7FB] text-slate-900 dark:bg-slate-950 dark:text-slate-100 transition-colors duration-150">
      <header className="sticky top-0 z-30 border-b border-slate-200/90 dark:border-slate-800/90 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md shadow-[0_1px_12px_rgba(15,23,42,0.04)]">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-2 px-4 py-3">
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
              <div className="text-sm font-extrabold tracking-tight text-slate-900 dark:text-white leading-none">
                NetRadar
              </div>
              <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400 mt-0.5 hidden sm:block">
                Global Signal &amp; Speed Atlas
              </div>
            </div>
          </NavLink>

          <nav className="hidden lg:flex items-center gap-1 rounded-xl bg-slate-100/80 dark:bg-slate-800/80 p-1 border border-slate-200/70 dark:border-slate-700/70">
            {NAV_ITEMS.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  `rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-all ${
                    isActive
                      ? "bg-white dark:bg-slate-900 text-sky-700 dark:text-sky-300 shadow-xs border border-slate-200/80 dark:border-slate-700"
                      : "text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-white/60 dark:hover:bg-slate-700/50"
                  }`
                }
              >
                {item.label}
              </NavLink>
            ))}
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={isDark ? "Switch to Light Mode" : "Switch to Dark Mode"}
              title={isDark ? "Switch to Light Mode" : "Switch to Dark Mode"}
              className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-1 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 transition cursor-pointer"
            >
              {isDark ? (
                <>
                  <svg viewBox="0 0 24 24" className="h-3.5 w-3.5 text-amber-400" fill="none" stroke="currentColor" strokeWidth="2">
                    <circle cx="12" cy="12" r="4" />
                    <path d="M12 2v2m0 16v2M4.93 4.93l1.41 1.41m11.32 11.32l1.41 1.41M2 12h2m16 0h2M4.93 19.07l1.41-1.41m11.32-11.32l1.41-1.41" strokeLinecap="round" />
                  </svg>
                  <span className="hidden sm:inline">Light</span>
                </>
              ) : (
                <>
                  <svg viewBox="0 0 24 24" className="h-3.5 w-3.5 text-indigo-600" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M21 12.79A9 9 0 1 1 11.21 3a7 7 0 0 0 9.79 9.79z" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                  <span className="hidden sm:inline">Dark</span>
                </>
              )}
            </button>

            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold ${
                isOnline
                  ? "border-emerald-200 dark:border-emerald-800/80 bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300"
                  : "border-amber-200 dark:border-amber-800/80 bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300"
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
                className="rounded-full border border-sky-200 dark:border-sky-800 bg-sky-50 dark:bg-sky-950/70 px-2.5 py-1 text-xs font-semibold text-sky-700 dark:text-sky-300 hover:bg-sky-100 dark:hover:bg-sky-900/60 disabled:opacity-50"
              >
                {isSyncing ? "Syncing..." : `Sync (${pendingCount})`}
              </button>
            )}

            {preferences.contributionPaused && (
              <span className="hidden sm:inline-flex rounded-full border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 px-2.5 py-1 text-[11px] font-medium text-slate-600 dark:text-slate-300">
                Paused
              </span>
            )}

            {nativeAndroid && (
              <button
                type="button"
                onClick={() => setAndroidServerOpen((v) => !v)}
                className="rounded-full border border-indigo-200 dark:border-indigo-800 bg-indigo-50 dark:bg-indigo-950/70 px-2.5 py-1 text-xs font-semibold text-indigo-700 dark:text-indigo-300 cursor-pointer"
              >
                API
              </button>
            )}

            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              className="lg:hidden rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 shadow-2xs"
              aria-label="Toggle navigation menu"
            >
              {mobileMenuOpen ? "Close" : "Menu"}
            </button>
          </div>
        </div>

        {nativeAndroid && androidServerOpen && (
          <div className="border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 px-4 py-3">
            <div className="mx-auto flex max-w-7xl flex-col sm:flex-row sm:items-center gap-2 text-xs">
              <span className="font-bold text-slate-700 dark:text-slate-200 shrink-0">
                Android Backend URL:
              </span>
              <input
                type="url"
                value={serverUrlInput}
                onChange={(e) => setServerUrlInput(e.target.value)}
                placeholder="http://10.0.2.2:8000/api/v1 or http://192.168.1.x:8000/api/v1"
                className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100"
              />
              <button
                type="button"
                onClick={() => {
                  const saved = setAndroidBackendApiUrl(serverUrlInput);
                  setServerUrlInput(saved);
                  setAndroidServerOpen(false);
                  window.location.reload();
                }}
                className="rounded-lg bg-sky-600 px-3 py-1.5 font-bold text-white cursor-pointer"
              >
                Save &amp; Connect
              </button>
            </div>
          </div>
        )}

        {mobileMenuOpen && (
          <nav className="lg:hidden border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-3 grid grid-cols-2 gap-1.5 shadow-md">
            {NAV_ITEMS.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                onClick={() => setMobileMenuOpen(false)}
                className={({ isActive }) =>
                  `rounded-lg px-3 py-2 text-xs font-semibold ${
                    isActive
                      ? "bg-sky-50 dark:bg-sky-950/70 text-sky-700 dark:text-sky-300 border border-sky-200 dark:border-sky-800"
                      : "text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 border border-transparent"
                  }`
                }
              >
                {item.label}
              </NavLink>
            ))}
          </nav>
        )}

        {!isOnline && (
          <div className="border-t border-amber-200 dark:border-amber-800/80 bg-amber-50 dark:bg-amber-950/60 px-4 py-2 text-center text-xs font-medium text-amber-900 dark:text-amber-200">
            Offline mode active — displaying cached area snapshots and local history. Queued speed tests will sync once online returns.
          </div>
        )}
      </header>

      <main className="flex-1 mx-auto w-full min-w-0 max-w-7xl px-4 py-6">
        <Outlet />
      </main>

      <footer className="border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-5 text-xs text-slate-500 dark:text-slate-400">
        <div className="mx-auto flex max-w-7xl flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            NetRadar · Evidence-based 500m global cellular signal &amp; throughput atlas (Reference Baseline + Live Crowd Tests).
          </div>
          <div className="flex items-center gap-4 font-medium">
            <span className="text-slate-600 dark:text-slate-300">India &amp; Global Coverage</span>
            <NavLink to="/methodology" className="text-sky-700 dark:text-sky-400 hover:underline">
              Privacy &amp; Methodology
            </NavLink>
          </div>
        </div>
      </footer>
    </div>
  );
}
