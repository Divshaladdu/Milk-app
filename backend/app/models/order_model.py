from datetime import date, datetime
from typing import Optional

from pydantic import BaseModel, Field
from sqlalchemy import CheckConstraint, Date, DateTime, ForeignKey, Integer, JSON, Numeric, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.models.user_model import Base


class CustomerOrderModel(Base):
    __tablename__ = "customer_orders"
    __table_args__ = (
        CheckConstraint("quantity_liters > 0", name="customer_orders_quantity_positive"),
        CheckConstraint(
            "status IN ('placed', 'confirmed', 'delivered', 'cancelled')",
            name="customer_orders_status_valid",
        ),
        CheckConstraint("total_amount >= 0", name="customer_orders_total_amount_non_negative"),
        CheckConstraint("paid_amount >= 0", name="customer_orders_paid_amount_non_negative"),
        CheckConstraint(
            "payment_status IN ('unpaid', 'partial', 'paid')",
            name="customer_orders_payment_status_valid",
        ),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    user_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    milk_type: Mapped[str] = mapped_column(String(50), nullable=False)
    quantity_liters: Mapped[float] = mapped_column(Numeric(6, 2), nullable=False)
    delivery_date: Mapped[date] = mapped_column(Date, nullable=False)
    delivery_slot: Mapped[Optional[str]] = mapped_column(String(30), nullable=True)
    delivery_address: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    notes: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    status: Mapped[str] = mapped_column(String(20), nullable=False, default="placed")
    total_amount: Mapped[float] = mapped_column(Numeric(10, 2), nullable=False, default=0)
    paid_amount: Mapped[float] = mapped_column(Numeric(10, 2), nullable=False, default=0)
    payment_status: Mapped[str] = mapped_column(String(20), nullable=False, default="unpaid")
    payment_method: Mapped[Optional[str]] = mapped_column(String(30), nullable=True)
    order_no: Mapped[Optional[str]] = mapped_column(String(20), nullable=True, index=True)
    invoice_number: Mapped[Optional[str]] = mapped_column(String(50), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=datetime.utcnow, nullable=False
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=datetime.utcnow, onupdate=datetime.utcnow, nullable=False
    )


class PaymentModel(Base):
    __tablename__ = "payments"
    __table_args__ = (
        CheckConstraint("amount > 0", name="payments_amount_positive"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    order_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("customer_orders.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    user_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    provider: Mapped[str] = mapped_column(String(30), nullable=False, default="razorpay")
    provider_order_id: Mapped[Optional[str]] = mapped_column(String(100), nullable=True)
    provider_payment_id: Mapped[Optional[str]] = mapped_column(String(100), nullable=True, index=True)
    provider_signature: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    amount: Mapped[float] = mapped_column(Numeric(10, 2), nullable=False)
    currency: Mapped[str] = mapped_column(String(10), nullable=False, default="INR")
    status: Mapped[str] = mapped_column(String(30), nullable=False, default="created", index=True)
    payment_method: Mapped[Optional[str]] = mapped_column(String(30), nullable=True)
    event_type: Mapped[Optional[str]] = mapped_column(String(50), nullable=True)
    raw_payload: Mapped[Optional[dict]] = mapped_column(JSON, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=datetime.utcnow, nullable=False
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=datetime.utcnow, onupdate=datetime.utcnow, nullable=False
    )


class CustomerOrderCreate(BaseModel):
    user_id: int = Field(gt=0)
    milk_type: str = Field(min_length=2, max_length=50)
    quantity_liters: float = Field(gt=0)
    delivery_date: date
    delivery_slot: Optional[str] = Field(default=None, max_length=30)
    delivery_address: Optional[str] = Field(default=None, max_length=500)
    notes: Optional[str] = Field(default=None, max_length=500)


class CustomerOrderUpdate(BaseModel):
    milk_type: Optional[str] = Field(default=None, min_length=2, max_length=50)
    quantity_liters: Optional[float] = Field(default=None, gt=0)
    delivery_date: Optional[date] = None
    delivery_slot: Optional[str] = Field(default=None, max_length=30)
    delivery_address: Optional[str] = Field(default=None, max_length=500)
    notes: Optional[str] = Field(default=None, max_length=500)
    status: Optional[str] = Field(default=None, pattern="^(placed|confirmed|delivered|cancelled)$")


class CustomerOrderPaymentRequest(BaseModel):
    amount: float = Field(gt=0)
    payment_method: str = Field(min_length=2, max_length=30)


class RazorpayCreateOrderRequest(BaseModel):
    amount: Optional[float] = Field(default=None, gt=0)


class RazorpayCreateOrderResponse(BaseModel):
    key_id: str
    order_id: int
    razorpay_order_id: str
    amount: float
    currency: str


class RazorpayVerifyPaymentRequest(BaseModel):
    razorpay_order_id: str = Field(min_length=1, max_length=100)
    razorpay_payment_id: str = Field(min_length=1, max_length=100)
    razorpay_signature: str = Field(min_length=1, max_length=256)
    amount: float = Field(gt=0)


class CustomerOrderInvoiceResponse(BaseModel):
    order_id: int
    order_no: Optional[str] = None
    invoice_number: str
    user_id: int
    milk_type: str
    quantity_liters: float
    delivery_date: date
    total_amount: float
    paid_amount: float
    balance_amount: float
    payment_status: str
    payment_method: Optional[str] = None
    status: str
    created_at: datetime


class CustomerOrderResponse(BaseModel):
    id: int
    order_no: Optional[str] = None
    user_id: int
    milk_type: str
    quantity_liters: float
    delivery_date: date
    delivery_slot: Optional[str] = None
    delivery_address: Optional[str] = None
    notes: Optional[str] = None
    status: str
    total_amount: float
    paid_amount: float
    payment_status: str
    payment_method: Optional[str] = None
    invoice_number: Optional[str] = None
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}
