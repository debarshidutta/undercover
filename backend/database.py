"""Database engine, session, and initialization for UnderCover backend."""

import json
import os
from collections.abc import Iterator
from datetime import datetime
from pathlib import Path

from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker

from backend.models import (
    Base,
    Claim,
    ClaimStatus,
    Company,
    Customer,
    Handler,
    Plan,
    Policy,
)

DATABASE_URL = os.getenv("DATABASE_URL", "sqlite:///./undercover.db")

engine = create_engine(DATABASE_URL, connect_args={"check_same_thread": False})
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)


def get_db() -> Iterator[Session]:
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def _load_company(db: Session, data_dir: Path) -> None:
    with open(data_dir / "company.json") as f:
        company_data = json.load(f)
    company_data["repeat_claim_review"] = company_data.get("repeat_claim_review", {})
    db.add(Company(**company_data))


def _load_plans(db: Session, data_dir: Path) -> None:
    with open(data_dir / "plans.json") as f:
        plans_data = json.load(f)
    deductible_applies_to = plans_data.get("deductible_applies_to", [])
    add_ons = plans_data.get("add_ons", [])
    for plan_data in plans_data["plans"]:
        plan_data["deductible_applies_to"] = deductible_applies_to
        plan_data["add_ons"] = add_ons
        db.add(Plan(**plan_data))


def _load_handlers(db: Session, data_dir: Path) -> None:
    with open(data_dir / "handlers.json") as f:
        handlers_data = json.load(f)
    for handler_data in handlers_data:
        db.add(Handler(**handler_data))


def _load_customers(db: Session, data_dir: Path) -> None:
    with open(data_dir / "customers.json") as f:
        customers_data = json.load(f)
    for cust_data in customers_data:
        cust_data["previous_claims"] = cust_data.pop("previous_claims", [])
        if cust_data.get("date_of_birth"):
            cust_data["date_of_birth"] = datetime.strptime(
                cust_data["date_of_birth"], "%Y-%m-%d"
            ).date()
        if cust_data.get("customer_since"):
            cust_data["customer_since"] = datetime.strptime(
                cust_data["customer_since"], "%Y-%m-%d"
            ).date()
        if cust_data.get("address"):
            addr = cust_data.pop("address")
            cust_data["address_street"] = addr.get("street")
            cust_data["address_city"] = addr.get("city")
            cust_data["address_state"] = addr.get("state")
            cust_data["address_zip"] = addr.get("zip")
        db.add(Customer(**cust_data))


def _load_policies(db: Session, data_dir: Path) -> None:
    with open(data_dir / "policies.json") as f:
        policies_data = json.load(f)
    for pol_data in policies_data:
        trip = pol_data.pop("trip", {})
        pol_data["trip_destination"] = trip.get("destination")
        if trip.get("departs_on"):
            pol_data["trip_departs_on"] = datetime.strptime(
                trip["departs_on"], "%Y-%m-%d"
            ).date()
        if trip.get("returns_on"):
            pol_data["trip_returns_on"] = datetime.strptime(
                trip["returns_on"], "%Y-%m-%d"
            ).date()
        pol_data["trip_cost"] = trip.get("trip_cost")
        if pol_data.get("purchased_on"):
            pol_data["purchased_on"] = datetime.strptime(
                pol_data["purchased_on"], "%Y-%m-%d"
            ).date()
        db.add(Policy(**pol_data))


def _load_claims(db: Session, data_dir: Path) -> None:
    with open(data_dir / "claims.json") as f:
        claims_data = json.load(f)
    for claim_data in claims_data:
        if claim_data.get("submitted_on"):
            claim_data["submitted_on"] = datetime.strptime(
                claim_data["submitted_on"], "%Y-%m-%d"
            ).date()
        if claim_data.get("incident_date"):
            claim_data["incident_date"] = datetime.strptime(
                claim_data["incident_date"], "%Y-%m-%d"
            ).date()
        claim_data["status"] = ClaimStatus.WAITING
        db.add(Claim(**claim_data))


def init_db() -> None:
    """Create tables and load seed data from data/."""
    Base.metadata.create_all(bind=engine)

    db = SessionLocal()
    try:
        if db.query(Company).first():
            return

        data_dir = Path(__file__).parent.parent / "data"

        _load_company(db, data_dir)
        _load_plans(db, data_dir)
        _load_handlers(db, data_dir)
        _load_customers(db, data_dir)
        _load_policies(db, data_dir)
        _load_claims(db, data_dir)

        db.commit()
    finally:
        db.close()
