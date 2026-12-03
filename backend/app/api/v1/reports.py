"""User-submitted network issue reports endpoints."""

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.orm import Session

from app.core.config import Settings, get_settings
from app.core.database import get_db
from app.schemas.common import OperatorEnum
from app.schemas.report import IssueReportCreate, IssueReportListResponse, IssueReportOut
from app.services.comparison_service import list_issue_reports, submit_issue_report

router = APIRouter(prefix="/reports", tags=["reports"])


@router.post(
    "",
    response_model=IssueReportOut,
    status_code=status.HTTP_201_CREATED,
    summary="Submit a user network issue report (labelled separately from measurements)",
)
def create_report(
    payload: IssueReportCreate,
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> IssueReportOut:
    return submit_issue_report(db, payload, settings=settings)


@router.get("", response_model=IssueReportListResponse, summary="List user-submitted issue reports")
def get_reports(
    operator: OperatorEnum | None = None,
    area_key: str | None = None,
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
) -> IssueReportListResponse:
    return list_issue_reports(
        db,
        operator=operator.value if operator else None,
        area_key=area_key,
        limit=limit,
        offset=offset,
    )
