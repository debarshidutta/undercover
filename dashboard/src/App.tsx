import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { BrowserRouter, Routes, Route, Link } from "react-router-dom";
import { getClaims } from "./api";
import { Queue } from "./pages/Queue";
import { ClaimDetail } from "./pages/ClaimDetail";
import { Instructions } from "./pages/Instructions";
import "./theme.css";

type ThemeMode = "light" | "midnight" | "slate";

interface AutoTriageContextValue {
  autoRunning: boolean;
  autoStopRequested: boolean;
  activeClaimId: string | null;
  autoError: string | null;
  toggleAutoTriage: () => Promise<void>;
  runSingleClaim: (claimId: string) => Promise<void>;
}

const AutoTriageContext = createContext<AutoTriageContextValue>({
  autoRunning: false,
  autoStopRequested: false,
  activeClaimId: null,
  autoError: null,
  toggleAutoTriage: async () => {},
  runSingleClaim: async () => {},
});

export function useAutoTriage() {
  return useContext(AutoTriageContext);
}

function readInitialTheme(): ThemeMode {
  try {
    const saved = window.localStorage.getItem("uc_theme");
    if (saved === "midnight" || saved === "slate") return saved;
  } catch {
    // The application can still run when browser storage is unavailable.
  }
  return "light";
}

export function App() {
  const [status, setStatus] = useState<"checking" | "up" | "down">("checking");
  const [theme, setTheme] = useState<ThemeMode>(readInitialTheme);
  const [autoRunning, setAutoRunning] = useState<boolean>(false);
  const [autoStopRequested, setAutoStopRequested] = useState<boolean>(false);
  const [activeClaimId, setActiveClaimId] = useState<string | null>(null);
  const [autoError, setAutoError] = useState<string | null>(null);

  const autoStopRef = useRef<boolean>(false);
  const loopActiveRef = useRef<boolean>(false);
  const abortRef = useRef<AbortController | null>(null);
  const stopTimerRef = useRef<number | null>(null);
  const finishDelayRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    try {
      window.localStorage.setItem("uc_theme", theme);
    } catch {
      // Persisting the preference is optional; the in-memory theme still works.
    }
  }, [theme]);

  useEffect(() => {
    const controller = new AbortController();

    void fetch("/api/health", { signal: controller.signal })
      .then((response) => (response.ok ? "up" : "down"))
      .then((nextStatus) => setStatus(nextStatus))
      .catch((err: unknown) => {
        if (err instanceof Error && err.name === "AbortError") return;
        setStatus("down");
      });

    return () => controller.abort();
  }, []);

  const runSingleClaim = useCallback(async (claimId: string) => {
    if (loopActiveRef.current) return;
    setActiveClaimId(claimId);
    window.sessionStorage.setItem("uc_last_manual_run", String(Date.now()));
    window.dispatchEvent(new Event("uc-claims-updated"));
    try {
      const res = await fetch("/api/agent/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          claim_id: claimId,
          thread_id: `manual-${claimId}-${Date.now()}`,
        }),
      });
      if (res.ok) {
        const updatedClaim = await res.json();
        window.dispatchEvent(
          new CustomEvent("uc-claim-completed", { detail: updatedClaim }),
        );
      }
    } finally {
      setActiveClaimId((prev) => (prev === claimId ? null : prev));
      window.dispatchEvent(new Event("uc-claims-updated"));
    }
  }, []);

  const toggleAutoTriage = useCallback(async () => {
    // A second invocation requests a graceful stop. The current agent request
    // is allowed to finish; no subsequent claim will be started.
    if (loopActiveRef.current) {
      autoStopRef.current = true;
      abortRef.current?.abort();
      setAutoStopRequested(true);

      if (stopTimerRef.current !== null) {
        window.clearTimeout(stopTimerRef.current);
        stopTimerRef.current = null;
        finishDelayRef.current?.();
        finishDelayRef.current = null;
      }
      return;
    }

    const initialClaims = await getClaims();
    const initialWaiting = initialClaims.filter(
      (c) => c.status === "waiting" || c.status === "in_progress",
    );
    if (initialWaiting.length === 0) return;

    autoStopRef.current = false;
    loopActiveRef.current = true;
    setAutoRunning(true);
    setAutoStopRequested(false);
    setAutoError(null);

    try {
      for (let pass = 0; pass < 2; pass += 1) {
        if (autoStopRef.current) break;
        const allPending = await getClaims();
        const waitingClaims = allPending.filter(
          (c) => c.status === "waiting" || c.status === "in_progress",
        );
        if (waitingClaims.length === 0) break;

        for (let index = 0; index < waitingClaims.length; index += 1) {
          if (autoStopRef.current) break;

          const item = waitingClaims[index];
          const latestAll = await getClaims();
          const stillPending = latestAll.some(
            (c) =>
              c.claim_id === item.claim_id &&
              (c.status === "waiting" || c.status === "in_progress"),
          );
          if (!stillPending) continue;

          setActiveClaimId(item.claim_id);
          window.dispatchEvent(new Event("uc-claims-updated"));

          try {
            abortRef.current = new AbortController();
            const res = await fetch("/api/agent/run", {
              signal: abortRef.current.signal,
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                claim_id: item.claim_id,
                thread_id: `auto-${item.claim_id}-${Date.now()}`,
              }),
            });
            if (res.ok) {
              const updatedClaim = await res.json();
              window.dispatchEvent(
                new CustomEvent("uc-claim-completed", { detail: updatedClaim }),
              );
            }
          } catch (err: unknown) {
            if (err instanceof Error && err.name === "AbortError") break;
          }

          window.dispatchEvent(new Event("uc-claims-updated"));
          if (!autoStopRef.current) {
            await new Promise<void>((resolve) => {
              const t = window.setTimeout(resolve, 2500);
              abortRef.current?.signal.addEventListener(
                "abort",
                () => {
                  window.clearTimeout(t);
                  resolve();
                },
                { once: true },
              );
            });
          }
        }
      }
    } catch (err: unknown) {
      setAutoError(err instanceof Error ? err.message : "Auto-triage failed");
    } finally {
      loopActiveRef.current = false;
      abortRef.current = null;
      setAutoRunning(false);
      setAutoStopRequested(false);
      setActiveClaimId(null);
      window.dispatchEvent(new Event("uc-claims-updated"));
    }
  }, []);

  const isDark = theme !== "light";

  return (
    <AutoTriageContext.Provider
      value={{
        autoRunning,
        autoStopRequested,
        activeClaimId,
        autoError,
        toggleAutoTriage,
        runSingleClaim,
      }}
    >
      <BrowserRouter>
        <div
          data-theme={theme}
          style={{
            minHeight: "100vh",
            backgroundColor: "var(--bg-canvas, #F8FAFC)",
            fontFamily:
              "'Instrument Sans', -apple-system, BlinkMacSystemFont, sans-serif",
            transition: "background-color 0.25s ease",
          }}
        >
          <style>{`
            @keyframes pulseRing {
              0% { transform: scale(0.95); box-shadow: 0 0 0 0 rgba(6, 214, 160, 0.6); }
              70% { transform: scale(1); box-shadow: 0 0 0 6px rgba(6, 214, 160, 0); }
              100% { transform: scale(0.95); box-shadow: 0 0 0 0 rgba(6, 214, 160, 0); }
            }
          `}</style>

          <nav
            aria-label="Main navigation"
            style={{
              position: "sticky",
              top: 0,
              zIndex: 40,
              padding: "0.85rem 2.25rem",
              backgroundColor: isDark
                ? "rgba(9, 13, 22, 0.88)"
                : "rgba(6, 36, 47, 0.94)",
              backdropFilter: "blur(12px)",
              color: "#FFFFFF",
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              flexWrap: "wrap",
              gap: "0.85rem",
              borderBottom: "1px solid rgba(255, 255, 255, 0.08)",
              boxShadow: "0 4px 20px rgba(4, 28, 37, 0.2)",
            }}
          >
            <Link
              to="/"
              style={{
                display: "flex",
                alignItems: "center",
                gap: "0.8rem",
                textDecoration: "none",
                color: "#FFFFFF",
              }}
            >
              <div
                aria-hidden="true"
                style={{
                  width: "44px",
                  height: "44px",
                  borderRadius: "13px",
                  background:
                    "radial-gradient(circle at 25% 20%, rgba(6, 214, 160, 0.35) 0%, rgba(14, 165, 233, 0.22) 55%, rgba(99, 102, 241, 0.28) 100%)",
                  border: "1px solid rgba(56, 189, 248, 0.55)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  boxShadow:
                    "0 0 24px rgba(6, 214, 160, 0.42), 0 0 10px rgba(56, 189, 248, 0.3), inset 0 1px 1px rgba(255, 255, 255, 0.45)",
                }}
              >
                <svg width="26" height="26" viewBox="0 0 24 24" fill="none">
                  <defs>
                    <linearGradient
                      id="ucPrismGrad"
                      x1="2"
                      y1="2"
                      x2="22"
                      y2="22"
                      gradientUnits="userSpaceOnUse"
                    >
                      <stop offset="0%" stopColor="#06D6A0" />
                      <stop offset="50%" stopColor="#38BDF8" />
                      <stop offset="100%" stopColor="#A78BFA" />
                    </linearGradient>
                    <linearGradient
                      id="ucFacetLeft"
                      x1="4"
                      y1="3"
                      x2="12"
                      y2="22"
                      gradientUnits="userSpaceOnUse"
                    >
                      <stop
                        offset="0%"
                        stopColor="#FFFFFF"
                        stopOpacity="0.45"
                      />
                      <stop
                        offset="100%"
                        stopColor="#06D6A0"
                        stopOpacity="0.1"
                      />
                    </linearGradient>
                  </defs>
                  <path
                    d="M12 2L4 5.5V11.8C4 17.1 7.4 21.8 12 23C16.6 21.8 20 17.1 20 11.8V5.5L12 2Z"
                    fill="url(#ucPrismGrad)"
                    fillOpacity="0.25"
                    stroke="url(#ucPrismGrad)"
                    strokeWidth="1.8"
                    strokeLinejoin="round"
                  />
                  <path
                    d="M12 2L4 5.5V11.8C4 17.1 7.4 21.8 12 23V2Z"
                    fill="url(#ucFacetLeft)"
                  />
                  <path
                    d="M8.5 12.2L10.9 14.6L16 9.3"
                    stroke="#FFFFFF"
                    strokeWidth="2.3"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  <path
                    d="M17.5 4.2L18 5.4L19.2 5.9L18 6.4L17.5 7.6L17 6.4L15.8 5.9L17 5.4L17.5 4.2Z"
                    fill="#06D6A0"
                  />
                </svg>
              </div>
              <div style={{ display: "flex", flexDirection: "column" }}>
                <span
                  style={{
                    fontWeight: 700,
                    fontSize: "1.12rem",
                    letterSpacing: "-0.01em",
                    lineHeight: 1.15,
                  }}
                >
                  UnderCover
                </span>
                <span
                  style={{
                    fontSize: "0.68rem",
                    color: "#8ECAE6",
                    letterSpacing: "0.08em",
                    textTransform: "uppercase",
                    fontWeight: 600,
                  }}
                >
                  Insurance &amp; Risk Desk
                </span>
              </div>
            </Link>

            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: "0.85rem",
                flexWrap: "wrap",
              }}
            >
              <div
                role="group"
                aria-label="Colour theme"
                style={{
                  display: "inline-flex",
                  backgroundColor: "rgba(255, 255, 255, 0.08)",
                  padding: "0.2rem",
                  borderRadius: "999px",
                  border: "1px solid rgba(255, 255, 255, 0.12)",
                }}
              >
                {(["light", "midnight", "slate"] as ThemeMode[]).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    aria-pressed={theme === mode}
                    onClick={() => setTheme(mode)}
                    style={{
                      backgroundColor:
                        theme === mode ? "#06D6A0" : "transparent",
                      color: theme === mode ? "#04222D" : "#CBD5E1",
                      border: "none",
                      padding: "0.25rem 0.7rem",
                      borderRadius: "999px",
                      fontSize: "0.75rem",
                      fontWeight: 700,
                      textTransform: "capitalize",
                      cursor: "pointer",
                      transition: "all 0.15s ease",
                    }}
                  >
                    {mode}
                  </button>
                ))}
              </div>

              <div
                role="status"
                aria-live="polite"
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "0.55rem",
                  backgroundColor: "rgba(255, 255, 255, 0.07)",
                  padding: "0.4rem 0.95rem",
                  borderRadius: "999px",
                  fontSize: "0.8rem",
                  fontWeight: 600,
                  border: "1px solid rgba(255, 255, 255, 0.12)",
                }}
              >
                <span
                  aria-hidden="true"
                  style={{
                    width: "8px",
                    height: "8px",
                    borderRadius: "50%",
                    backgroundColor:
                      status === "up"
                        ? "#06D6A0"
                        : status === "down"
                          ? "#EF476F"
                          : "#FFD166",
                    animation:
                      status === "up" ? "pulseRing 2s infinite" : "none",
                  }}
                />
                <span style={{ color: "#E2E8F0" }}>
                  System{" "}
                  {status === "up"
                    ? "Online"
                    : status === "down"
                      ? "Offline"
                      : "Checking"}
                </span>
              </div>
            </div>
          </nav>

          <main>
            <Routes>
              <Route path="/" element={<Queue />} />
              <Route path="/claims/:id" element={<ClaimDetail />} />
              <Route path="/instructions" element={<Instructions />} />
              <Route path="*" element={<Queue />} />
            </Routes>
          </main>
        </div>
      </BrowserRouter>
    </AutoTriageContext.Provider>
  );
}
