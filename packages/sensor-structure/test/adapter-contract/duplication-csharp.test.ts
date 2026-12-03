import { DEFAULT_DUPLICATION_SETTINGS, RepositoryRoot } from "@recognizer/core";
import { describe, expect, it } from "vitest";
import { analysisPortsOf, sayOf } from "../../../cli/test/analysis-ports.js";
import { DuplicationMeasuringService } from "../../src/application/measurement/services/duplication-measuring.service.js";
import {
  allParsers,
  GRAMMAR_RULES,
  measuredFixture,
  ROOT,
} from "../duplication-helpers.js";

describe("duplication", () => {
  it("measures C# fixtures without dotnet installed", async () => {
    const original = process.env.PATH;

    process.env.PATH = "/nonexistent";

    try {
      const { fake, scans } = measuredFixture(
        "fixtures/duplication/corpus/csharp",
      );
      const findings = new DuplicationMeasuringService(
        analysisPortsOf(fake.io),
      ).measure(
        {
          say: sayOf(fake.io),
          parsers: await allParsers(),
          rules: GRAMMAR_RULES,
        },
        RepositoryRoot.of(ROOT),
        scans,
        DEFAULT_DUPLICATION_SETTINGS,
      );

      expect(findings).toHaveLength(7);
    } finally {
      process.env.PATH = original;
    }
  });
});
