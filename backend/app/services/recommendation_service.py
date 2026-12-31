"""scikit-learn TF-IDF recommendation engine for matching IV companies to cohorts."""

from __future__ import annotations

from dataclasses import dataclass

from app.models.company import Company


@dataclass(frozen=True)
class RankedCompanyResult:
    """Scored company recommendation with explanation metadata."""

    company: Company
    score: float
    match_percent: int
    reason: str


class CompanyRecommendationService:
    """Content-based recommender backed by scikit-learn TF-IDF + cosine similarity."""

    def recommend_companies(
        self,
        *,
        department: str,
        companies: list[Company],
        interests: str = "",
        top_k: int = 8,
    ) -> list[RankedCompanyResult]:
        """Rank ORM Company objects by relevance to the cohort's department and interests."""
        if not companies:
            return []

        from sklearn.feature_extraction.text import TfidfVectorizer
        from sklearn.metrics.pairwise import cosine_similarity

        query = f"{department} {department} {interests}".strip()
        corpus = [
            f"{c.department_tags} {c.industry} {c.name} {c.description} {c.highlights} {c.city}"
            for c in companies
        ]

        vectorizer = TfidfVectorizer(stop_words="english", ngram_range=(1, 2))
        matrix = vectorizer.fit_transform([query, *corpus])
        similarities = cosine_similarity(matrix[0:1], matrix[1:]).flatten()

        # Normalize relative match percentage nicely for human-readable UI badges
        max_score = float(similarities.max()) if len(similarities) else 0.0
        dept_tokens = {t.lower() for t in department.replace("/", " ").replace("&", " ").split() if len(t) > 1}

        ranked: list[RankedCompanyResult] = []
        for company, raw_score in zip(companies, similarities, strict=True):
            score = float(raw_score)
            tag_list = [t.strip() for t in company.department_tags.split(",") if t.strip()]
            matched_tags = [
                tag for tag in tag_list if any(tok in tag.lower() for tok in dept_tokens)
            ]

            if max_score > 0:
                scaled_pct = int(round(min(98, 45 + (score / max_score) * 53))) if score > 0 else 28
            else:
                scaled_pct = 50

            if matched_tags:
                reason = f"Strong fit for {', '.join(matched_tags[:2])}"
            elif interests.strip() and score > 0:
                reason = f"Matches your interest in {company.industry}"
            else:
                reason = f"Relevant cross-disciplinary visit in {company.industry}"

            ranked.append(
                RankedCompanyResult(
                    company=company,
                    score=round(score, 4),
                    match_percent=scaled_pct,
                    reason=reason,
                )
            )

        ranked.sort(key=lambda item: (item.score, item.company.is_verified), reverse=True)
        return ranked[:top_k]
