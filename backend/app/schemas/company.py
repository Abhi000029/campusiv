"""Pydantic v2 schemas for companies, company registration, and ML recommendations."""

from __future__ import annotations

from datetime import datetime

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator, model_validator


class CompanyPublic(BaseModel):
    """Public representation of a verified Industrial Visit company."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    slug: str
    city: str
    state: str
    address: str = ""
    location_url: str = ""
    latitude: float | None = None
    longitude: float | None = None
    industry: str
    department_tags: list[str]
    description: str
    visit_duration_hours: int
    capacity_min: int
    capacity_max: int
    fee_per_student_inr: int
    best_months: str
    contact_email: str
    contact_phone: str = ""
    website: str = ""
    highlights: list[str]
    safety_notes: str
    is_verified: bool
    source: str = "seed"
    created_at: datetime

    @classmethod
    def from_orm_model(cls, company) -> "CompanyPublic":
        """Map SQLAlchemy Company model (CSV/semicolon text fields -> lists)."""
        return cls(
            id=company.id,
            name=company.name,
            slug=company.slug,
            city=company.city,
            state=company.state,
            address=getattr(company, "address", "") or "",
            location_url=getattr(company, "location_url", "") or "",
            latitude=getattr(company, "latitude", None),
            longitude=getattr(company, "longitude", None),
            industry=company.industry,
            department_tags=[t.strip() for t in company.department_tags.split(",") if t.strip()],
            description=company.description,
            visit_duration_hours=company.visit_duration_hours,
            capacity_min=company.capacity_min,
            capacity_max=company.capacity_max,
            fee_per_student_inr=company.fee_per_student_inr,
            best_months=company.best_months,
            contact_email=company.contact_email,
            contact_phone=getattr(company, "contact_phone", "") or "",
            website=getattr(company, "website", "") or "",
            highlights=[h.strip() for h in company.highlights.split(";") if h.strip()],
            safety_notes=company.safety_notes,
            is_verified=company.is_verified,
            source=getattr(company, "source", "seed") or "seed",
            created_at=company.created_at,
        )


class RegisterCompanyRequest(BaseModel):
    """Self-service company listing registration payload."""

    name: str = Field(..., min_length=2, max_length=160)
    city: str = Field(..., min_length=2, max_length=80)
    state: str = Field(..., min_length=2, max_length=80)
    address: str = Field(default="", max_length=255)
    location_url: str = Field(default="", max_length=400)
    industry: str = Field(..., min_length=2, max_length=80)
    department_tags: str = Field(..., min_length=2, max_length=400)
    description: str = Field(..., min_length=10, max_length=2000)
    visit_duration_hours: int = Field(default=3, ge=1, le=10)
    capacity_min: int = Field(default=15, ge=5, le=200)
    capacity_max: int = Field(default=60, ge=5, le=500)
    fee_per_student_inr: int = Field(default=0, ge=0, le=50000)
    best_months: str = Field(default="Year-round", max_length=120)
    contact_email: EmailStr
    contact_phone: str = Field(..., min_length=7, max_length=40)
    website: str = Field(default="", max_length=255)
    highlights: str = Field(..., min_length=5, max_length=1000)
    safety_notes: str = Field(default="College ID card and closed-toe shoes mandatory.", max_length=600)

    @field_validator(
        "name",
        "city",
        "state",
        "address",
        "location_url",
        "industry",
        "department_tags",
        "description",
        "best_months",
        "contact_phone",
        "website",
        "highlights",
        "safety_notes",
    )
    @classmethod
    def clean_text(cls, value: str) -> str:
        return " ".join(value.strip().split())

    @field_validator("website")
    @classmethod
    def normalize_website(cls, value: str) -> str:
        if not value:
            return ""
        if value.startswith(("http://", "https://")):
            return value
        return f"https://{value}"

    @model_validator(mode="after")
    def check_capacity(self) -> "RegisterCompanyRequest":
        if self.capacity_max < self.capacity_min:
            raise ValueError("Maximum capacity must be >= minimum capacity.")
        return self


class CompanyListData(BaseModel):
    """Paginated company catalog response with filter facets."""

    items: list[CompanyPublic]
    total: int
    cities: list[str]
    industries: list[str]


class RecommendedCompanyItem(BaseModel):
    """Company enriched with TF-IDF cosine similarity match metadata."""

    company: CompanyPublic
    match_score: float
    match_percent: int
    reason: str
