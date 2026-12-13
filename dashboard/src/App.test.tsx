import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { App } from "./App";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("shows that the backend is up", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn().mockImplementation((url) => {
      if (String(url).includes("/api/claims")) {
        return Promise.resolve(new Response(JSON.stringify([])));
      }
      return Promise.resolve(new Response(JSON.stringify({})));
    }),
  );
  render(<App />);
  expect(await screen.findByText("Backend: up")).toBeDefined();
});

it("shows that the backend is down", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn().mockImplementation((url) => {
      if (String(url).includes("/api/claims")) {
        return Promise.resolve(new Response(JSON.stringify([])));
      }
      return Promise.reject(new Error("offline"));
    }),
  );
  render(<App />);
  expect(await screen.findByText("Backend: down")).toBeDefined();
});
