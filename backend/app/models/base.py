"""SQLAlchemy declarative base and dual-dialect spatial geometry column type."""

from typing import Any

from geoalchemy2 import Geometry
from geoalchemy2.elements import WKBElement, WKTElement
from sqlalchemy import Text, TypeDecorator
from sqlalchemy.engine import Dialect
from sqlalchemy.orm import DeclarativeBase


class Base(DeclarativeBase):
    """Shared declarative base for all NetRadar ORM models."""


class SpatialGeometry(TypeDecorator):
    """Stores PostGIS GEOMETRY(..., 4326) on PostgreSQL and WKT text on SQLite fallback."""

    impl = Text
    cache_ok = True

    def __init__(self, geometry_type: str = "POINT", srid: int = 4326) -> None:
        super().__init__()
        self.geometry_type = geometry_type
        self.srid = srid

    def load_dialect_impl(self, dialect: Dialect | None) -> Any:
        if dialect is not None and dialect.name == "postgresql":
            return dialect.type_descriptor(
                Geometry(geometry_type=self.geometry_type, srid=self.srid, spatial_index=True)
            )
        return dialect.type_descriptor(Text()) if dialect is not None else Text()

    def process_bind_param(self, value: Any, dialect: Dialect) -> Any:
        if value is None:
            return None
        if isinstance(value, WKTElement):
            return value if dialect is not None and dialect.name == "postgresql" else value.desc
        if dialect is not None and dialect.name == "postgresql" and isinstance(value, str):
            return WKTElement(value, srid=self.srid)
        return str(value)

    def process_result_value(self, value: Any, dialect: Dialect) -> str | None:
        if value is None:
            return None
        if isinstance(value, WKBElement):
            try:
                from geoalchemy2.shape import to_shape

                return to_shape(value).wkt
            except Exception:
                return str(value)
        if isinstance(value, WKTElement):
            return value.desc
        return str(value)
