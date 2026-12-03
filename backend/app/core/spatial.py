"""Deterministic spatial grid cell quantization and geodesic distance helpers."""

from dataclasses import dataclass
import math

EARTH_RADIUS_KM = 6371.0088
METERS_PER_DEGREE_LAT = 111_320.0


@dataclass(frozen=True)
class GridCellSpec:
    """Deterministic spatial grid cell geometry and identifier."""

    area_key: str
    precision_m: int
    min_lat: float
    min_lon: float
    max_lat: float
    max_lon: float
    centroid_lat: float
    centroid_lon: float

    @property
    def wkt_polygon(self) -> str:
        """Return closed WGS84 WKT polygon string (lon lat order)."""
        ring = (
            f"{self.min_lon:.6f} {self.min_lat:.6f}, "
            f"{self.max_lon:.6f} {self.min_lat:.6f}, "
            f"{self.max_lon:.6f} {self.max_lat:.6f}, "
            f"{self.min_lon:.6f} {self.max_lat:.6f}, "
            f"{self.min_lon:.6f} {self.min_lat:.6f}"
        )
        return f"POLYGON(({ring}))"

    @property
    def geojson_polygon(self) -> dict:
        """Return GeoJSON Polygon geometry dictionary."""
        return {
            "type": "Polygon",
            "coordinates": [
                [
                    [round(self.min_lon, 6), round(self.min_lat, 6)],
                    [round(self.max_lon, 6), round(self.min_lat, 6)],
                    [round(self.max_lon, 6), round(self.max_lat, 6)],
                    [round(self.min_lon, 6), round(self.max_lat, 6)],
                    [round(self.min_lon, 6), round(self.min_lat, 6)],
                ]
            ],
        }


def quantize_to_cell(lat: float, lon: float, precision_m: int = 500) -> GridCellSpec:
    """Quantize a WGS84 point into a deterministic approximate geographical grid cell.

    Uses fixed latitude step and cosine-banded longitude step so cells stay roughly
    square across India's latitudes (approx. 6 deg N to 37 deg N) and anonymize exact points.
    """
    lat_step = precision_m / METERS_PER_DEGREE_LAT
    lat_idx = math.floor((lat + 90.0) / lat_step)
    min_lat = (lat_idx * lat_step) - 90.0
    max_lat = min_lat + lat_step
    band_center_lat = max(-85.0, min(85.0, (min_lat + max_lat) / 2.0))

    cos_lat = max(0.15, math.cos(math.radians(band_center_lat)))
    lon_step = precision_m / (METERS_PER_DEGREE_LAT * cos_lat)
    lon_idx = math.floor((lon + 180.0) / lon_step)
    min_lon = (lon_idx * lon_step) - 180.0
    max_lon = min_lon + lon_step

    area_key = f"cell_{precision_m}m_{lat_idx}_{lon_idx}"
    return GridCellSpec(
        area_key=area_key,
        precision_m=precision_m,
        min_lat=round(min_lat, 6),
        min_lon=round(min_lon, 6),
        max_lat=round(max_lat, 6),
        max_lon=round(max_lon, 6),
        centroid_lat=round((min_lat + max_lat) / 2.0, 6),
        centroid_lon=round((min_lon + max_lon) / 2.0, 6),
    )


def point_wkt(lat: float, lon: float) -> str:
    """Format a WGS84 point as WKT (lon lat order)."""
    return f"POINT({lon:.6f} {lat:.6f})"


def haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Compute great-circle distance in kilometers between two WGS84 points."""
    phi1 = math.radians(lat1)
    phi2 = math.radians(lat2)
    d_phi = math.radians(lat2 - lat1)
    d_lambda = math.radians(lon2 - lon1)

    a = (
        math.sin(d_phi / 2.0) ** 2
        + math.cos(phi1) * math.cos(phi2) * math.sin(d_lambda / 2.0) ** 2
    )
    c = 2.0 * math.atan2(math.sqrt(a), math.sqrt(max(0.0, 1.0 - a)))
    return EARTH_RADIUS_KM * c
