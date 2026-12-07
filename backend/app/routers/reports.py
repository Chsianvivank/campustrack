"""Lost & Found reporting, duplicate detection, image uploads, and user report management."""

import json
from typing import List, Optional
from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, Request, UploadFile, status
from sqlalchemy.orm import Session, joinedload

from app.database import get_db
from app.models import CampusBuilding, FoundReport, ItemCategory, LostReport, User
from app.schemas import (
    DuplicateCheckRequest,
    DuplicateCheckResponse,
    ReportPublicOut,
    ReportStatusUpdate,
)
from app.security import client_ip, get_optional_user, rate_limiter, require_authenticated
from app.services.ai_engine import find_duplicate_candidates
from app.services.matching import (
    award_good_samaritan_points,
    run_predictive_matching_for_found,
    serialize_report,
)
from app.services.storage import validate_and_store_upload

router = APIRouter(prefix="/api/reports", tags=["Lost & Found Reports"])


def _verify_guest_anti_spam(
    honeypot: Optional[str],
    human_answer: Optional[int],
    human_expected: Optional[int],
    reporter_name: Optional[str],
    reporter_contact: Optional[str],
) -> None:
    if honeypot and honeypot.strip():
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Submission blocked by anti-spam protection.")
    if human_answer is None or human_expected is None or human_answer != human_expected:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Guest verification failed. Please answer the simple verification question correctly.",
        )
    if not reporter_name or len(reporter_name.strip()) < 2:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Please provide your name for guest report submission.",
        )
    if not reporter_contact or len(reporter_contact.strip()) < 5:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Please provide a valid phone number or email (stored privately, never shown publicly).",
        )


@router.get("", response_model=List[ReportPublicOut])
def list_reports(
    report_type: str = Query(default="all", pattern="^(all|lost|found)$"),
    category_id: Optional[int] = Query(default=None),
    building_id: Optional[int] = Query(default=None),
    status_filter: Optional[str] = Query(default=None, alias="status"),
    q: Optional[str] = Query(default=None),
    date_from: Optional[str] = Query(default=None),
    mine_only: bool = Query(default=False),
    db: Session = Depends(get_db),
    current_user: Optional[User] = Depends(get_optional_user),
):
    results: List[ReportPublicOut] = []
    search_lower = q.strip().lower() if q else None

    if mine_only and not current_user:
        return []

    if report_type in ("all", "lost"):
        lq = db.query(LostReport).options(
            joinedload(LostReport.category),
            joinedload(LostReport.building),
            joinedload(LostReport.location),
        )
        if mine_only and current_user:
            lq = lq.filter(LostReport.user_id == current_user.id)
        else:
            lq = lq.filter(LostReport.moderation_status == "approved")

        if category_id:
            lq = lq.filter(LostReport.category_id == category_id)
        if building_id:
            lq = lq.filter(LostReport.building_id == building_id)
        if status_filter:
            lq = lq.filter(LostReport.status == status_filter)
        if date_from:
            lq = lq.filter(LostReport.incident_date >= date_from)

        for row in lq.order_by(LostReport.created_at.desc()).all():
            if search_lower:
                blob = f"{row.item_name} {row.description} {row.color} {row.brand} {row.building.name if row.building else ''}".lower()
                if search_lower not in blob:
                    continue
            results.append(serialize_report(row, "lost", current_user))

    if report_type in ("all", "found"):
        fq = db.query(FoundReport).options(
            joinedload(FoundReport.category),
            joinedload(FoundReport.building),
            joinedload(FoundReport.location),
        )
        if mine_only and current_user:
            fq = fq.filter(FoundReport.user_id == current_user.id)
        else:
            fq = fq.filter(FoundReport.moderation_status == "approved")

        if category_id:
            fq = fq.filter(FoundReport.category_id == category_id)
        if building_id:
            fq = fq.filter(FoundReport.building_id == building_id)
        if status_filter:
            fq = fq.filter(FoundReport.status == status_filter)
        if date_from:
            fq = fq.filter(FoundReport.found_date >= date_from)

        for row in fq.order_by(FoundReport.created_at.desc()).all():
            if search_lower:
                blob = f"{row.item_name} {row.description} {row.color} {row.brand} {row.building.name if row.building else ''}".lower()
                if search_lower not in blob:
                    continue
            results.append(serialize_report(row, "found", current_user))

    results.sort(key=lambda r: r.created_at, reverse=True)
    return results


@router.get("/{report_type}/{report_id}", response_model=ReportPublicOut)
def get_single_report(
    report_type: str,
    report_id: int,
    db: Session = Depends(get_db),
    current_user: Optional[User] = Depends(get_optional_user),
):
    if report_type == "lost":
        row = (
            db.query(LostReport)
            .options(joinedload(LostReport.category), joinedload(LostReport.building), joinedload(LostReport.location))
            .filter(LostReport.id == report_id)
            .first()
        )
    elif report_type == "found":
        row = (
            db.query(FoundReport)
            .options(joinedload(FoundReport.category), joinedload(FoundReport.building), joinedload(FoundReport.location))
            .filter(FoundReport.id == report_id)
            .first()
        )
    else:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Invalid report type.")

    if not row:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Report not found.")

    is_admin = bool(current_user and current_user.role and current_user.role.name == "admin")
    is_owner = bool(current_user and row.user_id == current_user.id)
    if row.moderation_status != "approved" and not (is_admin or is_owner):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Report not found or awaiting moderation.")

    return serialize_report(row, report_type, current_user)


@router.post("/check-duplicates", response_model=DuplicateCheckResponse)
def check_duplicates(payload: DuplicateCheckRequest, db: Session = Depends(get_db)):
    candidates = find_duplicate_candidates(
        db=db,
        report_type=payload.report_type,
        item_name=payload.item_name,
        category_id=payload.category_id,
        description=payload.description,
        color=payload.color,
        building_id=payload.building_id,
    )
    if candidates:
        return DuplicateCheckResponse(
            has_potential_duplicate=True,
            message="We found a potentially similar report. Would you like to review it before submitting?",
            candidates=candidates,  # type: ignore[arg-type]
        )
    return DuplicateCheckResponse(
        has_potential_duplicate=False,
        message="No duplicate reports detected.",
        candidates=[],
    )


@router.post("/lost", response_model=ReportPublicOut, status_code=status.HTTP_201_CREATED)
async def create_lost_report(
    request: Request,
    item_name: str = Form(..., min_length=2, max_length=140),
    category_id: int = Form(...),
    description: str = Form(..., min_length=8, max_length=2000),
    identifying_marks: str = Form(default=""),
    color: str = Form(default=""),
    brand: str = Form(default=""),
    building_id: int = Form(...),
    location_id: Optional[int] = Form(default=None),
    location_note: str = Form(default=""),
    incident_date: str = Form(...),
    incident_time: str = Form(default=""),
    reporter_name: Optional[str] = Form(default=None),
    reporter_contact_private: Optional[str] = Form(default=None),
    human_check_answer: Optional[int] = Form(default=None),
    human_check_expected: Optional[int] = Form(default=None),
    honeypot: str = Form(default=""),
    image: Optional[UploadFile] = File(default=None),
    db: Session = Depends(get_db),
    current_user: Optional[User] = Depends(get_optional_user),
):
    rate_limiter.check(f"report:{client_ip(request)}", max_requests=15, window_seconds=300)

    if not db.query(ItemCategory).filter(ItemCategory.id == category_id).first():
        raise HTTPException(status_code=400, detail="Invalid item category.")
    if not db.query(CampusBuilding).filter(CampusBuilding.id == building_id).first():
        raise HTTPException(status_code=400, detail="Invalid campus building.")

    is_guest = current_user is None
    if is_guest:
        _verify_guest_anti_spam(honeypot, human_check_answer, human_check_expected, reporter_name, reporter_contact_private)
        final_name = reporter_name.strip()  # type: ignore[union-attr]
        final_contact = reporter_contact_private.strip()  # type: ignore[union-attr]
        moderation = "pending"  # Guest submissions reviewed by admin or clearly gated against spam
    else:
        final_name = current_user.full_name
        final_contact = current_user.email
        moderation = "approved"

    image_url = None
    image_meta = {}
    if image and image.filename:
        image_url, image_meta, _, _ = await validate_and_store_upload(image)

    report = LostReport(
        user_id=current_user.id if current_user else None,
        reporter_name=final_name,
        reporter_contact_private=final_contact,
        is_guest_report=is_guest,
        item_name=item_name.strip(),
        category_id=category_id,
        description=description.strip(),
        identifying_marks=identifying_marks.strip(),
        color=color.strip().lower(),
        brand=brand.strip(),
        building_id=building_id,
        location_id=location_id,
        location_note=location_note.strip(),
        incident_date=incident_date.strip(),
        incident_time=incident_time.strip(),
        image_path=image_url,
        image_metadata_json=json.dumps(image_meta),
        status="Lost",
        moderation_status=moderation,
        is_demo=False,
    )
    db.add(report)
    db.commit()
    db.refresh(report)
    report = (
        db.query(LostReport)
        .options(joinedload(LostReport.category), joinedload(LostReport.building), joinedload(LostReport.location))
        .filter(LostReport.id == report.id)
        .first()
    )
    return serialize_report(report, "lost", current_user)


@router.post("/found", response_model=ReportPublicOut, status_code=status.HTTP_201_CREATED)
async def create_found_report(
    request: Request,
    item_name: str = Form(..., min_length=2, max_length=140),
    category_id: int = Form(...),
    description: str = Form(..., min_length=8, max_length=2000),
    color: str = Form(default=""),
    brand: str = Form(default=""),
    building_id: int = Form(...),
    location_id: Optional[int] = Form(default=None),
    location_note: str = Form(default=""),
    incident_date: str = Form(...),
    incident_time: str = Form(default=""),
    reporter_name: Optional[str] = Form(default=None),
    reporter_contact_private: Optional[str] = Form(default=None),
    human_check_answer: Optional[int] = Form(default=None),
    human_check_expected: Optional[int] = Form(default=None),
    honeypot: str = Form(default=""),
    image: Optional[UploadFile] = File(default=None),
    db: Session = Depends(get_db),
    current_user: Optional[User] = Depends(get_optional_user),
):
    rate_limiter.check(f"report:{client_ip(request)}", max_requests=15, window_seconds=300)

    if not db.query(ItemCategory).filter(ItemCategory.id == category_id).first():
        raise HTTPException(status_code=400, detail="Invalid item category.")
    if not db.query(CampusBuilding).filter(CampusBuilding.id == building_id).first():
        raise HTTPException(status_code=400, detail="Invalid campus building.")

    is_guest = current_user is None
    if is_guest:
        _verify_guest_anti_spam(honeypot, human_check_answer, human_check_expected, reporter_name, reporter_contact_private)
        final_name = reporter_name.strip()  # type: ignore[union-attr]
        final_contact = reporter_contact_private.strip()  # type: ignore[union-attr]
        moderation = "pending"
    else:
        final_name = current_user.full_name
        final_contact = current_user.email
        moderation = "approved"

    image_url = None
    image_meta = {}
    if image and image.filename:
        image_url, image_meta, _, _ = await validate_and_store_upload(image)

    report = FoundReport(
        user_id=current_user.id if current_user else None,
        finder_name=final_name,
        finder_contact_private=final_contact,
        is_guest_report=is_guest,
        item_name=item_name.strip(),
        category_id=category_id,
        description=description.strip(),
        color=color.strip().lower(),
        brand=brand.strip(),
        building_id=building_id,
        location_id=location_id,
        location_note=location_note.strip(),
        found_date=incident_date.strip(),
        found_time=incident_time.strip(),
        image_path=image_url,
        image_metadata_json=json.dumps(image_meta),
        status="Found",
        moderation_status=moderation,
        is_demo=False,
    )
    db.add(report)
    db.flush()

    if current_user and moderation == "approved":
        # Prevent easy score farming by limiting found-report points only after duplicate check/approval
        award_good_samaritan_points(
            db,
            user_id=current_user.id,
            action_type="found_reported",
            points=15,
            reference_type="found_report",
            reference_id=report.id,
            note=f"Reported found item: {report.item_name}",
        )

    db.commit()
    report = (
        db.query(FoundReport)
        .options(joinedload(FoundReport.category), joinedload(FoundReport.building), joinedload(FoundReport.location))
        .filter(FoundReport.id == report.id)
        .first()
    )

    if moderation == "approved":
        run_predictive_matching_for_found(db, report)
        db.commit()
        db.refresh(report)

    return serialize_report(report, "found", current_user)


@router.patch("/{report_type}/{report_id}/status", response_model=ReportPublicOut)
def update_own_or_admin_report_status(
    report_type: str,
    report_id: int,
    payload: ReportStatusUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_authenticated),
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

    is_admin = current_user.role and current_user.role.name == "admin"
    if not is_admin and row.user_id != current_user.id:
        raise HTTPException(status_code=403, detail="You can only manage your own reports.")

    row.status = payload.status
    if is_admin:
        if payload.moderation_status:
            row.moderation_status = payload.moderation_status
        if payload.is_flagged is not None:
            row.is_flagged = payload.is_flagged

    if report_type == "found" and payload.status == "Returned" and row.user_id:
        award_good_samaritan_points(
            db,
            user_id=row.user_id,
            action_type="item_returned",
            points=50,
            reference_type="found_report",
            reference_id=row.id,
            note=f"Successfully returned item: {row.item_name}",
        )

    db.commit()
    db.refresh(row)
    return serialize_report(row, report_type, current_user)


@router.delete("/{report_type}/{report_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_own_or_admin_report(
    report_type: str,
    report_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_authenticated),
):
    model = LostReport if report_type == "lost" else FoundReport if report_type == "found" else None
    if not model:
        raise HTTPException(status_code=404, detail="Invalid report type.")
    row = db.query(model).filter(model.id == report_id).first()
    if not row:
        raise HTTPException(status_code=404, detail="Report not found.")
    is_admin = current_user.role and current_user.role.name == "admin"
    if not is_admin and row.user_id != current_user.id:
        raise HTTPException(status_code=403, detail="You can only delete your own reports.")
    db.delete(row)
    db.commit()
