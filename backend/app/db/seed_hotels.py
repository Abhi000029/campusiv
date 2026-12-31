"""Idempotent seed catalog of group-friendly hotels and company contact backfill."""

from __future__ import annotations

import logging

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.security import utc_now
from app.db.session import SessionLocal
from app.models.company import Company
from app.models.hotel import Hotel

logger = logging.getLogger(__name__)

COMPANY_CONTACT_BACKFILL: dict[str, tuple[str, str]] = {
    "aerorobotics-labs-bengaluru": ("https://aerorobotics.example.in", "+91 80 4120 3301"),
    "cloudscale-systems-bengaluru": ("https://cloudscale.example.in", "+91 80 4120 4410"),
    "deccan-precision-automotive-pune": ("https://deccanauto.example.in", "+91 20 6602 1800"),
    "sahyadri-semiconductor-pune": ("https://sahyadrisemi.example.in", "+91 20 6602 2240"),
    "coromandel-grid-solar-chennai": ("https://coromandelgrid.example.in", "+91 44 2850 7100"),
    "southern-aero-structures-chennai": ("https://southernaero.example.in", "+91 44 2850 8890"),
    "genomebridge-biopharma-hyderabad": ("https://genomebridge.example.in", "+91 40 2300 4500"),
    "deccan-fintech-hub-hyderabad": ("https://deccanfintech.example.in", "+91 40 2300 6120"),
    "harborlogic-smart-ports-mumbai": ("https://harborlogic.example.in", "+91 22 4090 1200"),
    "westcoast-metro-infra-mumbai": ("https://westcoastmetro.example.in", "+91 22 4090 3450"),
    "kovai-textile-automation-coimbatore": ("https://kovaitextiles.example.in", "+91 422 2540 900"),
    "nilgiri-pump-works-coimbatore": ("https://nilgiripumps.example.in", "+91 422 2540 610"),
    "yamuna-smart-mobility-noida": ("https://yamunamobility.example.in", "+91 120 4510 300"),
    "northstar-data-centers-noida": ("https://northstardc.example.in", "+91 120 4510 880"),
    "sabarmati-green-chemicals-ahmedabad": ("https://sabarmatichem.example.in", "+91 79 2640 7700"),
    "vikas-agrofresh-ahmedabad": ("https://vikasagro.example.in", "+91 79 2640 9120"),
}

SEED_HOTELS: list[dict] = [
    {
        "name": "MetroStay Campus Residency",
        "slug": "metrostay-campus-bengaluru",
        "city": "Bengaluru",
        "state": "Karnataka",
        "address": "Electronic City Phase 1, Hosur Road, Bengaluru",
        "star_rating": 4.0,
        "price_per_night_inr": 1150,
        "max_group_capacity": 80,
        "amenities": "Bus Parking, Free Breakfast, High-Speed Wi-Fi, Conference Hall, Triple Rooms",
        "description": "Group-friendly business hotel minutes from Bengaluru's tech parks with dedicated coach parking and student meal plans.",
        "website": "https://metrostay.example.in",
        "contact_phone": "+91 80 4901 1122",
        "contact_email": "groups@metrostay.example.in",
    },
    {
        "name": "Indiranagar Youth Lodge & Suites",
        "slug": "indiranagar-youth-lodge-bengaluru",
        "city": "Bengaluru",
        "state": "Karnataka",
        "address": "100 Feet Road, Indiranagar, Bengaluru",
        "star_rating": 3.5,
        "price_per_night_inr": 850,
        "max_group_capacity": 60,
        "amenities": "Wi-Fi, Dormitories, Veg Buffet, 24x7 Security, CCTV",
        "description": "Budget-smart accommodation designed for college IV batches with separate wings for students and faculty.",
        "website": "https://indiranagarlodge.example.in",
        "contact_phone": "+91 80 4901 7788",
        "contact_email": "bookings@indiranagarlodge.example.in",
    },
    {
        "name": "Hinjewadi Horizon Suites",
        "slug": "hinjewadi-horizon-pune",
        "city": "Pune",
        "state": "Maharashtra",
        "address": "Hinjewadi Rajiv Gandhi Infotech Park, Pune",
        "star_rating": 4.2,
        "price_per_night_inr": 1250,
        "max_group_capacity": 75,
        "amenities": "Coach Parking, Breakfast Buffet, Wi-Fi, Meeting Room, AC Rooms",
        "description": "Ideal base for Pune automotive and electronics IV visits with quick expressway access.",
        "website": "https://hinjewadihorizon.example.in",
        "contact_phone": "+91 20 6721 4400",
        "contact_email": "sales@hinjewadihorizon.example.in",
    },
    {
        "name": "Sahyadri Transit Inn",
        "slug": "sahyadri-transit-inn-pune",
        "city": "Pune",
        "state": "Maharashtra",
        "address": "Pimpri-Chinchwad Industrial Belt, Pune",
        "star_rating": 3.6,
        "price_per_night_inr": 900,
        "max_group_capacity": 55,
        "amenities": "Free Breakfast, Wi-Fi, Bus Parking, Group Dining",
        "description": "Clean, safe mid-range stay near Pimpri-Chinchwad factories with flexible early check-in for IV buses.",
        "website": "https://sahyadriinn.example.in",
        "contact_phone": "+91 20 6721 9090",
        "contact_email": "desk@sahyadriinn.example.in",
    },
    {
        "name": "Guindy Corporate Residency",
        "slug": "guindy-corporate-chennai",
        "city": "Chennai",
        "state": "Tamil Nadu",
        "address": "Mount Road, Guindy, Chennai",
        "star_rating": 4.0,
        "price_per_night_inr": 1100,
        "max_group_capacity": 70,
        "amenities": "Bus Parking, South & North Indian Meals, Wi-Fi, Seminar Hall, AC Rooms",
        "description": "Conveniently located between Guindy and Sriperumbudur industrial corridors with group buffet dining.",
        "website": "https://guindyresidency.example.in",
        "contact_phone": "+91 44 2234 5566",
        "contact_email": "groups@guindyresidency.example.in",
    },
    {
        "name": "Marina Breeze Group Stay",
        "slug": "marina-breeze-chennai",
        "city": "Chennai",
        "state": "Tamil Nadu",
        "address": "OMR Sholinganallur, Chennai",
        "star_rating": 3.7,
        "price_per_night_inr": 880,
        "max_group_capacity": 65,
        "amenities": "Wi-Fi, Breakfast Included, Laundry, 24x7 Reception",
        "description": "Student-friendly rooms along Chennai's OMR corridor with easy access to aerospace and energy parks.",
        "website": "https://marinabreeze.example.in",
        "contact_phone": "+91 44 2234 8811",
        "contact_email": "stay@marinabreeze.example.in",
    },
    {
        "name": "HITEC Park Grand Inn",
        "slug": "hitec-park-grand-hyderabad",
        "city": "Hyderabad",
        "state": "Telangana",
        "address": "Madhapur, HITEC City, Hyderabad",
        "star_rating": 4.3,
        "price_per_night_inr": 1300,
        "max_group_capacity": 90,
        "amenities": "Bus Parking, Free Breakfast, Wi-Fi, Auditorium, Triple Rooms",
        "description": "Large-capacity hotel built for university cohorts visiting Genome Valley and HITEC City IT campuses.",
        "website": "https://hitecgrand.example.in",
        "contact_phone": "+91 40 2311 4040",
        "contact_email": "groups@hitecgrand.example.in",
    },
    {
        "name": "Charminar Comfort Lodge",
        "slug": "charminar-comfort-hyderabad",
        "city": "Hyderabad",
        "state": "Telangana",
        "address": "Gachibowli Circle, Hyderabad",
        "star_rating": 3.6,
        "price_per_night_inr": 850,
        "max_group_capacity": 50,
        "amenities": "Wi-Fi, Veg/Non-Veg Meals, CCTV, Doctor on Call",
        "description": "Affordable, well-connected accommodation with dedicated faculty rooms and curated city sightseeing support.",
        "website": "https://charminarcomfort.example.in",
        "contact_phone": "+91 40 2311 7272",
        "contact_email": "reservations@charminarcomfort.example.in",
    },
    {
        "name": "NaviBay Scholar Suites",
        "slug": "navibay-scholar-mumbai",
        "city": "Mumbai",
        "state": "Maharashtra",
        "address": "Vashi Sector 17, Navi Mumbai",
        "star_rating": 4.1,
        "price_per_night_inr": 1450,
        "max_group_capacity": 70,
        "amenities": "Bus Parking, Free Breakfast, Wi-Fi, Conference Room, AC Rooms",
        "description": "Safe Navi Mumbai hub near port terminals, metro depots, and business districts with coach access.",
        "website": "https://navibaysuites.example.in",
        "contact_phone": "+91 22 2789 3100",
        "contact_email": "groups@navibaysuites.example.in",
    },
    {
        "name": "Powai Lakeview Hostel & Inn",
        "slug": "powai-lakeview-mumbai",
        "city": "Mumbai",
        "state": "Maharashtra",
        "address": "Powai Vihar Road, Mumbai",
        "star_rating": 3.8,
        "price_per_night_inr": 1050,
        "max_group_capacity": 50,
        "amenities": "Wi-Fi, Dorms & Twin Rooms, Study Lounge, 24x7 Security",
        "description": "Academic-friendly stay near Powai with quiet briefing rooms and reliable airport/rail connectivity.",
        "website": "https://powailakeview.example.in",
        "contact_phone": "+91 22 2789 6644",
        "contact_email": "desk@powailakeview.example.in",
    },
    {
        "name": "Kovai Green Valley Residency",
        "slug": "kovai-green-valley-coimbatore",
        "city": "Coimbatore",
        "state": "Tamil Nadu",
        "address": "Avinashi Road, Peelamedu, Coimbatore",
        "star_rating": 4.0,
        "price_per_night_inr": 950,
        "max_group_capacity": 85,
        "amenities": "Bus Parking, Veg Breakfast, Wi-Fi, Banquet Hall, AC Rooms",
        "description": "Top choice for Coimbatore manufacturing and textile IV batches with spacious bus turnaround.",
        "website": "https://kovaigreenvalley.example.in",
        "contact_phone": "+91 422 2590 400",
        "contact_email": "bookings@kovaigreenvalley.example.in",
    },
    {
        "name": "CottonCity Student Inn",
        "slug": "cottoncity-student-coimbatore",
        "city": "Coimbatore",
        "state": "Tamil Nadu",
        "address": "Gandhipuram Central, Coimbatore",
        "star_rating": 3.5,
        "price_per_night_inr": 720,
        "max_group_capacity": 60,
        "amenities": "Wi-Fi, Triple Sharing, Hot Water, Group Meals",
        "description": "Economical central stay ideal for 2–3 day college trips visiting Peelamedu and SIDCO estates.",
        "website": "https://cottoncityinn.example.in",
        "contact_phone": "+91 422 2590 822",
        "contact_email": "stay@cottoncityinn.example.in",
    },
    {
        "name": "Yamuna Express Business Stay",
        "slug": "yamuna-express-noida",
        "city": "Noida",
        "state": "Uttar Pradesh",
        "address": "Sector 62, Institutional Area, Noida",
        "star_rating": 4.1,
        "price_per_night_inr": 1180,
        "max_group_capacity": 80,
        "amenities": "Bus Parking, Free Breakfast, Wi-Fi, Seminar Room, AC Rooms",
        "description": "Positioned inside Noida's institutional belt with easy metro access and group check-in desk.",
        "website": "https://yamunaexpressstay.example.in",
        "contact_phone": "+91 120 4220 510",
        "contact_email": "groups@yamunaexpressstay.example.in",
    },
    {
        "name": "NCR Campus Comforts",
        "slug": "ncr-campus-comforts-noida",
        "city": "Noida",
        "state": "Uttar Pradesh",
        "address": "Knowledge Park III, Greater Noida",
        "star_rating": 3.6,
        "price_per_night_inr": 860,
        "max_group_capacity": 70,
        "amenities": "Wi-Fi, Hostel-Style Wings, Mess Dining, CCTV, Laundry",
        "description": "Purpose-built for visiting college groups attending electronics, IoT, and data-center tours.",
        "website": "https://ncrcampuscomforts.example.in",
        "contact_phone": "+91 120 4220 930",
        "contact_email": "desk@ncrcampuscomforts.example.in",
    },
    {
        "name": "Sabarmati Riverfront Residency",
        "slug": "sabarmati-riverfront-ahmedabad",
        "city": "Ahmedabad",
        "state": "Gujarat",
        "address": "Ashram Road, Navrangpura, Ahmedabad",
        "star_rating": 4.2,
        "price_per_night_inr": 1120,
        "max_group_capacity": 75,
        "amenities": "Bus Parking, Pure Veg Buffet, Wi-Fi, Conference Hall, AC Rooms",
        "description": "Well-rated riverfront hotel serving chemical, food-tech, and engineering IV delegations.",
        "website": "https://sabarmatiresidency.example.in",
        "contact_phone": "+91 79 2754 2200",
        "contact_email": "groups@sabarmatiresidency.example.in",
    },
    {
        "name": "SG Highway Scholar Lodge",
        "slug": "sg-highway-scholar-ahmedabad",
        "city": "Ahmedabad",
        "state": "Gujarat",
        "address": "SG Highway, Thaltej, Ahmedabad",
        "star_rating": 3.6,
        "price_per_night_inr": 820,
        "max_group_capacity": 60,
        "amenities": "Breakfast Included, Wi-Fi, Group Parking, 24x7 Front Desk",
        "description": "Comfortable budget stay with rapid highway access to Sanand and GIDC industrial zones.",
        "website": "https://sghighwaylodge.example.in",
        "contact_phone": "+91 79 2754 6670",
        "contact_email": "bookings@sghighwaylodge.example.in",
    },
]


def seed_hotels_and_backfill(db: Session) -> tuple[int, int]:
    """Seed hotels and backfill website/phone contacts on seeded companies."""
    updated_companies = 0
    companies = db.execute(select(Company)).scalars().all()
    for comp in companies:
        info = COMPANY_CONTACT_BACKFILL.get(comp.slug)
        if info:
            website, phone = info
            changed = False
            if not comp.website:
                comp.website = website
                changed = True
            if not comp.contact_phone:
                comp.contact_phone = phone
                changed = True
            if changed:
                updated_companies += 1

    existing_slugs = set(db.execute(select(Hotel.slug)).scalars().all())
    added_hotels = 0
    now = utc_now()
    for item in SEED_HOTELS:
        if item["slug"] in existing_slugs:
            continue
        db.add(Hotel(**item, is_verified=True, created_at=now))
        added_hotels += 1

    if updated_companies or added_hotels:
        db.commit()
        logger.info(
            "Backfilled %d company contacts and seeded %d hotels.",
            updated_companies,
            added_hotels,
        )
    return updated_companies, added_hotels


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    session = SessionLocal()
    try:
        comp_cnt, hotel_cnt = seed_hotels_and_backfill(session)
        print(f"Done. Backfilled {comp_cnt} companies, added {hotel_cnt} hotels.")
    finally:
        session.close()
