import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  COMPLEXITY_LIMIT,
  Finding,
  findingsByModuleFrom,
  LONG_FUNCTION,
  linesDuplicated,
  orderDuplication,
  PluginName,
  RepositoryRoot,
  senseStructure as structureSensor,
} from "@recognizer/core";
import { describe, expect, it } from "vitest";
import { FakeFindingsRepository } from "../../core/test/fakes/fake-findings-repository.js";
import { parsePolicy } from "../src/index.js";
import { loadFindings } from "../src/load-findings.js";
import { REPO } from "./helpers.js";
import { BEHAVIOUR } from "./language-behaviour-fixture.js";
import {
  repositoryFrom,
  validatedRepository as validateScan,
} from "./repository-from.js";
import {
  fakeIo,
  hashedScan,
  ROOT,
  TYPESCRIPT,
} from "./support/scan-fake-io.js";

function fixture(name: string) {
  const dir = join(REPO, "fixtures", name);

  return {
    scan: validateScan(
      JSON.parse(readFileSync(join(dir, "scan.json"), "utf8")),
    ),
    policy: parsePolicy(
      readFileSync(join(dir, ".recognizer/policy.yaml"), "utf8"),
    ),
  };
}

function findingsByModule(
  scans: ReturnType<typeof validateScan>,
  policy: ReturnType<typeof parsePolicy> | null,
) {
  const { document } = structureSensor(
    scans,
    policy,
    {
      duplication: false,
      entry_points: [],
      entry_annotations: [],
      warnings: {
        cycle: true,
        orphan: true,
        unused_exports: false,
        private_imports: true,
        long_function: true,
        complexity: false,
      },
      long_function_limit: LONG_FUNCTION,
      complexity_limit: COMPLEXITY_LIMIT,
    },
    { commit: "abc", modified: false },
    BEHAVIOUR,
  );

  return findingsByModuleFrom([document], []);
}

describe("findingsByModuleFrom principle text", () => {
  const record = (id: string, principle: string): Finding =>
    Finding.stored({
      id,
      kind: "orphan",
      severity: "warning",
      principle,
      summary: id,
      files: ["a.py"],
    });

  it("names a registered principle and keeps an unregistered one as written", () => {
    const found = findingsByModuleFrom(
      [
        {
          sensor: { name: "structure", version: "18" },
          commit: "c",
          modified: false,
          settings: {},
          findings: [
            record("one", "dead-code"),
            record("two", "old-principle"),
            record("three", "published-principle"),
          ],
        },
      ],
      [{ id: "published-principle", name: "A published principle" }],
    );

    expect(found.get("a.py")?.map((finding) => finding.why)).toEqual([
      "Dead code",
      "old-principle",
      "A published principle",
    ]);
  });
});

describe("findingsByModuleFrom over the structure document", () => {
  it("attaches a cycle warning to every module in it", () => {
    const { scan, policy } = fixture("check-warnings");
    const found = findingsByModule(scan, policy);

    expect(found.get("app/domain/money.py")?.map((f) => f.severity)).toEqual([
      "warning",
    ]);
    expect(found.get("app/domain/order.py")?.map((f) => f.why)).toContain(
      "Levelization",
    );
  });

  it("lists a module's violation before its warnings", () => {
    const { scan, policy } = fixture("check-warnings");
    const found = findingsByModule(scan, policy);
    const withBoth = [...found.values()].find(
      (list) =>
        list.some((f) => f.severity === "violation") &&
        list.some((f) => f.severity === "warning"),
    );

    expect(withBoth).toBeDefined();
    expect(withBoth?.[0]?.severity).toBe("violation");
  });

  it("reports only warnings when there is no policy", () => {
    const { scan } = fixture("check-warnings");
    const found = findingsByModule(scan, null);

    expect(
      [...found.values()].flat().every((f) => f.severity === "warning"),
    ).toBe(true);
    expect(found.size).toBeGreaterThan(0);
  });

  it("drops modules the policy ignores", () => {
    const { scan, policy } = fixture("check-warnings");
    const ignoring = parsePolicy(
      `${readFileSync(join(REPO, "fixtures/check-warnings/.recognizer/policy.yaml"), "utf8")}\nignore: [app/domain/**]\n`,
    );

    expect(findingsByModule(scan, policy).has("app/domain/money.py")).toBe(
      true,
    );
    expect(findingsByModule(scan, ignoring).has("app/domain/money.py")).toBe(
      false,
    );
  });
});

describe("linesDuplicated and orderDuplication", () => {
  const rec = (id: string, kind: string, sizes: (number | null)[]): Finding =>
    Finding.stored({
      id,
      kind,
      severity: "warning",
      principle: "p",
      summary: id,
      files: ["m"],
      members: sizes.map((size, index) => ({
        file: "m",
        name: `n${index}`,
        ...(size === null ? {} : { lines: [1, size] as [number, number] }),
      })),
    });

  it("sums unequal members and counts a member without lines as 0", () => {
    expect(linesDuplicated(rec("a", "duplication", [46, 51, 57]))).toBe(154);
    expect(linesDuplicated(rec("a", "duplication", [10, null]))).toBe(10);
  });

  it("orders duplication records in their own slots and leaves other kinds put", () => {
    const records = [
      rec("unused1", "unused_exports", []),
      rec("d-small", "duplication", [5, 5]),
      rec("cycle1", "cycle", []),
      rec("d-b", "duplication", [8, 8]),
      rec("d-big", "duplication", [20, 20]),
      rec("d-a", "duplication", [8, 8]),
    ];

    expect(orderDuplication(records).map((one) => one.id)).toEqual([
      "unused1",
      "d-big",
      "cycle1",
      "d-a",
      "d-b",
      "d-small",
    ]);
  });
});

describe("loadFindings with a stored structure document", () => {
  const COMMIT = "abc123";
  const scan = JSON.parse(
    readFileSync(join(REPO, "fixtures/check/scan.json"), "utf8"),
  );
  const stored = new FakeFindingsRepository().findingsPath(
    RepositoryRoot.of(ROOT),
    PluginName.of("structure"),
  ).value;

  it("loadFindings reads only: nothing stored gives no document, a not measured line and no write", () => {
    const fake = fakeIo({ commit: COMMIT });
    const results = loadFindings(
      fake.io,
      ROOT,
      repositoryFrom(hashedScan(scan, COMMIT)),
    );

    expect(results.documents).toEqual([]);
    expect(results.measured).toBe(false);
    expect(fake.writes.filter((path) => path === stored)).toEqual([]);
    expect(fake.files.has(stored)).toBe(false);
  });
});
