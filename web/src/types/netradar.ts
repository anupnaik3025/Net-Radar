export type Operator = "JIO" | "AIRTEL" | "VI" | "BSNL" | "OTHER";
export type PrimaryOperator = "JIO" | "AIRTEL" | "VI" | "BSNL";
export type NetworkType = "2G" | "3G" | "4G" | "5G" | "WIFI" | "UNKNOWN";
export type TestStatus = "completed" | "failed" | "incomplete" | "signal_only";
export type SourceType = "android_app" | "web_app" | "external_verified" | "synthetic_demo";
export type PerformanceCategory = "strong" | "moderate" | "weak" | "insufficient_data";
export type ConfidenceCategory = "high" | "medium" | "low" | "insufficient";
export type IssueCategory = "no_signal" | "slow_speed" | "call_drop" | "high_latency" | "other";

export interface HealthResponse {
  status: string;
  service: string;
  version: string;
  environment: string;
  database_connected: boolean;
  database_mode: string;
  postgis_version: string | null;
  thresholds: {
    cell_precision_m: number;
    min_samples_display: number;
    min_samples_weak: number;
    strong_download_mbps: number;
    weak_download_mbps: number;
  };
}

export interface MeasurementCreatePayload {
  client_measurement_id: string;
  operator: Operator;
  network_type: NetworkType;
  download_mbps: number | null;
  upload_mbps: number | null;
  ping_ms: number | null;
  jitter_ms: number | null;
  test_duration_ms: number | null;
  signal_value?: number | null;
  signal_unit?: string | null;
  latitude: number | null;
  longitude: number | null;
  location_accuracy_m: number | null;
  measured_at: string;
  test_server: string | null;
  test_status: TestStatus;
  source_type: SourceType;
  failure_reason?: string | null;
  consent_granted: boolean;
  device_metadata?: Record<string, unknown> | null;
}

export interface Measurement {
  id: string;
  client_measurement_id: string;
  area_key: string | null;
  operator: Operator;
  network_type: NetworkType;
  download_mbps: number | null;
  upload_mbps: number | null;
  ping_ms: number | null;
  jitter_ms: number | null;
  test_duration_ms: number | null;
  signal_value: number | null;
  signal_unit: string | null;
  latitude: number | null;
  longitude: number | null;
  location_accuracy_m: number | null;
  measured_at: string;
  received_at: string;
  test_server: string | null;
  test_status: TestStatus;
  source_type: SourceType;
  is_outlier_flagged: boolean;
  failure_reason: string | null;
  duplicate_ignored: boolean;
}

export interface MeasurementListResponse {
  items: Measurement[];
  total: number;
  limit: number;
  offset: number;
}

export interface AreaSummary {
  area_id: string;
  area_key: string;
  display_name: string | null;
  grid_precision_m: number;
  centroid_lat: number;
  centroid_lon: number;
  bounds: {
    min_lat: number;
    min_lon: number;
    max_lat: number;
    max_lon: number;
  };
  geojson: {
    type: "Polygon";
    coordinates: number[][][];
  };
  operator_filter: string;
  network_scope: string;
  measurement_count: number;
  median_download_mbps: number | null;
  median_upload_mbps: number | null;
  median_ping_ms: number | null;
  median_jitter_ms: number | null;
  median_signal_dbm?: number | null;
  signal_quality?: "excellent" | "good" | "fair" | "poor" | null;
  best_operator?: Operator | null;
  carrier_label?: string | null;
  operators_available?: string[];
  performance_category: PerformanceCategory;
  confidence_category: ConfidenceCategory;
  confidence_reasons: string[];
  last_measured_at: string | null;
  date_window_start: string | null;
  date_window_end: string | null;
  source_badge: string;
  metrics_suppressed_for_low_sample: boolean;
  is_consistently_weak: boolean;
}

export interface AreaListResponse {
  items: AreaSummary[];
  total: number;
  min_samples_threshold: number;
  weak_samples_threshold: number;
  methodology_note: string;
}

export interface OperatorComparisonEntry {
  operator: Operator;
  status: "available" | "insufficient_data";
  measurement_count: number;
  median_download_mbps: number | null;
  median_upload_mbps: number | null;
  median_ping_ms: number | null;
  median_jitter_ms: number | null;
  median_signal_dbm?: number | null;
  signal_quality?: "excellent" | "good" | "fair" | "poor" | null;
  source_badge?: string;
  network_distribution: Record<string, number>;
  performance_category: PerformanceCategory;
  confidence_category: ConfidenceCategory;
  last_measured_at: string | null;
  freshness_label: string;
}

export interface RegionalCarrierEntry {
  carrier_name: string;
  measurement_count: number;
  median_download_mbps: number | null;
  median_upload_mbps: number | null;
  median_ping_ms: number | null;
  median_jitter_ms: number | null;
  median_signal_dbm?: number | null;
  signal_quality?: "excellent" | "good" | "fair" | "poor" | null;
  network_distribution: Record<string, number>;
  performance_category: PerformanceCategory;
  source_badge: string;
}

export interface AreaDetailResponse {
  area: AreaSummary;
  operators: OperatorComparisonEntry[];
  regional_carriers?: RegionalCarrierEntry[];
  recent_reports_count: number;
  methodology_disclaimer: string;
}

export interface AreaOperatorsResponse {
  area_id: string;
  area_key: string;
  display_name: string | null;
  date_window_start: string | null;
  date_window_end: string | null;
  operators: OperatorComparisonEntry[];
  methodology_disclaimer: string;
}

export interface NearbyAreaResult {
  area_id: string;
  area_key: string;
  display_name: string | null;
  distance_km: number;
  centroid_lat: number;
  centroid_lon: number;
  operator: Operator;
  measurement_count: number;
  median_download_mbps: number;
  median_upload_mbps: number | null;
  median_ping_ms: number | null;
  median_signal_dbm?: number | null;
  signal_quality?: "excellent" | "good" | "fair" | "poor" | null;
  performance_category: PerformanceCategory;
  confidence_category: ConfidenceCategory;
  last_measured_at: string;
  source_badge: string;
}

export interface NearbyResponse {
  query_lat: number;
  query_lon: number;
  radius_km: number;
  operator_filter: string | null;
  insufficient_nearby_data: boolean;
  message: string;
  results: NearbyAreaResult[];
}

export interface IssueReport {
  id: string;
  operator: Operator;
  area_key: string | null;
  area_name?: string | null;
  approx_latitude: number | null;
  approx_longitude: number | null;
  category: IssueCategory;
  description: string;
  created_at: string;
  status: string;
  source_badge: string;
}

export interface IssueReportListResponse {
  items: IssueReport[];
  total: number;
  notice: string;
}

export interface HistoryBucket {
  bucket_date: string;
  operator: string;
  sample_count: number;
  median_download_mbps: number | null;
  median_upload_mbps: number | null;
  median_ping_ms: number | null;
  median_jitter_ms: number | null;
}

export interface AnalyticsHistoryResponse {
  date_window_start: string | null;
  date_window_end: string | null;
  total_valid_measurements: number;
  operator_counts: Record<string, number>;
  network_type_distribution: Record<string, number>;
  series: HistoryBucket[];
  methodology_note: string;
}

export type LocalSyncStatus = "pending" | "synced" | "failed_permanent";

export interface LocalMeasurementRecord {
  client_measurement_id: string;
  payload: MeasurementCreatePayload;
  sync_status: LocalSyncStatus;
  error_message: string | null;
  updated_at: string;
}

export interface UserPreferences {
  consentLocation: boolean;
  consentCrowdUpload: boolean;
  contributionPaused: boolean;
  preferredOperator: Operator;
}

export interface LocationSearchItem {
  name: string;
  display_name: string;
  place_type?: string | null;
  state: string | null;
  country: string;
  latitude: number;
  longitude: number;
  source: string;
  has_coverage_data: boolean;
}

export interface LocationSearchResponse {
  query: string;
  results: LocationSearchItem[];
}

export interface PlaceDetails {
  title: string;
  full_address: string;
  place_type: string;
  road: string | null;
  locality: string | null;
  city_or_taluk: string | null;
  district: string | null;
  state: string | null;
  postcode: string | null;
  country: string | null;
}

export interface AreaLookupResponse {
  query_lat: number;
  query_lon: number;
  target_area_key: string;
  resolved_place_name?: string | null;
  place_details?: PlaceDetails | null;
  exact_match: boolean;
  area: AreaSummary | null;
  operators: OperatorComparisonEntry[];
  regional_carriers?: RegionalCarrierEntry[];
  best_operator: Operator | null;
  nearby_areas: NearbyAreaResult[];
  nearest_global_area?: NearbyAreaResult | null;
  recent_reports_count: number;
  recommendation_note: string;
}
