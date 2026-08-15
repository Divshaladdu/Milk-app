from datetime import datetime
from typing import Optional

from pydantic import BaseModel, Field
from sqlalchemy import DateTime, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.models.user_model import Base


class DeliveryZoneModel(Base):
    __tablename__ = "delivery_zones"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    zone_name: Mapped[str] = mapped_column(String(100), nullable=False, unique=True)
    description: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    sort_order: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=datetime.utcnow, nullable=False)


class ZoneCreate(BaseModel):
    zone_name: str = Field(min_length=2, max_length=100)
    description: Optional[str] = None
    sort_order: int = 0


class ZoneUpdate(BaseModel):
    zone_name: Optional[str] = Field(default=None, min_length=2, max_length=100)
    description: Optional[str] = None
    sort_order: Optional[int] = None


class ZoneResponse(BaseModel):
    id: int
    zone_name: str
    description: Optional[str]
    sort_order: int
    created_at: datetime

    model_config = {"from_attributes": True}


class UserZoneAssign(BaseModel):
    zone_id: Optional[int] = None
    delivery_sequence: int = 0
