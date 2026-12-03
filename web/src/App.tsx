import { BrowserRouter, Route, Routes } from "react-router";
import { Layout } from "./components/Layout";
import { NetRadarProvider } from "./hooks/useNetRadar";
import { AnalyticsAndExplorerPage } from "./pages/AnalyticsAndExplorerPage";
import { CompareAndNearbyPage } from "./pages/CompareAndNearbyPage";
import { DashboardPage } from "./pages/DashboardPage";
import { LandingPage } from "./pages/LandingPage";
import { MapExplorerPage } from "./pages/MapExplorerPage";
import { MethodologyPage } from "./pages/MethodologyPage";
import { ReportsPage } from "./pages/ReportsPage";
import { SpeedTestPage } from "./pages/SpeedTestPage";

export function App() {
  return (
    <NetRadarProvider>
      <BrowserRouter>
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
      </BrowserRouter>
    </NetRadarProvider>
  );
}

export default App;
