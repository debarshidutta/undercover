"""The UnderCover Agent."""

import os
from typing import Any

import httpx
from dotenv import load_dotenv
from langchain.agents import create_agent
from langchain_core.language_models import BaseChatModel
from langchain_openai import ChatOpenAI
from pydantic import SecretStr

from agent.prompts import SYSTEM_PROMPT
from agent.tools import (
    get_claim,
    get_customer,
    get_plan,
    get_policy,
    get_policy_wording,
    last_submitted_decision,
    submit_decision,
)

load_dotenv(override=True)

BACKEND_URL = "http://localhost:8000"
OPENROUTER_BASE_URL = "https://openrouter.ai/api/v1"
DEFAULT_MODEL = "openrouter/free"


def backend() -> httpx.Client:
    """Return a client for the UnderCover backend."""
    return httpx.Client(base_url=BACKEND_URL, timeout=60)


def model() -> ChatOpenAI:
    """Return a ChatOpenAI model pointed at OpenRouter."""
    name = os.environ.get("MODEL_NAME")
    return ChatOpenAI(
        model=name or DEFAULT_MODEL,
        base_url=OPENROUTER_BASE_URL,
        api_key=SecretStr(os.environ["OPENROUTER_API_KEY"]),
        temperature=0,
        max_retries=3,
        timeout=90,
    )


def run(
    claim_id: str, thread_id: str, llm: BaseChatModel | None = None
) -> dict[str, Any]:
    """Run the agent on one claim and return the submitted decision."""
    token = last_submitted_decision.set(None)
    try:
        with backend() as client:
            start_resp = client.post(f"/api/claims/{claim_id}/start")
            start_resp.raise_for_status()

        tools = [
            get_claim.t,
            get_policy.t,
            get_customer.t,
            get_plan.t,
            get_policy_wording.t,
            submit_decision.t,
        ]
        agent = create_agent(
            llm or model(),
            tools=tools,
            system_prompt=SYSTEM_PROMPT,
        )
        try:
            result = agent.invoke(
                {"messages": [{"role": "user", "content": f"Claim {claim_id}"}]},
                config={"configurable": {"thread_id": thread_id}},
            )

        except Exception:
            with backend() as client:
                client.post(f"/api/claims/{claim_id}/reset")
            raise
        decision = last_submitted_decision.get()
        if decision is not None:
            return decision

        reply = result["messages"][-1].text
        return {
            "claim_id": claim_id,
            "decision": "refer",
            "payout": 0.0,
            "explanation": reply,
            "policy_section": "General",
        }
    finally:
        last_submitted_decision.reset(token)
