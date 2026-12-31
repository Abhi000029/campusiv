"""Idempotent database initialization script for local dev and fresh deployments.

For schema evolution in staging/production, prefer running Alembic migrations:
    alembic upgrade head
"""

from __future__ import annotations

import logging

from app.db.base import Base
from app.db.session import engine

# Import all models so SQLAlchemy registers tables and indexes on Base.metadata
from app import models  # noqa: F401

logger = logging.getLogger(__name__)


def init_db() -> None:
    """Create database tables if they do not already exist and seed real-life catalogs."""
    from app.db.seed_geo_coords import backfill_geo_coords
    from app.db.seed_real_life import upgrade_to_real_life_catalog
    from app.db.seed_tourist_places import seed_tourist_places
    from app.db.session import SessionLocal

    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        upgrade_to_real_life_catalog(db)
        backfill_geo_coords(db)
        seed_tourist_places(db)
    finally:
        db.close()
    logger.info("Database schema verified successfully.")


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    init_db()
