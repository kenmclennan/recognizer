import {
  Registration,
  RegistrationFileName,
  type StructureResult,
} from "@recognizer/core";
import {
  manifestText,
  packageVersion,
} from "../../../sensor-structure/src/manifest.js";
import { overlayValues } from "../../../sensor-structure/src/overlay.js";
import { sensorFindingsDocument } from "../../src/adapters/filesystem/findings-translator.js";
import type { RunResult } from "../../src/cli.js";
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

  private report(call: ProgramCall): void {
    const document = sensorFindingsDocument(this.result.document);
    const values = overlayValues({
      complexity: null,
      functionLength: {},
      duplication: null,
      modules: this.result.metrics,
      folders: this.result.folder_metrics,
    });
    const overlay = Object.fromEntries(
      Object.entries(values).filter(([, byId]) => Object.keys(byId).length > 0),
    );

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
