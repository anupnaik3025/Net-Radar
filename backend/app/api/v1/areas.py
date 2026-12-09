"""Spatial area summaries, area details, and operator comparison endpoints."""

from datetime import datetime
import uuid

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.core.config import Settings, get_settings
from app.core.database import get_db
from app.schemas.area import (
    AreaDetailResponse,
    AreaListResponse,
    AreaLookupResponse,
    AreaOperatorsResponse,
)
from app.schemas.common import NetworkTypeEnum, OperatorEnum
from app.services.aggregation_service import get_area_by_id_or_none, list_area_summaries
from app.services.comparison_service import (
    get_area_detail,
    get_area_operators,
    lookup_location_intelligence,
)

router = APIRouter(prefix="/areas", tags=["areas"])


def _parse_bbox(bbox: str | None) -> tuple[float, float, float, float] | None:
    if bbox is None or not bbox.strip():
        return None
    parts = [p.strip() for p in bbox.split(",")]
    if len(parts) != 4:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="bbox must have 4 comma-separated values: min_lon,min_lat,max_lon,max_lat",
        )
    try:
        min_lon, min_lat, max_lon, max_lat = (float(p) for p in parts)
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="bbox coordinates must be numeric",
        ) from exc

    if not (-180.0 <= min_lon < max_lon <= 180.0 and -90.0 <= min_lat < max_lat <= 90.0):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="bbox bounds are invalid or inverted",
        )
    return min_lon, min_lat, max_lon, max_lat


@router.get("", response_model=AreaListResponse, summary="Retrieve aggregated spatial cell summaries")
def list_areas(
    bbox: str | None = Query(default=None, description="min_lon,min_lat,max_lon,max_lat"),
    operator: OperatorEnum | None = None,
    network_type: NetworkTypeEnum | None = None,
    start_date: datetime | None = None,
    end_date: datetime | None = None,
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> AreaListResponse:
    parsed_bbox = _parse_bbox(bbox)
    return list_area_summaries(
        db,
        bbox=parsed_bbox,
        operator=operator.value if operator else None,
        network_type=network_type.value if network_type else None,
        start_date=start_date,
        end_date=end_date,
        settings=settings,
    )


@router.get("/lookup", response_model=AreaLookupResponse, summary="Lookup signal & operator coverage at any coordinate")
def lookup_area_by_coordinate(
    lat: float = Query(..., ge=-90.0, le=90.0),
    lon: float = Query(..., ge=-180.0, le=180.0),
    radius_km: float = Query(default=15.0, gt=0.0, le=100.0),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> AreaLookupResponse:
    return lookup_location_intelligence(
        db,
        lat=lat,
        lon=lon,
        radius_km=radius_km,
        settings=settings,
    )


@router.get("/{area_id}", response_model=AreaDetailResponse, summary="Retrieve detailed area intelligence")
def area_detail(
    area_id: uuid.UUID,
    start_date: datetime | None = None,
    end_date: datetime | None = None,
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> AreaDetailResponse:
    area = get_area_by_id_or_none(db, area_id)
    if area is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Area not found")
    return get_area_detail(db, area, start_date=start_date, end_date=end_date, settings=settings)


@router.get(
    "/{area_id}/operators",
    response_model=AreaOperatorsResponse,
    summary="Compare Jio, Airtel, Vi, and BSNL in the selected area",
)
def area_operator_comparison(
    area_id: uuid.UUID,
    start_date: datetime | None = None,
    end_date: datetime | None = None,
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> AreaOperatorsResponse:
    area = get_area_by_id_or_none(db, area_id)
    if area is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Area not found")
    return get_area_operators(db, area, start_date=start_date, end_date=end_date, settings=settings)
