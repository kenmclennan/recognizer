import { DescriberRef } from "../describing/describer-ref.value-object.js";
import type { CommitId } from "../shared/commit-id.value-object.js";
import type { RepositoryRoot } from "../shared/repository-root.value-object.js";
import type { DocumentValidators } from "./document-validators.port.js";
import type { Plugin } from "./plugin.entity.js";
import {
  PluginCheck,
  type PluginCheckResult,
} from "./plugin-check.value-object.js";
import { PluginEvents } from "./plugin-events.value-object.js";
import type { LeftDocument } from "./plugin-manifest.value-object.js";
import type { ProgramRun } from "./programs.port.js";

export type VerbArguments =
  | { readonly ready: true; readonly args: readonly string[] }
  | { readonly ready: false; readonly result: PluginCheckResult };

export class PluginVerbAnswers {
  private static readonly NAMES = [
    "check-verb",
    "guide-verb",
    "run-verb",
    "events",
    "stop",
  ];

  constructor(private readonly validators: DocumentValidators) {}

  needManifest(): PluginCheckResult[] {
    return this.checks().map((check) => check.needsManifest());
  }

  allFail(reason: string): PluginCheckResult[] {
    return this.checks().map((check) => check.fail(reason));
  }

  runArguments(
    name: string,
    plugin: Plugin,
    repository: RepositoryRoot,
    commit: CommitId,
    outputFile: string,
    request: string | undefined,
  ): VerbArguments {
    const check = new PluginCheck(name);
    const noDefault = plugin.noDefaultProblem(request, DescriberRef.RUN_WORDS);

    if (noDefault !== null) {
      return { ready: false, result: check.fail(noDefault) };
    }

    const args = plugin.runArguments(
      { repository: repository.value, commit: commit.value },
      outputFile,
      request,
      DescriberRef.RUN_WORDS,
    );

    return args === null
      ? {
          ready: false,
          result: check.result("warn", "not run: pass --request"),
        }
      : { ready: true, args };
  }

  checkVerb(plugin: Plugin, invoke: () => ProgramRun): PluginCheckResult {
    const check = new PluginCheck("check-verb");

    if (!plugin.declaresCheck()) {
      return check.result("ok", "declares no check");
    }

    const run = invoke();

    if (!run.started || run.status !== 0) {
      return check.fail(`check exited ${run.status ?? "without a status"}`);
    }

    const read = this.validators.parse(run.stdout);

    if (!read.parsed) {
      return check.fail("stdout is not one JSON document");
    }

    const problem = this.validators.check(read.document);

    return problem === null
      ? check.ok()
      : check.fail(`the check document ${problem}`);
  }

  guideVerb(run: ProgramRun): PluginCheckResult {
    const check = new PluginCheck("guide-verb");

    if (!run.started || run.status !== 0) {
      return check.fail(`guide exited ${run.status ?? "without a status"}`);
    }

    return run.stderr === "" ? check.ok() : check.fail("guide wrote to stderr");
  }

  runVerb(
    plugin: Plugin,
    run: ProgramRun,
    left: () => LeftDocument,
  ): PluginCheckResult {
    const check = new PluginCheck("run-verb");

    if (!run.started) {
      return check.fail("run could not be started");
    }

    if (run.timedOut === true) {
      return check.fail("run did not finish within its time limit");
    }

    if (run.status !== 0) {
      return this.events(run).hasDiagnosis()
        ? check.ok()
        : check.fail(
            `run exited ${run.status ?? "without a status"} with no diagnosis event`,
          );
    }

    if (!plugin.writesDocument()) {
      return run.stdout.trim() === ""
        ? check.fail("run printed nothing")
        : check.ok();
    }

    const document = left();

    if (document.state === "absent") {
      return check.fail("wrote no document");
    }

    return document.state === "invalid"
      ? check.fail(`the document is invalid: ${document.message}`)
      : check.ok();
  }

  eventsOf(run: ProgramRun | null): PluginCheckResult {
    return run === null
      ? new PluginCheck("events").ok()
      : this.events(run).verdict().result("events");
  }

  stopped(
    plugin: Plugin,
    run: ProgramRun,
    sent: boolean,
    left: () => LeftDocument,
  ): PluginCheckResult {
    return plugin.stopVerdict(run, sent, left, this.events(run)).result("stop");
  }

  lateStop(graceMs: number): PluginCheckResult {
    return new PluginCheck("stop").fail(
      `did not exit within ${graceMs / 1000} seconds of SIGTERM`,
    );
  }

  leftDocument(plugin: Plugin, text: string): LeftDocument {
    const read = this.validators.parse(text);

    if (!read.parsed) {
      return { state: "invalid", message: "it is not valid JSON" };
    }

    const invalid = plugin.documentProblem(read.document, this.validators);

    return invalid === null
      ? { state: "valid", document: read.document as Record<string, unknown> }
      : { state: "invalid", message: invalid };
  }

  private events(run: ProgramRun): PluginEvents {
    return new PluginEvents(
      run.stderr,
      (value) => this.validators.event(value),
      (text) => this.validators.parse(text),
    );
  }

  private checks(): PluginCheck[] {
    return PluginVerbAnswers.NAMES.map((name) => new PluginCheck(name));
  }
}
