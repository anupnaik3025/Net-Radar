"""Repository layer for geographical area cells and cached statistics."""

from datetime import datetime
import uuid

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.spatial import GridCellSpec
from app.models.entities import Area, AreaOperatorStatistic


class AreaRepository:
    """Encapsulates queries for spatial grid cells and derived statistics."""

    @staticmethod
    def get_by_id(db: Session, area_id: uuid.UUID) -> Area | None:
        return db.get(Area, area_id)

    @staticmethod
    def get_by_key(db: Session, area_key: str) -> Area | None:
        return db.scalar(select(Area).where(Area.area_key == area_key))

    @staticmethod
    def get_or_create(db: Session, cell: GridCellSpec, display_name: str | None = None) -> Area:
        existing = AreaRepository.get_by_key(db, cell.area_key)
        if existing is not None:
            return existing

        area = Area(
            area_key=cell.area_key,
            display_name=display_name or f"Grid {cell.centroid_lat:.3f}, {cell.centroid_lon:.3f}",
            grid_precision_m=cell.precision_m,
            min_lat=cell.min_lat,
            min_lon=cell.min_lon,
            max_lat=cell.max_lat,
            max_lon=cell.max_lon,
            centroid_lat=cell.centroid_lat,
            centroid_lon=cell.centroid_lon,
            geometry=cell.wkt_polygon,
        )
        db.add(area)
        db.flush()
        return area

    @staticmethod
    def list_areas(
        db: Session,
        *,
        bbox: tuple[float, float, float, float] | None = None,
        limit: int = 500,
    ) -> list[Area]:
        conditions = []
        if bbox is not None:
            min_lon, min_lat, max_lon, max_lat = bbox
            conditions.extend(
                [
                    Area.max_lon >= min_lon,
                    Area.min_lon <= max_lon,
                    Area.max_lat >= min_lat,
                    Area.min_lat <= max_lat,
                ]
            )
        stmt = select(Area).where(*conditions).order_by(Area.created_at.desc()).limit(limit)
        return list(db.scalars(stmt).all())

    @staticmethod
    def upsert_statistic(
        db: Session,
        *,
        area_id: uuid.UUID,
        operator: str,
        network_scope: str,
        measurement_count: int,
        median_download_mbps: float | None,
        median_upload_mbps: float | None,
        median_ping_ms: float | None,
        median_jitter_ms: float | None,
        performance_category: str,
        confidence_category: str,
        calculated_at: datetime,
        date_window_start: datetime,
        date_window_end: datetime,
    ) -> AreaOperatorStatistic:
        stmt = select(AreaOperatorStatistic).where(
            AreaOperatorStatistic.area_id == area_id,
            AreaOperatorStatistic.operator == operator,
            AreaOperatorStatistic.network_scope == network_scope,
        )
        stat = db.scalar(stmt)
        if stat is None:
            stat = AreaOperatorStatistic(
                area_id=area_id,
                operator=operator,
                network_scope=network_scope,
                measurement_count=measurement_count,
                median_download_mbps=median_download_mbps,
                median_upload_mbps=median_upload_mbps,
                median_ping_ms=median_ping_ms,
                median_jitter_ms=median_jitter_ms,
                performance_category=performance_category,
                confidence_category=confidence_category,
                calculated_at=calculated_at,
                date_window_start=date_window_start,
                date_window_end=date_window_end,
            )
            db.add(stat)
        else:
            stat.measurement_count = measurement_count
            stat.median_download_mbps = median_download_mbps
            stat.median_upload_mbps = median_upload_mbps
            stat.median_ping_ms = median_ping_ms
            stat.median_jitter_ms = median_jitter_ms
            stat.performance_category = performance_category
            stat.confidence_category = confidence_category
            stat.calculated_at = calculated_at
            stat.date_window_start = date_window_start
            stat.date_window_end = date_window_end
        db.flush()
        return stat
