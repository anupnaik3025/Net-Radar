"""Tests for duplicate offline synchronization, outlier flagging, and bulk resilience."""

from datetime import UTC, datetime, timedelta
import uuid


def test_duplicate_client_id_idempotent_single_and_bulk(client):
    cid = str(uuid.uuid4())
    payload = {
        "client_measurement_id": cid,
        "operator": "JIO",
        "network_type": "5G",
        "download_mbps": 55.0,
        "upload_mbps": 14.0,
        "ping_ms": 21.0,
        "jitter_ms": 3.1,
        "latitude": 19.0760,
        "longitude": 72.8777,
        "location_accuracy_m": 12.0,
        "measured_at": (datetime.now(UTC) - timedelta(minutes=10)).isoformat(),
        "test_status": "completed",
        "source_type": "android_app",
        "consent_granted": True,
    }

    first = client.post("/api/v1/measurements", json=payload)
    assert first.status_code == 201
    assert first.json()["duplicate_ignored"] is False

    second = client.post("/api/v1/measurements", json=payload)
    assert second.status_code == 201
    assert second.json()["duplicate_ignored"] is True
    assert client.get("/api/v1/measurements").json()["total"] == 1

    valid_new_id = str(uuid.uuid4())
    invalid_id = str(uuid.uuid4())
    bulk_resp = client.post(
        "/api/v1/measurements/bulk",
        json={
            "items": [
                payload,  # duplicate
                {**payload, "client_measurement_id": valid_new_id, "download_mbps": 61.0},  # new valid
                {**payload, "client_measurement_id": invalid_id, "latitude": 999.0},  # malformed
            ]
        },
    )
    assert bulk_resp.status_code == 200
    body = bulk_resp.json()
    assert body["duplicate_count"] == 1
    assert body["accepted_count"] == 1
    assert body["rejected_count"] == 1
    assert [r["status"] for r in body["results"]] == ["duplicate_ignored", "accepted", "rejected"]
    assert client.get("/api/v1/measurements").json()["total"] == 2

    sync_status = client.get(
        "/api/v1/sync/status", params=[("client_ids", valid_new_id), ("client_ids", invalid_id)]
    )
    assert sync_status.status_code == 200
    statuses = {item["client_id"]: item["status"] for item in sync_status.json()["items"]}
    assert statuses[valid_new_id] == "accepted"
    assert statuses[invalid_id] == "rejected"


def test_outlier_flagged_and_excluded_from_clean_medians(client):
    ts = (datetime.now(UTC) - timedelta(minutes=15)).isoformat()
    base = {
        "operator": "AIRTEL",
        "network_type": "5G",
        "upload_mbps": 12.0,
        "ping_ms": 25.0,
        "latitude": 19.0760,
        "longitude": 72.8777,
        "measured_at": ts,
        "test_status": "completed",
        "source_type": "web_app",
        "consent_granted": True,
    }
    for speed in (40.0, 42.0, 44.0):
        client.post(
            "/api/v1/measurements",
            json={**base, "client_measurement_id": str(uuid.uuid4()), "download_mbps": speed},
        )

    outlier_resp = client.post(
        "/api/v1/measurements",
        json={**base, "client_measurement_id": str(uuid.uuid4()), "download_mbps": 2400.0},
    )
    assert outlier_resp.status_code == 201
    assert outlier_resp.json()["is_outlier_flagged"] is True

    area = client.get("/api/v1/areas").json()["items"][0]
    assert area["measurement_count"] == 3
    assert area["median_download_mbps"] == 42.0
