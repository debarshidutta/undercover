# Pilot Plan

The pilot builds the UnderCover claims platform: a FastAPI backend with SQLite, a LangChain agent on OpenRouter, and a React dashboard. The agent reads a claim, the customer's policy and history, and the policy wording; then it approves, declines or refers the claim, works out the payout, and explains the decision with the relevant policy section.

## Phase 1 — Backbone: Data models, database, and seed load

Build the SQLite schema and load all seed data from `data/` so the API has something to serve.

- [ ] Create `backend/models.py` with SQLAlchemy models for: `Company`, `Plan`, `Policy`, `Customer`, `Handler`, `Claim`, `ClaimDecision`, `ClaimActivity`
- [ ] Create `backend/database.py` with engine, session, and `init_db()` that creates tables and loads seed data from `data/*.json` and `data/policy_wording.md`
- [ ] Create `backend/schemas.py` with Pydantic request/response models for all API operations
- [ ] Update `backend/main.py` to call `init_db()` on startup
- [ ] Add `backend/tests/test_models.py` and `backend/tests/test_database.py` with unit tests
- [ ] Run `uv run pytest backend/tests/ -v` — all tests pass
- [ ] Run `uv run python -c "from backend.database import init_db; init_db(); print('DB initialized')" ` — no errors, tables created

## Phase 2 — Backend API: Claim queue, details, decisions, and payouts

Implement every API operation the agent and dashboard need. Each operation has an `operation_id`, a one-line docstring, and no optional inputs.

- [ ] `GET /api/health` — already exists, keep it
- [ ] `GET /api/claims` — returns the queue: each claim with `id`, `customer_id`, `status` (waiting|in_progress|waiting_signoff|decided), `submitted_at`, `summary`
- [ ] `GET /api/claims/{claim_id}` — full claim: story, items, documents, policy, customer, customer history, plan details
- [ ] `GET /api/policies/{policy_id}` — policy with plan and add-ons
- [ ] `GET /api/customers/{customer_id}` — customer with claim history
- [ ] `GET /api/plans/{plan_id}` — plan limits, waiting periods, deductibles, add-ons
- [ ] `GET /api/handlers` — list of handlers
- [ ] `GET /api/company` — company settings including `approval_limit: 1000`
- [ ] `GET /api/policy-wording` — the full policy wording as markdown
- [ ] `POST /api/claims/{claim_id}/start` — sets status to `in_progress`, returns the claim
- [ ] `POST /api/claims/{claim_id}/decision` — agent submits decision: `{decision: "approve"|"decline"|"refer", payout: number, explanation: string, policy_section: string}`. Validates payout ≥ 0. Sets status to `waiting_signoff` if payout > approval_limit, else `decided`. Creates `ClaimDecision` and `ClaimActivity` rows.
- [ ] `POST /api/claims/{claim_id}/payout` — handler signs off on a payout > approval_limit. Body: `{handler_id: string, approved: boolean}`. If approved, sets status to `decided`. Creates `ClaimActivity`.
- [ ] `GET /api/claims/{claim_id}/activity` — returns chronological activity log for the claim
- [ ] `POST /api/claims/{claim_id}/activity` — appends an activity entry (used by agent middleware). Body: `{step: string, details?: string}`
- [ ] `POST /api/agent/run` — runs the agent on a claim. Body: `{claim_id: string, thread_id: string}`. Returns the agent's decision response.
- [ ] `GET /api/agent/instructions` — returns the agent's system prompt (read-only)
- [ ] Add `backend/tests/test_api.py` with tests for every endpoint (use test client, seed test DB)
- [ ] Run `uv run pytest backend/tests/ -v` — all tests pass
- [ ] Start backend: `uv run uvicorn backend.main:app --port 8000`
- [ ] `Invoke-RestMethod http://localhost:8000/api/claims | ConvertTo-Json` — returns 25 claims with status "waiting"
- [ ] `Invoke-RestMethod http://localhost:8000/api/claims/CLM-001 | ConvertTo-Json` — returns full claim with policy, customer, history
- [ ] `Invoke-RestMethod http://localhost:8000/api/policy-wording | ConvertTo-Json` — returns policy wording text
- [ ] `Invoke-RestMethod -Method Post http://localhost:8000/api/claims/CLM-001/start | ConvertTo-Json` — status becomes "in_progress"
- [ ] `Invoke-RestMethod -Method Post http://localhost:8000/api/claims/CLM-001/decision -ContentType 'application/json' -Body '{"decision":"approve","payout":500,"explanation":"Test","policy_section":"Section 1"}' | ConvertTo-Json` — status becomes "decided"
- [ ] `Invoke-RestMethod -Method Post http://localhost:8000/api/claims/CLM-002/decision -ContentType 'application/json' -Body '{"decision":"approve","payout":1500,"explanation":"Test","policy_section":"Section 1"}' | ConvertTo-Json` — status becomes "waiting_signoff"
- [ ] `Invoke-RestMethod -Method Post http://localhost:8000/api/claims/CLM-002/payout -ContentType 'application/json' -Body '{"handler_id":"H-001","approved":true}' | ConvertTo-Json` — status becomes "decided"

## Phase 3 — Agent: Decision engine with tools and activity logging

Build the UnderCover Agent that uses the backend API to decide claims. The agent runs in a thread per claim so its activity is logged step by step.

- [ ] Create `agent/tools.py` with tools: `get_claim`, `get_policy`, `get_customer`, `get_plan`, `get_policy_wording`, `submit_decision` — each calls the backend API
- [ ] Create `agent/prompts.py` with the system prompt: instructions to read claim, policy, customer history, policy wording; then approve/decline/refer with payout, explanation (2-3 sentences), and policy section reference
- [ ] Update `agent/main.py`: replace `check_backend` tool with the new tools; update `SYSTEM_PROMPT`; `run(claim_id, thread_id)` starts by calling `start_claim`, then the agent works, and returns the final decision
- [ ] Add `agent/tests/test_tools.py` and `agent/tests/test_agent.py` with stub model tests (use `ChatOpenAI` with a fake model or `FakeListChatModel`)
- [ ] Run `uv run pytest agent/tests/ -v` — all tests pass
- [ ] Set `OPENROUTER_API_KEY` in `.env` (or use `MODEL_NAME=openrouter/free`)
- [ ] Run `uv run python -c "from agent.main import run; print(run('CLM-001', 'test-thread-1'))"` — agent returns a decision with approve/decline/refer, payout, explanation, policy section
- [ ] Verify in backend: `curl http://localhost:8000/api/claims/CLM-001/activity | jq` — shows agent's step-by-step activity (tool calls, reasoning)

## Phase 4 — Dashboard: Queue page with live status

Build the React dashboard showing the claims queue with status badges.

- [ ] Update `dashboard/src/App.tsx` with routing: `/` (queue), `/claims/:id` (detail), `/instructions` (agent instructions)
- [ ] Create `dashboard/src/pages/Queue.tsx`: table with columns ID, Customer, Submitted, Status, Summary. Status badge colors per BRAND.md (Sea Green=waiting, Marigold=in_progress, Cerulean=waiting_signoff, Raspberry=decided)
- [ ] Create `dashboard/src/api.ts` with typed API client functions for all backend endpoints
- [ ] Create `dashboard/src/components/StatusBadge.tsx` for consistent status styling
- [ ] Add `dashboard/src/tests/Queue.test.tsx` with vitest + React Testing Library
- [ ] Run `npm run dev` — dashboard loads at `http://localhost:5173`
- [ ] Open `http://localhost:5173` — queue table shows 25 claims, all "waiting" with Sea Green badges
- [ ] Click a claim row — navigates to `/claims/CLM-001` (will show detail in Phase 5)

## Phase 5 — Dashboard: Claim detail with decision and activity log

Show the full claim, the agent's decision, and the step-by-step activity log.

- [ ] Create `dashboard/src/pages/ClaimDetail.tsx`: fetches `/api/claims/{id}` and `/api/claims/{id}/activity`
- [ ] Display: customer story, claimed items (with amounts), supporting documents, policy summary, customer history
- [ ] Display agent decision: decision badge, payout (formatted as $1,250.00), explanation, policy section
- [ ] Display activity log: timestamp, step description (tool call, reasoning, decision submitted)
- [ ] Add "Run Agent" button on waiting claims: calls agent via backend proxy endpoint `POST /api/agent/run` that runs the agent and returns the decision
- [ ] For claims in `waiting_signoff` status: show handler sign-off control — dropdown to select a handler (from `/api/handlers`), "Approve Payout" button calling `POST /api/claims/{id}/payout` with `{handler_id, approved: true}`. On success, status updates to `decided` (Raspberry badge).
- [ ] Add `dashboard/src/tests/ClaimDetail.test.tsx`
- [ ] Run `npm run dev`
- [ ] Open `http://localhost:5173/claims/CLM-001` — shows full claim, no decision yet (waiting)
- [ ] Click "Run Agent" — agent runs, page updates with decision, payout, explanation, activity log
- [ ] Verify a claim with payout > $1000 shows "waiting_signoff" status (Cerulean badge)
- [ ] Verify activity log shows each tool call and reasoning step
- [ ] For waiting_signoff claim: select handler, click "Approve Payout" — status becomes "decided" (Raspberry badge)

## Phase 6 — Dashboard: Agent instructions page

Read-only view of the agent's system prompt.

- [ ] Create `dashboard/src/pages/Instructions.tsx`: displays the system prompt from `agent/prompts.py` (served via `GET /api/agent/instructions` — new endpoint)
- [ ] Add `GET /api/agent/instructions` to backend (returns the system prompt text)
- [ ] Style with JetBrains Mono font for code sections per BRAND.md
- [ ] Run `npm run dev`
- [ ] Open `http://localhost:5173/instructions` — shows the full agent instructions, read-only

## Phase 7 — E2E tests and full integration check

End-to-end tests covering the complete flow, and final verification.

- [ ] Create `e2e/tests/queue.spec.ts`: loads queue, verifies 25 claims, status badges
- [ ] Create `e2e/tests/claim-detail.spec.ts`: opens claim, runs agent, verifies decision appears, activity log populated
- [ ] Create `e2e/tests/signoff.spec.ts`: runs agent on high-payout claim, verifies waiting_signoff, simulates handler sign-off, verifies decided
- [ ] Create `e2e/tests/instructions.spec.ts`: opens instructions page, verifies prompt content
- [ ] Run `npm run check` — all Python and TypeScript checks pass (ruff, pyright, pytest 80%, ESLint, Prettier, tsc, vitest 80%, Playwright)
- [ ] Run `uv run pytest backend/tests/ agent/tests/ -v` — all unit tests pass
- [ ] Run `npm test --prefix dashboard` — all vitest tests pass
- [ ] Run `npx playwright test` — all e2e tests pass
- [ ] Update `docs/STATUS.md` with what's built and how to run it

---

## Notes on scope

- The claims manual is not used in the pilot (per SPEC).
- No sign-in, no real payments, no customer messages (per SPEC).
- The agent never sees `data/evals/` (per SPEC).
- All amounts in USD, formatted as $1,250.00 (per BRAND.md).
- Dark/light mode per BRAND.md surfaces.
- Fonts: Instrument Sans (headings/body), Instrument Serif (accent), JetBrains Mono (code/numbers).
- Status colors: waiting=Sea Green, in_progress=Marigold, waiting_signoff=Cerulean, decided=Raspberry.