"""Schemas for user-submitted network issue reports."""

from datetime import datetime
from enum import StrEnum
import math
import uuid

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.schemas.common import OperatorEnum, UtcDateTime


class IssueCategoryEnum(StrEnum):
    NO_SIGNAL = "no_signal"
    SLOW_SPEED = "slow_speed"
    CALL_DROP = "call_drop"
    HIGH_LATENCY = "high_latency"
    OTHER = "other"


class IssueReportCreate(BaseModel):
    operator: OperatorEnum
    latitude: float = Field(ge=-90.0, le=90.0)
    longitude: float = Field(ge=-180.0, le=180.0)
    category: IssueCategoryEnum
    description: str = Field(min_length=5, max_length=1000)
    place_name: str | None = Field(default=None, max_length=160)
    consent_granted: bool = False

    @field_validator("latitude", "longitude")
    @classmethod
    def check_finite(cls, value: float) -> float:
        if not math.isfinite(value):
            raise ValueError("Coordinate must be finite")
        return value

    @model_validator(mode="after")
    def validate_consent(self) -> "IssueReportCreate":
        if not self.consent_granted:
            raise ValueError("Explicit consent is required to attach approximate location to a report")
        self.description = self.description.strip()
        if len(self.description) < 5:
            raise ValueError("Description must contain at least 5 non-whitespace characters")
        return self


class IssueReportOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    operator: OperatorEnum
    area_key: str | None
    area_name: str | None = None
    approx_latitude: float | None
    approx_longitude: float | None
    category: IssueCategoryEnum
    description: str
    created_at: UtcDateTime
    status: str
    source_badge: str = "user_report"


class IssueReportListResponse(BaseModel):
    items: list[IssueReportOut]
    total: int
    notice: str = "User reports reflect individual submissions and are separate from verified measurements."
