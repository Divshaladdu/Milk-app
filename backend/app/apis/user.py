import hashlib
import hmac
import os
import random
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.utils.jwt import create_access_token, get_current_user, revoke_current_token
from app.config.db import get_db_connection
from app.models.user_model import UserCreate, UserModel, UserResponse, UserUpdate

router = APIRouter(prefix="", tags=["users"])

OTP_EXPIRY_MINUTES = 5
ACCOUNT_LOCK_THRESHOLD = 5
OTP_STORE: dict[str, tuple[str, datetime]] = {}
ADMIN_CREATION_KEY = os.getenv("ADMIN_CREATION_KEY", "milk-admin-key")


class PasswordLoginRequest(BaseModel):
    contact: str = Field(min_length=3, max_length=255)
    password: str = Field(min_length=6, max_length=128)


class OtpRequest(BaseModel):
    contact: str = Field(min_length=3, max_length=255)


class OtpVerifyRequest(BaseModel):
    contact: str = Field(min_length=3, max_length=255)
    otp: str = Field(min_length=6, max_length=6)


class AdminCreateRequest(UserCreate):
    admin_key: str = Field(min_length=4, max_length=255)


def normalize_contact(contact: str) -> tuple[str | None, str | None]:
    normalized = contact.strip()
    if "@" in normalized:
        return normalized.lower(), None
    return None, normalized


def get_user_by_contact(db: Session, contact: str) -> UserModel | None:
    email, phone = normalize_contact(contact)
    if email:
        return db.query(UserModel).filter(UserModel.email == email).first()
    return db.query(UserModel).filter(UserModel.phone_number == phone).first()


def apply_failed_attempt(db: Session, user: UserModel) -> None:
    user.password_wrong_count += 1
    if user.password_wrong_count >= ACCOUNT_LOCK_THRESHOLD:
        user.account_locked = True
    db.commit()


def reset_login_state(db: Session, user: UserModel) -> None:
    user.password_wrong_count = 0
    user.account_locked = False
    user.last_login_at = datetime.now(timezone.utc)
    db.commit()


def get_user_role_name(user: UserModel) -> str:
    return (user.role_name or "customer").lower()


def create_user_record(payload: UserCreate, role_name: str) -> UserModel:
    password_hash = hashlib.sha256(payload.password.encode("utf-8")).hexdigest()
    normalized_email = payload.email.lower() if payload.email else None
    normalized_phone = payload.phone_number.strip() if payload.phone_number else None
    profile_name = payload.full_name.strip()

    return UserModel(
        role_name=role_name,
        full_name=profile_name,
        email=normalized_email,
        phone_number=normalized_phone,
        address_line1="NA",
        address_line2=None,
        city="NA",
        state="NA",
        postal_code="NA",
        country="India",
        password_hash=password_hash,
        password_reset_required=payload.password_reset_required,
    )


@router.post("/register", response_model=UserResponse)
def register_user(payload: UserCreate, db: Session = Depends(get_db_connection)):
    # Public signup always creates customers.
    user = create_user_record(payload, role_name="customer")
    try:
        db.add(user)
        db.commit()
        db.refresh(user)
        return user
    except IntegrityError as exc:
        db.rollback()
        error_text = str(exc).lower()
        if "email" in error_text:
            raise HTTPException(status_code=409, detail="Email already exists")
        if "phone" in error_text:
            raise HTTPException(status_code=409, detail="Phone number already exists")
        raise HTTPException(status_code=500, detail="Registration failed") from exc
    except Exception as exc:
        db.rollback()
        raise HTTPException(status_code=500, detail="Registration failed") from exc


@router.post("/admin/register", response_model=UserResponse)
def register_admin_user(payload: AdminCreateRequest, db: Session = Depends(get_db_connection)):
    if payload.admin_key != ADMIN_CREATION_KEY:
        raise HTTPException(status_code=403, detail="Invalid admin creation key")

    user = create_user_record(payload, role_name="admin")
    try:
        db.add(user)
        db.commit()
        db.refresh(user)
        return user
    except IntegrityError as exc:
        db.rollback()
        error_text = str(exc).lower()
        if "email" in error_text:
            raise HTTPException(status_code=409, detail="Email already exists")
        if "phone" in error_text:
            raise HTTPException(status_code=409, detail="Phone number already exists")
        raise HTTPException(status_code=500, detail="Admin registration failed") from exc
    except Exception as exc:
        db.rollback()
        raise HTTPException(status_code=500, detail="Admin registration failed") from exc


@router.post("/login/password")
def login_with_password(payload: PasswordLoginRequest, db: Session = Depends(get_db_connection)):
    user = get_user_by_contact(db, payload.contact)
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    if user.account_locked:
        raise HTTPException(status_code=423, detail="Account is locked due to multiple wrong attempts")

    password_hash = hashlib.sha256(payload.password.encode("utf-8")).hexdigest()
    if not hmac.compare_digest(user.password_hash, password_hash):
        apply_failed_attempt(db, user)
        if user.account_locked:
            raise HTTPException(status_code=423, detail="Account locked after wrong password attempts")
        raise HTTPException(status_code=401, detail="Invalid password")

    reset_login_state(db, user)
    db.refresh(user)
    role_name = get_user_role_name(user)
    token = create_access_token(user.id, role_name, user.full_name)
    return {
        "message": "Login successful",
        "user_id": user.id,
        "full_name": user.full_name,
        "contact": user.email or user.phone_number,
        "role": role_name,
        "token": token,
    }


@router.post("/login/request-otp")
def request_login_otp(payload: OtpRequest, db: Session = Depends(get_db_connection)):
    user = get_user_by_contact(db, payload.contact)
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    if user.account_locked:
        raise HTTPException(status_code=423, detail="Account is locked due to multiple wrong attempts")

    email, phone = normalize_contact(payload.contact)
    key = email or phone
    if not key:
        raise HTTPException(status_code=400, detail="Invalid contact")

    otp = str(random.randint(100000, 999999))
    OTP_STORE[key] = (otp, datetime.now(timezone.utc) + timedelta(minutes=OTP_EXPIRY_MINUTES))

    return {
        "message": "OTP sent successfully",
        "otp_for_demo": otp,
        "expires_in_minutes": OTP_EXPIRY_MINUTES,
    }


@router.post("/login/verify-otp")
def verify_login_otp(payload: OtpVerifyRequest, db: Session = Depends(get_db_connection)):
    user = get_user_by_contact(db, payload.contact)
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    if user.account_locked:
        raise HTTPException(status_code=423, detail="Account is locked due to multiple wrong attempts")

    email, phone = normalize_contact(payload.contact)
    key = email or phone
    if not key:
        raise HTTPException(status_code=400, detail="Invalid contact")

    otp_data = OTP_STORE.get(key)
    if not otp_data:
        raise HTTPException(status_code=400, detail="OTP not requested")

    otp_value, expiry = otp_data
    if datetime.now(timezone.utc) > expiry:
        OTP_STORE.pop(key, None)
        raise HTTPException(status_code=400, detail="OTP expired")

    if not hmac.compare_digest(otp_value, payload.otp):
        apply_failed_attempt(db, user)
        if user.account_locked:
            raise HTTPException(status_code=423, detail="Account locked after wrong OTP attempts")
        raise HTTPException(status_code=401, detail="Invalid OTP")

    OTP_STORE.pop(key, None)
    reset_login_state(db, user)
    db.refresh(user)
    role_name = get_user_role_name(user)
    token = create_access_token(user.id, role_name, user.full_name)
    return {
        "message": "OTP login successful",
        "user_id": user.id,
        "full_name": user.full_name,
        "contact": user.email or user.phone_number,
        "role": role_name,
        "token": token,
    }


@router.post("/logout")
def logout(_: None = Depends(revoke_current_token)):
    return {"message": "Logged out successfully"}


@router.get("/users", response_model=list[UserResponse])
def get_users(
    identity: tuple[int, str] = Depends(get_current_user),
    db: Session = Depends(get_db_connection),
):
    _, role = identity
    if role != "admin":
        raise HTTPException(status_code=403, detail="Admin access required")
    try:
        return db.query(UserModel).order_by(UserModel.id.asc()).all()
    except Exception as exc:
        raise HTTPException(status_code=500, detail="Failed to fetch users") from exc


@router.get("/users/{user_id}", response_model=UserResponse)
def get_user(
    user_id: int,
    identity: tuple[int, str] = Depends(get_current_user),
    db: Session = Depends(get_db_connection),
):
    request_user_id, request_role = identity
    if request_role != "admin" and request_user_id != user_id:
        raise HTTPException(status_code=403, detail="Forbidden")
    user = db.query(UserModel).filter(UserModel.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    return user


@router.put("/users/{user_id}", response_model=UserResponse)
def update_user(
    user_id: int,
    payload: UserUpdate,
    identity: tuple[int, str] = Depends(get_current_user),
    db: Session = Depends(get_db_connection),
):
    request_user_id, request_role = identity
    if request_role != "admin" and request_user_id != user_id:
        raise HTTPException(status_code=403, detail="Forbidden")
    user = db.query(UserModel).filter(UserModel.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    updates = payload.model_dump(exclude_unset=True)
    for field_name, field_value in updates.items():
        if isinstance(field_value, str):
            field_value = field_value.strip()

        if field_name == "email":
            field_value = field_value.lower() if field_value else None
        elif field_name == "address_line2" and field_value == "":
            field_value = None

        setattr(user, field_name, field_value)

    if not user.email and not user.phone_number:
        raise HTTPException(status_code=400, detail="Either email or phone number is required")

    try:
        db.commit()
        db.refresh(user)
        return user
    except HTTPException:
        raise
    except IntegrityError as exc:
        db.rollback()
        error_text = str(exc).lower()
        if "email" in error_text:
            raise HTTPException(status_code=409, detail="Email already exists")
        if "phone" in error_text:
            raise HTTPException(status_code=409, detail="Phone number already exists")
        raise HTTPException(status_code=500, detail="Failed to update user profile") from exc
    except Exception as exc:
        db.rollback()
        raise HTTPException(status_code=500, detail="Failed to fetch user") from exc