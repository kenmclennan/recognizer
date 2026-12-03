import { chmodSync, copyFileSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { makeTempDir } from "../../../../tools/scripts/temp-dirs.mjs";
import { type Io, nodeIo } from "../../src/cli.js";
import { REPO } from "../helpers.js";
import { FakeIo } from "../support/fake-io.js";
import { FakeStructureSensor } from "../support/fake-structure-sensor.js";
import { StructureFindingFactory } from "../support/structure-finding-factory.js";
import { StructureMeasureFactory } from "../support/structure-measure-factory.js";
import { StructureResultFactory } from "../support/structure-result-factory.js";

const SENSOR_BIN = join(REPO, "packages/sensor-structure/dist/bin.js");
const FIXTURE = join(REPO, "fixtures/check");
const EVENT_PREFIX = "recognizer-event ";
const REPORTING = { RECOGNIZER_PROTOCOL: "4" };

interface Subject {
  readonly io: Io;
  readonly command: string;
  readonly repository: string;
}

interface Ran {
  status: number | null;
  stdout: string;
  events: Record<string, unknown>[];
}

async function ran(subject: Subject, args: string[]): Promise<Ran> {
  const events: Record<string, unknown>[] = [];
  const result = await subject.io.runAsync(subject.command, args, {
    env: REPORTING,
    onStderrLine: (line) => {
      if (line.startsWith(EVENT_PREFIX)) {
        events.push(JSON.parse(line.slice(EVENT_PREFIX.length)));
      }
    },
  }).result;

  return { status: result.status, stdout: result.stdout, events };
}

function runArgs(subject: Subject): string[] {
  return [
    "run",
    "--repository",
    subject.repository,
    "--commit",
    "abc",
    "--output",
    join(subject.repository, ".recognizer/cache/findings/structure.json"),
  ];
}

function suite(title: string, make: () => Subject): void {
  describe(title, () => {
    it("prints the structure sensor's manifest", async () => {
      const { status, stdout } = await ran(make(), ["manifest"]);

      expect(status).toBe(0);
      expect(JSON.parse(stdout).name).toBe("structure");
    });

    it("prints one version line", async () => {
      const { status, stdout } = await ran(make(), ["--version"]);

      expect(status).toBe(0);
      expect(stdout).toMatch(/^\d+\.\d+\.\d+\n$/);
    });

    it("answers its readiness check with no gaps", async () => {
      const { status, stdout } = await ran(make(), ["check"]);

      expect(status).toBe(0);
      expect(JSON.parse(stdout)).toEqual({ gaps: [], notes: [] });
    });

    it("exits 2 when the first argument is not a verb", async () => {
      const { status } = await ran(make(), ["--repository"]);

      expect(status).toBe(2);
    });

    it("reports a run as start, result and settled events with its violation", async () => {
      const subject = make();
      const { status, events } = await ran(subject, runArgs(subject));
      const [start, result, settled] = events;
      const findings = result?.findings as Record<string, unknown>[];

      expect(status).toBe(0);
      expect(events.map((one) => one.event).slice(0, 3)).toEqual([
        "start",
        "result",
        "settled",
      ]);
      expect(start).toEqual(
        expect.objectContaining({ total: expect.any(Number), unit: "modules" }),
      );
      expect(result?.overlay).toEqual(expect.any(Object));
      expect(findings).toContainEqual(
        expect.objectContaining({
          kind: "rule-violation",
          id: expect.any(String),
          principle: expect.any(String),
          severity: "violation",
          summary: expect.any(String),
          evidence: expect.objectContaining({ modules: expect.any(Array) }),
        }),
      );
      expect(settled).toEqual(
        expect.objectContaining({
          modified: expect.any(Boolean),
          settings: expect.any(Object),
        }),
      );
    });
  });
}

suite("structure sensor contract (fake)", () => {
  const sensor = new FakeStructureSensor(
    new StructureResultFactory().result({
      findings: [
        new StructureFindingFactory().violation({ files: ["shop/main.py"] }),
      ],
      metrics: [new StructureMeasureFactory().module({ id: "shop/main.py" })],
    }),
  );

  return {
    io: new FakeIo({ programs: sensor.programs() }),
    command: FakeStructureSensor.COMMAND,
    repository: "/work",
  };
});

suite("structure sensor contract (real sensor)", () => {
  const directory = makeTempDir("structure-sensor-contract-");
  const repository = join(directory, "repository");
  const command = join(directory, FakeStructureSensor.COMMAND);

  mkdirSync(join(repository, ".recognizer/cache"), { recursive: true });
  copyFileSync(
    join(FIXTURE, "scan.json"),
    join(repository, ".recognizer/cache/scan.python.json"),
  );
  copyFileSync(
    join(FIXTURE, ".recognizer/policy.yaml"),
    join(repository, ".recognizer/policy.yaml"),
  );
  writeFileSync(
    command,
    `#!/bin/sh\nexec "${process.execPath}" "${SENSOR_BIN}" "$@"\n`,
  );
  chmodSync(command, 0o755);

  return { io: nodeIo(), command, repository };
});
