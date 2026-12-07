"""AI Smart Search, Visual Item Matching, Multilingual Voice Assistant, and Smart Verification."""

import json
from typing import List, Optional
from fastapi import APIRouter, Depends, File, Form, Request, UploadFile
from sqlalchemy.orm import Session, joinedload

from app.database import get_db
from app.models import AIMatchRecord, ItemCategory, User
from app.schemas import (
    AssistantRequest,
    AssistantResponse,
    SearchHit,
    SmartSearchRequest,
    SmartSearchResponse,
    VisualMatchCandidate,
    VisualMatchResponse,
)
from app.security import client_ip, get_optional_user, rate_limiter
from app.services.ai_engine import (
    analyze_image_for_matching,
    run_multilingual_assistant,
    smart_search_reports,
    visual_match_against_db,
)
from app.services.matching import serialize_report
from app.services.storage import validate_and_store_upload

router = APIRouter(prefix="/api/ai", tags=["CampusTrack AI"])


@router.post("/smart-search", response_model=SmartSearchResponse)
def ai_smart_search(
    payload: SmartSearchRequest,
    request: Request,
    db: Session = Depends(get_db),
    current_user: Optional[User] = Depends(get_optional_user),
):
    rate_limiter.check(f"ai:{client_ip(request)}", max_requests=40, window_seconds=300)
    out = smart_search_reports(
        db=db,
        query=payload.query,
        report_type_filter=payload.report_type or "all",
        category_id=payload.category_id,
        building_id=payload.building_id,
        status_filter=payload.status,
        date_from=payload.date_from,
    )
    hits = [
        SearchHit(
            report=serialize_report(item, rtype, current_user),
            relevance_score=score,
            match_reason=reason,
        )
        for rtype, item, score, reason in out["hits"]
    ]
    return SmartSearchResponse(
        ai_mode=out["ai_mode"],  # type: ignore[arg-type]
        parsed_intent=out["parsed_intent"],
        summary=out["summary"],
        results=hits,
    )


@router.post("/visual-match", response_model=VisualMatchResponse)
async def ai_visual_match(
    request: Request,
    image: UploadFile = File(...),
    hint_text: str = Form(default=""),
    target_type: str = Form(default="all"),
    db: Session = Depends(get_db),
    current_user: Optional[User] = Depends(get_optional_user),
):
    rate_limiter.check(f"ai-vision:{client_ip(request)}", max_requests=20, window_seconds=300)
    _, _, raw_bytes, mime_type = await validate_and_store_upload(image)
    categories = db.query(ItemCategory).all()
    mode, extracted = analyze_image_for_matching(raw_bytes, mime_type, hint_text, categories)
    raw_matches = visual_match_against_db(db, extracted, search_target=target_type)

    matches = [
        VisualMatchCandidate(
            report=serialize_report(item, rtype, current_user),
            confidence_score=score,
            match_reasons=reasons,
        )
        for rtype, item, score, reasons in raw_matches
    ]

    disclaimer = (
        "Potential match found. Please verify the item details."
        if matches
        else "No close visual matches found in the database yet. Try submitting a report so you are notified if a match appears."
    )
    if mode == "metadata_fallback":
        disclaimer += " (Using image color/structure metadata & keyword fallback because Gemini Vision API key is not configured.)"

    return VisualMatchResponse(
        ai_mode=mode,  # type: ignore[arg-type]
        disclaimer=disclaimer,
        extracted_attributes=extracted,
        matches=matches,
    )


@router.post("/assistant", response_model=AssistantResponse)
def multilingual_assistant(
    payload: AssistantRequest,
    request: Request,
    db: Session = Depends(get_db),
    current_user: Optional[User] = Depends(get_optional_user),
):
    rate_limiter.check(f"ai-assist:{client_ip(request)}", max_requests=40, window_seconds=300)
    res = run_multilingual_assistant(db, payload.message, payload.language)
    matching_reports = [
        SearchHit(
            report=serialize_report(item, rtype, current_user),
            relevance_score=score,
            match_reason=reason,
        )
        for rtype, item, score, reason in res["hits"]
    ]
    return AssistantResponse(
        detected_language=res["detected_language"],  # type: ignore[arg-type]
        reply=res["reply"],
        suggested_action=res["suggested_action"],  # type: ignore[arg-type]
        matching_reports=matching_reports,
        ai_mode=res["ai_mode"],  # type: ignore[arg-type]
    )


@router.get("/matches")
def list_ai_matches(
    db: Session = Depends(get_db),
    current_user: Optional[User] = Depends(get_optional_user),
):
    rows = (
        db.query(AIMatchRecord)
        .options(
            joinedload(AIMatchRecord.lost_report).joinedload(AIMatchRecord.lost_report.property.mapper.class_.building),
            joinedload(AIMatchRecord.lost_report).joinedload(AIMatchRecord.lost_report.property.mapper.class_.category),
            joinedload(AIMatchRecord.found_report).joinedload(AIMatchRecord.found_report.property.mapper.class_.building),
            joinedload(AIMatchRecord.found_report).joinedload(AIMatchRecord.found_report.property.mapper.class_.category),
        )
        .order_by(AIMatchRecord.confidence_score.desc(), AIMatchRecord.created_at.desc())
        .limit(25)
        .all()
    )
    out = []
    for m in rows:
        if not m.lost_report or not m.found_report:
            continue
        if m.lost_report.moderation_status != "approved" or m.found_report.moderation_status != "approved":
            continue
        out.append(
            {
                "id": m.id,
                "confidence_score": m.confidence_score,
                "match_type": m.match_type,
                "reasoning": m.reasoning,
                "matching_attributes": json.loads(m.matching_attributes_json or "[]"),
                "status": m.status,
                "lost_report": serialize_report(m.lost_report, "lost", current_user),
                "found_report": serialize_report(m.found_report, "found", current_user),
                "disclaimer": "Potential match found. Please verify the item details.",
            }
        )
    return out


@router.post("/quality-check")
def check_report_quality(payload: dict):
    """Smart Verification helper: checks report completeness without inventing data."""
    tips: List[str] = []
    score = 100
    item_name = (payload.get("item_name") or "").strip()
    description = (payload.get("description") or "").strip()
    color = (payload.get("color") or "").strip()
    location_note = (payload.get("location_note") or "").strip()

    if len(item_name) < 4:
        score -= 20
        tips.append("Use a specific item name (e.g., 'Black Dell Laptop Charger' instead of 'Charger').")
    if len(description) < 20:
        score -= 25
        tips.append("Add more descriptive context (size, material, stickers, or condition).")
    if not color:
        score -= 20
        tips.append("Specify the primary color to improve AI visual and search matching.")
    if not location_note:
        score -= 15
        tips.append("Add a specific sub-location note (floor, room number, or nearby landmark).")
    if not payload.get("has_image"):
        score -= 10
        tips.append("Adding a photo improves visual matching confidence when available.")

    return {
        "quality_score": max(15, score),
        "status": "Strong report" if score >= 80 else "Could be clearer",
        "suggestions": tips,
    }
