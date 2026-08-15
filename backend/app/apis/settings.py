from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.config.db import get_db_connection
from app.models.milk_rate_model import MilkRateModel, MilkRateResponse, MilkRateUpdate
from app.utils.jwt import get_current_user

router = APIRouter(prefix="/settings", tags=["settings"])

DEFAULT_RATE = 60.0
DEFAULT_MILK_TYPES = ["Cow Milk", "Buffalo Milk", "Low Fat Milk", "Toned Milk"]
SEEDED_RATES = {
    "Cow Milk": 60.0,
    "Buffalo Milk": 80.0,
    "Low Fat Milk": 50.0,
    "Toned Milk": 45.0,
}


def get_rate_for_milk_type(db: Session, milk_type: str) -> float:
    """Return the configured rate for a milk type, falling back to default."""
    row = db.query(MilkRateModel).filter(MilkRateModel.milk_type == milk_type).first()
    if row:
        return float(row.rate_per_liter)
    return SEEDED_RATES.get(milk_type, DEFAULT_RATE)


# ── Public: list all rates ────────────────────────────────────────────────────

@router.get("/milk-rates", response_model=list[MilkRateResponse])
def list_milk_rates(db: Session = Depends(get_db_connection)):
    rates = db.query(MilkRateModel).order_by(MilkRateModel.milk_type).all()
    if not rates:
        # seed defaults if table is empty
        for milk_type, rate in SEEDED_RATES.items():
            db.add(MilkRateModel(milk_type=milk_type, rate_per_liter=rate))
        db.commit()
        rates = db.query(MilkRateModel).order_by(MilkRateModel.milk_type).all()
    return rates


# ── Admin: update a single milk type rate ────────────────────────────────────

@router.put("/milk-rates/{milk_type}", response_model=MilkRateResponse)
def update_milk_rate(
    milk_type: str,
    payload: MilkRateUpdate,
    identity: tuple[int, str] = Depends(get_current_user),
    db: Session = Depends(get_db_connection),
):
    if identity[1] != "admin":
        raise HTTPException(status_code=403, detail="Admin access required")

    row = db.query(MilkRateModel).filter(MilkRateModel.milk_type == milk_type).first()
    if row:
        row.rate_per_liter = payload.rate_per_liter
        row.updated_at = datetime.utcnow()
    else:
        row = MilkRateModel(milk_type=milk_type, rate_per_liter=payload.rate_per_liter)
        db.add(row)
    try:
        db.commit()
        db.refresh(row)
        return row
    except Exception as exc:
        db.rollback()
        raise HTTPException(status_code=500, detail="Failed to update rate") from exc
