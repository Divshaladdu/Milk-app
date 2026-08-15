from datetime import date, datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.config.db import get_db_connection
from app.models.order_model import CustomerOrderModel
from app.models.subscription_model import (
    SubscriptionCreate,
    SubscriptionModel,
    SubscriptionPauseRequest,
    SubscriptionResponse,
    SubscriptionUpdate,
)
from app.models.user_model import UserModel
from app.models.milk_rate_model import MilkRateModel
from app.utils.jwt import get_current_user

router = APIRouter(prefix="/subscriptions", tags=["subscriptions"])

DEFAULT_MILK_RATE = 60.0


def get_milk_rate(db: Session, milk_type: str) -> float:
    row = db.query(MilkRateModel).filter(MilkRateModel.milk_type == milk_type).first()
    return float(row.rate_per_liter) if row else DEFAULT_MILK_RATE

# Maps day abbreviation to Python weekday index (Mon=0 … Sun=6)
DAY_MAP = {"Mon": 0, "Tue": 1, "Wed": 2, "Thu": 3, "Fri": 4, "Sat": 5, "Sun": 6}
WEEKDAYS = {"Mon", "Tue", "Wed", "Thu", "Fri"}


def _authorize(request_user_id: int, request_role: str, target_user_id: int) -> None:
    if request_role == "admin":
        return
    if request_user_id != target_user_id:
        raise HTTPException(status_code=403, detail="Forbidden")


def _should_deliver(sub: SubscriptionModel, target_date: date) -> bool:
    """Return True if the subscription should generate an order on target_date."""
    if not sub.is_active:
        return False
    if sub.start_date > target_date:
        return False
    if sub.end_date and sub.end_date < target_date:
        return False
    if sub.paused_until and sub.paused_until >= target_date:
        return False

    if sub.frequency == "daily":
        return True
    if sub.frequency == "weekdays":
        return target_date.weekday() < 5  # Mon–Fri
    if sub.frequency == "custom" and sub.active_days:
        day_abbr = target_date.strftime("%a")  # e.g. "Mon"
        return day_abbr in sub.active_days
    return False


# ── Customer: create subscription ────────────────────────────────────────────

@router.post("/create_subscription", response_model=SubscriptionResponse, status_code=201)
def create_subscription(
    payload: SubscriptionCreate,
    identity: tuple[int, str] = Depends(get_current_user),
    db: Session = Depends(get_db_connection),
):
    request_user_id, request_role = identity
    # Customers create only their own subscriptions; admin can create for anyone
    user_id = request_user_id if request_role == "customer" else payload.user_id

    user = db.query(UserModel).filter(UserModel.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    if payload.frequency == "custom" and not payload.active_days:
        raise HTTPException(status_code=400, detail="active_days required for custom frequency")

    sub = SubscriptionModel(
        user_id=user_id,
        milk_type=payload.milk_type.strip(),
        quantity_liters=payload.quantity_liters,
        delivery_slot=payload.delivery_slot.strip() if payload.delivery_slot else None,
        delivery_address=payload.delivery_address.strip() if payload.delivery_address else None,
        frequency=payload.frequency,
        active_days=payload.active_days,
        start_date=payload.start_date,
        end_date=payload.end_date,
        is_active=True,
    )
    try:
        db.add(sub)
        db.commit()
        db.refresh(sub)
        return sub
    except Exception as exc:
        db.rollback()
        raise HTTPException(status_code=500, detail="Failed to create subscription") from exc


# ── Admin: create subscription for any user ───────────────────────────────────

@router.post("/user/{user_id}", response_model=SubscriptionResponse, status_code=201)
def admin_create_subscription(
    user_id: int,
    payload: SubscriptionCreate,
    identity: tuple[int, str] = Depends(get_current_user),
    db: Session = Depends(get_db_connection),
):
    _, request_role = identity
    if request_role != "admin":
        raise HTTPException(status_code=403, detail="Admin access required")

    user = db.query(UserModel).filter(UserModel.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    if payload.frequency == "custom" and not payload.active_days:
        raise HTTPException(status_code=400, detail="active_days required for custom frequency")

    sub = SubscriptionModel(
        user_id=user_id,
        milk_type=payload.milk_type.strip(),
        quantity_liters=payload.quantity_liters,
        delivery_slot=payload.delivery_slot.strip() if payload.delivery_slot else None,
        delivery_address=payload.delivery_address.strip() if payload.delivery_address else None,
        frequency=payload.frequency,
        active_days=payload.active_days,
        start_date=payload.start_date,
        end_date=payload.end_date,
        is_active=True,
    )
    try:
        db.add(sub)
        db.commit()
        db.refresh(sub)
        return sub
    except Exception as exc:
        db.rollback()
        raise HTTPException(status_code=500, detail="Failed to create subscription") from exc


# ── Get my subscriptions (customer) ──────────────────────────────────────────

@router.get("/me", response_model=list[SubscriptionResponse])
def get_my_subscriptions(
    identity: tuple[int, str] = Depends(get_current_user),
    db: Session = Depends(get_db_connection),
):
    user_id, _ = identity
    return (
        db.query(SubscriptionModel)
        .filter(SubscriptionModel.user_id == user_id)
        .order_by(SubscriptionModel.created_at.desc())
        .all()
    )


# ── Get subscriptions for a specific user (admin or self) ────────────────────

@router.get("/user/{user_id}", response_model=list[SubscriptionResponse])
def get_user_subscriptions(
    user_id: int,
    identity: tuple[int, str] = Depends(get_current_user),
    db: Session = Depends(get_db_connection),
):
    request_user_id, request_role = identity
    _authorize(request_user_id, request_role, user_id)
    return (
        db.query(SubscriptionModel)
        .filter(SubscriptionModel.user_id == user_id)
        .order_by(SubscriptionModel.created_at.desc())
        .all()
    )


# ── Admin: get all subscriptions ─────────────────────────────────────────────

@router.get("", response_model=list[SubscriptionResponse])
def get_all_subscriptions(
    identity: tuple[int, str] = Depends(get_current_user),
    db: Session = Depends(get_db_connection),
):
    _, role = identity
    if role != "admin":
        raise HTTPException(status_code=403, detail="Admin access required")
    return (
        db.query(SubscriptionModel)
        .order_by(SubscriptionModel.created_at.desc())
        .all()
    )


# ── Update subscription ───────────────────────────────────────────────────────

@router.put("/{sub_id}", response_model=SubscriptionResponse)
def update_subscription(
    sub_id: int,
    payload: SubscriptionUpdate,
    identity: tuple[int, str] = Depends(get_current_user),
    db: Session = Depends(get_db_connection),
):
    request_user_id, request_role = identity
    sub = db.query(SubscriptionModel).filter(SubscriptionModel.id == sub_id).first()
    if not sub:
        raise HTTPException(status_code=404, detail="Subscription not found")
    _authorize(request_user_id, request_role, sub.user_id)

    updates = payload.model_dump(exclude_unset=True)
    for field, value in updates.items():
        if isinstance(value, str):
            value = value.strip()
        setattr(sub, field, value)

    if sub.frequency == "custom" and not sub.active_days:
        raise HTTPException(status_code=400, detail="active_days required for custom frequency")

    try:
        db.commit()
        db.refresh(sub)
        return sub
    except Exception as exc:
        db.rollback()
        raise HTTPException(status_code=500, detail="Failed to update subscription") from exc


# ── Pause subscription ────────────────────────────────────────────────────────

@router.put("/{sub_id}/pause", response_model=SubscriptionResponse)
def pause_subscription(
    sub_id: int,
    payload: SubscriptionPauseRequest,
    identity: tuple[int, str] = Depends(get_current_user),
    db: Session = Depends(get_db_connection),
):
    request_user_id, request_role = identity
    sub = db.query(SubscriptionModel).filter(SubscriptionModel.id == sub_id).first()
    if not sub:
        raise HTTPException(status_code=404, detail="Subscription not found")
    _authorize(request_user_id, request_role, sub.user_id)

    if payload.paused_until < date.today():
        raise HTTPException(status_code=400, detail="paused_until must be today or a future date")

    sub.paused_until = payload.paused_until
    db.commit()
    db.refresh(sub)
    return sub


# ── Resume subscription ───────────────────────────────────────────────────────

@router.put("/{sub_id}/resume", response_model=SubscriptionResponse)
def resume_subscription(
    sub_id: int,
    identity: tuple[int, str] = Depends(get_current_user),
    db: Session = Depends(get_db_connection),
):
    request_user_id, request_role = identity
    sub = db.query(SubscriptionModel).filter(SubscriptionModel.id == sub_id).first()
    if not sub:
        raise HTTPException(status_code=404, detail="Subscription not found")
    _authorize(request_user_id, request_role, sub.user_id)

    sub.paused_until = None
    db.commit()
    db.refresh(sub)
    return sub


# ── Cancel (deactivate) subscription ─────────────────────────────────────────

@router.delete("/{sub_id}", status_code=200)
def cancel_subscription(
    sub_id: int,
    identity: tuple[int, str] = Depends(get_current_user),
    db: Session = Depends(get_db_connection),
):
    request_user_id, request_role = identity
    sub = db.query(SubscriptionModel).filter(SubscriptionModel.id == sub_id).first()
    if not sub:
        raise HTTPException(status_code=404, detail="Subscription not found")
    _authorize(request_user_id, request_role, sub.user_id)

    sub.is_active = False
    db.commit()
    return {"message": "Subscription cancelled"}


# ── Admin: generate orders for a target date ─────────────────────────────────

@router.post("/generate-orders", status_code=200)
def generate_orders_for_date(
    target_date: date | None = None,
    identity: tuple[int, str] = Depends(get_current_user),
    db: Session = Depends(get_db_connection),
):
    """
    Admin-only. Generates customer_orders for all active subscriptions on target_date.
    Defaults to tomorrow if no date is supplied.
    Skips subscriptions that already have an order on that date (idempotent).
    """
    _, role = identity
    if role != "admin":
        raise HTTPException(status_code=403, detail="Admin access required")

    if target_date is None:
        target_date = date.today() + timedelta(days=1)

    active_subs = db.query(SubscriptionModel).filter(SubscriptionModel.is_active == True).all()

    created = 0
    skipped = 0
    for sub in active_subs:
        if not _should_deliver(sub, target_date):
            skipped += 1
            continue

        # Idempotency check — skip if order already exists for this sub+date
        existing = (
            db.query(CustomerOrderModel)
            .filter(
                CustomerOrderModel.user_id == sub.user_id,
                CustomerOrderModel.delivery_date == target_date,
                CustomerOrderModel.notes == f"sub:{sub.id}",
            )
            .first()
        )
        if existing:
            skipped += 1
            continue

        total = round(float(sub.quantity_liters) * get_milk_rate(db, sub.milk_type), 2)
        order = CustomerOrderModel(
            user_id=sub.user_id,
            milk_type=sub.milk_type,
            quantity_liters=sub.quantity_liters,
            delivery_date=target_date,
            delivery_slot=sub.delivery_slot,
            delivery_address=sub.delivery_address,
            notes=f"sub:{sub.id}",  # tracks which subscription generated this order
            status="placed",
            total_amount=total,
            paid_amount=0,
            payment_status="unpaid",
        )
        db.add(order)
        created += 1

    try:
        db.commit()
        # Assign order numbers for newly created orders
        new_orders = (
            db.query(CustomerOrderModel)
            .filter(
                CustomerOrderModel.delivery_date == target_date,
                CustomerOrderModel.order_no == None,
            )
            .all()
        )
        for o in new_orders:
            o.order_no = f"ORD{int(o.id):05d}"
        db.commit()
    except Exception as exc:
        db.rollback()
        raise HTTPException(status_code=500, detail="Failed to generate orders") from exc

    return {
        "target_date": str(target_date),
        "orders_created": created,
        "subscriptions_skipped": skipped,
    }
