import type {
  AnalyticsHistoryResponse,
  AreaDetailResponse,
  AreaListResponse,
  AreaLookupResponse,
  AreaOperatorsResponse,
  HealthResponse,
  IssueCategory,
  IssueReport,
  IssueReportListResponse,
  LocationSearchResponse,
  Measurement,
  MeasurementCreatePayload,
  MeasurementListResponse,
  NearbyResponse,
  NetworkType,
  Operator,
} from "../types/netradar";

import { getAndroidBackendApiUrl, isAndroidNativeApp } from "./nativeAndroidBridge";

export const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL?.replace(/\/+$/, "") || "/api/v1";

export function getApiBaseUrl(): string {
  if (isAndroidNativeApp()) {
    return getAndroidBackendApiUrl();
  }
  return API_BASE_URL;
}

export class NetRadarApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly isNetworkError: boolean;

  constructor(message: string, status: number, code: string, isNetworkError = false) {
    super(message);
    this.name = "NetRadarApiError";
    this.status = status;
    this.code = code;
    this.isNetworkError = isNetworkError;
  }
}

async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${getApiBaseUrl()}${path}`, {
      ...init,
      headers: {
        "Content-Type": "application/json",
        ...(init?.headers ?? {}),
      },
    });
  } catch (err) {
    if (init?.signal?.aborted || (err instanceof DOMException && err.name === "AbortError")) {
      throw err;
    }
    throw new NetRadarApiError(
      err instanceof Error ? err.message : "Network request failed",
      0,
      "NETWORK_UNREACHABLE",
      true
    );
  }

  if (!response.ok) {
    let code = `HTTP_${response.status}`;
    let message = `Request failed with status ${response.status}`;
    try {
      const body = await response.json();
      if (body?.error?.code) code = body.error.code;
      if (body?.error?.message) message = body.error.message;
      if (body?.error?.details?.length) {
        const first = body.error.details[0];
        message = `${message} (${first.field ? `${first.field}: ` : ""}${first.issue})`;
      }
    } catch {
      // Ignore parse error on non-JSON failure responses
    }
    throw new NetRadarApiError(message, response.status, code, false);
  }

  return (await response.json()) as T;
}

function toQuery(params: Record<string, string | number | boolean | undefined | null>): string {
  const search = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== "") {
      search.set(k, String(v));
    }
  }
  const qs = search.toString();
  return qs ? `?${qs}` : "";
}

export async function fetchHealth(): Promise<HealthResponse> {
  return requestJson<HealthResponse>("/health");
}

export async function fetchAreas(filters?: {
  bbox?: string;
  operator?: Operator | "";
  network_type?: NetworkType | "";
  start_date?: string;
  end_date?: string;
}): Promise<AreaListResponse> {
  const qs = toQuery({
    bbox: filters?.bbox,
    operator: filters?.operator,
    network_type: filters?.network_type,
    start_date: filters?.start_date,
    end_date: filters?.end_date,
  });
  return requestJson<AreaListResponse>(`/areas${qs}`);
}

export async function fetchAreaDetail(areaId: string): Promise<AreaDetailResponse> {
  return requestJson<AreaDetailResponse>(`/areas/${areaId}`);
}

export async function fetchAreaOperators(areaId: string): Promise<AreaOperatorsResponse> {
  return requestJson<AreaOperatorsResponse>(`/areas/${areaId}/operators`);
}

export async function lookupAreaByCoordinate(
  params: {
    lat: number;
    lon: number;
    radius_km?: number;
  },
  signal?: AbortSignal
): Promise<AreaLookupResponse> {
  const qs = toQuery({
    lat: params.lat,
    lon: params.lon,
    radius_km: params.radius_km ?? 15,
  });
  return requestJson<AreaLookupResponse>(`/areas/lookup${qs}`, { signal });
}

export async function searchLocations(
  query: string,
  limit = 12,
  signal?: AbortSignal,
  bias?: { lat: number; lon: number } | null
): Promise<LocationSearchResponse> {
  const qs = toQuery({
    q: query,
    limit,
    lat: bias?.lat,
    lon: bias?.lon,
  });
  return requestJson<LocationSearchResponse>(`/locations/search${qs}`, { signal });
}

export async function fetchNearbyNetworks(params: {
  lat: number;
  lon: number;
  radius_km: number;
  operator?: Operator | "";
}): Promise<NearbyResponse> {
  const qs = toQuery({
    lat: params.lat,
    lon: params.lon,
    radius_km: params.radius_km,
    operator: params.operator,
  });
  return requestJson<NearbyResponse>(`/nearby${qs}`);
}

export async function submitMeasurement(payload: MeasurementCreatePayload): Promise<Measurement> {
  return requestJson<Measurement>("/measurements", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export interface BulkSyncResponse {
  accepted_count: number;
  duplicate_count: number;
  rejected_count: number;
  results: Array<{
    client_measurement_id: string | null;
    status: "accepted" | "duplicate_ignored" | "rejected";
    server_id: string | null;
    error_code: string | null;
    message: string | null;
  }>;
}

export async function syncBulkMeasurements(
  items: MeasurementCreatePayload[]
): Promise<BulkSyncResponse> {
  return requestJson<BulkSyncResponse>("/measurements/bulk", {
    method: "POST",
    body: JSON.stringify({ items }),
  });
}

export async function fetchMeasurements(filters?: {
  operator?: Operator | "";
  network_type?: NetworkType | "";
  test_status?: string;
  limit?: number;
  offset?: number;
}): Promise<MeasurementListResponse> {
  const qs = toQuery({
    operator: filters?.operator,
    network_type: filters?.network_type,
    test_status: filters?.test_status,
    limit: filters?.limit ?? 50,
    offset: filters?.offset ?? 0,
  });
  return requestJson<MeasurementListResponse>(`/measurements${qs}`);
}

export async function fetchReports(filters?: {
  operator?: Operator | "";
  limit?: number;
}): Promise<IssueReportListResponse> {
  const qs = toQuery({
    operator: filters?.operator,
    limit: filters?.limit ?? 50,
  });
  return requestJson<IssueReportListResponse>(`/reports${qs}`);
}

export async function submitIssueReport(payload: {
  operator: Operator;
  latitude: number;
  longitude: number;
  category: IssueCategory;
  description: string;
  place_name?: string;
  consent_granted: boolean;
}): Promise<IssueReport> {
  return requestJson<IssueReport>("/reports", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function fetchAnalyticsHistory(filters?: {
  operator?: Operator | "";
  network_type?: NetworkType | "";
  start_date?: string;
}): Promise<AnalyticsHistoryResponse> {
  const qs = toQuery({
    operator: filters?.operator,
    network_type: filters?.network_type,
    start_date: filters?.start_date,
  });
  return requestJson<AnalyticsHistoryResponse>(`/analytics/history${qs}`);
}
