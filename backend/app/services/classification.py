"""Domain rules for outlier detection, performance categories, and confidence scoring."""

from datetime import UTC, datetime
import statistics

from app.core.config import Settings
from app.models.entities import Measurement
from app.schemas.common import ConfidenceCategoryEnum, PerformanceCategoryEnum


def is_outlier_measurement(
    *,
    download_mbps: float | None,
    upload_mbps: float | None,
    ping_ms: float | None,
    settings: Settings,
) -> bool:
    """Flag extreme measurements for review rather than silently dropping or averaging them."""
    if download_mbps is not None and download_mbps > settings.outlier_download_mbps_threshold:
        return True
    if upload_mbps is not None and upload_mbps > settings.outlier_upload_mbps_threshold:
        return True
    if ping_ms is not None and ping_ms > settings.max_plausible_ping_ms * 0.8:
        return True
    return False


def classify_performance(
    *,
    sample_count: int,
    median_download_mbps: float | None,
    median_ping_ms: float | None,
    settings: Settings,
) -> tuple[PerformanceCategoryEnum, bool, str | None]:
    """Return (performance_category, is_consistently_weak, reason).

    Weak classification strictly requires >= min_samples_for_weak_classification
    so isolated poor observations never prematurely label an area weak.
    """
    if sample_count < settings.min_samples_for_area_display or median_download_mbps is None:
        return (
            PerformanceCategoryEnum.INSUFFICIENT_DATA,
            False,
            f"Requires at least {settings.min_samples_for_area_display} valid measurements",
        )

    looks_weak = median_download_mbps < settings.weak_download_mbps or (
        median_ping_ms is not None and median_ping_ms > settings.weak_ping_ms
    )
    if looks_weak:
        if sample_count >= settings.min_samples_for_weak_classification:
            return PerformanceCategoryEnum.WEAK, True, None
        return (
            PerformanceCategoryEnum.INSUFFICIENT_DATA,
            False,
            f"Weak classification requires >= {settings.min_samples_for_weak_classification} repeated measurements",
        )

    if median_download_mbps >= settings.strong_download_mbps and (
        median_ping_ms is None or median_ping_ms <= settings.strong_ping_ms
    ):
        return PerformanceCategoryEnum.STRONG, False, None

    return PerformanceCategoryEnum.MODERATE, False, None


def compute_confidence(
    measurements: list[Measurement],
    settings: Settings,
) -> tuple[ConfidenceCategoryEnum, list[str]]:
    """Compute data confidence separately from speed performance.

    Factors:
    1. Sample count
    2. Recency of latest observation
    3. GPS horizontal accuracy
    4. Source reliability
    5. Dispersion / consistency of download speeds
    6. Distinct spatial points inside the grid cell
    """
    count = len(measurements)
    if count < settings.min_samples_for_area_display:
        return (
            ConfidenceCategoryEnum.INSUFFICIENT,
            [f"Only {count} measurement(s); minimum is {settings.min_samples_for_area_display}"],
        )

    score = 0
    reasons: list[str] = []

    # 1. Sample count (0..30)
    if count >= 15:
        score += 30
        reasons.append(f"Strong sample count ({count} valid observations)")
    elif count >= 7:
        score += 22
        reasons.append(f"Moderate sample count ({count} valid observations)")
    else:
        score += 12
        reasons.append(f"Limited sample count ({count} valid observations)")

    # 2. Recency (0..20)
    now = datetime.now(UTC)
    timestamps = [
        m.measured_at.replace(tzinfo=UTC) if m.measured_at.tzinfo is None else m.measured_at.astimezone(UTC)
        for m in measurements
    ]
    newest = max(timestamps)
    age_days = max(0.0, (now - newest).total_seconds() / 86400.0)
    if age_days <= 7:
        score += 20
        reasons.append("Recent measurements within 7 days")
    elif age_days <= settings.recent_window_days:
        score += 13
        reasons.append(f"Measurements within {settings.recent_window_days}-day window")
    else:
        score += 5
        reasons.append("Historical observations (>30 days old)")

    # 3. GPS accuracy (0..15)
    accuracies = [float(m.location_accuracy_m) for m in measurements if m.location_accuracy_m is not None]
    if accuracies:
        med_acc = statistics.median(accuracies)
        if med_acc <= 35.0:
            score += 15
        elif med_acc <= settings.max_acceptable_gps_accuracy_m:
            score += 10
        else:
            score += 4
            reasons.append(f"Coarse GPS accuracy (median {med_acc:.0f}m)")
    else:
        score += 6

    # 4. Source reliability (0..15)
    verified_sources = sum(
        1 for m in measurements if m.source_type in ("android_app", "web_app", "external_verified")
    )
    if verified_sources == count:
        score += 15
    elif verified_sources > 0:
        score += 10
    else:
        score += 4

    # 5. Consistency across observations (0..10)
    downloads = [float(m.download_mbps) for m in measurements if m.download_mbps is not None]
    if len(downloads) >= 3:
        med_dl = statistics.median(downloads)
        if med_dl > 0:
            q_spread = max(downloads) - min(downloads)
            rel_spread = q_spread / max(med_dl, 1.0)
            if rel_spread <= 0.75:
                score += 10
                reasons.append("Consistent throughput readings")
            elif rel_spread <= 2.0:
                score += 6
            else:
                score += 2
                reasons.append("High variance across speed observations")
        else:
            score += 5
    else:
        score += 4

    # 6. Spatial spread inside cell (0..10)
    distinct_coords = {
        (round(float(m.latitude), 4), round(float(m.longitude), 4))
        for m in measurements
        if m.latitude is not None and m.longitude is not None
    }
    if len(distinct_coords) >= 3:
        score += 10
    elif len(distinct_coords) == 2:
        score += 6
    else:
        score += 3
        reasons.append("Observations clustered at a single spot")

    if score >= 75:
        return ConfidenceCategoryEnum.HIGH, reasons
    if score >= 50:
        return ConfidenceCategoryEnum.MEDIUM, reasons
    return ConfidenceCategoryEnum.LOW, reasons


def classify_signal_strength(median_signal_dbm: float | None) -> str | None:
    """Classify cellular RSSI/RSRP signal strength (dBm) when signal readings exist."""
    if median_signal_dbm is None:
        return None
    if median_signal_dbm >= -85.0:
        return "excellent"
    if median_signal_dbm >= -98.0:
        return "good"
    if median_signal_dbm >= -110.0:
        return "fair"
    return "poor"


def format_freshness_label(last_measured_at: datetime | None) -> str:
    """Format human-readable freshness indicator."""
    if last_measured_at is None:
        return "No measurements"
    ts = (
        last_measured_at.replace(tzinfo=UTC)
        if last_measured_at.tzinfo is None
        else last_measured_at.astimezone(UTC)
    )
    delta = datetime.now(UTC) - ts
    hours = delta.total_seconds() / 3600.0
    if hours < 1:
        return "Updated < 1h ago"
    if hours < 24:
        return f"Updated {int(hours)}h ago"
    days = int(hours // 24)
    return f"Updated {days}d ago"
