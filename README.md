# UnderCover — Autonomous Claims Triage Workbench

An AI-powered insurance claims triage application featuring an autonomous LLM evaluation agent, human-in-the-loop sign-off workflows, and a real-time multi-theme React/FastAPI operations dashboard.

## My Contributions
Built on top of the starter repository scaffolding from Ed Donner's agentic engineering curriculum, I engineered and implemented the core application workflows, real-time synchronization, and operations UI:
- **Autonomous LLM Triage Workflow (`agent/`, `backend/`):** Designed and wired the end-to-end claim evaluation pipeline using OpenRouter LLMs to analyze policy rules, calculate payouts, and classify outcomes into `Approved`, `Declined`, or `Referred` (`Waiting Sign-off`).
- **Real-Time State Synchronization (`dashboard/src/App.tsx`, `Queue.tsx`, `ClaimDetail.tsx`):** Built cross-view event broadcasting and cache-busted polling so batch (`Run All Waiting`) and individual (`Run Agent`) runs persist seamlessly across page navigation and update live without manual refreshes.
- **Interactive Operations Dashboard (`dashboard/`):** Designed the responsive Claims Register featuring `Light`, `Midnight`, and `Slate` themes, live KPI breakdown modals (`Awaiting Triage`, `In Progress / Sign-off`, and `Decided`), glass filter tabs, and senior handler sign-off controls.

## Tech Stack
- **Backend & Agent:** Python, FastAPI, SQLAlchemy, SQLite, OpenRouter LLM integration (supports OpenAI, Claude, Gemini, and free-tier models)
- **Frontend:** React, TypeScript, Vite
- **Testing:** Pytest, Playwright, Vitest

## Quick Start
1. **Configure your API key:** Create a `.env` file in the project root and add your OpenRouter key (which routes to OpenAI, Claude, Gemini, and free-tier models):
   ```env
   OPENROUTER_API_KEY=your_openrouter_api_key_here
   ```
2. **Start the backend:**
   ```bash
   uv run uvicorn backend.main:app --port 8000 --reload
   ```
3. **Start the frontend:**
   ```bash
   cd dashboard && npm run dev
   ```
4. Open `http://localhost:5173`.

## Acknowledgments
Starter project structure, database fixtures, and baseline test harness adapted from Ed Donner's agentic engineering course, with full agent execution workflows, API synchronization, and dashboard UI engineered by Debarshi Dutta.
