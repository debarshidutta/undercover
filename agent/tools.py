"""LangChain tools for the UnderCover Agent."""

import contextvars
import logging
import os
from decimal import Decimal
from typing import Any, cast

import httpx
from langchain_core.tools import BaseTool, tool

BACKEND_URL = os.getenv("BACKEND_URL", "http://localhost:8000")

current_claim_id: contextvars.ContextVar[str | None] = contextvars.ContextVar(
    "current_claim_id", default=None
)
last_submitted_decision: contextvars.ContextVar[dict | None] = contextvars.ContextVar(
    "last_submitted_decision", default=None
)


def backend() -> httpx.Client:
    """Return a client for the UnderCover backend."""
    return httpx.Client(base_url=BACKEND_URL, timeout=60)


def log_activity(step: str, details: str | None = None) -> None:
    """Log an activity step to the backend for the current claim."""
    cid = current_claim_id.get()
    if cid:
        try:
            with backend() as client:
                client.post(
                    f"/api/claims/{cid}/activity",
                    json={"step": step, "details": details},
                )
        except Exception:
            logging.exception("Failed to log activity for claim %s", cid)


class CallableTool(BaseTool):
    name: str = ""
    description: str = ""
    t: BaseTool

    def __init__(self, t: BaseTool):
        super().__init__(name=t.name, description=t.description, t=t)

    def _run(self, *args: Any, **kwargs: Any) -> Any:
        return self.__call__(*args, **kwargs)

    def __call__(self, *args: Any, **kwargs: Any) -> Any:
        if kwargs and not args:
            return self.t.invoke(kwargs)
        elif len(args) == 0:
            return self.t.invoke({})
        elif len(args) == 1:
            return self.t.invoke(args[0])
        else:
            return self.t.invoke(cast(Any, args))

    def __getattr__(self, name: str) -> Any:
        return getattr(self.t, name)


@tool("get_claim")
def _get_claim_tool(claim_id: str) -> dict:
    """Get full details for a claim by ID, including story, items, and documents."""
    current_claim_id.set(claim_id)
    log_activity("Tool call: get_claim", f"claim_id: {claim_id}")
    with backend() as client:
        response = client.get(f"/api/claims/{claim_id}")
    response.raise_for_status()
    return response.json()


@tool("get_policy")
def _get_policy_tool(policy_id: str) -> dict:
    """Get policy details by ID, including plan and add-ons."""
    log_activity("Tool call: get_policy", f"policy_id: {policy_id}")
    with backend() as client:
        response = client.get(f"/api/policies/{policy_id}")
    response.raise_for_status()
    return response.json()


@tool("get_customer")
def _get_customer_tool(customer_id: str) -> dict:
    """Get customer details by ID, including past claims history."""
    log_activity("Tool call: get_customer", f"customer_id: {customer_id}")
    with backend() as client:
        response = client.get(f"/api/customers/{customer_id}")
    response.raise_for_status()
    return response.json()


@tool("get_plan")
def _get_plan_tool(plan_id: str) -> dict:
    """Get insurance plan details by ID (e.g. Economy, Premium, First),

    including limits and deductibles.
    """
    log_activity("Tool call: get_plan", f"plan_id: {plan_id}")
    with backend() as client:
        response = client.get(f"/api/plans/{plan_id}")
    response.raise_for_status()
    return response.json()


@tool("get_policy_wording")
def _get_policy_wording_tool() -> dict:
    """Get the full policy wording text as markdown."""
    log_activity("Tool call: get_policy_wording")
    with backend() as client:
        response = client.get("/api/policy-wording")
    response.raise_for_status()
    return response.json()


@tool("submit_decision")
def _submit_decision_tool(
    claim_id: str,
    decision: str,
    payout: float | Decimal,
    explanation: str,
    policy_section: str,
) -> dict:
    """Submit the final agent decision (approve, decline, or refer) for a claim

    with payout, explanation, and policy section.
    """
    current_claim_id.set(claim_id)
    log_activity(
        f"Decision submitted: {decision}",
        f"Payout: ${float(payout):.2f}, "
        f"Explanation: {explanation}, "
        f"Policy section: {policy_section}",
    )
    payload = {
        "decision": decision,
        "payout": float(payout),
        "explanation": explanation,
        "policy_section": policy_section,
    }
    with backend() as client:
        response = client.post(f"/api/claims/{claim_id}/decision", json=payload)
    response.raise_for_status()
    result = response.json()
    last_submitted_decision.set(result)
    return result


get_claim: Any = CallableTool(_get_claim_tool)
get_policy: Any = CallableTool(_get_policy_tool)
get_customer: Any = CallableTool(_get_customer_tool)
get_plan: Any = CallableTool(_get_plan_tool)
get_policy_wording: Any = CallableTool(_get_policy_wording_tool)
submit_decision: Any = CallableTool(_submit_decision_tool)
