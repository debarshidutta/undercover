from contextlib import asynccontextmanager
from pathlib import Path
from typing import Annotated

from fastapi import Depends, FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy.orm import Session

from agent.main import run as agent_run
from agent.prompts import SYSTEM_PROMPT
from backend.database import get_db, init_db
from backend.models import (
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
from backend.schemas import (
    ActivityCreate,
    AgentInstructionsResponse,
    AgentRunRequest,
    AgentRunResponse,
    ClaimActivityRead,
    ClaimRead,
    ClaimSummary,
    CompanyRead,
    CustomerRead,
    DecisionCreate,
    DecisionRead,
    HandlerRead,
    PayoutCreate,
    PlanRead,
    PolicyRead,
)


@asynccontextmanager
async def lifespan(app: FastAPI):
    init_db()
    yield


app = FastAPI(title="UnderCover", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/api/health", operation_id="get_health")
async def get_health():
    """Health check endpoint."""
    return {"status": "ok"}


@app.get("/api/company", response_model=CompanyRead, operation_id="get_company")
async def get_company(db: Annotated[Session, Depends(get_db)]):
    """Get company information."""
    company = db.query(Company).first()
    if not company:
        raise HTTPException(status_code=404, detail="Company not found")
    return company


@app.get("/api/plans", response_model=list[PlanRead], operation_id="get_plans")
async def get_plans(db: Annotated[Session, Depends(get_db)]):
    """List all insurance plans."""
    return db.query(Plan).all()


@app.get("/api/plans/{plan_id}", response_model=PlanRead, operation_id="get_plan")
async def get_plan(plan_id: str, db: Annotated[Session, Depends(get_db)]):
    """Get specific plan by ID."""
    plan = db.query(Plan).filter(Plan.plan == plan_id).first()
    if not plan:
        raise HTTPException(status_code=404, detail="Plan not found")
    return plan


@app.get("/api/handlers", response_model=list[HandlerRead], operation_id="get_handlers")
async def get_handlers(db: Annotated[Session, Depends(get_db)]):
    """List all claim handlers."""
    return db.query(Handler).all()


@app.get(
    "/api/policies/{policy_id}", response_model=PolicyRead, operation_id="get_policy"
)
async def get_policy(policy_id: str, db: Annotated[Session, Depends(get_db)]):
    """Get policy details by ID."""
    policy = db.query(Policy).filter(Policy.policy_id == policy_id).first()
    if not policy:
        raise HTTPException(status_code=404, detail="Policy not found")
    return policy


@app.get(
    "/api/customers/{customer_id}",
    response_model=CustomerRead,
    operation_id="get_customer",
)
async def get_customer(customer_id: str, db: Annotated[Session, Depends(get_db)]):
    """Get customer details by ID."""
    customer = db.query(Customer).filter(Customer.customer_id == customer_id).first()
    if not customer:
        raise HTTPException(status_code=404, detail="Customer not found")
    return customer


@app.get("/api/claims", response_model=list[ClaimSummary], operation_id="get_claims")
async def get_claims(db: Annotated[Session, Depends(get_db)], status: str = ""):
    """List claims filtered by status."""
    query = db.query(Claim)
    if status:
        query = query.filter(Claim.status == status)
    claims = query.all()
    decisions = {
        d.claim_id: d.decision.value
        if hasattr(d.decision, "value")
        else str(d.decision)
        for d in db.query(ClaimDecision).all()
    }
    return [
        ClaimSummary(
            claim_id=c.claim_id,
            customer_id=c.customer_id,
            status=c.status.value if hasattr(c.status, "value") else str(c.status),
            submitted_on=c.submitted_on,
            summary=c.summary or "",
            decision_outcome=decisions.get(c.claim_id),
        )
        for c in claims
    ]


@app.get("/api/claims/{claim_id}", response_model=ClaimRead, operation_id="get_claim")
async def get_claim(claim_id: str, db: Annotated[Session, Depends(get_db)]):
    """Get full claim details by ID."""
    claim = db.query(Claim).filter(Claim.claim_id == claim_id).first()
    if not claim:
        raise HTTPException(status_code=404, detail="Claim not found")
    return claim


@app.post(
    "/api/claims/{claim_id}/start", response_model=ClaimRead, operation_id="start_claim"
)
async def start_claim(claim_id: str, db: Annotated[Session, Depends(get_db)]):
    """Mark a claim as in progress."""
    claim = db.query(Claim).filter(Claim.claim_id == claim_id).first()
    if not claim:
        raise HTTPException(status_code=404, detail="Claim not found")
    db.query(ClaimDecision).filter(ClaimDecision.claim_id == claim_id).delete()
    claim.status = ClaimStatus.IN_PROGRESS
    db.commit()
    db.refresh(claim)
    return claim


@app.post(
    "/api/claims/{claim_id}/decision",
    response_model=DecisionRead,
    operation_id="make_decision",
)
async def make_decision(
    claim_id: str, payload: DecisionCreate, db: Annotated[Session, Depends(get_db)]
):
    """Create or update a claim decision."""
    claim = db.query(Claim).filter(Claim.claim_id == claim_id).first()
    if not claim:
        raise HTTPException(status_code=404, detail="Claim not found")

    company = db.query(Company).first()
    if not company:
        raise HTTPException(status_code=500, detail="Company configuration missing")

    decision = (
        db.query(ClaimDecision).filter(ClaimDecision.claim_id == claim_id).first()
    )
    if not decision:
        decision = ClaimDecision(claim_id=claim_id)
        db.add(decision)

    decision.decision = DecisionType(payload.decision.value)
    decision.payout = payload.payout
    decision.explanation = payload.explanation
    decision.policy_section = payload.policy_section

    if payload.decision.value == "approve" and float(payload.payout) > float(
        company.payout_approval_limit
    ):
        claim.status = ClaimStatus.WAITING_SIGNOFF
    else:
        claim.status = ClaimStatus.DECIDED

    db.commit()
    db.refresh(decision)
    return decision


@app.post(
    "/api/claims/{claim_id}/payout",
    response_model=ClaimRead,
    operation_id="approve_payout",
)
async def approve_payout(
    claim_id: str, payload: PayoutCreate, db: Annotated[Session, Depends(get_db)]
):
    """Approve or decline a claim payout over the limit."""
    claim = db.query(Claim).filter(Claim.claim_id == claim_id).first()
    if not claim:
        raise HTTPException(status_code=404, detail="Claim not found")

    handler = db.query(Handler).filter(Handler.handler_id == payload.handler_id).first()
    if not handler:
        raise HTTPException(status_code=404, detail="Handler not found")

    if not claim.decision or claim.status != ClaimStatus.WAITING_SIGNOFF:
        raise HTTPException(status_code=400, detail="Claim is not waiting for signoff")

    if not handler.can_approve_over_limit:
        raise HTTPException(
            status_code=403, detail="Handler not authorized to approve over limit"
        )

    claim.status = ClaimStatus.DECIDED
    if not payload.approved:
        claim.decision.decision = DecisionType.DECLINE

    db.commit()
    db.refresh(claim)
    return claim


@app.get(
    "/api/claims/{claim_id}/activity",
    response_model=list[ClaimActivityRead],
    operation_id="get_claim_activity",
)
async def get_claim_activity(claim_id: str, db: Annotated[Session, Depends(get_db)]):
    """Get all activities for a claim."""
    return db.query(ClaimActivity).filter(ClaimActivity.claim_id == claim_id).all()


@app.post(
    "/api/claims/{claim_id}/activity",
    response_model=ClaimActivityRead,
    operation_id="add_claim_activity",
)
async def add_claim_activity(
    claim_id: str, payload: ActivityCreate, db: Annotated[Session, Depends(get_db)]
):
    """Add a new activity to a claim."""
    activity = ClaimActivity(claim_id=claim_id, **payload.model_dump())
    db.add(activity)
    db.commit()
    db.refresh(activity)
    return activity


@app.get("/api/policy-wording", operation_id="get_policy_wording")
async def get_policy_wording():
    """Get the policy wording document."""
    path = Path(__file__).parent.parent / "data" / "policy_wording.md"
    return {"content": path.read_text(encoding="utf-8")}


@app.get(
    "/api/agent/instructions",
    response_model=AgentInstructionsResponse,
    operation_id="get_agent_instructions",
)
async def get_agent_instructions():
    """Get system instructions for the agent."""
    return AgentInstructionsResponse(instructions=SYSTEM_PROMPT)


@app.get(
    "/api/claims/{claim_id}/decision",
    response_model=DecisionRead,
    operation_id="get_claim_decision",
)
async def get_claim_decision(claim_id: str, db: Annotated[Session, Depends(get_db)]):
    """Get the decision for a claim."""
    decision = (
        db.query(ClaimDecision).filter(ClaimDecision.claim_id == claim_id).first()
    )
    if not decision:
        raise HTTPException(status_code=404, detail="Decision not found")
    return decision


@app.post("/api/agent/run", response_model=AgentRunResponse, operation_id="run_agent")
def run_agent(payload: AgentRunRequest):
    """Run the agent on a specific claim."""
    result = agent_run(payload.claim_id, payload.thread_id)
    return AgentRunResponse(
        claim_id=str(result.get("claim_id", payload.claim_id)),
        thread_id=payload.thread_id,
        decision=str(result.get("decision", "refer")),
        payout=result.get("payout", 0),
        explanation=str(result.get("explanation", "")),
        policy_section=str(result.get("policy_section", "")),
    )
