"""Repository layer for measurements."""

from datetime import datetime
import uuid

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models.entities import Measurement


class MeasurementRepository:
    """Encapsulates database queries for raw measurements."""

    @staticmethod
    def get_by_client_id(db: Session, client_measurement_id: uuid.UUID) -> Measurement | None:
        stmt = select(Measurement).where(Measurement.client_measurement_id == client_measurement_id)
        return db.scalar(stmt)

    @staticmethod
    def add(db: Session, measurement: Measurement) -> Measurement:
        db.add(measurement)
        db.flush()
        return measurement

    @staticmethod
    def list_filtered(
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
    ) -> tuple[list[Measurement], int]:
        conditions = []
        if not include_synthetic:
            conditions.append(Measurement.source_type != "synthetic_demo")
        if operator:
            conditions.append(Measurement.operator == operator)
        if network_type:
            conditions.append(Measurement.network_type == network_type)
        if test_status:
            conditions.append(Measurement.test_status == test_status)
        if area_key:
            conditions.append(Measurement.area_key == area_key)
        if start_date:
            conditions.append(Measurement.measured_at >= start_date)
        if end_date:
            conditions.append(Measurement.measured_at <= end_date)

        count_stmt = select(func.count(Measurement.id)).where(*conditions)
        total = int(db.scalar(count_stmt) or 0)

        stmt = (
            select(Measurement)
            .where(*conditions)
            .order_by(Measurement.measured_at.desc())
            .limit(limit)
            .offset(offset)
        )
        items = list(db.scalars(stmt).all())
        return items, total

    @staticmethod
    def list_eligible_measurements(
        db: Session,
        *,
        area_keys: list[str] | None = None,
        operator: str | None = None,
        network_type: str | None = None,
        start_date: datetime | None = None,
        end_date: datetime | None = None,
    ) -> list[Measurement]:
        """Return only valid, completed, non-synthetic, non-outlier measurements for aggregation."""
        conditions = [
            Measurement.test_status == "completed",
            Measurement.source_type != "synthetic_demo",
            Measurement.is_outlier_flagged.is_(False),
            Measurement.area_key.is_not(None),
        ]
        if area_keys is not None:
            if not area_keys:
                return []
            conditions.append(Measurement.area_key.in_(area_keys))
        if operator:
            conditions.append(Measurement.operator == operator)
        if network_type:
            conditions.append(Measurement.network_type == network_type)
        if start_date:
            conditions.append(Measurement.measured_at >= start_date)
        if end_date:
            conditions.append(Measurement.measured_at <= end_date)

        stmt = select(Measurement).where(*conditions).order_by(Measurement.measured_at.desc())
        return list(db.scalars(stmt).all())
