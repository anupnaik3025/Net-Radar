"""Versioned API v1 router registration."""

from fastapi import APIRouter

from app.api.v1 import areas, health, locations, measurements, nearby, reports, speedtest, sync

api_v1_router = APIRouter(prefix="/api/v1")
api_v1_router.include_router(health.router)
api_v1_router.include_router(locations.router)
api_v1_router.include_router(measurements.router)
api_v1_router.include_router(areas.router)
api_v1_router.include_router(nearby.router)
api_v1_router.include_router(reports.router)
api_v1_router.include_router(speedtest.router)
api_v1_router.include_router(sync.router)
