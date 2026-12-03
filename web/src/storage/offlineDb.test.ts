import { beforeEach, describe, expect, it } from "vitest";
import {
  clearAllLocalCache,
  listLocalMeasurements,
  listPendingMeasurements,
  loadCachedAreas,
  saveCachedAreas,
  saveLocalMeasurement,
} from "./offlineDb";
import type { AreaSummary, LocalMeasurementRecord } from "../types/netradar";

describe("offlineDb local queue and snapshot cache", () => {
  beforeEach(async () => {
    await clearAllLocalCache();
  });

  it("queues pending measurements and retains cached area summaries offline", async () => {
    const record: LocalMeasurementRecord = {
      client_measurement_id: "550e8400-e29b-41d4-a716-446655440000",
      payload: {
        client_measurement_id: "550e8400-e29b-41d4-a716-446655440000",
        operator: "JIO",
        network_type: "5G",
        download_mbps: 45.2,
        upload_mbps: 12.1,
        ping_ms: 24.0,
        jitter_ms: 3.5,
        test_duration_ms: 4100,
        latitude: 12.9716,
        longitude: 77.5946,
        location_accuracy_m: 15,
        measured_at: "2026-12-04T00:00:00Z",
        test_server: "/api/v1/speedtest",
        test_status: "completed",
        source_type: "web_app",
        consent_granted: true,
      },
      sync_status: "pending",
      error_message: null,
      updated_at: "2026-12-04T00:00:00Z",
    };

    await saveLocalMeasurement(record);
    const all = await listLocalMeasurements();
    const pending = await listPendingMeasurements();
    expect(all).toHaveLength(1);
    expect(pending).toHaveLength(1);
    expect(pending[0].client_measurement_id).toBe(record.client_measurement_id);

    const mockArea: AreaSummary = {
      area_id: "area-1",
      area_key: "cell_500m_1_1",
      display_name: "Bengaluru Central",
      grid_precision_m: 500,
      centroid_lat: 12.9716,
      centroid_lon: 77.5946,
      bounds: { min_lat: 12.97, min_lon: 77.59, max_lat: 12.975, max_lon: 77.595 },
      geojson: { type: "Polygon", coordinates: [[[77.59, 12.97], [77.595, 12.97], [77.595, 12.975], [77.59, 12.975], [77.59, 12.97]]] },
      operator_filter: "ALL",
      network_scope: "ALL",
      measurement_count: 4,
      median_download_mbps: 45.2,
      median_upload_mbps: 12.1,
      median_ping_ms: 24.0,
      median_jitter_ms: 3.5,
      performance_category: "strong",
      confidence_category: "medium",
      confidence_reasons: ["Moderate sample count"],
      last_measured_at: "2026-12-04T00:00:00Z",
      date_window_start: "2026-12-04T00:00:00Z",
      date_window_end: "2026-12-04T00:00:00Z",
      source_badge: "measured",
      metrics_suppressed_for_low_sample: false,
      is_consistently_weak: false,
    };

    await saveCachedAreas([mockArea]);
    const loaded = await loadCachedAreas();
    expect(loaded.areas).toHaveLength(1);
    expect(loaded.areas[0].area_key).toBe("cell_500m_1_1");
    expect(loaded.updated_at).not.toBeNull();
  });
});
