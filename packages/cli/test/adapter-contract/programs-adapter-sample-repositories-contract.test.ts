import { writeFileSync } from "node:fs";
import { join } from "node:path";
import type { SampleRepositories } from "@recognizer/core";
import { describe, expect, it } from "vitest";
import { makeTempDir } from "../../../../tools/scripts/temp-dirs.mjs";
import { FakeSampleRepositories } from "../../../core/test/fakes/fake-sample-repositories.js";
import { ProgramsAdapter } from "../../src/adapters/plugins/programs-adapter.js";
import { nodeIo } from "../../src/cli.js";
import { documentValidators } from "../../src/manifest-ports.js";

interface Subject {
  readonly samples: SampleRepositories;
  readonly folder: () => string;
}

function suite(title: string, make: () => Subject): void {
  describe(title, () => {
    it("a folder with no commit has no head", () => {
      const { samples, folder } = make();

      expect(samples.head(folder())).toBeNull();
    });

    it("committing a sample makes a full commit that becomes the head", () => {
      const { samples, folder } = make();
      const repository = folder();
      const sample = samples.commitSample(repository);

      expect(sample.made).toBe(true);

      if (sample.made) {
        expect(sample.commit).toMatch(/^[0-9a-f]{40}$/);
        expect(samples.head(repository)).toBe(sample.commit);
      }
    });
  });
}

suite("SampleRepositories contract (fake)", () => {
  let made = 0;

  return {
    samples: new FakeSampleRepositories(),
    folder: () => {
      made += 1;

      return `/fake/sample-${made}`;
    },
  };
});

suite("SampleRepositories contract (real adapter)", () => ({
  samples: new ProgramsAdapter(nodeIo(), documentValidators),
  folder: () => {
    const folder = makeTempDir("sample-repositories-");

    writeFileSync(join(folder, "README"), "sample\n");

    return folder;
  },
}));
