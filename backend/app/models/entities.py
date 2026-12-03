"""Normalized ORM entities matching NetRadar's database design."""

from datetime import UTC, datetime
import uuid

from sqlalchemy import (
    JSON,
    Boolean,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    Numeric,
    String,
    Text,
    Uuid,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base, SpatialGeometry


def utcnow() -> datetime:
    """Return timezone-aware UTC timestamp."""
    return datetime.now(UTC)


class User(Base):
    """Registered or pseudonymous contributor with explicit consent flags."""

    __tablename__ = "users"

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    display_name: Mapped[str | None] = mapped_column(String(80), nullable=True)
    auth_identifier: Mapped[str | None] = mapped_column(String(255), unique=True, nullable=True)
    consent_location: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    consent_crowd_upload: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    contribution_paused: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utcnow)
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class Area(Base):
    """Approximate geographical grid cell used to aggregate observations safely."""

    __tablename__ = "areas"

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    area_key: Mapped[str] = mapped_column(String(64), unique=True, nullable=False, index=True)
    display_name: Mapped[str | None] = mapped_column(String(160), nullable=True)
    grid_precision_m: Mapped[int] = mapped_column(Integer, nullable=False, default=500)
    min_lat: Mapped[float] = mapped_column(Numeric(9, 6), nullable=False)
    min_lon: Mapped[float] = mapped_column(Numeric(9, 6), nullable=False)
    max_lat: Mapped[float] = mapped_column(Numeric(9, 6), nullable=False)
    max_lon: Mapped[float] = mapped_column(Numeric(9, 6), nullable=False)
    centroid_lat: Mapped[float] = mapped_column(Numeric(9, 6), nullable=False)
    centroid_lon: Mapped[float] = mapped_column(Numeric(9, 6), nullable=False)
    geometry: Mapped[str] = mapped_column(SpatialGeometry("POLYGON", srid=4326), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utcnow)

    operator_stats: Mapped[list["AreaOperatorStatistic"]] = relationship(
        back_populates="area", cascade="all, delete-orphan"
    )


class Measurement(Base):
    """Raw network observation or speed test record (never overwritten by aggregates)."""

    __tablename__ = "measurements"
    __table_args__ = (
        CheckConstraint(
            "operator IN ('JIO', 'AIRTEL', 'VI', 'BSNL', 'OTHER')",
            name="ck_measurements_operator",
        ),
        CheckConstraint(
            "network_type IN ('2G', '3G', '4G', '5G', 'WIFI', 'UNKNOWN')",
            name="ck_measurements_network_type",
        ),
        CheckConstraint(
            "test_status IN ('completed', 'failed', 'incomplete', 'signal_only')",
            name="ck_measurements_test_status",
        ),
        CheckConstraint(
            "source_type IN ('android_app', 'web_app', 'external_verified', 'synthetic_demo')",
            name="ck_measurements_source_type",
        ),
        CheckConstraint("download_mbps IS NULL OR download_mbps >= 0", name="ck_measurements_dl_nonneg"),
        CheckConstraint("upload_mbps IS NULL OR upload_mbps >= 0", name="ck_measurements_ul_nonneg"),
        CheckConstraint("ping_ms IS NULL OR ping_ms >= 0", name="ck_measurements_ping_nonneg"),
        CheckConstraint("jitter_ms IS NULL OR jitter_ms >= 0", name="ck_measurements_jitter_nonneg"),
        Index("idx_measurements_operator_time", "operator", "measured_at"),
        Index("idx_measurements_status_source", "test_status", "source_type"),
        Index("idx_measurements_area_key", "area_key"),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    client_measurement_id: Mapped[uuid.UUID] = mapped_column(Uuid, unique=True, nullable=False, index=True)
    user_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid, ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    area_key: Mapped[str | None] = mapped_column(String(64), nullable=True)
    operator: Mapped[str] = mapped_column(String(16), nullable=False)
    network_type: Mapped[str] = mapped_column(String(16), nullable=False)
    download_mbps: Mapped[float | None] = mapped_column(Numeric(10, 3), nullable=True)
    upload_mbps: Mapped[float | None] = mapped_column(Numeric(10, 3), nullable=True)
    ping_ms: Mapped[float | None] = mapped_column(Numeric(10, 2), nullable=True)
    jitter_ms: Mapped[float | None] = mapped_column(Numeric(10, 2), nullable=True)
    test_duration_ms: Mapped[int | None] = mapped_column(Integer, nullable=True)
    signal_value: Mapped[int | None] = mapped_column(Integer, nullable=True)
    signal_unit: Mapped[str | None] = mapped_column(String(16), nullable=True)
    latitude: Mapped[float | None] = mapped_column(Numeric(9, 6), nullable=True)
    longitude: Mapped[float | None] = mapped_column(Numeric(9, 6), nullable=True)
    location_point: Mapped[str | None] = mapped_column(
        SpatialGeometry("POINT", srid=4326), nullable=True
    )
    location_accuracy_m: Mapped[float | None] = mapped_column(Numeric(8, 2), nullable=True)
    measured_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    received_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utcnow)
    test_server: Mapped[str | None] = mapped_column(String(255), nullable=True)
    test_status: Mapped[str] = mapped_column(String(24), nullable=False)
    source_type: Mapped[str] = mapped_column(String(24), nullable=False)
    is_outlier_flagged: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    failure_reason: Mapped[str | None] = mapped_column(String(255), nullable=True)
    device_metadata: Mapped[dict | None] = mapped_column(JSON, nullable=True)


class AreaOperatorStatistic(Base):
    """Derived aggregate metrics per area cell, operator, and network generation."""

    __tablename__ = "area_operator_statistics"
    __table_args__ = (
        CheckConstraint("measurement_count >= 0", name="ck_area_stats_count_nonneg"),
        Index(
            "uq_area_operator_stats_key",
            "area_id",
            "operator",
            "network_scope",
            unique=True,
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    area_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("areas.id", ondelete="CASCADE"), nullable=False
    )
    operator: Mapped[str] = mapped_column(String(16), nullable=False)
    network_scope: Mapped[str] = mapped_column(String(16), nullable=False, default="ALL")
    measurement_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    median_download_mbps: Mapped[float | None] = mapped_column(Numeric(10, 3), nullable=True)
    median_upload_mbps: Mapped[float | None] = mapped_column(Numeric(10, 3), nullable=True)
    median_ping_ms: Mapped[float | None] = mapped_column(Numeric(10, 2), nullable=True)
    median_jitter_ms: Mapped[float | None] = mapped_column(Numeric(10, 2), nullable=True)
    performance_category: Mapped[str] = mapped_column(String(24), nullable=False)
    confidence_category: Mapped[str] = mapped_column(String(16), nullable=False)
    aggregation_method: Mapped[str] = mapped_column(
        String(64), nullable=False, default="median_iqr_v1"
    )
    calculated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utcnow)
    date_window_start: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    date_window_end: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)

    area: Mapped[Area] = relationship(back_populates="operator_stats")


class IssueReport(Base):
    """User-submitted connectivity issue report, strictly separate from verified measurements."""

    __tablename__ = "issue_reports"
    __table_args__ = (
        CheckConstraint(
            "operator IN ('JIO', 'AIRTEL', 'VI', 'BSNL', 'OTHER')",
            name="ck_issue_reports_operator",
        ),
        CheckConstraint(
            "category IN ('no_signal', 'slow_speed', 'call_drop', 'high_latency', 'other')",
            name="ck_issue_reports_category",
        ),
        CheckConstraint(
            "status IN ('submitted', 'reviewed', 'resolved', 'archived')",
            name="ck_issue_reports_status",
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid, ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    operator: Mapped[str] = mapped_column(String(16), nullable=False)
    area_key: Mapped[str | None] = mapped_column(String(64), nullable=True, index=True)
    approx_latitude: Mapped[float | None] = mapped_column(Numeric(9, 6), nullable=True)
    approx_longitude: Mapped[float | None] = mapped_column(Numeric(9, 6), nullable=True)
    approximate_location: Mapped[str | None] = mapped_column(
        SpatialGeometry("POINT", srid=4326), nullable=True
    )
    category: Mapped[str] = mapped_column(String(32), nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utcnow)
    status: Mapped[str] = mapped_column(String(24), nullable=False, default="submitted")


class Prediction(Base):
    """Phase 10 ML prediction table (empty until sufficient real data is collected)."""

    __tablename__ = "predictions"

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    area_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("areas.id", ondelete="CASCADE"), nullable=False
    )
    operator: Mapped[str] = mapped_column(String(16), nullable=False)
    predicted_metric: Mapped[str] = mapped_column(String(32), nullable=False)
    predicted_value: Mapped[float] = mapped_column(Numeric(10, 4), nullable=False)
    model_version: Mapped[str] = mapped_column(String(64), nullable=False)
    generated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utcnow)
    uncertainty_score: Mapped[float] = mapped_column(Numeric(6, 4), nullable=False)
    confidence_label: Mapped[str] = mapped_column(String(16), nullable=False)
    evaluation_reference: Mapped[str] = mapped_column(String(128), nullable=False)


class SyncRecord(Base):
    """Server-side tracking of client synchronization outcomes."""

    __tablename__ = "sync_records"

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    client_id: Mapped[uuid.UUID] = mapped_column(Uuid, nullable=False, index=True)
    record_type: Mapped[str] = mapped_column(String(24), nullable=False, default="measurement")
    status: Mapped[str] = mapped_column(String(24), nullable=False)
    received_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utcnow)
    error_code: Mapped[str | None] = mapped_column(String(64), nullable=True)
