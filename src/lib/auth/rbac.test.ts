import { describe, expect, it } from "vitest";
import { hasMinRole, isAdmin, parseSuperAdminIds } from "./rbac";

describe("rbac", () => {
  it("ranks roles", () => {
    expect(hasMinRole("user", "user")).toBe(true);
    expect(hasMinRole("admin", "user")).toBe(true);
    expect(hasMinRole("user", "admin")).toBe(false);
    expect(isAdmin("admin")).toBe(true);
    expect(isAdmin("super_admin")).toBe(true);
    expect(isAdmin("user")).toBe(false);
  });

  it("parses super admin ids", () => {
    expect(parseSuperAdminIds("a, b ,c").has("b")).toBe(true);
    expect(parseSuperAdminIds(undefined).size).toBe(0);
  });
});
