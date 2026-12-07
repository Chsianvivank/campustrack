"""Administrator Panel API — protected by backend role-based authorization."""

from typing import List
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session, joinedload

from app.database import get_db
from app.models import CampusBuilding, Claim, FoundReport, LostReport, Role, User
from app.schemas import (
    CampusBuildingCreate,
    ClaimReviewerOut,
    ReportPublicOut,
    ReportStatusUpdate,
)
from app.security import require_admin
from app.services.matching import (
    award_good_samaritan_points,
    run_predictive_matching_for_found,
    serialize_report,
    serialize_user_profile,
)

router = APIRouter(prefix="/api/admin", tags=["Administration"], dependencies=[Depends(require_admin)])


@router.get("/reports", response_model=List[ReportPublicOut])
def admin_list_all_reports(
    db: Session = Depends(get_db),
    admin_user: User = Depends(require_admin),
):
    out: List[ReportPublicOut] = []
    for row in (
        db.query(LostReport)
        .options(joinedload(LostReport.category), joinedload(LostReport.building), joinedload(LostReport.location))
        .order_by(LostReport.created_at.desc())
        .all()
    ):
        out.append(serialize_report(row, "lost", admin_user))

    for row in (
        db.query(FoundReport)
        .options(joinedload(FoundReport.category), joinedload(FoundReport.building), joinedload(FoundReport.location))
        .order_by(FoundReport.created_at.desc())
        .all()
    ):
        out.append(serialize_report(row, "found", admin_user))

    out.sort(key=lambda r: r.created_at, reverse=True)
    return out


@router.patch("/reports/{report_type}/{report_id}", response_model=ReportPublicOut)
def admin_moderate_report(
    report_type: str,
    report_id: int,
    payload: ReportStatusUpdate,
    db: Session = Depends(get_db),
    admin_user: User = Depends(require_admin),
):
    model = LostReport if report_type == "lost" else FoundReport if report_type == "found" else None
    if not model:
        raise HTTPException(status_code=404, detail="Invalid report type.")
    row = (
        db.query(model)
        .options(joinedload(model.category), joinedload(model.building), joinedload(model.location))
        .filter(model.id == report_id)
        .first()
    )
    if not row:
        raise HTTPException(status_code=404, detail="Report not found.")

    prev_mod = row.moderation_status
    row.status = payload.status
    if payload.moderation_status:
        row.moderation_status = payload.moderation_status
    if payload.is_flagged is not None:
        row.is_flagged = payload.is_flagged

    if report_type == "found" and row.moderation_status == "approved" and prev_mod != "approved":
        if row.user_id:
            award_good_samaritan_points(
                db,
                user_id=row.user_id,
                action_type="found_reported",
                points=15,
                reference_type="found_report",
                reference_id=row.id,
                note=f"Approved found report: {row.item_name}",
            )
        run_predictive_matching_for_found(db, row)

    if report_type == "found" and payload.status == "Returned" and row.user_id:
        award_good_samaritan_points(
            db,
            user_id=row.user_id,
            action_type="item_returned",
            points=50,
            reference_type="found_report",
            reference_id=row.id,
            note=f"Marked returned by administrator: {row.item_name}",
        )

    db.commit()
    db.refresh(row)
    return serialize_report(row, report_type, admin_user)


@router.get("/claims", response_model=List[ClaimReviewerOut])
def admin_list_claims(db: Session = Depends(get_db)):
    rows = (
        db.query(Claim)
        .options(joinedload(Claim.found_report))
        .order_by(Claim.created_at.desc())
        .all()
    )
    return [
        ClaimReviewerOut(
            id=c.id,
            found_report_id=c.found_report_id,
            found_item_name=c.found_report.item_name if c.found_report else "Found Item",
            status=c.status,
            ai_similarity_hint=c.ai_similarity_hint,
            reviewer_notes=c.reviewer_notes,
            created_at=c.created_at,
            updated_at=c.updated_at,
            claimant_name=c.claimant_name,
            claimant_contact_private=c.claimant_contact_private,
            distinctive_marks=c.distinctive_marks,
            hidden_details=c.hidden_details,
            purchase_details=c.purchase_details,
            evidence_note=c.evidence_note,
        )
        for c in rows
    ]


@router.get("/users")
def admin_list_users(db: Session = Depends(get_db)):
    users = db.query(User).options(joinedload(User.role)).order_by(User.created_at.desc()).all()
    return [serialize_user_profile(u, db) for u in users]


@router.patch("/users/{user_id}")
def admin_update_user(
    user_id: int,
    payload: dict,
    db: Session = Depends(get_db),
    admin_user: User = Depends(require_admin),
):
    u = db.query(User).options(joinedload(User.role)).filter(User.id == user_id).first()
    if not u:
        raise HTTPException(status_code=404, detail="User not found.")
    if u.id == admin_user.id and payload.get("is_active") is False:
        raise HTTPException(status_code=400, detail="Administrators cannot deactivate their own account.")

    if "is_active" in payload:
        u.is_active = bool(payload["is_active"])
    if "role" in payload:
        role_row = db.query(Role).filter(Role.name == payload["role"]).first()
        if not role_row:
            raise HTTPException(status_code=400, detail="Invalid role name.")
        u.role_id = role_row.id

    db.commit()
    db.refresh(u)
    return serialize_user_profile(u, db)


@router.post("/buildings", status_code=status.HTTP_201_CREATED)
def admin_create_building(payload: CampusBuildingCreate, db: Session = Depends(get_db)):
    code = payload.code.strip().upper()
    if db.query(CampusBuilding).filter(CampusBuilding.code == code).first():
        raise HTTPException(status_code=409, detail="Building code already exists.")
    b = CampusBuilding(
        code=code,
        name=payload.name.strip(),
        building_type=payload.building_type.strip(),
        description=payload.description.strip(),
        pos_x=payload.pos_x,
        pos_y=payload.pos_y,
        pos_z=payload.pos_z,
        width=payload.width,
        depth=payload.depth,
        height=payload.height,
        floors=payload.floors,
        accent_color=payload.accent_color,
        is_sample_model=True,
    )
    db.add(b)
    db.commit()
    db.refresh(b)
    return {"id": b.id, "code": b.code, "name": b.name}
