from sqlalchemy.orm import Session

from app.models.order_model import CustomerOrderCreate, CustomerOrderModel
from app.models.milk_rate_model import MilkRateModel
from app.models.user_model import UserModel

DEFAULT_MILK_RATE = 60.0


def get_milk_rate(db: Session, milk_type: str) -> float:
    row = db.query(MilkRateModel).filter(MilkRateModel.milk_type == milk_type).first()
    return float(row.rate_per_liter) if row else DEFAULT_MILK_RATE


def create_order_record(db: Session, payload: CustomerOrderCreate) -> CustomerOrderModel:
    user = db.query(UserModel).filter(UserModel.id == payload.user_id).first()
    if not user:
        raise ValueError("User not found")

    order = CustomerOrderModel(
        user_id=payload.user_id,
        milk_type=payload.milk_type.strip(),
        quantity_liters=payload.quantity_liters,
        delivery_date=payload.delivery_date,
        delivery_slot=payload.delivery_slot.strip() if payload.delivery_slot else None,
        delivery_address=payload.delivery_address.strip() if payload.delivery_address else None,
        notes=payload.notes.strip() if payload.notes else None,
        status="placed",
        total_amount=round(payload.quantity_liters * get_milk_rate(db, payload.milk_type.strip()), 2),
        paid_amount=0,
        payment_status="unpaid",
    )

    db.add(order)
    db.commit()
    db.refresh(order)

    if not order.order_no:
        order.order_no = f"ORD{int(order.id):05d}"
        db.commit()
        db.refresh(order)

    return order