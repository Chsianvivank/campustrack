"""Predictive match notifications, Good Samaritan scoring, badges, and serialization helpers."""

import json
import smtplib
from difflib import SequenceMatcher
from email.message import EmailMessage
from typing import List, Optional

from sqlalchemy.orm import Session, joinedload

from app.config import get_settings
from app.models import (
    AIMatchRecord,
    Badge,
    FoundReport,
    LostReport,
    Notification,
    User,
    UserBadge,
    UserContribution,
)
from app.schemas import ReportPublicOut, UserProfile
from app.services.ai_engine import _normalize_tokens

settings = get_settings()


def serialize_user_profile(user: User, db: Session) -> UserProfile:
    badge_names = [
        ub.badge.name
        for ub in db.query(UserBadge).options(joinedload(UserBadge.badge)).filter(UserBadge.user_id == user.id).all()
        if ub.badge
    ]
    return UserProfile(
        id=user.id,
        full_name=user.full_name,
        email=user.email,
        student_id=user.student_id,
        department=user.department,
        phone_private=user.phone_private,
        role=user.role.name if user.role else "student",
        is_active=user.is_active,
        good_samaritan_score=user.good_samaritan_score,
        badges=badge_names,
        created_at=user.created_at,
    )


def serialize_report(report: LostReport | FoundReport, report_type: str, current_user: Optional[User]) -> ReportPublicOut:
    is_admin = bool(current_user and current_user.role and current_user.role.name == "admin")
    is_owner = bool(current_user and report.user_id and report.user_id == current_user.id)
    can_manage = is_admin or is_owner

    if report_type == "lost":
        reporter_raw = report.reporter_name
        inc_date = report.incident_date
        inc_time = report.incident_time
        marks_hint = report.identifying_marks if can_manage else (
            "Provided privately by reporter" if report.identifying_marks else ""
        )
    else:
        reporter_raw = report.finder_name
        inc_date = report.found_date
        inc_time = report.found_time
        marks_hint = "Hidden for claim verification"

    # Privacy-preserving display name (first name + initial)
    parts = [p for p in (reporter_raw or "Campus User").strip().split() if p]
    if len(parts) >= 2:
        display_name = f"{parts[0]} {parts[1][0]}."
    elif parts:
        display_name = parts[0]
    else:
        display_name = "Campus User"

    return ReportPublicOut(
        id=report.id,
        report_type=report_type,  # type: ignore[arg-type]
        item_name=report.item_name,
        category_id=report.category_id,
        category_name=report.category.name if report.category else "Other",
        category_slug=report.category.slug if report.category else "other",
        description=report.description,
        identifying_marks_hint=marks_hint,
        color=report.color,
        brand=report.brand,
        building_id=report.building_id,
        building_code=report.building.code if report.building else "",
        building_name=report.building.name if report.building else "Campus",
        location_id=report.location_id,
        location_name=report.location.name if report.location else None,
        location_note=report.location_note,
        incident_date=inc_date,
        incident_time=inc_time,
        image_url=report.image_path,
        status=report.status,
        moderation_status=report.moderation_status,
        reporter_display=f"{display_name} (Guest)" if report.is_guest_report else display_name,
        is_guest_report=report.is_guest_report,
        is_demo=report.is_demo,
        is_flagged=report.is_flagged,
        can_manage=can_manage,
        created_at=report.created_at,
    )


def award_good_samaritan_points(
    db: Session,
    user_id: Optional[int],
    action_type: str,
    points: int,
    reference_type: str,
    reference_id: int,
    note: str,
) -> None:
    """Award points with anti-duplication guard and unlock eligible badges."""
    if not user_id or points <= 0:
        return

    existing = (
        db.query(UserContribution)
        .filter(
            UserContribution.user_id == user_id,
            UserContribution.action_type == action_type,
            UserContribution.reference_type == reference_type,
            UserContribution.reference_id == reference_id,
        )
        .first()
    )
    if existing:
        return

    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        return

    db.add(
        UserContribution(
            user_id=user_id,
            action_type=action_type,
            points=points,
            reference_type=reference_type,
            reference_id=reference_id,
            note=note,
        )
    )
    user.good_samaritan_score += points
    db.flush()

    badges = db.query(Badge).filter(Badge.min_points <= user.good_samaritan_score).all()
    owned_ids = {
        ub.badge_id for ub in db.query(UserBadge).filter(UserBadge.user_id == user_id).all()
    }
    for badge in badges:
        if badge.id not in owned_ids:
            db.add(UserBadge(user_id=user_id, badge_id=badge.id))


def _try_send_email(to_email: str, subject: str, body: str) -> bool:
    """Send email ONLY when SMTP credentials are configured. Never fakes delivery."""
    if not settings.has_smtp or not to_email:
        return False
    try:
        msg = EmailMessage()
        msg["Subject"] = subject
        msg["From"] = settings.SMTP_FROM or settings.SMTP_USER
        msg["To"] = to_email
        msg.set_content(body)
        with smtplib.SMTP(settings.SMTP_HOST, settings.SMTP_PORT, timeout=8) as server:
            server.starttls()
            server.login(settings.SMTP_USER, settings.SMTP_PASSWORD)
            server.send_message(msg)
        return True
    except Exception:
        return False


def run_predictive_matching_for_found(db: Session, found: FoundReport) -> List[AIMatchRecord]:
    """Compare a newly approved FoundReport against active LostReports and notify owners."""
    if found.moderation_status != "approved":
        return []

    lost_candidates = (
        db.query(LostReport)
        .options(joinedload(LostReport.user), joinedload(LostReport.category), joinedload(LostReport.building))
        .filter(
            LostReport.moderation_status == "approved",
            LostReport.status.in_(["Lost", "Potential Match"]),
        )
        .all()
    )

    found_tokens = set(_normalize_tokens(f"{found.item_name} {found.description} {found.color} {found.brand}"))
    created_matches: List[AIMatchRecord] = []

    for lost in lost_candidates:
        score = 0.0
        reasons: List[str] = []

        if lost.category_id == found.category_id:
            score += 0.25
            reasons.append("Same item category")

        name_sim = SequenceMatcher(None, (lost.item_name or "").lower(), (found.item_name or "").lower()).ratio()
        if name_sim >= 0.4:
            score += round(name_sim * 0.35, 2)
            reasons.append("Similar item name")

        if lost.color and found.color and lost.color.strip().lower() in found.color.lower():
            score += 0.15
            reasons.append(f"Matching color ({found.color})")

        if lost.building_id == found.building_id:
            score += 0.15
            reasons.append("Reported in the same building")

        lost_tokens = set(_normalize_tokens(f"{lost.item_name} {lost.description} {lost.color} {lost.brand}"))
        if found_tokens and lost_tokens:
            overlap = found_tokens & lost_tokens
            if overlap:
                score += min(0.25, 0.1 * len(overlap))
                reasons.append(f"Matching keywords: {', '.join(sorted(overlap)[:4])}")

        if score >= 0.45:
            existing = (
                db.query(AIMatchRecord)
                .filter(
                    AIMatchRecord.lost_report_id == lost.id,
                    AIMatchRecord.found_report_id == found.id,
                )
                .first()
            )
            if existing:
                continue

            conf = round(min(0.98, score), 2)
            reason_text = "; ".join(reasons)
            match = AIMatchRecord(
                lost_report_id=lost.id,
                found_report_id=found.id,
                confidence_score=conf,
                match_type="hybrid",
                reasoning=reason_text,
                matching_attributes_json=json.dumps(reasons),
                status="suggested",
            )
            db.add(match)
            created_matches.append(match)

            if lost.status == "Lost":
                lost.status = "Potential Match"
            if found.status == "Found":
                found.status = "Potential Match"

            if lost.user_id:
                email_sent = False
                if lost.user and lost.user.email:
                    email_sent = _try_send_email(
                        lost.user.email,
                        f"CampusTrack Potential Match: {found.item_name}",
                        (
                            f"A newly reported found item '{found.item_name}' matches your lost report '{lost.item_name}' "
                            f"({int(conf * 100)}% confidence).\nReason: {reason_text}\n"
                            "Log in to CampusTrack to inspect the report and submit an ownership claim."
                        ),
                    )
                db.add(
                    Notification(
                        user_id=lost.user_id,
                        title=f"Potential match for your {lost.item_name}",
                        message=(
                            f"Found item '{found.item_name}' ({int(conf * 100)}% match) was reported near "
                            f"{found.building.name if found.building else 'campus'}. Why matched: {reason_text}."
                        ),
                        link_path=f"/reports/found/{found.id}",
                        related_lost_id=lost.id,
                        related_found_id=found.id,
                        email_sent=email_sent,
                    )
                )

    return created_matches
