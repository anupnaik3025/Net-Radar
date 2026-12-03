"""Authorized self-hosted speed-test measurement endpoints."""

from datetime import UTC, datetime
import os

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response, status
from fastapi.responses import StreamingResponse

from app.core.config import Settings, get_settings
from app.schemas.sync import SpeedtestPingResponse, SpeedtestUploadResponse

router = APIRouter(prefix="/speedtest", tags=["speedtest"])

# Non-compressible pattern block to avoid transparent HTTP compression inflating throughput
_INCOMPRESSIBLE_CHUNK = os.urandom(65_536)


@router.get("/ping", response_model=SpeedtestPingResponse, summary="Latency & jitter probe endpoint")
def speedtest_ping(response: Response) -> SpeedtestPingResponse:
    response.headers["Cache-Control"] = "no-store, no-cache, must-revalidate"
    return SpeedtestPingResponse(
        server_id="netradar-selfhosted-v1",
        server_timestamp_utc=datetime.now(UTC),
    )


@router.get("/download", summary="Stream authorized speed-test payload for download measurement")
def speedtest_download(
    size_bytes: int = Query(default=2_097_152, ge=65_536),
    settings: Settings = Depends(get_settings),
) -> StreamingResponse:
    max_bytes = settings.speedtest_max_payload_mb * 1024 * 1024
    capped = min(size_bytes, max_bytes)

    def _chunk_generator():
        remaining = capped
        block_size = len(_INCOMPRESSIBLE_CHUNK)
        while remaining > 0:
            take = min(remaining, block_size)
            yield _INCOMPRESSIBLE_CHUNK[:take]
            remaining -= take

    return StreamingResponse(
        _chunk_generator(),
        media_type="application/octet-stream",
        headers={
            "Cache-Control": "no-store, no-cache, must-revalidate, no-transform",
            "Content-Length": str(capped),
        },
    )


@router.post(
    "/upload",
    response_model=SpeedtestUploadResponse,
    summary="Receive authorized speed-test upload stream",
)
async def speedtest_upload(
    request: Request,
    response: Response,
    settings: Settings = Depends(get_settings),
) -> SpeedtestUploadResponse:
    max_bytes = settings.speedtest_max_payload_mb * 1024 * 1024
    received = 0
    async for chunk in request.stream():
        received += len(chunk)
        if received > max_bytes:
            raise HTTPException(
                status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                detail=f"Upload payload exceeds configured cap of {settings.speedtest_max_payload_mb} MB",
            )

    response.headers["Cache-Control"] = "no-store, no-cache, must-revalidate"
    return SpeedtestUploadResponse(
        received_bytes=received,
        server_timestamp_utc=datetime.now(UTC),
    )
