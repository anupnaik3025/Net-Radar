"""Integration tests for ingestion, validation, aggregation, comparison, nearby search, and speed test."""

from datetime import UTC, datetime, timedelta
import uuid


def _make_measurement(
    *,
    operator: str = "JIO",
    network_type: str = "5G",
    download_mbps: float | None = 42.5,
    upload_mbps: float | None = 11.2,
    ping_ms: float | None = 28.0,
    jitter_ms: float | None = 4.2,
    lat: float | None = 12.9716,
    lon: float | None = 77.5946,
    accuracy_m: float | None = 18.0,
    measured_at: datetime | None = None,
    test_status: str = "completed",
    source_type: str = "web_app",
    client_id: str | None = None,
    consent_granted: bool = True,
    signal_value: int | None = None,
) -> dict:
    ts = (measured_at or datetime.now(UTC) - timedelta(minutes=5)).isoformat()
    payload = {
        "client_measurement_id": client_id or str(uuid.uuid4()),
        "operator": operator,
        "network_type": network_type,
        "download_mbps": download_mbps,
        "upload_mbps": upload_mbps,
        "ping_ms": ping_ms,
        "jitter_ms": jitter_ms,
        "test_duration_ms": 6200,
        "latitude": lat,
        "longitude": lon,
        "location_accuracy_m": accuracy_m,
        "measured_at": ts,
        "test_server": "http://localhost:8000/api/v1/speedtest",
        "test_status": test_status,
        "source_type": source_type,
        "consent_granted": consent_granted,
    }
    if signal_value is not None:
        payload["signal_value"] = signal_value
        payload["signal_unit"] = "dBm"
    return payload


def test_health_endpoint_reports_sqlite_fallback(client):
    resp = client.get("/api/v1/health")
    assert resp.status_code == 200
    body = resp.json()
    assert body["status"] == "ok"
    assert body["database_connected"] is True
    assert body["database_mode"] == "sqlite_fallback"


def test_valid_measurement_stored_and_queried(client):
    payload = _make_measurement(operator="AIRTEL", network_type="4G", download_mbps=31.4)
    create_resp = client.post("/api/v1/measurements", json=payload)
    assert create_resp.status_code == 201
    created = create_resp.json()
    assert created["operator"] == "AIRTEL"
    assert created["area_key"] is not None
    assert created["duplicate_ignored"] is False

    list_resp = client.get("/api/v1/measurements", params={"operator": "AIRTEL"})
    assert list_resp.status_code == 200
    listed = list_resp.json()
    assert listed["total"] == 1
    assert listed["items"][0]["client_measurement_id"] == payload["client_measurement_id"]
    assert listed["items"][0]["measured_at"].endswith(("Z", "+00:00"))
    assert listed["items"][0]["received_at"].endswith(("Z", "+00:00"))


def test_invalid_inputs_and_missing_consent_rejected(client):
    # Invalid latitude
    bad_lat = _make_measurement(lat=120.0)
    r1 = client.post("/api/v1/measurements", json=bad_lat)
    assert r1.status_code == 422
    assert r1.json()["error"]["code"] == "VALIDATION_ERROR"

    # Negative download speed
    neg_dl = _make_measurement(download_mbps=-5.0)
    assert client.post("/api/v1/measurements", json=neg_dl).status_code == 422

    # Unpaired coordinate
    unpaired = _make_measurement(lat=12.97, lon=None)
    assert client.post("/api/v1/measurements", json=unpaired).status_code == 422

    # Future timestamp beyond clock skew
    future_ts = _make_measurement(measured_at=datetime.now(UTC) + timedelta(hours=2))
    assert client.post("/api/v1/measurements", json=future_ts).status_code == 422

    # Missing explicit consent
    no_consent = _make_measurement(consent_granted=False)
    assert client.post("/api/v1/measurements", json=no_consent).status_code == 422


def test_low_sample_area_shows_insufficient_data_and_suppresses_medians(client):
    # Only 2 measurements (< min_samples_for_area_display=3)
    for _ in range(2):
        assert client.post("/api/v1/measurements", json=_make_measurement(download_mbps=85.0)).status_code == 201

    areas_resp = client.get("/api/v1/areas")
    assert areas_resp.status_code == 200
    items = areas_resp.json()["items"]
    assert len(items) == 1
    area = items[0]
    assert area["measurement_count"] == 2
    assert area["performance_category"] == "insufficient_data"
    assert area["confidence_category"] == "insufficient"
    assert area["metrics_suppressed_for_low_sample"] is True
    assert area["median_download_mbps"] is None


def test_failed_and_synthetic_tests_excluded_from_area_aggregates(client):
    # 2 valid + 2 failed + 2 synthetic_demo => only 2 eligible, so still insufficient_data
    for _ in range(2):
        client.post("/api/v1/measurements", json=_make_measurement(download_mbps=50.0, test_status="completed"))
    for _ in range(2):
        client.post(
            "/api/v1/measurements",
            json=_make_measurement(download_mbps=None, upload_mbps=None, ping_ms=None, test_status="failed"),
        )
    for _ in range(2):
        client.post(
            "/api/v1/measurements",
            json=_make_measurement(download_mbps=99.0, source_type="synthetic_demo"),
        )

    area = client.get("/api/v1/areas").json()["items"][0]
    assert area["measurement_count"] == 2
    assert area["performance_category"] == "insufficient_data"


def test_weak_classification_requires_repeated_observations_and_operator_comparison(client):
    # 3 slow Jio observations (< 5 weak threshold) => NOT classified weak yet
    for i in range(3):
        client.post(
            "/api/v1/measurements",
            json=_make_measurement(operator="JIO", download_mbps=1.4, ping_ms=160.0, lat=12.9716 + i * 0.0001),
        )
    area_before = client.get("/api/v1/areas").json()["items"][0]
    assert area_before["is_consistently_weak"] is False
    assert area_before["performance_category"] == "insufficient_data"

    # Add 2 more slow Jio observations => total 5 => consistently weak
    for i in range(2):
        client.post(
            "/api/v1/measurements",
            json=_make_measurement(operator="JIO", download_mbps=1.8, ping_ms=145.0, lat=12.9719 + i * 0.0001),
        )
    # Add 3 strong Airtel observations in the same cell
    for i in range(3):
        client.post(
            "/api/v1/measurements",
            json=_make_measurement(
                operator="AIRTEL",
                network_type="5G",
                download_mbps=48.0 + i,
                ping_ms=24.0,
                lat=12.9716 + i * 0.0001,
            ),
        )

    areas_jio = client.get("/api/v1/areas", params={"operator": "JIO"}).json()["items"]
    assert len(areas_jio) == 1
    assert areas_jio[0]["performance_category"] == "weak"
    assert areas_jio[0]["is_consistently_weak"] is True

    area_id = areas_jio[0]["area_id"]
    cmp_resp = client.get(f"/api/v1/areas/{area_id}/operators")
    assert cmp_resp.status_code == 200
    ops = {entry["operator"]: entry for entry in cmp_resp.json()["operators"]}
    assert set(ops.keys()) == {"JIO", "AIRTEL", "VI", "BSNL"}
    assert ops["JIO"]["status"] == "available"
    assert ops["JIO"]["performance_category"] == "weak"
    assert ops["AIRTEL"]["status"] == "available"
    assert ops["AIRTEL"]["performance_category"] == "strong"
    assert ops["VI"]["status"] == "insufficient_data"
    assert ops["BSNL"]["status"] == "insufficient_data"


def test_map_filters_and_nearby_discovery(client):
    now = datetime.now(UTC)
    # Cell A (weak at user location)
    for _ in range(3):
        client.post(
            "/api/v1/measurements",
            json=_make_measurement(operator="VI", download_mbps=6.0, lat=12.9716, lon=77.5946, measured_at=now - timedelta(days=1)),
        )
    # Cell B (~2 km away, strong Airtel)
    for _ in range(4):
        client.post(
            "/api/v1/measurements",
            json=_make_measurement(operator="AIRTEL", download_mbps=64.0, ping_ms=22.0, lat=12.9896, lon=77.5946, measured_at=now - timedelta(days=2)),
        )
    # Historical sample outside recent filter
    for _ in range(3):
        client.post(
            "/api/v1/measurements",
            json=_make_measurement(operator="BSNL", network_type="3G", download_mbps=4.0, lat=13.0200, lon=77.6200, measured_at=now - timedelta(days=45)),
        )

    recent_cutoff = (now - timedelta(days=7)).isoformat()
    filtered = client.get("/api/v1/areas", params={"operator": "BSNL", "start_date": recent_cutoff}).json()
    assert filtered["total"] == 0

    nearby = client.get("/api/v1/nearby", params={"lat": 12.9716, "lon": 77.5946, "radius_km": 5.0}).json()
    assert nearby["insufficient_nearby_data"] is False
    assert nearby["results"][0]["operator"] == "AIRTEL"
    assert nearby["results"][0]["median_download_mbps"] == 64.0

    far_empty = client.get("/api/v1/nearby", params={"lat": 28.6139, "lon": 77.2090, "radius_km": 2.0}).json()
    assert far_empty["insufficient_nearby_data"] is True
    assert far_empty["results"] == []


def test_reports_speedtest_and_gated_predictions(client):
    report_resp = client.post(
        "/api/v1/reports",
        json={
            "operator": "BSNL",
            "latitude": 12.9716,
            "longitude": 77.5946,
            "category": "call_drop",
            "description": "Frequent drops near main library gate during evening hours",
            "consent_granted": True,
        },
    )
    assert report_resp.status_code == 201
    assert report_resp.json()["source_badge"] == "user_report"
    # Issue report alone must not invent valid measurements
    assert client.get("/api/v1/measurements").json()["total"] == 0

    ping = client.get("/api/v1/speedtest/ping")
    assert ping.status_code == 200
    assert ping.json()["ok"] is True

    dl = client.get("/api/v1/speedtest/download", params={"size_bytes": 131072})
    assert dl.status_code == 200
    assert len(dl.content) == 131072

    ul = client.post("/api/v1/speedtest/upload", content=b"x" * 65536)
    assert ul.status_code == 200
    assert ul.json()["received_bytes"] == 65536

    preds = client.get("/api/v1/predictions").json()
    assert preds["model_ready"] is False
    assert preds["predictions"] == []


def test_signal_aggregation_location_lookup_and_search(client):
    for _ in range(3):
        r1 = client.post(
            "/api/v1/measurements",
            json=_make_measurement(
                operator="JIO",
                download_mbps=78.0,
                ping_ms=19.0,
                lat=12.9784,
                lon=77.6408,
                signal_value=-76,
            ),
        )
        assert r1.status_code == 201
        r2 = client.post(
            "/api/v1/measurements",
            json=_make_measurement(
                operator="AIRTEL",
                download_mbps=32.0,
                ping_ms=28.0,
                lat=12.9784,
                lon=77.6408,
                signal_value=-92,
            ),
        )
        assert r2.status_code == 201

    areas_body = client.get("/api/v1/areas").json()
    assert areas_body["total"] == 1
    area_item = areas_body["items"][0]
    assert area_item["median_signal_dbm"] == -84.0
    assert area_item["signal_quality"] == "excellent"
    assert area_item["best_operator"] == "JIO"
    assert area_item["operators_available"] == ["AIRTEL", "JIO"]

    lookup_hit = client.get("/api/v1/areas/lookup", params={"lat": 12.9784, "lon": 77.6408}).json()
    assert lookup_hit["exact_match"] is True
    assert lookup_hit["best_operator"] == "JIO"
    jio_entry = next(op for op in lookup_hit["operators"] if op["operator"] == "JIO")
    assert jio_entry["median_signal_dbm"] == -76.0
    assert jio_entry["signal_quality"] == "excellent"

    lookup_miss = client.get("/api/v1/areas/lookup", params={"lat": 12.9784, "lon": 77.6650, "radius_km": 10.0}).json()
    assert lookup_miss["exact_match"] is False
    assert lookup_miss["best_operator"] is None
    assert len(lookup_miss["nearby_areas"]) >= 1

    search_resp = client.get("/api/v1/locations/search", params={"q": "Indiranagar"}).json()
    assert len(search_resp["results"]) >= 1
    assert any(item["has_coverage_data"] for item in search_resp["results"])


def test_baseline_seeder_is_idempotent_and_transparent(tmp_path):
    from sqlalchemy import select
    from sqlalchemy.orm import sessionmaker

    from app.core.config import Settings
    from app.core.database import build_engine, init_sqlite_fallback_tables
    from app.models.entities import Measurement
    from app.seed_data import seed_reference_baseline
    from app.services.aggregation_service import list_area_summaries

    db_file = tmp_path / "seed_test.db"
    cfg = Settings(
        app_env="development",
        database_url=f"sqlite:///{db_file.as_posix()}",
        auto_create_tables_on_sqlite=False,
    )
    engine = build_engine(cfg)
    init_sqlite_fallback_tables(engine)
    SessionMaker = sessionmaker(bind=engine, autoflush=False, autocommit=False, expire_on_commit=False)

    with SessionMaker() as db:
        first = seed_reference_baseline(db, cfg)
        second = seed_reference_baseline(db, cfg)
        assert first > 0
        assert second == 0

        rows = list(db.scalars(select(Measurement)).all())
        assert all(row.source_type == "external_verified" for row in rows)
        assert all((row.device_metadata or {}).get("dataset_tier") == "reference_baseline" for row in rows)

        summaries = list_area_summaries(db, settings=cfg)
        assert summaries.total >= 35
        assert all(item.source_badge == "reference_baseline" for item in summaries.items)
        assert all(item.median_signal_dbm is not None for item in summaries.items)

        from app.services.comparison_service import lookup_location_intelligence

        london_lookup = lookup_location_intelligence(db, lat=51.5074, lon=-0.1278, settings=cfg)
        assert london_lookup.exact_match is True
        assert len(london_lookup.regional_carriers) >= 2
        assert london_lookup.regional_carriers[0].carrier_name == "EE UK 5G"

    coord_search = client_search = None  # tested via HTTP below


def test_global_search_and_coordinate_lookup(client):
    tok_resp = client.get("/api/v1/locations/search", params={"q": "Tokyo"}).json()
    assert any("Tokyo" in item["display_name"] for item in tok_resp["results"])

    coord_resp = client.get("/api/v1/locations/search", params={"q": "51.5074, -0.1278"}).json()
    assert len(coord_resp["results"]) == 1
    assert coord_resp["results"][0]["source"] == "coordinate"
    assert abs(coord_resp["results"][0]["latitude"] - 51.5074) < 0.001


def test_place_type_classification_and_report_area_name(client):
    from app.services.geocoding_service import classify_place_type, parse_nominatim_place_details

    assert classify_place_type("place", "village") == "Village"
    assert classify_place_type("building", "apartments") == "Apartment / Building"
    assert classify_place_type("amenity", "hospital") == "Hospital"
    assert classify_place_type("highway", "primary") == "Main Road"

    parsed = parse_nominatim_place_details(
        {
            "name": "National Public School",
            "category": "amenity",
            "type": "school",
            "address": {
                "road": "100 Feet Road",
                "neighbourhood": "HAL 2nd Stage",
                "city": "Bengaluru",
                "state_district": "Bengaluru Urban",
                "state": "Karnataka",
                "postcode": "560038",
                "country": "India",
            },
        }
    )
    assert parsed is not None
    assert parsed.title == "National Public School"
    assert parsed.place_type == "School"
    assert parsed.postcode == "560038"
    assert parsed.district == "Bengaluru Urban"
    assert "Bengaluru" in parsed.full_address

    created = client.post(
        "/api/v1/reports",
        json={
            "operator": "JIO",
            "latitude": 12.9716,
            "longitude": 77.5946,
            "category": "slow_speed",
            "description": "Buffering on video call near main junction",
            "place_name": "MG Road, Bengaluru, Karnataka",
            "consent_granted": True,
        },
    )
    assert created.status_code == 201
    report_out = created.json()
    assert report_out["area_key"].startswith("cell_500m_")
    assert report_out["area_name"] == "MG Road, Bengaluru, Karnataka"

    listing = client.get("/api/v1/reports", params={"operator": "JIO"}).json()
    assert listing["total"] >= 1
    assert listing["items"][0]["area_name"] == "MG Road, Bengaluru, Karnataka"
