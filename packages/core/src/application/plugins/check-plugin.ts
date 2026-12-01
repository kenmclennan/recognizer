import { joinPath } from "../../domain/path.js";
import { EVENT_PREFIX } from "../../domain/plugin-event.js";
import {
  MANIFEST_TIMEOUT_MS,
  type Manifest,
  type ManifestRun,
  OPEN_RUN_LIMIT_MS,
} from "../../domain/plugins/manifest.js";
import { PluginEvents } from "../../domain/plugins/plugin-events.js";
import {
  type LeftDocument,
  PluginManifest,
} from "../../domain/plugins/plugin-manifest.js";
import type { RunVerdict } from "../../domain/plugins/run-verdict.js";
import { DESCRIBER_RUN_WORDS } from "../describing/read-describer.js";
import type { PluginPorts } from "./internal/plugin-ports.js";
import type { ProgramRun } from "./ports/programs.js";
import { runManifest } from "./read-manifest.js";

type CheckPorts = Pick<PluginPorts, "programs" | "sandbox" | "validators">;

export type CheckStatus = "ok" | "warn" | "fail";

export interface PluginCheckResult {
  name: string;
  status: CheckStatus;
  reason?: string;
}

export interface PluginCheckReport {
  command: string;
  manifest: Manifest | null;
  results: PluginCheckResult[];
}

interface Context {
  command: string;
  current: number;
  run: ManifestRun;
  leftovers: string[];
  document: unknown;
  parsed: boolean;
  manifest: Manifest | null;
}

function result(
  name: string,
  status: CheckStatus,
  reason?: string,
): PluginCheckResult {
  return reason === undefined ? { name, status } : { name, status, reason };
}

function verdictResult(name: string, verdict: RunVerdict): PluginCheckResult {
  return result(name, verdict.status, verdict.reason);
}

function fail(name: string, reason: string): PluginCheckResult {
  return result(name, "fail", reason);
}

function ok(name: string): PluginCheckResult {
  return result(name, "ok");
}

function needsManifest(name: string): PluginCheckResult {
  return fail(name, "there is no valid manifest to judge");
}

export function checkStarts(context: Context): PluginCheckResult {
  const { run } = context;

  if (!run.started) {
    return fail("starts", "the command could not be started");
  }

  if (run.timedOut === true) {
    return fail(
      "starts",
      `manifest did not finish in ${MANIFEST_TIMEOUT_MS / 1000} seconds`,
    );
  }

  return run.status === 0
    ? ok("starts")
    : fail("starts", `manifest exited ${run.status ?? "without a status"}`);
}

export function checkCleanOutput(context: Context): PluginCheckResult {
  const { run } = context;

  if (run.stderr !== "") {
    return fail("clean-output", "manifest wrote to stderr");
  }

  if (!context.parsed) {
    return fail("clean-output", "stdout is not one JSON document");
  }

  return run.stdout.endsWith("\n") && !run.stdout.endsWith("\n\n")
    ? ok("clean-output")
    : fail("clean-output", "stdout is not the document and one newline");
}

export function checkValid(
  context: Context,
  ports: Pick<CheckPorts, "validators">,
): PluginCheckResult {
  if (!context.parsed) {
    return needsManifest("valid");
  }

  const problem = ports.validators.manifest(context.document);

  return problem === null ? ok("valid") : fail("valid", problem);
}

export function checkNamed(context: Context): PluginCheckResult {
  const { manifest } = context;

  if (manifest === null) {
    return needsManifest("named-for-command");
  }

  const problem = new PluginManifest(manifest).namingProblem(context.command);

  return problem === null
    ? ok("named-for-command")
    : fail("named-for-command", problem);
}

export function checkProtocol(context: Context): PluginCheckResult {
  const { manifest } = context;

  if (manifest === null) {
    return needsManifest("protocol");
  }

  const entity = new PluginManifest(manifest);
  const problem = entity.protocolProblem(context.current);

  if (problem === null || problem.severity === "warn") {
    const folder = entity.folderGranularityProblem();

    if (folder !== null) {
      return fail("protocol", folder);
    }
  }

  if (problem === null) {
    return ok("protocol");
  }

  return result("protocol", problem.severity, problem.reason);
}

export function checkSideEffectFree(context: Context): PluginCheckResult {
  return context.leftovers.length === 0
    ? ok("side-effect-free")
    : fail(
        "side-effect-free",
        `manifest left ${context.leftovers.join(", ")} in its working directory`,
      );
}

export function checkSentences(context: Context): PluginCheckResult {
  const { manifest } = context;

  if (manifest === null) {
    return needsManifest("sentences");
  }

  const problems = new PluginManifest(manifest).sentenceProblems();

  return problems.length === 0
    ? ok("sentences")
    : fail("sentences", problems.join("; "));
}

export function checkPlaceholders(context: Context): PluginCheckResult {
  const { manifest } = context;

  if (manifest === null) {
    return needsManifest("placeholders");
  }

  const entity = new PluginManifest(manifest);
  const problems = [
    ...entity.placeholderProblems(),
    ...entity.choicesByProblems(),
  ];

  return problems.length === 0
    ? ok("placeholders")
    : fail("placeholders", problems.join("; "));
}

export function checkLimits(context: Context): PluginCheckResult {
  const { manifest } = context;

  if (manifest === null) {
    return needsManifest("limits");
  }

  const problems = new PluginManifest(manifest).limitProblems();

  return problems.length === 0
    ? ok("limits")
    : fail("limits", problems.join("; "));
}

export function checkGrammars(context: Context): PluginCheckResult {
  const { manifest } = context;

  if (manifest === null) {
    return needsManifest("grammars");
  }

  const problems = new PluginManifest(manifest).grammarProblems();

  return problems.length === 0
    ? ok("grammars")
    : fail("grammars", problems.join("; "));
}

async function verbResults(
  ports: CheckPorts,
  command: string,
  manifest: Manifest | null,
  options: PluginCheckOptions,
): Promise<PluginCheckResult[]> {
  const names = ["check-verb", "guide-verb", "run-verb", "events", "stop"];

  if (manifest === null) {
    return names.map(needsManifest);
  }

  const workspace = makeWorkspace(ports, manifest, options);

  if (typeof workspace === "string") {
    return names.map((name) => fail(name, workspace));
  }

  try {
    const verb = runVerb(ports, command, manifest, workspace, options);

    return [
      checkVerb(ports, command, manifest, workspace),
      guideVerb(ports, command, workspace),
      verb.checked,
      verb.facts.result === null
        ? ok("events")
        : verdictResult(
            "events",
            new PluginEvents(verb.facts.result.stderr, (value) =>
              ports.validators.event(value),
            ).verdict(),
          ),
      await stopResult(ports, command, manifest, workspace, options),
    ];
  } finally {
    workspace.cleanup();
  }
}

function parse(text: string): { parsed: boolean; document: unknown } {
  try {
    return { parsed: true, document: JSON.parse(text) };
  } catch {
    return { parsed: false, document: null };
  }
}

export interface PluginCheckOptions {
  repository?: string;
  request?: string;
  graceMs?: number;
}

const STOP_WAIT_FIRST_EVENT_MS = 2000;

interface Workspace {
  repository: string;
  commit: string;
  output: string;
  cleanup: () => void;
}

interface RunFacts {
  ran: boolean;
  result: ProgramRun | null;
  output: string;
}

function git(
  ports: CheckPorts,
  repository: string,
  ...args: string[]
): ProgramRun {
  return ports.programs.run("git", [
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

function languageExtensions(manifest: Manifest): string[] {
  return ((manifest.languages ?? []) as { extensions?: string[] }[]).flatMap(
    (language) => (language.extensions?.[0] ? [language.extensions[0]] : []),
  );
}

function makeWorkspace(
  ports: CheckPorts,
  manifest: Manifest,
  options: PluginCheckOptions,
): Workspace | string {
  const output = ports.sandbox.makeTempDir();
  const drop = (directory: string) => () => ports.sandbox.removeDir(directory);

  if (options.repository !== undefined) {
    const head = git(ports, options.repository, "rev-parse", "HEAD");

    if (!head.started || head.status !== 0) {
      ports.sandbox.removeDir(output);

      return `${options.repository} has no git commit`;
    }

    return {
      repository: options.repository,
      commit: head.stdout.trim(),
      output,
      cleanup: drop(output),
    };
  }

  const repository = ports.sandbox.makeTempDir();
  const cleanup = () => {
    ports.sandbox.removeDir(repository);
    ports.sandbox.removeDir(output);
  };

  for (const extension of languageExtensions(manifest)) {
    ports.sandbox.writeFile(joinPath(repository, `sample${extension}`), "\n");
  }

  ports.sandbox.writeFile(joinPath(repository, "README"), "sample\n");

  const steps = [
    ["init", "-q"],
    ["add", "-A"],
    ["commit", "-q", "-m", "sample"],
  ];

  for (const step of steps) {
    const done = git(ports, repository, ...step);

    if (!done.started || done.status !== 0) {
      cleanup();

      return `could not make a sample repository: git ${step[0]} failed`;
    }
  }

  const head = git(ports, repository, "rev-parse", "HEAD");

  return { repository, commit: head.stdout.trim(), output, cleanup };
}

function validateDocument(
  ports: CheckPorts,
  manifest: Manifest,
  file: string,
): string | null {
  if (!ports.sandbox.exists(file)) {
    return "wrote no document";
  }

  try {
    const document = JSON.parse(ports.sandbox.readFile(file)) as unknown;

    const problem =
      manifest.kind === "scanner"
        ? ports.validators.scan(document)
        : ports.validators.findings(document, { name: manifest.name });

    if (problem !== null) {
      throw new Error(problem);
    }

    return null;
  } catch (error) {
    return `the document is invalid: ${(error as Error).message}`;
  }
}

export function checkVerb(
  ports: CheckPorts,
  command: string,
  manifest: Manifest,
  workspace: Workspace,
): PluginCheckResult {
  if (!manifest.check) {
    return result("check-verb", "ok", "declares no check");
  }

  const checkArgs =
    manifest.kind === "sensor"
      ? ["check", "--repository", workspace.repository]
      : ["check"];
  const run = ports.programs.run(command, checkArgs, {
    cwd: workspace.repository,
    timeoutMs: OPEN_RUN_LIMIT_MS,
  });

  if (!run.started || run.status !== 0) {
    return fail(
      "check-verb",
      `check exited ${run.status ?? "without a status"}`,
    );
  }

  try {
    const document = JSON.parse(run.stdout) as unknown;

    const problem = ports.validators.check(document);

    return problem === null
      ? ok("check-verb")
      : fail("check-verb", `the check document ${problem}`);
  } catch {
    return fail("check-verb", "stdout is not one JSON document");
  }
}

export function guideVerb(
  ports: CheckPorts,
  command: string,
  workspace: Workspace,
): PluginCheckResult {
  const run = ports.programs.run(command, ["guide"], {
    cwd: workspace.repository,
  });

  if (!run.started || run.status !== 0) {
    return fail(
      "guide-verb",
      `guide exited ${run.status ?? "without a status"}`,
    );
  }

  return run.stderr === ""
    ? ok("guide-verb")
    : fail("guide-verb", "guide wrote to stderr");
}

export function runVerb(
  ports: CheckPorts,
  command: string,
  manifest: Manifest,
  workspace: Workspace,
  options: PluginCheckOptions,
): { facts: RunFacts; checked: PluginCheckResult } {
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
    return {
      facts: { ran: false, result: null, output: outputFile },
      checked: fail("run-verb", noDefault),
    };
  }

  if (args === null) {
    return {
      facts: { ran: false, result: null, output: outputFile },
      checked: result("run-verb", "warn", "not run: pass --request"),
    };
  }

  const run = ports.programs.run(command, args, {
    cwd: workspace.repository,
    timeoutMs: entity.runLimitMs(),
  });
  const facts: RunFacts = { ran: true, result: run, output: outputFile };

  if (!run.started) {
    return { facts, checked: fail("run-verb", "run could not be started") };
  }

  if (run.timedOut === true) {
    return {
      facts,
      checked: fail("run-verb", "run did not finish within its time limit"),
    };
  }

  const valid = (value: unknown) => ports.validators.event(value);
  const diagnosed = new PluginEvents(run.stderr, valid).hasDiagnosis();

  if (run.status !== 0) {
    return {
      facts,
      checked: diagnosed
        ? ok("run-verb")
        : fail(
            "run-verb",
            `run exited ${run.status ?? "without a status"} with no diagnosis event`,
          ),
    };
  }

  if (manifest.kind === "describer") {
    return {
      facts,
      checked:
        run.stdout.trim() === ""
          ? fail("run-verb", "run printed nothing")
          : ok("run-verb"),
    };
  }

  const problem = validateDocument(ports, manifest, outputFile);

  return {
    facts,
    checked: problem === null ? ok("run-verb") : fail("run-verb", problem),
  };
}

export async function stopResult(
  ports: CheckPorts,
  command: string,
  manifest: Manifest,
  workspace: Workspace,
  options: PluginCheckOptions,
): Promise<PluginCheckResult> {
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
    return fail("stop", noDefault);
  }

  if (args === null) {
    return result("stop", "warn", "not run: pass --request");
  }

  const grace = options.graceMs ?? 10_000;
  let sent = false;
  let finished = false;
  let announce: () => void = () => {};
  const announced = new Promise<null>((resolve) => {
    announce = () => resolve(null);
  });

  const call = ports.programs.start(command, args, {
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
  const cancelFirstEvent = ports.programs.after(STOP_WAIT_FIRST_EVENT_MS, send);
  const early = await Promise.race([settled, announced]);

  cancelFirstEvent();

  const verdict = (run: ProgramRun, wasSent: boolean) =>
    verdictResult(
      "stop",
      entity.stopVerdict(
        run,
        wasSent,
        () => leftDocument(ports, manifest, outputFile),
        new PluginEvents(run.stderr, (value) => ports.validators.event(value)),
      ),
    );

  if (early !== null) {
    return verdict(early, false);
  }

  let cancelGrace: () => void = () => {};
  const waited = await Promise.race([
    settled,
    new Promise<"late">((resolve) => {
      cancelGrace = ports.programs.after(grace, () => resolve("late"));
    }),
  ]);

  cancelGrace();

  if (waited === "late") {
    call.kill("SIGKILL");
    await settled;

    return fail(
      "stop",
      `did not exit within ${grace / 1000} seconds of SIGTERM`,
    );
  }

  return verdict(waited, true);
}

function leftDocument(
  ports: CheckPorts,
  manifest: Manifest,
  file: string,
): LeftDocument {
  if (!ports.sandbox.exists(file)) {
    return { state: "absent" };
  }

  try {
    const document = JSON.parse(ports.sandbox.readFile(file)) as Record<
      string,
      unknown
    >;

    const invalid =
      manifest.kind === "scanner"
        ? ports.validators.scan(document)
        : ports.validators.findings(document, { name: manifest.name });

    if (invalid !== null) {
      throw new Error(invalid);
    }

    return { state: "valid", document };
  } catch (error) {
    return { state: "invalid", message: (error as Error).message };
  }
}

export async function pluginCheck(
  ports: CheckPorts,
  command: string,
  current: number = ports.validators.facts.protocol,
  options: PluginCheckOptions = {},
): Promise<PluginCheckReport> {
  const directory = ports.sandbox.makeTempDir();
  let context: Context;

  try {
    const run = runManifest(ports, command, directory);
    const leftovers = ports.sandbox
      .readDir(directory)
      .map((entry) => entry.name);
    const { parsed, document } = parse(run.stdout);

    context = {
      command,
      current,
      run,
      leftovers,
      document,
      parsed: run.started && run.status === 0 && parsed,
      manifest: null,
    };
  } finally {
    ports.sandbox.removeDir(directory);
  }

  if (context.parsed && ports.validators.manifest(context.document) === null) {
    context.manifest = context.document as Manifest;
  }

  const results = [
    checkStarts(context),
    checkCleanOutput(context),
    checkValid(context, ports),
    checkNamed(context),
    checkProtocol(context),
    checkSideEffectFree(context),
    checkSentences(context),
    checkPlaceholders(context),
    checkLimits(context),
    checkGrammars(context),
  ];

  return {
    command,
    manifest: context.manifest,
    results: [
      ...results,
      ...(await verbResults(ports, command, context.manifest, options)),
    ],
  };
}
