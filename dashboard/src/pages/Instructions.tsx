import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { getAgentInstructions } from "../api";

export function Instructions() {
  const navigate = useNavigate();
  const [instructions, setInstructions] = useState<string>("");
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [showRaw, setShowRaw] = useState<boolean>(false);

  useEffect(() => {
    getAgentInstructions()
      .then((data) => {
        setInstructions(data.instructions);
        setError(null);
      })
      .catch((err: unknown) => {
        setError(
          err instanceof Error ? err.message : "Failed to load instructions",
        );
      })
      .finally(() => {
        setLoading(false);
      });
  }, []);

  const guardrails = [
    {
      title: "Automated Payout Threshold",
      badge: "$1,000 Limit",
      detail:
        "Approved claims above $1,000 automatically route to Waiting Sign-off for senior handler review before payout.",
    },
    {
      title: "Policy Wording Precedence",
      badge: "Strict Compliance",
      detail:
        "Every coverage determination, sub-limit cap, and deductible calculation must cite the exact policy section.",
    },
    {
      title: "Permitted Outcomes",
      badge: "3 Actions",
      detail:
        "The agent may only Approve (with USD payout >= $0), Decline ($0), or Refer ambiguous cases to a human adjuster.",
    },
    {
      title: "Evaluation Isolation",
      badge: "Zero Leakage",
      detail:
        "Evaluations rely strictly on claim records, policy terms, and customer history without referencing prior test benchmarks.",
    },
  ];

  const workflowSteps = [
    "1. Verify Claim Facts & Itemized Receipts",
    "2. Check Active Policy Dates & Plan Coverage Limits",
    "3. Review Customer Profile & Prior Claim History",
    "4. Cross-Reference Exclusions & Deductibles in Policy Wording",
    "5. Issue Grounded Decision, Payout Amount & Policy Citation",
  ];

  return (
    <div
      style={{
        padding: "2rem",
        fontFamily: "'Instrument Sans', sans-serif",
        color: "var(--text-primary)",
        backgroundColor: "var(--bg-canvas)",
        minHeight: "100vh",
      }}
    >
      <header
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          marginBottom: "2rem",
        }}
      >
        <div>
          <h1 style={{ fontSize: "2rem", fontWeight: 700, margin: 0 }}>
            Agent Governance &amp; Instructions
          </h1>
          <p style={{ margin: "0.5rem 0 0 0", color: "var(--text-secondary)" }}>
            Decision guardrails, evaluation workflow, and active system prompt
          </p>
        </div>
        <button
          onClick={() => {
            void navigate("/");
          }}
          style={{
            backgroundColor: "var(--text-primary)",
            color: "var(--bg-canvas)",
            border: "none",
            padding: "0.5rem 1rem",
            borderRadius: "4px",
            cursor: "pointer",
            fontWeight: 600,
          }}
        >
          Back to Queue
        </button>
      </header>

      <div style={{ display: "flex", flexDirection: "column", gap: "1.5rem" }}>
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))",
            gap: "1rem",
          }}
        >
          {guardrails.map((g, i) => (
            <div
              key={i}
              className="uc-card"
              style={{
                padding: "1.25rem",
                borderRadius: "8px",
                borderTop: "3px solid #118AB2 !important",
              }}
            >
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  marginBottom: "0.5rem",
                }}
              >
                <strong style={{ fontSize: "1rem" }}>{g.title}</strong>
                <span
                  style={{
                    backgroundColor: "rgba(56, 189, 248, 0.14)",
                    color: "var(--kpi-resolved)",
                    fontSize: "0.75rem",
                    fontWeight: 600,
                    padding: "0.15rem 0.5rem",
                    borderRadius: "999px",
                  }}
                >
                  {g.badge}
                </span>
              </div>
              <p
                style={{
                  margin: 0,
                  fontSize: "0.9rem",
                  color: "var(--text-secondary)",
                  lineHeight: "1.5",
                }}
              >
                {g.detail}
              </p>
            </div>
          ))}
        </div>

        <div
          className="uc-card"
          style={{ padding: "1.5rem", borderRadius: "8px" }}
        >
          <h2 style={{ margin: "0 0 1rem 0", fontSize: "1.25rem" }}>
            Standard Claims Evaluation Protocol
          </h2>
          <div
            style={{ display: "flex", flexDirection: "column", gap: "0.5rem" }}
          >
            {workflowSteps.map((step, idx) => (
              <div
                key={idx}
                style={{
                  padding: "0.6rem 0.9rem",
                  backgroundColor: "var(--bg-card-subtle)",
                  borderRadius: "6px",
                  borderLeft: "3px solid #06D6A0",
                  color: "var(--text-primary)",
                  fontWeight: 500,
                }}
              >
                {step}
              </div>
            ))}
          </div>
        </div>

        <div
          className="uc-card"
          style={{ padding: "1.5rem", borderRadius: "8px" }}
        >
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
            }}
          >
            <div>
              <h2 style={{ margin: 0, fontSize: "1.15rem" }}>
                Underlying LLM System Prompt
              </h2>
              <p
                style={{
                  margin: "0.25rem 0 0 0",
                  fontSize: "0.85rem",
                  color: "var(--text-secondary)",
                }}
              >
                Live prompt loaded from agent/prompts.py
              </p>
            </div>
            <button
              onClick={() => {
                setShowRaw((prev) => !prev);
              }}
              style={{
                backgroundColor: "var(--bg-card-subtle)",
                color: "var(--text-primary)",
                border: "1px solid var(--border-subtle)",
                padding: "0.45rem 0.9rem",
                borderRadius: "4px",
                cursor: "pointer",
                fontWeight: 600,
              }}
            >
              {showRaw ? "Hide Raw Prompt" : "View Raw Prompt"}
            </button>
          </div>
          {loading && (
            <p style={{ marginTop: "1rem", color: "var(--text-secondary)" }}>
              Loading instructions...
            </p>
          )}
          {error && (
            <p style={{ marginTop: "1rem", color: "#EF476F" }}>
              Error: {error}
            </p>
          )}
          {showRaw && !loading && !error && (
            <pre
              style={{
                marginTop: "1rem",
                padding: "1rem",
                backgroundColor: "var(--bg-card-subtle)",
                borderRadius: "6px",
                whiteSpace: "pre-wrap",
                fontFamily: "monospace",
                fontSize: "0.875rem",
                lineHeight: "1.5",
                color: "var(--text-primary)",
                border: "1px solid var(--border-subtle)",
              }}
            >
              {instructions}
            </pre>
          )}
        </div>
      </div>
    </div>
  );
}
