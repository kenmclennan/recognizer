import { describe, expect, it } from "vitest";
import { checksOf } from "../../src/application/configuration/internal/survey-facts.js";

const check = (name: string, display: string) => ({
  name,
  display,
  runs_tests: false,
});

describe("the setup survey's check order", () => {
  it("lists the two core entries, then sensors and describers together by display", () => {
    const checks = checksOf({}, false, {
      sensors: [check("z1", "Mid"), check("a1", "Zeta")],
      describers: [check("d1", "alpha")],
      keys: [],
    });

    expect(checks.map((one) => one.id)).toEqual([
      "structure",
      "analysis",
      "d1",
      "z1",
      "a1",
    ]);
  });

  it("orders a tie of display by name", () => {
    const checks = checksOf({}, false, {
      sensors: [check("b", "Same"), check("a", "same")],
      describers: [],
      keys: [],
    });

    expect(checks.slice(2).map((one) => one.id)).toEqual(["a", "b"]);
  });

  it("a plugin check is enabled with no mark whatever the config holds", () => {
    const installed = {
      sensors: [check("crap", "Crap")],
      describers: [check("claude", "Claude")],
      keys: [],
    };

    for (const document of [
      { sensors: { crap: {} } },
      {},
      { describer: { command: ["x"] } },
    ]) {
      const checks = checksOf(document, true, installed).filter(
        (one) => one.id === "crap" || one.id === "claude",
      );

      expect(checks).toHaveLength(2);

      for (const one of checks) {
        expect(one.enabled).toBe(true);
        expect(one.mark).toBeNull();
      }
    }

    const byId = (document: Record<string, unknown>) =>
      Object.fromEntries(
        checksOf(document, true, installed).map((one) => [one.id, one]),
      );

    expect(byId({}).structure?.always_on).toBe(true);
    expect(byId({}).analysis?.enabled).toBe(true);
    expect(byId({ sensors: { structure: "off" } }).analysis?.enabled).toBe(
      false,
    );
  });
});
