import { joinPath } from "../../../domain/path.js";
import { ManifestChecks } from "../../../domain/plugins/manifest-checks.value-object.js";
import { Plugin } from "../../../domain/plugins/plugin.entity.js";
import type {
  PluginCheckOptions,
  PluginCheckReport,
  PluginCheckResult,
} from "../../../domain/plugins/plugin-check.value-object.js";
import { EVENT_PREFIX } from "../../../domain/plugins/plugin-event.event.js";
import {
  type LeftDocument,
  type Manifest,
  OPEN_RUN_LIMIT_MS,
} from "../../../domain/plugins/plugin-manifest.value-object.js";
import type { PluginPorts } from "../../../domain/plugins/plugin-ports.port.js";
import type { PluginVerbAnswers } from "../../../domain/plugins/plugin-verb-answers.domain-service.js";
import type { ProgramRun } from "../../../domain/plugins/programs.port.js";
import { CommitId } from "../../../domain/shared/commit-id.value-object.js";
import { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";
import type { CheckPlugin } from "./check-plugin.port.js";

export type CheckPluginPorts = Pick<
  PluginPorts,
  "commands" | "samples" | "sandbox" | "validators"
>;

export interface PluginWorkspace {
  readonly repository: string;
  readonly commit: string;
  readonly output: string;
  readonly cleanup: () => void;
}

export class CheckPluginUseCase implements CheckPlugin {
  private static readonly STOP_WAIT_FIRST_EVENT_MS = 2000;

  private static readonly DEFAULT_GRACE_MS = 10_000;

  constructor(
    private readonly ports: CheckPluginPorts,
    private readonly answers: PluginVerbAnswers,
  ) {}

  async check(
    command: string,
    current: number = this.ports.validators.facts.protocol,
    options: PluginCheckOptions = {},
  ): Promise<PluginCheckReport> {
    const { sandbox, validators } = this.ports;
    const directory = sandbox.makeTempDir();
    let checks: ManifestChecks;
    let manifest: Manifest | null = null;

    try {
      const run = this.ports.commands.manifest(
        [command, "manifest"],
        directory,
      );
      const leftovers = sandbox.readDir(directory).map((entry) => entry.name);
      const read = validators.parse(run.stdout);
      const parsed = run.started && run.status === 0 && read.parsed;
      const document = read.parsed ? read.document : null;
      const manifestProblem = parsed ? validators.manifest(document) : null;

      if (parsed && manifestProblem === null) {
        manifest = document as Manifest;
      }

      checks = new ManifestChecks({
        command,
        current,
        run,
        leftovers,
        parsed,
        manifestProblem,
        manifest,
      });
    } finally {
      sandbox.removeDir(directory);
    }

    return {
      command,
      manifest,
      results: [
        ...checks.results(),
        ...(await this.verbResults(command, manifest, options)),
      ],
    };
  }

  async stop(
    command: string,
    plugin: Plugin,
    workspace: PluginWorkspace,
    options: PluginCheckOptions,
  ): Promise<PluginCheckResult> {
    const outputFile = joinPath(workspace.output, "stop.json");
    const prepared = this.answers.runArguments(
      "stop",
      plugin,
      RepositoryRoot.of(workspace.repository),
      CommitId.of(workspace.commit),
      outputFile,
      options.request,
    );

    if (!prepared.ready) {
      return prepared.result;
    }

    const grace = options.graceMs ?? CheckPluginUseCase.DEFAULT_GRACE_MS;
    let sent = false;
    let finished = false;
    let announce: () => void = () => {};
    const announced = new Promise<null>((resolve) => {
      announce = () => resolve(null);
    });
    const call = this.ports.commands.launch([command, ...prepared.args], {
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
    const cancelFirstEvent = this.ports.commands.after(
      CheckPluginUseCase.STOP_WAIT_FIRST_EVENT_MS,
      send,
    );
    const early = await Promise.race([settled, announced]);

    cancelFirstEvent();

    const verdict = (run: ProgramRun, wasSent: boolean) =>
      this.answers.stopped(plugin, run, wasSent, () =>
        this.leftDocument(plugin, outputFile),
      );

    if (early !== null) {
      return verdict(early, false);
    }

    let cancelGrace: () => void = () => {};
    const waited = await Promise.race([
      settled,
      new Promise<"late">((resolve) => {
        cancelGrace = this.ports.commands.after(grace, () => resolve("late"));
      }),
    ]);

    cancelGrace();

    if (waited === "late") {
      call.kill("SIGKILL");
      await settled;

      return this.answers.lateStop(grace);
    }

    return verdict(waited, true);
  }

  private async verbResults(
    command: string,
    manifest: Manifest | null,
    options: PluginCheckOptions,
  ): Promise<PluginCheckResult[]> {
    if (manifest === null) {
      return this.answers.needManifest();
    }

    const plugin = new Plugin(manifest);
    const workspace = this.workspace(plugin, options);

    if (typeof workspace === "string") {
      return this.answers.allFail(workspace);
    }

    try {
      const verb = this.runVerb(command, plugin, workspace, options);

      return [
        this.answers.checkVerb(plugin, () =>
          this.ports.commands.check(
            [command, ...plugin.checkArguments(workspace.repository)],
            { cwd: workspace.repository, timeoutMs: OPEN_RUN_LIMIT_MS },
          ),
        ),
        this.answers.guideVerb(
          this.ports.commands.guide([command, "guide"], workspace.repository),
        ),
        verb.checked,
        this.answers.eventsOf(verb.run),
        await this.stop(command, plugin, workspace, options),
      ];
    } finally {
      workspace.cleanup();
    }
  }

  private workspace(
    plugin: Plugin,
    options: PluginCheckOptions,
  ): PluginWorkspace | string {
    const { sandbox, samples } = this.ports;
    const output = sandbox.makeTempDir();

    if (options.repository !== undefined) {
      const head = samples.head(options.repository);

      if (head === null) {
        sandbox.removeDir(output);

        return `${options.repository} has no git commit`;
      }

      return {
        repository: options.repository,
        commit: head,
        output,
        cleanup: () => sandbox.removeDir(output),
      };
    }

    const repository = sandbox.makeTempDir();
    const cleanup = () => {
      sandbox.removeDir(repository);
      sandbox.removeDir(output);
    };

    for (const extension of plugin.sampleExtensions()) {
      sandbox.writeFile(joinPath(repository, `sample${extension}`), "\n");
    }

    sandbox.writeFile(joinPath(repository, "README"), "sample\n");

    const sample = samples.commitSample(repository);

    if (!sample.made) {
      cleanup();

      return `could not make a sample repository: git ${sample.failedStep} failed`;
    }

    return { repository, commit: sample.commit, output, cleanup };
  }

  private runVerb(
    command: string,
    plugin: Plugin,
    workspace: PluginWorkspace,
    options: PluginCheckOptions,
  ): { readonly run: ProgramRun | null; readonly checked: PluginCheckResult } {
    const outputFile = joinPath(workspace.output, "document.json");
    const prepared = this.answers.runArguments(
      "run-verb",
      plugin,
      RepositoryRoot.of(workspace.repository),
      CommitId.of(workspace.commit),
      outputFile,
      options.request,
    );

    if (!prepared.ready) {
      return { run: null, checked: prepared.result };
    }

    const run = this.ports.commands.invoke([command, ...prepared.args], {
      cwd: workspace.repository,
      timeoutMs: plugin.runLimitMs(),
    });

    return {
      run,
      checked: this.answers.runVerb(plugin, run, () =>
        this.leftDocument(plugin, outputFile),
      ),
    };
  }

  private leftDocument(plugin: Plugin, file: string): LeftDocument {
    const { sandbox } = this.ports;

    if (!sandbox.exists(file)) {
      return { state: "absent" };
    }

    let text: string;

    try {
      text = sandbox.readFile(file);
    } catch (error) {
      return { state: "invalid", message: (error as Error).message };
    }

    return this.answers.leftDocument(plugin, text);
  }
}
