import {
  Registration,
  RegistrationFileName,
  RepositoryRoot,
} from "@recognizer/core";
import type { StructureResult } from "../../../sensor-structure/src/domain/measurement/structure/structure-sensing.value-object.js";
import {
  manifestText,
  packageVersion,
} from "../../../sensor-structure/src/manifest.js";
import {
  overlayDocument,
  overlayValues,
} from "../../../sensor-structure/src/overlay.js";
import { FindingsAdapter } from "../../src/adapters/filesystem/findings-adapter.js";
import { sensorFindingsDocument } from "../../src/adapters/filesystem/findings-translator.js";
import type { Io, RunResult } from "../../src/cli.js";
import { REGISTRY_FOLDER } from "../registered-plugins.js";
import type { Program, ProgramCall } from "./io/processes.js";
import { event } from "./sensor-program.js";
import { StructureResultFactory } from "./structure-result-factory.js";

interface Registering {
  files: { writeFile(path: string, text: string): void };
}

export class FakeStructureSensor {
  static readonly COMMAND = "recognizer-sense-structure";

  readonly runs: string[][] = [];

  constructor(
    private result: StructureResult = new StructureResultFactory().result(),
  ) {}

  answer(result: StructureResult): void {
    this.result = result;
  }

  programs(): Record<string, Program> {
    return { [FakeStructureSensor.COMMAND]: (call) => this.respond(call) };
  }

  register(io: Registering): void {
    const command = [`/registered/${FakeStructureSensor.COMMAND}`];

    io.files.writeFile(
      `${REGISTRY_FOLDER}/${new RegistrationFileName("sensor", "structure").text()}`,
      new Registration({
        kind: "sensor",
        name: "structure",
        command,
        manifest: [...command, "manifest"],
      }).serialized(),
    );
  }

  leaveRun(io: Registering, root: string): void {
    const document = sensorFindingsDocument(this.result.document);
    const cache = `${root}/.recognizer/cache`;

    io.files.writeFile(
      `${cache}/findings/structure.json`,
      `${JSON.stringify(document, null, 2)}\n`,
    );
    io.files.writeFile(
      `${cache}/overlays/structure.json`,
      `${JSON.stringify(
        overlayDocument(
          "structure",
          packageVersion(),
          document.commit,
          document.modified,
          this.overlay(),
          { ...document.inputs },
        ),
        null,
        2,
      )}\n`,
    );
  }

  settle(io: Io & Registering, root: string): void {
    const document = this.result.document;

    this.register(io);
    new FindingsAdapter(io).save(RepositoryRoot.of(root), document);
    io.files.writeFile(
      `${root}/.recognizer/cache/overlays/structure.json`,
      `${JSON.stringify(
        overlayDocument(
          document.sensor.name,
          document.sensor.version,
          document.commit,
          document.modified,
          this.overlay(),
          document.inputs ?? {},
        ),
        null,
        2,
      )}\n`,
    );
  }

  private respond(call: ProgramCall): RunResult {
    const [verb] = call.args;
    const done = { started: true, status: 0, stdout: "", stderr: "" };

    if (verb === "manifest") {
      return { ...done, stdout: manifestText() };
    }

    if (verb === "--version") {
      return { ...done, stdout: `${packageVersion()}\n` };
    }

    if (verb === "check") {
      return {
        ...done,
        stdout: `${JSON.stringify({ gaps: [], notes: [] })}\n`,
      };
    }

    if (verb !== "run") {
      return { ...done, status: 2 };
    }

    this.runs.push([...call.args]);
    this.report(call);

    return done;
  }

  private overlay(): Record<string, Record<string, number>> {
    const values = overlayValues({
      complexity: null,
      functionLength: {},
      duplication: null,
      modules: this.result.metrics,
      folders: this.result.folder_metrics,
    });

    return Object.fromEntries(
      Object.entries(values).filter(([, byId]) => Object.keys(byId).length > 0),
    );
  }

  private report(call: ProgramCall): void {
    const document = sensorFindingsDocument(this.result.document);
    const overlay = this.overlay();

    call.stderr(
      `${event({ event: "start", total: Math.max(this.result.metrics.length, 1), unit: "modules" })}\n`,
    );
    call.stderr(
      `${event({
        event: "result",
        overlay,
        ...(document.findings.length > 0
          ? { findings: document.findings }
          : {}),
      })}\n`,
    );
    call.stderr(
      `${event({
        event: "settled",
        modified: document.modified,
        settings: document.settings,
        inputs: document.inputs,
      })}\n`,
    );
  }
}
