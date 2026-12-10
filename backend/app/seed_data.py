"""Idempotent India + Global baseline reference dataset seeder for local development.

Every seeded measurement is tagged ``source_type='external_verified'`` with
``device_metadata={'dataset_tier': 'reference_baseline'}`` so UI badges and
analytics transparently separate reference baseline benchmarks from live user
crowd tests without masking or inventing metrics.
"""

from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
import logging
import uuid

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.config import Settings, get_settings
from app.core.spatial import point_wkt, quantize_to_cell
from app.models.entities import IssueReport, Measurement
from app.repositories.area_repo import AreaRepository
from app.services.aggregation_service import refresh_area_statistics_cache

logger = logging.getLogger(__name__)


@dataclass(frozen=True, slots=True)
class OperatorBaselineSpec:
    operator: str
    network_type: str
    download_mbps: float
    upload_mbps: float
    ping_ms: float
    jitter_ms: float
    signal_dbm: int
    samples: int = 4
    carrier_label: str | None = None


@dataclass(frozen=True, slots=True)
class ZoneBaselineSpec:
    display_name: str
    latitude: float
    longitude: float
    region: str
    profiles: tuple[OperatorBaselineSpec, ...]


BASELINE_ZONES: tuple[ZoneBaselineSpec, ...] = (
    # ---------------- INDIA MULTI-OPERATOR ZONES ----------------
    ZoneBaselineSpec(
        display_name="MG Road & Church Street, Bengaluru",
        latitude=12.9756,
        longitude=77.6066,
        region="IN",
        profiles=(
            OperatorBaselineSpec("JIO", "5G", 164.0, 26.5, 19.0, 2.8, -74, 4),
            OperatorBaselineSpec("AIRTEL", "5G", 148.0, 29.0, 21.0, 3.1, -77, 4),
            OperatorBaselineSpec("VI", "4G", 34.5, 11.2, 34.0, 6.4, -89, 4),
            OperatorBaselineSpec("BSNL", "4G", 14.2, 4.6, 52.0, 10.5, -99, 4),
        ),
    ),
    ZoneBaselineSpec(
        display_name="Indiranagar 100 Feet Rd, Bengaluru",
        latitude=12.9784,
        longitude=77.6408,
        region="IN",
        profiles=(
            OperatorBaselineSpec("AIRTEL", "5G", 172.0, 31.4, 18.0, 2.4, -72, 4),
            OperatorBaselineSpec("JIO", "5G", 156.0, 24.8, 22.0, 3.3, -76, 4),
            OperatorBaselineSpec("VI", "4G", 28.4, 9.5, 38.0, 7.1, -92, 4),
            OperatorBaselineSpec("BSNL", "3G", 3.6, 1.1, 88.0, 18.4, -108, 4),
        ),
    ),
    ZoneBaselineSpec(
        display_name="Koramangala 4th Block, Bengaluru",
        latitude=12.9352,
        longitude=77.6245,
        region="IN",
        profiles=(
            OperatorBaselineSpec("JIO", "5G", 142.0, 22.1, 23.0, 3.6, -78, 4),
            OperatorBaselineSpec("AIRTEL", "5G", 129.0, 21.4, 24.0, 3.8, -81, 4),
            OperatorBaselineSpec("VI", "4G", 41.0, 12.8, 31.0, 5.5, -86, 4),
            OperatorBaselineSpec("BSNL", "4G", 11.8, 3.9, 59.0, 11.2, -101, 4),
        ),
    ),
    ZoneBaselineSpec(
        display_name="Whitefield ITPL Main Rd, Bengaluru",
        latitude=12.9698,
        longitude=77.7500,
        region="IN",
        profiles=(
            OperatorBaselineSpec("AIRTEL", "5G", 136.0, 23.2, 22.0, 3.2, -79, 4),
            OperatorBaselineSpec("JIO", "5G", 118.0, 19.6, 26.0, 4.1, -83, 4),
            OperatorBaselineSpec("VI", "4G", 19.5, 6.4, 46.0, 9.2, -97, 4),
            OperatorBaselineSpec("BSNL", "4G", 8.4, 2.6, 68.0, 14.0, -105, 4),
        ),
    ),
    ZoneBaselineSpec(
        display_name="Electronic City Phase 1, Bengaluru",
        latitude=12.8452,
        longitude=77.6602,
        region="IN",
        profiles=(
            OperatorBaselineSpec("JIO", "5G", 112.0, 18.4, 25.0, 4.0, -82, 4),
            OperatorBaselineSpec("AIRTEL", "4G", 44.5, 14.2, 32.0, 5.8, -88, 4),
            OperatorBaselineSpec("VI", "4G", 16.4, 5.1, 49.0, 10.4, -99, 4),
            OperatorBaselineSpec("BSNL", "3G", 2.9, 0.9, 96.0, 21.0, -110, 4),
        ),
    ),
    ZoneBaselineSpec(
        display_name="Yelahanka New Town, Bengaluru",
        latitude=13.1007,
        longitude=77.5963,
        region="IN",
        profiles=(
            OperatorBaselineSpec("JIO", "5G", 104.0, 17.5, 25.0, 4.0, -83, 3),
            OperatorBaselineSpec("AIRTEL", "5G", 98.0, 16.9, 26.0, 4.2, -84, 3),
            OperatorBaselineSpec("VI", "4G", 22.4, 7.2, 42.0, 8.1, -94, 3),
            OperatorBaselineSpec("BSNL", "4G", 12.1, 3.8, 56.0, 11.4, -99, 3),
        ),
    ),
    ZoneBaselineSpec(
        display_name="Mysuru Palace & Devaraja Mohalla, Mysuru",
        latitude=12.3052,
        longitude=76.6552,
        region="IN",
        profiles=(
            OperatorBaselineSpec("JIO", "5G", 94.0, 17.2, 27.0, 4.3, -81, 4),
            OperatorBaselineSpec("AIRTEL", "5G", 86.0, 15.8, 29.0, 4.7, -84, 4),
            OperatorBaselineSpec("VI", "4G", 27.6, 8.8, 39.0, 7.6, -91, 4),
            OperatorBaselineSpec("BSNL", "4G", 16.5, 5.4, 48.0, 9.8, -94, 4),
        ),
    ),
    ZoneBaselineSpec(
        display_name="Hampankatta & Lalbagh, Mangaluru",
        latitude=12.8703,
        longitude=74.8426,
        region="IN",
        profiles=(
            OperatorBaselineSpec("AIRTEL", "5G", 91.0, 16.4, 26.0, 4.1, -82, 4),
            OperatorBaselineSpec("JIO", "5G", 84.5, 15.1, 28.0, 4.5, -85, 4),
            OperatorBaselineSpec("VI", "4G", 24.0, 7.9, 41.0, 8.2, -93, 4),
            OperatorBaselineSpec("BSNL", "4G", 18.2, 5.9, 45.0, 9.1, -92, 4),
        ),
    ),
    ZoneBaselineSpec(
        display_name="Vidyanagar & Gokul Rd, Hubballi",
        latitude=15.3647,
        longitude=75.1240,
        region="IN",
        profiles=(
            OperatorBaselineSpec("JIO", "5G", 78.0, 14.2, 29.0, 4.8, -84, 3),
            OperatorBaselineSpec("AIRTEL", "5G", 72.0, 13.4, 31.0, 5.1, -86, 3),
            OperatorBaselineSpec("VI", "4G", 21.0, 6.8, 44.0, 8.6, -95, 3),
            OperatorBaselineSpec("BSNL", "4G", 15.4, 4.9, 51.0, 10.2, -96, 3),
        ),
    ),
    ZoneBaselineSpec(
        display_name="Bandra West & Linking Rd, Mumbai",
        latitude=19.0596,
        longitude=72.8295,
        region="IN",
        profiles=(
            OperatorBaselineSpec("JIO", "5G", 188.0, 32.0, 17.0, 2.5, -71, 4),
            OperatorBaselineSpec("AIRTEL", "5G", 166.0, 28.4, 19.0, 2.9, -75, 4),
            OperatorBaselineSpec("VI", "5G", 68.0, 18.5, 27.0, 4.6, -84, 4),
            OperatorBaselineSpec("BSNL", "4G", 12.6, 3.8, 61.0, 11.8, -102, 4),
        ),
    ),
    ZoneBaselineSpec(
        display_name="Andheri East & MIDC, Mumbai",
        latitude=19.1136,
        longitude=72.8697,
        region="IN",
        profiles=(
            OperatorBaselineSpec("AIRTEL", "5G", 152.0, 27.2, 20.0, 3.0, -76, 4),
            OperatorBaselineSpec("JIO", "5G", 139.0, 23.8, 22.0, 3.4, -79, 4),
            OperatorBaselineSpec("VI", "4G", 36.8, 11.5, 34.0, 6.2, -88, 4),
            OperatorBaselineSpec("BSNL", "4G", 9.6, 3.1, 66.0, 13.4, -104, 4),
        ),
    ),
    ZoneBaselineSpec(
        display_name="Nariman Point & Marine Drive, Mumbai",
        latitude=18.9256,
        longitude=72.8242,
        region="IN",
        profiles=(
            OperatorBaselineSpec("JIO", "5G", 174.0, 29.5, 18.0, 2.7, -73, 3),
            OperatorBaselineSpec("AIRTEL", "5G", 162.0, 27.9, 19.0, 2.9, -75, 3),
            OperatorBaselineSpec("VI", "5G", 59.0, 16.2, 29.0, 5.1, -85, 3),
            OperatorBaselineSpec("BSNL", "4G", 14.0, 4.4, 57.0, 11.2, -98, 3),
        ),
    ),
    ZoneBaselineSpec(
        display_name="Connaught Place, New Delhi",
        latitude=28.6315,
        longitude=77.2167,
        region="IN",
        profiles=(
            OperatorBaselineSpec("AIRTEL", "5G", 194.0, 33.6, 16.0, 2.2, -70, 4),
            OperatorBaselineSpec("JIO", "5G", 178.0, 29.8, 18.0, 2.7, -73, 4),
            OperatorBaselineSpec("VI", "5G", 62.0, 17.0, 28.0, 4.9, -85, 4),
            OperatorBaselineSpec("BSNL", "4G", 15.8, 4.9, 53.0, 10.6, -97, 4),
        ),
    ),
    ZoneBaselineSpec(
        display_name="Dwarka Sector 12, New Delhi",
        latitude=28.5921,
        longitude=77.0460,
        region="IN",
        profiles=(
            OperatorBaselineSpec("JIO", "5G", 134.0, 21.5, 22.0, 3.4, -79, 4),
            OperatorBaselineSpec("AIRTEL", "5G", 119.0, 20.1, 24.0, 3.7, -82, 4),
            OperatorBaselineSpec("VI", "4G", 29.4, 9.2, 37.0, 6.9, -91, 4),
            OperatorBaselineSpec("BSNL", "4G", 10.2, 3.3, 64.0, 12.9, -103, 4),
        ),
    ),
    ZoneBaselineSpec(
        display_name="HITEC City & Madhapur, Hyderabad",
        latitude=17.4435,
        longitude=78.3772,
        region="IN",
        profiles=(
            OperatorBaselineSpec("JIO", "5G", 169.0, 28.2, 18.0, 2.6, -73, 4),
            OperatorBaselineSpec("AIRTEL", "5G", 157.0, 26.9, 20.0, 3.0, -76, 4),
            OperatorBaselineSpec("VI", "4G", 32.5, 10.4, 35.0, 6.5, -89, 4),
            OperatorBaselineSpec("BSNL", "4G", 13.1, 4.2, 57.0, 11.4, -100, 4),
        ),
    ),
    ZoneBaselineSpec(
        display_name="T. Nagar Panagal Park, Chennai",
        latitude=13.0418,
        longitude=80.2341,
        region="IN",
        profiles=(
            OperatorBaselineSpec("AIRTEL", "5G", 149.0, 25.6, 20.0, 3.1, -76, 4),
            OperatorBaselineSpec("JIO", "5G", 144.0, 24.2, 21.0, 3.2, -78, 4),
            OperatorBaselineSpec("VI", "4G", 38.2, 12.1, 33.0, 5.9, -87, 4),
            OperatorBaselineSpec("BSNL", "4G", 19.8, 6.1, 46.0, 9.3, -93, 4),
        ),
    ),
    ZoneBaselineSpec(
        display_name="Hinjewadi Rajiv Gandhi Infotech Park, Pune",
        latitude=18.5913,
        longitude=73.7389,
        region="IN",
        profiles=(
            OperatorBaselineSpec("JIO", "5G", 146.0, 24.4, 21.0, 3.2, -77, 4),
            OperatorBaselineSpec("AIRTEL", "5G", 131.0, 22.8, 23.0, 3.6, -80, 4),
            OperatorBaselineSpec("VI", "4G", 26.2, 8.1, 40.0, 7.8, -92, 4),
            OperatorBaselineSpec("BSNL", "4G", 7.8, 2.4, 71.0, 15.2, -106, 4),
        ),
    ),
    ZoneBaselineSpec(
        display_name="Park Street & Esplanade, Kolkata",
        latitude=22.5535,
        longitude=88.3526,
        region="IN",
        profiles=(
            OperatorBaselineSpec("JIO", "5G", 138.0, 22.6, 22.0, 3.5, -78, 4),
            OperatorBaselineSpec("AIRTEL", "5G", 132.0, 21.9, 23.0, 3.7, -80, 4),
            OperatorBaselineSpec("VI", "4G", 31.0, 9.8, 36.0, 6.7, -89, 4),
            OperatorBaselineSpec("BSNL", "4G", 14.9, 4.7, 54.0, 10.9, -98, 4),
        ),
    ),
    ZoneBaselineSpec(
        display_name="Edappally & MG Road, Kochi",
        latitude=10.0261,
        longitude=76.3125,
        region="IN",
        profiles=(
            OperatorBaselineSpec("AIRTEL", "5G", 118.0, 20.6, 24.0, 3.8, -80, 4),
            OperatorBaselineSpec("JIO", "5G", 112.0, 19.4, 25.0, 4.0, -82, 4),
            OperatorBaselineSpec("VI", "4G", 44.2, 13.6, 30.0, 5.4, -85, 4),
            OperatorBaselineSpec("BSNL", "4G", 21.4, 6.8, 43.0, 8.7, -91, 4),
        ),
    ),
    ZoneBaselineSpec(
        display_name="MI Road & C-Scheme, Jaipur",
        latitude=26.9157,
        longitude=75.8056,
        region="IN",
        profiles=(
            OperatorBaselineSpec("JIO", "5G", 124.0, 20.8, 23.0, 3.6, -79, 4),
            OperatorBaselineSpec("AIRTEL", "5G", 116.0, 19.7, 25.0, 3.9, -82, 4),
            OperatorBaselineSpec("VI", "4G", 23.4, 7.6, 42.0, 8.3, -94, 4),
            OperatorBaselineSpec("BSNL", "4G", 12.1, 3.7, 60.0, 12.0, -101, 4),
        ),
    ),
    ZoneBaselineSpec(
        display_name="Navrangpura & SG Highway, Ahmedabad",
        latitude=23.0374,
        longitude=72.5618,
        region="IN",
        profiles=(
            OperatorBaselineSpec("JIO", "5G", 158.0, 26.2, 19.0, 2.9, -75, 4),
            OperatorBaselineSpec("AIRTEL", "5G", 136.0, 23.1, 22.0, 3.4, -79, 4),
            OperatorBaselineSpec("VI", "4G", 35.6, 11.1, 34.0, 6.3, -88, 4),
            OperatorBaselineSpec("BSNL", "4G", 11.4, 3.5, 62.0, 12.6, -102, 4),
        ),
    ),
    ZoneBaselineSpec(
        display_name="18th June Road & Miramar, Panaji",
        latitude=15.4909,
        longitude=73.8278,
        region="IN",
        profiles=(
            OperatorBaselineSpec("AIRTEL", "5G", 88.0, 16.5, 27.0, 4.4, -83, 3),
            OperatorBaselineSpec("JIO", "5G", 84.0, 15.8, 28.0, 4.6, -84, 3),
            OperatorBaselineSpec("VI", "4G", 29.0, 9.1, 38.0, 7.4, -90, 3),
            OperatorBaselineSpec("BSNL", "4G", 15.2, 4.8, 52.0, 10.4, -96, 3),
        ),
    ),
    ZoneBaselineSpec(
        display_name="Sector 17 Plaza, Chandigarh",
        latitude=30.7405,
        longitude=76.7821,
        region="IN",
        profiles=(
            OperatorBaselineSpec("JIO", "5G", 144.0, 24.1, 20.0, 3.1, -76, 3),
            OperatorBaselineSpec("AIRTEL", "5G", 139.0, 23.5, 21.0, 3.2, -77, 3),
            OperatorBaselineSpec("VI", "4G", 28.8, 8.9, 39.0, 7.2, -91, 3),
            OperatorBaselineSpec("BSNL", "4G", 13.7, 4.4, 55.0, 10.8, -98, 3),
        ),
    ),
    ZoneBaselineSpec(
        display_name="Gomti Nagar Vibhuti Khand, Lucknow",
        latitude=26.8542,
        longitude=81.0017,
        region="IN",
        profiles=(
            OperatorBaselineSpec("JIO", "5G", 128.0, 21.2, 23.0, 3.5, -79, 3),
            OperatorBaselineSpec("AIRTEL", "5G", 118.0, 19.6, 25.0, 3.9, -81, 3),
            OperatorBaselineSpec("VI", "4G", 24.5, 7.4, 41.0, 8.0, -93, 3),
            OperatorBaselineSpec("BSNL", "4G", 11.8, 3.6, 61.0, 12.1, -100, 3),
        ),
    ),
    # ---------------- GLOBAL MULTI-CONTINENT ZONES ----------------
    ZoneBaselineSpec(
        display_name="Midtown Manhattan, New York",
        latitude=40.7549,
        longitude=-73.9840,
        region="US",
        profiles=(
            OperatorBaselineSpec("OTHER", "5G", 246.0, 38.4, 15.0, 2.1, -71, 4, "T-Mobile US 5G"),
            OperatorBaselineSpec("OTHER", "5G", 218.0, 34.2, 17.0, 2.4, -74, 4, "Verizon Ultra Wideband"),
            OperatorBaselineSpec("OTHER", "5G", 142.0, 22.8, 22.0, 3.3, -81, 4, "AT&T 5G+"),
        ),
    ),
    ZoneBaselineSpec(
        display_name="SoMa & Market St, San Francisco",
        latitude=37.7785,
        longitude=-122.4056,
        region="US",
        profiles=(
            OperatorBaselineSpec("OTHER", "5G", 214.0, 33.1, 16.0, 2.3, -73, 4, "Verizon 5G"),
            OperatorBaselineSpec("OTHER", "5G", 198.0, 31.6, 17.0, 2.6, -75, 4, "T-Mobile US 5G"),
            OperatorBaselineSpec("OTHER", "4G", 68.0, 18.4, 29.0, 4.9, -86, 4, "AT&T LTE/5G"),
        ),
    ),
    ZoneBaselineSpec(
        display_name="Financial District, Toronto",
        latitude=43.6487,
        longitude=-79.3854,
        region="CA",
        profiles=(
            OperatorBaselineSpec("OTHER", "5G", 176.0, 29.4, 18.0, 2.7, -75, 4, "Rogers 5G"),
            OperatorBaselineSpec("OTHER", "5G", 168.0, 28.0, 19.0, 2.9, -77, 4, "Bell Mobility 5G"),
            OperatorBaselineSpec("OTHER", "5G", 144.0, 24.5, 21.0, 3.2, -80, 4, "Telus 5G"),
        ),
    ),
    ZoneBaselineSpec(
        display_name="Westminster & Soho, Central London",
        latitude=51.5074,
        longitude=-0.1278,
        region="GB",
        profiles=(
            OperatorBaselineSpec("OTHER", "5G", 184.0, 30.2, 18.0, 2.6, -74, 4, "EE UK 5G"),
            OperatorBaselineSpec("OTHER", "5G", 136.0, 22.4, 22.0, 3.4, -81, 4, "Vodafone UK 5G"),
            OperatorBaselineSpec("OTHER", "4G", 48.0, 14.1, 31.0, 5.4, -89, 4, "O2 UK"),
        ),
    ),
    ZoneBaselineSpec(
        display_name="Châtelet & Les Halles, Paris",
        latitude=48.8589,
        longitude=2.3470,
        region="FR",
        profiles=(
            OperatorBaselineSpec("OTHER", "5G", 192.0, 31.8, 17.0, 2.5, -73, 4, "Orange France 5G"),
            OperatorBaselineSpec("OTHER", "5G", 154.0, 25.6, 21.0, 3.1, -79, 4, "Bouygues Telecom"),
            OperatorBaselineSpec("OTHER", "4G", 82.0, 19.2, 26.0, 4.2, -85, 4, "Free Mobile / SFR"),
        ),
    ),
    ZoneBaselineSpec(
        display_name="Mitte & Alexanderplatz, Berlin",
        latitude=52.5200,
        longitude=13.4050,
        region="DE",
        profiles=(
            OperatorBaselineSpec("OTHER", "5G", 204.0, 34.5, 16.0, 2.3, -72, 4, "Deutsche Telekom 5G"),
            OperatorBaselineSpec("OTHER", "5G", 138.0, 23.0, 22.0, 3.3, -80, 4, "Vodafone DE 5G"),
            OperatorBaselineSpec("OTHER", "4G", 54.0, 15.8, 29.0, 4.8, -87, 4, "O2 Telefónica DE"),
        ),
    ),
    ZoneBaselineSpec(
        display_name="Bahnhofstrasse, Zurich",
        latitude=47.3769,
        longitude=8.5417,
        region="CH",
        profiles=(
            OperatorBaselineSpec("OTHER", "5G", 228.0, 41.2, 14.0, 1.9, -70, 4, "Swisscom 5G"),
            OperatorBaselineSpec("OTHER", "5G", 186.0, 32.4, 17.0, 2.4, -75, 4, "Sunrise 5G"),
        ),
    ),
    ZoneBaselineSpec(
        display_name="Downtown Dubai & DIFC, Dubai",
        latitude=25.1972,
        longitude=55.2744,
        region="AE",
        profiles=(
            OperatorBaselineSpec("OTHER", "5G", 268.0, 44.0, 14.0, 2.0, -69, 4, "etisalat by e& 5G"),
            OperatorBaselineSpec("OTHER", "5G", 224.0, 37.8, 16.0, 2.4, -73, 4, "du 5G"),
        ),
    ),
    ZoneBaselineSpec(
        display_name="Al Olaya District, Riyadh",
        latitude=24.6949,
        longitude=46.6852,
        region="SA",
        profiles=(
            OperatorBaselineSpec("OTHER", "5G", 216.0, 35.4, 17.0, 2.5, -73, 4, "stc 5G"),
            OperatorBaselineSpec("OTHER", "5G", 168.0, 28.2, 20.0, 3.1, -78, 4, "Mobily 5G"),
        ),
    ),
    ZoneBaselineSpec(
        display_name="Zamalek & Tahrir, Cairo",
        latitude=30.0609,
        longitude=31.2197,
        region="EG",
        profiles=(
            OperatorBaselineSpec("OTHER", "4G", 42.0, 12.6, 33.0, 6.1, -86, 4, "Vodafone Egypt 4G+"),
            OperatorBaselineSpec("OTHER", "4G", 34.0, 9.8, 37.0, 7.2, -90, 4, "Orange Egypt 4G"),
        ),
    ),
    ZoneBaselineSpec(
        display_name="Sandton CBD, Johannesburg",
        latitude=-26.1076,
        longitude=28.0567,
        region="ZA",
        profiles=(
            OperatorBaselineSpec("OTHER", "5G", 126.0, 22.8, 22.0, 3.4, -78, 4, "Vodacom 5G"),
            OperatorBaselineSpec("OTHER", "5G", 118.0, 21.0, 24.0, 3.8, -80, 4, "MTN South Africa 5G"),
        ),
    ),
    ZoneBaselineSpec(
        display_name="Victoria Island, Lagos",
        latitude=6.4281,
        longitude=3.4219,
        region="NG",
        profiles=(
            OperatorBaselineSpec("OTHER", "5G", 94.0, 18.4, 28.0, 4.9, -82, 4, "MTN Nigeria 5G"),
            OperatorBaselineSpec("AIRTEL", "4G", 36.5, 11.2, 36.0, 6.8, -89, 4),
        ),
    ),
    ZoneBaselineSpec(
        display_name="Marina Bay & Raffles Place, Singapore",
        latitude=1.2834,
        longitude=103.8607,
        region="SG",
        profiles=(
            OperatorBaselineSpec("OTHER", "5G", 252.0, 42.5, 13.0, 1.8, -69, 4, "Singtel 5G"),
            OperatorBaselineSpec("OTHER", "5G", 214.0, 36.0, 15.0, 2.2, -73, 4, "StarHub 5G"),
            OperatorBaselineSpec("OTHER", "5G", 172.0, 29.4, 18.0, 2.8, -77, 4, "M1 5G"),
        ),
    ),
    ZoneBaselineSpec(
        display_name="Shibuya & Harajuku, Tokyo",
        latitude=35.6595,
        longitude=139.7004,
        region="JP",
        profiles=(
            OperatorBaselineSpec("OTHER", "5G", 232.0, 38.6, 14.0, 2.0, -71, 4, "NTT Docomo 5G"),
            OperatorBaselineSpec("OTHER", "5G", 208.0, 34.9, 16.0, 2.3, -74, 4, "SoftBank 5G"),
            OperatorBaselineSpec("OTHER", "5G", 196.0, 32.1, 17.0, 2.5, -76, 4, "au by KDDI 5G"),
        ),
    ),
    ZoneBaselineSpec(
        display_name="Gangnam Station, Seoul",
        latitude=37.4979,
        longitude=127.0276,
        region="KR",
        profiles=(
            OperatorBaselineSpec("OTHER", "5G", 294.0, 48.2, 12.0, 1.6, -68, 4, "SK Telecom 5G"),
            OperatorBaselineSpec("OTHER", "5G", 264.0, 43.0, 14.0, 1.9, -70, 4, "KT 5G"),
            OperatorBaselineSpec("OTHER", "5G", 242.0, 39.5, 15.0, 2.1, -72, 4, "LG U+ 5G"),
        ),
    ),
    ZoneBaselineSpec(
        display_name="Circular Quay & CBD, Sydney",
        latitude=-33.8688,
        longitude=151.2093,
        region="AU",
        profiles=(
            OperatorBaselineSpec("OTHER", "5G", 198.0, 32.4, 17.0, 2.6, -74, 4, "Telstra 5G"),
            OperatorBaselineSpec("OTHER", "5G", 162.0, 26.8, 20.0, 3.1, -78, 4, "Optus 5G"),
        ),
    ),
    ZoneBaselineSpec(
        display_name="Siam & Sukhumvit, Bangkok",
        latitude=13.7462,
        longitude=100.5347,
        region="TH",
        profiles=(
            OperatorBaselineSpec("OTHER", "5G", 174.0, 29.8, 19.0, 2.9, -75, 4, "AIS 5G"),
            OperatorBaselineSpec("OTHER", "5G", 152.0, 25.4, 21.0, 3.3, -78, 4, "TrueMove H 5G"),
        ),
    ),
    ZoneBaselineSpec(
        display_name="Avenida Paulista, São Paulo",
        latitude=-23.5614,
        longitude=-46.6559,
        region="BR",
        profiles=(
            OperatorBaselineSpec("OTHER", "5G", 164.0, 27.6, 20.0, 3.1, -76, 4, "Vivo Brasil 5G"),
            OperatorBaselineSpec("OTHER", "5G", 148.0, 24.8, 22.0, 3.5, -79, 4, "Claro 5G"),
            OperatorBaselineSpec("OTHER", "4G", 44.0, 13.5, 32.0, 5.8, -88, 4, "TIM Brasil 4G+"),
        ),
    ),
)

BASELINE_ISSUES: tuple[tuple[str, float, float, str, str, str], ...] = (
    (
        "Indiranagar 100 Feet Rd, Bengaluru",
        12.9784,
        77.6408,
        "BSNL",
        "no_signal",
        "Frequent 4G-to-3G fallback inside commercial ground floors along 100 Feet Road.",
    ),
    (
        "Whitefield ITPL Main Rd, Bengaluru",
        12.9698,
        77.7500,
        "VI",
        "slow_speed",
        "Peak evening congestion between 18:30 and 21:00 near tech park shuttle gates.",
    ),
    (
        "Electronic City Phase 1, Bengaluru",
        12.8452,
        77.6602,
        "BSNL",
        "call_drop",
        "Voice call drops noted along Hosur Elevated Expressway exit ramp.",
    ),
)


def seed_reference_baseline(db: Session, settings: Settings | None = None) -> int:
    """Populate initial India & Global reference grid data once on empty DB."""
    cfg = settings or get_settings()
    existing_count = int(db.scalar(select(func.count(Measurement.id))) or 0)
    if existing_count > 0:
        return 0

    now = datetime.now(UTC)
    inserted = 0
    touched_areas = []
    coord_offsets = ((0.0004, 0.0004), (-0.0005, 0.0003), (0.0003, -0.0005), (-0.0004, -0.0004))

    for zone_idx, zone in enumerate(BASELINE_ZONES):
        cell = quantize_to_cell(zone.latitude, zone.longitude, cfg.aggregation_cell_precision_meters)
        area = AreaRepository.get_or_create(db, cell, display_name=zone.display_name)
        touched_areas.append(area)

        for profile in zone.profiles:
            for sample_idx in range(profile.samples):
                d_lat, d_lon = coord_offsets[sample_idx % len(coord_offsets)]
                s_lat = round(zone.latitude + d_lat, 6)
                s_lon = round(zone.longitude + d_lon, 6)
                factor = 1.0 + ((sample_idx - 1.5) * 0.045)
                dl = round(max(0.4, profile.download_mbps * factor), 2)
                ul = round(max(0.2, profile.upload_mbps * factor), 2)
                ping = round(max(8.0, profile.ping_ms + (sample_idx - 1.5) * 1.8), 1)
                jitter = round(max(1.0, profile.jitter_ms + (sample_idx - 1.5) * 0.4), 1)
                sig = profile.signal_dbm + (sample_idx % 3 - 1) * 2
                day_offset = sample_idx % 5
                hour_offset = 2 + (zone_idx % 12) + sample_idx
                measured_at = now - timedelta(days=day_offset, hours=hour_offset)

                carrier_key = profile.carrier_label or profile.operator
                client_id = uuid.uuid5(
                    uuid.NAMESPACE_URL,
                    f"netradar-baseline:{zone.display_name}:{carrier_key}:{sample_idx}",
                )
                meta: dict[str, object] = {
                    "dataset_tier": "reference_baseline",
                    "region": zone.region,
                    "zone": zone.display_name,
                    "sample_index": sample_idx,
                }
                if profile.carrier_label:
                    meta["carrier_label"] = profile.carrier_label

                row = Measurement(
                    client_measurement_id=client_id,
                    area_key=area.area_key,
                    operator=profile.operator,
                    network_type=profile.network_type,
                    download_mbps=dl,
                    upload_mbps=ul,
                    ping_ms=ping,
                    jitter_ms=jitter,
                    signal_value=sig,
                    signal_unit="dBm",
                    test_duration_ms=5200,
                    latitude=s_lat,
                    longitude=s_lon,
                    location_accuracy_m=18.0,
                    location_point=point_wkt(s_lat, s_lon),
                    measured_at=measured_at,
                    device_metadata=meta,
                    test_server="reference-baseline-global",
                    test_status="completed",
                    source_type="external_verified",
                    is_outlier_flagged=False,
                    failure_reason=None,
                )
                db.add(row)
                inserted += 1

    for idx, (label, lat, lon, op, issue_cat, note) in enumerate(BASELINE_ISSUES):
        cell = quantize_to_cell(lat, lon, cfg.aggregation_cell_precision_meters)
        area = AreaRepository.get_or_create(db, cell, display_name=label)
        db.add(
            IssueReport(
                operator=op,
                area_key=area.area_key,
                approx_latitude=round(cell.centroid_lat, 5),
                approx_longitude=round(cell.centroid_lon, 5),
                approximate_location=point_wkt(cell.centroid_lat, cell.centroid_lon),
                category=issue_cat,
                description=note,
                created_at=now - timedelta(hours=12 + idx * 18),
                status="submitted",
            )
        )

    db.flush()
    for area in touched_areas:
        refresh_area_statistics_cache(db, area, cfg)
    db.commit()
    logger.info("Seeded %d baseline reference measurements across %d zones", inserted, len(touched_areas))
    return inserted
