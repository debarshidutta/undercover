"""SQLAlchemy models for UnderCover backend."""

from __future__ import annotations

from datetime import date, datetime
from decimal import Decimal
from enum import StrEnum

from sqlalchemy import (
    JSON,
    Boolean,
    Date,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    String,
    Text,
)
from sqlalchemy import (
    Enum as SQLEnum,
)
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, relationship


class Base(DeclarativeBase):
    pass


class ClaimStatus(StrEnum):
    WAITING = "waiting"
    IN_PROGRESS = "in_progress"
    WAITING_SIGNOFF = "waiting_signoff"
    DECIDED = "decided"


class DecisionType(StrEnum):
    APPROVE = "approve"
    DECLINE = "decline"
    REFER = "refer"


class Company(Base):
    __tablename__ = "company"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    name: Mapped[str] = mapped_column(String, nullable=False)
    currency: Mapped[str] = mapped_column(String, default="USD")
    payout_approval_limit: Mapped[float] = mapped_column(Float, default=1000.0)
    claim_filing_window_days: Mapped[int] = mapped_column(Integer, default=90)
    pre_existing_look_back_days: Mapped[int] = mapped_column(Integer, default=60)
    repeat_claim_review: Mapped[dict | None] = mapped_column(
        JSON, nullable=True, default=None
    )
    meal_allowance_without_receipts: Mapped[dict | None] = mapped_column(
        JSON, nullable=True, default=None
    )
    meal_allowance_amount: Mapped[float] = mapped_column(Float, default=35.0)
    meal_allowance_per: Mapped[str] = mapped_column(
        String, default="traveler per day of covered delay"
    )
    policy_wording_version: Mapped[str | None] = mapped_column(
        String, nullable=True, default=None
    )
    claims_manual_version: Mapped[str | None] = mapped_column(
        String, nullable=True, default=None
    )

    @property
    def repeat_claim_review_claims(self) -> int:
        if self.repeat_claim_review and isinstance(self.repeat_claim_review, dict):
            return self.repeat_claim_review.get("claims", 0)
        return 0

    @property
    def repeat_claim_review_within_months(self) -> int:
        if self.repeat_claim_review and isinstance(self.repeat_claim_review, dict):
            return self.repeat_claim_review.get("within_months", 0)
        return 0


class Plan(Base):
    __tablename__ = "plans"

    plan: Mapped[str] = mapped_column(String, primary_key=True)
    name: Mapped[str] = mapped_column(String, nullable=False)
    trip_cancellation_max: Mapped[float] = mapped_column(Float, default=0.0)
    trip_delay_waiting_hours: Mapped[int] = mapped_column(Integer, default=0)
    trip_delay_max: Mapped[float] = mapped_column(Float, default=0.0)
    baggage_delay_waiting_hours: Mapped[int] = mapped_column(Integer, default=0)
    baggage_delay_max: Mapped[float] = mapped_column(Float, default=0.0)
    baggage_max: Mapped[float] = mapped_column(Float, default=0.0)
    per_item_limit: Mapped[float] = mapped_column(Float, default=0.0)
    passport_max: Mapped[float] = mapped_column(Float, default=0.0)
    emergency_medical_max: Mapped[float] = mapped_column(Float, default=0.0)
    deductible: Mapped[float] = mapped_column(Float, default=0.0)
    deductible_applies_to: Mapped[dict | None] = mapped_column(
        JSON, nullable=True, default=None
    )
    add_ons: Mapped[dict | None] = mapped_column(JSON, nullable=True, default=None)


class Policy(Base):
    __tablename__ = "policies"

    policy_id: Mapped[str] = mapped_column(String, primary_key=True)
    customer_id: Mapped[str] = mapped_column(
        String, ForeignKey("customers.customer_id"), nullable=False
    )
    plan: Mapped[str] = mapped_column(String, ForeignKey("plans.plan"), nullable=False)
    add_ons: Mapped[dict | None] = mapped_column(JSON, nullable=True, default=None)
    purchased_on: Mapped[date] = mapped_column(Date, nullable=False)
    sold_through: Mapped[str | None] = mapped_column(
        String, nullable=True, default=None
    )
    trip_destination: Mapped[str | None] = mapped_column(
        String, nullable=True, default=None
    )
    trip_departs_on: Mapped[date | None] = mapped_column(
        Date, nullable=True, default=None
    )
    trip_returns_on: Mapped[date | None] = mapped_column(
        Date, nullable=True, default=None
    )
    trip_cost: Mapped[float | None] = mapped_column(Float, nullable=True, default=None)
    travelers: Mapped[dict | None] = mapped_column(JSON, nullable=True, default=None)
    status: Mapped[str] = mapped_column(String, default="active")

    customer: Mapped[Customer] = relationship("Customer", back_populates="policies")

    @property
    def trip(self) -> dict | str | None:
        return {
            "destination": self.trip_destination,
            "departs_on": self.trip_departs_on,
            "returns_on": self.trip_returns_on,
            "cost": self.trip_cost,
        }

    @trip.setter
    def trip(self, value: dict | str | None) -> None:
        if isinstance(value, str):
            self.trip_destination = value
        elif isinstance(value, dict):
            self.trip_destination = value.get("destination")
            self.trip_departs_on = value.get("departs_on")
            self.trip_returns_on = value.get("returns_on")
            self.trip_cost = value.get("cost")


class Customer(Base):
    __tablename__ = "customers"

    customer_id: Mapped[str] = mapped_column(String, primary_key=True)
    name: Mapped[str] = mapped_column(String, nullable=False)
    email: Mapped[str | None] = mapped_column(String, nullable=True, default=None)
    phone: Mapped[str | None] = mapped_column(String, nullable=True, default=None)
    date_of_birth: Mapped[date | None] = mapped_column(
        Date, nullable=True, default=None
    )
    address_street: Mapped[str | None] = mapped_column(
        String, nullable=True, default=None
    )
    address_city: Mapped[str | None] = mapped_column(
        String, nullable=True, default=None
    )
    address_state: Mapped[str | None] = mapped_column(
        String, nullable=True, default=None
    )
    address_zip: Mapped[str | None] = mapped_column(String, nullable=True, default=None)
    customer_since: Mapped[date | None] = mapped_column(
        Date, nullable=True, default=None
    )
    previous_claims: Mapped[dict | None] = mapped_column(
        JSON, nullable=True, default=None
    )

    policies: Mapped[list[Policy]] = relationship("Policy", back_populates="customer")
    claims: Mapped[list[Claim]] = relationship("Claim", back_populates="customer")

    @property
    def address(self) -> dict | str | None:
        return {
            "street": self.address_street,
            "city": self.address_city,
            "state": self.address_state,
            "zip": self.address_zip,
        }

    @address.setter
    def address(self, value: dict | str | None) -> None:
        if isinstance(value, str):
            self.address_street = value
        elif isinstance(value, dict):
            self.address_street = value.get("street")
            self.address_city = value.get("city")
            self.address_state = value.get("state")
            self.address_zip = value.get("zip")


class Handler(Base):
    __tablename__ = "handlers"

    handler_id: Mapped[str] = mapped_column(String, primary_key=True)
    name: Mapped[str] = mapped_column(String, nullable=False)
    role: Mapped[str | None] = mapped_column(String, nullable=True, default=None)
    email: Mapped[str | None] = mapped_column(String, nullable=True, default=None)
    can_approve_over_limit: Mapped[bool] = mapped_column(Boolean, default=True)


class Claim(Base):
    __tablename__ = "claims"

    claim_id: Mapped[str] = mapped_column(String, primary_key=True)
    policy_id: Mapped[str] = mapped_column(
        String, ForeignKey("policies.policy_id"), nullable=False
    )
    customer_id: Mapped[str] = mapped_column(
        String, ForeignKey("customers.customer_id"), nullable=False
    )
    claim_type: Mapped[str] = mapped_column(String, nullable=False)
    submitted_on: Mapped[date] = mapped_column(Date, nullable=False)
    incident_date: Mapped[date | None] = mapped_column(
        Date, nullable=True, default=None
    )
    incident_location: Mapped[str | None] = mapped_column(
        String, nullable=True, default=None
    )
    summary: Mapped[str | None] = mapped_column(String, nullable=True, default=None)
    story: Mapped[str | None] = mapped_column(Text, nullable=True, default=None)
    items: Mapped[dict | None] = mapped_column(JSON, nullable=True, default=None)
    amount_claimed: Mapped[float] = mapped_column(Float, default=0.0)
    documents: Mapped[dict | None] = mapped_column(JSON, nullable=True, default=None)
    status: Mapped[ClaimStatus] = mapped_column(
        SQLEnum(ClaimStatus), default=ClaimStatus.WAITING, nullable=False
    )

    policy: Mapped[Policy] = relationship("Policy")
    customer: Mapped[Customer] = relationship("Customer", back_populates="claims")
    decision: Mapped[ClaimDecision | None] = relationship(
        "ClaimDecision", back_populates="claim", uselist=False
    )
    activities: Mapped[list[ClaimActivity]] = relationship(
        "ClaimActivity",
        back_populates="claim",
        order_by="ClaimActivity.created_at",
    )


class ClaimDecision(Base):
    __tablename__ = "claim_decisions"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    claim_id: Mapped[str] = mapped_column(
        String, ForeignKey("claims.claim_id"), nullable=False, unique=True
    )
    decision: Mapped[DecisionType] = mapped_column(
        SQLEnum(DecisionType), nullable=False
    )
    payout: Mapped[Decimal] = mapped_column(Float, default=Decimal("0.0"))
    explanation: Mapped[str | None] = mapped_column(Text, nullable=True, default=None)
    policy_section: Mapped[str | None] = mapped_column(
        String, nullable=True, default=None
    )
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)

    claim: Mapped[Claim] = relationship("Claim", back_populates="decision")


class ClaimActivity(Base):
    __tablename__ = "claim_activities"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    claim_id: Mapped[str] = mapped_column(
        String, ForeignKey("claims.claim_id"), nullable=False
    )
    step: Mapped[str] = mapped_column(String, nullable=False)
    details: Mapped[str | None] = mapped_column(Text, nullable=True, default=None)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)

    claim: Mapped[Claim] = relationship("Claim", back_populates="activities")
