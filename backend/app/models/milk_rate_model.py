from datetime import datetime
from typing import Optional

from pydantic import BaseModel, Field
from sqlalchemy import CheckConstraint, DateTime, Numeric, String
from sqlalchemy.orm import Mapped, mapped_column

from app.models.user_model import Base


class MilkRateModel(Base):
    __tablename__ = "milk_rates"
    __table_args__ = (
        CheckConstraint("rate_per_liter > 0", name="milk_rates_rate_positive"),
    )

    milk_type: Mapped[str] = mapped_column(String(50), primary_key=True)
    rate_per_liter: Mapped[float] = mapped_column(Numeric(8, 2), nullable=False, default=1.00)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=datetime.utcnow, onupdate=datetime.utcnow, nullable=False
    )


class MilkRateUpdate(BaseModel):
    rate_per_liter: float = Field(gt=0)


class MilkRateResponse(BaseModel):
    milk_type: str
    rate_per_liter: float
    updated_at: datetime

    model_config = {"from_attributes": True}
