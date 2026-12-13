import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useNavigate } from "react-router-dom";
import { ClaimSummary, getClaims } from "../api";
import { useAutoTriage } from "../App";
import { DecisionBadge, StatusBadge } from "../components/StatusBadge";

const FILTER_OPTIONS = [
  "",
  "waiting",
  "in_progress",
  "waiting_signoff",
  "decided",
] as const;
type KpiKey = "intake" | "waiting" | "active" | "decided";
type DecisionOutcome = "approved" | "declined" | null;

type KpiBar = {
  label: string;
  count: number;
  color: string;
  grad: string;
  glow: string;
};

type KpiModalConfig = {
  title: string;
  subtitle: string;
  loopCount: number;
  loopColor: string;
  bars: KpiBar[];
};

/** Reads a decision outcome only when the claims API actually provides one. */
function getDecisionOutcome(claim: ClaimSummary): DecisionOutcome {
  const record = claim as unknown as Record<string, unknown>;
  const candidates = [
    record.decision_outcome,
    record.decision,
    record.outcome,
    record.final_decision,
    record.decision_result,
  ];

  for (const candidate of candidates) {
    let value: unknown = candidate;

    if (value && typeof value === "object" && !Array.isArray(value)) {
      const nested = value as Record<string, unknown>;
      value =
        nested.decision ?? nested.outcome ?? nested.result ?? nested.status;
    }

    if (typeof value !== "string") continue;
    const normalized = value
      .trim()
      .toLowerCase()
      .replace(/[\s-]+/g, "_");

    if (
      ["approved", "approve", "accepted", "paid", "payout_approved"].includes(
        normalized,
      )
    ) {
      return "approved";
    }
    if (
      ["declined", "decline", "rejected", "denied", "payout_declined"].includes(
        normalized,
      )
    ) {
      return "declined";
    }
  }

  return null;
}

export function Queue() {
  const [claims, setClaims] = useState<ClaimSummary[]>([]);
  const [allClaims, setAllClaims] = useState<ClaimSummary[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [filterStatus, setFilterStatus] = useState<string>("");
  const [selectedKpi, setSelectedKpi] = useState<KpiKey | null>(null);
  const [pillStyle, setPillStyle] = useState<{ left: number; width: number }>({
    left: 0,
    width: 0,
  });

  const tabContainerRef = useRef<HTMLDivElement | null>(null);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const refreshSequenceRef = useRef<number>(0);
  const navigate = useNavigate();
  const {
    autoRunning,
    autoStopRequested,
    activeClaimId,
    autoError,
    toggleAutoTriage,
  } = useAutoTriage();

  const refreshQueue = useCallback(
    async (showLoading = false) => {
      const requestId = ++refreshSequenceRef.current;
      try {
        const allClaimsPromise = getClaims();
        const filteredClaimsPromise = filterStatus
          ? getClaims(filterStatus)
          : allClaimsPromise;
        const [fullData, filteredData] = await Promise.all([
          allClaimsPromise,
          filteredClaimsPromise,
        ]);

        // Ignore stale responses when a newer filter or polling request has started.
        if (requestId !== refreshSequenceRef.current) return;
        setAllClaims(fullData);
        setClaims(filteredData);
        setError(null);
      } catch (err: unknown) {
        if (requestId !== refreshSequenceRef.current) return;
        setError(err instanceof Error ? err.message : "Failed to load claims");
      } finally {
        if (requestId === refreshSequenceRef.current) setLoading(false);
      }
    },
    [filterStatus],
  );

  useEffect(() => {
    window.scrollTo(0, window.scrollY);
    void refreshQueue(true);
  }, [refreshQueue]);

  useEffect(() => {
    void refreshQueue();
    if (!autoRunning && !activeClaimId) return;
    const poll = window.setInterval(refreshQueue, 500);
    return () => window.clearInterval(poll);
  }, [autoRunning, activeClaimId, refreshQueue]);

  useLayoutEffect(() => {
    const container = tabContainerRef.current;
    const optionIndex = FILTER_OPTIONS.indexOf(
      filterStatus as (typeof FILTER_OPTIONS)[number],
    );
    const activeButton = tabRefs.current[optionIndex >= 0 ? optionIndex : 0];
    if (!container || !activeButton) return;

    const updatePillPosition = () => {
      const containerRect = container.getBoundingClientRect();
      const buttonRect = activeButton.getBoundingClientRect();
      const nextLeft =
        buttonRect.left - containerRect.left + container.scrollLeft;
      const nextWidth = buttonRect.width;

      setPillStyle((current) => {
        if (
          Math.abs(current.left - nextLeft) < 0.5 &&
          Math.abs(current.width - nextWidth) < 0.5
        ) {
          return current;
        }
        return { left: nextLeft, width: nextWidth };
      });
    };

    updatePillPosition();
    window.addEventListener("resize", updatePillPosition);

    let resizeObserver: ResizeObserver | undefined;
    if (typeof ResizeObserver !== "undefined") {
      resizeObserver = new ResizeObserver(updatePillPosition);
      resizeObserver.observe(container);
      resizeObserver.observe(activeButton);
    }

    return () => {
      window.removeEventListener("resize", updatePillPosition);
      resizeObserver?.disconnect();
    };
  }, [filterStatus]);

  useEffect(() => {
    if (!selectedKpi) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setSelectedKpi(null);
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [selectedKpi]);

  const displayAllClaims = useMemo(
    () =>
      activeClaimId
        ? allClaims.map((c) =>
            c.claim_id === activeClaimId &&
            (c.status === "waiting" || c.status === "in_progress")
              ? { ...c, status: "in_progress" }
              : c.status === "in_progress" && autoRunning
                ? { ...c, status: "waiting" }
                : c,
          )
        : allClaims,
    [allClaims, activeClaimId, autoRunning],
  );

  const displayClaims = useMemo(
    () =>
      activeClaimId
        ? claims
            .map((c) =>
              c.claim_id === activeClaimId &&
              (c.status === "waiting" || c.status === "in_progress")
                ? { ...c, status: "in_progress" }
                : c.status === "in_progress" && autoRunning
                  ? { ...c, status: "waiting" }
                  : c,
            )
            .filter((c) => !filterStatus || c.status === filterStatus)
        : claims,
    [claims, activeClaimId, autoRunning, filterStatus],
  );

  const waitingCount = displayAllClaims.filter(
    (claim) => claim.status === "waiting",
  ).length;
  const inProgressCount = displayAllClaims.filter(
    (claim) => claim.status === "in_progress",
  ).length;
  const signoffCount = displayAllClaims.filter(
    (claim) => claim.status === "waiting_signoff",
  ).length;
  const activeCount = inProgressCount + signoffCount;
  const decidedClaims = displayAllClaims.filter(
    (claim) => claim.status === "decided",
  );
  const decidedCount = decidedClaims.length;
  const approvedCount = decidedClaims.filter(
    (claim) => getDecisionOutcome(claim) === "approved",
  ).length;
  const declinedCount = decidedClaims.filter(
    (claim) => getDecisionOutcome(claim) === "declined",
  ).length;
  const outcomeUnavailableCount = Math.max(
    0,
    decidedCount - approvedCount - declinedCount,
  );
  const completionPct =
    displayAllClaims.length > 0
      ? Math.round((decidedCount / displayAllClaims.length) * 100)
      : 0;

  const totalForChart = displayAllClaims.length;
  const radius = 52;
  const circumference = 2 * Math.PI * radius;

  const kpiModalConfig: KpiModalConfig | null = selectedKpi
    ? selectedKpi === "intake"
      ? {
          title: "Total Intake Breakdown",
          subtitle: "All registered claims in the active ledger",
          loopCount: displayAllClaims.length,
          loopColor: "#94A3B8",
          bars: [
            {
              label: "REGISTERED CLAIMS",
              count: displayAllClaims.length,
              color: "#64748B",
              grad: "linear-gradient(90deg, #64748B 0%, #94A3B8 100%)",
              glow: "rgba(148, 163, 184, 0.65)",
            },
          ],
        }
      : selectedKpi === "waiting"
        ? {
            title: "Awaiting Triage Breakdown",
            subtitle: "Claims queued for automated LLM evaluation",
            loopCount: waitingCount,
            loopColor: "#06D6A0",
            bars: [
              {
                label: "WAITING IN QUEUE",
                count: waitingCount,
                color: "var(--kpi-waiting)",
                grad: "linear-gradient(90deg, #059669 0%, #06D6A0 100%)",
                glow: "rgba(6, 214, 160, 0.65)",
              },
            ],
          }
        : selectedKpi === "active"
          ? {
              title: "In Progress & Sign-Off",
              subtitle: "Live agent evaluations and senior handler escalations",
              loopCount: activeCount,
              loopColor: "#F59E0B",
              bars: [
                {
                  label: "IN PROGRESS",
                  count: inProgressCount,
                  color: "#F59E0B",
                  grad: "linear-gradient(90deg, #D97706 0%, #FBBF24 100%)",
                  glow: "rgba(245, 158, 11, 0.7)",
                },
                {
                  label: "WAITING FOR SIGN-OFF",
                  count: signoffCount,
                  color: "#8B5CF6",
                  grad: "linear-gradient(90deg, #7C3AED 0%, #A78BFA 100%)",
                  glow: "rgba(139, 92, 246, 0.7)",
                },
              ],
            }
          : {
              title: "Decided Claims Breakdown",
              subtitle:
                "Completed determinations by final outcome, where available",
              loopCount: decidedCount,
              loopColor: "#38BDF8",
              bars: [
                {
                  label: "APPROVED",
                  count: approvedCount,
                  color: "#0EA5E9",
                  grad: "linear-gradient(90deg, #0284C7 0%, #38BDF8 100%)",
                  glow: "rgba(56, 189, 248, 0.7)",
                },
                {
                  label: "DECLINED",
                  count: declinedCount,
                  color: "#E11D48",
                  grad: "linear-gradient(90deg, #BE123C 0%, #FB7185 100%)",
                  glow: "rgba(244, 63, 94, 0.7)",
                },
                ...(outcomeUnavailableCount > 0
                  ? [
                      {
                        label: "REFERRED",
                        count: outcomeUnavailableCount,
                        color: "#F59E0B",
                        grad: "linear-gradient(90deg, #D97706 0%, #FBBF24 100%)",
                        glow: "rgba(245, 158, 11, 0.7)",
                      },
                    ]
                  : []),
              ],
            }
    : null;

  const ratio =
    totalForChart > 0 && kpiModalConfig
      ? Math.min(1, Math.max(0, kpiModalConfig.loopCount / totalForChart))
      : 0;
  const dashOffset = circumference * (1 - ratio);

  const openClaim = (claimId: string) => {
    void navigate(`/claims/${encodeURIComponent(claimId)}`);
  };

  const selectKpi = (key: KpiKey) => setSelectedKpi(key);

  const kpiButtonStyle: React.CSSProperties = {
    display: "block",
    width: "100%",
    minWidth: 0,
    padding: "1.35rem 1.55rem",
    border: "1px solid var(--border-subtle, #E2E8F0)",
    borderRadius: "14px",
    background: "var(--bg-surface, #FFFFFF)",
    color: "var(--text-primary, #073B4C)",
    textAlign: "left",
    cursor: "pointer",
    boxShadow: "0 4px 16px rgba(15, 23, 42, 0.045)",
    transition:
      "transform 0.2s ease, box-shadow 0.2s ease, border-color 0.2s ease",
  };

  return (
    <div
      style={{
        padding: "2.25rem 3.25rem",
        color: "var(--text-primary, #0F172A)",
        maxWidth: "1380px",
        margin: "0 auto",
      }}
    >
      <header
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "flex-end",
          marginBottom: "2rem",
          flexWrap: "wrap",
          gap: "1rem",
        }}
      >
        <div>
          <div
            style={{
              fontSize: "0.75rem",
              fontWeight: 700,
              textTransform: "uppercase",
              letterSpacing: "0.08em",
              color: "#0284C7",
              marginBottom: "0.35rem",
            }}
          >
            Adjuster Workspace
          </div>
          <h1
            style={{
              fontSize: "2.05rem",
              fontWeight: 700,
              margin: 0,
              letterSpacing: "-0.025em",
              color: "var(--text-primary, #073B4C)",
            }}
          >
            Claims Register
          </h1>
        </div>

        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: "0.75rem",
            flexWrap: "wrap",
          }}
        >
          <button
            type="button"
            onClick={() => {
              void toggleAutoTriage();
            }}
            disabled={!autoRunning && waitingCount === 0}
            disabled={!autoRunning && waitingCount === 0}
            disabled={autoStopRequested}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "0.55rem",
              background: autoRunning
                ? "linear-gradient(135deg, #EF476F 0%, #D90429 100%)"
                : "linear-gradient(135deg, #06D6A0 0%, #118AB2 100%)",
              color: autoRunning ? "#FFFFFF" : "#04222D",
              border: "none",
              padding: "0.6rem 1.2rem",
              borderRadius: "8px",
              cursor: autoStopRequested ? "wait" : "pointer",
              fontWeight: 700,
              fontSize: "0.88rem",
              boxShadow: autoRunning
                ? "0 0 20px rgba(239, 71, 111, 0.45)"
                : "0 0 20px rgba(6, 214, 160, 0.35)",
              opacity: autoStopRequested ? 0.75 : 1,
            }}
          >
            {autoStopRequested
              ? "Stopping…"
              : autoRunning
                ? "Stop"
                : "Run All Waiting"}
          </button>

          <button
            type="button"
            onClick={() => {
              void navigate("/instructions");
            }}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "0.55rem",
              backgroundColor: "var(--bg-surface, #FFFFFF)",
              color: "var(--text-primary, #073B4C)",
              border: "1px solid var(--border-subtle, #CBD5E1)",
              padding: "0.6rem 1.15rem",
              borderRadius: "8px",
              cursor: "pointer",
              fontWeight: 600,
              fontSize: "0.88rem",
            }}
          >
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.1"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
              <path d="M12 8v4" />
              <path d="M12 16h.01" />
            </svg>
            Policy Guidelines
          </button>
        </div>
      </header>

      {autoRunning && (
        <div
          role="status"
          aria-live="polite"
          style={{
            marginBottom: "1rem",
            padding: "0.7rem 0.95rem",
            borderRadius: "9px",
            border: "1px solid rgba(6, 214, 160, 0.3)",
            background: "rgba(6, 214, 160, 0.09)",
            color: "var(--text-primary, #073B4C)",
            fontSize: "0.84rem",
          }}
        >
          {autoStopRequested
            ? "Auto-triage will stop after the current operation finishes."
            : activeClaimId
              ? `Currently processing claim ${activeClaimId}.`
              : "Advancing to next claim in queue..."}
        </div>
      )}

      <section
        aria-label="Claims overview"
        className="uc-kpi-card"
        style={{ marginBottom: "1.75rem", background: "transparent" }}
      >
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
            gap: "1.15rem",
          }}
        >
          <div style={{ ...kpiButtonStyle, cursor: "default" }}>
            <div
              style={{
                display: "flex",
                alignItems: "center",
                color: "var(--text-secondary)",
                fontSize: "0.8rem",
                fontWeight: 600,
              }}
            >
              <span
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "0.5rem",
                }}
              >
                <span
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    width: "30px",
                    height: "30px",
                    borderRadius: "8px",
                    background:
                      "linear-gradient(135deg, rgba(148, 163, 184, 0.24) 0%, rgba(56, 189, 248, 0.18) 100%)",
                    border: "1px solid rgba(148, 163, 184, 0.36)",
                    boxShadow: "0 0 14px rgba(56, 189, 248, 0.24)",
                  }}
                >
                  <svg
                    width="16"
                    height="16"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.1"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path
                      d="M12 2L2 7l10 5 10-5-10-5z"
                      fill="currentColor"
                      fillOpacity="0.2"
                    />
                    <path d="M2 17l10 5 10-5" />
                    <path d="M2 12l10 5 10-5" />
                  </svg>
                </span>
                <span>TOTAL INTAKE</span>
              </span>
            </div>
            <div
              style={{
                fontSize: "2.15rem",
                fontWeight: 700,
                color: "var(--kpi-intake)",
                marginTop: "0.55rem",
                fontVariantNumeric: "tabular-nums",
              }}
            >
              {displayAllClaims.length}
            </div>
          </div>

          <button
            type="button"
            aria-haspopup="dialog"
            aria-expanded={selectedKpi === "waiting"}
            onClick={() => selectKpi("waiting")}
            style={kpiButtonStyle}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                color: "var(--text-secondary, #64748B)",
                fontSize: "0.8rem",
                fontWeight: 600,
              }}
            >
              <span
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "0.5rem",
                }}
              >
                <span
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    width: "30px",
                    height: "30px",
                    borderRadius: "8px",
                    background:
                      "linear-gradient(135deg, rgba(6, 214, 160, 0.26) 0%, rgba(5, 150, 105, 0.16) 100%)",
                    border: "1px solid rgba(6, 214, 160, 0.44)",
                    boxShadow: "0 0 14px rgba(6, 214, 160, 0.32)",
                  }}
                >
                  <svg
                    width="16"
                    height="16"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="#06D6A0"
                    strokeWidth="2.1"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <circle
                      cx="12"
                      cy="12"
                      r="9"
                      fill="#06D6A0"
                      fillOpacity="0.22"
                    />
                    <polyline points="12 7 12 12 15.5 14" stroke="#06D6A0" />
                    <circle cx="12" cy="12" r="1.5" fill="#06D6A0" />
                  </svg>
                </span>
                <span>AWAITING TRIAGE</span>
              </span>
              <span
                style={{
                  color: "var(--kpi-waiting, #059669)",
                  fontVariantNumeric: "tabular-nums",
                }}
              >
                {waitingCount}
              </span>
            </div>
            <div
              style={{
                fontSize: "2rem",
                fontWeight: 700,
                color: "var(--kpi-waiting, #059669)",
                marginTop: "0.35rem",
                fontVariantNumeric: "tabular-nums",
              }}
            >
              {waitingCount} / {displayAllClaims.length}
            </div>
            <div
              className="uc-gel-vial"
              style={{
                width: "100%",
                height: "7px",
                borderRadius: "999px",
                marginTop: "0.65rem",
                overflow: "hidden",
                background: "rgba(6, 214, 160, 0.12)",
              }}
            >
              <div
                style={{
                  width: `${displayAllClaims.length > 0 ? Math.round((waitingCount / displayAllClaims.length) * 100) : 0}%`,
                  height: "100%",
                  background:
                    "linear-gradient(90deg, #059669 0%, #06D6A0 100%)",
                  borderRadius: "999px",
                  boxShadow:
                    waitingCount > 0
                      ? "0 0 10px rgba(6, 214, 160, 0.65)"
                      : "none",
                  transition: "width 0.45s cubic-bezier(0.22, 1, 0.36, 1)",
                }}
              />
            </div>
          </button>

          <button
            type="button"
            aria-haspopup="dialog"
            aria-expanded={selectedKpi === "active"}
            onClick={() => selectKpi("active")}
            style={kpiButtonStyle}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                color: "var(--text-secondary, #64748B)",
                fontSize: "0.8rem",
                fontWeight: 600,
              }}
            >
              <span
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "0.5rem",
                }}
              >
                <span
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    width: "30px",
                    height: "30px",
                    borderRadius: "8px",
                    background:
                      "linear-gradient(135deg, rgba(245, 158, 11, 0.26) 0%, rgba(217, 119, 6, 0.18) 100%)",
                    border: "1px solid rgba(245, 158, 11, 0.44)",
                    boxShadow: "0 0 14px rgba(245, 158, 11, 0.3)",
                  }}
                >
                  <svg
                    width="16"
                    height="16"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="#F59E0B"
                    strokeWidth="2.1"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <polygon
                      points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"
                      fill="#F59E0B"
                      fillOpacity="0.25"
                    />
                  </svg>
                </span>
                <span>IN PROGRESS / SIGN-OFF</span>
              </span>
              <span
                style={{ color: "#F59E0B", fontVariantNumeric: "tabular-nums" }}
              >
                {activeCount}
              </span>
            </div>
            <div
              style={{
                fontSize: "2rem",
                fontWeight: 700,
                color: "#F59E0B",
                marginTop: "0.35rem",
                fontVariantNumeric: "tabular-nums",
              }}
            >
              {activeCount} / {displayAllClaims.length}
            </div>
            <div
              className="uc-gel-vial"
              style={{
                width: "100%",
                height: "7px",
                borderRadius: "999px",
                marginTop: "0.65rem",
                overflow: "hidden",
                background: "rgba(245, 158, 11, 0.12)",
              }}
            >
              <div
                style={{
                  width: `${displayAllClaims.length > 0 ? Math.round((activeCount / displayAllClaims.length) * 100) : 0}%`,
                  height: "100%",
                  background:
                    "linear-gradient(90deg, #D97706 0%, #F59E0B 100%)",
                  borderRadius: "999px",
                  boxShadow:
                    activeCount > 0
                      ? "0 0 10px rgba(245, 158, 11, 0.65)"
                      : "none",
                  transition: "width 0.45s cubic-bezier(0.22, 1, 0.36, 1)",
                }}
              />
            </div>
          </button>

          <button
            type="button"
            aria-haspopup="dialog"
            aria-expanded={selectedKpi === "decided"}
            onClick={() => selectKpi("decided")}
            style={kpiButtonStyle}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                color: "var(--text-secondary, #64748B)",
                fontSize: "0.8rem",
                fontWeight: 600,
              }}
            >
              <span
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "0.5rem",
                }}
              >
                <span
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    width: "30px",
                    height: "30px",
                    borderRadius: "8px",
                    background:
                      "linear-gradient(135deg, rgba(139, 92, 246, 0.24) 0%, rgba(109, 40, 217, 0.16) 100%)",
                    border: "1px solid rgba(139, 92, 246, 0.45)",
                    boxShadow: "0 0 14px rgba(139, 92, 246, 0.32)",
                  }}
                >
                  <svg
                    width="16"
                    height="16"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="#8B5CF6"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" />
                    <polyline points="22 4 12 14.01 9 11.01" />
                  </svg>
                </span>
                <span>DECIDED</span>
              </span>
              <span
                style={{
                  color: "#8B5CF6",
                  fontWeight: 700,
                  fontVariantNumeric: "tabular-nums",
                }}
              >
                {decidedCount}
              </span>
            </div>
            <div
              style={{
                fontSize: "2rem",
                fontWeight: 700,
                color: "#8B5CF6",
                marginTop: "0.35rem",
                fontVariantNumeric: "tabular-nums",
              }}
            >
              {decidedCount} / {displayAllClaims.length}
            </div>
            <div
              className="uc-gel-vial"
              style={{
                width: "100%",
                height: "7px",
                borderRadius: "999px",
                marginTop: "0.65rem",
                overflow: "hidden",
                background: "rgba(139, 92, 246, 0.12)",
              }}
            >
              <div
                style={{
                  width: `${completionPct}%`,
                  height: "100%",
                  background:
                    "linear-gradient(90deg, #7C3AED 0%, #A78BFA 100%)",
                  borderRadius: "999px",
                  boxShadow:
                    decidedCount > 0
                      ? "0 0 10px rgba(139, 92, 246, 0.65)"
                      : "none",
                  transition: "width 0.45s cubic-bezier(0.22, 1, 0.36, 1)",
                }}
              />
            </div>
          </button>
        </div>
      </section>

      {selectedKpi && kpiModalConfig && (
        <div
          className="uc-kpi-modal-backdrop"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setSelectedKpi(null);
          }}
        >
          <div
            className="uc-kpi-modal-card"
            role="dialog"
            aria-modal="true"
            aria-labelledby="uc-kpi-modal-title"
            aria-describedby="uc-kpi-modal-subtitle"
            onMouseDown={(event) => event.stopPropagation()}
            style={{
              backgroundColor: "var(--bg-surface)",
              color: "var(--text-primary)",
              border: "1px solid var(--border-subtle)",
            }}
          >
            <button
              type="button"
              aria-label="Close popup"
              onClick={() => setSelectedKpi(null)}
              style={{
                position: "absolute",
                top: "1.1rem",
                right: "1.15rem",
                width: "34px",
                height: "34px",
                borderRadius: "8px",
                border: "1px solid var(--border-subtle)",
                backgroundColor: "var(--bg-card-subtle)",
                color: "var(--text-primary)",
                fontSize: "1.2rem",
                fontWeight: 700,
                cursor: "pointer",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              ×
            </button>

            <div style={{ paddingRight: "2.5rem", marginBottom: "1.4rem" }}>
              <h2
                id="uc-kpi-modal-title"
                style={{
                  margin: 0,
                  fontSize: "1.22rem",
                  fontWeight: 700,
                  color: "var(--text-primary)",
                }}
              >
                {kpiModalConfig.title}
              </h2>
              <p
                id="uc-kpi-modal-subtitle"
                style={{
                  margin: "0.35rem 0 0",
                  color: "var(--text-secondary)",
                  fontSize: "0.86rem",
                  lineHeight: 1.45,
                }}
              >
                {kpiModalConfig.subtitle}
              </p>
            </div>

            <div
              style={{
                display: "flex",
                flexDirection: "column",
                gap: "1.25rem",
              }}
            >
              {kpiModalConfig.bars.map((bar) => {
                const barRatio =
                  totalForChart > 0
                    ? Math.min(1, Math.max(0, bar.count / totalForChart))
                    : 0;
                const pct = Math.round(barRatio * 100);
                const r = 38;
                const circ = 2 * Math.PI * r;
                const offset = circ * (1 - barRatio);

                return (
                  <div
                    key={bar.label}
                    style={{
                      display: "grid",
                      gridTemplateColumns: "1fr auto",
                      gap: "1.35rem",
                      alignItems: "center",
                      padding: "1rem 1.15rem",
                      borderRadius: "14px",
                      backgroundColor: "var(--bg-card-subtle)",
                      border: "1px solid var(--border-subtle)",
                    }}
                  >
                    <div style={{ minWidth: 0 }}>
                      <div
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                          gap: "0.75rem",
                          fontSize: "0.86rem",
                          fontWeight: 700,
                          color: bar.color,
                          fontVariantNumeric: "tabular-nums",
                        }}
                      >
                        <span
                          style={{
                            letterSpacing: "0.05em",
                            fontSize: "0.76rem",
                          }}
                        >
                          {bar.label}
                        </span>
                        <span>
                          {bar.count} / {totalForChart}
                        </span>
                      </div>
                      <div
                        className="uc-gel-vial"
                        style={{
                          width: "100%",
                          height: "9px",
                          borderRadius: "999px",
                          marginTop: "0.5rem",
                          overflow: "hidden",
                        }}
                      >
                        <div
                          style={{
                            width: `${pct}%`,
                            height: "100%",
                            background: bar.grad,
                            borderRadius: "999px",
                            boxShadow:
                              bar.count > 0 ? `0 0 12px ${bar.glow}` : "none",
                            transition:
                              "width 0.45s cubic-bezier(0.22, 1, 0.36, 1)",
                          }}
                        />
                      </div>
                    </div>

                    <div
                      style={{
                        position: "relative",
                        width: "94px",
                        height: "94px",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        flexShrink: 0,
                      }}
                    >
                      <svg
                        width="94"
                        height="94"
                        viewBox="0 0 94 94"
                        style={{
                          transform: "rotate(-90deg)",
                          overflow: "visible",
                        }}
                      >
                        <circle
                          cx="47"
                          cy="47"
                          r={r}
                          fill="none"
                          stroke="rgba(148, 163, 184, 0.22)"
                          strokeWidth="8"
                        />
                        <circle
                          cx="47"
                          cy="47"
                          r={r}
                          fill="none"
                          stroke={bar.color}
                          strokeWidth="8"
                          strokeLinecap="round"
                          strokeDasharray={circ}
                          strokeDashoffset={offset}
                          style={{
                            filter:
                              bar.count > 0
                                ? `drop-shadow(0 0 7px ${bar.color})`
                                : "none",
                            transition:
                              "stroke-dashoffset 0.55s cubic-bezier(0.22, 1, 0.36, 1)",
                          }}
                        />
                      </svg>
                      <div
                        style={{
                          position: "absolute",
                          textAlign: "center",
                          fontVariantNumeric: "tabular-nums",
                        }}
                      >
                        <div
                          style={{
                            fontSize: "0.84rem",
                            fontWeight: 800,
                            color: bar.color,
                          }}
                        >
                          {pct}%
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      <div
        style={{
          marginBottom: "1.25rem",
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: "0.75rem",
        }}
      >
        <div
          ref={tabContainerRef}
          role="tablist"
          aria-label="Filter claims by status"
          style={{
            position: "relative",
            display: "inline-flex",
            alignItems: "center",
            maxWidth: "100%",
            overflowX: "auto",
            overflowY: "hidden",
            backgroundColor: "var(--bg-card-subtle, #E2E8F0)",
            padding: "0.25rem",
            borderRadius: "10px",
            gap: "0.2rem",
            flexWrap: "nowrap",
          }}
        >
          <div
            aria-hidden="true"
            style={{
              position: "absolute",
              top: "4px",
              bottom: "4px",
              left: `${pillStyle.left}px`,
              width: `${pillStyle.width}px`,
              backgroundColor: "var(--bg-surface, #FFFFFF)",
              borderRadius: "7px",
              boxShadow: "0 2px 6px rgba(15, 23, 42, 0.14)",
              transition:
                "left 0.34s cubic-bezier(0.22, 1, 0.36, 1), width 0.34s cubic-bezier(0.22, 1, 0.36, 1)",
              pointerEvents: "none",
              zIndex: 0,
            }}
          />
          {FILTER_OPTIONS.map((status, index) => {
            const active = filterStatus === status;
            const label = status ? status.replace(/_/g, " ") : "All Claims";
            const count = status
              ? displayAllClaims.filter((c) => c.status === status).length
              : displayAllClaims.length;
            return (
              <button
                ref={(element) => {
                  tabRefs.current[index] = element;
                }}
                type="button"
                role="tab"
                aria-selected={active}
                aria-controls="claims-queue-table"
                key={status || "all"}
                onClick={() => {
                  setFilterStatus(status);
                }}
                style={{
                  position: "relative",
                  zIndex: 1,
                  flex: "0 0 auto",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "0.45rem",
                  whiteSpace: "nowrap",
                  backgroundColor: "transparent",
                  color: active
                    ? "var(--text-primary, #073B4C)"
                    : "var(--text-secondary, #475569)",
                  border: "none",
                  padding: "0.45rem 0.95rem",
                  borderRadius: "7px",
                  cursor: "pointer",
                  fontWeight: 600,
                  fontSize: "0.84rem",
                  textTransform: "capitalize",
                  transition: "color 0.25s ease",
                }}
              >
                <span>{label}</span>
                <span
                  style={{
                    fontSize: "0.72rem",
                    fontWeight: 700,
                    padding: "0.08rem 0.42rem",
                    borderRadius: "999px",
                    fontVariantNumeric: "tabular-nums",
                    backgroundColor: active
                      ? "rgba(56, 189, 248, 0.22)"
                      : "rgba(148, 163, 184, 0.14)",
                    color: active
                      ? "inherit"
                      : "var(--text-secondary, #64748B)",
                  }}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>
        <span
          style={{
            fontSize: "0.82rem",
            color: "var(--text-secondary, #64748B)",
            fontWeight: 500,
          }}
        >
          Showing {displayClaims.length}{" "}
          {displayClaims.length === 1 ? "record" : "records"}
        </span>
      </div>

      {loading && displayAllClaims.length === 0 && (
        <p role="status" style={{ color: "var(--text-secondary, #64748B)" }}>
          Loading claims...
        </p>
      )}
      {error && (
        <p role="alert" style={{ color: "#EF476F" }}>
          Error: {error}
        </p>
      )}

      {(!loading || displayAllClaims.length > 0) && !error && (
        <div
          id="claims-queue-table"
          role="tabpanel"
          className="uc-card"
          style={{
            borderRadius: "14px",
            overflowX: "auto",
            border: "1px solid var(--border-subtle, #E2E8F0)",
          }}
        >
          <table
            style={{
              width: "100%",
              minWidth: "900px",
              borderCollapse: "collapse",
              textAlign: "left",
            }}
          >
            <thead>
              <tr
                style={{
                  backgroundColor: "var(--bg-card-subtle, #F8FAFC)",
                  borderBottom: "1px solid var(--border-subtle, #E2E8F0)",
                  color: "var(--text-secondary, #64748B)",
                  fontSize: "0.75rem",
                  textTransform: "uppercase",
                  letterSpacing: "0.06em",
                }}
              >
                <th
                  scope="col"
                  style={{ padding: "1rem 1.25rem", width: "3.5rem" }}
                >
                  #
                </th>
                <th scope="col" style={{ padding: "1rem" }}>
                  Claim ID
                </th>
                <th scope="col" style={{ padding: "1rem" }}>
                  Customer
                </th>
                <th scope="col" style={{ padding: "1rem" }}>
                  Submitted
                </th>
                <th scope="col" style={{ padding: "1rem" }}>
                  Status
                </th>
                <th scope="col" style={{ padding: "1rem" }}>
                  Decision
                </th>
                <th
                  scope="col"
                  style={{ padding: "1rem 1.25rem", textAlign: "right" }}
                >
                  Summary
                </th>
              </tr>
            </thead>
            <tbody>
              {displayClaims.length === 0 ? (
                <tr>
                  <td
                    colSpan={7}
                    style={{
                      padding: "3rem",
                      textAlign: "center",
                      color: "var(--text-secondary, #64748B)",
                    }}
                  >
                    No claims match this filter.
                  </td>
                </tr>
              ) : (
                displayClaims.map((claim, index) => {
                  const decisionOutcome = getDecisionOutcome(claim);
                  return (
                    <tr
                      key={claim.claim_id}
                      tabIndex={0}
                      aria-label={`Open claim ${claim.claim_id}`}
                      onClick={() => {
                        openClaim(claim.claim_id);
                      }}
                      onKeyDown={(event) => {
                        if (event.key === "Enter") {
                          event.preventDefault();
                          openClaim(claim.claim_id);
                        }
                      }}
                      style={{
                        borderBottom: "1px solid var(--border-subtle, #F1F5F9)",
                        cursor: "pointer",
                        transition: "background-color 0.15s ease",
                        outlineOffset: "-2px",
                      }}
                      onMouseEnter={(event) => {
                        event.currentTarget.style.backgroundColor =
                          "var(--bg-card-subtle, #F8FAFC)";
                      }}
                      onMouseLeave={(event) => {
                        event.currentTarget.style.backgroundColor =
                          "transparent";
                      }}
                      onFocus={(event) => {
                        event.currentTarget.style.backgroundColor =
                          "var(--bg-card-subtle, #F8FAFC)";
                      }}
                      onBlur={(event) => {
                        event.currentTarget.style.backgroundColor =
                          "transparent";
                      }}
                    >
                      <td
                        style={{
                          padding: "1rem 1.25rem",
                          color: "var(--text-secondary, #94A3B8)",
                          fontSize: "0.8rem",
                          fontVariantNumeric: "tabular-nums",
                        }}
                      >
                        {String(index + 1).padStart(2, "0")}
                      </td>
                      <td
                        style={{
                          padding: "1rem",
                          color: "var(--text-primary, #073B4C)",
                          fontWeight: 700,
                        }}
                      >
                        {claim.claim_id}
                      </td>
                      <td
                        style={{
                          padding: "1rem",
                          color: "var(--text-secondary, #475569)",
                        }}
                      >
                        {claim.customer_id}
                      </td>
                      <td
                        style={{
                          padding: "1rem",
                          color: "var(--text-secondary, #475569)",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {claim.submitted_on}
                      </td>
                      <td style={{ padding: "1.05rem 1rem" }}>
                        <StatusBadge status={claim.status} />
                      </td>
                      <td style={{ padding: "1.05rem 1rem" }}>
                        <DecisionBadge
                          decision={
                            claim.status === "waiting_signoff"
                              ? null
                              : (claim as { decision_outcome?: string | null })
                                  .decision_outcome
                          }
                        />
                      </td>
                      <td
                        style={{
                          padding: "1rem 1.25rem",
                          textAlign: "right",
                          color: "var(--text-secondary, #64748B)",
                          maxWidth: "320px",
                        }}
                      >
                        <span
                          title={claim.summary}
                          style={{
                            display: "inline-block",
                            maxWidth: "100%",
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                            whiteSpace: "nowrap",
                            verticalAlign: "bottom",
                          }}
                        >
                          {claim.summary}
                        </span>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
