"""Nearby stronger network discovery endpoint."""

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.core.config import Settings, get_settings
from app.core.database import get_db
from app.schemas.area import NearbyResponse
from app.schemas.common import OperatorEnum
from app.services.comparison_service import find_nearby_better_networks

router = APIRouter(tags=["nearby"])


@router.get("/nearby", response_model=NearbyResponse, summary="Find nearby areas with stronger measured performance")
def get_nearby_networks(
    lat: float = Query(..., ge=-90.0, le=90.0),
    lon: float = Query(..., ge=-180.0, le=180.0),
    radius_km: float = Query(default=5.0, ge=0.5, le=50.0),
    operator: OperatorEnum | None = None,
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> NearbyResponse:
    return find_nearby_better_networks(
        db,
        lat=lat,
        lon=lon,
        radius_km=radius_km,
        operator=operator.value if operator else None,
        settings=settings,
    )
