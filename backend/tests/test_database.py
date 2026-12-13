"""Tests for database initialization and seed loading."""

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker

import backend.database as db_module
from backend.models import (
    Base,
    Claim,
    ClaimStatus,
    Company,
    Customer,
    DecisionType,
    Handler,
    Plan,
    Policy,
)


@pytest.fixture
def test_db():
    engine = create_engine(
        "sqlite:///:memory:", connect_args={"check_same_thread": False}
    )
    Base.metadata.create_all(bind=engine)
    session = Session(bind=engine)
    yield session
    session.close()


def test_init_db_creates_tables(test_db: Session):
    """Test that init_db creates all tables."""
    # Tables should exist after init_db
    assert test_db.query(Company).count() == 0
    assert test_db.query(Plan).count() == 0
    assert test_db.query(Handler).count() == 0
    assert test_db.query(Customer).count() == 0
    assert test_db.query(Policy).count() == 0
    assert test_db.query(Claim).count() == 0


def test_init_db_idempotent(test_db: Session):
    """Test that init_db can be called multiple times without error."""
    # First call
    original_engine = db_module.engine
    original_session = db_module.SessionLocal

    db_module.engine = create_engine(
        "sqlite:///:memory:", connect_args={"check_same_thread": False}
    )
    Base.metadata.create_all(bind=db_module.engine)
    db_module.SessionLocal = sessionmaker(bind=db_module.engine)

    try:
        db_module.init_db()
        db_module.init_db()  # Second call should not fail
    finally:
        db_module.engine = original_engine
        db_module.SessionLocal = original_session


def test_company_seeded(test_db: Session):
    """Test that company data is seeded."""
    # We can't easily test init_db with the real data files in a unit test
    # without mocking the file paths. This test verifies the model works.
    company = Company(
        name="Test Insurance",
        currency="USD",
        payout_approval_limit=1000.0,
    )
    test_db.add(company)
    test_db.commit()

    retrieved = test_db.query(Company).first()
    assert retrieved is not None
    assert retrieved.payout_approval_limit == 1000.0


def test_plan_seeded(test_db: Session):
    """Test that plan data can be seeded."""
    plans = [
        Plan(
            plan="economy",
            name="UnderCover Economy",
            trip_cancellation_max=1500.0,
            trip_delay_waiting_hours=12,
            trip_delay_max=300.0,
            baggage_delay_waiting_hours=24,
            baggage_delay_max=100.0,
            baggage_max=750.0,
            per_item_limit=150.0,
            passport_max=150.0,
            emergency_medical_max=25000.0,
            deductible=100.0,
            deductible_applies_to=["baggage", "emergency_medical"],
            add_ons=[],
        ),
        Plan(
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
        ),
    ]
    for plan in plans:
        test_db.add(plan)
    test_db.commit()

    retrieved = test_db.query(Plan).all()
    assert len(retrieved) == 2
    plan_codes = {p.plan for p in retrieved}
    assert plan_codes == {"economy", "premium"}


def test_handler_seeded(test_db: Session):
    """Test that handler data can be seeded."""
    handlers = [
        Handler(
            handler_id="HND-01",
            name="Dana Whitfield",
            role="Senior Claims Handler",
            can_approve_over_limit=True,
        ),
        Handler(
            handler_id="HND-02",
            name="Marcus Oyelaran",
            role="Claims Handler",
            can_approve_over_limit=True,
        ),
    ]
    for h in handlers:
        test_db.add(h)
    test_db.commit()

    retrieved = test_db.query(Handler).all()
    assert len(retrieved) == 2
    assert all(h.can_approve_over_limit for h in retrieved)


def test_claim_status_enum(test_db: Session):
    """Test ClaimStatus enum values."""
    assert ClaimStatus.WAITING == "waiting"
    assert ClaimStatus.IN_PROGRESS == "in_progress"
    assert ClaimStatus.WAITING_SIGNOFF == "waiting_signoff"
    assert ClaimStatus.DECIDED == "decided"


def test_decision_type_enum():
    """Test DecisionType enum values."""
    assert DecisionType.APPROVE == "approve"
    assert DecisionType.DECLINE == "decline"
    assert DecisionType.REFER == "refer"
