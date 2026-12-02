import {
  coreSentenceOf,
  DEFAULT_STRUCTURE_SETTINGS,
  LanguageBehaviour,
} from "@recognizer/core";
import { overlayValues } from "../../../sensor-structure/src/overlay.js";
import { sensorFindingsDocument } from "../../src/adapters/filesystem/findings-translator.js";
import { parsePolicy } from "../../src/adapters/filesystem/policy-translator.js";
import { readRepository } from "../../src/adapters/filesystem/scan-translator.js";
import { structureSensor } from "../../src/index.js";
import { FIXTURE_LANGUAGES } from "../language-behaviour-fixture.js";
import type { Program } from "./io/processes.js";
import { event } from "./sensor-program.js";

export function structureProgram(manifestText: () => string): Program {
  return (call) => {
    const [verb] = call.args;
    const done = { started: true, status: 0, stdout: "", stderr: "" };

    if (verb === "manifest") {
      return { ...done, stdout: manifestText() };
    }

    if (verb === "--version") {
      return { ...done, stdout: "0.1.0\n" };
    }

    if (verb !== "run") {
      return { ...done, status: 2 };
    }

    const argument = (flag: string) =>
      call.args[call.args.indexOf(flag) + 1] as string;
    const root = argument("--repository");
    const commit = argument("--commit");
    const scans = call.files
      .list(`${root}/.recognizer/cache`)
      .filter((path) => /\/scan\.[^/]+\.json$/.test(path));
    const repository = readRepository(
      scans.map((path) => ({
        language: (/scan\.([^/.]+)\.json$/.exec(path)?.[1] ?? "") as never,
        document: JSON.parse(call.files.readFile(path)),
      })),
    );
    const policyPath = `${root}/.recognizer/policy.yaml`;
    const policy = call.files.exists(policyPath)
      ? parsePolicy(call.files.readFile(policyPath))
      : null;
    const sensed = structureSensor(
      repository,
      policy,
      DEFAULT_STRUCTURE_SETTINGS,
      { commit, modified: false },
      new LanguageBehaviour(FIXTURE_LANGUAGES),
    );
    const document = sensorFindingsDocument({
      ...sensed.document,
      sensor: { name: "structure", version: "0.1.0" },
      commit,
      modified: false,
    });

    for (const [index, record] of document.findings.entries()) {
      const source = sensed.document.findings[index];

      record.summary =
        (source === undefined ? undefined : coreSentenceOf(source)) ??
        record.summary;
    }

    const values = overlayValues({
      complexity: null,
      functionLength: {},
      duplication: null,
      modules: sensed.metrics,
      folders: sensed.folder_metrics,
    });
    const overlay = Object.fromEntries(
      Object.entries(values).filter(([, byId]) => Object.keys(byId).length > 0),
    );

    call.stderr(
      `${event({ event: "start", total: Math.max(repository.files.length, 1), unit: "modules" })}\n`,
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
        modified: false,
        settings: document.settings,
        inputs: document.inputs,
      })}\n`,
    );

    return done;
  };
}
