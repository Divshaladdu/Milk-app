from datetime import date, datetime
from typing import List, Optional

from pydantic import BaseModel, Field
from sqlalchemy import Boolean, CheckConstraint, Date, DateTime, ForeignKey, Integer, JSON, Numeric, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.models.user_model import Base


class SubscriptionModel(Base):
    __tablename__ = "subscriptions"
    __table_args__ = (
        CheckConstraint("quantity_liters > 0", name="subscriptions_quantity_positive"),
        CheckConstraint(
            "frequency IN ('daily', 'weekdays', 'custom')",
            name="subscriptions_frequency_valid",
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
    delivery_slot: Mapped[Optional[str]] = mapped_column(String(30), nullable=True)
    delivery_address: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    # daily | weekdays | custom
    frequency: Mapped[str] = mapped_column(String(20), nullable=False, default="daily")
    # JSON list of day names e.g. ["Mon","Tue","Wed","Thu","Fri","Sat","Sun"]
    active_days: Mapped[Optional[list]] = mapped_column(JSON, nullable=True)
    start_date: Mapped[date] = mapped_column(Date, nullable=False)
    end_date: Mapped[Optional[date]] = mapped_column(Date, nullable=True)
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    paused_until: Mapped[Optional[date]] = mapped_column(Date, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=datetime.utcnow, nullable=False
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=datetime.utcnow, onupdate=datetime.utcnow, nullable=False
    )


# --- Pydantic schemas ---

class SubscriptionCreate(BaseModel):
    milk_type: str = Field(min_length=2, max_length=50)
    quantity_liters: float = Field(gt=0)
    delivery_slot: Optional[str] = Field(default=None, max_length=30)
    delivery_address: Optional[str] = Field(default=None, max_length=500)
    frequency: str = Field(default="daily", pattern="^(daily|weekdays|custom)$")
    active_days: Optional[List[str]] = None
    start_date: date
    end_date: Optional[date] = None


class SubscriptionUpdate(BaseModel):
    milk_type: Optional[str] = Field(default=None, min_length=2, max_length=50)
    quantity_liters: Optional[float] = Field(default=None, gt=0)
    delivery_slot: Optional[str] = Field(default=None, max_length=30)
    delivery_address: Optional[str] = Field(default=None, max_length=500)
    frequency: Optional[str] = Field(default=None, pattern="^(daily|weekdays|custom)$")
    active_days: Optional[List[str]] = None
    end_date: Optional[date] = None


class SubscriptionPauseRequest(BaseModel):
    paused_until: date


class SubscriptionResponse(BaseModel):
    id: int
    user_id: int
    milk_type: str
    quantity_liters: float
    delivery_slot: Optional[str]
    delivery_address: Optional[str]
    frequency: str
    active_days: Optional[List[str]]
    start_date: date
    end_date: Optional[date]
    is_active: bool
    paused_until: Optional[date]
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}
