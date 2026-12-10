"""Schemas for spatial area summaries, operator comparisons, and nearby results."""

from datetime import datetime
import uuid

from pydantic import BaseModel, Field

from app.schemas.common import (
    ConfidenceCategoryEnum,
    OperatorEnum,
    PerformanceCategoryEnum,
    UtcDateTime,
)


class AreaBounds(BaseModel):
    min_lat: float
    min_lon: float
    max_lat: float
    max_lon: float


class AreaSummaryOut(BaseModel):
    area_id: uuid.UUID
    area_key: str
    display_name: str | None = None
    grid_precision_m: int
    centroid_lat: float
    centroid_lon: float
    bounds: AreaBounds
    geojson: dict
    operator_filter: str
    network_scope: str
    measurement_count: int
    median_download_mbps: float | None = None
    median_upload_mbps: float | None = None
    median_ping_ms: float | None = None
    median_jitter_ms: float | None = None
    median_signal_dbm: float | None = None
    signal_quality: str | None = None
    best_operator: OperatorEnum | None = None
    carrier_label: str | None = None
    operators_available: list[str] = Field(default_factory=list)
    performance_category: PerformanceCategoryEnum
    confidence_category: ConfidenceCategoryEnum
    confidence_reasons: list[str] = Field(default_factory=list)
    last_measured_at: UtcDateTime | None = None
    date_window_start: UtcDateTime | None = None
    date_window_end: UtcDateTime | None = None
    source_badge: str = "measured"
    metrics_suppressed_for_low_sample: bool = False
    is_consistently_weak: bool = False


class AreaListResponse(BaseModel):
    items: list[AreaSummaryOut]
    total: int
    min_samples_threshold: int
    weak_samples_threshold: int
    methodology_note: str


class OperatorComparisonEntry(BaseModel):
    operator: OperatorEnum
    status: str  # available | insufficient_data
    measurement_count: int
    median_download_mbps: float | None = None
    median_upload_mbps: float | None = None
    median_ping_ms: float | None = None
    median_jitter_ms: float | None = None
    median_signal_dbm: float | None = None
    signal_quality: str | None = None
    source_badge: str = "measured"
    network_distribution: dict[str, int] = Field(default_factory=dict)
    performance_category: PerformanceCategoryEnum
    confidence_category: ConfidenceCategoryEnum
    last_measured_at: UtcDateTime | None = None
    freshness_label: str


class RegionalCarrierEntry(BaseModel):
    carrier_name: str
    measurement_count: int
    median_download_mbps: float | None = None
    median_upload_mbps: float | None = None
    median_ping_ms: float | None = None
    median_jitter_ms: float | None = None
    median_signal_dbm: float | None = None
    signal_quality: str | None = None
    network_distribution: dict[str, int] = Field(default_factory=dict)
    performance_category: PerformanceCategoryEnum
    source_badge: str = "reference_baseline"


class AreaDetailResponse(BaseModel):
    area: AreaSummaryOut
    operators: list[OperatorComparisonEntry]
    regional_carriers: list[RegionalCarrierEntry] = Field(default_factory=list)
    recent_reports_count: int
    methodology_disclaimer: str


class AreaOperatorsResponse(BaseModel):
    area_id: uuid.UUID
    area_key: str
    display_name: str | None = None
    date_window_start: UtcDateTime | None = None
    date_window_end: UtcDateTime | None = None
    operators: list[OperatorComparisonEntry]
    methodology_disclaimer: str


class NearbyAreaResult(BaseModel):
    area_id: uuid.UUID
    area_key: str
    display_name: str | None = None
    distance_km: float
    centroid_lat: float
    centroid_lon: float
    operator: OperatorEnum
    measurement_count: int
    median_download_mbps: float
    median_upload_mbps: float | None = None
    median_ping_ms: float | None = None
    median_signal_dbm: float | None = None
    signal_quality: str | None = None
    performance_category: PerformanceCategoryEnum
    confidence_category: ConfidenceCategoryEnum
    last_measured_at: UtcDateTime
    source_badge: str = "measured"


class NearbyResponse(BaseModel):
    query_lat: float
    query_lon: float
    radius_km: float
    operator_filter: str | None = None
    insufficient_nearby_data: bool
    message: str
    results: list[NearbyAreaResult]


class LocationSearchItem(BaseModel):
    name: str
    display_name: str
    place_type: str | None = None
    state: str | None = None
    country: str = "India"
    latitude: float
    longitude: float
    source: str = "curated"
    has_coverage_data: bool = False


class LocationSearchResponse(BaseModel):
    query: str
    results: list[LocationSearchItem]


class PlaceDetailsOut(BaseModel):
    title: str
    full_address: str
    place_type: str = "Location"
    road: str | None = None
    locality: str | None = None
    city_or_taluk: str | None = None
    district: str | None = None
    state: str | None = None
    postcode: str | None = None
    country: str | None = None


class AreaLookupResponse(BaseModel):
    query_lat: float
    query_lon: float
    target_area_key: str
    resolved_place_name: str | None = None
    place_details: PlaceDetailsOut | None = None
    exact_match: bool
    area: AreaSummaryOut | None = None
    operators: list[OperatorComparisonEntry] = Field(default_factory=list)
    regional_carriers: list[RegionalCarrierEntry] = Field(default_factory=list)
    best_operator: OperatorEnum | None = None
    nearby_areas: list[NearbyAreaResult] = Field(default_factory=list)
    nearest_global_area: NearbyAreaResult | None = None
    recent_reports_count: int = 0
    recommendation_note: str
