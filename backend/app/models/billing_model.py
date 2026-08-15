from datetime import datetime
from typing import Optional

from pydantic import BaseModel, Field
from sqlalchemy import CheckConstraint, DateTime, ForeignKey, Integer, Numeric, String
from sqlalchemy.orm import Mapped, mapped_column

from app.models.user_model import Base


class MonthlyBillModel(Base):
    __tablename__ = "monthly_bills"
    __table_args__ = (
        CheckConstraint("month BETWEEN 1 AND 12", name="monthly_bills_month_valid"),
        CheckConstraint("year >= 2020", name="monthly_bills_year_valid"),
        CheckConstraint("payment_status IN ('unpaid','partial','paid')", name="monthly_bills_payment_status_valid"),
        CheckConstraint("total_amount >= 0", name="monthly_bills_total_non_negative"),
        CheckConstraint("paid_amount >= 0", name="monthly_bills_paid_non_negative"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    user_id: Mapped[int] = mapped_column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    month: Mapped[int] = mapped_column(Integer, nullable=False)
    year: Mapped[int] = mapped_column(Integer, nullable=False)
    total_orders: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    total_liters: Mapped[float] = mapped_column(Numeric(8, 2), nullable=False, default=0)
    total_amount: Mapped[float] = mapped_column(Numeric(10, 2), nullable=False, default=0)
    paid_amount: Mapped[float] = mapped_column(Numeric(10, 2), nullable=False, default=0)
    payment_status: Mapped[str] = mapped_column(String(20), nullable=False, default="unpaid")
    invoice_number: Mapped[Optional[str]] = mapped_column(String(50), nullable=True)
    generated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=datetime.utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=datetime.utcnow, onupdate=datetime.utcnow, nullable=False
    )


class MonthlyBillPayment(BaseModel):
    amount: float = Field(gt=0)
    payment_method: str = Field(min_length=2, max_length=30)


class MonthlyBillResponse(BaseModel):
    id: int
    user_id: int
    month: int
    year: int
    total_orders: int
    total_liters: float
    total_amount: float
    paid_amount: float
    payment_status: str
    invoice_number: Optional[str]
    generated_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}
