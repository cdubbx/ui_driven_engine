// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import { verifyOrigin } from "../src/server/http";

function verify(origin: string | null, required = true) {
  const headers = origin === null ? undefined : { Origin: origin };
  // The allowed origin is determined by configuration, independent of the request URL.
  return verifyOrigin(new Request("http://target.test/api/workspace/register", { headers }), required);
}

afterEach(() => vi.unstubAllEnvs());

describe("workspace origin policy", () => {
  it.each(["localhost", "127.0.0.1"])("allows both local HTTP names with %s configured", (host) => {
    vi.stubEnv("APP_ORIGIN", `http://${host}:3000`);
    expect(() => verify("http://localhost:3000")).not.toThrow();
    expect(() => verify("http://127.0.0.1:3000")).not.toThrow();
    expect(() => verify("http://localhost:3001")).toThrow(/origin/);
    expect(() => verify("http://localhost.example.test:3000")).toThrow(/origin/);
    expect(() => verify("https://localhost:3000")).toThrow(/origin/);
    expect(() => verify(null)).toThrow(/origin/);
    expect(() => verify(null, false)).not.toThrow();
  });

  it.each([
    ["https://workspace.example.test", "https://other.example.test"],
    ["https://localhost:3000", "https://127.0.0.1:3000"],
  ])("keeps an exact match for %s", (configured, other) => {
    vi.stubEnv("APP_ORIGIN", configured);
    expect(() => verify(configured)).not.toThrow();
    expect(() => verify(other)).toThrow(/origin/);
  });
});
