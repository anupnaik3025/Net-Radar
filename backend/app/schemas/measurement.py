"""Pydantic schemas and domain validation for network measurements."""

from datetime import UTC, datetime, timedelta
import math
from typing import Any
import uuid

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.core.config import get_settings
from app.schemas.common import NetworkTypeEnum, OperatorEnum, SourceTypeEnum, TestStatusEnum, UtcDateTime


def _check_finite(value: float | None, field_name: str) -> float | None:
    if value is not None and not math.isfinite(value):
        raise ValueError(f"{field_name} must be a finite number")
    return value


class MeasurementCreate(BaseModel):
    """Single measurement submission payload with strict validation."""

    client_measurement_id: uuid.UUID = Field(default_factory=uuid.uuid4)
    operator: OperatorEnum
    network_type: NetworkTypeEnum = NetworkTypeEnum.UNKNOWN
    download_mbps: float | None = Field(default=None, ge=0.0)
    upload_mbps: float | None = Field(default=None, ge=0.0)
    ping_ms: float | None = Field(default=None, ge=0.0)
    jitter_ms: float | None = Field(default=None, ge=0.0)
    test_duration_ms: int | None = Field(default=None, ge=0, le=600_000)
    signal_value: int | None = Field(default=None, ge=-160, le=100)
    signal_unit: str | None = Field(default=None, max_length=16)
    latitude: float | None = Field(default=None, ge=-90.0, le=90.0)
    longitude: float | None = Field(default=None, ge=-180.0, le=180.0)
    location_accuracy_m: float | None = Field(default=None, ge=0.0, le=50_000.0)
    measured_at: datetime
    test_server: str | None = Field(default=None, max_length=255)
    test_status: TestStatusEnum = TestStatusEnum.COMPLETED
    source_type: SourceTypeEnum = SourceTypeEnum.WEB_APP
    failure_reason: str | None = Field(default=None, max_length=255)
    consent_granted: bool = False
    device_metadata: dict[str, Any] | None = None

    @field_validator(
        "download_mbps",
        "upload_mbps",
        "ping_ms",
        "jitter_ms",
        "latitude",
        "longitude",
        "location_accuracy_m",
    )
    @classmethod
    def validate_finite_numbers(cls, value: float | None, info: Any) -> float | None:
        return _check_finite(value, str(info.field_name))

    @field_validator("measured_at")
    @classmethod
    def validate_measured_at(cls, value: datetime) -> datetime:
        if value.tzinfo is None:
            value = value.replace(tzinfo=UTC)
        else:
            value = value.astimezone(UTC)

        settings = get_settings()
        max_future = datetime.now(UTC) + timedelta(seconds=settings.max_future_clock_skew_seconds)
        if value > max_future:
            raise ValueError("measured_at cannot be unreasonably in the future")
        if value.year < 2020:
            raise ValueError("measured_at timestamp is implausibly old")
        return value

    @model_validator(mode="after")
    def validate_semantics_and_bounds(self) -> "MeasurementCreate":
        settings = get_settings()
        if not self.consent_granted:
            raise ValueError("Explicit user consent (consent_granted=true) is required to submit measurements")

        if (self.latitude is None) != (self.longitude is None):
            raise ValueError("latitude and longitude must both be provided together")

        if self.download_mbps is not None and self.download_mbps > settings.max_plausible_download_mbps:
            raise ValueError(
                f"download_mbps exceeds configured maximum plausible bound ({settings.max_plausible_download_mbps})"
            )
        if self.upload_mbps is not None and self.upload_mbps > settings.max_plausible_upload_mbps:
            raise ValueError(
                f"upload_mbps exceeds configured maximum plausible bound ({settings.max_plausible_upload_mbps})"
            )
        if self.ping_ms is not None and self.ping_ms > settings.max_plausible_ping_ms:
            raise ValueError(
                f"ping_ms exceeds configured maximum plausible bound ({settings.max_plausible_ping_ms})"
            )
        if self.jitter_ms is not None and self.jitter_ms > settings.max_plausible_jitter_ms:
            raise ValueError(
                f"jitter_ms exceeds configured maximum plausible bound ({settings.max_plausible_jitter_ms})"
            )

        if self.test_status == TestStatusEnum.COMPLETED:
            if self.download_mbps is None and self.upload_mbps is None and self.ping_ms is None:
                raise ValueError(
                    "Completed test must include at least one of download_mbps, upload_mbps, or ping_ms"
                )
        return self


class MeasurementOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    client_measurement_id: uuid.UUID
    area_key: str | None
    operator: OperatorEnum
    network_type: NetworkTypeEnum
    download_mbps: float | None
    upload_mbps: float | None
    ping_ms: float | None
    jitter_ms: float | None
    test_duration_ms: int | None
    signal_value: int | None
    signal_unit: str | None
    latitude: float | None
    longitude: float | None
    location_accuracy_m: float | None
    measured_at: UtcDateTime
    received_at: UtcDateTime
    test_server: str | None
    test_status: TestStatusEnum
    source_type: SourceTypeEnum
    is_outlier_flagged: bool
    failure_reason: str | None = None
    duplicate_ignored: bool = False


class MeasurementListResponse(BaseModel):
    items: list[MeasurementOut]
    total: int
    limit: int
    offset: int


class BulkMeasurementItemIn(BaseModel):
    """Wrapper allowing per-item resilience inside bulk sync."""

    client_measurement_id: uuid.UUID | None = None
    payload: dict[str, Any]


class BulkMeasurementRequest(BaseModel):
    items: list[dict[str, Any]] = Field(min_length=1, max_length=100)


class BulkSyncItemResult(BaseModel):
    client_measurement_id: uuid.UUID | None = None
    status: str  # accepted | duplicate_ignored | rejected
    server_id: uuid.UUID | None = None
    error_code: str | None = None
    message: str | None = None


class BulkMeasurementResponse(BaseModel):
    accepted_count: int
    duplicate_count: int
    rejected_count: int
    results: list[BulkSyncItemResult]
