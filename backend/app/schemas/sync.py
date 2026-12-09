"""Schemas for sync status inspection, analytics history, speed test, and predictions."""

from datetime import datetime
import uuid

from pydantic import BaseModel

from app.schemas.common import UtcDateTime


class SyncStatusItem(BaseModel):
    client_id: uuid.UUID
    record_type: str
    status: str
    received_at: UtcDateTime
    error_code: str | None = None


class SyncStatusResponse(BaseModel):
    items: list[SyncStatusItem]


class HistoryBucket(BaseModel):
    bucket_date: str
    operator: str
    sample_count: int
    median_download_mbps: float | None
    median_upload_mbps: float | None
    median_ping_ms: float | None
    median_jitter_ms: float | None


class AnalyticsHistoryResponse(BaseModel):
    date_window_start: UtcDateTime | None
    date_window_end: UtcDateTime | None
    total_valid_measurements: int
    operator_counts: dict[str, int]
    network_type_distribution: dict[str, int]
    series: list[HistoryBucket]
    methodology_note: str


class SpeedtestPingResponse(BaseModel):
    server_id: str
    server_timestamp_utc: datetime
    ok: bool = True


class SpeedtestUploadResponse(BaseModel):
    received_bytes: int
    server_timestamp_utc: datetime


class PredictionListResponse(BaseModel):
    model_ready: bool
    message: str
    predictions: list[dict]
