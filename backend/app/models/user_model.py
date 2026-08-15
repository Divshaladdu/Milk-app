from datetime import datetime
from typing import Optional

from pydantic import BaseModel, EmailStr, Field, model_validator
from sqlalchemy import Boolean, DateTime, ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, declarative_base, mapped_column

Base = declarative_base()


class UserModel(Base):
      __tablename__ = "users"

      id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
      role_name: Mapped[str] = mapped_column(String(30), nullable=False, default="customer")
      full_name: Mapped[str] = mapped_column(String(120), nullable=False)
      email: Mapped[Optional[str]] = mapped_column(String(255), unique=True, index=True, nullable=True)
      phone_number: Mapped[Optional[str]] = mapped_column(String(20), unique=True, index=True, nullable=True)
      address_line1: Mapped[str] = mapped_column(String(255), nullable=False)
      address_line2: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
      city: Mapped[str] = mapped_column(String(100), nullable=False)
      state: Mapped[str] = mapped_column(String(100), nullable=False)
      postal_code: Mapped[str] = mapped_column(String(20), nullable=False)
      country: Mapped[str] = mapped_column(String(100), nullable=False, default="India")
      password_hash: Mapped[str] = mapped_column(Text, nullable=False)
      password_wrong_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
      password_reset_required: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
      password_reset_token: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
      password_reset_sent_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
      account_locked: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
      last_login_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
      zone_id: Mapped[Optional[int]] = mapped_column(Integer, ForeignKey("delivery_zones.id", ondelete="SET NULL"), nullable=True, index=True)
      delivery_sequence: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
      created_at: Mapped[datetime] = mapped_column(
            DateTime(timezone=True), default=datetime.utcnow, nullable=False
      )
      updated_at: Mapped[datetime] = mapped_column(
            DateTime(timezone=True),
            default=datetime.utcnow,
            onupdate=datetime.utcnow,
            nullable=False,
      )


class UserCreate(BaseModel):
      full_name: str = Field(min_length=2, max_length=120)
      email: Optional[EmailStr] = None
      phone_number: Optional[str] = Field(default=None, min_length=8, max_length=20)
      password: str = Field(min_length=6, max_length=128)
      password_reset_required: bool = False

      @model_validator(mode="after")
      def validate_contact(self) -> "UserCreate":
            if not self.email and not self.phone_number:
                  raise ValueError("Either email or phone number is required")
            return self


class UserUpdate(BaseModel):
      full_name: Optional[str] = Field(default=None, min_length=2, max_length=120)
      email: Optional[EmailStr] = None
      phone_number: Optional[str] = Field(default=None, min_length=8, max_length=20)
      address_line1: Optional[str] = Field(default=None, min_length=2, max_length=255)
      address_line2: Optional[str] = Field(default=None, max_length=255)
      city: Optional[str] = Field(default=None, min_length=2, max_length=100)
      state: Optional[str] = Field(default=None, min_length=2, max_length=100)
      postal_code: Optional[str] = Field(default=None, min_length=2, max_length=20)
      country: Optional[str] = Field(default=None, min_length=2, max_length=100)

      @model_validator(mode="after")
      def validate_any_field_present(self) -> "UserUpdate":
            if not self.model_fields_set:
                  raise ValueError("At least one field is required to update")
            return self


class UserResponse(BaseModel):
      id: int
      role_name: str
      full_name: str
      email: Optional[EmailStr] = None
      phone_number: Optional[str] = None
      address_line1: str
      address_line2: Optional[str] = None
      city: str
      state: str
      postal_code: str
      country: str
      password_wrong_count: int
      password_reset_required: bool
      account_locked: bool
      created_at: datetime
      zone_id: Optional[int] = None
      delivery_sequence: int = 0
      updated_at: datetime

      model_config = {"from_attributes": True}