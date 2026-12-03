import { describe, expect, it } from "vitest";
import { RepositoryRoot } from "../../src/domain/shared/repository-root.value-object.js";
import { ClearSensorResultsUseCase } from "../../src/index.js";
import { FakeFindingsRepository } from "../fakes/fake-findings-repository.js";

describe("clearSensorResults", () => {
  it.each(["crap", "a", "sense_2-b"])(
    "removes the results of a plugin name %j",
    (name) => {
      const findings = new FakeFindingsRepository();

      new ClearSensorResultsUseCase(findings).clear(
        RepositoryRoot.of("/repo"),
        name,
      );

      expect(findings.removed).toEqual([name]);
    },
  );

  it.each(["-a", "", "../x", "a.b"])(
    "refuses a name that is not a plugin name and removes nothing %j",
    (name) => {
      const findings = new FakeFindingsRepository();

      expect(() =>
        new ClearSensorResultsUseCase(findings).clear(
          RepositoryRoot.of("/repo"),
          name,
        ),
      ).toThrow(`${name} is not a plugin name`);
      expect(findings.removed).toEqual([]);
    },
  );
});
