"""Tests for the UnderCover agent runner."""

import pytest
from fastapi.testclient import TestClient
from langchain_core.language_models.fake_chat_models import GenericFakeChatModel
from langchain_core.messages import AIMessage
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

import backend.database as db_module
from agent import main, tools
from backend.database import get_db, init_db
from backend.main import app


class StubModel(GenericFakeChatModel):
    """A chat model that gives scripted replies in place of a real model."""

    def bind_tools(self, tools, **kwargs):
        return self


@pytest.fixture(autouse=True)
def isolated_db():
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


def test_run(monkeypatch):
    client = TestClient(app)
    monkeypatch.setattr(main, "backend", lambda: client)
    monkeypatch.setattr(tools, "backend", lambda: client)

    claims = client.get("/api/claims").json()
    claim_id = claims[0]["claim_id"]

    replies = [
        AIMessage(
            content="",
            tool_calls=[
                {
                    "name": "submit_decision",
                    "args": {
                        "claim_id": claim_id,
                        "decision": "approve",
                        "payout": 150.0,
                        "explanation": "Approved under section 1.",
                        "policy_section": "Section 1",
                    },
                    "id": "1",
                }
            ],
        ),
        AIMessage(content="Decision submitted."),
    ]
    res = main.run(claim_id, "thread-1", StubModel(messages=iter(replies)))

    assert res["decision"] == "approve"
    assert float(res["payout"]) == 150.0
    assert res["explanation"] == "Approved under section 1."
    assert res["policy_section"] == "Section 1"


def test_model_name(monkeypatch):
    monkeypatch.setenv("OPENROUTER_API_KEY", "test-key")
    monkeypatch.delenv("MODEL_NAME", raising=False)
    assert main.model().model_name == "openrouter/free"
    monkeypatch.setenv("MODEL_NAME", "openai/gpt-6-luna")
    assert main.model().model_name == "openai/gpt-6-luna"
