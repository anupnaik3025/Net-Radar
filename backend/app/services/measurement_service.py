"""Measurement ingestion, idempotent sync, and query service."""

from datetime import UTC, datetime
import logging

from pydantic import ValidationError
from sqlalchemy.orm import Session

from app.core.config import Settings, get_settings
from app.core.spatial import point_wkt, quantize_to_cell
from app.models.entities import Measurement
from app.repositories.area_repo import AreaRepository
from app.repositories.measurement_repo import MeasurementRepository
from app.repositories.report_repo import SyncRepository
from app.schemas.measurement import (
    BulkMeasurementRequest,
    BulkMeasurementResponse,
    BulkSyncItemResult,
    MeasurementCreate,
    MeasurementListResponse,
    MeasurementOut,
)
from app.services.aggregation_service import refresh_area_statistics_cache
from app.services.classification import is_outlier_measurement

logger = logging.getLogger(__name__)


def _to_measurement_out(row: Measurement, *, duplicate_ignored: bool = False) -> MeasurementOut:
    return MeasurementOut(
        id=row.id,
        client_measurement_id=row.client_measurement_id,
        area_key=row.area_key,
        operator=row.operator,  # type: ignore[arg-type]
        network_type=row.network_type,  # type: ignore[arg-type]
        download_mbps=float(row.download_mbps) if row.download_mbps is not None else None,
        upload_mbps=float(row.upload_mbps) if row.upload_mbps is not None else None,
        ping_ms=float(row.ping_ms) if row.ping_ms is not None else None,
        jitter_ms=float(row.jitter_ms) if row.jitter_ms is not None else None,
        test_duration_ms=row.test_duration_ms,
        signal_value=row.signal_value,
        signal_unit=row.signal_unit,
        latitude=float(row.latitude) if row.latitude is not None else None,
        longitude=float(row.longitude) if row.longitude is not None else None,
        location_accuracy_m=float(row.location_accuracy_m) if row.location_accuracy_m is not None else None,
        measured_at=row.measured_at,
        received_at=row.received_at,
        test_server=row.test_server,
        test_status=row.test_status,  # type: ignore[arg-type]
        source_type=row.source_type,  # type: ignore[arg-type]
        is_outlier_flagged=row.is_outlier_flagged,
        failure_reason=row.failure_reason,
        duplicate_ignored=duplicate_ignored,
    )


def ingest_measurement(
    db: Session,
    payload: MeasurementCreate,
    *,
    settings: Settings | None = None,
) -> MeasurementOut:
    """Validate, deduplicate, store, and trigger area aggregation for one measurement."""
    cfg = settings or get_settings()
    existing = MeasurementRepository.get_by_client_id(db, payload.client_measurement_id)
    if existing is not None:
        SyncRepository.record(
            db,
            client_id=payload.client_measurement_id,
            record_type="measurement",
            status="duplicate_ignored",
        )
        db.commit()
        return _to_measurement_out(existing, duplicate_ignored=True)

    area = None
    area_key: str | None = None
    loc_wkt: str | None = None
    if payload.latitude is not None and payload.longitude is not None:
        cell = quantize_to_cell(
            payload.latitude,
            payload.longitude,
            precision_m=cfg.aggregation_cell_precision_meters,
        )
        area = AreaRepository.get_or_create(db, cell)
        area_key = area.area_key
        loc_wkt = point_wkt(payload.latitude, payload.longitude)

    outlier_flagged = is_outlier_measurement(
        download_mbps=payload.download_mbps,
        upload_mbps=payload.upload_mbps,
        ping_ms=payload.ping_ms,
        settings=cfg,
    )
    if outlier_flagged:
        logger.warning(
            "Flagged outlier measurement client_id=%s dl=%s ul=%s ping=%s",
            payload.client_measurement_id,
            payload.download_mbps,
            payload.upload_mbps,
            payload.ping_ms,
        )

    entity = Measurement(
        client_measurement_id=payload.client_measurement_id,
        area_key=area_key,
        operator=payload.operator.value,
        network_type=payload.network_type.value,
        download_mbps=payload.download_mbps,
        upload_mbps=payload.upload_mbps,
        ping_ms=payload.ping_ms,
        jitter_ms=payload.jitter_ms,
        test_duration_ms=payload.test_duration_ms,
        signal_value=payload.signal_value,
        signal_unit=payload.signal_unit,
        latitude=payload.latitude,
        longitude=payload.longitude,
        location_point=loc_wkt,
        location_accuracy_m=payload.location_accuracy_m,
        measured_at=payload.measured_at,
        received_at=datetime.now(UTC),
        test_server=payload.test_server,
        test_status=payload.test_status.value,
        source_type=payload.source_type.value,
        is_outlier_flagged=outlier_flagged,
        failure_reason=payload.failure_reason,
        device_metadata=payload.device_metadata,
    )
    saved = MeasurementRepository.add(db, entity)
    SyncRepository.record(
        db,
        client_id=payload.client_measurement_id,
        record_type="measurement",
        status="accepted",
    )

    if area is not None and payload.test_status.value == "completed" and not outlier_flagged:
        refresh_area_statistics_cache(db, area, cfg)

    db.commit()
    db.refresh(saved)
    return _to_measurement_out(saved)


def ingest_bulk_measurements(
    db: Session,
    request: BulkMeasurementRequest,
    *,
    settings: Settings | None = None,
) -> BulkMeasurementResponse:
    """Process offline queued measurements item-by-item with idempotent duplicate handling."""
    cfg = settings or get_settings()
    results: list[BulkSyncItemResult] = []
    accepted_count = 0
    duplicate_count = 0
    rejected_count = 0

    for raw_item in request.items:
        raw_client_id = raw_item.get("client_measurement_id")
        try:
            validated = MeasurementCreate.model_validate(raw_item)
        except ValidationError as exc:
            rejected_count += 1
            parsed_id = None
            if raw_client_id:
                try:
                    import uuid

                    parsed_id = uuid.UUID(str(raw_client_id))
                    SyncRepository.record(
                        db,
                        client_id=parsed_id,
                        record_type="measurement",
                        status="rejected",
                        error_code="VALIDATION_ERROR",
                    )
                    db.commit()
                except Exception:
                    db.rollback()
            results.append(
                BulkSyncItemResult(
                    client_measurement_id=parsed_id,
                    status="rejected",
                    error_code="VALIDATION_ERROR",
                    message=exc.errors()[0]["msg"] if exc.errors() else "Invalid measurement payload",
                )
            )
            continue

        saved = ingest_measurement(db, validated, settings=cfg)
        if saved.duplicate_ignored:
            duplicate_count += 1
            results.append(
                BulkSyncItemResult(
                    client_measurement_id=saved.client_measurement_id,
                    status="duplicate_ignored",
                    server_id=saved.id,
                )
            )
        else:
            accepted_count += 1
            results.append(
                BulkSyncItemResult(
                    client_measurement_id=saved.client_measurement_id,
                    status="accepted",
                    server_id=saved.id,
                )
            )

    return BulkMeasurementResponse(
        accepted_count=accepted_count,
        duplicate_count=duplicate_count,
        rejected_count=rejected_count,
        results=results,
    )


def query_measurements(
    db: Session,
    *,
    operator: str | None = None,
    network_type: str | None = None,
    test_status: str | None = None,
    area_key: str | None = None,
    start_date: datetime | None = None,
    end_date: datetime | None = None,
    include_synthetic: bool = False,
    limit: int = 50,
    offset: int = 0,
) -> MeasurementListResponse:
    items, total = MeasurementRepository.list_filtered(
        db,
        operator=operator,
        network_type=network_type,
        test_status=test_status,
        area_key=area_key,
        start_date=start_date,
        end_date=end_date,
        include_synthetic=include_synthetic,
        limit=limit,
        offset=offset,
    )
    return MeasurementListResponse(
        items=[_to_measurement_out(row) for row in items],
        total=total,
        limit=limit,
        offset=offset,
    )
