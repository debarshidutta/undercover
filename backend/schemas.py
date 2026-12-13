"""Pydantic schemas for UnderCover API."""

from datetime import date, datetime
from decimal import Decimal
from enum import StrEnum
from typing import Any

from pydantic import BaseModel, ConfigDict, field_validator, Field, model_validator


class CompanyRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    name: str
    currency: str
    payout_approval_limit: Decimal
    claim_filing_window_days: int
    pre_existing_look_back_days: int
    repeat_claim_review_claims: int
    repeat_claim_review_within_months: int
    meal_allowance_amount: Decimal
    meal_allowance_per: str
    policy_wording_version: str | None = None
    claims_manual_version: str | None = None


class PlanRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    @field_validator(
        "deductible_applies_to", "add_ons", mode="before", check_fields=False
    )
    @classmethod
    def _none_to_empty_list(cls, v: object) -> object:
        return [] if v is None else v

    plan: str
    name: str
    trip_cancellation_max: Decimal
    trip_delay_waiting_hours: int
    trip_delay_max: Decimal
    baggage_delay_waiting_hours: int
    baggage_delay_max: Decimal
    baggage_max: Decimal
    per_item_limit: Decimal
    passport_max: Decimal
    emergency_medical_max: Decimal
    deductible: Decimal
    deductible_applies_to: list[str]
    add_ons: list[dict[str, Any]]


class PolicyTrip(BaseModel):
    destination: str | None = None
    departs_on: date | None = None
    returns_on: date | None = None
    trip_cost: Decimal | None = None


class PolicyRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    policy_id: str
    customer_id: str
    plan: str
    add_ons: list[str]
    purchased_on: date
    sold_through: str | None = None
    trip: PolicyTrip
    travelers: list[str]
    status: str

    @model_validator(mode="before")
    @classmethod
    def validate_policy(cls, data: Any) -> Any:
        if not isinstance(data, dict):
            d = {}
            for key in [
                "policy_id",
                "customer_id",
                "plan",
                "add_ons",
                "purchased_on",
                "sold_through",
                "travelers",
                "status",
            ]:
                if hasattr(data, key):
                    d[key] = getattr(data, key)

            trip = getattr(data, "trip", None)
            if isinstance(trip, str):
                d["trip"] = {"destination": trip}
            elif isinstance(trip, dict) or trip is not None:
                d["trip"] = trip
            else:
                d["trip"] = {
                    "destination": getattr(data, "trip_destination", None),
                    "departs_on": getattr(data, "trip_departs_on", None),
                    "returns_on": getattr(data, "trip_returns_on", None),
                    "trip_cost": getattr(data, "trip_cost", None),
                }
            return d
        else:
            trip = data.get("trip")
            if isinstance(trip, str):
                data["trip"] = {"destination": trip}
            elif trip is None:
                data["trip"] = {
                    "destination": data.get("trip_destination"),
                    "departs_on": data.get("trip_departs_on"),
                    "returns_on": data.get("trip_returns_on"),
                    "trip_cost": data.get("trip_cost"),
                }
            return data


class CustomerAddress(BaseModel):
    street: str | None = None
    city: str | None = None
    state: str | None = None
    zip: str | None = None


class PreviousClaim(BaseModel):
    claim_id: str
    filed_on: date
    incident_date: date
    claim_type: str
    summary: str
    outcome: str
    amount_paid: Decimal


class CustomerRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    customer_id: str
    name: str
    email: str | None = None
    phone: str | None = None
    date_of_birth: date | None = None
    address: CustomerAddress
    customer_since: date | None = None
    previous_claims: list[PreviousClaim]

    @model_validator(mode="before")
    @classmethod
    def validate_customer(cls, data: Any) -> Any:
        if not isinstance(data, dict):
            d = {}
            for key in [
                "customer_id",
                "name",
                "email",
                "phone",
                "date_of_birth",
                "customer_since",
                "previous_claims",
            ]:
                if hasattr(data, key):
                    d[key] = getattr(data, key)

            addr = getattr(data, "address", None)
            if isinstance(addr, str):
                d["address"] = {"street": addr}
            elif isinstance(addr, dict) or addr is not None:
                d["address"] = addr
            else:
                d["address"] = {
                    "street": getattr(data, "address_street", None),
                    "city": getattr(data, "address_city", None),
                    "state": getattr(data, "address_state", None),
                    "zip": getattr(data, "address_zip", None),
                }
            return d
        else:
            addr = data.get("address")
            if isinstance(addr, str):
                data["address"] = {"street": addr}
            elif addr is None:
                data["address"] = {
                    "street": data.get("address_street"),
                    "city": data.get("address_city"),
                    "state": data.get("address_state"),
                    "zip": data.get("address_zip"),
                }
            return data


class HandlerRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    handler_id: str
    name: str
    role: str | None = None
    email: str | None = None
    can_approve_over_limit: bool


class ClaimItem(BaseModel):
    description: str
    category: str
    amount: Decimal


class ClaimDocument(BaseModel):
    name: str
    type: str
    content: str


class ClaimSummary(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    claim_id: str
    customer_id: str
    status: str
    submitted_on: date
    summary: str
    decision_outcome: str | None = None


class ClaimRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    claim_id: str
    policy_id: str
    customer_id: str
    claim_type: str
    submitted_on: date
    incident_date: date | None = None
    incident_location: str | None = None
    summary: str | None = None
    story: str | None = None
    items: list[ClaimItem]
    amount_claimed: Decimal
    documents: list[ClaimDocument]
    status: str


class DecisionType(StrEnum):
    APPROVE = "approve"
    DECLINE = "decline"
    REFER = "refer"


class DecisionCreate(BaseModel):
    decision: DecisionType
    payout: Decimal = Field(ge=0)
    explanation: str
    policy_section: str


class DecisionRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    claim_id: str
    decision: str
    payout: Decimal
    explanation: str
    policy_section: str
    created_at: datetime


class PayoutCreate(BaseModel):
    handler_id: str
    approved: bool


class ClaimActivityRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    claim_id: str
    step: str
    details: str | None = None
    created_at: datetime


class ActivityCreate(BaseModel):
    step: str
    details: str | None = None


class AgentRunRequest(BaseModel):
    claim_id: str
    thread_id: str


class AgentRunResponse(BaseModel):
    claim_id: str
    thread_id: str
    decision: str
    payout: Decimal
    explanation: str
    policy_section: str


class AgentInstructionsResponse(BaseModel):
    instructions: str
