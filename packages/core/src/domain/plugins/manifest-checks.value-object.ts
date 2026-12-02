import {
  PluginCheck,
  type PluginCheckResult,
} from "./plugin-check.value-object.js";
import {
  MANIFEST_TIMEOUT_MS,
  type Manifest,
  type ManifestRun,
  PluginManifest,
} from "./plugin-manifest.value-object.js";

export interface ManifestCheckContext {
  readonly command: string;
  readonly current: number;
  readonly run: ManifestRun;
  readonly leftovers: readonly string[];
  readonly parsed: boolean;
  readonly manifestProblem: string | null;
  readonly manifest: Manifest | null;
}

export class ManifestChecks {
  constructor(private readonly context: ManifestCheckContext) {}

  results(): PluginCheckResult[] {
    return [
      this.starts(),
      this.cleanOutput(),
      this.valid(),
      this.named(),
      this.protocol(),
      this.sideEffectFree(),
      this.sentences(),
      this.placeholders(),
      this.limits(),
      this.grammars(),
    ];
  }

  starts(): PluginCheckResult {
    const { run } = this.context;
    const check = new PluginCheck("starts");

    if (!run.started) {
      return check.fail("the command could not be started");
    }

    if (run.timedOut === true) {
      return check.fail(
        `manifest did not finish in ${MANIFEST_TIMEOUT_MS / 1000} seconds`,
      );
    }

    return run.status === 0
      ? check.ok()
      : check.fail(`manifest exited ${run.status ?? "without a status"}`);
  }

  cleanOutput(): PluginCheckResult {
    const { run } = this.context;
    const check = new PluginCheck("clean-output");

    if (run.stderr !== "") {
      return check.fail("manifest wrote to stderr");
    }

    if (!this.context.parsed) {
      return check.fail("stdout is not one JSON document");
    }

    return run.stdout.endsWith("\n") && !run.stdout.endsWith("\n\n")
      ? check.ok()
      : check.fail("stdout is not the document and one newline");
  }

  valid(): PluginCheckResult {
    const check = new PluginCheck("valid");

    if (!this.context.parsed) {
      return check.needsManifest();
    }

    const problem = this.context.manifestProblem;

    return problem === null ? check.ok() : check.fail(problem);
  }

  named(): PluginCheckResult {
    const check = new PluginCheck("named-for-command");
    const { manifest } = this.context;

    if (manifest === null) {
      return check.needsManifest();
    }

    const problem = new PluginManifest(manifest).namingProblem(
      this.context.command,
    );

    return problem === null ? check.ok() : check.fail(problem);
  }

  protocol(): PluginCheckResult {
    const check = new PluginCheck("protocol");
    const { manifest } = this.context;

    if (manifest === null) {
      return check.needsManifest();
    }

    const entity = new PluginManifest(manifest);
    const problem = entity.protocolProblem(this.context.current);

    if (problem === null || problem.severity === "warn") {
      const folder = entity.folderGranularityProblem();

      if (folder !== null) {
        return check.fail(folder);
      }
    }

    if (problem === null) {
      return check.ok();
    }

    return check.result(problem.severity, problem.reason);
  }

  sideEffectFree(): PluginCheckResult {
    const check = new PluginCheck("side-effect-free");
    const { leftovers } = this.context;

    return leftovers.length === 0
      ? check.ok()
      : check.fail(
          `manifest left ${leftovers.join(", ")} in its working directory`,
        );
  }

  sentences(): PluginCheckResult {
    return this.judged("sentences", (entity) => entity.sentenceProblems());
  }

  placeholders(): PluginCheckResult {
    return this.judged("placeholders", (entity) => [
      ...entity.placeholderProblems(),
      ...entity.choicesByProblems(),
    ]);
  }

  limits(): PluginCheckResult {
    return this.judged("limits", (entity) => entity.limitProblems());
  }

  grammars(): PluginCheckResult {
    return this.judged("grammars", (entity) => entity.grammarProblems());
  }

  private judged(
    name: string,
    problemsOf: (entity: PluginManifest) => string[],
  ): PluginCheckResult {
    const check = new PluginCheck(name);
    const { manifest } = this.context;

    return manifest === null
      ? check.needsManifest()
      : check.problems(problemsOf(new PluginManifest(manifest)));
  }
}
