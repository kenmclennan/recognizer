import { describe, expect, it } from "vitest";
import {
  FindDescribeGapUseCase,
  ReadDescriptionLinesUseCase,
  RepositoryRoot,
  ScanLanguage,
} from "../../src/index.js";
import { createFakes } from "../fakes/container.js";
import { AT, DescribingWorld, ROOT } from "./describing-world.js";

function setup() {
  const world = new DescribingWorld();
  const { structure, config } = createFakes();
  const ids = ["a.py", "b.py", "c.py"];

  structure.save(
    RepositoryRoot.of(ROOT),
    ScanLanguage.of("python"),
    world.repository(...ids),
  );

  const ports = {
    structure,
    describer: world.describer,
    responsibilities: world.responsibilities,
    config,
  };

  return {
    world,
    config,
    ids,
    ports,
    lines: () => new ReadDescriptionLinesUseCase(ports).read(AT),
  };
}

describe("ReadDescriptionLinesUseCase", () => {
  it("lines are grouped against the scan's hashes", () => {
    const { world, lines } = setup();

    world.line("a.py", { sourceHash: "scan-a.py" });
    world.line("b.py", { sourceHash: "old" });

    expect(lines()).toEqual({
      kind: "read",
      at: null,
      described: ["a.py", "b.py"],
      stale: ["b.py", "c.py"],
    });
  });

  it("no describer reads unread", () => {
    const { world, lines } = setup();

    world.describer.registered = false;

    expect(lines()).toEqual({ kind: "unread" });
  });

  it("an invalid config reads unread", () => {
    const { world, config, lines } = setup();

    world.line("a.py", { sourceHash: "scan-a.py" });

    expect(lines()).toMatchObject({ kind: "read" });

    config.invalid = ["describer must be an object"];

    expect(lines()).toEqual({ kind: "unread" });
  });

  it("an invalid responsibilities file reads unread", () => {
    const { world, lines } = setup();

    world.responsibilities.invalid.set(ROOT, "responsibilities is not valid");

    expect(lines()).toEqual({ kind: "unread" });
  });

  it("at is the file's modified time", () => {
    const { world, lines } = setup();

    world.responsibilities.modified.set(ROOT, 1234);

    expect(lines()).toMatchObject({ kind: "read", at: 1234 });
  });

  it("at is null without one", () => {
    const { lines } = setup();

    expect(lines()).toMatchObject({ kind: "read", at: null });
  });

  it("the stale list equals findDescribeGap's for every module", () => {
    const { world, ids, ports, lines } = setup();

    world.line("a.py", { sourceHash: "scan-a.py" });
    world.line("b.py", { sourceHash: "scan-b.py", version: "v0" });

    const read = lines();

    expect(read.kind).toBe("read");
    expect(read.kind === "read" ? read.stale : null).toEqual(
      new FindDescribeGapUseCase(ports).find(AT, ids),
    );
  });
});
