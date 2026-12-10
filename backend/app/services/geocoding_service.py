"""Shared OSM Photon & Nominatim forward/reverse geocoding service with TTL caching."""

import logging
import time

import httpx

from app.schemas.area import LocationSearchItem

logger = logging.getLogger(__name__)

_HTTP_CLIENT = httpx.Client(
    timeout=1.6,
    headers={"User-Agent": "NetRadar-SignalAtlas/1.0 (https://github.com/anupnaik3025/Net-Radar)"},
)
_SEARCH_CACHE: dict[str, tuple[float, list[LocationSearchItem]]] = {}
_REVERSE_CACHE: dict[str, tuple[float, str | None]] = {}
_CACHE_TTL_SECONDS = 600.0

_PLACE_LABELS: dict[str, str] = {
    "village": "Village",
    "hamlet": "Village / Hamlet",
    "town": "Town",
    "city": "City",
    "suburb": "Area / Suburb",
    "neighbourhood": "Neighborhood",
    "quarter": "Neighborhood",
    "locality": "Locality",
    "residential": "Residential Area",
    "commercial": "Complex / Tech Park",
    "office": "Office / Building",
    "apartments": "Apartment / Building",
    "house": "Building",
    "building": "Building",
    "industrial": "Industrial / Tech Hub",
    "university": "University / Campus",
    "college": "College / Campus",
    "school": "School",
    "hospital": "Hospital",
    "clinic": "Clinic",
    "mall": "Mall / Shopping",
    "supermarket": "Market / Store",
    "marketplace": "Market",
    "station": "Railway / Metro Station",
    "bus_stop": "Bus Stop / Transit",
    "halt": "Railway Station",
    "aerodrome": "Airport",
    "park": "Park",
    "temple": "Landmark",
    "place_of_worship": "Landmark",
    "road": "Road / Street",
    "street": "Road / Street",
    "primary": "Main Road",
    "secondary": "Main Road",
    "tertiary": "Road / Street",
    "trunk": "Highway",
}


def classify_place_type(osm_key: str | None, osm_value: str | None) -> str:
    val = (osm_value or "").lower().strip()
    key = (osm_key or "").lower().strip()
    if val in _PLACE_LABELS:
        return _PLACE_LABELS[val]
    if key == "highway":
        return "Road / Street"
    if key == "building":
        return "Building"
    if key == "amenity":
        return "Public Place"
    if key in ("shop", "tourism", "leisure"):
        return "Place / Landmark"
    if val and val != "yes":
        return val.replace("_", " ").title()
    return "Location"


def _join_unique(parts: list[str | None]) -> str:
    seen: set[str] = set()
    ordered: list[str] = []
    for raw in parts:
        if not raw:
            continue
        cleaned = str(raw).strip()
        low = cleaned.lower()
        if cleaned and low not in seen:
            seen.add(low)
            ordered.append(cleaned)
    return ", ".join(ordered)


def reverse_geocode_place(lat: float, lon: float) -> str | None:
    """Resolve a human-readable village, street, building, or area name for coordinates."""
    cache_key = f"{lat:.4f},{lon:.4f}"
    now = time.monotonic()
    cached = _REVERSE_CACHE.get(cache_key)
    if cached and (now - cached[0]) < _CACHE_TTL_SECONDS:
        return cached[1]

    resolved: str | None = None
    try:
        resp = _HTTP_CLIENT.get("https://photon.komoot.io/reverse", params={"lat": lat, "lon": lon, "limit": 1})
        if resp.status_code == 200:
            features = (resp.json() or {}).get("features") or []
            if features:
                props = features[0].get("properties") or {}
                resolved = (
                    _join_unique(
                        [
                            props.get("name"),
                            props.get("street"),
                            props.get("locality") or props.get("district"),
                            props.get("city") or props.get("county"),
                            props.get("state"),
                            props.get("country"),
                        ]
                    )
                    or None
                )
    except Exception as exc:  # noqa: BLE001
        logger.debug("Reverse geocode skipped: %s", exc)

    if len(_REVERSE_CACHE) >= 512:
        _REVERSE_CACHE.pop(next(iter(_REVERSE_CACHE)), None)
    _REVERSE_CACHE[cache_key] = (now, resolved)
    return resolved


def search_osm_places(
    query: str,
    limit: int = 12,
    lat: float | None = None,
    lon: float | None = None,
) -> list[LocationSearchItem]:
    """Query OSM Photon (with Nominatim fallback) for villages, streets, buildings, and cities."""
    bias = f"{lat:.2f},{lon:.2f}" if lat is not None and lon is not None else "global"
    cache_key = f"osm::{query.lower()}::{limit}::{bias}"
    now = time.monotonic()
    cached = _SEARCH_CACHE.get(cache_key)
    if cached and (now - cached[0]) < _CACHE_TTL_SECONDS:
        return [item.model_copy() for item in cached[1]]

    items: list[LocationSearchItem] = []
    params: dict[str, object] = {"q": query, "limit": min(max(limit, 8), 15), "lang": "en"}
    if lat is not None and lon is not None:
        params["lat"] = lat
        params["lon"] = lon

    try:
        resp = _HTTP_CLIENT.get("https://photon.komoot.io/api/", params=params)
        if resp.status_code == 200:
            features = (resp.json() or {}).get("features") or []
            for feat in features:
                coords = (feat.get("geometry") or {}).get("coordinates") or []
                if len(coords) < 2:
                    continue
                lon_v, lat_v = float(coords[0]), float(coords[1])
                props = feat.get("properties") or {}
                primary = (
                    props.get("name")
                    or props.get("street")
                    or props.get("locality")
                    or props.get("district")
                    or props.get("city")
                )
                if not primary:
                    continue
                display_name = _join_unique(
                    [
                        primary,
                        props.get("street") if props.get("street") != primary else None,
                        props.get("locality") or props.get("district"),
                        props.get("city") or props.get("county"),
                        props.get("state"),
                        props.get("country"),
                    ]
                )
                items.append(
                    LocationSearchItem(
                        name=str(primary),
                        display_name=display_name,
                        place_type=classify_place_type(props.get("osm_key"), props.get("osm_value")),
                        state=str(props.get("state")) if props.get("state") else None,
                        country=str(props.get("country") or "Global"),
                        latitude=lat_v,
                        longitude=lon_v,
                        source="osm_photon",
                        has_coverage_data=False,
                    )
                )
    except Exception as exc:  # noqa: BLE001
        logger.debug("Photon geocode lookup skipped: %s", exc)

    if len(items) < 4:
        try:
            nom = _HTTP_CLIENT.get(
                "https://nominatim.openstreetmap.org/search",
                params={"q": query, "format": "jsonv2", "addressdetails": 1, "limit": 8},
            )
            if nom.status_code == 200:
                for row in nom.json() or []:
                    lat_v = row.get("lat")
                    lon_v = row.get("lon")
                    dname = row.get("display_name")
                    if lat_v is None or lon_v is None or not dname:
                        continue
                    addr = row.get("address") or {}
                    primary = row.get("name") or str(dname).split(",")[0].strip()
                    short_display = ", ".join(str(dname).split(",")[:4]).strip()
                    items.append(
                        LocationSearchItem(
                            name=str(primary),
                            display_name=short_display,
                            place_type=classify_place_type(row.get("class"), row.get("type")),
                            state=str(addr.get("state")) if addr.get("state") else None,
                            country=str(addr.get("country") or "Global"),
                            latitude=float(lat_v),
                            longitude=float(lon_v),
                            source="osm_nominatim",
                            has_coverage_data=False,
                        )
                    )
        except Exception as exc:  # noqa: BLE001
            logger.debug("Nominatim lookup skipped: %s", exc)

    if len(_SEARCH_CACHE) >= 256:
        _SEARCH_CACHE.pop(next(iter(_SEARCH_CACHE)), None)
    _SEARCH_CACHE[cache_key] = (now, [item.model_copy() for item in items])
    return items
