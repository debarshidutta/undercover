export interface ClaimSummary {
  claim_id: string;
  customer_id: string;
  status: "waiting" | "in_progress" | "waiting_signoff" | "decided";
  submitted_on: string;
  summary: string;
}

export interface ClaimItem {
  description: string;
  category: string;
  amount: number;
}

export interface ClaimDocument {
  name: string;
  type: string;
  content: string;
}

export interface ClaimRead {
  claim_id: string;
  customer_id: string;
  policy_id: string;
  status: "waiting" | "in_progress" | "waiting_signoff" | "decided";
  submitted_on: string;
  summary: string;
  story: string;
  items: ClaimItem[];
  documents: ClaimDocument[];
  policy?: Record<string, unknown>;
  customer?: Record<string, unknown>;
  plan?: Record<string, unknown>;
  decision?: Record<string, unknown>;
}

export interface ClaimActivityRead {
  id: number;
  claim_id: string;
  timestamp: string;
  step: string;
  details?: string;
}

export interface HandlerRead {
  handler_id: string;
  name: string;
  role?: string;
  email?: string;
  can_approve_over_limit: boolean;
}

export interface CompanyRead {
  name: string;
  currency: string;
  payout_approval_limit: number;
  claim_filing_window_days: number;
  pre_existing_look_back_days: number;
  repeat_claim_review_claims: number;
  repeat_claim_review_within_months: number;
  meal_allowance_amount: number;
  meal_allowance_per: string;
  policy_wording_version?: string;
  claims_manual_version?: string;
}

export async function getClaims(status?: string): Promise<ClaimSummary[]> {
  const url = status
    ? `/api/claims?status=${encodeURIComponent(status)}`
    : "/api/claims";
  const res = await fetch(url, { cache: "no-store" });
  if (!res.ok) throw new Error("Failed to fetch claims");
  return (await res.json()) as ClaimSummary[];
}

export async function getClaim(claimId: string): Promise<ClaimRead> {
  const res = await fetch(
    `/api/claims/${encodeURIComponent(claimId)}?_t=${Date.now()}`,
  );
  if (!res.ok) throw new Error("Failed to fetch claim");
  return (await res.json()) as ClaimRead;
}

export async function startClaim(claimId: string): Promise<ClaimRead> {
  const res = await fetch(`/api/claims/${encodeURIComponent(claimId)}/start`, {
    method: "POST",
  });
  if (!res.ok) throw new Error("Failed to start claim");
  return (await res.json()) as ClaimRead;
}

export async function submitDecision(
  claimId: string,
  data: {
    decision: string;
    payout: number;
    explanation: string;
    policy_section: string;
  },
): Promise<Record<string, unknown>> {
  const res = await fetch(
    `/api/claims/${encodeURIComponent(claimId)}/decision`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
    },
  );
  if (!res.ok) throw new Error("Failed to submit decision");
  return (await res.json()) as Record<string, unknown>;
}

export async function approvePayout(
  claimId: string,
  data: { handler_id: string; approved: boolean },
): Promise<Record<string, unknown>> {
  const res = await fetch(`/api/claims/${encodeURIComponent(claimId)}/payout`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
  if (!res.ok) throw new Error("Failed to approve payout");
  return (await res.json()) as Record<string, unknown>;
}

export async function getClaimActivity(
  claimId: string,
): Promise<ClaimActivityRead[]> {
  const res = await fetch(
    `/api/claims/${encodeURIComponent(claimId)}/activity`,
  );
  if (!res.ok) throw new Error("Failed to fetch claim activity");
  return (await res.json()) as ClaimActivityRead[];
}

export async function getHandlers(): Promise<HandlerRead[]> {
  const res = await fetch("/api/handlers");
  if (!res.ok) throw new Error("Failed to fetch handlers");
  return (await res.json()) as HandlerRead[];
}

export async function getCompany(): Promise<CompanyRead> {
  const res = await fetch("/api/company");
  if (!res.ok) throw new Error("Failed to fetch company");
  return (await res.json()) as CompanyRead;
}

export async function getPolicyWording(): Promise<{ content: string }> {
  const res = await fetch("/api/policy-wording");
  if (!res.ok) throw new Error("Failed to fetch policy wording");
  return (await res.json()) as { content: string };
}

export async function runAgent(
  claimId: string,
  threadId: string,
): Promise<Record<string, unknown>> {
  const res = await fetch("/api/agent/run", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ claim_id: claimId, thread_id: threadId }),
  });
  if (!res.ok) throw new Error("Failed to run agent");
  return (await res.json()) as Record<string, unknown>;
}

export async function getAgentInstructions(): Promise<{
  instructions: string;
}> {
  const res = await fetch("/api/agent/instructions");
  if (!res.ok) throw new Error("Failed to fetch agent instructions");
  return (await res.json()) as { instructions: string };
}
