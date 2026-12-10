import { lazy, Suspense } from "react";
import { BrowserRouter, Route, Routes } from "react-router";
import { Layout } from "./components/Layout";
import { NetRadarProvider } from "./hooks/useNetRadar";
import { ThemeProvider } from "./hooks/useTheme";
import { DashboardPage } from "./pages/DashboardPage";
import { LandingPage } from "./pages/LandingPage";
import { SpeedTestPage } from "./pages/SpeedTestPage";

const MapExplorerPage = lazy(() =>
  import("./pages/MapExplorerPage").then((m) => ({ default: m.MapExplorerPage }))
);
const CompareAndNearbyPage = lazy(() =>
  import("./pages/CompareAndNearbyPage").then((m) => ({ default: m.CompareAndNearbyPage }))
);
const AnalyticsAndExplorerPage = lazy(() =>
  import("./pages/AnalyticsAndExplorerPage").then((m) => ({
    default: m.AnalyticsAndExplorerPage,
  }))
);
const ReportsPage = lazy(() =>
  import("./pages/ReportsPage").then((m) => ({ default: m.ReportsPage }))
);
const MethodologyPage = lazy(() =>
  import("./pages/MethodologyPage").then((m) => ({ default: m.MethodologyPage }))
);

function PageLoadingFallback() {
  return (
    <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center text-xs font-medium text-slate-500 dark:text-slate-400 shadow-2xs">
      Loading view...
    </div>
  );
}

export function App() {
  return (
    <ThemeProvider>
      <NetRadarProvider>
        <BrowserRouter>
          <Suspense fallback={<PageLoadingFallback />}>
            <Routes>
              <Route element={<Layout />}>
                <Route path="/" element={<LandingPage />} />
                <Route path="/dashboard" element={<DashboardPage />} />
                <Route path="/map" element={<MapExplorerPage />} />
                <Route path="/speed-test" element={<SpeedTestPage />} />
                <Route path="/compare" element={<CompareAndNearbyPage />} />
                <Route path="/analytics" element={<AnalyticsAndExplorerPage />} />
                <Route path="/reports" element={<ReportsPage />} />
                <Route path="/methodology" element={<MethodologyPage />} />
              </Route>
            </Routes>
          </Suspense>
        </BrowserRouter>
      </NetRadarProvider>
    </ThemeProvider>
  );
}

export default App;
