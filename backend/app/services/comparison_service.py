"""Operator comparison, area details, nearby search, reports, and analytics services."""

from collections import Counter, defaultdict
from datetime import datetime
import statistics

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import Settings, get_settings
from app.core.spatial import haversine_km, point_wkt, quantize_to_cell
from app.models.entities import Area, IssueReport, Measurement
from app.repositories.area_repo import AreaRepository
from app.repositories.measurement_repo import MeasurementRepository
from app.repositories.report_repo import ReportRepository
from app.schemas.area import (
    AreaDetailResponse,
    AreaLookupResponse,
    AreaOperatorsResponse,
    NearbyAreaResult,
    NearbyResponse,
    OperatorComparisonEntry,
    RegionalCarrierEntry,
)
from app.schemas.common import (
    PRIMARY_INDIA_OPERATORS,
    ConfidenceCategoryEnum,
    OperatorEnum,
    PerformanceCategoryEnum,
)
from app.schemas.report import IssueReportCreate, IssueReportListResponse, IssueReportOut
from app.schemas.sync import AnalyticsHistoryResponse, HistoryBucket
from app.services.aggregation_service import resolve_source_badge, summarize_area_measurements
from app.services.classification import (
    classify_performance,
    classify_signal_strength,
    compute_confidence,
    format_freshness_label,
)
from app.services.geocoding_service import reverse_geocode_details, reverse_geocode_place


def _median_or_none(values: list[float]) -> float | None:
    if not values:
        return None
    return round(float(statistics.median(values)), 3)


def build_operator_comparisons(
    measurements: list[Measurement],
    settings: Settings,
) -> list[OperatorComparisonEntry]:
    """Compare Jio, Airtel, Vi, and BSNL strictly from eligible observations."""
    by_op: dict[str, list[Measurement]] = defaultdict(list)
    for item in measurements:
        by_op[item.operator].append(item)

    entries: list[OperatorComparisonEntry] = []
    for op in PRIMARY_INDIA_OPERATORS:
        op_items = by_op.get(op.value, [])
        count = len(op_items)
        net_dist = dict(Counter(item.network_type for item in op_items))

        if count < settings.min_samples_for_area_display:
            entries.append(
                OperatorComparisonEntry(
                    operator=op,
                    status="insufficient_data",
                    measurement_count=count,
                    source_badge=resolve_source_badge(op_items),
                    network_distribution=net_dist,
                    performance_category=PerformanceCategoryEnum.INSUFFICIENT_DATA,
                    confidence_category=ConfidenceCategoryEnum.INSUFFICIENT,
                    last_measured_at=max((m.measured_at for m in op_items), default=None),
                    freshness_label=format_freshness_label(
                        max((m.measured_at for m in op_items), default=None)
                    ),
                )
            )
            continue

        med_dl = _median_or_none([float(m.download_mbps) for m in op_items if m.download_mbps is not None])
        med_ul = _median_or_none([float(m.upload_mbps) for m in op_items if m.upload_mbps is not None])
        med_ping = _median_or_none([float(m.ping_ms) for m in op_items if m.ping_ms is not None])
        med_jitter = _median_or_none([float(m.jitter_ms) for m in op_items if m.jitter_ms is not None])
        med_signal = _median_or_none([float(m.signal_value) for m in op_items if m.signal_value is not None])

        perf_cat, _, _ = classify_performance(
            sample_count=count,
            median_download_mbps=med_dl,
            median_ping_ms=med_ping,
            settings=settings,
        )
        conf_cat, _ = compute_confidence(op_items, settings)
        last_ts = max(m.measured_at for m in op_items)

        entries.append(
            OperatorComparisonEntry(
                operator=op,
                status="available",
                measurement_count=count,
                median_download_mbps=med_dl,
                median_upload_mbps=med_ul,
                median_ping_ms=med_ping,
                median_jitter_ms=med_jitter,
                median_signal_dbm=med_signal,
                signal_quality=classify_signal_strength(med_signal),
                source_badge=resolve_source_badge(op_items),
                network_distribution=net_dist,
                performance_category=perf_cat,
                confidence_category=conf_cat,
                last_measured_at=last_ts,
                freshness_label=format_freshness_label(last_ts),
            )
        )
    return entries


def build_regional_carriers(
    measurements: list[Measurement],
    settings: Settings,
) -> list[RegionalCarrierEntry]:
    """Summarize non-India regional carriers grouped by carrier_label metadata."""
    by_carrier: dict[str, list[Measurement]] = defaultdict(list)
    for item in measurements:
        if item.operator != OperatorEnum.OTHER.value:
            continue
        meta = item.device_metadata or {}
        raw_name = meta.get("carrier_label")
        carrier_name = str(raw_name).strip() if isinstance(raw_name, str) and raw_name.strip() else "Regional Carrier"
        by_carrier[carrier_name].append(item)

    entries: list[RegionalCarrierEntry] = []
    for carrier_name, items in by_carrier.items():
        if len(items) < settings.min_samples_for_area_display:
            continue
        med_dl = _median_or_none([float(m.download_mbps) for m in items if m.download_mbps is not None])
        med_ul = _median_or_none([float(m.upload_mbps) for m in items if m.upload_mbps is not None])
        med_ping = _median_or_none([float(m.ping_ms) for m in items if m.ping_ms is not None])
        med_jitter = _median_or_none([float(m.jitter_ms) for m in items if m.jitter_ms is not None])
        med_signal = _median_or_none([float(m.signal_value) for m in items if m.signal_value is not None])
        perf_cat, _, _ = classify_performance(
            sample_count=len(items),
            median_download_mbps=med_dl,
            median_ping_ms=med_ping,
            settings=settings,
        )
        entries.append(
            RegionalCarrierEntry(
                carrier_name=carrier_name,
                measurement_count=len(items),
                median_download_mbps=med_dl,
                median_upload_mbps=med_ul,
                median_ping_ms=med_ping,
                median_jitter_ms=med_jitter,
                median_signal_dbm=med_signal,
                signal_quality=classify_signal_strength(med_signal),
                network_distribution=dict(Counter(m.network_type for m in items)),
                performance_category=perf_cat,
                source_badge=resolve_source_badge(items),
            )
        )

    entries.sort(key=lambda e: -(e.median_download_mbps or 0.0))
    return entries


def get_area_detail(
    db: Session,
    area: Area,
    *,
    start_date: datetime | None = None,
    end_date: datetime | None = None,
    settings: Settings | None = None,
) -> AreaDetailResponse:
    cfg = settings or get_settings()
    eligible = MeasurementRepository.list_eligible_measurements(
        db,
        area_keys=[area.area_key],
        start_date=start_date,
        end_date=end_date,
    )
    summary = summarize_area_measurements(
        area=area,
        measurements=eligible,
        operator_filter="ALL",
        network_scope="ALL",
        settings=cfg,
    )
    comparisons = build_operator_comparisons(eligible, cfg)
    regional = build_regional_carriers(eligible, cfg)
    reports_count = ReportRepository.count_for_area(db, area.area_key)
    return AreaDetailResponse(
        area=summary,
        operators=comparisons,
        regional_carriers=regional,
        recent_reports_count=reports_count,
        methodology_disclaimer=(
            "Comparisons use median values across voluntary measurements in this spatial cell. "
            "Operators without enough valid samples show 'Insufficient data' rather than assumed poor performance."
        ),
    )


def get_area_operators(
    db: Session,
    area: Area,
    *,
    start_date: datetime | None = None,
    end_date: datetime | None = None,
    settings: Settings | None = None,
) -> AreaOperatorsResponse:
    cfg = settings or get_settings()
    eligible = MeasurementRepository.list_eligible_measurements(
        db,
        area_keys=[area.area_key],
        start_date=start_date,
        end_date=end_date,
    )
    comparisons = build_operator_comparisons(eligible, cfg)
    timestamps = [m.measured_at for m in eligible]
    return AreaOperatorsResponse(
        area_id=area.id,
        area_key=area.area_key,
        display_name=area.display_name,
        date_window_start=min(timestamps) if timestamps else start_date,
        date_window_end=max(timestamps) if timestamps else end_date,
        operators=comparisons,
        methodology_disclaimer=(
            "A single device measures only its active SIM network; multi-operator comparisons combine "
            "crowd observations from devices using Jio, Airtel, Vi, and BSNL."
        ),
    )


def find_nearby_better_networks(
    db: Session,
    *,
    lat: float,
    lon: float,
    radius_km: float,
    operator: str | None = None,
    settings: Settings | None = None,
) -> NearbyResponse:
    """Find nearby measured areas with sufficient valid samples, ranked by median download & proximity."""
    cfg = settings or get_settings()
    areas = AreaRepository.list_areas(db, limit=1000)
    candidate_areas: list[tuple[Area, float]] = []
    for area in areas:
        dist = haversine_km(lat, lon, float(area.centroid_lat), float(area.centroid_lon))
        if dist <= radius_km:
            candidate_areas.append((area, dist))

    if not candidate_areas:
        return NearbyResponse(
            query_lat=lat,
            query_lon=lon,
            radius_km=radius_km,
            operator_filter=operator,
            insufficient_nearby_data=True,
            message=f"No measured grid cells found within {radius_km:.1f} km.",
            results=[],
        )

    area_map = {area.area_key: (area, dist) for area, dist in candidate_areas}
    eligible = MeasurementRepository.list_eligible_measurements(
        db,
        area_keys=list(area_map.keys()),
        operator=operator,
    )

    by_area_op: dict[tuple[str, str], list[Measurement]] = defaultdict(list)
    for m in eligible:
        if m.area_key:
            by_area_op[(m.area_key, m.operator)].append(m)

    results: list[NearbyAreaResult] = []
    for (area_key, op_name), items in by_area_op.items():
        if len(items) < cfg.min_samples_for_area_display:
            continue
        med_dl = _median_or_none([float(m.download_mbps) for m in items if m.download_mbps is not None])
        if med_dl is None:
            continue
        med_ul = _median_or_none([float(m.upload_mbps) for m in items if m.upload_mbps is not None])
        med_ping = _median_or_none([float(m.ping_ms) for m in items if m.ping_ms is not None])
        med_signal = _median_or_none([float(m.signal_value) for m in items if m.signal_value is not None])

        perf_cat, _, _ = classify_performance(
            sample_count=len(items),
            median_download_mbps=med_dl,
            median_ping_ms=med_ping,
            settings=cfg,
        )
        conf_cat, _ = compute_confidence(items, cfg)
        area, dist = area_map[area_key]
        results.append(
            NearbyAreaResult(
                area_id=area.id,
                area_key=area.area_key,
                display_name=area.display_name,
                distance_km=round(dist, 2),
                centroid_lat=float(area.centroid_lat),
                centroid_lon=float(area.centroid_lon),
                operator=OperatorEnum(op_name),
                measurement_count=len(items),
                median_download_mbps=med_dl,
                median_upload_mbps=med_ul,
                median_ping_ms=med_ping,
                median_signal_dbm=med_signal,
                signal_quality=classify_signal_strength(med_signal),
                performance_category=perf_cat,
                confidence_category=conf_cat,
                last_measured_at=max(m.measured_at for m in items),
                source_badge=resolve_source_badge(items),
            )
        )

    results.sort(key=lambda r: (-r.median_download_mbps, r.distance_km))
    insufficient = len(results) == 0
    return NearbyResponse(
        query_lat=lat,
        query_lon=lon,
        radius_km=radius_km,
        operator_filter=operator,
        insufficient_nearby_data=insufficient,
        message=(
            f"Found {len(results)} operator-area option(s) within {radius_km:.1f} km."
            if not insufficient
            else f"Insufficient measured observations within {radius_km:.1f} km to recommend a network."
        ),
        results=results,
    )


def submit_issue_report(
    db: Session,
    payload: IssueReportCreate,
    settings: Settings | None = None,
) -> IssueReportOut:
    """Persist user issue report snapped to approximate cell centroid for privacy."""
    cfg = settings or get_settings()
    cell = quantize_to_cell(
        payload.latitude,
        payload.longitude,
        precision_m=cfg.aggregation_cell_precision_meters,
    )
    resolved_name = (payload.place_name or "").strip() or (
        reverse_geocode_place(payload.latitude, payload.longitude) if cfg.app_env != "test" else None
    )
    area = AreaRepository.get_or_create(db, cell, display_name=resolved_name)
    if resolved_name and area.display_name and area.display_name.startswith("Grid "):
        area.display_name = resolved_name
    report = IssueReport(
        operator=payload.operator.value,
        area_key=cell.area_key,
        approx_latitude=cell.centroid_lat,
        approx_longitude=cell.centroid_lon,
        approximate_location=point_wkt(cell.centroid_lat, cell.centroid_lon),
        category=payload.category.value,
        description=payload.description,
    )
    saved = ReportRepository.add(db, report)
    db.commit()
    db.refresh(saved)
    return IssueReportOut(
        id=saved.id,
        operator=OperatorEnum(saved.operator),
        area_key=saved.area_key,
        area_name=area.display_name,
        approx_latitude=float(saved.approx_latitude) if saved.approx_latitude is not None else None,
        approx_longitude=float(saved.approx_longitude) if saved.approx_longitude is not None else None,
        category=saved.category,  # type: ignore[arg-type]
        description=saved.description,
        created_at=saved.created_at,
        status=saved.status,
    )


def list_issue_reports(
    db: Session,
    *,
    operator: str | None = None,
    area_key: str | None = None,
    limit: int = 50,
    offset: int = 0,
) -> IssueReportListResponse:
    items, total = ReportRepository.list_filtered(
        db,
        operator=operator,
        area_key=area_key,
        limit=limit,
        offset=offset,
    )
    area_keys = {row.area_key for row in items if row.area_key}
    area_names = (
        {
            area.area_key: area.display_name
            for area in db.scalars(select(Area).where(Area.area_key.in_(area_keys))).all()
        }
        if area_keys
        else {}
    )
    return IssueReportListResponse(
        items=[
            IssueReportOut(
                id=row.id,
                operator=OperatorEnum(row.operator),
                area_key=row.area_key,
                area_name=area_names.get(row.area_key) if row.area_key else None,
                approx_latitude=float(row.approx_latitude) if row.approx_latitude is not None else None,
                approx_longitude=float(row.approx_longitude) if row.approx_longitude is not None else None,
                category=row.category,  # type: ignore[arg-type]
                description=row.description,
                created_at=row.created_at,
                status=row.status,
            )
            for row in items
        ],
        total=total,
    )


def build_analytics_history(
    db: Session,
    *,
    operator: str | None = None,
    network_type: str | None = None,
    area_key: str | None = None,
    start_date: datetime | None = None,
    end_date: datetime | None = None,
) -> AnalyticsHistoryResponse:
    """Summarize historical daily medians from eligible real measurements."""
    eligible = MeasurementRepository.list_eligible_measurements(
        db,
        area_keys=[area_key] if area_key else None,
        operator=operator,
        network_type=network_type,
        start_date=start_date,
        end_date=end_date,
    )
    if not eligible:
        return AnalyticsHistoryResponse(
            date_window_start=start_date,
            date_window_end=end_date,
            total_valid_measurements=0,
            operator_counts={},
            network_type_distribution={},
            series=[],
            methodology_note="No eligible completed measurements match the selected filters.",
        )

    op_counts = dict(Counter(m.operator for m in eligible))
    net_dist = dict(Counter(m.network_type for m in eligible))
    grouped: dict[tuple[str, str], list[Measurement]] = defaultdict(list)
    for m in eligible:
        day_str = m.measured_at.date().isoformat()
        grouped[(day_str, m.operator)].append(m)

    series: list[HistoryBucket] = []
    for (day_str, op_name), items in sorted(grouped.items()):
        series.append(
            HistoryBucket(
                bucket_date=day_str,
                operator=op_name,
                sample_count=len(items),
                median_download_mbps=_median_or_none(
                    [float(m.download_mbps) for m in items if m.download_mbps is not None]
                ),
                median_upload_mbps=_median_or_none(
                    [float(m.upload_mbps) for m in items if m.upload_mbps is not None]
                ),
                median_ping_ms=_median_or_none(
                    [float(m.ping_ms) for m in items if m.ping_ms is not None]
                ),
                median_jitter_ms=_median_or_none(
                    [float(m.jitter_ms) for m in items if m.jitter_ms is not None]
                ),
            )
        )

    timestamps = [m.measured_at for m in eligible]
    return AnalyticsHistoryResponse(
        date_window_start=min(timestamps),
        date_window_end=max(timestamps),
        total_valid_measurements=len(eligible),
        operator_counts=op_counts,
        network_type_distribution=net_dist,
        series=series,
        methodology_note="Daily medians computed from completed, non-outlier, non-synthetic measurements.",
    )


def _find_closest_global_hub(
    db: Session,
    *,
    lat: float,
    lon: float,
    cfg: Settings,
) -> NearbyAreaResult | None:
    """Return the nearest measured area worldwide when a spot has no nearby results within radius."""
    areas = AreaRepository.list_areas(db, limit=500)
    if not areas:
        return None
    ranked = sorted(
        (
            (area, haversine_km(lat, lon, float(area.centroid_lat), float(area.centroid_lon)))
            for area in areas
        ),
        key=lambda item: item[1],
    )
    for area, dist in ranked[:10]:
        eligible = MeasurementRepository.list_eligible_measurements(db, area_keys=[area.area_key])
        if len(eligible) < cfg.min_samples_for_area_display:
            continue
        summary = summarize_area_measurements(
            area=area,
            measurements=eligible,
            operator_filter="ALL",
            network_scope="ALL",
            settings=cfg,
        )
        if summary.median_download_mbps is None:
            continue
        return NearbyAreaResult(
            area_id=area.id,
            area_key=area.area_key,
            display_name=area.display_name,
            distance_km=round(dist, 1),
            centroid_lat=float(area.centroid_lat),
            centroid_lon=float(area.centroid_lon),
            operator=summary.best_operator or OperatorEnum.OTHER,
            measurement_count=summary.measurement_count,
            median_download_mbps=summary.median_download_mbps,
            median_upload_mbps=summary.median_upload_mbps,
            median_ping_ms=summary.median_ping_ms,
            median_signal_dbm=summary.median_signal_dbm,
            signal_quality=summary.signal_quality,
            performance_category=summary.performance_category,
            confidence_category=summary.confidence_category,
            last_measured_at=summary.last_measured_at or eligible[0].measured_at,
            source_badge=summary.source_badge,
        )
    return None


def lookup_location_intelligence(
    db: Session,
    *,
    lat: float,
    lon: float,
    radius_km: float = 15.0,
    settings: Settings | None = None,
) -> AreaLookupResponse:
    """Resolve signal & operator intelligence for any chosen map coordinate."""
    cfg = settings or get_settings()
    cell = quantize_to_cell(lat, lon, cfg.aggregation_cell_precision_meters)
    area = AreaRepository.get_by_key(db, cell.area_key)
    nearby = find_nearby_better_networks(db, lat=lat, lon=lon, radius_km=radius_km, settings=cfg)

    if area is not None:
        detail = get_area_detail(db, area, settings=cfg)
        if detail.area.measurement_count > 0:
            available_ops = [
                op
                for op in detail.operators
                if op.status == "available" and op.median_download_mbps is not None
            ]
            available_ops.sort(
                key=lambda op: (
                    -(op.median_download_mbps or 0.0),
                    op.median_ping_ms if op.median_ping_ms is not None else 9999.0,
                )
            )
            best_op = available_ops[0].operator if available_ops else detail.area.best_operator
            if available_ops and best_op is not None:
                note = (
                    f"Best observed operator in {area.display_name or cell.area_key}: {best_op.value} "
                    f"({available_ops[0].median_download_mbps:.1f} Mbps median)."
                )
            elif detail.regional_carriers and detail.regional_carriers[0].median_download_mbps is not None:
                top_carrier = detail.regional_carriers[0]
                note = (
                    f"Fastest local carrier in {area.display_name or cell.area_key}: "
                    f"{top_carrier.carrier_name} ({top_carrier.median_download_mbps:.1f} Mbps median)."
                )
            else:
                note = "Measurements exist in this grid cell, but individual operators still need more samples."
            exact_place = reverse_geocode_details(lat, lon) if cfg.app_env != "test" else None
            return AreaLookupResponse(
                query_lat=lat,
                query_lon=lon,
                target_area_key=cell.area_key,
                resolved_place_name=(
                    exact_place.full_address if exact_place is not None else area.display_name
                ),
                place_details=exact_place,
                exact_match=True,
                area=detail.area,
                operators=detail.operators,
                regional_carriers=detail.regional_carriers,
                best_operator=best_op,
                nearby_areas=nearby.results[:12],
                nearest_global_area=None,
                recent_reports_count=detail.recent_reports_count,
                recommendation_note=note,
            )

    empty_ops = build_operator_comparisons([], cfg)
    nearest_global = None if nearby.results else _find_closest_global_hub(db, lat=lat, lon=lon, cfg=cfg)
    place_details = reverse_geocode_details(lat, lon) if cfg.app_env != "test" else None
    place_label = place_details.full_address if place_details is not None else None
    friendly_name = place_label or f"this spot ({lat:.4f}, {lon:.4f})"

    if nearby.results:
        top_nearby = nearby.results[0]
        note = (
            f"No direct speed readings recorded in {friendly_name} yet. "
            f"Fastest nearby option is {top_nearby.operator.value} at "
            f"{top_nearby.display_name or top_nearby.area_key} ({top_nearby.median_download_mbps:.1f} Mbps, "
            f"{top_nearby.distance_km:.1f} km away)."
        )
    elif nearest_global is not None:
        note = (
            f"No direct speed readings recorded in {friendly_name} yet. "
            f"Closest mapped coverage zone is {nearest_global.display_name or nearest_global.area_key} "
            f"({nearest_global.distance_km:.0f} km away, {nearest_global.median_download_mbps:.1f} Mbps average)."
        )
    else:
        note = (
            f"No speed readings saved in {friendly_name} yet. "
            "Run a quick speed test or report signal quality here to add real local measurements."
        )

    return AreaLookupResponse(
        query_lat=lat,
        query_lon=lon,
        target_area_key=cell.area_key,
        resolved_place_name=place_label,
        place_details=place_details,
        exact_match=False,
        area=None,
        operators=empty_ops,
        regional_carriers=[],
        best_operator=None,
        nearby_areas=nearby.results[:12],
        nearest_global_area=nearest_global,
        recent_reports_count=0,
        recommendation_note=note,
    )
