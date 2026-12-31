"""Gemini LLM service for structured AI Industrial Visit itinerary generation.

Uses the official ``google-genai`` SDK with ``AI_API_KEY`` loaded exclusively
from the environment. Falls back cleanly to a deterministic smart schedule
builder if ``AI_API_KEY`` is unset or if an upstream API error occurs.
"""

from __future__ import annotations

import json
import logging
import re
from dataclasses import dataclass

from app.core.config import get_settings
from app.models.company import Company
from app.schemas.itinerary import (
    ItineraryActivity,
    ItineraryCostEstimate,
    ItineraryDay,
    ItineraryPlanContent,
)

logger = logging.getLogger(__name__)


@dataclass(frozen=True)
class ItineraryGenerationInput:
    """Validated inputs passed to Gemini or the smart template fallback."""

    department: str
    year: str
    destination_city: str
    duration_days: int
    student_count: int
    companies: list[Company]
    budget_per_student_inr: int | None = None
    focus_notes: str = ""


def _extract_json_object(raw_text: str) -> dict:
    """Safely extract a JSON object from model output (stripping markdown fences if any)."""
    cleaned = raw_text.strip()
    fence_match = re.search(r"```(?:json)?\s*(\{.*\})\s*```", cleaned, flags=re.DOTALL)
    if fence_match:
        cleaned = fence_match.group(1)
    else:
        start = cleaned.find("{")
        end = cleaned.rfind("}")
        if start != -1 and end != -1 and end > start:
            cleaned = cleaned[start : end + 1]
    return json.loads(cleaned)


def _build_smart_template(data: ItineraryGenerationInput) -> ItineraryPlanContent:
    """Deterministic structured itinerary builder used when AI is unavailable."""
    company_fees = sum(c.fee_per_student_inr for c in data.companies)
    local_transport = 250 * data.duration_days
    meals_misc = 350 * data.duration_days

    days: list[ItineraryDay] = []
    buckets: list[list[Company]] = [[] for _ in range(data.duration_days)]
    for idx, company in enumerate(data.companies):
        buckets[idx % data.duration_days].append(company)

    for day_idx in range(data.duration_days):
        day_num = day_idx + 1
        assigned = buckets[day_idx]
        activities: list[ItineraryActivity] = []

        if day_num == 1:
            activities.append(
                ItineraryActivity(
                    time="08:00 AM - 08:45 AM",
                    title="Campus Assembly & Attendance Check",
                    location=f"{data.destination_city} Departure Point",
                    type="travel",
                    description=f"Verify ID cards, safety forms, and emergency contact list for {data.student_count} students.",
                )
            )
        else:
            activities.append(
                ItineraryActivity(
                    time="08:30 AM - 09:00 AM",
                    title="Morning Briefing & Departure",
                    location=f"{data.destination_city} Base",
                    type="travel",
                    description="Quick recap of previous day learnings and overview of today's scheduled visits.",
                )
            )

        if assigned:
            morning = assigned[0]
            activities.append(
                ItineraryActivity(
                    time="09:30 AM - 12:30 PM",
                    title=f"Industrial Visit: {morning.name}",
                    location=f"{morning.city}, {morning.state}",
                    type="visit",
                    description=f"{morning.description} Key highlights: {morning.highlights.replace(';', ' · ')}.",
                )
            )
            activities.append(
                ItineraryActivity(
                    time="12:30 PM - 01:45 PM",
                    title="Group Lunch & Faculty Check-in",
                    location=f"Near {morning.name}",
                    type="meal",
                    description="Hydration break, attendance headcount, and informal discussion with faculty coordinators.",
                )
            )
            if len(assigned) > 1:
                afternoon = assigned[1]
                activities.append(
                    ItineraryActivity(
                        time="02:15 PM - 04:45 PM",
                        title=f"Industrial Visit: {afternoon.name}",
                        location=f"{afternoon.city}, {afternoon.state}",
                        type="visit",
                        description=f"{afternoon.description} Key highlights: {afternoon.highlights.replace(';', ' · ')}.",
                    )
                )
            else:
                activities.append(
                    ItineraryActivity(
                        time="02:15 PM - 04:00 PM",
                        title="Interactive Technical Workshop & Case Study",
                        location=f"{data.destination_city} Learning Hub",
                        type="activity",
                        description=f"Student teams connect observations from {morning.name} to {data.department} coursework.",
                    )
                )
            for extra in assigned[2:]:
                activities.append(
                    ItineraryActivity(
                        time="04:45 PM - 06:00 PM",
                        title=f"Bonus Stop: {extra.name}",
                        location=f"{extra.city}, {extra.state}",
                        type="visit",
                        description=extra.description,
                    )
                )
        else:
            activities.append(
                ItineraryActivity(
                    time="10:00 AM - 12:30 PM",
                    title=f"{data.destination_city} Tech Ecosystem & Innovation Exploration",
                    location=data.destination_city,
                    type="activity",
                    description=f"Self-guided campus, museum, or startup-hub exposure aligned with {data.department}.",
                )
            )
            activities.append(
                ItineraryActivity(
                    time="12:30 PM - 01:45 PM",
                    title="Group Lunch & Break",
                    location=data.destination_city,
                    type="meal",
                    description="Scheduled rest stop before afternoon synthesis session.",
                )
            )

        activities.append(
            ItineraryActivity(
                time="05:15 PM - 06:00 PM",
                title="Evening Debrief & Reflection Notes" if day_num < data.duration_days else "Closing Debrief & Return Departure",
                location=f"{data.destination_city}",
                type="debrief",
                description="Capture key takeaways, student questions, and attendance sign-off for the IV report.",
            )
        )

        theme = (
            f"{assigned[0].industry} Immersion"
            if assigned
            else "Synthesis, Exposure & Wrap-up"
        )
        days.append(ItineraryDay(day_number=day_num, theme=theme, activities=activities))

    safety_items = list(
        dict.fromkeys(
            [
                "Carry valid college photo ID and government ID card.",
                "Wear closed-toe shoes and comfortable full-coverage attire.",
                *[c.safety_notes for c in data.companies if c.safety_notes],
            ]
        )
    )[:6]

    tips = [
        f"Confirm final roster ({data.student_count} students) with host coordinators at least 7 days prior.",
        "Assign 1 student leader per 10 participants for faster entry and headcounts.",
        "Carry a printed authorization letter on official college letterhead.",
    ]
    if data.focus_notes:
        tips.append(f"Prepare advance Q&A prompts around: {data.focus_notes}.")

    return ItineraryPlanContent(
        title=f"{data.duration_days}-Day {data.department} IV in {data.destination_city}",
        summary=(
            f"Structured {data.duration_days}-day Industrial Visit covering "
            f"{len(data.companies)} verified partner(s) for {data.student_count} "
            f"{data.year} {data.department} students."
        ),
        days=days,
        cost_estimate=ItineraryCostEstimate(
            company_fees_inr=company_fees,
            local_transport_inr=local_transport,
            meals_misc_inr=meals_misc,
            total_per_student_inr=company_fees + local_transport + meals_misc,
        ),
        safety_checklist=safety_items,
        coordinator_tips=tips,
    )


class AIService:
    """Thin wrapper around the official Google GenAI SDK (Interactions API)."""

    def __init__(self) -> None:
        self.settings = get_settings()
        self._client = None

    @property
    def is_configured(self) -> bool:
        """True when AI_API_KEY is supplied in the environment."""
        return bool(self.settings.ai_api_key.strip())

    def _get_client(self):
        """Lazily construct the official ``google.genai.Client`` with fast fail-over."""
        if not self.is_configured:
            raise RuntimeError("AI_API_KEY is not configured in the environment.")
        if self._client is None:
            from google import genai

            self._client = genai.Client(
                api_key=self.settings.ai_api_key,
                http_options={
                    "timeout": 20000,
                    "retry_options": {"attempts": 1},
                },
            )
        return self._client

    def generate_structured_itinerary(
        self,
        data: ItineraryGenerationInput,
    ) -> tuple[ItineraryPlanContent, str, str | None]:
        """Generate a validated day-by-day IV itinerary.

        Returns:
            Tuple of ``(plan_content, generation_mode, model_used)`` where
            ``generation_mode`` is ``"ai"`` or ``"smart_template"``.
        """
        if not self.is_configured:
            logger.info("AI_API_KEY not set — generating itinerary via smart template fallback.")
            return _build_smart_template(data), "smart_template", None

        company_lines = "\n".join(
            f"- {c.name} ({c.city}, {c.industry}): {c.visit_duration_hours}h visit, "
            f"fee ₹{c.fee_per_student_inr}/student, highlights: {c.highlights}, "
            f"safety: {c.safety_notes}"
            for c in data.companies
        )
        budget_line = (
            f"Target budget per student: ₹{data.budget_per_student_inr}"
            if data.budget_per_student_inr is not None
            else "Budget per student: flexible college standard"
        )
        notes_line = f"Additional focus notes: {data.focus_notes}" if data.focus_notes else ""

        prompt = f"""You are an expert college Industrial Visit (IV) trip planner in India.
Create a practical, realistic, safe {data.duration_days}-day Industrial Visit itinerary.

Cohort Details:
- Department: {data.department}
- Year: {data.year}
- Students: {data.student_count}
- Destination City: {data.destination_city}
- {budget_line}
{notes_line}

Selected Verified Host Companies:
{company_lines}

Return ONLY valid JSON (no prose, no extra keys) matching this exact schema:
{{
  "title": "short catchy title",
  "summary": "2-sentence executive summary",
  "days": [
    {{
      "day_number": 1,
      "theme": "short theme",
      "activities": [
        {{
          "time": "09:00 AM - 12:00 PM",
          "title": "concise title",
          "location": "specific area or company name",
          "type": "travel" | "visit" | "meal" | "debrief" | "activity",
          "description": "1-2 actionable sentences"
        }}
      ]
    }}
  ],
  "cost_estimate": {{
    "company_fees_inr": 0,
    "local_transport_inr": 0,
    "meals_misc_inr": 0,
    "total_per_student_inr": 0
  }},
  "safety_checklist": ["item 1", "item 2"],
  "coordinator_tips": ["tip 1", "tip 2"]
}}

Include EVERY selected company exactly once across the {data.duration_days} day(s).
Include realistic travel buffers, lunch breaks, debrief sessions, and accurate summed INR costs."""

        # Prefer gemini-helium (fast, current default), then configured model & resilient fallbacks
        candidate_models = list(
            dict.fromkeys(
                [
                    "gemini-helium",
                    self.settings.ai_model,
                    "gemini-3.5-flash-lite",
                    "gemini-3.1-flash-lite",
                ]
            )
        )
        client = self._get_client()
        last_error: Exception | None = None

        for model_name in candidate_models:
            try:
                interaction = client.interactions.create(
                    model=model_name,
                    input=prompt,
                )
                raw_text = interaction.output_text or ""
                parsed = _extract_json_object(raw_text)
                plan = ItineraryPlanContent.model_validate(parsed)
                logger.info(
                    "Generated Gemini AI itinerary for %s (%dd, %d companies, model=%s).",
                    data.destination_city,
                    data.duration_days,
                    len(data.companies),
                    model_name,
                )
                return plan, "ai", model_name
            except Exception as exc:
                last_error = exc
                logger.warning(
                    "Gemini model '%s' failed (%s); trying next fallback.",
                    model_name,
                    type(exc).__name__,
                )

        logger.warning(
            "All Gemini models unavailable (%s) — falling back to smart template.",
            type(last_error).__name__ if last_error else "unknown",
        )
        return _build_smart_template(data), "smart_template", None
