"""Repository layer for user issue reports and synchronization records."""

import uuid

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models.entities import IssueReport, SyncRecord


class ReportRepository:
    """Encapsulates persistence for user-submitted issue reports."""

    @staticmethod
    def add(db: Session, report: IssueReport) -> IssueReport:
        db.add(report)
        db.flush()
        return report

    @staticmethod
    def count_for_area(db: Session, area_key: str) -> int:
        stmt = select(func.count(IssueReport.id)).where(IssueReport.area_key == area_key)
        return int(db.scalar(stmt) or 0)

    @staticmethod
    def list_filtered(
        db: Session,
        *,
        operator: str | None = None,
        area_key: str | None = None,
        limit: int = 50,
        offset: int = 0,
    ) -> tuple[list[IssueReport], int]:
        conditions = []
        if operator:
            conditions.append(IssueReport.operator == operator)
        if area_key:
            conditions.append(IssueReport.area_key == area_key)

        total = int(db.scalar(select(func.count(IssueReport.id)).where(*conditions)) or 0)
        stmt = (
            select(IssueReport)
            .where(*conditions)
            .order_by(IssueReport.created_at.desc())
            .limit(limit)
            .offset(offset)
        )
        return list(db.scalars(stmt).all()), total


class SyncRepository:
    """Encapsulates persistence for client sync audit records."""

    @staticmethod
    def record(
        db: Session,
        *,
        client_id: uuid.UUID,
        record_type: str,
        status: str,
        error_code: str | None = None,
    ) -> SyncRecord:
        entry = SyncRecord(
            client_id=client_id,
            record_type=record_type,
            status=status,
            error_code=error_code,
        )
        db.add(entry)
        db.flush()
        return entry

    @staticmethod
    def list_by_client_ids(db: Session, client_ids: list[uuid.UUID]) -> list[SyncRecord]:
        if not client_ids:
            return []
        stmt = (
            select(SyncRecord)
            .where(SyncRecord.client_id.in_(client_ids))
            .order_by(SyncRecord.received_at.desc())
        )
        return list(db.scalars(stmt).all())
