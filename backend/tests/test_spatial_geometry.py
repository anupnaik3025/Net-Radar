"""Regression tests for the cross-dialect spatial column type."""

from geoalchemy2 import Geometry
from sqlalchemy import Text
from sqlalchemy.dialects import postgresql, sqlite

from app.models.base import SpatialGeometry


def test_spatial_geometry_exposes_geoalchemy_metadata() -> None:
    column_type = SpatialGeometry("POINT", srid=4326)

    # GeoAlchemy2 DDL hooks inspect these attributes on the decorator itself.
    assert isinstance(column_type.impl_instance, Geometry)
    assert column_type.spatial_index is True
    assert column_type.srid == 4326


def test_spatial_geometry_uses_postgis_only_on_postgresql() -> None:
    column_type = SpatialGeometry("POLYGON", srid=4326)

    postgres_impl = column_type.load_dialect_impl(postgresql.dialect())
    sqlite_impl = column_type.load_dialect_impl(sqlite.dialect())

    assert isinstance(postgres_impl, Geometry)
    assert postgres_impl.geometry_type == "POLYGON"
    assert postgres_impl.srid == 4326
    assert isinstance(sqlite_impl, Text)
