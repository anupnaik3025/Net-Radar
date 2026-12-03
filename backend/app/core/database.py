"""Database engine, dialect abstraction, and session dependency management."""

from collections.abc import Generator
import logging
from typing import Any

from sqlalchemy import Engine, create_engine, event, text
from sqlalchemy.orm import Session, sessionmaker

from app.core.config import Settings, get_settings

logger = logging.getLogger(__name__)


def build_engine(settings: Settings | None = None) -> Engine:
    """Create a SQLAlchemy engine for PostgreSQL+PostGIS or local SQLite fallback."""
    cfg = settings or get_settings()
    connect_args: dict[str, Any] = {}
    if cfg.is_sqlite:
        connect_args["check_same_thread"] = False

    engine = create_engine(
        cfg.database_url,
        echo=False,
        future=True,
        pool_pre_ping=True,
        connect_args=connect_args,
    )

    if cfg.is_sqlite:
        @event.listens_for(engine, "connect")
        def _set_sqlite_pragmas(dbapi_connection: Any, _connection_record: Any) -> None:
            cursor = dbapi_connection.cursor()
            cursor.execute("PRAGMA foreign_keys=ON;")
            cursor.execute("PRAGMA journal_mode=WAL;")
            cursor.close()

    return engine


engine = build_engine()
SessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False, expire_on_commit=False)


def init_sqlite_fallback_tables(target_engine: Engine | None = None) -> None:
    """Ensure schema tables exist when running in local SQLite fallback mode."""
    from app.models.base import Base
    import app.models.entities  # noqa: F401

    eng = target_engine or engine
    if eng.dialect.name == "sqlite":
        Base.metadata.create_all(bind=eng)
        logger.info("Initialized SQLite fallback schema tables at %s", eng.url.database)


def check_database_health(db: Session) -> dict[str, str | bool | None]:
    """Verify database liveness and inspect PostGIS availability when on PostgreSQL."""
    dialect = db.bind.dialect.name if db.bind is not None else "unknown"
    db.execute(text("SELECT 1"))
    postgis_version: str | None = None
    if dialect == "postgresql":
        try:
            row = db.execute(text("SELECT PostGIS_Version()")).scalar_one_or_none()
            postgis_version = str(row) if row else None
        except Exception as exc:  # pragma: no cover - depends on external PostGIS
            logger.warning("PostGIS version check failed: %s", exc)
    return {
        "connected": True,
        "dialect": dialect,
        "postgis_version": postgis_version,
        "mode": "postgresql_postgis" if dialect == "postgresql" else "sqlite_fallback",
    }


def get_db() -> Generator[Session, None, None]:
    """Yield a transactional SQLAlchemy session per FastAPI request."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
