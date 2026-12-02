import { describe, expect, it } from "vitest";
import { SurveyFacts } from "../../src/domain/configuration/survey-facts.value-object.js";

const check = (name: string, display: string) => ({
  name,
  display,
  runs_tests: false,
});

describe("the setup survey's check order", () => {
  it("lists the core entry, then sensors and describers together by display", () => {
    const checks = SurveyFacts.of(false, {}).checks({
      sensors: [check("z1", "Mid"), check("a1", "Zeta")],
      describers: [check("d1", "alpha")],
    });

    expect(checks.map((one) => one.id)).toEqual([
      "core.structure",
      "d1",
      "z1",
      "a1",
    ]);
  });

  it("orders a tie of display by name", () => {
    const checks = SurveyFacts.of(false, {}).checks({
      sensors: [check("b", "Same"), check("a", "same")],
      describers: [],
    });

    expect(checks.slice(1).map((one) => one.id)).toEqual(["a", "b"]);
  });

  it("a plugin check is enabled with no mark whatever the config holds", () => {
    const installed = {
      sensors: [check("crap", "Crap"), check("structure", "Structural")],
      describers: [check("claude", "Claude")],
    };
    const checks = SurveyFacts.of(true, {}).checks(installed);
    const plugins = checks.filter((one) => !one.always_on);

    expect(plugins.map((one) => one.id)).toEqual([
      "claude",
      "crap",
      "structure",
    ]);

    for (const one of plugins) {
      expect(one.enabled).toBe(true);
      expect(one.mark).toBeNull();
    }

    const byId = Object.fromEntries(checks.map((one) => [one.id, one]));

    expect(byId["core.structure"]).toMatchObject({
      display: "Structure",
      always_on: true,
      mark: "set-up",
    });
    expect(byId.analysis).toBeUndefined();
    expect(byId.structure).toMatchObject({ kind: "sensor", always_on: false });
  });
});
