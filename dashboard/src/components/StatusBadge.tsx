import React from "react";

interface StatusBadgeProps {
  readonly status:
    "waiting" | "in_progress" | "waiting_signoff" | "decided" | (string & {});
  readonly decision?: string | null;
}

export function StatusBadge({ status }: StatusBadgeProps) {
  const getStyle = (s: string) => {
    switch (s) {
      case "waiting":
        return {
          backgroundColor: "#06D6A0",
          color: "#073B4C",
          label: "Waiting",
        };
      case "in_progress":
        return {
          backgroundColor: "#FFC145",
          color: "#073B4C",
          label: "In Progress",
        };
      case "waiting_signoff":
        return {
          backgroundColor: "#7C3AED",
          color: "#FFFFFF",
          label: "Waiting Sign-off",
        };
      case "decided":
        return {
          backgroundColor: "#334155",
          color: "#FFFFFF",
          label: "Decided",
        };
      default:
        return { backgroundColor: "#CDD8DB", color: "#073B4C", label: s };
    }
  };
  const { backgroundColor, color, label } = getStyle(status);
  return (
    <span
      style={{
        backgroundColor,
        color,
        padding: "0.25rem 0.65rem",
        borderRadius: "9999px",
        fontSize: "0.82rem",
        fontWeight: 600,
        display: "inline-block",
        textAlign: "center",
        whiteSpace: "nowrap",
      }}
    >
      {label}
    </span>
  );
}

export function DecisionBadge({
  decision,
}: {
  readonly decision?: string | null;
}) {
  if (!decision) {
    return (
      <span style={{ color: "#94A3B8", fontWeight: 600, fontSize: "0.85rem" }}>
        —
      </span>
    );
  }
  const normalized = decision.toLowerCase();
  const style =
    normalized === "approve" || normalized === "approved"
      ? { backgroundColor: "#0284C7", color: "#FFFFFF", label: "Approved" }
      : normalized === "decline" || normalized === "declined"
        ? { backgroundColor: "#EF476F", color: "#FFFFFF", label: "Declined" }
        : normalized === "refer" || normalized === "referred"
          ? { backgroundColor: "#F59E0B", color: "#073B4C", label: "Referred" }
          : { backgroundColor: "#CBD5E1", color: "#073B4C", label: decision };
  return (
    <span
      style={{
        backgroundColor: style.backgroundColor,
        color: style.color,
        padding: "0.25rem 0.65rem",
        borderRadius: "9999px",
        fontSize: "0.82rem",
        fontWeight: 600,
        display: "inline-block",
        textAlign: "center",
        whiteSpace: "nowrap",
      }}
    >
      {style.label}
    </span>
  );
}
