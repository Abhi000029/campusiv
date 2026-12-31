"""Backfill accurate real-world latitude/longitude coordinates for map plotting."""

from __future__ import annotations

import logging

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db.session import SessionLocal
from app.models.company import Company
from app.models.hotel import Hotel

logger = logging.getLogger(__name__)

COMPANY_COORDS: dict[str, tuple[float, float]] = {
    "infosys-bengaluru": (12.8456, 77.6603),
    "wipro-bengaluru": (12.9082, 77.6845),
    "isro-bengaluru": (13.0358, 77.5713),
    "hal-bengaluru": (12.9762, 77.6033),
    "tata-motors-pune": (18.6298, 73.8131),
    "bharat-forge-pune": (18.5314, 73.9277),
    "tcs-siruseri-chennai": (12.8255, 80.2209),
    "hyundai-chennai": (12.9896, 79.9698),
    "dr-reddys-hyderabad": (17.4126, 78.4369),
    "bharat-biotech-hyderabad": (17.6562, 78.5739),
    "lt-powai-mumbai": (19.1201, 72.8935),
    "reliance-navi-mumbai": (19.1206, 73.0124),
    "hcltech-noida": (28.5388, 77.3347),
    "samsung-noida": (28.5396, 77.4005),
    "amul-anand-gujarat": (22.5560, 72.9511),
    "zydus-ahmedabad": (23.1286, 72.5458),
}

HOTEL_COORDS: dict[str, tuple[float, float]] = {
    "lemon-tree-premier-ecity-bengaluru": (12.8442, 77.6632),
    "zostel-indiranagar-bengaluru": (12.9719, 77.6412),
    "ibis-pune-hinjewadi": (18.5913, 73.7389),
    "ginger-pune-pimpri": (18.6231, 73.8037),
    "taj-connemara-chennai": (13.0630, 80.2603),
    "lemon-tree-chennai": (13.0098, 80.2206),
    "itc-kohenur-hyderabad": (17.4342, 78.3827),
    "treebo-trend-hyderabad": (17.4401, 78.3489),
    "novotel-mumbai-juhu": (19.1075, 72.8263),
    "treebo-mumbai-powai": (19.1197, 72.9051),
    "lemon-tree-coimbatore": (11.0459, 77.0329),
    "radisson-hotel-noida": (28.5877, 77.3502),
    "ginger-hotel-noida": (28.6258, 77.3812),
    "fortune-landmark-ahmedabad": (23.0475, 72.5701),
    "ginger-ahmedabad-rto": (23.0616, 72.5818),
    "zostel-india-network": (18.5204, 73.8567),
}

CITY_FALLBACK_COORDS: dict[str, tuple[float, float]] = {
    "bengaluru": (12.9716, 77.5946),
    "pune": (18.5204, 73.8567),
    "chennai": (13.0827, 80.2707),
    "hyderabad": (17.3850, 78.4867),
    "mumbai": (19.0760, 72.8777),
    "coimbatore": (11.0168, 76.9558),
    "noida": (28.5355, 77.3910),
    "ahmedabad": (23.0225, 72.5714),
}


def backfill_geo_coords(db: Session) -> tuple[int, int]:
    """Populate missing lat/lng coordinates for companies and hotels."""
    c_updated = 0
    for c in db.execute(select(Company)).scalars().all():
        if c.latitude is None or c.longitude is None:
            coords = COMPANY_COORDS.get(c.slug) or CITY_FALLBACK_COORDS.get(c.city.lower())
            if coords:
                c.latitude, c.longitude = coords
                c_updated += 1

    h_updated = 0
    for h in db.execute(select(Hotel)).scalars().all():
        if h.latitude is None or h.longitude is None:
            coords = HOTEL_COORDS.get(h.slug) or CITY_FALLBACK_COORDS.get(h.city.lower())
            if coords:
                h.latitude, h.longitude = coords
                h_updated += 1

    if c_updated or h_updated:
        db.commit()
        logger.info("Backfilled geo coords for %d companies and %d hotels.", c_updated, h_updated)
    return c_updated, h_updated


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    session = SessionLocal()
    try:
        cc, hh = backfill_geo_coords(session)
        print(f"Geo backfill complete: {cc} companies, {hh} hotels.")
    finally:
        session.close()
