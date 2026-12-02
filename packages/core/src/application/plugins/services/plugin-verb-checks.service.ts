import { DESCRIBER_RUN_WORDS } from "../../../domain/describing/describer-run-words.value-object.js";
import { joinPath } from "../../../domain/path.js";
import { EVENT_PREFIX } from "../../../domain/plugin-event.js";
import {
  PluginCheck,
  type PluginCheckOptions,
  type PluginCheckResult,
} from "../../../domain/plugins/plugin-check.value-object.js";
import { PluginEvents } from "../../../domain/plugins/plugin-events.value-object.js";
import {
  type LeftDocument,
  type Manifest,
  OPEN_RUN_LIMIT_MS,
  PluginManifest,
} from "../../../domain/plugins/plugin-manifest.value-object.js";
import type { PluginPorts } from "../../../domain/plugins/plugin-ports.port.js";
import type { ProgramRun } from "../../../domain/plugins/programs.port.js";

export type PluginVerbCheckPorts = Pick<
  PluginPorts,
  "programs" | "sandbox" | "validators"
>;

export interface PluginWorkspace {
  readonly repository: string;
  readonly commit: string;
  readonly output: string;
  readonly cleanup: () => void;
}

interface VerbRun {
  readonly result: ProgramRun | null;
  readonly checked: PluginCheckResult;
}

export class PluginVerbChecksService {
  private static readonly NAMES = [
    "check-verb",
    "guide-verb",
    "run-verb",
    "events",
    "stop",
  ];

  private static readonly STOP_WAIT_FIRST_EVENT_MS = 2000;

  private static readonly DEFAULT_GRACE_MS = 10_000;

  constructor(private readonly ports: PluginVerbCheckPorts) {}

  async results(
    command: string,
    manifest: Manifest | null,
    options: PluginCheckOptions,
  ): Promise<PluginCheckResult[]> {
    const checks = PluginVerbChecksService.NAMES.map(
      (name) => new PluginCheck(name),
    );

    if (manifest === null) {
      return checks.map((check) => check.needsManifest());
    }

    const workspace = this.workspace(manifest, options);

    if (typeof workspace === "string") {
      return checks.map((check) => check.fail(workspace));
    }

    try {
      const verb = this.runVerb(command, manifest, workspace, options);

      return [
        this.checkVerb(command, manifest, workspace),
        this.guideVerb(command, workspace),
        verb.checked,
        verb.result === null
          ? new PluginCheck("events").ok()
          : this.events(verb.result).verdict().result("events"),
        await this.stop(command, manifest, workspace, options),
      ];
    } finally {
      workspace.cleanup();
    }
  }

  async stop(
    command: string,
    manifest: Manifest,
    workspace: PluginWorkspace,
    options: PluginCheckOptions,
  ): Promise<PluginCheckResult> {
    const check = new PluginCheck("stop");
    const outputFile = joinPath(workspace.output, "stop.json");
    const entity = new PluginManifest(manifest);
    const args = entity.runArguments(
      workspace,
      outputFile,
      options.request,
      DESCRIBER_RUN_WORDS,
    );
    const noDefault = entity.noDefaultProblem(
      options.request,
      DESCRIBER_RUN_WORDS,
    );

    if (noDefault !== null) {
      return check.fail(noDefault);
    }

    if (args === null) {
      return check.result("warn", "not run: pass --request");
    }

    const grace = options.graceMs ?? PluginVerbChecksService.DEFAULT_GRACE_MS;
    let sent = false;
    let finished = false;
    let announce: () => void = () => {};
    const announced = new Promise<null>((resolve) => {
      announce = () => resolve(null);
    });
    const call = this.ports.programs.start(command, args, {
      cwd: workspace.repository,
      onStderrLine: (line) => {
        if (line.startsWith(EVENT_PREFIX)) {
          send();
        }
      },
    });

    function send(): void {
      if (sent || finished) {
        return;
      }

      sent = true;
      call.kill("SIGTERM");
      announce();
    }

    const settled = call.result.then((value) => {
      finished = true;

      return value;
    });
    const cancelFirstEvent = this.ports.programs.after(
      PluginVerbChecksService.STOP_WAIT_FIRST_EVENT_MS,
      send,
    );
    const early = await Promise.race([settled, announced]);

    cancelFirstEvent();

    const verdict = (run: ProgramRun, wasSent: boolean) =>
      entity
        .stopVerdict(
          run,
          wasSent,
          () => this.leftDocument(manifest, outputFile),
          this.events(run),
        )
        .result("stop");

    if (early !== null) {
      return verdict(early, false);
    }

    let cancelGrace: () => void = () => {};
    const waited = await Promise.race([
      settled,
      new Promise<"late">((resolve) => {
        cancelGrace = this.ports.programs.after(grace, () => resolve("late"));
      }),
    ]);

    cancelGrace();

    if (waited === "late") {
      call.kill("SIGKILL");
      await settled;

      return check.fail(
        `did not exit within ${grace / 1000} seconds of SIGTERM`,
      );
    }

    return verdict(waited, true);
  }

  private workspace(
    manifest: Manifest,
    options: PluginCheckOptions,
  ): PluginWorkspace | string {
    const { sandbox } = this.ports;
    const output = sandbox.makeTempDir();

    if (options.repository !== undefined) {
      const head = this.git(options.repository, "rev-parse", "HEAD");

      if (!head.started || head.status !== 0) {
        sandbox.removeDir(output);

        return `${options.repository} has no git commit`;
      }

      return {
        repository: options.repository,
        commit: head.stdout.trim(),
        output,
        cleanup: () => sandbox.removeDir(output),
      };
    }

    const repository = sandbox.makeTempDir();
    const cleanup = () => {
      sandbox.removeDir(repository);
      sandbox.removeDir(output);
    };

    for (const extension of new PluginManifest(manifest).sampleExtensions()) {
      sandbox.writeFile(joinPath(repository, `sample${extension}`), "\n");
    }

    sandbox.writeFile(joinPath(repository, "README"), "sample\n");

    const steps = [
      ["init", "-q"],
      ["add", "-A"],
      ["commit", "-q", "-m", "sample"],
    ];

    for (const step of steps) {
      const done = this.git(repository, ...step);

      if (!done.started || done.status !== 0) {
        cleanup();

        return `could not make a sample repository: git ${step[0]} failed`;
      }
    }

    const head = this.git(repository, "rev-parse", "HEAD");

    return { repository, commit: head.stdout.trim(), output, cleanup };
  }

  private git(repository: string, ...args: string[]): ProgramRun {
    return this.ports.programs.run("git", [
      "-C",
      repository,
      "-c",
      "user.name=recognizer",
      "-c",
      "user.email=recognizer@example.invalid",
      "-c",
      "commit.gpgsign=false",
      ...args,
    ]);
  }

  private checkVerb(
    command: string,
    manifest: Manifest,
    workspace: PluginWorkspace,
  ): PluginCheckResult {
    const check = new PluginCheck("check-verb");

    if (!manifest.check) {
      return check.result("ok", "declares no check");
    }

    const checkArgs =
      manifest.kind === "sensor"
        ? ["check", "--repository", workspace.repository]
        : ["check"];
    const run = this.ports.programs.run(command, checkArgs, {
      cwd: workspace.repository,
      timeoutMs: OPEN_RUN_LIMIT_MS,
    });

    if (!run.started || run.status !== 0) {
      return check.fail(`check exited ${run.status ?? "without a status"}`);
    }

    const read = this.ports.validators.parse(run.stdout);

    if (!read.parsed) {
      return check.fail("stdout is not one JSON document");
    }

    const problem = this.ports.validators.check(read.document);

    return problem === null
      ? check.ok()
      : check.fail(`the check document ${problem}`);
  }

  private guideVerb(
    command: string,
    workspace: PluginWorkspace,
  ): PluginCheckResult {
    const check = new PluginCheck("guide-verb");
    const run = this.ports.programs.run(command, ["guide"], {
      cwd: workspace.repository,
    });

    if (!run.started || run.status !== 0) {
      return check.fail(`guide exited ${run.status ?? "without a status"}`);
    }

    return run.stderr === "" ? check.ok() : check.fail("guide wrote to stderr");
  }

  private runVerb(
    command: string,
    manifest: Manifest,
    workspace: PluginWorkspace,
    options: PluginCheckOptions,
  ): VerbRun {
    const check = new PluginCheck("run-verb");
    const outputFile = joinPath(workspace.output, "document.json");
    const entity = new PluginManifest(manifest);
    const args = entity.runArguments(
      workspace,
      outputFile,
      options.request,
      DESCRIBER_RUN_WORDS,
    );
    const noDefault = entity.noDefaultProblem(
      options.request,
      DESCRIBER_RUN_WORDS,
    );

    if (noDefault !== null) {
      return { result: null, checked: check.fail(noDefault) };
    }

    if (args === null) {
      return {
        result: null,
        checked: check.result("warn", "not run: pass --request"),
      };
    }

    const run = this.ports.programs.run(command, args, {
      cwd: workspace.repository,
      timeoutMs: entity.runLimitMs(),
    });

    if (!run.started) {
      return { result: run, checked: check.fail("run could not be started") };
    }

    if (run.timedOut === true) {
      return {
        result: run,
        checked: check.fail("run did not finish within its time limit"),
      };
    }

    if (run.status !== 0) {
      return {
        result: run,
        checked: this.events(run).hasDiagnosis()
          ? check.ok()
          : check.fail(
              `run exited ${run.status ?? "without a status"} with no diagnosis event`,
            ),
      };
    }

    if (manifest.kind === "describer") {
      return {
        result: run,
        checked:
          run.stdout.trim() === ""
            ? check.fail("run printed nothing")
            : check.ok(),
      };
    }

    const problem = this.documentProblem(manifest, outputFile);

    return {
      result: run,
      checked: problem === null ? check.ok() : check.fail(problem),
    };
  }

  private events(run: ProgramRun): PluginEvents {
    const { validators } = this.ports;

    return new PluginEvents(
      run.stderr,
      (value) => validators.event(value),
      (text) => validators.parse(text),
    );
  }

  private documentProblem(manifest: Manifest, file: string): string | null {
    const left = this.leftDocument(manifest, file);

    if (left.state === "absent") {
      return "wrote no document";
    }

    return left.state === "invalid"
      ? `the document is invalid: ${left.message}`
      : null;
  }

  private leftDocument(manifest: Manifest, file: string): LeftDocument {
    const { sandbox, validators } = this.ports;

    if (!sandbox.exists(file)) {
      return { state: "absent" };
    }

    let text: string;

    try {
      text = sandbox.readFile(file);
    } catch (error) {
      return { state: "invalid", message: (error as Error).message };
    }

    const read = validators.parse(text);

    if (!read.parsed) {
      return { state: "invalid", message: "it is not valid JSON" };
    }

    const invalid =
      manifest.kind === "scanner"
        ? validators.scan(read.document)
        : validators.findings(read.document, { name: manifest.name });

    return invalid === null
      ? { state: "valid", document: read.document as Record<string, unknown> }
      : { state: "invalid", message: invalid };
  }
}
