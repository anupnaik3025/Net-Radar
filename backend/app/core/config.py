"""Application configuration loaded from environment variables."""

from functools import lru_cache
from pathlib import Path
from typing import Literal

from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

PROJECT_ROOT = Path(__file__).resolve().parents[3]
BACKEND_DIR = Path(__file__).resolve().parents[2]
DEFAULT_SQLITE_PATH = BACKEND_DIR / "netradar_local.db"


class Settings(BaseSettings):
    """Centralized, configurable NetRadar backend settings."""

    model_config = SettingsConfigDict(
        env_file=(str(PROJECT_ROOT / ".env"), str(BACKEND_DIR / ".env")),
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=False,
    )

    app_env: Literal["development", "test", "production"] = "development"
    app_name: str = "NetRadar API"
    app_version: str = "0.2.0"
    log_level: str = "INFO"

    # When DATABASE_URL is omitted in development/test, SQLite fallback is used explicitly.
    database_url: str = Field(
        default_factory=lambda: f"sqlite:///{DEFAULT_SQLITE_PATH.as_posix()}"
    )
    auto_create_tables_on_sqlite: bool = True
    seed_baseline_on_empty_dev: bool = True

    secret_key: str = "dev-only-insecure-change-in-production"
    cors_allowed_origins: str = (
        "http://localhost:5173,http://127.0.0.1:5173,https://localhost,http://localhost,capacitor://localhost"
    )

    # Speed test limits (authorized self-hosted endpoint)
    speedtest_base_url: str = "http://localhost:8000/api/v1/speedtest"
    speedtest_max_payload_mb: int = Field(default=8, ge=1, le=50)

    # Map tile / vector style configuration
    map_style_url: str = ""
    map_pmtiles_archive_url: str = ""

    # Configurable spatial aggregation & classification thresholds (not official operator ratings)
    aggregation_cell_precision_meters: int = Field(default=500, ge=100, le=5000)
    min_samples_for_area_display: int = Field(default=3, ge=1, le=100)
    min_samples_for_weak_classification: int = Field(default=5, ge=2, le=100)
    max_acceptable_gps_accuracy_m: float = Field(default=150.0, gt=0.0, le=5000.0)
    recent_window_days: int = Field(default=30, ge=1, le=365)

    # Project-defined performance thresholds (Mbps / ms)
    strong_download_mbps: float = Field(default=25.0, gt=0.0)
    moderate_download_mbps: float = Field(default=5.0, gt=0.0)
    weak_download_mbps: float = Field(default=3.0, gt=0.0)
    strong_ping_ms: float = Field(default=45.0, gt=0.0)
    weak_ping_ms: float = Field(default=120.0, gt=0.0)

    # Validation & outlier thresholds
    max_plausible_download_mbps: float = Field(default=25000.0, gt=0.0)
    max_plausible_upload_mbps: float = Field(default=25000.0, gt=0.0)
    max_plausible_ping_ms: float = Field(default=10000.0, gt=0.0)
    max_plausible_jitter_ms: float = Field(default=5000.0, gt=0.0)
    outlier_download_mbps_threshold: float = Field(default=1500.0, gt=0.0)
    outlier_upload_mbps_threshold: float = Field(default=750.0, gt=0.0)
    max_future_clock_skew_seconds: int = Field(default=300, ge=0, le=3600)

    rate_limit_requests_per_minute: int = Field(default=240, ge=10, le=10000)

    @field_validator("database_url", mode="before")
    @classmethod
    def _normalize_empty_db_url(cls, value: str | None) -> str:
        if not value or not str(value).strip():
            return f"sqlite:///{DEFAULT_SQLITE_PATH.as_posix()}"
        return str(value).strip()

    @property
    def cors_origins_list(self) -> list[str]:
        return [origin.strip() for origin in self.cors_allowed_origins.split(",") if origin.strip()]

    @property
    def is_postgres(self) -> bool:
        return self.database_url.startswith("postgresql")

    @property
    def is_sqlite(self) -> bool:
        return self.database_url.startswith("sqlite")


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    """Return cached application settings instance."""
    return Settings()
