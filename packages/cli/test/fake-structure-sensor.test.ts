import { describe, expect, it } from "vitest";
import { checkArgs, FIXTURE } from "./helpers.js";
import { cliRoot } from "./roots.js";
import { FakeIo } from "./support/fake-io.js";
import { FakeStructureSensor } from "./support/fake-structure-sensor.js";
import { languageScanner } from "./support/serve-programs.js";
import { StructureFindingFactory } from "./support/structure-finding-factory.js";
import { StructureMeasureFactory } from "./support/structure-measure-factory.js";
import { StructureResultFactory } from "./support/structure-result-factory.js";

const WORK = "/work";

async function checked(sensor: FakeStructureSensor) {
  const io = new FakeIo({
    programs: {
      ...sensor.programs(),
      "recognizer-scan-python": languageScanner("python"),
    },
  });

  sensor.register(io);
  io.files.seedFrom(FIXTURE, WORK);

  const cli = cliRoot({ over: io });
  const code = await cli.run(checkArgs(WORK));

  return { code, report: JSON.parse(cli.out()), err: cli.err() };
}

describe("the fake structure sensor", () => {
  it("reports the violation a factory built as check's violation", async () => {
    const findings = new StructureFindingFactory();
    const measures = new StructureMeasureFactory();
    const sensor = new FakeStructureSensor(
      new StructureResultFactory().result({
        findings: [findings.violation({ files: ["shop/main.py"] })],
        metrics: [measures.module({ id: "shop/main.py" })],
      }),
    );

    const { code, report } = await checked(sensor);

    expect(code).toBe(1);
    expect(report.violations).toHaveLength(1);
    expect(report.violations[0].from).toBe("shop/main.py");
  });

  it("reports the warning a factory built as check's warning", async () => {
    const findings = new StructureFindingFactory();
    const measures = new StructureMeasureFactory();
    const sensor = new FakeStructureSensor(
      new StructureResultFactory().result({
        warnings: [
          findings.warning("orphan", { files: ["shop/legacy/helpers.py"] }),
        ],
        metrics: [measures.module({ id: "shop/legacy/helpers.py" })],
      }),
    );

    const { report } = await checked(sensor);

    expect(report.violations).toEqual([]);
    expect(report.warnings).toEqual([
      expect.objectContaining({
        id: "orphan",
        principle: "dead-code",
        evidence: { modules: ["shop/legacy/helpers.py"] },
      }),
    ]);
  });

  it("reports the module measures a factory built as check's metrics", async () => {
    const measures = new StructureMeasureFactory();
    const sensor = new FakeStructureSensor(
      new StructureResultFactory().result({
        metrics: [
          measures.module({ id: "shop/main.py", efferent: 2, instability: 1 }),
        ],
      }),
    );

    const { report } = await checked(sensor);

    expect(report.metrics).toEqual([
      expect.objectContaining({
        id: "shop/main.py",
        efferent: 2,
        instability: 1,
      }),
    ]);
  });

  it("answers the result it was last given and records each run", async () => {
    const measures = new StructureMeasureFactory();
    const results = new StructureResultFactory();
    const sensor = new FakeStructureSensor(
      results.result({ metrics: [measures.module({ id: "shop/main.py" })] }),
    );

    sensor.answer(
      results.result({
        findings: [
          new StructureFindingFactory().violation({ files: ["shop/main.py"] }),
        ],
        metrics: [measures.module({ id: "shop/main.py" })],
      }),
    );

    const { report } = await checked(sensor);

    expect(report.violations).toHaveLength(1);
    expect(sensor.runs).toHaveLength(1);
    expect(sensor.runs[0]?.[0]).toBe("run");
  });
});
