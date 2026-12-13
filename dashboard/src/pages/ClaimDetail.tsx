import { useAutoTriage } from "../App";
import React, { useCallback, useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import {
  approvePayout,
  ClaimRead,
  DecisionRead,
  getClaim,
  getHandlers,
  HandlerRead,
  runAgent,
} from "../api";
import { StatusBadge } from "../components/StatusBadge";

interface PolicyInfo {
  policy_id: string;
  plan: string;
  status: string;
  trip_destination?: string;
  trip_departs_on?: string;
  trip_returns_on?: string;
}

interface PlanInfo {
  plan: string;
  name: string;
  baggage_max: number | string;
  per_item_limit: number | string;
  emergency_medical_max: number | string;
  deductible: number | string;
}

interface CustomerInfo {
  customer_id: string;
  name: string;
  customer_since?: string;
  previous_claims?: unknown[];
}

type ClaimDetailData = ClaimRead & {
  story?: unknown;
  items?: unknown[];
};

async function fetchOptionalJson<T>(url: string): Promise<T | null> {
  try {
    const response = await fetch(url);
    if (!response.ok) return null;
    return (await response.json()) as T;
  } catch {
    return null;
  }
}

function formatMoney(value: unknown, digits = 2): string {
  if (value === null || value === undefined || value === "") return "—";
  const amount = Number(value);
  return Number.isFinite(amount) ? amount.toFixed(digits) : "—";
}

export function ClaimDetail() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { autoRunning, activeClaimId, runSingleClaim } = useAutoTriage();

  const [claim, setClaim] = useState<ClaimDetailData | null>(null);
  const [policy, setPolicy] = useState<PolicyInfo | null>(null);
  const [plan, setPlan] = useState<PlanInfo | null>(null);
  const [customer, setCustomer] = useState<CustomerInfo | null>(null);
  const [decision, setDecision] = useState<DecisionRead | null>(null);
  const [handlers, setHandlers] = useState<HandlerRead[]>([]);
  const [selectedHandler, setSelectedHandler] = useState<string>("");
  const [loading, setLoading] = useState<boolean>(true);
  const [running, setRunning] = useState<boolean>(false);
  const [btnHovered, setBtnHovered] = useState<boolean>(false);
  const [signingOff, setSigningOff] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(
    async (keepError = false) => {
      if (!id) {
        setError("Claim ID is missing.");
        setLoading(false);
        return;
      }

      if (!keepError) {
        setLoading(true);
        setError(null);
      }

      try {
        const [claimResponse, handlerList] = await Promise.all([
          getClaim(id),
          getHandlers().catch(() => [] as HandlerRead[]),
        ]);

        const claimData = claimResponse as ClaimDetailData;
        setClaim(claimData);
        setHandlers(handlerList);

        setSelectedHandler((currentHandler) => {
          if (
            currentHandler &&
            handlerList.some((handler) => handler.handler_id === currentHandler)
          ) {
            return currentHandler;
          }
          const seniorHandler = handlerList.find(
            (handler) => handler.can_approve_over_limit,
          );
          return seniorHandler?.handler_id ?? handlerList[0]?.handler_id ?? "";
        });

        const [decisionData, policyData, customerData] = await Promise.all([
          fetchOptionalJson<DecisionRead>(
            `/api/claims/${encodeURIComponent(id)}/decision`,
          ),
          fetchOptionalJson<PolicyInfo>(
            `/api/policies/${encodeURIComponent(claimData.policy_id)}`,
          ),
          fetchOptionalJson<CustomerInfo>(
            `/api/customers/${encodeURIComponent(claimData.customer_id)}`,
          ),
        ]);

        setDecision(decisionData);
        window.dispatchEvent(new Event("uc-claims-updated"));
        setPolicy(policyData);
        setCustomer(customerData);

        if (policyData?.plan) {
          const planData = await fetchOptionalJson<PlanInfo>(
            `/api/plans/${encodeURIComponent(policyData.plan)}`,
          );
          setPlan(planData);
        } else {
          setPlan(null);
        }
      } catch (err: unknown) {
        setError(err instanceof Error ? err.message : "Failed to load claim");
      } finally {
        setLoading(false);
      }
    },
    [id],
  );

  useEffect(() => {
    void loadData(true);
  }, [loadData]);

  const handleRunAgent = async () => {
    if (!id || running || autoRunning || activeClaimId === id) return;
    setRunning(true);
    setError(null);
    setClaim((prev) => (prev ? { ...prev, status: "in_progress" } : prev));
    try {
      await runSingleClaim(id);
      await loadData();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to run agent");
    } finally {
      setRunning(false);
    }
  };

  const handleSignOff = async (approved: boolean) => {
    if (!id || !selectedHandler || signingOff) return;

    setSigningOff(true);
    setError(null);

    try {
      await approvePayout(id, { handler_id: selectedHandler, approved });
      await loadData();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Sign-off failed");
    } finally {
      setSigningOff(false);
    }
  };

  useEffect(() => {
    const onSync = () => {
      if (claim?.status === "waiting" || claim?.status === "in_progress") {
        void loadData(true);
      }
    };
    window.addEventListener("uc-claim-completed", onSync);
    window.addEventListener("uc-claims-updated", onSync);
    return () => {
      window.removeEventListener("uc-claim-completed", onSync);
      window.removeEventListener("uc-claims-updated", onSync);
    };
  }, [claim?.status, loadData]);

  useEffect(() => {
    if (
      activeClaimId !== id &&
      (claim?.status === "waiting" || claim?.status === "in_progress")
    ) {
      void loadData(true);
    }
  }, [activeClaimId, id, claim?.status, loadData]);

  const isFinalized =
    claim?.status === "decided" || claim?.status === "waiting_signoff";
  const isRunning =
    !isFinalized &&
    (running || activeClaimId === id || claim?.status === "in_progress");
  const isAgentLocked =
    isRunning ||
    claim?.status === "decided" ||
    claim?.status === "waiting_signoff";
  const agentButtonLabel = isRunning
    ? "Running Agent..."
    : claim?.status === "waiting_signoff"
      ? "Awaiting Sign-off"
      : claim?.status === "decided"
        ? "Agent Completed"
        : "Run Agent";

  return (
    <div
      style={{
        padding: "2.25rem",
        color: "var(--text-primary)",
        maxWidth: "1360px",
        margin: "0 auto",
      }}
    >
      <header
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          marginBottom: "2rem",
          flexWrap: "wrap",
          gap: "1rem",
        }}
      >
        <div>
          <h1
            style={{
              fontSize: "2rem",
              fontWeight: 700,
              margin: 0,
              color: "var(--text-primary)",
            }}
          >
            {id}
          </h1>
          <p style={{ margin: "0.4rem 0 0 0", color: "var(--text-secondary)" }}>
            Filing overview &amp; coverage assessment
          </p>
        </div>

        <div style={{ display: "flex", gap: "0.75rem", flexWrap: "wrap" }}>
          <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
          <button
            type="button"
            onClick={() => void handleRunAgent()}
            onMouseEnter={() => {
              setBtnHovered(true);
            }}
            onMouseLeave={() => {
              setBtnHovered(false);
            }}
            disabled={Boolean(isAgentLocked) || loading}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "0.5rem",
              backgroundColor: isRunning
                ? btnHovered
                  ? "rgba(92, 105, 148, 0.62)"
                  : "rgba(92, 105, 148, 0.74)"
                : isAgentLocked || loading
                  ? "var(--text-secondary)"
                  : btnHovered
                    ? "#0E7490"
                    : "#118AB2",
              color: "#FFFFFF",
              border: "none",
              padding: "0.55rem 1.25rem",
              borderRadius: "6px",
              cursor: isAgentLocked || loading ? "not-allowed" : "pointer",
              fontWeight: 600,
              transition: "background-color 0.2s ease",
            }}
          >
            {isRunning && (
              <span
                aria-hidden="true"
                style={{
                  width: "14px",
                  height: "14px",
                  border: "2px solid rgba(255,255,255,0.4)",
                  borderTopColor: "#FFFFFF",
                  borderRadius: "50%",
                  display: "inline-block",
                  animation: "spin 0.8s linear infinite",
                }}
              />
            )}
            {agentButtonLabel}
          </button>

          <button
            type="button"
            onClick={() => void navigate("/")}
            style={{
              backgroundColor: "var(--text-primary)",
              color: "var(--bg-canvas)",
              border: "none",
              padding: "0.55rem 1.1rem",
              borderRadius: "6px",
              cursor: "pointer",
              fontWeight: 600,
            }}
          >
            Back to Register
          </button>
        </div>
      </header>

      {loading && (
        <p style={{ color: "var(--text-secondary)" }}>
          Loading claim details...
        </p>
      )}
      {error &&
        claim?.status !== "decided" &&
        claim?.status !== "waiting_signoff" && (
          <p style={{ color: "#EF476F", fontWeight: 600 }}>Error: {error}</p>
        )}

      {claim && (
        <div
          style={{ display: "flex", flexDirection: "column", gap: "1.5rem" }}
        >
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))",
              gap: "1.25rem",
            }}
          >
            <div
              className="uc-card"
              style={{
                padding: "1.5rem",
                borderRadius: "12px",
              }}
            >
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  marginBottom: "1rem",
                }}
              >
                <h2 style={{ margin: 0, fontSize: "1.15rem" }}>
                  Filing Summary
                </h2>
                <StatusBadge
                  status={isRunning ? "in_progress" : claim.status}
                  decision={decision?.decision}
                />
              </div>
              <p>
                <strong>Category:</strong>{" "}
                {String(claim.claim_type || "")
                  .replace(/_/g, " ")
                  .replace(/\b\w/g, (l) => l.toUpperCase())}
              </p>
              <p>
                <strong>Claimed:</strong> $
                {formatMoney(
                  (claim as Record<string, unknown>).claim_amount ??
                    claim.amount ??
                    (Array.isArray(claim.items)
                      ? claim.items.reduce(
                          (acc: number, it: unknown) =>
                            acc +
                            Number(
                              (it as Record<string, unknown>)?.amount ?? 0,
                            ),
                          0,
                        )
                      : null),
                )}
              </p>
              <p>
                <strong>Filed:</strong> {claim.submitted_on}
              </p>
              <p style={{ marginBottom: 0 }}>
                <strong>Summary:</strong> {claim.summary}
              </p>
            </div>

            <div
              className="uc-card"
              style={{
                padding: "1.5rem",
                borderRadius: "12px",
              }}
            >
              <h2 style={{ margin: "0 0 1rem 0", fontSize: "1.15rem" }}>
                Policy &amp; Plan Coverage
              </h2>
              <p>
                <strong>Policy:</strong> {claim.policy_id}
                {policy?.status ? ` (${policy.status})` : ""}
              </p>
              {plan && (
                <p>
                  <strong>Plan:</strong> {plan.name} (Deductible: $
                  {formatMoney(plan.deductible, 0)})
                </p>
              )}
              {plan && (
                <p style={{ marginBottom: 0 }}>
                  <strong>Limits:</strong> Medical $
                  {formatMoney(plan.medical_max, 0)} | Baggage $
                  {formatMoney(plan.baggage_max, 0)} (Per-item $
                  {formatMoney(plan.per_item_limit, 0)})
                </p>
              )}
            </div>

            <div
              className="uc-card"
              style={{
                padding: "1.5rem",
                borderRadius: "12px",
              }}
            >
              <h2 style={{ margin: "0 0 1rem 0", fontSize: "1.15rem" }}>
                Policyholder Profile
              </h2>
              <p>
                <strong>Name:</strong>{" "}
                {customer
                  ? `${customer.name} (${claim.customer_id})`
                  : claim.customer_id}
              </p>
              {customer?.customer_since && (
                <p>
                  <strong>Member Since:</strong> {customer.customer_since}
                </p>
              )}
              {customer && (
                <p style={{ marginBottom: 0 }}>
                  <strong>Prior Claims:</strong>{" "}
                  {Array.isArray(customer.previous_claims)
                    ? customer.previous_claims.length
                    : 0}
                </p>
              )}
            </div>
          </div>

          {claim.status === "waiting_signoff" && (
            <div
              className="uc-card"
              style={{
                padding: "1.5rem",
                borderRadius: "12px",
                borderLeft: "4px solid #FFD166 !important",
              }}
            >
              <h2 style={{ margin: "0 0 1rem 0", fontSize: "1.25rem" }}>
                Handler Sign-off Required
              </h2>
              <div
                style={{
                  display: "flex",
                  gap: "1rem",
                  alignItems: "center",
                  flexWrap: "wrap",
                }}
              >
                <label htmlFor="handler-select" style={{ fontWeight: 600 }}>
                  Approving handler
                </label>
                <select
                  id="handler-select"
                  value={selectedHandler}
                  onChange={(event) => {
                    setSelectedHandler(event.target.value);
                  }}
                  disabled={signingOff || handlers.length === 0}
                  style={{
                    minWidth: "220px",
                    padding: "0.55rem 0.75rem",
                    borderRadius: "6px",
                    border: "1px solid var(--border-subtle)",
                    backgroundColor: "var(--bg-card-subtle)",
                    color: "var(--text-primary)",
                  }}
                >
                  {handlers.length > 0 ? (
                    handlers.map((handler) => (
                      <option
                        key={handler.handler_id}
                        value={handler.handler_id}
                      >
                        {handler.name} ({handler.role})
                      </option>
                    ))
                  ) : (
                    <option value="">No handlers available</option>
                  )}
                </select>

                <button
                  type="button"
                  onClick={() => void handleSignOff(true)}
                  disabled={
                    signingOff || !selectedHandler || handlers.length === 0
                  }
                  style={{
                    backgroundColor: "#06D6A0",
                    color: "#073B4C",
                    border: "none",
                    padding: "0.55rem 1.1rem",
                    borderRadius: "6px",
                    cursor:
                      signingOff || !selectedHandler || handlers.length === 0
                        ? "not-allowed"
                        : "pointer",
                    opacity:
                      signingOff || !selectedHandler || handlers.length === 0
                        ? 0.65
                        : 1,
                    fontWeight: 600,
                  }}
                >
                  {signingOff ? "Processing..." : "Approve Payout"}
                </button>

                <button
                  type="button"
                  onClick={() => void handleSignOff(false)}
                  disabled={
                    signingOff || !selectedHandler || handlers.length === 0
                  }
                  style={{
                    backgroundColor: "#EF476F",
                    color: "#FFFFFF",
                    border: "none",
                    padding: "0.55rem 1.1rem",
                    borderRadius: "6px",
                    cursor:
                      signingOff || !selectedHandler || handlers.length === 0
                        ? "not-allowed"
                        : "pointer",
                    opacity:
                      signingOff || !selectedHandler || handlers.length === 0
                        ? 0.65
                        : 1,
                    fontWeight: 600,
                  }}
                >
                  {signingOff ? "Processing..." : "Decline Payout"}
                </button>
              </div>
              {handlers.length === 0 && (
                <p style={{ color: "#B45309", marginBottom: 0 }}>
                  No handlers could be loaded. Payout sign-off is unavailable.
                </p>
              )}
            </div>
          )}
          <div
            style={{
              display: "grid",
              gridTemplateColumns:
                decision &&
                (claim.status === "decided" ||
                  claim.status === "waiting_signoff")
                  ? "repeat(auto-fit, minmax(360px, 1fr))"
                  : "1fr",
              gap: "1.25rem",
              alignItems: "stretch",
            }}
          >
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                gap: "1.25rem",
              }}
            >
              <div
                className="uc-card"
                style={{
                  padding: "1.5rem",
                  borderRadius: "12px",
                }}
              >
                <h2 style={{ margin: "0 0 1rem 0", fontSize: "1.25rem" }}>
                  Incident Narrative
                </h2>
                <p
                  style={{
                    margin: 0,
                    lineHeight: 1.65,
                    whiteSpace: "pre-wrap",
                  }}
                >
                  {typeof claim.story === "string" && claim.story.trim()
                    ? claim.story
                    : "No claim story provided."}
                </p>
              </div>
              {Array.isArray(claim.items) && claim.items.length > 0 && (
                <div
                  className="uc-card"
                  style={{
                    padding: "1.5rem",
                    borderRadius: "12px",
                  }}
                >
                  <h2 style={{ margin: "0 0 1rem 0", fontSize: "1.25rem" }}>
                    Claimed Items
                  </h2>
                  <div
                    style={{
                      display: "flex",
                      flexDirection: "column",
                      gap: "0.6rem",
                    }}
                  >
                    {claim.items.map((rawItem, index) => {
                      const item =
                        rawItem !== null && typeof rawItem === "object"
                          ? (rawItem as Record<string, unknown>)
                          : {};
                      const rawCategory = item.category ?? "general";
                      const category = String(rawCategory)
                        .replace(/_/g, " ")
                        .replace(/\b\w/g, (letter) => letter.toUpperCase());
                      const labelCandidate = [
                        item.item,
                        item.description,
                        item.name,
                      ].find(
                        (value) =>
                          typeof value === "string" && value.trim().length > 0,
                      );
                      const itemLabel =
                        typeof labelCandidate === "string"
                          ? labelCandidate
                          : category;
                      const itemKey =
                        item.id !== undefined && item.id !== null
                          ? `${String(item.id)}-${index}`
                          : `${category}-${index}`;

                      return (
                        <div
                          key={itemKey}
                          style={{
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "center",
                            gap: "1rem",
                            flexWrap: "wrap",
                            padding: "0.7rem 1rem",
                            backgroundColor: "var(--bg-card-subtle)",
                            borderRadius: "8px",
                            border: "1px solid var(--border-subtle)",
                          }}
                        >
                          <div
                            style={{
                              display: "flex",
                              alignItems: "center",
                              gap: "0.75rem",
                              flexWrap: "wrap",
                            }}
                          >
                            <strong style={{ color: "var(--text-primary)" }}>
                              {itemLabel}
                            </strong>
                            <span
                              style={{
                                backgroundColor: "rgba(56, 189, 248, 0.14)",
                                color: "var(--kpi-resolved)",
                                fontSize: "0.75rem",
                                fontWeight: 600,
                                padding: "0.2rem 0.6rem",
                                borderRadius: "999px",
                              }}
                            >
                              {category}
                            </span>
                          </div>
                          <strong
                            style={{
                              color: "var(--text-primary)",
                              fontVariantNumeric: "tabular-nums",
                            }}
                          >
                            ${formatMoney(item.amount)}
                          </strong>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
            {decision &&
              (claim.status === "decided" ||
                claim.status === "waiting_signoff") && (
                <div
                  className="uc-card"
                  style={{
                    padding: "1.5rem",
                    borderRadius: "12px",
                    borderLeft: "4px solid #06D6A0 !important",
                  }}
                >
                  <h2 style={{ margin: "0 0 1rem 0", fontSize: "1.25rem" }}>
                    Agent Decision
                  </h2>
                  <p>
                    <strong>Decision:</strong>{" "}
                    {String(decision.decision).toUpperCase()}
                  </p>
                  <p>
                    <strong>Payout:</strong> ${formatMoney(decision.payout)}
                  </p>
                  <p>
                    <strong>Policy Section:</strong> {decision.policy_section}
                  </p>
                  <p>
                    <strong>Explanation:</strong> {decision.explanation}
                  </p>
                </div>
              )}
          </div>
        </div>
      )}
    </div>
  );
}
