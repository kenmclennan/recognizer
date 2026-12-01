import {
  DEFAULT_DUPLICATION_SETTINGS,
  STRUCTURE_SENSOR_VERSION,
} from "@recognizer/core";
import { describe, expect, it } from "vitest";
import { checkScenario } from "./support/check-scenario.js";

const STRUCTURE = ".recognizer/cache/findings/structure.json";

function duplicate(id: string) {
  return {
    id,
    kind: "duplication",
    severity: "warning",
    principle: "dont-repeat-yourself",
    fix_pattern: "extract-shared-function",
    summary: id,
    evidence: {
      modules: ["shop/domain/order.py"],
      members: [1, 2].map((index) => ({
        module: "shop/domain/order.py",
        name: `m${index}`,
        file: "shop/domain/order.py",
        lines: [1, 6] as [number, number],
      })),
    },
  };
}

async function seeded(
  options: {
    version?: string;
    duplication?: boolean;
    complexity?: boolean;
    findings?: ReturnType<typeof duplicate>[];
  } = {},
) {
  const probe = checkScenario();

  await probe.check(["--json"]);

  const document = JSON.parse(probe.read(STRUCTURE));

  document.sensor.version = options.version ?? STRUCTURE_SENSOR_VERSION;

  if (options.duplication ?? true) {
    document.settings.duplication = { ...DEFAULT_DUPLICATION_SETTINGS };
  }

  if (options.complexity ?? true) {
    document.settings.complexity_limit = 10;
  }

  document.findings = [...document.findings, ...(options.findings ?? [])];

  return checkScenario({ files: { [STRUCTURE]: JSON.stringify(document) } });
}

async function check(
  scenario: Awaited<ReturnType<typeof seeded>>,
  ...argv: string[]
) {
  const { exit, out, err } = await scenario.check(argv);

  return { code: exit, out, err };
}

function structureStatus(out: string) {
  return JSON.parse(out).sensors.find(
    (one: { name: string }) => one.name === "structure",
  );
}

describe("check never reports unmeasured parts as measured", () => {
  it("reports partial when a stored document of another version held zero duplication", async () => {
    const fake = await seeded({ version: "20", complexity: true });
    const { out, err } = await check(fake, "--json");

    expect(structureStatus(out).status).toBe("partial");
    expect(structureStatus(out).not_measured).toContain("duplication");
    expect(err).toContain("duplication not measured since the last scan");
  });

  it("stays ran for a measured zero at the current version", async () => {
    const fake = await seeded();
    const { out, err } = await check(fake, "--json");

    expect(structureStatus(out).status).toBe("ran");
    expect(structureStatus(out)).not.toHaveProperty("not_measured");
    expect(structureStatus(out).settings.duplication).toBeDefined();
    expect(err).toBe(
      "partly checked: 9 files in python: the installed scanner publishes no supertype rules for them, so their supertype findings are unknown, not clean\n",
    );
  });

  it("drops duplication findings stored by another version", async () => {
    const fake = await seeded({
      version: "20",
      findings: [duplicate("duplication:x"), duplicate("duplication:y")],
    });
    const { out } = await check(fake, "--json");

    expect(structureStatus(out).status).toBe("partial");
    expect(out).not.toContain("duplication:x");
    expect(out).not.toContain("duplication:y");
  });

  it("keeps duplication findings stored by the current version", async () => {
    const fake = await seeded({
      findings: [duplicate("duplication:x"), duplicate("duplication:y")],
    });
    const { out } = await check(fake, "--json");

    expect(structureStatus(out).status).toBe("ran");
    expect(out).toContain("duplication:x");
    expect(out).toContain("duplication:y");
  });

  it("reports exactly the unmeasured parts", async () => {
    const onlyComplexity = (
      await check(await seeded({ complexity: false }), "--json")
    ).out;
    const both = (
      await check(
        await seeded({ duplication: false, complexity: false }),
        "--json",
      )
    ).out;

    expect(structureStatus(onlyComplexity).not_measured).toEqual([
      "complexity",
    ]);
    expect(structureStatus(both).not_measured).toEqual([
      "duplication",
      "complexity",
    ]);
  });

  it("text line names unmeasured parts", async () => {
    const { out } = await check(await seeded({ duplication: false }));

    expect(out).toMatch(
      /^sensor structure: .* \(not measured: duplication\)$/m,
    );
  });

  it("partial does not change the exit code", async () => {
    const measured = await check(await seeded(), "--json");
    const partial = await check(await seeded({ version: "20" }), "--json");

    expect(structureStatus(partial.out).status).toBe("partial");
    expect(partial.code).toBe(measured.code);
  });

  it("failed structure phase then check", async () => {
    const stale = await seeded({
      version: "20",
      findings: [duplicate("duplication:x")],
    });
    const broken = ".recognizer/policy.yaml";
    const good = stale.read(broken);

    stale.cache(broken, "components: {}\n");

    const scan = await stale.run(["scan", stale.repository]);

    expect(scan.exit).toBe(1);

    stale.cache(broken, good);

    const result = await check(stale, "--json");
    const output = result.out;
    const out = output.slice(output.indexOf("{\n"));

    expect(structureStatus(out).status).toBe("partial");
    expect(structureStatus(out).not_measured).toContain("duplication");
    expect(out).not.toContain("duplication:x");
  });

  it("load path rejects another version", async () => {
    const fake = await seeded({
      version: "20",
      findings: [duplicate("duplication:x")],
    });
    const { out } = await check(fake, "--json");
    const rewritten = JSON.parse(fake.read(STRUCTURE));

    expect(out).not.toContain("duplication:x");
    expect(rewritten.sensor.version).toBe(STRUCTURE_SENSOR_VERSION);
    expect(
      rewritten.findings.some(
        (one: { id: string }) => one.id === "duplication:x",
      ),
    ).toBe(false);
  });
});
