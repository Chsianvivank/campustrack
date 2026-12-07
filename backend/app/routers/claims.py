"""Smart Claim Verification workflow with private ownership proof & human review."""

from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy.orm import Session, joinedload

from app.database import get_db
from app.models import Claim, FoundReport, Notification, User
from app.schemas import ClaimCreate, ClaimPublicOut, ClaimReviewerOut, ClaimReviewUpdate
from app.security import client_ip, get_optional_user, rate_limiter, require_authenticated
from app.services.ai_engine import generate_claim_similarity_hint
from app.services.matching import award_good_samaritan_points

router = APIRouter(prefix="/api/claims", tags=["Claim Verification"])


@router.post("", response_model=ClaimPublicOut, status_code=status.HTTP_201_CREATED)
def submit_claim(
    payload: ClaimCreate,
    request: Request,
    db: Session = Depends(get_db),
    current_user: Optional[User] = Depends(get_optional_user),
):
    rate_limiter.check(f"claim:{client_ip(request)}", max_requests=10, window_seconds=300)

    if payload.honeypot and payload.honeypot.strip():
        raise HTTPException(status_code=400, detail="Submission blocked by anti-spam protection.")

    if not current_user:
        if (
            payload.human_check_answer is None
            or payload.human_check_expected is None
            or payload.human_check_answer != payload.human_check_expected
        ):
            raise HTTPException(status_code=400, detail="Guest verification challenge failed.")
        if not payload.claimant_name or len(payload.claimant_name.strip()) < 2:
            raise HTTPException(status_code=400, detail="Please enter your full name for claim verification.")

    found = (
        db.query(FoundReport)
        .options(joinedload(FoundReport.category), joinedload(FoundReport.building))
        .filter(FoundReport.id == payload.found_report_id, FoundReport.moderation_status == "approved")
        .first()
    )
    if not found:
        raise HTTPException(status_code=404, detail="Found item report not found.")
    if found.status in ("Returned", "Closed"):
        raise HTTPException(status_code=400, detail="This item has already been returned or closed.")

    ai_hint = generate_claim_similarity_hint(found, payload.distinctive_marks, payload.hidden_details)

    claim = Claim(
        found_report_id=found.id,
        claimant_user_id=current_user.id if current_user else None,
        claimant_name=current_user.full_name if current_user else payload.claimant_name.strip(),  # type: ignore[union-attr]
        claimant_contact_private=payload.claimant_contact_private.strip(),
        distinctive_marks=payload.distinctive_marks.strip(),
        hidden_details=payload.hidden_details.strip(),
        purchase_details=payload.purchase_details.strip(),
        evidence_note=payload.evidence_note.strip(),
        ai_similarity_hint=ai_hint,
        status="Claim submitted",
    )
    db.add(claim)
    if found.status in ("Found", "Potential Match"):
        found.status = "Under Verification"

    # Notify original finder if they have an account
    if found.user_id and (not current_user or found.user_id != current_user.id):
        db.add(
            Notification(
                user_id=found.user_id,
                title=f"New ownership claim on '{found.item_name}'",
                message="Someone submitted private verification details for an item you reported found. Review the claim in your profile or coordinate with Admin.",
                link_path="/profile",
                related_found_id=found.id,
            )
        )

    db.commit()
    db.refresh(claim)
    return ClaimPublicOut(
        id=claim.id,
        found_report_id=claim.found_report_id,
        found_item_name=found.item_name,
        status=claim.status,
        ai_similarity_hint=claim.ai_similarity_hint,
        reviewer_notes=claim.reviewer_notes,
        created_at=claim.created_at,
        updated_at=claim.updated_at,
    )


@router.get("/mine", response_model=List[ClaimPublicOut])
def list_my_claims(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_authenticated),
):
    rows = (
        db.query(Claim)
        .options(joinedload(Claim.found_report))
        .filter(Claim.claimant_user_id == current_user.id)
        .order_by(Claim.created_at.desc())
        .all()
    )
    return [
        ClaimPublicOut(
            id=c.id,
            found_report_id=c.found_report_id,
            found_item_name=c.found_report.item_name if c.found_report else "Found Item",
            status=c.status,
            ai_similarity_hint=c.ai_similarity_hint,
            reviewer_notes=c.reviewer_notes,
            created_at=c.created_at,
            updated_at=c.updated_at,
        )
        for c in rows
    ]


@router.get("/to-review", response_model=List[ClaimReviewerOut])
def list_claims_for_my_found_items(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_authenticated),
):
    """Finders can review private claim evidence submitted against items they reported found."""
    q = db.query(Claim).join(FoundReport).options(joinedload(Claim.found_report))
    if not (current_user.role and current_user.role.name == "admin"):
        q = q.filter(FoundReport.user_id == current_user.id)
    rows = q.order_by(Claim.created_at.desc()).all()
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


@router.patch("/{claim_id}/review", response_model=ClaimReviewerOut)
def review_claim(
    claim_id: int,
    payload: ClaimReviewUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_authenticated),
):
    """Human verification step: only the original finder or an admin may approve/reject/return a claim."""
    claim = (
        db.query(Claim)
        .options(joinedload(Claim.found_report))
        .filter(Claim.id == claim_id)
        .first()
    )
    if not claim:
        raise HTTPException(status_code=404, detail="Claim not found.")

    is_admin = bool(current_user.role and current_user.role.name == "admin")
    is_finder = bool(claim.found_report and claim.found_report.user_id == current_user.id)
    if not (is_admin or is_finder):
        raise HTTPException(status_code=403, detail="Only the original finder or an administrator can review this claim.")

    claim.status = payload.status
    claim.reviewer_id = current_user.id
    claim.reviewer_notes = payload.reviewer_notes.strip()

    if claim.found_report:
        if payload.status == "Returned":
            claim.found_report.status = "Returned"
            if claim.found_report.user_id:
                award_good_samaritan_points(
                    db,
                    user_id=claim.found_report.user_id,
                    action_type="item_returned",
                    points=50,
                    reference_type="found_report",
                    reference_id=claim.found_report.id,
                    note=f"Returned '{claim.found_report.item_name}' to verified owner",
                )
        elif payload.status == "Approved":
            claim.found_report.status = "Under Verification"
        elif payload.status == "Rejected":
            claim.found_report.status = "Found"

    if claim.claimant_user_id:
        db.add(
            Notification(
                user_id=claim.claimant_user_id,
                title=f"Claim update: {payload.status}",
                message=f"Your ownership claim for '{claim.found_report.item_name if claim.found_report else 'Found Item'}' is now '{payload.status}'.",
                link_path="/profile",
                related_found_id=claim.found_report_id,
            )
        )

    db.commit()
    db.refresh(claim)
    return ClaimReviewerOut(
        id=claim.id,
        found_report_id=claim.found_report_id,
        found_item_name=claim.found_report.item_name if claim.found_report else "Found Item",
        status=claim.status,
        ai_similarity_hint=claim.ai_similarity_hint,
        reviewer_notes=claim.reviewer_notes,
        created_at=claim.created_at,
        updated_at=claim.updated_at,
        claimant_name=claim.claimant_name,
        claimant_contact_private=claim.claimant_contact_private,
        distinctive_marks=claim.distinctive_marks,
        hidden_details=claim.hidden_details,
        purchase_details=claim.purchase_details,
        evidence_note=claim.evidence_note,
    )
