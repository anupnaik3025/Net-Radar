"""Spatial area aggregation and statistical summary service."""

from collections import defaultdict
from datetime import UTC, datetime
import statistics
import uuid

from sqlalchemy.orm import Session

from app.core.config import Settings, get_settings
from app.core.spatial import GridCellSpec
from app.models.entities import Area, Measurement
from app.repositories.area_repo import AreaRepository
from app.repositories.measurement_repo import MeasurementRepository
from app.schemas.area import AreaBounds, AreaListResponse, AreaSummaryOut
from app.schemas.common import ConfidenceCategoryEnum, OperatorEnum, PerformanceCategoryEnum
from app.services.classification import (
    classify_performance,
    classify_signal_strength,
    compute_confidence,
)


def _safe_median(values: list[float]) -> float | None:
    if not values:
        return None
    return round(float(statistics.median(values)), 3)


def _normalize_dt(value: datetime) -> datetime:
    if value.tzinfo is None:
        return value.replace(tzinfo=UTC)
    return value.astimezone(UTC)


def resolve_source_badge(measurements: list[Measurement]) -> str:
    """Distinguish live crowd speed tests from baseline reference observations."""
    if not measurements:
        return "measured"
    source_types = {m.source_type for m in measurements}
    if source_types == {"external_verified"}:
        return "reference_baseline"
    if source_types == {"synthetic_demo"}:
        return "synthetic_demo"
    if "external_verified" in source_types and source_types & {"web_app", "android_app"}:
        return "mixed"
    return "measured"


def summarize_area_measurements(
    *,
    area: Area,
    measurements: list[Measurement],
    operator_filter: str,
    network_scope: str,
    settings: Settings,
) -> AreaSummaryOut:
    """Build an evidence-based area summary while enforcing low-sample suppression."""
    count = len(measurements)
    downloads = [float(m.download_mbps) for m in measurements if m.download_mbps is not None]
    uploads = [float(m.upload_mbps) for m in measurements if m.upload_mbps is not None]
    pings = [float(m.ping_ms) for m in measurements if m.ping_ms is not None]
    jitters = [float(m.jitter_ms) for m in measurements if m.jitter_ms is not None]
    signals = [float(m.signal_value) for m in measurements if m.signal_value is not None]

    med_dl = _safe_median(downloads)
    med_ul = _safe_median(uploads)
    med_ping = _safe_median(pings)
    med_jitter = _safe_median(jitters)
    med_signal = _safe_median(signals)
    sig_quality = classify_signal_strength(med_signal)

    perf_cat, is_weak, perf_reason = classify_performance(
        sample_count=count,
        median_download_mbps=med_dl,
        median_ping_ms=med_ping,
        settings=settings,
    )
    conf_cat, conf_reasons = compute_confidence(measurements, settings)
    if perf_reason and perf_reason not in conf_reasons:
        conf_reasons = [perf_reason, *conf_reasons]

    timestamps = [_normalize_dt(m.measured_at) for m in measurements]
    suppressed = count < settings.min_samples_for_area_display
    operators_available = sorted({m.operator for m in measurements})

    by_op: dict[str, list[Measurement]] = defaultdict(list)
    for item in measurements:
        by_op[item.operator].append(item)

    best_operator: OperatorEnum | None = None
    best_score: tuple[float, float] | None = None
    carrier_label: str | None = None
    if not suppressed:
        for op_name, op_items in by_op.items():
            if len(op_items) < settings.min_samples_for_area_display:
                continue
            op_dl = _safe_median([float(m.download_mbps) for m in op_items if m.download_mbps is not None])
            op_ping = _safe_median([float(m.ping_ms) for m in op_items if m.ping_ms is not None])
            if op_dl is None:
                continue
            score = (op_dl, -(op_ping if op_ping is not None else 9999.0))
            if best_score is None or score > best_score:
                best_score = score
                best_operator = OperatorEnum(op_name)

        if best_operator == OperatorEnum.OTHER:
            other_labels: dict[str, list[float]] = defaultdict(list)
            for item in by_op.get("OTHER", []):
                meta = item.device_metadata or {}
                lbl = meta.get("carrier_label")
                if isinstance(lbl, str) and lbl.strip() and item.download_mbps is not None:
                    other_labels[lbl.strip()].append(float(item.download_mbps))
            if other_labels:
                best_lbl = max(
                    other_labels.items(),
                    key=lambda kv: statistics.median(kv[1]),
                )[0]
                carrier_label = best_lbl

    cell_spec = GridCellSpec(
        area_key=area.area_key,
        precision_m=area.grid_precision_m,
        min_lat=float(area.min_lat),
        min_lon=float(area.min_lon),
        max_lat=float(area.max_lat),
        max_lon=float(area.max_lon),
        centroid_lat=float(area.centroid_lat),
        centroid_lon=float(area.centroid_lon),
    )

    return AreaSummaryOut(
        area_id=area.id,
        area_key=area.area_key,
        display_name=area.display_name,
        grid_precision_m=area.grid_precision_m,
        centroid_lat=float(area.centroid_lat),
        centroid_lon=float(area.centroid_lon),
        bounds=AreaBounds(
            min_lat=float(area.min_lat),
            min_lon=float(area.min_lon),
            max_lat=float(area.max_lat),
            max_lon=float(area.max_lon),
        ),
        geojson=cell_spec.geojson_polygon,
        operator_filter=operator_filter,
        network_scope=network_scope,
        measurement_count=count,
        median_download_mbps=None if suppressed else med_dl,
        median_upload_mbps=None if suppressed else med_ul,
        median_ping_ms=None if suppressed else med_ping,
        median_jitter_ms=None if suppressed else med_jitter,
        median_signal_dbm=None if suppressed else med_signal,
        signal_quality=None if suppressed else sig_quality,
        best_operator=best_operator,
        carrier_label=carrier_label,
        operators_available=operators_available,
        performance_category=perf_cat,
        confidence_category=conf_cat if not suppressed else ConfidenceCategoryEnum.INSUFFICIENT,
        confidence_reasons=conf_reasons,
        last_measured_at=max(timestamps) if timestamps else None,
        date_window_start=min(timestamps) if timestamps else None,
        date_window_end=max(timestamps) if timestamps else None,
        source_badge=resolve_source_badge(measurements),
        metrics_suppressed_for_low_sample=suppressed,
        is_consistently_weak=is_weak,
    )


def refresh_area_statistics_cache(db: Session, area: Area, settings: Settings | None = None) -> None:
    """Recompute cached AreaOperatorStatistic records for an area after new ingestion."""
    cfg = settings or get_settings()
    all_eligible = MeasurementRepository.list_eligible_measurements(db, area_keys=[area.area_key])
    if not all_eligible:
        return

    by_operator: dict[str, list[Measurement]] = defaultdict(list)
    for item in all_eligible:
        by_operator[item.operator].append(item)

    now = datetime.now(UTC)
    for operator, items in by_operator.items():
        summary = summarize_area_measurements(
            area=area,
            measurements=items,
            operator_filter=operator,
            network_scope="ALL",
            settings=cfg,
        )
        AreaRepository.upsert_statistic(
            db,
            area_id=area.id,
            operator=operator,
            network_scope="ALL",
            measurement_count=summary.measurement_count,
            median_download_mbps=summary.median_download_mbps,
            median_upload_mbps=summary.median_upload_mbps,
            median_ping_ms=summary.median_ping_ms,
            median_jitter_ms=summary.median_jitter_ms,
            performance_category=summary.performance_category.value,
            confidence_category=summary.confidence_category.value,
            calculated_at=now,
            date_window_start=summary.date_window_start or now,
            date_window_end=summary.date_window_end or now,
        )


def list_area_summaries(
    db: Session,
    *,
    bbox: tuple[float, float, float, float] | None = None,
    operator: str | None = None,
    network_type: str | None = None,
    start_date: datetime | None = None,
    end_date: datetime | None = None,
    settings: Settings | None = None,
) -> AreaListResponse:
    """Aggregate eligible measurements across matching grid cells."""
    cfg = settings or get_settings()
    areas = AreaRepository.list_areas(db, bbox=bbox)
    area_keys = [a.area_key for a in areas]
    eligible = MeasurementRepository.list_eligible_measurements(
        db,
        area_keys=area_keys,
        operator=operator,
        network_type=network_type,
        start_date=start_date,
        end_date=end_date,
    )

    grouped: dict[str, list[Measurement]] = defaultdict(list)
    for item in eligible:
        if item.area_key:
            grouped[item.area_key].append(item)

    summaries: list[AreaSummaryOut] = []
    for area in areas:
        cell_items = grouped.get(area.area_key, [])
        if (operator or network_type or start_date or end_date) and not cell_items:
            continue
        summaries.append(
            summarize_area_measurements(
                area=area,
                measurements=cell_items,
                operator_filter=operator or "ALL",
                network_scope=network_type or "ALL",
                settings=cfg,
            )
        )

    return AreaListResponse(
        items=summaries,
        total=len(summaries),
        min_samples_threshold=cfg.min_samples_for_area_display,
        weak_samples_threshold=cfg.min_samples_for_weak_classification,
        methodology_note=(
            "Grid cells represent aggregated historical observations, not exact carrier coverage boundaries. "
            f"Cells with fewer than {cfg.min_samples_for_area_display} valid measurements suppress speed medians."
        ),
    )


def get_area_by_id_or_none(db: Session, area_id: uuid.UUID) -> Area | None:
    return AreaRepository.get_by_id(db, area_id)
