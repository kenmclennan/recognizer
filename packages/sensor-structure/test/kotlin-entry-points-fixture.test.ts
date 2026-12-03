import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { REPO } from "../../cli/test/helpers.js";
import { BEHAVIOUR } from "../../cli/test/language-behaviour-fixture.js";
import { validatedRepository as validateScan } from "../../cli/test/repository-from.js";
import { OrphanFindings } from "../src/domain/measurement/structure/orphan-findings.value-object.js";

const ROOT = join(REPO, "fixtures/kotlin/entry-points");

describe("the Kotlin entry-points fixture", () => {
  it("leaves exactly the labelled orphans", () => {
    const scan = validateScan(
      JSON.parse(readFileSync(join(ROOT, "scan.json"), "utf8")),
    );
    const expected = JSON.parse(
      readFileSync(join(ROOT, "expected.json"), "utf8"),
    ) as { orphans: string[] };

    expect(
      new OrphanFindings(scan, null, BEHAVIOUR)
        .warnings([], [])
        .map((finding) => finding.id),
    ).toEqual(expected.orphans.map((id) => `orphan:${id}`));
  });
});

describe("the Kotlin di-orphans fixture", () => {
  it("leaves only the stray class beside an injected port", () => {
    const root = join(REPO, "fixtures/kotlin/di-orphans");
    const scan = validateScan(
      JSON.parse(readFileSync(join(root, "scan.json"), "utf8")),
    );
    const expected = JSON.parse(
      readFileSync(join(root, "expected.json"), "utf8"),
    ) as { orphans: string[] };

    expect(
      new OrphanFindings(scan, null, BEHAVIOUR)
        .warnings([], [])
        .map((finding) => finding.id),
    ).toEqual(expected.orphans.map((id) => `orphan:${id}`));
  });
});
