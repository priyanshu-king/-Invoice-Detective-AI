"""Deterministic, explainable invoice risk analysis with an optional provider seam."""

import json
import math
from typing import Any, Protocol, Sequence

from app.config import settings
from app.models import Finding, Invoice


class AIProviderError(RuntimeError):
    """Expected failure from an optional invoice-insight provider."""


class AIInsightProvider(Protocol):
    """Adapter contract for optional providers; none is enabled by default."""

    def analyze(self, invoice_context: dict[str, Any]) -> list[dict[str, Any]]:
        """Return suggestions only; providers must not make approval decisions."""


def _finding_evidence(finding: Finding) -> dict[str, Any]:
    try:
        evidence = json.loads(finding.evidence or "{}")
    except json.JSONDecodeError:
        return {}
    return evidence if isinstance(evidence, dict) else {}


def finding_risk_metadata(finding: Finding) -> dict[str, Any]:
    """Derive a review-risk label and rule confidence from stored evidence."""
    severity = (finding.severity or "").lower()
    categories = {
        "critical": "Critical Risk",
        "high": "High Risk",
        "medium": "Medium Risk",
        "low": "Low Risk",
    }
    confidence = _finding_evidence(finding).get("confidence", 1.0)
    if isinstance(confidence, bool) or not isinstance(confidence, (int, float)):
        confidence = 1.0
    confidence = min(1.0, max(0.0, float(confidence))) if math.isfinite(confidence) else 1.0
    return {
        "risk_category": categories.get(severity, "Low Risk"),
        "confidence_score": round(confidence, 2),
    }


def analyze_invoice_risk(
    invoice: Invoice,
    findings: Sequence[Finding],
    provider: AIInsightProvider | None = None,
    weights: dict[str, float] | None = None,
) -> dict[str, Any]:
    """Score only persisted audit findings; optional AI output remains separate."""
    configured_weights = weights or {
        "low": settings.RISK_WEIGHT_LOW,
        "medium": settings.RISK_WEIGHT_MEDIUM,
        "high": settings.RISK_WEIGHT_HIGH,
        "critical": settings.RISK_WEIGHT_CRITICAL,
    }
    factors = []
    total = 0.0
    for finding in findings:
        severity = (finding.severity or "").lower()
        weight = float(configured_weights.get(severity, 0))
        confidence = finding_risk_metadata(finding)["confidence_score"]
        contribution = round(weight * confidence, 2)
        total += contribution
        evidence = _finding_evidence(finding)
        factors.append({
            "finding_type": finding.finding_type,
            "title": finding.title,
            "description": finding.description,
            "severity": severity or "unknown",
            "risk_category": finding_risk_metadata(finding)["risk_category"],
            "confidence_score": confidence,
            "weight": weight,
            "contribution": contribution,
            "evidence": evidence,
            "recommended_action": finding.suggested_action,
            "review_status": finding.review_status,
        })

    score = min(100, round(total))
    if score >= 75:
        category = "Critical Risk"
    elif score >= 45:
        category = "High Risk"
    elif score >= 20:
        category = "Medium Risk"
    else:
        category = "Low Risk"

    provider_status = "not_configured"
    ai_insights: list[dict[str, Any]] = []
    if provider is not None:
        context = {
            "invoice_id": invoice.id,
            "currency": invoice.currency,
            "vendor_name": invoice.vendor_name,
            "invoice_number": invoice.invoice_number,
            "risk_score": score,
            "risk_category": category,
            "rule_findings": [
                {
                    "finding_type": factor["finding_type"],
                    "title": factor["title"],
                    "severity": factor["severity"],
                    "evidence": factor["evidence"],
                }
                for factor in factors
            ],
        }
        try:
            ai_insights = provider.analyze(context)
            provider_status = "available"
        except AIProviderError:
            provider_status = "fallback"

    return {
        "score": score,
        "category": category,
        "analysis_mode": "deterministic",
        "provider_status": provider_status,
        "ai_insights": ai_insights,
        "factors": factors,
        "explanation": (
            f"Score is the capped sum of persisted finding severity weights multiplied by "
            f"their rule confidence ({len(factors)} finding(s), {score}/100). "
            "This prioritizes human review; it is not a fraud determination or clearance."
        ),
    }
