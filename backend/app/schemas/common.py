"""Shared enums, pagination metadata, and error envelope schemas."""

from datetime import UTC, datetime
from enum import StrEnum
from typing import Annotated, Any

from pydantic import AfterValidator, BaseModel, Field


def _ensure_utc(value: datetime) -> datetime:
    if value.tzinfo is None:
        return value.replace(tzinfo=UTC)
    return value.astimezone(UTC)


UtcDateTime = Annotated[datetime, AfterValidator(_ensure_utc)]


class OperatorEnum(StrEnum):
    JIO = "JIO"
    AIRTEL = "AIRTEL"
    VI = "VI"
    BSNL = "BSNL"
    OTHER = "OTHER"


PRIMARY_INDIA_OPERATORS: tuple[OperatorEnum, ...] = (
    OperatorEnum.JIO,
    OperatorEnum.AIRTEL,
    OperatorEnum.VI,
    OperatorEnum.BSNL,
)


class NetworkTypeEnum(StrEnum):
    G2 = "2G"
    G3 = "3G"
    G4 = "4G"
    G5 = "5G"
    WIFI = "WIFI"
    UNKNOWN = "UNKNOWN"


class TestStatusEnum(StrEnum):
    COMPLETED = "completed"
    FAILED = "failed"
    INCOMPLETE = "incomplete"
    SIGNAL_ONLY = "signal_only"


class SourceTypeEnum(StrEnum):
    ANDROID_APP = "android_app"
    WEB_APP = "web_app"
    EXTERNAL_VERIFIED = "external_verified"
    SYNTHETIC_DEMO = "synthetic_demo"


class PerformanceCategoryEnum(StrEnum):
    STRONG = "strong"
    MODERATE = "moderate"
    WEAK = "weak"
    INSUFFICIENT_DATA = "insufficient_data"


class ConfidenceCategoryEnum(StrEnum):
    HIGH = "high"
    MEDIUM = "medium"
    LOW = "low"
    INSUFFICIENT = "insufficient"


class ErrorDetail(BaseModel):
    field: str | None = None
    issue: str


class ErrorBody(BaseModel):
    code: str
    message: str
    details: list[ErrorDetail] = Field(default_factory=list)
    request_id: str | None = None


class ErrorEnvelope(BaseModel):
    error: ErrorBody
    extra: dict[str, Any] | None = None


class HealthResponse(BaseModel):
    status: str
    service: str
    version: str
    environment: str
    database_connected: bool
    database_mode: str
    postgis_version: str | None = None
    thresholds: dict[str, float | int]
