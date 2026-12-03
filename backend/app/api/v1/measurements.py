"""Measurement ingestion, bulk synchronization, and query endpoints."""

from datetime import datetime

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.orm import Session

from app.core.config import Settings, get_settings
from app.core.database import get_db
from app.schemas.common import NetworkTypeEnum, OperatorEnum, TestStatusEnum
from app.schemas.measurement import (
    BulkMeasurementRequest,
    BulkMeasurementResponse,
    MeasurementCreate,
    MeasurementListResponse,
    MeasurementOut,
)
from app.services.measurement_service import (
    ingest_bulk_measurements,
    ingest_measurement,
    query_measurements,
)

router = APIRouter(prefix="/measurements", tags=["measurements"])


@router.post(
    "",
    response_model=MeasurementOut,
    status_code=status.HTTP_201_CREATED,
    summary="Submit a single validated network measurement",
)
def create_measurement(
    payload: MeasurementCreate,
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> MeasurementOut:
    return ingest_measurement(db, payload, settings=settings)


@router.post(
    "/bulk",
    response_model=BulkMeasurementResponse,
    summary="Idempotently synchronize queued offline measurements",
)
def bulk_sync_measurements(
    payload: BulkMeasurementRequest,
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> BulkMeasurementResponse:
    return ingest_bulk_measurements(db, payload, settings=settings)


@router.get(
    "",
    response_model=MeasurementListResponse,
    summary="Retrieve filtered network measurements",
)
def list_measurements(
    operator: OperatorEnum | None = None,
    network_type: NetworkTypeEnum | None = None,
    test_status: TestStatusEnum | None = None,
    area_key: str | None = None,
    start_date: datetime | None = None,
    end_date: datetime | None = None,
    include_synthetic: bool = False,
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
) -> MeasurementListResponse:
    return query_measurements(
        db,
        operator=operator.value if operator else None,
        network_type=network_type.value if network_type else None,
        test_status=test_status.value if test_status else None,
        area_key=area_key,
        start_date=start_date,
        end_date=end_date,
        include_synthetic=include_synthetic,
        limit=limit,
        offset=offset,
    )
