import { describe, expect, it, beforeEach } from "vitest";
import {
  isCircuitOpen,
  recordFailure,
  recordSuccess,
  resetCircuits,
} from "./circuit";

describe("circuit breaker", () => {
  beforeEach(() => resetCircuits());

  it("opens after threshold failures", () => {
    expect(isCircuitOpen("test")).toBe(false);
    recordFailure("test");
    recordFailure("test");
    expect(isCircuitOpen("test")).toBe(false);
    recordFailure("test");
    expect(isCircuitOpen("test")).toBe(true);
  });

  it("resets on success", () => {
    recordFailure("test");
    recordFailure("test");
    recordSuccess("test");
    recordFailure("test");
    expect(isCircuitOpen("test")).toBe(false);
  });
});
