"""Notifications, Good Samaritan Score leaderboard, contribution history, and live analytics."""

from typing import List
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func
from sqlalchemy.orm import Session, joinedload

from app.database import get_db
from app.models import (
    AIMatchRecord,
    CampusBuilding,
    Claim,
    FoundReport,
    ItemCategory,
    LostReport,
    Notification,
    User,
    UserBadge,
    UserContribution,
)
from app.schemas import AnalyticsOut, LeaderboardEntry, NotificationOut
from app.security import require_authenticated

router = APIRouter(prefix="/api/community", tags=["Community & Analytics"])


@router.get("/notifications", response_model=List[NotificationOut])
def get_my_notifications(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_authenticated),
):
    rows = (
        db.query(Notification)
        .filter(Notification.user_id == current_user.id)
        .order_by(Notification.created_at.desc())
        .limit(40)
        .all()
    )
    return [
        NotificationOut(
            id=n.id,
            title=n.title,
            message=n.message,
            link_path=n.link_path,
            related_lost_id=n.related_lost_id,
            related_found_id=n.related_found_id,
            is_read=n.is_read,
            email_sent=n.email_sent,
            created_at=n.created_at,
        )
        for n in rows
    ]


@router.patch("/notifications/{notification_id}/read")
def mark_notification_read(
    notification_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_authenticated),
):
    n = (
        db.query(Notification)
        .filter(Notification.id == notification_id, Notification.user_id == current_user.id)
        .first()
    )
    if not n:
        raise HTTPException(status_code=404, detail="Notification not found.")
    n.is_read = True
    db.commit()
    return {"ok": True}


@router.get("/leaderboard", response_model=List[LeaderboardEntry])
def get_good_samaritan_leaderboard(db: Session = Depends(get_db)):
    users = (
        db.query(User)
        .options(joinedload(User.user_badges).joinedload(UserBadge.badge))
        .filter(User.is_active.is_(True), User.good_samaritan_score > 0)
        .order_by(User.good_samaritan_score.desc(), User.id.asc())
        .limit(10)
        .all()
    )
    out: List[LeaderboardEntry] = []
    for idx, u in enumerate(users, start=1):
        # Privacy-preserving public display name (First name + Last initial)
        parts = [p for p in u.full_name.split() if p]
        disp = f"{parts[0]} {parts[1][0]}." if len(parts) >= 2 else (parts[0] if parts else "Student")
        out.append(
            LeaderboardEntry(
                rank=idx,
                display_name=disp,
                department=u.department,
                score=u.good_samaritan_score,
                badges=[ub.badge.name for ub in u.user_badges if ub.badge],
            )
        )
    return out


@router.get("/contributions/mine")
def get_my_contributions(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_authenticated),
):
    rows = (
        db.query(UserContribution)
        .filter(UserContribution.user_id == current_user.id)
        .order_by(UserContribution.created_at.desc())
        .all()
    )
    return [
        {
            "id": r.id,
            "action_type": r.action_type,
            "points": r.points,
            "note": r.note,
            "created_at": r.created_at,
        }
        for r in rows
    ]


@router.get("/analytics", response_model=AnalyticsOut)
def get_live_analytics(db: Session = Depends(get_db)):
    """Real database analytics — zero fabricated statistics."""
    lost_total = db.query(LostReport).filter(LostReport.moderation_status == "approved").count()
    found_total = db.query(FoundReport).filter(FoundReport.moderation_status == "approved").count()

    returned_lost = db.query(LostReport).filter(LostReport.status == "Returned").count()
    returned_found = db.query(FoundReport).filter(FoundReport.status == "Returned").count()

    pot_matches = db.query(AIMatchRecord).filter(AIMatchRecord.status == "suggested").count()
    conf_matches = db.query(AIMatchRecord).filter(AIMatchRecord.status == "confirmed").count()

    pending_mod = (
        db.query(LostReport).filter(LostReport.moderation_status == "pending").count()
        + db.query(FoundReport).filter(FoundReport.moderation_status == "pending").count()
    )
    active_claims = db.query(Claim).filter(Claim.status.in_(["Claim submitted", "Under review", "Approved"])).count()

    demo_count = (
        db.query(LostReport).filter(LostReport.is_demo.is_(True)).count()
        + db.query(FoundReport).filter(FoundReport.is_demo.is_(True)).count()
    )

    # Breakdown by building
    lost_b = dict(
        db.query(LostReport.building_id, func.count(LostReport.id))
        .filter(LostReport.moderation_status == "approved")
        .group_by(LostReport.building_id)
        .all()
    )
    found_b = dict(
        db.query(FoundReport.building_id, func.count(FoundReport.id))
        .filter(FoundReport.moderation_status == "approved")
        .group_by(FoundReport.building_id)
        .all()
    )
    by_building = []
    for b in db.query(CampusBuilding).order_by(CampusBuilding.id).all():
        lc = lost_b.get(b.id, 0)
        fc = found_b.get(b.id, 0)
        by_building.append({
            "building_id": b.id,
            "code": b.code,
            "name": b.name,
            "lost": lc,
            "found": fc,
            "total": lc + fc,
        })
    by_building.sort(key=lambda x: x["total"], reverse=True)

    # Breakdown by category
    lost_c = dict(
        db.query(LostReport.category_id, func.count(LostReport.id))
        .filter(LostReport.moderation_status == "approved")
        .group_by(LostReport.category_id)
        .all()
    )
    found_c = dict(
        db.query(FoundReport.category_id, func.count(FoundReport.id))
        .filter(FoundReport.moderation_status == "approved")
        .group_by(FoundReport.category_id)
        .all()
    )
    by_category = []
    for c in db.query(ItemCategory).order_by(ItemCategory.id).all():
        lc = lost_c.get(c.id, 0)
        fc = found_c.get(c.id, 0)
        by_category.append({
            "category_id": c.id,
            "name": c.name,
            "lost": lc,
            "found": fc,
            "total": lc + fc,
        })
    by_category.sort(key=lambda x: x["total"], reverse=True)

    return AnalyticsOut(
        total_reports=lost_total + found_total,
        lost_reports=lost_total,
        found_reports=found_total,
        returned_items=returned_lost + returned_found,
        potential_matches=pot_matches,
        confirmed_matches=conf_matches,
        pending_moderation=pending_mod,
        active_claims=active_claims,
        by_building=by_building,
        by_category=by_category,
        demo_records_included=demo_count,
    )
