"""Initial NetRadar schema covering users, areas, measurements, aggregates, reports, sync, predictions.

Revision ID: 0001_initial_schema
Revises: None
Create Date: 2026-12-04
"""

from alembic import op
import sqlalchemy as sa

from app.models.base import SpatialGeometry

revision = "0001_initial_schema"
down_revision = None
branch_labels = None
depends_on = None


def upgrade() -> None:
    bind = op.get_bind()
    if bind.dialect.name == "postgresql":
        op.execute("CREATE EXTENSION IF NOT EXISTS postgis")

    op.create_table(
        "users",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("display_name", sa.String(length=80), nullable=True),
        sa.Column("auth_identifier", sa.String(length=255), nullable=True),
        sa.Column("consent_location", sa.Boolean(), nullable=False),
        sa.Column("consent_crowd_upload", sa.Boolean(), nullable=False),
        sa.Column("contribution_paused", sa.Boolean(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("auth_identifier"),
    )

    op.create_table(
        "areas",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("area_key", sa.String(length=64), nullable=False),
        sa.Column("display_name", sa.String(length=160), nullable=True),
        sa.Column("grid_precision_m", sa.Integer(), nullable=False),
        sa.Column("min_lat", sa.Numeric(precision=9, scale=6), nullable=False),
        sa.Column("min_lon", sa.Numeric(precision=9, scale=6), nullable=False),
        sa.Column("max_lat", sa.Numeric(precision=9, scale=6), nullable=False),
        sa.Column("max_lon", sa.Numeric(precision=9, scale=6), nullable=False),
        sa.Column("centroid_lat", sa.Numeric(precision=9, scale=6), nullable=False),
        sa.Column("centroid_lon", sa.Numeric(precision=9, scale=6), nullable=False),
        sa.Column("geometry", SpatialGeometry("POLYGON", srid=4326), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_areas_area_key", "areas", ["area_key"], unique=True)

    op.create_table(
        "measurements",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("client_measurement_id", sa.Uuid(), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=True),
        sa.Column("area_key", sa.String(length=64), nullable=True),
        sa.Column("operator", sa.String(length=16), nullable=False),
        sa.Column("network_type", sa.String(length=16), nullable=False),
        sa.Column("download_mbps", sa.Numeric(precision=10, scale=3), nullable=True),
        sa.Column("upload_mbps", sa.Numeric(precision=10, scale=3), nullable=True),
        sa.Column("ping_ms", sa.Numeric(precision=10, scale=2), nullable=True),
        sa.Column("jitter_ms", sa.Numeric(precision=10, scale=2), nullable=True),
        sa.Column("test_duration_ms", sa.Integer(), nullable=True),
        sa.Column("signal_value", sa.Integer(), nullable=True),
        sa.Column("signal_unit", sa.String(length=16), nullable=True),
        sa.Column("latitude", sa.Numeric(precision=9, scale=6), nullable=True),
        sa.Column("longitude", sa.Numeric(precision=9, scale=6), nullable=True),
        sa.Column("location_point", SpatialGeometry("POINT", srid=4326), nullable=True),
        sa.Column("location_accuracy_m", sa.Numeric(precision=8, scale=2), nullable=True),
        sa.Column("measured_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("received_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("test_server", sa.String(length=255), nullable=True),
        sa.Column("test_status", sa.String(length=24), nullable=False),
        sa.Column("source_type", sa.String(length=24), nullable=False),
        sa.Column("is_outlier_flagged", sa.Boolean(), nullable=False),
        sa.Column("failure_reason", sa.String(length=255), nullable=True),
        sa.Column("device_metadata", sa.JSON(), nullable=True),
        sa.CheckConstraint(
            "operator IN ('JIO', 'AIRTEL', 'VI', 'BSNL', 'OTHER')",
            name="ck_measurements_operator",
        ),
        sa.CheckConstraint(
            "network_type IN ('2G', '3G', '4G', '5G', 'WIFI', 'UNKNOWN')",
            name="ck_measurements_network_type",
        ),
        sa.CheckConstraint(
            "test_status IN ('completed', 'failed', 'incomplete', 'signal_only')",
            name="ck_measurements_test_status",
        ),
        sa.CheckConstraint(
            "source_type IN ('android_app', 'web_app', 'external_verified', 'synthetic_demo')",
            name="ck_measurements_source_type",
        ),
        sa.CheckConstraint("download_mbps IS NULL OR download_mbps >= 0", name="ck_measurements_dl_nonneg"),
        sa.CheckConstraint("upload_mbps IS NULL OR upload_mbps >= 0", name="ck_measurements_ul_nonneg"),
        sa.CheckConstraint("ping_ms IS NULL OR ping_ms >= 0", name="ck_measurements_ping_nonneg"),
        sa.CheckConstraint("jitter_ms IS NULL OR jitter_ms >= 0", name="ck_measurements_jitter_nonneg"),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_measurements_client_measurement_id", "measurements", ["client_measurement_id"], unique=True
    )
    op.create_index("idx_measurements_operator_time", "measurements", ["operator", "measured_at"])
    op.create_index("idx_measurements_status_source", "measurements", ["test_status", "source_type"])
    op.create_index("idx_measurements_area_key", "measurements", ["area_key"])

    op.create_table(
        "area_operator_statistics",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("area_id", sa.Uuid(), nullable=False),
        sa.Column("operator", sa.String(length=16), nullable=False),
        sa.Column("network_scope", sa.String(length=16), nullable=False),
        sa.Column("measurement_count", sa.Integer(), nullable=False),
        sa.Column("median_download_mbps", sa.Numeric(precision=10, scale=3), nullable=True),
        sa.Column("median_upload_mbps", sa.Numeric(precision=10, scale=3), nullable=True),
        sa.Column("median_ping_ms", sa.Numeric(precision=10, scale=2), nullable=True),
        sa.Column("median_jitter_ms", sa.Numeric(precision=10, scale=2), nullable=True),
        sa.Column("performance_category", sa.String(length=24), nullable=False),
        sa.Column("confidence_category", sa.String(length=16), nullable=False),
        sa.Column("aggregation_method", sa.String(length=64), nullable=False),
        sa.Column("calculated_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("date_window_start", sa.DateTime(timezone=True), nullable=False),
        sa.Column("date_window_end", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint("measurement_count >= 0", name="ck_area_stats_count_nonneg"),
        sa.ForeignKeyConstraint(["area_id"], ["areas.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "uq_area_operator_stats_key",
        "area_operator_statistics",
        ["area_id", "operator", "network_scope"],
        unique=True,
    )

    op.create_table(
        "issue_reports",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=True),
        sa.Column("operator", sa.String(length=16), nullable=False),
        sa.Column("area_key", sa.String(length=64), nullable=True),
        sa.Column("approx_latitude", sa.Numeric(precision=9, scale=6), nullable=True),
        sa.Column("approx_longitude", sa.Numeric(precision=9, scale=6), nullable=True),
        sa.Column("approximate_location", SpatialGeometry("POINT", srid=4326), nullable=True),
        sa.Column("category", sa.String(length=32), nullable=False),
        sa.Column("description", sa.Text(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("status", sa.String(length=24), nullable=False),
        sa.CheckConstraint(
            "operator IN ('JIO', 'AIRTEL', 'VI', 'BSNL', 'OTHER')",
            name="ck_issue_reports_operator",
        ),
        sa.CheckConstraint(
            "category IN ('no_signal', 'slow_speed', 'call_drop', 'high_latency', 'other')",
            name="ck_issue_reports_category",
        ),
        sa.CheckConstraint(
            "status IN ('submitted', 'reviewed', 'resolved', 'archived')",
            name="ck_issue_reports_status",
        ),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_issue_reports_area_key", "issue_reports", ["area_key"])

    op.create_table(
        "predictions",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("area_id", sa.Uuid(), nullable=False),
        sa.Column("operator", sa.String(length=16), nullable=False),
        sa.Column("predicted_metric", sa.String(length=32), nullable=False),
        sa.Column("predicted_value", sa.Numeric(precision=10, scale=4), nullable=False),
        sa.Column("model_version", sa.String(length=64), nullable=False),
        sa.Column("generated_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("uncertainty_score", sa.Numeric(precision=6, scale=4), nullable=False),
        sa.Column("confidence_label", sa.String(length=16), nullable=False),
        sa.Column("evaluation_reference", sa.String(length=128), nullable=False),
        sa.ForeignKeyConstraint(["area_id"], ["areas.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )

    op.create_table(
        "sync_records",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("client_id", sa.Uuid(), nullable=False),
        sa.Column("record_type", sa.String(length=24), nullable=False),
        sa.Column("status", sa.String(length=24), nullable=False),
        sa.Column("received_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("error_code", sa.String(length=64), nullable=True),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_sync_records_client_id", "sync_records", ["client_id"])


def downgrade() -> None:
    op.drop_index("ix_sync_records_client_id", table_name="sync_records")
    op.drop_table("sync_records")
    op.drop_table("predictions")
    op.drop_index("ix_issue_reports_area_key", table_name="issue_reports")
    op.drop_table("issue_reports")
    op.drop_index("uq_area_operator_stats_key", table_name="area_operator_statistics")
    op.drop_table("area_operator_statistics")
    op.drop_index("idx_measurements_area_key", table_name="measurements")
    op.drop_index("idx_measurements_status_source", table_name="measurements")
    op.drop_index("idx_measurements_operator_time", table_name="measurements")
    op.drop_index("ix_measurements_client_measurement_id", table_name="measurements")
    op.drop_table("measurements")
    op.drop_index("ix_areas_area_key", table_name="areas")
    op.drop_table("areas")
    op.drop_table("users")
