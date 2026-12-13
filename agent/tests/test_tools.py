"""Tests for agent tools."""

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

import backend.database as db_module
from agent import tools
from backend.database import get_db, init_db
from backend.main import app


@pytest.fixture(autouse=True)
def test_db():
    orig_engine = db_module.engine
    orig_session_local = db_module.SessionLocal

    test_engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    TestingSessionLocal = sessionmaker(
        autocommit=False, autoflush=False, bind=test_engine
    )

    db_module.engine = test_engine
    db_module.SessionLocal = TestingSessionLocal

    db_module.Base.metadata.create_all(bind=test_engine)
    init_db()

    def override_get_db():
        db = TestingSessionLocal()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db
    yield
    app.dependency_overrides.clear()
    db_module.engine = orig_engine
    db_module.SessionLocal = orig_session_local
    test_engine.dispose()


@pytest.fixture(autouse=True)
def mock_backend(monkeypatch):
    client = TestClient(app)
    monkeypatch.setattr(tools, "backend", lambda: client)
    return client


def test_get_claim(mock_backend):
    claims = mock_backend.get("/api/claims").json()
    assert len(claims) > 0
    claim_id = claims[0]["claim_id"]
    res = tools.get_claim(claim_id)
    assert res["claim_id"] == claim_id


def test_get_policy(mock_backend):
    claims = mock_backend.get("/api/claims").json()
    claim_id = claims[0]["claim_id"]
    claim_res = mock_backend.get(f"/api/claims/{claim_id}").json()
    policy_id = claim_res["policy_id"]
    res = tools.get_policy(policy_id)
    assert res["policy_id"] == policy_id


def test_get_customer(mock_backend):
    claims = mock_backend.get("/api/claims").json()
    customer_id = claims[0]["customer_id"]
    res = tools.get_customer(customer_id)
    assert res["customer_id"] == customer_id


def test_get_plan(mock_backend):
    claims = mock_backend.get("/api/claims").json()
    claim_id = claims[0]["claim_id"]
    claim_res = mock_backend.get(f"/api/claims/{claim_id}").json()
    policy_res = mock_backend.get(f"/api/policies/{claim_res['policy_id']}").json()
    plan_id = policy_res["plan_id"]
    res = tools.get_plan(plan_id)
    assert res["plan_id"] == plan_id


def test_get_policy_wording(mock_backend):
    res = tools.get_policy_wording()
    assert "content" in res or isinstance(res, dict)


def test_submit_decision(mock_backend):
    claims = mock_backend.get("/api/claims").json()
    claim_id = claims[0]["claim_id"]
    res = tools.submit_decision(
        claim_id=claim_id,
        decision="approve",
        payout=150.0,
        explanation="Approved under policy wording.",
        policy_section="Section 1",
    )
    assert res["decision"] == "approve"
    assert float(res["payout"]) == 150.0
