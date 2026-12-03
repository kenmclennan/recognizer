import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  DuplicatedLines,
  DuplicationRanking,
  type Finding,
  FindingNotes,
  PluginName,
  RepositoryRoot,
  type WarningKind,
} from "@recognizer/core";
import { describe, expect, it } from "vitest";
import { FakeFindingsRepository } from "../../core/test/fakes/fake-findings-repository.js";
import { loadFindings } from "../src/load-findings.js";
import { REPO } from "./helpers.js";
import { repositoryFrom } from "./repository-from.js";
import {
  fakeIo,
  hashedScan,
  ROOT,
  TYPESCRIPT,
} from "./support/scan-fake-io.js";
import { StructureFindingFactory } from "./support/structure-finding-factory.js";
import { StructureResultFactory } from "./support/structure-result-factory.js";

describe("FindingNotes principle text", () => {
  const findings = new StructureFindingFactory();
  const record = (id: string, principle: string): Finding =>
    findings
      .warning("orphan", { id: `orphan:${id}`, principle, files: ["a.py"] })
      .toFinding();

  it("names a registered principle and keeps an unregistered one as written", () => {
    const found = new FindingNotes(
      [
        {
          findings: [
            record("one", "dead-code"),
            record("two", "old-principle"),
            record("three", "published-principle"),
          ],
        },
      ],
      [{ id: "published-principle", name: "A published principle" }],
    ).byModule();

    expect(found.get("a.py")?.map((finding) => finding.why)).toEqual([
      "Dead code",
      "old-principle",
      "A published principle",
    ]);
  });
});

describe("FindingNotes over the structure document", () => {
  const MONEY = "app/domain/money.py";
  const ORDER = "app/domain/order.py";

  it("attaches a cycle warning to every module in it", () => {
    const findings = new StructureFindingFactory();
    const { document } = new StructureResultFactory().result({
      warnings: [
        findings.warning("cycle", {
          id: `cycle:${MONEY},${ORDER}`,
          files: [MONEY, ORDER],
        }),
      ],
    });
    const found = new FindingNotes([document], []).byModule();

    expect(found.get(MONEY)?.map((f) => f.severity)).toEqual(["warning"]);
    expect(found.get(ORDER)?.map((f) => f.why)).toContain("Levelization");
  });

  it("lists a module's violation before its warnings", () => {
    const findings = new StructureFindingFactory();
    const { document } = new StructureResultFactory().result({
      findings: [
        findings.warning("orphan", { files: [ORDER] }).toFinding(),
        findings.violation({ files: [ORDER] }),
      ],
    });
    const found = new FindingNotes([document], []).byModule();

    expect(found.get(ORDER)?.map((f) => f.severity)).toEqual([
      "violation",
      "warning",
    ]);
  });
});

describe("DuplicatedLines and DuplicationRanking", () => {
  const findings = new StructureFindingFactory();
  const rec = (
    id: string,
    kind: WarningKind,
    sizes: (number | null)[],
  ): Finding =>
    findings
      .warning(kind, {
        id: `${kind}:${id}`,
        principle: "p",
        files: ["m"],
        members: sizes.map((size, index) => ({
          file: "m",
          name: `n${index}`,
          ...(size === null ? {} : { lines: [1, size] as [number, number] }),
        })),
      })
      .toFinding();

  it("sums unequal members and counts a member without lines as 0", () => {
    expect(
      new DuplicatedLines(rec("a", "duplication", [46, 51, 57])).count(),
    ).toBe(154);
    expect(
      new DuplicatedLines(rec("a", "duplication", [10, null])).count(),
    ).toBe(10);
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

    expect(
      new DuplicationRanking(records).ranked().map((one) => one.id),
    ).toEqual([
      "unused_exports:unused1",
      "duplication:d-big",
      "cycle:cycle1",
      "duplication:d-a",
      "duplication:d-b",
      "duplication:d-small",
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
