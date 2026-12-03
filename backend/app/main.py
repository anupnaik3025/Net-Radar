"""NetRadar FastAPI Application Entrypoint."""

from collections import defaultdict, deque
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
import logging
from pathlib import Path
import time
import uuid

from fastapi import FastAPI, HTTPException, Request, status
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse

from app.api.v1 import api_v1_router
from app.core.config import Settings, get_settings
from app.core.database import init_sqlite_fallback_tables
from app.core.logging import configure_logging, request_id_ctx
from app.schemas.common import ErrorBody, ErrorDetail, ErrorEnvelope

logger = logging.getLogger(__name__)
WEB_DIST_DIR = Path(__file__).resolve().parents[2] / "web" / "dist"


class InMemoryRateLimiter:
    """Lightweight sliding-window per-client rate limiter for API protection."""

    def __init__(self, max_requests_per_minute: int) -> None:
        self.max_requests = max_requests_per_minute
        self._hits: dict[str, deque[float]] = defaultdict(deque)

    def allow(self, client_key: str) -> bool:
        now = time.monotonic()
        cutoff = now - 60.0
        bucket = self._hits[client_key]
        while bucket and bucket[0] < cutoff:
            bucket.popleft()
        if len(bucket) >= self.max_requests:
            return False
        bucket.append(now)
        return True


def create_app(custom_settings: Settings | None = None) -> FastAPI:
    """Create and configure the NetRadar application and its API/frontend routes."""
    settings = custom_settings or get_settings()
    configure_logging(settings.log_level)
    rate_limiter = InMemoryRateLimiter(settings.rate_limit_requests_per_minute)

    @asynccontextmanager
    async def lifespan(_app: FastAPI) -> AsyncIterator[None]:
        if settings.is_sqlite and settings.auto_create_tables_on_sqlite:
            init_sqlite_fallback_tables()
        elif settings.is_postgres:
            logger.info("Configured PostgreSQL+PostGIS backend")
        yield

    app = FastAPI(
        title=settings.app_name,
        version=settings.app_version,
        description=(
            "Evidence-based network intelligence, offline coverage mapping, and operator "
            "performance analytics API for India (Jio, Airtel, Vi, BSNL)."
        ),
        lifespan=lifespan,
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins_list,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    @app.middleware("http")
    async def request_context_and_rate_limit(request: Request, call_next):
        req_id = request.headers.get("X-Request-ID") or f"req_{uuid.uuid4().hex[:12]}"
        token = request_id_ctx.set(req_id)
        try:
            client_ip = request.client.host if request.client else "unknown"
            # Exempt speedtest chunk transfers from strict per-request cap where appropriate.
            if not request.url.path.startswith("/api/v1/speedtest"):
                if not rate_limiter.allow(client_ip):
                    body = ErrorEnvelope(
                        error=ErrorBody(
                            code="RATE_LIMIT_EXCEEDED",
                            message="Too many requests. Please slow down and try again shortly.",
                            request_id=req_id,
                        )
                    )
                    return JSONResponse(
                        status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                        content=body.model_dump(),
                        headers={"X-Request-ID": req_id},
                    )
            response = await call_next(request)
            response.headers["X-Request-ID"] = req_id
            return response
        finally:
            request_id_ctx.reset(token)

    @app.exception_handler(RequestValidationError)
    async def validation_exception_handler(_request: Request, exc: RequestValidationError) -> JSONResponse:
        details = [
            ErrorDetail(
                field=".".join(str(part) for part in err.get("loc", [])),
                issue=str(err.get("msg", "Invalid input")),
            )
            for err in exc.errors()
        ]
        envelope = ErrorEnvelope(
            error=ErrorBody(
                code="VALIDATION_ERROR",
                message="Request payload or query parameters failed validation.",
                details=details,
                request_id=request_id_ctx.get("-"),
            )
        )
        return JSONResponse(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            content=envelope.model_dump(),
        )

    @app.exception_handler(HTTPException)
    async def http_exception_handler(_request: Request, exc: HTTPException) -> JSONResponse:
        envelope = ErrorEnvelope(
            error=ErrorBody(
                code=f"HTTP_{exc.status_code}",
                message=str(exc.detail),
                request_id=request_id_ctx.get("-"),
            )
        )
        return JSONResponse(status_code=exc.status_code, content=envelope.model_dump())

    @app.exception_handler(Exception)
    async def unhandled_exception_handler(_request: Request, exc: Exception) -> JSONResponse:
        logger.exception("Unhandled error during request: %s", exc)
        envelope = ErrorEnvelope(
            error=ErrorBody(
                code="INTERNAL_SERVER_ERROR",
                message="An unexpected error occurred.",
                request_id=request_id_ctx.get("-"),
            )
        )
        return JSONResponse(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            content=envelope.model_dump(),
        )

    # Register API routes before the frontend fallback so /api and /docs remain API endpoints.
    app.include_router(api_v1_router)

    @app.get("/{full_path:path}", include_in_schema=False)
    async def serve_frontend(full_path: str) -> FileResponse:
        """Serve built Vite assets and let React Router handle client-side routes."""
        if full_path == "api" or full_path.startswith("api/"):
            raise HTTPException(status_code=404, detail="API endpoint not found")

        requested_file = (WEB_DIST_DIR / full_path).resolve()
        if requested_file.is_relative_to(WEB_DIST_DIR) and requested_file.is_file():
            return FileResponse(requested_file)

        index_file = WEB_DIST_DIR / "index.html"
        if index_file.is_file():
            return FileResponse(index_file)

        raise HTTPException(
            status_code=404,
            detail="Frontend build not found. Run run.bat from the project folder first.",
        )

    return app


app = create_app()
