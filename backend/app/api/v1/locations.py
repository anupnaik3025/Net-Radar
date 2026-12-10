"""Ultra-fast global location autocomplete, coordinate parser, and cached geocoder."""

import logging
import re
import time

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

_COORD_RE = re.compile(r"^\s*(-?\d+(?:\.\d+)?)\s*[,\s]\s*(-?\d+(?:\.\d+)?)\s*$")
_HTTP_CLIENT = httpx.Client(timeout=1.8, headers={"User-Agent": "NetRadar-SignalAtlas/1.0"})
_REMOTE_CACHE: dict[str, tuple[float, list[LocationSearchItem]]] = {}
_CACHE_TTL_SECONDS = 600.0

# Curated India neighborhoods + major global hubs paired with reference zones for <5ms search.
CURATED_GLOBAL_LOCATIONS: tuple[tuple[str, str, str, str, float, float], ...] = (
    # India - Karnataka & South
    ("Bengaluru MG Road", "MG Road & Church Street, Bengaluru", "Karnataka", "India", 12.9756, 77.6066),
    ("Indiranagar", "Indiranagar 100 Feet Rd, Bengaluru", "Karnataka", "India", 12.9784, 77.6408),
    ("Koramangala", "Koramangala 4th Block, Bengaluru", "Karnataka", "India", 12.9352, 77.6245),
    ("Whitefield", "Whitefield ITPL Main Rd, Bengaluru", "Karnataka", "India", 12.9698, 77.7500),
    ("Electronic City", "Electronic City Phase 1, Bengaluru", "Karnataka", "India", 12.8452, 77.6602),
    ("Yelahanka", "Yelahanka New Town, Bengaluru", "Karnataka", "India", 13.1007, 77.5963),
    ("Jayanagar", "Jayanagar 4th Block, Bengaluru", "Karnataka", "India", 12.9299, 77.5824),
    ("HSR Layout", "HSR Layout Sector 2, Bengaluru", "Karnataka", "India", 12.9121, 77.6446),
    ("Mysuru", "Mysuru Palace & Devaraja Mohalla, Mysuru", "Karnataka", "India", 12.3052, 76.6552),
    ("Mangaluru", "Hampankatta & Lalbagh, Mangaluru", "Karnataka", "India", 12.8703, 74.8426),
    ("Hubballi", "Vidyanagar & Gokul Rd, Hubballi", "Karnataka", "India", 15.3647, 75.1240),
    ("Belagavi", "Tilakwadi & Camp, Belagavi", "Karnataka", "India", 15.8497, 74.4977),
    ("Hitec City", "HITEC City & Madhapur, Hyderabad", "Telangana", "India", 17.4435, 78.3772),
    ("Banjara Hills", "Banjara Hills Rd No. 12, Hyderabad", "Telangana", "India", 17.4156, 78.4347),
    ("Gachibowli", "Gachibowli Financial District, Hyderabad", "Telangana", "India", 17.4401, 78.3489),
    ("T. Nagar", "T. Nagar Panagal Park, Chennai", "Tamil Nadu", "India", 13.0418, 80.2341),
    ("OMR Sholinganallur", "OMR Sholinganallur, Chennai", "Tamil Nadu", "India", 12.9010, 80.2279),
    ("Anna Nagar", "Anna Nagar Tower Park, Chennai", "Tamil Nadu", "India", 13.0850, 80.2101),
    ("Edappally", "Edappally & MG Road, Kochi", "Kerala", "India", 10.0261, 76.3125),
    ("Technopark", "Technopark Kazhakkoottam, Thiruvananthapuram", "Kerala", "India", 8.5581, 76.8816),
    # India - West, North, East
    ("Bandra West", "Bandra West & Linking Rd, Mumbai", "Maharashtra", "India", 19.0596, 72.8295),
    ("Andheri East", "Andheri East & MIDC, Mumbai", "Maharashtra", "India", 19.1136, 72.8697),
    ("Nariman Point", "Nariman Point & Marine Drive, Mumbai", "Maharashtra", "India", 18.9256, 72.8242),
    ("Powai", "Powai Hiranandani Gardens, Mumbai", "Maharashtra", "India", 19.1176, 72.9060),
    ("Hinjewadi", "Hinjewadi Rajiv Gandhi Infotech Park, Pune", "Maharashtra", "India", 18.5913, 73.7389),
    ("Kothrud", "Kothrud Karve Rd, Pune", "Maharashtra", "India", 18.5074, 73.8077),
    ("Connaught Place", "Connaught Place, New Delhi", "Delhi", "India", 28.6315, 77.2167),
    ("Dwarka Sector 12", "Dwarka Sector 12, New Delhi", "Delhi", "India", 28.5921, 77.0460),
    ("Cyber City", "DLF Cyber City, Gurugram", "Haryana", "India", 28.4950, 77.0895),
    ("Sector 62", "Sector 62 Electronic City, Noida", "Uttar Pradesh", "India", 28.6279, 77.3649),
    ("Park Street", "Park Street & Esplanade, Kolkata", "West Bengal", "India", 22.5535, 88.3526),
    ("Salt Lake Sector V", "Salt Lake Sector V, Kolkata", "West Bengal", "India", 22.5735, 88.4331),
    ("MI Road", "MI Road & C-Scheme, Jaipur", "Rajasthan", "India", 26.9157, 75.8056),
    ("Navrangpura", "Navrangpura & SG Highway, Ahmedabad", "Gujarat", "India", 23.0374, 72.5618),
    ("Panjim", "18th June Road & Miramar, Panaji", "Goa", "India", 15.4909, 73.8278),
    ("Sector 17", "Sector 17 Plaza, Chandigarh", "Chandigarh", "India", 30.7405, 76.7821),
    ("Gomti Nagar", "Gomti Nagar Vibhuti Khand, Lucknow", "Uttar Pradesh", "India", 26.8542, 81.0017),
    ("Guwahati GS Road", "GS Road Christian Basti, Guwahati", "Assam", "India", 26.1542, 91.7731),
    ("Bhubaneswar Jayadev", "Jayadev Vihar, Bhubaneswar", "Odisha", "India", 20.2983, 85.8245),
    # Global - Americas
    ("New York Midtown", "Midtown Manhattan, New York", "New York", "United States", 40.7549, -73.9840),
    ("San Francisco SoMa", "SoMa & Market St, San Francisco", "California", "United States", 37.7785, -122.4056),
    ("Austin Downtown", "Downtown Congress Ave, Austin", "Texas", "United States", 30.2672, -97.7431),
    ("Seattle South Lake", "South Lake Union, Seattle", "Washington", "United States", 47.6225, -122.3365),
    ("Toronto Downtown", "Financial District & Union, Toronto", "Ontario", "Canada", 43.6487, -79.3854),
    ("São Paulo Paulista", "Avenida Paulista, São Paulo", "São Paulo", "Brazil", -23.5614, -46.6559),
    ("Mexico City Reforma", "Paseo de la Reforma, Mexico City", "CDMX", "Mexico", 19.4270, -99.1677),
    # Global - Europe
    ("London Westminster", "Westminster & Soho, Central London", "England", "United Kingdom", 51.5074, -0.1278),
    ("London Canary Wharf", "Canary Wharf & Docklands, London", "England", "United Kingdom", 51.5054, -0.0235),
    ("Paris Châtelet", "Châtelet & Les Halles, Paris", "Île-de-France", "France", 48.8589, 2.3470),
    ("Berlin Mitte", "Mitte & Alexanderplatz, Berlin", "Berlin", "Germany", 52.5200, 13.4050),
    ("Amsterdam Centrum", "Damrak & Centraal, Amsterdam", "North Holland", "Netherlands", 52.3731, 4.8926),
    ("Zurich Bahnhofstrasse", "Bahnhofstrasse, Zurich", "Zurich", "Switzerland", 47.3769, 8.5417),
    ("Madrid Sol", "Puerta del Sol, Madrid", "Madrid", "Spain", 40.4168, -3.7038),
    ("Stockholm Norrmalm", "Norrmalm & Sergels Torg, Stockholm", "Stockholm", "Sweden", 59.3326, 18.0649),
    # Global - Middle East & Africa
    ("Dubai Downtown", "Downtown Dubai & DIFC, Dubai", "Dubai", "United Arab Emirates", 25.1972, 55.2744),
    ("Riyadh Olaya", "Al Olaya District, Riyadh", "Riyadh", "Saudi Arabia", 24.6949, 46.6852),
    ("Doha West Bay", "West Bay Corniche, Doha", "Doha", "Qatar", 25.3209, 51.5290),
    ("Cairo Zamalek", "Zamalek & Tahrir, Cairo", "Cairo", "Egypt", 30.0609, 31.2197),
    ("Johannesburg Sandton", "Sandton CBD, Johannesburg", "Gauteng", "South Africa", -26.1076, 28.0567),
    ("Lagos Victoria Island", "Victoria Island, Lagos", "Lagos", "Nigeria", 6.4281, 3.4219),
    ("Nairobi Westlands", "Westlands CBD, Nairobi", "Nairobi", "Kenya", -1.2673, 36.8110),
    # Global - Asia-Pacific & Oceania
    ("Singapore Marina Bay", "Marina Bay & Raffles Place, Singapore", "Central", "Singapore", 1.2834, 103.8607),
    ("Tokyo Shibuya", "Shibuya & Harajuku, Tokyo", "Tokyo", "Japan", 35.6595, 139.7004),
    ("Osaka Umeda", "Umeda & Kita Ward, Osaka", "Osaka", "Japan", 34.7025, 135.4960),
    ("Seoul Gangnam", "Gangnam Station & Teheran-ro, Seoul", "Seoul", "South Korea", 37.4979, 127.0276),
    ("Bangkok Siam", "Siam & Sukhumvit Asok, Bangkok", "Bangkok", "Thailand", 13.7462, 100.5347),
    ("Kuala Lumpur KLCC", "KLCC & Bukit Bintang, Kuala Lumpur", "Kuala Lumpur", "Malaysia", 3.1579, 101.7116),
    ("Jakarta Sudirman", "Sudirman CBD, Jakarta", "Jakarta", "Indonesia", -6.2146, 106.8206),
    ("Sydney CBD", "Circular Quay & Barangaroo, Sydney", "New South Wales", "Australia", -33.8688, 151.2093),
    ("Melbourne CBD", "Collins St & Flinders, Melbourne", "Victoria", "Australia", -37.8136, 144.9631),
    ("Auckland CBD", "Queen St & Viaduct, Auckland", "Auckland", "New Zealand", -36.8485, 174.7633),
)


def _fetch_remote_geocodes(query: str, limit: int) -> list[LocationSearchItem]:
    """Query Open-Meteo global geocoding API with an in-memory TTL cache."""
    cache_key = f"{query.lower()}::{limit}"
    now = time.monotonic()
    cached = _REMOTE_CACHE.get(cache_key)
    if cached and (now - cached[0]) < _CACHE_TTL_SECONDS:
        return [item.model_copy() for item in cached[1]]

    try:
        resp = _HTTP_CLIENT.get(
            "https://geocoding-api.open-meteo.com/v1/search",
            params={"name": query, "count": min(limit + 4, 15), "language": "en", "format": "json"},
        )
        if resp.status_code != 200:
            return []
        payload = resp.json()
        raw_results = payload.get("results") or []
    except Exception as exc:  # noqa: BLE001 - best-effort global fallback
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
        country = row.get("country") or "Global"
        parts = [str(name)]
        if admin1 and str(admin1) != str(name):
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

    if len(_REMOTE_CACHE) >= 256:
        oldest_key = next(iter(_REMOTE_CACHE))
        _REMOTE_CACHE.pop(oldest_key, None)
    _REMOTE_CACHE[cache_key] = (now, [item.model_copy() for item in items])
    return items


@router.get("/search", response_model=LocationSearchResponse, summary="Search cities, areas, global places, or coordinates")
def search_locations(
    q: str = Query(default="", min_length=0, max_length=120),
    limit: int = Query(default=10, ge=1, le=20),
    db: Session = Depends(get_db),
) -> LocationSearchResponse:
    """Resolve mapped areas, curated India & global cities, coordinates, or global geocoding."""
    cfg = get_settings()
    query_clean = q.strip()
    query_lower = query_clean.lower()

    existing_areas = list(db.scalars(select(Area)).all())
    existing_keys = {a.area_key for a in existing_areas}

    # Direct coordinate pair input e.g. "51.5074, -0.1278"
    coord_match = _COORD_RE.match(query_clean)
    if coord_match:
        lat_val = float(coord_match.group(1))
        lon_val = float(coord_match.group(2))
        if -90.0 <= lat_val <= 90.0 and -180.0 <= lon_val <= 180.0:
            cell = quantize_to_cell(lat_val, lon_val, cfg.aggregation_cell_precision_meters)
            return LocationSearchResponse(
                query=query_clean,
                results=[
                    LocationSearchItem(
                        name=f"{lat_val:.4f}, {lon_val:.4f}",
                        display_name=f"Exact Coordinate ({lat_val:.4f}, {lon_val:.4f})",
                        state=cell.area_key,
                        country="Coordinate Pin",
                        latitude=lat_val,
                        longitude=lon_val,
                        source="coordinate",
                        has_coverage_data=cell.area_key in existing_keys,
                    )
                ],
            )

    scored_results: list[tuple[int, LocationSearchItem]] = []
    seen_coords: set[tuple[float, float]] = set()

    # 1. Database measured areas (priority on exact prefix matches)
    for area in existing_areas:
        label = (area.display_name or area.area_key).strip()
        label_lower = label.lower()
        if query_lower and query_lower not in label_lower and query_lower not in area.area_key.lower():
            continue
        coord_key = (round(float(area.centroid_lat), 3), round(float(area.centroid_lon), 3))
        if coord_key in seen_coords:
            continue
        seen_coords.add(coord_key)
        rank = 0 if not query_lower or label_lower.startswith(query_lower) else 1
        scored_results.append(
            (
                rank,
                LocationSearchItem(
                    name=label.split(",")[0].strip(),
                    display_name=label,
                    state=None,
                    country="Mapped Area",
                    latitude=float(area.centroid_lat),
                    longitude=float(area.centroid_lon),
                    source="measured_area",
                    has_coverage_data=True,
                ),
            )
        )

    # 2. Curated India & Global hubs
    for name, display_name, state, country, lat, lon in CURATED_GLOBAL_LOCATIONS:
        haystack = f"{name} {display_name} {state} {country}".lower()
        if query_lower and query_lower not in haystack:
            continue
        coord_key = (round(lat, 3), round(lon, 3))
        if coord_key in seen_coords:
            continue
        seen_coords.add(coord_key)
        cell = quantize_to_cell(lat, lon, cfg.aggregation_cell_precision_meters)
        name_lower = name.lower()
        rank = 0 if not query_lower or name_lower.startswith(query_lower) else 2
        scored_results.append(
            (
                rank,
                LocationSearchItem(
                    name=name,
                    display_name=display_name,
                    state=state,
                    country=country,
                    latitude=lat,
                    longitude=lon,
                    source="curated",
                    has_coverage_data=cell.area_key in existing_keys,
                ),
            )
        )

    scored_results.sort(key=lambda item: item[0])
    results = [item for _, item in scored_results]

    # 3. Cached global geocoder for ANY town, village, street, or city worldwide
    if len(results) < limit and len(query_clean) >= 2 and cfg.app_env != "test":
        for remote in _fetch_remote_geocodes(query_clean, limit=limit):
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
