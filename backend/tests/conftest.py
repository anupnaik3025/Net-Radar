"""Pytest fixtures providing isolated temporary SQLite databases per test."""

from pathlib import Path
import sys

from fastapi.testclient import TestClient
import pytest
from sqlalchemy.orm import sessionmaker

BACKEND_ROOT = Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from app.core.config import Settings, get_settings  # noqa: E402
from app.core.database import build_engine, get_db, init_sqlite_fallback_tables  # noqa: E402
from app.main import create_app  # noqa: E402


@pytest.fixture()
def client(tmp_path: Path):
    db_file = tmp_path / "test_netradar.db"
    settings = Settings(
        app_env="test",
        database_url=f"sqlite:///{db_file.as_posix()}",
        auto_create_tables_on_sqlite=False,
        min_samples_for_area_display=3,
        min_samples_for_weak_classification=5,
        speedtest_max_payload_mb=2,
        rate_limit_requests_per_minute=1000,
    )
    engine = build_engine(settings)
    init_sqlite_fallback_tables(engine)
    TestingSessionLocal = sessionmaker(
        bind=engine, autoflush=False, autocommit=False, expire_on_commit=False
    )

    app = create_app(settings)

    def override_get_db():
        db = TestingSessionLocal()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db
    app.dependency_overrides[get_settings] = lambda: settings
    with TestClient(app) as test_client:
        yield test_client

    engine.dispose()
