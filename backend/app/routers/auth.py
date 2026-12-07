"""Authentication routers: student registration, login, and profile."""

from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy.orm import Session, joinedload

from app.database import get_db
from app.models import Role, User
from app.schemas import AuthResponse, UserLogin, UserProfile, UserRegister
from app.security import (
    client_ip,
    create_access_token,
    hash_password,
    rate_limiter,
    require_authenticated,
    verify_password,
)
from app.services.matching import serialize_user_profile

router = APIRouter(prefix="/api/auth", tags=["Authentication"])


@router.post("/register", response_model=AuthResponse, status_code=status.HTTP_201_CREATED)
def register_student(payload: UserRegister, request: Request, db: Session = Depends(get_db)):
    rate_limiter.check(f"register:{client_ip(request)}", max_requests=10, window_seconds=300)

    email_norm = payload.email.strip().lower()
    if db.query(User).filter(User.email == email_norm).first():
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="An account with this email already exists.")

    student_role = db.query(Role).filter(Role.name == "student").first()
    if not student_role:
        student_role = Role(name="student", description="Registered campus student account")
        db.add(student_role)
        db.flush()

    user = User(
        email=email_norm,
        full_name=payload.full_name.strip(),
        student_id=payload.student_id.strip() if payload.student_id else None,
        department=payload.department.strip() if payload.department else None,
        phone_private=payload.phone_private.strip() if payload.phone_private else None,
        password_hash=hash_password(payload.password),
        role_id=student_role.id,
        is_active=True,
        good_samaritan_score=0,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    user = db.query(User).options(joinedload(User.role)).filter(User.id == user.id).first()

    token = create_access_token(user.id, user.role.name)
    return AuthResponse(access_token=token, user=serialize_user_profile(user, db))


@router.post("/login", response_model=AuthResponse)
def login(payload: UserLogin, request: Request, db: Session = Depends(get_db)):
    rate_limiter.check(f"login:{client_ip(request)}", max_requests=20, window_seconds=300)

    email_norm = payload.email.strip().lower()
    user = (
        db.query(User)
        .options(joinedload(User.role))
        .filter(User.email == email_norm)
        .first()
    )
    if not user or not verify_password(payload.password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
        )
    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="This account has been deactivated by an administrator.",
        )

    token = create_access_token(user.id, user.role.name if user.role else "student")
    return AuthResponse(access_token=token, user=serialize_user_profile(user, db))


@router.get("/me", response_model=UserProfile)
def get_profile(user: User = Depends(require_authenticated), db: Session = Depends(get_db)):
    return serialize_user_profile(user, db)
