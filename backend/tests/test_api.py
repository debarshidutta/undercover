"""Tests for UnderCover API endpoints."""

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

import backend.database as db_module
from backend.database import get_db, init_db
from backend.main import app
from backend.models import Base, ClaimStatus, Company, Handler


@pytest.fixture(autouse=True)
def test_db():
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

    Base.metadata.create_all(bind=test_engine)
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
    test_engine.dispose()


@pytest.fixture
def client():
    with TestClient(app) as c:
        yield c


@pytest.fixture
def claim_id(client: TestClient) -> str:
    response = client.get("/api/claims")
    return response.json()[0]["claim_id"]


@pytest.fixture
def handler_id(client: TestClient) -> str:
    response = client.get("/api/handlers")
    return response.json()[0]["handler_id"]


def test_health(client: TestClient):
    response = client.get("/api/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


def test_get_company(client: TestClient):
    response = client.get("/api/company")
    assert response.status_code == 200
    data = response.json()
    assert "name" in data
    assert float(data["payout_approval_limit"]) == 1000.0


def test_get_company_not_found(client: TestClient):
    db = db_module.SessionLocal()
    db.query(Company).delete()
    db.commit()
    db.close()

    response = client.get("/api/company")
    assert response.status_code == 404


def test_list_plans(client: TestClient):
    response = client.get("/api/plans")
    assert response.status_code == 200
    plans = response.json()
    assert len(plans) >= 3


def test_get_plan(client: TestClient):
    response = client.get("/api/plans/economy")
    assert response.status_code == 200
    assert response.json()["plan"] == "economy"


def test_get_plan_not_found(client: TestClient):
    response = client.get("/api/plans/nonexistent")
    assert response.status_code == 404


def test_list_handlers(client: TestClient):
    response = client.get("/api/handlers")
    assert response.status_code == 200
    handlers = response.json()
    assert len(handlers) >= 1


def test_get_policy(client: TestClient):
    db = db_module.SessionLocal()
    policy = db.query(db_module.Policy).first()
    if policy:
        policy.trip = "Sample Trip"
        db.commit()
    policy_id = policy.policy_id if policy else "POL-001"
    db.close()
    response = client.get(f"/api/policies/{policy_id}")
    assert response.status_code == 200
    assert response.json()["policy_id"] == policy_id


def test_get_policy_not_found(client: TestClient):
    response = client.get("/api/policies/POL-999")
    assert response.status_code == 404


def test_get_customer(client: TestClient):
    claims_response = client.get("/api/claims")
    claims = claims_response.json()
    assert len(claims) > 0
    customer_id = claims[0]["customer_id"]

    db = db_module.SessionLocal()
    customer = (
        db.query(db_module.Customer)
        .filter(db_module.Customer.customer_id == customer_id)
        .first()
    )
    if customer:
        customer.address = "123 Main St"
        db.commit()
    db.close()

    response = client.get(f"/api/customers/{customer_id}")
    assert response.status_code == 200
    assert response.json()["customer_id"] == customer_id


def test_get_customer_not_found(client: TestClient):
    response = client.get("/api/customers/CUST-999")
    assert response.status_code == 404


def test_list_claims(client: TestClient):
    response = client.get("/api/claims")
    assert response.status_code == 200
    claims = response.json()
    assert len(claims) > 0


def test_list_claims_filter_status(client: TestClient):
    response = client.get("/api/claims?status=waiting")
    assert response.status_code == 200
    claims = response.json()
    for claim in claims:
        assert claim["status"] == "waiting"


def test_get_claim(client: TestClient, claim_id: str):
    response = client.get(f"/api/claims/{claim_id}")
    assert response.status_code == 200
    assert response.json()["claim_id"] == claim_id


def test_get_claim_not_found(client: TestClient):
    response = client.get("/api/claims/CLM-999")
    assert response.status_code == 404


def test_get_policy_wording(client: TestClient):
    response = client.get("/api/policy-wording")
    assert response.status_code == 200
    assert "content" in response.json()


def test_start_claim(client: TestClient, claim_id: str):
    response = client.post(f"/api/claims/{claim_id}/start")
    assert response.status_code == 200
    assert response.json()["status"] == "in_progress"


def test_start_claim_not_found(client: TestClient):
    response = client.post("/api/claims/CLM-999/start")
    assert response.status_code == 404


def test_submit_decision_under_limit(client: TestClient, claim_id: str):
    response = client.post(
        f"/api/claims/{claim_id}/decision",
        json={
            "decision": "approve",
            "payout": 500.0,
            "explanation": "Valid claim under limit.",
            "policy_section": "Section 1",
        },
    )
    assert response.status_code == 200
    data = response.json()
    assert data["status"] == "decided"
    assert float(data["payout"]) == 500.0


def test_submit_decision_over_limit(client: TestClient, claim_id: str):
    response = client.post(
        f"/api/claims/{claim_id}/decision",
        json={
            "decision": "approve",
            "payout": 1500.0,
            "explanation": "Valid claim over limit requiring signoff.",
            "policy_section": "Section 1",
        },
    )
    assert response.status_code == 200
    data = response.json()
    assert data["status"] == "waiting_signoff"
    assert float(data["payout"]) == 1500.0


def test_submit_decision_claim_not_found(client: TestClient):
    response = client.post(
        "/api/claims/CLM-999/decision",
        json={
            "decision": "approve",
            "payout": 500.0,
            "explanation": "Test.",
            "policy_section": "Section 1",
        },
    )
    assert response.status_code == 404


def test_approve_payout_success(client: TestClient, claim_id: str):
    client.post(
        f"/api/claims/{claim_id}/decision",
        json={
            "decision": "approve",
            "payout": 1500.0,
            "explanation": "High payout approval test.",
            "policy_section": "Section 1",
        },
    )

    db = db_module.SessionLocal()
    handler = db.query(Handler).filter(Handler.can_approve_over_limit).first()
    handler_id = handler.handler_id if handler else "H-001"
    db.close()

    response = client.post(
        f"/api/claims/{claim_id}/payout",
        json={
            "handler_id": handler_id,
            "approved": True,
        },
    )
    assert response.status_code == 200
    data = response.json()
    assert data["status"] == "decided"
    assert float(data["payout"]) == 1500.0


def test_approve_payout_declined(client: TestClient, claim_id: str):
    client.post(
        f"/api/claims/{claim_id}/decision",
        json={
            "decision": "approve",
            "payout": 1500.0,
            "explanation": "High payout decline test.",
            "policy_section": "Section 1",
        },
    )

    db = db_module.SessionLocal()
    handler = db.query(Handler).filter(Handler.can_approve_over_limit).first()
    handler_id = handler.handler_id if handler else "H-001"
    db.close()

    response = client.post(
        f"/api/claims/{claim_id}/payout",
        json={
            "handler_id": handler_id,
            "approved": False,
        },
    )
    assert response.status_code == 200
    data = response.json()
    assert data["status"] == "decided"
    assert data["decision"] == "decline"
    assert float(data["payout"]) == 0.0


def test_approve_payout_not_waiting_signoff(client: TestClient, claim_id: str):
    response = client.post(
        f"/api/claims/{claim_id}/payout",
        json={
            "handler_id": "H-001",
            "approved": True,
        },
    )
    assert response.status_code == 400


def test_approve_payout_handler_not_found(client: TestClient, claim_id: str):
    client.post(
        f"/api/claims/{claim_id}/decision",
        json={
            "decision": "approve",
            "payout": 1500.0,
            "explanation": "Test.",
            "policy_section": "Section 1",
        },
    )
    response = client.post(
        f"/api/claims/{claim_id}/payout",
        json={
            "handler_id": "H-999",
            "approved": True,
        },
    )
    assert response.status_code == 404


def test_approve_payout_unauthorized_handler(client: TestClient, claim_id: str):
    client.post(
        f"/api/claims/{claim_id}/decision",
        json={
            "decision": "approve",
            "payout": 1500.0,
            "explanation": "Test.",
            "policy_section": "Section 1",
        },
    )

    db = db_module.SessionLocal()
    handler = db.query(Handler).filter(~Handler.can_approve_over_limit).first()
    if not handler:
        pytest.skip("No unauthorized handler found in seed data")
    handler_id = handler.handler_id
    db.close()

    response = client.post(
        f"/api/claims/{claim_id}/payout",
        json={
            "handler_id": handler_id,
            "approved": True,
        },
    )
    assert response.status_code == 403


def test_approve_payout_claim_not_found(client: TestClient):
    response = client.post(
        "/api/claims/CLM-999/payout",
        json={
            "handler_id": "H-001",
            "approved": True,
        },
    )
    assert response.status_code == 404


def test_approve_payout_no_decision(client: TestClient, claim_id: str, handler_id: str):
    db = db_module.SessionLocal()
    claim = (
        db.query(db_module.Claim).filter(db_module.Claim.claim_id == claim_id).first()
    )
    assert claim is not None
    claim.status = ClaimStatus.WAITING_SIGNOFF
    db.commit()
    db.close()

    response = client.post(
        f"/api/claims/{claim_id}/payout",
        json={
            "handler_id": handler_id,
            "approved": True,
        },
    )
    assert response.status_code == 400


def test_get_claim_activity(client: TestClient, claim_id: str):
    response = client.get(f"/api/claims/{claim_id}/activity")
    assert response.status_code == 200
    assert isinstance(response.json(), list)


def test_get_claim_activity_not_found(client: TestClient):
    response = client.get("/api/claims/CLM-999/activity")
    assert response.status_code == 404


def test_add_claim_activity(client: TestClient, claim_id: str):
    response = client.post(
        f"/api/claims/{claim_id}/activity",
        json={
            "step": "Reading policy",
            "details": "Checked Section 1.",
        },
    )
    assert response.status_code == 200
    assert response.json()["step"] == "Reading policy"


def test_add_claim_activity_not_found(client: TestClient):
    response = client.post(
        "/api/claims/CLM-999/activity",
        json={
            "step": "Test",
        },
    )
    assert response.status_code == 404


def test_run_agent(client: TestClient, claim_id: str):
    response = client.post(
        "/api/agent/run",
        json={
            "claim_id": claim_id,
            "thread_id": "thread-1",
        },
    )
    assert response.status_code == 200
    assert response.json()["claim_id"] == claim_id


def test_run_agent_not_found(client: TestClient):
    response = client.post(
        "/api/agent/run",
        json={
            "claim_id": "CLM-999",
            "thread_id": "thread-1",
        },
    )
    assert response.status_code == 404


def test_get_agent_instructions(client: TestClient):
    response = client.get("/api/agent/instructions")
    assert response.status_code == 200
    assert "instructions" in response.json()
