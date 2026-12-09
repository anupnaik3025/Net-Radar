"""Location autocomplete and geocoding endpoint for India & global coordinate lookup."""

import logging

import httpx
from fastapi import APIRouter, Depends, Query
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.database import get_db
from app.core.spatial import quantize_to_cell
from app.models.entities import Area
from app.schemas.area import LocationSearchItem, LocationSearchResponse

router = APIRouter(prefix="/locations", tags=["locations"])
logger = logging.getLogger(__name__)

# Curated Indian localities paired cleanly with reference coverage zones + major hubs.
CURATED_INDIA_LOCATIONS: tuple[tuple[str, str, str, float, float], ...] = (
    ("Bengaluru MG Road", "MG Road & Church Street, Bengaluru", "Karnataka", 12.9756, 77.6066),
    ("Indiranagar", "Indiranagar 100 Feet Rd, Bengaluru", "Karnataka", 12.9784, 77.6408),
    ("Koramangala", "Koramangala 4th Block, Bengaluru", "Karnataka", 12.9352, 77.6245),
    ("Whitefield", "Whitefield ITPL Main Rd, Bengaluru", "Karnataka", 12.9698, 77.7500),
    ("Electronic City", "Electronic City Phase 1, Bengaluru", "Karnataka", 12.8452, 77.6602),
    ("Yelahanka", "Yelahanka New Town, Bengaluru", "Karnataka", 13.1007, 77.5963),
    ("Mysuru", "Mysuru Palace & Devaraja Mohalla, Mysuru", "Karnataka", 12.3052, 76.6552),
    ("Mangaluru", "Hampankatta & Lalbagh, Mangaluru", "Karnataka", 12.8703, 74.8426),
    ("Hubballi", "Vidyanagar & Gokul Rd, Hubballi", "Karnataka", 15.3647, 75.1240),
    ("Bandra West", "Bandra West & Linking Rd, Mumbai", "Maharashtra", 19.0596, 72.8295),
    ("Andheri East", "Andheri East & MIDC, Mumbai", "Maharashtra", 19.1136, 72.8697),
    ("Nariman Point", "Nariman Point & Marine Drive, Mumbai", "Maharashtra", 18.9256, 72.8242),
    ("Connaught Place", "Connaught Place, New Delhi", "Delhi", 28.6315, 77.2167),
    ("Dwarka Sector 12", "Dwarka Sector 12, New Delhi", "Delhi", 28.5921, 77.0460),
    ("Hitech City", "HITEC City & Madhapur, Hyderabad", "Telangana", 17.4435, 78.3772),
    ("Banjara Hills", "Banjara Hills Rd No. 12, Hyderabad", "Telangana", 17.4156, 78.4347),
    ("T. Nagar", "T. Nagar Panagal Park, Chennai", "Tamil Nadu", 13.0418, 80.2341),
    ("OMR Sholinganallur", "OMR Sholinganallur, Chennai", "Tamil Nadu", 12.9010, 80.2279),
    ("Hinjewadi", "Hinjewadi Rajiv Gandhi Infotech Park, Pune", "Maharashtra", 18.5913, 73.7389),
    ("Kothrud", "Kothrud Karve Rd, Pune", "Maharashtra", 18.5074, 73.8077),
    ("Park Street", "Park Street & Esplanade, Kolkata", "West Bengal", 22.5535, 88.3526),
    ("Salt Lake Sector V", "Salt Lake Sector V, Kolkata", "West Bengal", 22.5735, 88.4331),
    ("Edappally", "Edappally & MG Road, Kochi", "Kerala", 10.0261, 76.3125),
    ("MI Road", "MI Road & C-Scheme, Jaipur", "Rajasthan", 26.9157, 75.8056),
    ("Navrangpura", "Navrangpura & SG Highway, Ahmedabad", "Gujarat", 23.0374, 72.5618),
    ("Gomti Nagar", "Gomti Nagar Vibhuti Khand, Lucknow", "Uttar Pradesh", 26.8542, 81.0017),
    ("Sector 17", "Sector 17 Plaza, Chandigarh", "Chandigarh", 30.7405, 76.7821),
    ("Panjim", "18th June Road & Miramar, Panaji", "Goa", 15.4909, 73.8278),
)


def _fetch_remote_geocodes(query: str, limit: int) -> list[LocationSearchItem]:
    """Query Open-Meteo geocoding API when online; fail silently if offline."""
    try:
        resp = httpx.get(
            "https://geocoding-api.open-meteo.com/v1/search",
            params={"name": query, "count": limit, "language": "en", "format": "json"},
            timeout=2.5,
        )
        if resp.status_code != 200:
            return []
        payload = resp.json()
        raw_results = payload.get("results") or []
    except Exception as exc:  # noqa: BLE001 - network lookup is best-effort
        logger.debug("Remote geocode lookup skipped: %s", exc)
        return []

    items: list[LocationSearchItem] = []
    for row in raw_results:
        lat = row.get("latitude")
        lon = row.get("longitude")
        name = row.get("name")
        if lat is None or lon is None or not name:
            continue
        admin1 = row.get("admin1")
        country = row.get("country") or "India"
        parts = [name]
        if admin1 and admin1 != name:
            parts.append(str(admin1))
        if country:
            parts.append(str(country))
        items.append(
            LocationSearchItem(
                name=str(name),
                display_name=", ".join(parts),
                state=str(admin1) if admin1 else None,
                country=str(country),
                latitude=float(lat),
                longitude=float(lon),
                source="geocoder",
                has_coverage_data=False,
            )
        )
    return items


@router.get("/search", response_model=LocationSearchResponse, summary="Search cities & neighborhoods")
def search_locations(
    q: str = Query(default="", min_length=0, max_length=120),
    limit: int = Query(default=8, ge=1, le=20),
    db: Session = Depends(get_db),
) -> LocationSearchResponse:
    """Search known coverage areas first, then curated India hubs, then remote geocoding."""
    cfg = get_settings()
    query_clean = q.strip()
    query_lower = query_clean.lower()

    existing_areas = list(db.scalars(select(Area)).all())
    existing_keys = {a.area_key for a in existing_areas}

    results: list[LocationSearchItem] = []
    seen_coords: set[tuple[float, float]] = set()

    # 1. Exact/substring matches inside measured database Areas
    for area in existing_areas:
        label = (area.display_name or area.area_key).strip()
        if query_lower and query_lower not in label.lower() and query_lower not in area.area_key.lower():
            continue
        coord_key = (round(float(area.centroid_lat), 3), round(float(area.centroid_lon), 3))
        if coord_key in seen_coords:
            continue
        seen_coords.add(coord_key)
        results.append(
            LocationSearchItem(
                name=label.split(",")[0].strip(),
                display_name=label,
                state=None,
                country="India",
                latitude=float(area.centroid_lat),
                longitude=float(area.centroid_lon),
                source="measured_area",
                has_coverage_data=True,
            )
        )

    # 2. Curated major cities & neighborhoods
    for name, display_name, state, lat, lon in CURATED_INDIA_LOCATIONS:
        haystack = f"{name} {display_name} {state}".lower()
        if query_lower and query_lower not in haystack:
            continue
        coord_key = (round(lat, 3), round(lon, 3))
        if coord_key in seen_coords:
            continue
        seen_coords.add(coord_key)
        cell = quantize_to_cell(lat, lon, cfg.aggregation_cell_precision_meters)
        results.append(
            LocationSearchItem(
                name=name,
                display_name=display_name,
                state=state,
                country="India",
                latitude=lat,
                longitude=lon,
                source="curated",
                has_coverage_data=cell.area_key in existing_keys,
            )
        )

    # 3. Remote geocoding fallback when searching for an unlisted place
    if len(results) < limit and len(query_clean) >= 2 and cfg.app_env != "test":
        for remote in _fetch_remote_geocodes(query_clean, limit=max(limit - len(results), 3)):
            coord_key = (round(remote.latitude, 3), round(remote.longitude, 3))
            if coord_key in seen_coords:
                continue
            seen_coords.add(coord_key)
            cell = quantize_to_cell(remote.latitude, remote.longitude, cfg.aggregation_cell_precision_meters)
            remote.has_coverage_data = cell.area_key in existing_keys
            results.append(remote)
            if len(results) >= limit:
                break

    return LocationSearchResponse(query=query_clean, results=results[:limit])
