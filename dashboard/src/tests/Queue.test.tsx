import { cleanup, render, screen, fireEvent } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import { Queue } from "../pages/Queue";
import { StatusBadge } from "../components/StatusBadge";
import { Instructions } from "../pages/Instructions";
import { ClaimDetail } from "../pages/ClaimDetail";
import * as api from "../api";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("StatusBadge", () => {
  it("renders waiting badge correctly", () => {
    render(<StatusBadge status="waiting" />);
    expect(screen.getByText("Waiting")).toBeDefined();
  });

  it("renders in_progress badge correctly", () => {
    render(<StatusBadge status="in_progress" />);
    expect(screen.getByText("In Progress")).toBeDefined();
  });

  it("renders waiting_signoff badge correctly", () => {
    render(<StatusBadge status="waiting_signoff" />);
    expect(screen.getByText("Waiting Sign-off")).toBeDefined();
  });

  it("renders decided badge correctly", () => {
    render(<StatusBadge status="decided" />);
    expect(screen.getByText("Decided")).toBeDefined();
  });

  it("renders unknown status correctly", () => {
    render(<StatusBadge status="unknown_status" />);
    expect(screen.getByText("unknown_status")).toBeDefined();
  });
});

describe("API client", () => {
  it("all api functions succeed", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({}),
    });
    vi.stubGlobal("fetch", fetchMock);
    await api.getClaims("waiting");
    await api.getClaims();
    await api.getClaim("CLM-001");
    await api.startClaim("CLM-001");
    await api.submitDecision("CLM-001", {
      decision: "approve",
      payout: 100,
      explanation: "ok",
      policy_section: "1",
    });
    await api.approvePayout("CLM-001", { handler_id: "H-1", approved: true });
    await api.getClaimActivity("CLM-001");
    await api.getHandlers();
    await api.getCompany();
    await api.getPolicyWording();
    await api.runAgent("CLM-001", "t1");
    await api.getAgentInstructions();
    expect(fetchMock).toHaveBeenCalledTimes(12);
  });

  it("all api functions fail when ok is false", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false }));
    await expect(api.getClaims()).rejects.toThrow("Failed to fetch claims");
    await expect(api.getClaim("CLM-001")).rejects.toThrow(
      "Failed to fetch claim",
    );
    await expect(api.startClaim("CLM-001")).rejects.toThrow(
      "Failed to start claim",
    );
    await expect(
      api.submitDecision("CLM-001", {
        decision: "approve",
        payout: 100,
        explanation: "",
        policy_section: "",
      }),
    ).rejects.toThrow("Failed to submit decision");
    await expect(
      api.approvePayout("CLM-001", { handler_id: "H1", approved: true }),
    ).rejects.toThrow("Failed to approve payout");
    await expect(api.getClaimActivity("CLM-001")).rejects.toThrow(
      "Failed to fetch claim activity",
    );
    await expect(api.getHandlers()).rejects.toThrow("Failed to fetch handlers");
    await expect(api.getCompany()).rejects.toThrow("Failed to fetch company");
    await expect(api.getPolicyWording()).rejects.toThrow(
      "Failed to fetch policy wording",
    );
    await expect(api.runAgent("CLM-001", "t1")).rejects.toThrow(
      "Failed to run agent",
    );
    await expect(api.getAgentInstructions()).rejects.toThrow(
      "Failed to fetch agent instructions",
    );
  });
});

describe("Queue", () => {
  it("renders claims successfully and tests filtering and navigation", async () => {
    const mockClaims = [
      {
        claim_id: "CLM-001",
        customer_id: "CUST-001",
        status: "waiting",
        submitted_on: "2026-01-01",
        summary: "Flight delay compensation",
      },
      {
        claim_id: "CLM-002",
        customer_id: "CUST-002",
        status: "decided",
        submitted_on: "2026-01-02",
        summary: "Lost baggage",
      },
    ];

    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: () => Promise.resolve(mockClaims),
      }),
    );

    render(
      <MemoryRouter initialEntries={["/"]}>
        <Routes>
          <Route path="/" element={<Queue />} />
          <Route path="/claims/:id" element={<div>Claim Detail Page</div>} />
          <Route path="/instructions" element={<div>Instructions Page</div>} />
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getByText("Loading claims...")).toBeDefined();

    expect(await screen.findByText("CLM-001")).toBeDefined();
    expect(screen.getByText("CLM-002")).toBeDefined();

    // Test filter button click
    const waitingFilterBtn = screen.getByRole("button", { name: "waiting" });
    fireEvent.click(waitingFilterBtn);

    // Test Agent Instructions button navigation
    const instructionsBtn = screen.getByRole("button", {
      name: "Agent Instructions",
    });
    fireEvent.click(instructionsBtn);
    expect(await screen.findByText("Instructions Page")).toBeDefined();
  });

  it("handles empty claims array", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: () => Promise.resolve([]),
      }),
    );

    render(
      <MemoryRouter>
        <Queue />
      </MemoryRouter>,
    );

    expect(await screen.findByText("No claims found.")).toBeDefined();
  });

  it("handles fetch error gracefully", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: false,
      }),
    );

    render(
      <MemoryRouter>
        <Queue />
      </MemoryRouter>,
    );

    expect(await screen.findByText(/Error:/)).toBeDefined();
  });

  it("navigates to claim detail on row click", async () => {
    const mockClaims = [
      {
        claim_id: "CLM-001",
        customer_id: "CUST-001",
        status: "waiting",
        submitted_on: "2026-01-01",
        summary: "Flight delay",
      },
    ];

    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: () => Promise.resolve(mockClaims),
      }),
    );

    render(
      <MemoryRouter initialEntries={["/"]}>
        <Routes>
          <Route path="/" element={<Queue />} />
          <Route path="/claims/:id" element={<div>Claim Detail View</div>} />
        </Routes>
      </MemoryRouter>,
    );

    const row = await screen.findByText("CLM-001");
    fireEvent.click(row);
    expect(await screen.findByText("Claim Detail View")).toBeDefined();
  });
});

describe("Instructions", () => {
  it("renders instructions successfully and back button", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: () =>
          Promise.resolve({ instructions: "System prompt instructions here" }),
      }),
    );

    render(
      <MemoryRouter initialEntries={["/instructions"]}>
        <Routes>
          <Route path="/" element={<div>Queue Home</div>} />
          <Route path="/instructions" element={<Instructions />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(
      await screen.findByText("System prompt instructions here"),
    ).toBeDefined();

    const backBtn = screen.getByRole("button", { name: "Back to Queue" });
    fireEvent.click(backBtn);
    expect(await screen.findByText("Queue Home")).toBeDefined();
  });

  it("handles fetch error in instructions", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: false,
      }),
    );

    render(
      <MemoryRouter>
        <Instructions />
      </MemoryRouter>,
    );

    expect(await screen.findByText(/Error:/)).toBeDefined();
  });
});

describe("ClaimDetail", () => {
  it("renders claim details successfully and back button", async () => {
    const mockClaim = {
      claim_id: "CLM-001",
      customer_id: "CUST-001",
      policy_id: "POL-001",
      status: "waiting",
      submitted_on: "2026-01-01",
      summary: "Flight delay",
      story: "My flight was delayed by 6 hours.",
      items: [{ description: "Meal", category: "food", amount: 25 }],
      documents: [],
    };

    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: () => Promise.resolve(mockClaim),
      }),
    );

    render(
      <MemoryRouter initialEntries={["/claims/CLM-001"]}>
        <Routes>
          <Route path="/" element={<div>Queue Home</div>} />
          <Route path="/claims/:id" element={<ClaimDetail />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByText("Claim Details: CLM-001")).toBeDefined();
    expect(screen.getByText("My flight was delayed by 6 hours.")).toBeDefined();

    const backBtn = screen.getByRole("button", { name: "Back to Queue" });
    fireEvent.click(backBtn);
    expect(await screen.findByText("Queue Home")).toBeDefined();
  });

  it("handles fetch error in claim detail", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: false,
      }),
    );

    render(
      <MemoryRouter initialEntries={["/claims/CLM-001"]}>
        <Routes>
          <Route path="/claims/:id" element={<ClaimDetail />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByText(/Error:/)).toBeDefined();
  });
});
