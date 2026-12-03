"""Health check endpoint."""

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.core.config import Settings, get_settings
from app.core.database import check_database_health, get_db
from app.schemas.common import HealthResponse

router = APIRouter(tags=["health"])


@router.get("/health", response_model=HealthResponse, summary="Service and database liveness check")
def get_health(
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> HealthResponse:
    db_info = check_database_health(db)
    return HealthResponse(
        status="ok",
        service=settings.app_name,
        version=settings.app_version,
        environment=settings.app_env,
        database_connected=bool(db_info["connected"]),
        database_mode=str(db_info["mode"]),
        postgis_version=db_info["postgis_version"] if isinstance(db_info["postgis_version"], str) else None,
        thresholds={
            "cell_precision_m": settings.aggregation_cell_precision_meters,
            "min_samples_display": settings.min_samples_for_area_display,
            "min_samples_weak": settings.min_samples_for_weak_classification,
            "strong_download_mbps": settings.strong_download_mbps,
            "weak_download_mbps": settings.weak_download_mbps,
        },
    )
