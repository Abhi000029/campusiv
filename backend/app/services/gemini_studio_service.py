"""Gemini Studio service powered by the official google-genai Interactions API.

Provides:
1. Multi-turn stateful Trip Advisor chat (using ``previous_interaction_id``) with
   optional Google Search grounding and automatic fallback if search quota is unavailable.
2. Structured Company Pre-Visit Briefing (recent focus areas, tour expectations,
   smart questions, career paths, safety tips, optional web citations).
3. Structured Smart Packing, Documents & Safety Prep Checklist.
4. Structured Trip Budget Optimizer grounded in CampusIV's live company & hotel catalog.
"""

from __future__ import annotations

import logging
from typing import Any

from pydantic import BaseModel, Field

from app.models.company import Company
from app.models.hotel import Hotel
from app.models.user import User
from app.services.ai_service import AIService, _extract_json_object

logger = logging.getLogger(__name__)


# --- Response Schemas ---
class CitationLink(BaseModel):
    title: str
    url: str


class GeminiChatResult(BaseModel):
    reply: str
    interaction_id: str | None = None
    model_used: str | None = None
    generation_mode: str = "ai"
    grounded: bool = False
    grounding_note: str = ""
    citations: list[CitationLink] = Field(default_factory=list)
    search_queries: list[str] = Field(default_factory=list)


class CompanyBriefResult(BaseModel):
    company_name: str
    city: str
    overview: str
    recent_focus_areas: list[str] = Field(default_factory=list)
    tour_expectations: list[str] = Field(default_factory=list)
    smart_questions_to_ask: list[str] = Field(default_factory=list)
    career_paths: list[str] = Field(default_factory=list)
    dress_and_entry_tips: list[str] = Field(default_factory=list)
    model_used: str | None = None
    generation_mode: str = "ai"
    grounded: bool = False
    citations: list[CitationLink] = Field(default_factory=list)


class PrepChecklistResult(BaseModel):
    destination_city: str
    duration_days: int
    travel_month: str
    weather_and_season_note: str
    packing_list: list[str] = Field(default_factory=list)
    documents_required: list[str] = Field(default_factory=list)
    safety_reminders: list[str] = Field(default_factory=list)
    questions_for_engineers: list[str] = Field(default_factory=list)
    local_tips: list[str] = Field(default_factory=list)
    model_used: str | None = None
    generation_mode: str = "ai"


class BudgetBreakdownItem(BaseModel):
    category: str
    per_student_inr: int
    note: str


class BudgetAdvisorResult(BaseModel):
    destination_city: str
    student_count: int
    duration_days: int
    target_budget_inr: int
    estimated_per_student_inr: int
    estimated_cohort_total_inr: int
    verdict: str
    breakdown: list[BudgetBreakdownItem] = Field(default_factory=list)
    saving_tips: list[str] = Field(default_factory=list)
    recommended_stay: str = ""
    model_used: str | None = None
    generation_mode: str = "ai"


# --- Helpers ---
def _candidate_models(configured_model: str) -> list[str]:
    return list(
        dict.fromkeys(
            [
                "gemini-helium",
                configured_model,
                "gemini-3.5-flash-lite",
                "gemini-3.1-flash-lite",
            ]
        )
    )


def _extract_grounding(interaction: Any) -> tuple[list[CitationLink], list[str], bool]:
    """Pull clickable URL citations and search queries from an Interaction's steps."""
    citations: list[CitationLink] = []
    seen_urls: set[str] = set()
    queries: list[str] = []

    for step in getattr(interaction, "steps", None) or []:
        stype = getattr(step, "type", "")
        if stype == "google_search_call":
            args = getattr(step, "arguments", None)
            q_list = (
                args.get("queries")
                if isinstance(args, dict)
                else getattr(args, "queries", None)
            )
            if isinstance(q_list, list):
                queries.extend(str(q) for q in q_list if q)
        elif stype == "model_output":
            for item in getattr(step, "content", None) or []:
                if getattr(item, "type", "") != "text":
                    continue
                for ann in getattr(item, "annotations", None) or []:
                    if getattr(ann, "type", "") == "url_citation":
                        url = str(getattr(ann, "url", "") or "").strip()
                        title = str(getattr(ann, "title", "") or url).strip()
                        if url and url.startswith(("http://", "https://")) and url not in seen_urls:
                            seen_urls.add(url)
                            citations.append(CitationLink(title=title[:80], url=url))

    return citations[:8], list(dict.fromkeys(queries))[:5], bool(citations or queries)


def _invoke_gemini(
    *,
    prompt: str,
    previous_interaction_id: str | None = None,
    use_web_search: bool = False,
) -> tuple[Any | None, str | None, bool, str]:
    """Run an Interactions API call with automatic model & grounding fallback.

    Returns ``(interaction, model_used, used_search, grounding_note)``.
    """
    ai_svc = AIService()
    if not ai_svc.is_configured:
        return None, None, False, "AI_API_KEY is not configured — showing smart fallback."

    client = ai_svc._get_client()
    models = _candidate_models(ai_svc.settings.ai_model)
    grounding_note = ""

    # Attempt Google Search grounding first when requested
    if use_web_search:
        for model_name in models[:2]:
            try:
                kwargs: dict[str, Any] = {
                    "model": model_name,
                    "input": prompt,
                    "tools": [{"type": "google_search"}],
                }
                if previous_interaction_id:
                    kwargs["previous_interaction_id"] = previous_interaction_id
                interaction = client.interactions.create(**kwargs)
                return interaction, model_name, True, ""
            except Exception as exc:
                err_name = type(exc).__name__
                logger.warning(
                    "Gemini web-search call failed on '%s' (%s); falling back to standard mode.",
                    model_name,
                    err_name,
                )
                grounding_note = (
                    "Live Google Search grounding unavailable on current API quota; "
                    "answered directly using Gemini."
                )

    # Standard Interactions API call (fast, free-tier friendly)
    for model_name in models:
        try:
            kwargs = {"model": model_name, "input": prompt}
            if previous_interaction_id:
                kwargs["previous_interaction_id"] = previous_interaction_id
            interaction = client.interactions.create(**kwargs)
            return interaction, model_name, False, grounding_note
        except Exception as exc:
            logger.warning(
                "Gemini model '%s' failed (%s); trying next fallback.",
                model_name,
                type(exc).__name__,
            )

    return None, None, False, "Gemini API temporarily unavailable — showing smart fallback."


# --- Public Service Functions ---
def run_trip_advisor_chat(
    *,
    message: str,
    user: User,
    companies: list[Company],
    hotels: list[Hotel],
    previous_interaction_id: str | None = None,
    use_web_search: bool = False,
) -> GeminiChatResult:
    """Answer any IV/trip question with multi-turn Gemini context."""
    city_names = sorted({c.city for c in companies})
    hotel_summary = ", ".join(f"{h.name} ({h.city}, ₹{h.price_per_night_inr}/night)" for h in hotels[:8])
    company_summary = ", ".join(f"{c.name} ({c.city})" for c in companies[:10])

    # Include compact profile context on first turn (server remembers subsequent turns via previous_interaction_id)
    if not previous_interaction_id:
        prompt = (
            "You are CampusIV Gemini Advisor — a sharp, helpful Indian college Industrial Visit (IV) "
            "and educational trip assistant. Answer concisely with practical bullet points where useful. "
            "Never invent verified phone numbers; remind users that only company HR approves visits via "
            "CampusIV's Magic-Link portal.\n\n"
            f"Student/Coordinator Profile: {user.full_name}, {user.role.value}, "
            f"{user.college}, {user.department} ({user.year}), "
            f"preferred city: {user.preferred_city or 'Flexible'}, "
            f"dietary: {user.dietary_preference or 'Standard'}.\n"
            f"Catalog cities: {', '.join(city_names)}.\n"
            f"Sample verified companies: {company_summary}.\n"
            f"Sample group hotels: {hotel_summary}.\n\n"
            f"User Question: {message.strip()}"
        )
    else:
        prompt = message.strip()

    interaction, model_used, attempted_search, note = _invoke_gemini(
        prompt=prompt,
        previous_interaction_id=previous_interaction_id,
        use_web_search=use_web_search,
    )

    if interaction is None:
        return GeminiChatResult(
            reply=(
                f"Here is a quick CampusIV tip for **{user.department}** ({user.college}): "
                f"Our verified catalog currently covers **{len(companies)} companies** and "
                f"**{len(hotels)} group hotels** across {', '.join(city_names)}. "
                "Try opening **Auto-Plan**, **Interactive Map**, or retry this question shortly when Gemini is available."
            ),
            interaction_id=None,
            model_used=None,
            generation_mode="smart_fallback",
            grounded=False,
            grounding_note=note,
        )

    citations, queries, has_grounding = _extract_grounding(interaction)
    reply_text = (interaction.output_text or "").strip() or "I couldn't generate a response for that prompt. Please rephrase and try again."
    return GeminiChatResult(
        reply=reply_text,
        interaction_id=getattr(interaction, "id", None),
        model_used=model_used,
        generation_mode="ai",
        grounded=bool(attempted_search and has_grounding),
        grounding_note=note,
        citations=citations,
        search_queries=queries,
    )


def generate_company_brief(
    *,
    company: Company,
    user: User,
    use_web_search: bool = False,
) -> CompanyBriefResult:
    """Create a structured student pre-visit briefing for a verified company."""
    prompt = f"""Prepare a practical Industrial Visit pre-visit briefing for Indian college students visiting:
- Company: {company.name}
- City: {company.city}, {company.state}
- Industry: {company.industry}
- Description: {company.description}
- Known highlights: {company.highlights}
- Safety notes: {company.safety_notes}
- Student Cohort: {user.department} ({user.year}) from {user.college}

Return ONLY valid JSON (no markdown fences, no extra prose):
{{
  "overview": "2 concise sentences on why this visit matters for {user.department} students",
  "recent_focus_areas": ["3-4 technology or business focus areas"],
  "tour_expectations": ["3-4 things students will likely observe or learn"],
  "smart_questions_to_ask": ["5 insightful, specific questions students can ask host engineers"],
  "career_paths": ["3-4 entry-level roles, internships, or skills valued here"],
  "dress_and_entry_tips": ["3-4 practical entry/ID/dress-code tips"]
}}"""

    interaction, model_used, attempted_search, _ = _invoke_gemini(
        prompt=prompt,
        use_web_search=use_web_search,
    )
    if interaction is not None:
        try:
            data = _extract_json_object(interaction.output_text or "")
            citations, _, has_grounding = _extract_grounding(interaction)
            return CompanyBriefResult(
                company_name=company.name,
                city=company.city,
                overview=str(data.get("overview") or company.description),
                recent_focus_areas=[str(x) for x in (data.get("recent_focus_areas") or [])][:5],
                tour_expectations=[str(x) for x in (data.get("tour_expectations") or [])][:5],
                smart_questions_to_ask=[str(x) for x in (data.get("smart_questions_to_ask") or [])][:6],
                career_paths=[str(x) for x in (data.get("career_paths") or [])][:5],
                dress_and_entry_tips=[str(x) for x in (data.get("dress_and_entry_tips") or [])][:5],
                model_used=model_used,
                generation_mode="ai",
                grounded=bool(attempted_search and has_grounding),
                citations=citations,
            )
        except Exception as exc:
            logger.warning("Failed parsing company brief JSON (%s); using fallback.", type(exc).__name__)

    return CompanyBriefResult(
        company_name=company.name,
        city=company.city,
        overview=company.description,
        recent_focus_areas=[company.industry, "Quality & Process Automation", "Campus Talent Programs"],
        tour_expectations=[h.strip() for h in company.highlights.split(";") if h.strip()] or ["Campus overview"],
        smart_questions_to_ask=[
            f"What core tools or platforms power daily work in {company.industry}?",
            "How can final-year students prepare portfolios for internships here?",
            "What safety or compliance metrics matter most on the floor?",
            "Which real-world problem surprised your engineering team this year?",
            "What does a typical onboarding path look like for fresh graduates?",
        ],
        career_paths=[f"{user.department} Graduate Trainee", "Operations / QA Engineer", "R&D / Internship Tracks"],
        dress_and_entry_tips=[
            company.safety_notes or "Carry official college authorization letter and photo ID.",
            "Wear closed shoes and smart formal/college uniform attire.",
            "Arrive 20 minutes early for security badge verification.",
        ],
        model_used=None,
        generation_mode="smart_fallback",
        grounded=False,
    )


def generate_prep_checklist(
    *,
    destination_city: str,
    duration_days: int,
    travel_month: str,
    user: User,
    focus_notes: str = "",
) -> PrepChecklistResult:
    """Generate a tailored packing, documents, safety & engineer Q&A checklist."""
    prompt = f"""Build a crisp Industrial Visit preparation checklist for Indian college students:
- Destination: {destination_city}
- Duration: {duration_days} day(s)
- Travel Month: {travel_month}
- Cohort: {user.department} ({user.year}), {user.college}
- Dietary preference: {user.dietary_preference or "Standard"}
- Extra notes: {focus_notes or "None"}

Return ONLY valid JSON:
{{
  "weather_and_season_note": "1-2 sentences on typical weather in {destination_city} during {travel_month}",
  "packing_list": ["6-8 concise items"],
  "documents_required": ["5-6 official documents"],
  "safety_reminders": ["4-5 practical health/bus/plant safety reminders"],
  "questions_for_engineers": ["4-5 smart questions tailored to {user.department}"],
  "local_tips": ["3-4 food/transit/commute tips for {destination_city}"]
}}"""

    interaction, model_used, _, _ = _invoke_gemini(prompt=prompt, use_web_search=False)
    if interaction is not None:
        try:
            data = _extract_json_object(interaction.output_text or "")
            return PrepChecklistResult(
                destination_city=destination_city,
                duration_days=duration_days,
                travel_month=travel_month,
                weather_and_season_note=str(data.get("weather_and_season_note") or ""),
                packing_list=[str(x) for x in (data.get("packing_list") or [])][:10],
                documents_required=[str(x) for x in (data.get("documents_required") or [])][:8],
                safety_reminders=[str(x) for x in (data.get("safety_reminders") or [])][:7],
                questions_for_engineers=[str(x) for x in (data.get("questions_for_engineers") or [])][:6],
                local_tips=[str(x) for x in (data.get("local_tips") or [])][:6],
                model_used=model_used,
                generation_mode="ai",
            )
        except Exception as exc:
            logger.warning("Failed parsing prep checklist JSON (%s); using fallback.", type(exc).__name__)

    return PrepChecklistResult(
        destination_city=destination_city,
        duration_days=duration_days,
        travel_month=travel_month,
        weather_and_season_note=f"Check the 5-day forecast for {destination_city} in {travel_month} before departure.",
        packing_list=[
            "Closed-toe shoes (mandatory for plant floors)",
            "Formal/college uniform attire",
            "Refillable water bottle & ORS packets",
            "Power bank & charging cables",
            "Small notebook & pen (phones may be restricted inside plants)",
            "Basic first-aid & personal medicines",
        ],
        documents_required=[
            "Valid College Photo ID card",
            "Government Photo ID (Aadhaar / Driving License)",
            "Signed Parent Consent Form",
            "HOD Permission Letter on college letterhead",
            "Company HR Magic-Link Confirmation printout",
        ],
        safety_reminders=[
            "Stay with your assigned student leader group during transit.",
            "Do not click photos in restricted manufacturing/defense zones.",
            "Save coordinator emergency numbers offline before leaving campus.",
            "Drink sealed/filtered water and verify meal hygiene.",
        ],
        questions_for_engineers=[
            f"How do {user.department} fundamentals apply on the production floor?",
            "What skills differentiate top internship applicants?",
            "What emerging tools will transform your team over the next 2 years?",
            "How are quality and safety measured in real time?",
        ],
        local_tips=[
            f"Allow extra traffic buffers inside {destination_city} during peak morning hours.",
            "Keep small cash handy alongside UPI for local transit and snacks.",
        ],
        model_used=None,
        generation_mode="smart_fallback",
    )


def generate_budget_advice(
    *,
    destination_city: str,
    duration_days: int,
    student_count: int,
    target_budget_inr: int,
    companies: list[Company],
    hotels: list[Hotel],
    user: User,
) -> BudgetAdvisorResult:
    """Analyze real CampusIV company fees & hotel rates to optimize student budget."""
    city_hotels = [h for h in hotels if h.city.lower() == destination_city.lower()] or hotels[:4]
    city_companies = [c for c in companies if c.city.lower() == destination_city.lower()] or companies[:4]
    cheapest_hotel = min(city_hotels, key=lambda h: h.price_per_night_inr)
    nights = max(1, duration_days - 1) if duration_days > 1 else 0
    hotel_per_student = round((cheapest_hotel.price_per_night_inr * nights) / 3) if nights else 0
    company_fee_est = sum(c.fee_per_student_inr for c in city_companies[:2])

    hotels_text = "\n".join(
        f"- {h.name}: ₹{h.price_per_night_inr}/room/night (max {h.max_group_capacity} guests)"
        for h in city_hotels[:5]
    )
    comps_text = "\n".join(
        f"- {c.name}: ₹{c.fee_per_student_inr}/student ({c.industry})"
        for c in city_companies[:5]
    )

    prompt = f"""You are a realistic Indian college IV budget strategist.
Cohort: {student_count} {user.department} students, {duration_days} day(s) in {destination_city}.
Target budget per student: ₹{target_budget_inr}.

Available verified hotels in {destination_city} (assume triple sharing for students):
{hotels_text}

Available verified companies in {destination_city}:
{comps_text}

Return ONLY valid JSON:
{{
  "estimated_per_student_inr": 0,
  "verdict": "1-2 sentences stating whether ₹{target_budget_inr} is comfortable, tight, or underfunded and why",
  "recommended_stay": "Best hotel name from the list above with short reason",
  "breakdown": [
    {{"category": "Stay (triple share)", "per_student_inr": 0, "note": "short explanation"}},
    {{"category": "Local & Intercity Bus", "per_student_inr": 0, "note": "short explanation"}},
    {{"category": "Meals & Hydration", "per_student_inr": 0, "note": "short explanation"}},
    {{"category": "Company Fees & Misc", "per_student_inr": 0, "note": "short explanation"}}
  ],
  "saving_tips": ["4 actionable INR-saving tips for college batches"]
}}"""

    interaction, model_used, _, _ = _invoke_gemini(prompt=prompt, use_web_search=False)
    if interaction is not None:
        try:
            data = _extract_json_object(interaction.output_text or "")
            items = [
                BudgetBreakdownItem(
                    category=str(b.get("category") or "Expense"),
                    per_student_inr=max(0, int(b.get("per_student_inr") or 0)),
                    note=str(b.get("note") or ""),
                )
                for b in (data.get("breakdown") or [])
            ]
            est_per = max(0, int(data.get("estimated_per_student_inr") or sum(i.per_student_inr for i in items)))
            return BudgetAdvisorResult(
                destination_city=destination_city,
                student_count=student_count,
                duration_days=duration_days,
                target_budget_inr=target_budget_inr,
                estimated_per_student_inr=est_per,
                estimated_cohort_total_inr=est_per * student_count,
                verdict=str(data.get("verdict") or ""),
                recommended_stay=str(data.get("recommended_stay") or cheapest_hotel.name),
                breakdown=items,
                saving_tips=[str(t) for t in (data.get("saving_tips") or [])][:5],
                model_used=model_used,
                generation_mode="ai",
            )
        except Exception as exc:
            logger.warning("Failed parsing budget advice JSON (%s); using fallback.", type(exc).__name__)

    bus_est = 450 * duration_days
    meal_est = 350 * duration_days
    total_est = hotel_per_student + bus_est + meal_est + company_fee_est
    verdict = (
        f"Your ₹{target_budget_inr:,}/student budget looks comfortable (est. ₹{total_est:,}/student)."
        if target_budget_inr >= total_est
        else f"Your ₹{target_budget_inr:,}/student budget is tight (est. ₹{total_est:,}/student) — consider triple/dorm sharing or reducing bus idle time."
    )
    return BudgetAdvisorResult(
        destination_city=destination_city,
        student_count=student_count,
        duration_days=duration_days,
        target_budget_inr=target_budget_inr,
        estimated_per_student_inr=total_est,
        estimated_cohort_total_inr=total_est * student_count,
        verdict=verdict,
        recommended_stay=f"{cheapest_hotel.name} (₹{cheapest_hotel.price_per_night_inr}/room/night)",
        breakdown=[
            BudgetBreakdownItem(category="Stay (triple share)", per_student_inr=hotel_per_student, note=f"{nights} night(s) at {cheapest_hotel.name}"),
            BudgetBreakdownItem(category="Local Bus & Transit", per_student_inr=bus_est, note="Pooled AC coach estimate"),
            BudgetBreakdownItem(category="Meals & Hydration", per_student_inr=meal_est, note="Group veg buffet / boxed meals"),
            BudgetBreakdownItem(category="Company Fees & Misc", per_student_inr=company_fee_est, note="Entry passes, water & printing"),
        ],
        saving_tips=[
            "Book full AC buses for 40–50 seats together to cut per-head transport cost by 20–30%.",
            "Negotiate complimentary breakfast & teacher rooms directly with the hotel.",
            "Prioritize zero-fee verified corporate campuses alongside paid museums.",
            "Track every advance in CampusIV's Trip Expense Ledger to prevent last-minute leakage.",
        ],
        model_used=None,
        generation_mode="smart_fallback",
    )
