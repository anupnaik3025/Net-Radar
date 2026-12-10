"""Fast global location autocomplete for cities, villages, roads, buildings, and coordinates."""

import re

from fastapi import APIRouter, Depends, Query
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import Settings, get_settings
from app.core.database import get_db
from app.core.spatial import quantize_to_cell
from app.models.entities import Area
from app.schemas.area import LocationSearchItem, LocationSearchResponse
from app.services.geocoding_service import reverse_geocode_place, search_osm_places

router = APIRouter(prefix="/locations", tags=["locations"])

_COORD_RE = re.compile(r"^\s*(-?\d+(?:\.\d+)?)\s*[,\s]\s*(-?\d+(?:\.\d+)?)\s*$")

# Curated India neighborhoods + major global hubs paired with reference zones for instant results.
CURATED_GLOBAL_LOCATIONS: tuple[tuple[str, str, str, str, float, float, str], ...] = (
    ("Bengaluru MG Road", "MG Road & Church Street, Bengaluru", "Karnataka", "India", 12.9756, 77.6066, "Area / Locality"),
    ("Indiranagar", "Indiranagar 100 Feet Rd, Bengaluru", "Karnataka", "India", 12.9784, 77.6408, "Area / Locality"),
    ("Koramangala", "Koramangala 4th Block, Bengaluru", "Karnataka", "India", 12.9352, 77.6245, "Area / Locality"),
    ("Whitefield", "Whitefield ITPL Main Rd, Bengaluru", "Karnataka", "India", 12.9698, 77.7500, "Tech Hub"),
    ("Electronic City", "Electronic City Phase 1, Bengaluru", "Karnataka", "India", 12.8452, 77.6602, "Tech Hub"),
    ("Yelahanka", "Yelahanka New Town, Bengaluru", "Karnataka", "India", 13.1007, 77.5963, "Area / Locality"),
    ("Jayanagar", "Jayanagar 4th Block, Bengaluru", "Karnataka", "India", 12.9299, 77.5824, "Area / Locality"),
    ("HSR Layout", "HSR Layout Sector 2, Bengaluru", "Karnataka", "India", 12.9121, 77.6446, "Area / Locality"),
    ("Mysuru", "Mysuru Palace & Devaraja Mohalla, Mysuru", "Karnataka", "India", 12.3052, 76.6552, "City"),
    ("Mangaluru", "Hampankatta & Lalbagh, Mangaluru", "Karnataka", "India", 12.8703, 74.8426, "City"),
    ("Hubballi", "Vidyanagar & Gokul Rd, Hubballi", "Karnataka", "India", 15.3647, 75.1240, "City"),
    ("Hitec City", "HITEC City & Madhapur, Hyderabad", "Telangana", "India", 17.4435, 78.3772, "Tech Hub"),
    ("Banjara Hills", "Banjara Hills Rd No. 12, Hyderabad", "Telangana", "India", 17.4156, 78.4347, "Area / Locality"),
    ("T. Nagar", "T. Nagar Panagal Park, Chennai", "Tamil Nadu", "India", 13.0418, 80.2341, "Area / Locality"),
    ("OMR Sholinganallur", "OMR Sholinganallur, Chennai", "Tamil Nadu", "India", 12.9010, 80.2279, "Tech Hub"),
    ("Edappally", "Edappally & MG Road, Kochi", "Kerala", "India", 10.0261, 76.3125, "Area / Locality"),
    ("Bandra West", "Bandra West & Linking Rd, Mumbai", "Maharashtra", "India", 19.0596, 72.8295, "Area / Locality"),
    ("Andheri East", "Andheri East & MIDC, Mumbai", "Maharashtra", "India", 19.1136, 72.8697, "Area / Locality"),
    ("Nariman Point", "Nariman Point & Marine Drive, Mumbai", "Maharashtra", "India", 18.9256, 72.8242, "Business District"),
    ("Hinjewadi", "Hinjewadi Rajiv Gandhi Infotech Park, Pune", "Maharashtra", "India", 18.5913, 73.7389, "Tech Hub"),
    ("Connaught Place", "Connaught Place, New Delhi", "Delhi", "India", 28.6315, 77.2167, "Business District"),
    ("Dwarka Sector 12", "Dwarka Sector 12, New Delhi", "Delhi", "India", 28.5921, 77.0460, "Area / Locality"),
    ("Park Street", "Park Street & Esplanade, Kolkata", "West Bengal", "India", 22.5535, 88.3526, "Area / Locality"),
    ("MI Road", "MI Road & C-Scheme, Jaipur", "Rajasthan", "India", 26.9157, 75.8056, "Area / Locality"),
    ("Navrangpura", "Navrangpura & SG Highway, Ahmedabad", "Gujarat", "India", 23.0374, 72.5618, "Area / Locality"),
    ("Panjim", "18th June Road & Miramar, Panaji", "Goa", "India", 15.4909, 73.8278, "City"),
    ("Sector 17", "Sector 17 Plaza, Chandigarh", "Chandigarh", "India", 30.7405, 76.7821, "Area / Locality"),
    ("Gomti Nagar", "Gomti Nagar Vibhuti Khand, Lucknow", "Uttar Pradesh", "India", 26.8542, 81.0017, "Area / Locality"),
    ("Manyata Tech Park", "Manyata Tech Park & Nagawara, Bengaluru", "Karnataka", "India", 13.0451, 77.6203, "Tech Hub"),
    ("IISc Bengaluru", "IISc Campus & Malleshwaram, Bengaluru", "Karnataka", "India", 13.0219, 77.5671, "University / Campus"),
    ("RV College", "RV College of Engineering, Mysuru Rd, Bengaluru", "Karnataka", "India", 12.9237, 77.4987, "College / Campus"),
    ("BMS College", "BMS College & Basavanagudi, Bengaluru", "Karnataka", "India", 12.9410, 77.5655, "College / Campus"),
    ("PES University", "PES University & Banashankari, Bengaluru", "Karnataka", "India", 12.9345, 77.5345, "University / Campus"),
    ("Kempegowda Airport", "Kempegowda International Airport, Devanahalli", "Karnataka", "India", 13.1986, 77.7066, "Airport"),
    ("Gokarna", "Gokarna Main Town & Mahabaleshwar Rd", "Karnataka", "India", 14.5440, 74.3184, "Town"),
    ("Kumta", "Kumta Town & Gibb School Circle", "Karnataka", "India", 14.4285, 74.4189, "Town"),
    ("Karwar", "Karwar Harbour & Govt Engg College", "Karnataka", "India", 14.8185, 74.1416, "City"),
    ("Sirsi", "Sirsi College Rd & Marikamba Circle", "Karnataka", "India", 14.6195, 74.8354, "Town"),
    ("Honnavar", "Honnavar Town & Sharavati Circle", "Karnataka", "India", 14.2797, 74.4439, "Town"),
    ("Udupi", "Udupi City & Sri Krishna Math Rd", "Karnataka", "India", 13.3409, 74.7421, "City"),
    ("Manipal MIT", "Manipal MIT Campus & Tiger Circle", "Karnataka", "India", 13.3525, 74.7928, "University / Campus"),
    ("NITK Surathkal", "NITK Surathkal Campus & Beach", "Karnataka", "India", 13.0108, 74.7943, "University / Campus"),
    ("Shivamogga", "Shivamogga Sahyadri College & City Centre", "Karnataka", "India", 13.9299, 75.5681, "City"),
    ("Dharwad", "Dharwad Karnatak University & Jubilee Circle", "Karnataka", "India", 15.4420, 74.9854, "City"),
    ("Belagavi VTU", "Belagavi VTU & Tilakwadi Campus", "Karnataka", "India", 15.8497, 74.4977, "City"),
    ("Tumakuru SIT", "Tumakuru SIT College & B.H. Road", "Karnataka", "India", 13.3269, 77.1261, "City"),
    ("IIT Bombay", "IIT Bombay & Powai Lake, Mumbai", "Maharashtra", "India", 19.1334, 72.9133, "University / Campus"),
    ("DU North Campus", "Delhi University North Campus, New Delhi", "Delhi", "India", 28.6880, 77.2111, "University / Campus"),
    ("IIT Delhi", "IIT Delhi & Hauz Khas, New Delhi", "Delhi", "India", 28.5450, 77.1926, "University / Campus"),
    ("IIT Madras", "IIT Madras & Adyar, Chennai", "Tamil Nadu", "India", 12.9915, 80.2337, "University / Campus"),
    ("IIIT Hyderabad", "IIIT & Gachibowli Campus, Hyderabad", "Telangana", "India", 17.4455, 78.3489, "University / Campus"),
    ("BHU Varanasi", "BHU Lanka Campus, Varanasi", "Uttar Pradesh", "India", 25.2677, 82.9913, "University / Campus"),
    ("New York Midtown", "Midtown Manhattan, New York", "New York", "United States", 40.7549, -73.9840, "Business District"),
    ("San Francisco SoMa", "SoMa & Market St, San Francisco", "California", "United States", 37.7785, -122.4056, "Tech Hub"),
    ("Toronto Downtown", "Financial District, Toronto", "Ontario", "Canada", 43.6487, -79.3854, "Business District"),
    ("São Paulo Paulista", "Avenida Paulista, São Paulo", "São Paulo", "Brazil", -23.5614, -46.6559, "Business District"),
    ("London Westminster", "Westminster & Soho, Central London", "England", "United Kingdom", 51.5074, -0.1278, "City"),
    ("Paris Châtelet", "Châtelet & Les Halles, Paris", "Île-de-France", "France", 48.8589, 2.3470, "City"),
    ("Berlin Mitte", "Mitte & Alexanderplatz, Berlin", "Berlin", "Germany", 52.5200, 13.4050, "City"),
    ("Zurich Bahnhofstrasse", "Bahnhofstrasse, Zurich", "Zurich", "Switzerland", 47.3769, 8.5417, "City"),
    ("Dubai Downtown", "Downtown Dubai & DIFC, Dubai", "Dubai", "United Arab Emirates", 25.1972, 55.2744, "Business District"),
    ("Riyadh Olaya", "Al Olaya District, Riyadh", "Riyadh", "Saudi Arabia", 24.6949, 46.6852, "Business District"),
    ("Cairo Zamalek", "Zamalek & Tahrir, Cairo", "Cairo", "Egypt", 30.0609, 31.2197, "Area / Locality"),
    ("Johannesburg Sandton", "Sandton CBD, Johannesburg", "Gauteng", "South Africa", -26.1076, 28.0567, "Business District"),
    ("Lagos Victoria Island", "Victoria Island, Lagos", "Lagos", "Nigeria", 6.4281, 3.4219, "Area / Locality"),
    ("Singapore Marina Bay", "Marina Bay & Raffles Place, Singapore", "Central", "Singapore", 1.2834, 103.8607, "Business District"),
    ("Tokyo Shibuya", "Shibuya & Harajuku, Tokyo", "Tokyo", "Japan", 35.6595, 139.7004, "City"),
    ("Seoul Gangnam", "Gangnam Station, Seoul", "Seoul", "South Korea", 37.4979, 127.0276, "Business District"),
    ("Bangkok Siam", "Siam & Sukhumvit, Bangkok", "Bangkok", "Thailand", 13.7462, 100.5347, "Area / Locality"),
    ("Sydney CBD", "Circular Quay & CBD, Sydney", "New South Wales", "Australia", -33.8688, 151.2093, "City"),
)


@router.get("/search", response_model=LocationSearchResponse, summary="Search cities, villages, streets, buildings & coordinates")
def search_locations(
    q: str = Query(default="", min_length=0, max_length=120),
    limit: int = Query(default=12, ge=1, le=20),
    lat: float | None = Query(default=None, ge=-90.0, le=90.0),
    lon: float | None = Query(default=None, ge=-180.0, le=180.0),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> LocationSearchResponse:
    """Resolve mapped areas, India & global hubs, and worldwide villages/roads/buildings."""
    cfg = settings
    query_clean = q.strip()
    query_lower = query_clean.lower()

    existing_areas = list(db.scalars(select(Area)).all())
    existing_keys = {a.area_key for a in existing_areas}

    coord_match = _COORD_RE.match(query_clean)
    if coord_match:
        lat_val = float(coord_match.group(1))
        lon_val = float(coord_match.group(2))
        if -90.0 <= lat_val <= 90.0 and -180.0 <= lon_val <= 180.0:
            cell = quantize_to_cell(lat_val, lon_val, cfg.aggregation_cell_precision_meters)
            place_label = reverse_geocode_place(lat_val, lon_val) if cfg.app_env != "test" else None
            return LocationSearchResponse(
                query=query_clean,
                results=[
                    LocationSearchItem(
                        name=place_label or f"{lat_val:.4f}, {lon_val:.4f}",
                        display_name=place_label or f"Exact Spot ({lat_val:.4f}, {lon_val:.4f})",
                        place_type="Exact Spot",
                        state=cell.area_key,
                        country="GPS Coordinate",
                        latitude=lat_val,
                        longitude=lon_val,
                        source="coordinate",
                        has_coverage_data=cell.area_key in existing_keys,
                    )
                ],
            )

    results: list[LocationSearchItem] = []
    seen_coords: set[tuple[float, float]] = set()

    # 1. Database Mapped Areas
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
                place_type="Mapped Zone",
                state=None,
                country="Coverage Data Available",
                latitude=float(area.centroid_lat),
                longitude=float(area.centroid_lon),
                source="measured_area",
                has_coverage_data=True,
            )
        )
        if len(results) >= limit:
            return LocationSearchResponse(query=query_clean, results=results[:limit])

    # 2. Curated offline-ready India & Global hubs (reserve most slots for live OSM places when searching)
    curated_matches: list[LocationSearchItem] = []
    for name, display_name, state, country, c_lat, c_lon, p_type in CURATED_GLOBAL_LOCATIONS:
        haystack = f"{name} {display_name} {state} {country}".lower()
        if query_lower and query_lower not in haystack:
            continue
        coord_key = (round(c_lat, 3), round(c_lon, 3))
        if coord_key in seen_coords:
            continue
        seen_coords.add(coord_key)
        cell = quantize_to_cell(c_lat, c_lon, cfg.aggregation_cell_precision_meters)
        curated_matches.append(
            LocationSearchItem(
                name=name,
                display_name=display_name,
                place_type=p_type,
                state=state,
                country=country,
                latitude=c_lat,
                longitude=c_lon,
                source="curated",
                has_coverage_data=cell.area_key in existing_keys,
            )
        )

    curated_initial_cap = min(3, len(curated_matches)) if query_clean else len(curated_matches)
    for item in curated_matches[:curated_initial_cap]:
        results.append(item)
        if len(results) >= limit:
            break

    # 3. Live OSM Photon + Nominatim search for ANY village, street, building, campus, or city
    if len(results) < limit and len(query_clean) >= 2 and cfg.app_env != "test":
        for remote in search_osm_places(query_clean, limit=limit, lat=lat, lon=lon):
            coord_key = (round(remote.latitude, 3), round(remote.longitude, 3))
            if coord_key in seen_coords:
                continue
            seen_coords.add(coord_key)
            cell = quantize_to_cell(remote.latitude, remote.longitude, cfg.aggregation_cell_precision_meters)
            remote.has_coverage_data = cell.area_key in existing_keys
            results.append(remote)
            if len(results) >= limit:
                break

    # 4. Top up with remaining curated matches if live search returned fewer items
    if len(results) < limit:
        for item in curated_matches[curated_initial_cap:]:
            results.append(item)
            if len(results) >= limit:
                break

    return LocationSearchResponse(query=query_clean, results=results[:limit])
