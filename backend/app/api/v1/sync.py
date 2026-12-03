"""Sync status inspection, historical analytics, and gated predictions endpoints."""

from datetime import datetime
import uuid

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.repositories.report_repo import SyncRepository
from app.schemas.common import NetworkTypeEnum, OperatorEnum
from app.schemas.sync import (
    AnalyticsHistoryResponse,
    PredictionListResponse,
    SyncStatusItem,
    SyncStatusResponse,
)
from app.services.comparison_service import build_analytics_history

router = APIRouter(tags=["sync-analytics-predictions"])


@router.get("/sync/status", response_model=SyncStatusResponse, summary="Inspect client sync status records")
def get_sync_status(
    client_ids: list[uuid.UUID] = Query(default=[]),
    db: Session = Depends(get_db),
) -> SyncStatusResponse:
    rows = SyncRepository.list_by_client_ids(db, client_ids)
    return SyncStatusResponse(
        items=[
            SyncStatusItem(
                client_id=r.client_id,
                record_type=r.record_type,
                status=r.status,
                received_at=r.received_at,
                error_code=r.error_code,
            )
            for r in rows
        ]
    )


@router.get("/analytics/history", response_model=AnalyticsHistoryResponse, summary="Historical analytics")
def get_analytics_history(
    operator: OperatorEnum | None = None,
    network_type: NetworkTypeEnum | None = None,
    area_key: str | None = None,
    start_date: datetime | None = None,
    end_date: datetime | None = None,
    db: Session = Depends(get_db),
) -> AnalyticsHistoryResponse:
    return build_analytics_history(
        db,
        operator=operator.value if operator else None,
        network_type=network_type.value if network_type else None,
        area_key=area_key,
        start_date=start_date,
        end_date=end_date,
    )


@router.get("/predictions", response_model=PredictionListResponse, summary="AI predictions (Phase 10 gated)")
def get_predictions() -> PredictionListResponse:
    return PredictionListResponse(
        model_ready=False,
        message=(
            "AI predictions are disabled until Phase 10 and require sufficient real, representative "
            "measurements and held-out model evaluation."
        ),
        predictions=[],
    )
