"""Tests for backend models."""

from datetime import date

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from backend.models import (
    Base,
    Claim,
    ClaimActivity,
    ClaimDecision,
    ClaimStatus,
    Company,
    Customer,
    DecisionType,
    Handler,
    Plan,
    Policy,
)


@pytest.fixture
def db_session():
    engine = create_engine(
        "sqlite:///:memory:", connect_args={"check_same_thread": False}
    )
    Base.metadata.create_all(bind=engine)
    session = Session(bind=engine)
    yield session
    session.close()


def test_company_model(db_session: Session):
    company = Company(
        name="UnderCover Travel Insurance",
        currency="USD",
        payout_approval_limit=1000.0,
    )
    db_session.add(company)
    db_session.commit()

    retrieved = db_session.query(Company).first()
    assert retrieved is not None
    assert retrieved.name == "UnderCover Travel Insurance"
    assert retrieved.currency == "USD"
    assert retrieved.payout_approval_limit == 1000.0


def test_plan_model(db_session: Session):
    plan = Plan(
        plan="premium",
        name="UnderCover Premium",
        trip_cancellation_max=5000.0,
        trip_delay_waiting_hours=6,
        trip_delay_max=800.0,
        baggage_delay_waiting_hours=12,
        baggage_delay_max=300.0,
        baggage_max=1500.0,
        per_item_limit=300.0,
        passport_max=250.0,
        emergency_medical_max=100000.0,
        deductible=50.0,
        deductible_applies_to=["baggage", "emergency_medical"],
        add_ons=[],
    )
    db_session.add(plan)
    db_session.commit()

    retrieved = db_session.query(Plan).filter(Plan.plan == "premium").first()
    assert retrieved is not None
    assert retrieved.name == "UnderCover Premium"
    assert retrieved.trip_cancellation_max == 5000.0


def test_policy_model(db_session: Session):
    plan = Plan(plan="economy", name="UnderCover Economy")
    db_session.add(plan)

    customer = Customer(customer_id="CUS-001", name="Test Customer")
    db_session.add(customer)

    policy = Policy(
        policy_id="POL-001",
        customer_id="CUS-001",
        plan="economy",
        add_ons=[],
        purchased_on=date(2026, 1, 1),
        trip_destination="Paris, France",
        trip_departs_on=date(2026, 6, 1),
        trip_returns_on=date(2026, 6, 10),
        trip_cost=2000.0,
        travelers=["Test Customer"],
        status="active",
    )
    db_session.add(policy)
    db_session.commit()

    retrieved = db_session.query(Policy).filter(Policy.policy_id == "POL-001").first()
    assert retrieved is not None
    assert retrieved.policy_id == "POL-001"
    assert retrieved.customer_id == "CUS-001"
    assert retrieved.plan == "economy"


def test_customer_model(db_session: Session):
    customer = Customer(
        customer_id="CUS-001",
        name="Test Customer",
        email="test@example.com",
        phone="+1 555 0100",
        date_of_birth=date(1990, 1, 1),
        address_street="123 Main St",
        address_city="Test City",
        address_state="TS",
        address_zip="12345",
        customer_since=date(2025, 1, 1),
        previous_claims=[],
    )
    db_session.add(customer)
    db_session.commit()

    retrieved = (
        db_session.query(Customer).filter(Customer.customer_id == "CUS-001").first()
    )
    assert retrieved is not None
    assert retrieved.name == "Test Customer"
    assert retrieved.email == "test@example.com"


def test_handler_model(db_session: Session):
    handler = Handler(
        handler_id="HND-01",
        name="Test Handler",
        role="Claims Handler",
        email="handler@example.com",
        can_approve_over_limit=True,
    )
    db_session.add(handler)
    db_session.commit()

    retrieved = db_session.query(Handler).filter(Handler.handler_id == "HND-01").first()
    assert retrieved is not None
    assert retrieved.name == "Test Handler"
    assert retrieved.can_approve_over_limit is True


def test_claim_model(db_session: Session):
    plan = Plan(plan="economy", name="UnderCover Economy")
    db_session.add(plan)

    customer = Customer(customer_id="CUS-001", name="Test Customer")
    db_session.add(customer)

    policy = Policy(
        policy_id="POL-001",
        customer_id="CUS-001",
        plan="economy",
        add_ons=[],
        purchased_on=date(2026, 1, 1),
    )
    db_session.add(policy)

    claim = Claim(
        claim_id="CLM-001",
        policy_id="POL-001",
        customer_id="CUS-001",
        claim_type="baggage",
        submitted_on=date(2026, 6, 1),
        incident_date=date(2026, 5, 30),
        incident_location="Paris, France",
        summary="Lost luggage",
        story="My luggage was lost on the flight.",
        items=[{"description": "Suitcase", "category": "luggage", "amount": 200.0}],
        amount_claimed=200.0,
        documents=[],
        status=ClaimStatus.WAITING,
    )
    db_session.add(claim)
    db_session.commit()

    retrieved = db_session.query(Claim).filter(Claim.claim_id == "CLM-001").first()
    assert retrieved is not None
    assert retrieved.claim_id == "CLM-001"
    assert retrieved.status == ClaimStatus.WAITING


def test_claim_decision_model(db_session: Session):
    plan = Plan(plan="economy", name="UnderCover Economy")
    db_session.add(plan)

    customer = Customer(customer_id="CUS-001", name="Test Customer")
    db_session.add(customer)

    policy = Policy(
        policy_id="POL-001",
        customer_id="CUS-001",
        plan="economy",
        add_ons=[],
        purchased_on=date(2026, 1, 1),
    )
    db_session.add(policy)

    claim = Claim(
        claim_id="CLM-001",
        policy_id="POL-001",
        customer_id="CUS-001",
        claim_type="baggage",
        submitted_on=date(2026, 6, 1),
        status=ClaimStatus.IN_PROGRESS,
    )
    db_session.add(claim)

    decision = ClaimDecision(
        claim_id="CLM-001",
        decision=DecisionType.APPROVE,
        payout=200.0,
        explanation="Approved per policy section 4.2",
        policy_section="Section 4.2",
    )
    db_session.add(decision)
    db_session.commit()

    retrieved = (
        db_session.query(ClaimDecision)
        .filter(ClaimDecision.claim_id == "CLM-001")
        .first()
    )
    assert retrieved is not None
    assert retrieved.decision == DecisionType.APPROVE
    assert retrieved.payout == 200.0


def test_claim_activity_model(db_session: Session):
    plan = Plan(plan="economy", name="UnderCover Economy")
    db_session.add(plan)

    customer = Customer(customer_id="CUS-001", name="Test Customer")
    db_session.add(customer)

    policy = Policy(
        policy_id="POL-001",
        customer_id="CUS-001",
        plan="economy",
        add_ons=[],
        purchased_on=date(2026, 1, 1),
    )
    db_session.add(policy)

    claim = Claim(
        claim_id="CLM-001",
        policy_id="POL-001",
        customer_id="CUS-001",
        claim_type="baggage",
        submitted_on=date(2026, 6, 1),
    )
    db_session.add(claim)

    activity = ClaimActivity(
        claim_id="CLM-001",
        step="Fetched policy",
        details="Retrieved policy POL-001 for customer CUS-001",
    )
    db_session.add(activity)
    db_session.commit()

    retrieved = (
        db_session.query(ClaimActivity)
        .filter(ClaimActivity.claim_id == "CLM-001")
        .first()
    )
    assert retrieved is not None
    assert retrieved.step == "Fetched policy"
    assert retrieved.details is not None
    assert "POL-001" in retrieved.details
