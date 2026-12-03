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
    """Store PostGIS geometry on PostgreSQL and WKT text in the SQLite fallback.

    GeoAlchemy2's DDL hooks inspect column.type.spatial_index directly, as
    well as calling load_dialect_impl. The decorator therefore needs a
    GeoAlchemy Geometry base implementation; using Text here hides the
    spatial metadata from those hooks and breaks PostgreSQL table creation.
    """

    impl = Geometry
    cache_ok = True

    def __init__(self, geometry_type: str = "POINT", srid: int = 4326) -> None:
        self.geometry_type = geometry_type
        self.srid = srid
        # Keep GeoAlchemy2 spatial metadata on impl_instance for its DDL hooks.
        super().__init__(
            geometry_type=geometry_type,
            srid=srid,
            spatial_index=True,
        )

    def load_dialect_impl(self, dialect: Dialect | None) -> Any:
        if dialect is not None and dialect.name == "postgresql":
            return dialect.type_descriptor(
                Geometry(
                    geometry_type=self.geometry_type,
                    srid=self.srid,
                    spatial_index=True,
                )
            )
        text_type = Text()
        return dialect.type_descriptor(text_type) if dialect is not None else text_type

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
