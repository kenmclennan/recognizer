import {
  type ConfigurationPorts,
  InstalledScannerReads,
  ReadSetupUseCase,
  Rehearsal,
  RepositoryRoot,
} from "@recognizer/core";
import {
  type ApplyEvent,
  buildChanges,
  type DoctorReport,
  ProposedCard,
  type SetupProblem,
  type SurveyWire,
  SurveyWireMapping,
} from "recognizer";
import { describe, expect, it } from "vitest";
import {
  canNext,
  changesOf,
  choicesKey,
  choicesOf,
  createSetupController,
  currentKey,
  droppedOf,
  fixChoicesOf,
  isSkipped,
  lineCount,
  linesLabel,
  pluginChecks,
  previewOf,
  reviewFoot,
  SETUP_STEPS,
  type SetupController,
  type StepKey,
  testRunnerNames,
  testsWanted,
  type WizardState,
} from "../../src/setup-model";
import type { SetupLine } from "../../src/setup-progress";
import {
  CLEAN_DOCTOR,
  type FakeSetup,
  fakeSetup,
  LOOM_SURVEY,
  RECOMMENDATION,
  setupDeps,
} from "../setup-fake";
import { SetupRunFactory } from "../setup-run-factory";

const runs = new SetupRunFactory();

function counting(fake: FakeSetup) {
  const seen = { sensors: 0, doctors: 0, scans: 0 };
  const controller = createSetupController(
    setupDeps(fake, {
      reloadSensors: () => {
        seen.sensors += 1;
      },
      scanAfterApply: () => {
        seen.scans += 1;
      },
      onDoctor: () => {
        seen.doctors += 1;
      },
    }),
  );

  return { controller, seen };
}

function wizard(controller: SetupController): WizardState {
  const state = controller.state();

  if (state.kind !== "wizard") {
    throw new Error(`state is ${state.kind}`);
  }

  return state;
}

function advanceTo(controller: SetupController, key: StepKey): void {
  for (
    let guard = 0;
    guard < 10 && currentKey(wizard(controller)) !== key;
    guard++
  ) {
    controller.next();
  }

  expect(currentKey(wizard(controller))).toBe(key);
}

async function turns(count = 10): Promise<void> {
  for (let at = 0; at < count; at++) {
    await Promise.resolve();
  }
}

function held(): { gate: Promise<void>; release: () => void } {
  let release: () => void = () => {};
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });

  return { gate, release: () => release() };
}

async function opened(fake: FakeSetup = fakeSetup()) {
  const made = counting(fake);

  await made.controller.open();

  return { ...made, fake };
}

describe("the setup wizard model", () => {
  it("opens by running the survey and doctor and nothing costly", async () => {
    const { controller, fake, seen } = await opened();

    expect(fake.calls).toEqual(["survey+extract"]);
    expect(currentKey(wizard(controller))).toBe("files");
    expect(seen.doctors).toBe(1);
  });

  it("shows the reason when the survey cannot be read", async () => {
    const { controller } = await opened(
      fakeSetup({
        surveyRead: { status: "unavailable", reason: "no recognizer" },
      }),
    );

    expect(controller.state()).toEqual({
      kind: "unavailable",
      reason: "no recognizer",
    });
  });

  it("starts a runner's env from the survey and sends an emptied one as nothing", async () => {
    const withEnv: SurveyWire = {
      ...LOOM_SURVEY,
      runners: LOOM_SURVEY.runners.map((runner, at) =>
        at === 0 ? { ...runner, env: { NODE_CONFIG_DIR: "./config" } } : runner,
      ),
    };
    const { controller } = await opened(
      fakeSetup({
        surveyRead: runs.read(withEnv, CLEAN_DOCTOR),
      }),
    );
    const name = withEnv.runners[0]?.name as string;

    expect(wizard(controller).runners[name]?.on).toBe(true);
    expect(wizard(controller).runners[name]?.env).toEqual([
      ["NODE_CONFIG_DIR", "./config"],
    ]);

    controller.removeEnv(name, 0);

    const sent = choicesOf(wizard(controller)).runners?.find(
      (runner) => runner.name === name,
    );

    expect(sent?.env).toEqual({});
  });

  it("shows the Tests step when an installed check runs tests, and skips it when none does", async () => {
    const { controller } = await opened();

    expect(testsWanted(wizard(controller))).toBe(true);
    expect(isSkipped(wizard(controller), "tests")).toBe(false);

    advanceTo(controller, "tests");

    expect(currentKey(wizard(controller))).toBe("tests");

    const plain: SurveyWire = {
      ...LOOM_SURVEY,
      checks: LOOM_SURVEY.checks.map((check) => ({
        ...check,
        runs_tests: false,
      })),
    };
    const second = await opened(
      fakeSetup({
        surveyRead: runs.read(plain, CLEAN_DOCTOR),
      }),
    );

    expect(isSkipped(wizard(second.controller), "tests")).toBe(true);
    expect(choicesOf(wizard(second.controller)).runners).toEqual([]);
    expect(choicesOf(wizard(second.controller)).tools).toEqual([]);
  });

  it("disables Next on Policy with Ask chosen and not run, and enables it after Skip or a run", async () => {
    const { controller } = await opened();

    advanceTo(controller, "policy");
    expect(wizard(controller).policyMode).toBe("skip");

    controller.setPolicyMode("ask");
    controller.next();
    expect(currentKey(wizard(controller))).toBe("policy");

    controller.setPolicyMode("skip");
    controller.next();
    expect(currentKey(wizard(controller))).toBe("review");

    controller.back();
    controller.setPolicyMode("ask");
    await controller.askAssistant();
    expect(wizard(controller).policy.kind).toBe("done");

    controller.next();
    expect(currentKey(wizard(controller))).toBe("review");
  });

  it("asks for a recommendation by naming the survey's setup run, never by sending the survey", async () => {
    const read = runs.read(LOOM_SURVEY, CLEAN_DOCTOR);
    const { controller, fake } = await opened(fakeSetup({ surveyRead: read }));

    controller.setPolicyMode("ask");
    await controller.askAssistant();

    expect(fake.recommendedRuns).toEqual([
      read.status === "ok" ? read.run : null,
    ]);
  });

  it("an accepted card contributes exactly its commands and a rejected or undecided one none", async () => {
    const { controller } = await opened();

    controller.setPolicyMode("ask");
    await controller.askAssistant();

    expect(
      buildChanges(LOOM_SURVEY, choicesOf(wizard(controller))).changes.filter(
        (one) => one.id.startsWith("policy"),
      ),
    ).toEqual([]);

    controller.decide(0, "accept");
    controller.decide(1, "reject");
    controller.decide(3, "accept");

    const policy = buildChanges(
      LOOM_SURVEY,
      choicesOf(wizard(controller)),
    ).changes.filter((one) => one.id.startsWith("policy"));
    const [first, , , fourth] = RECOMMENDATION.entries;

    expect(policy.map((one) => one.id)).toEqual(["policy-1", "policy-2"]);
    expect(policy[0]?.steps.map((one) => one.argv)).toEqual(
      ProposedCard.of(first as never).commands(),
    );
    expect(policy[1]?.steps.map((one) => one.argv)).toEqual(
      ProposedCard.of(fourth as never).commands(),
    );
  });

  it("a configured repository opens on Files and lists doctor's fixes", async () => {
    const fixes = ["config-retired", "config-empty", "policy-retired"].map(
      (code, at) => ({
        code,
        subject: `k${at}`,
        title: `title ${code}`,
        line: `fix ${code}`,
        fix_text: `fix ${code}`,
        command: `recognizer config --unset k${at}`,
      }),
    );
    const survey: SurveyWire = { ...LOOM_SURVEY, configured: true, fixes };
    const { controller, fake } = await opened(
      fakeSetup({ surveyRead: runs.read(survey, CLEAN_DOCTOR) }),
    );
    const state = wizard(controller);

    expect(SETUP_STEPS).toHaveLength(6);
    expect(currentKey(state)).toBe("files");
    expect(state.fixes).toEqual([true, true, true]);

    controller.setFix(1, false);
    advanceTo(controller, "review");
    await controller.apply();

    expect(fake.applied[0]?.fixes).toEqual([
      "recognizer config --unset k0",
      "recognizer config --unset k2",
    ]);
  });

  it("a text-only fix is never applied", async () => {
    const survey: SurveyWire = {
      ...LOOM_SURVEY,
      configured: true,
      fixes: [
        {
          code: "config-duplicate-suite",
          subject: "unit",
          title: "t",
          line: "l",
          fix_text: "rename it",
          command: null,
        },
      ],
    };
    const { controller } = await opened(
      fakeSetup({ surveyRead: runs.read(survey, CLEAN_DOCTOR) }),
    );

    expect(wizard(controller).fixes).toEqual([true]);
    expect(choicesOf(wizard(controller)).fixes).toEqual([]);
  });

  it("starts gone suites ticked and lists every installed check without a tick", async () => {
    const survey: SurveyWire = {
      ...LOOM_SURVEY,
      configured: true,
      checks: LOOM_SURVEY.checks.map((check) =>
        check.id === "crap"
          ? { ...check, enabled: true, mark: "set-up" as const }
          : check.id === "mutation"
            ? { ...check, enabled: false, mark: "new" as const }
            : check,
      ),
      suites: [
        {
          name: "legacy",
          language: "python",
          directory: "legacy",
          command: "pytest",
          mark: "gone",
        },
      ],
    };
    const { controller } = await opened(
      fakeSetup({ surveyRead: runs.read(survey, CLEAN_DOCTOR) }),
    );
    const state = wizard(controller);

    expect("plugins" in state).toBe(false);
    expect("plugins" in choicesOf(state)).toBe(false);
    expect("plugins_off" in choicesOf(state)).toBe(false);
    expect(state.removals).toEqual({ legacy: true });
    expect(choicesOf(state).remove_suites).toEqual(["legacy"]);

    controller.setRemoval("legacy", false);

    expect(choicesOf(wizard(controller)).remove_suites).toEqual([]);
  });

  it("lists every installed check without a tick", async () => {
    const { controller } = await opened();
    const state = wizard(controller);

    expect(pluginChecks(state.survey).length).toBeGreaterThan(0);
    expect("plugins" in state).toBe(false);
    expect("setPlugin" in controller).toBe(false);
  });

  it("sends no analysis choice", async () => {
    const { controller } = await opened();
    const state = wizard(controller);

    expect(state.survey.checks.some((check) => check.always_on)).toBe(true);
    expect("analysis" in state).toBe(false);
    expect("limits" in state).toBe(false);
    expect("analysis" in choicesOf(state)).toBe(false);
    expect("setAnalysis" in controller).toBe(false);
    expect("setLimit" in controller).toBe(false);
  });

  it("lists an installed structure check among the plugin checks", () => {
    const structure = {
      id: "structure",
      display: "Structural",
      description: "finds structural defects",
      always_on: false,
      enabled: true,
      runs_tests: false,
      kind: "sensor" as const,
      mark: null,
    };
    const survey = {
      ...LOOM_SURVEY,
      checks: [...LOOM_SURVEY.checks, structure],
    };
    const ids = pluginChecks(survey).map((check) => check.id);

    expect(ids).toContain("structure");
    expect(ids).not.toContain("core.structure");
    expect(ids).toEqual(
      survey.checks
        .filter((check) => !check.always_on)
        .map((check) => check.id),
    );
  });

  it("applies exactly the chosen changes and shows doctor's result", async () => {
    const { controller, fake } = await opened();

    controller.setTool("cargo-llvm-cov", false);
    advanceTo(controller, "review");

    const before = buildChanges(
      LOOM_SURVEY,
      choicesOf(wizard(controller)),
    ).changes;

    await controller.apply();

    const state = wizard(controller);

    expect(fake.applied).toHaveLength(1);
    expect(fake.applied[0]).toEqual(choicesOf(state));
    expect(state.apply?.state).toBe("done");
    expect(state.apply?.rows.map((row) => row.title)).toEqual(
      before.map((change) => change.title),
    );
    expect(state.apply?.rows.every((row) => row.state === "done")).toBe(true);
    expect(state.apply?.doctor?.status).toBe("ok");
    expect(before.length).toBeGreaterThan(0);
    expect(before.some((change) => change.id === "tool-cargo-llvm-cov")).toBe(
      false,
    );
  });

  it("leaves the choices as they were after a failed apply", async () => {
    const { controller, fake, seen } = await opened(fakeSetup({ failAt: 2 }));

    advanceTo(controller, "review");

    const choices = choicesOf(wizard(controller));

    await controller.apply();

    const state = wizard(controller);

    expect(state.apply?.state).toBe("failed");
    expect(state.apply?.rows.map((row) => row.state).slice(0, 3)).toEqual([
      "undone",
      "undone",
      "failed",
    ]);
    expect(choicesOf(state)).toEqual(choices);
    expect(fake.applied).toHaveLength(1);
    expect(seen.sensors).toBe(0);

    controller.backToReview();
    expect(currentKey(wizard(controller))).toBe("review");
    expect(wizard(controller).apply).toBeNull();
  });

  it("re-reads the registry and doctor after apply", async () => {
    const { controller, seen } = await opened();

    expect(seen.sensors).toBe(0);
    expect(seen.doctors).toBe(1);

    advanceTo(controller, "review");
    await controller.apply();

    expect(seen.sensors).toBeGreaterThan(0);
    expect(seen.doctors).toBeGreaterThan(1);
  });

  it("starts one open-time scan after a successful apply", async () => {
    const { controller, seen } = await opened();

    advanceTo(controller, "review");
    await controller.apply();

    expect(seen.scans).toBe(1);
  });

  it("starts no scan after a failed apply or a Run once", async () => {
    const failed = await opened(fakeSetup({ failAt: 2 }));

    advanceTo(failed.controller, "review");
    await failed.controller.apply();

    expect(wizard(failed.controller).apply?.state).toBe("failed");
    expect(failed.seen.scans).toBe(0);

    const tried = await opened();

    advanceTo(tried.controller, "tests");
    await tried.controller.runOnce();

    expect(tried.seen.scans).toBe(0);
  });

  it("names each runner with its readiness after Run once", async () => {
    const { controller, fake } = await opened(
      fakeSetup({ notReady: { tauri: "tauri has no coverage" } }),
    );

    advanceTo(controller, "tests");
    await controller.runOnce();

    const tried = wizard(controller).tried;

    expect(fake.tried).toHaveLength(1);
    expect(tried.kind).toBe("done");

    if (tried.kind === "done") {
      expect(tried.ok).toBe(false);
      expect(tried.runners).toEqual([
        { name: "engine", ready: true, detail: "", output: "" },
        { name: "app", ready: true, detail: "", output: "" },
        {
          name: "tauri",
          ready: false,
          detail: "tauri has no coverage",
          output: "",
        },
      ]);
      expect(tried.rows.some((row) => row.state === "undone")).toBe(true);
    }
  });

  it("carries a not-ready runner's output into its result", async () => {
    const { controller } = await opened(
      fakeSetup({
        notReady: { tauri: "no report" },
        notReadyOutput: { tauri: "engine not built" },
      }),
    );

    advanceTo(controller, "tests");
    await controller.runOnce();

    const tried = wizard(controller).tried;

    expect(tried.kind).toBe("done");

    if (tried.kind === "done") {
      expect(tried.runners.map((one) => one.output)).toEqual([
        "",
        "",
        "engine not built",
      ]);
    }
  });

  it("calls stop once during Apply and ignores a second click", async () => {
    let open: () => void = () => {};
    const { controller, fake } = await opened(
      fakeSetup({
        gate: new Promise<void>((resolve) => {
          open = resolve;
        }),
      }),
    );

    advanceTo(controller, "review");

    const running = controller.apply();

    await new Promise((resolve) => setTimeout(resolve, 10));
    await controller.stop();
    await controller.stop();
    await running;
    open();

    expect(fake.calls.filter((call) => call === "setup.stop")).toHaveLength(1);
    expect(wizard(controller).apply?.state).toBe("stopped");
  });

  it("calls stop once during Run once and ignores a second click", async () => {
    const { controller, fake } = await opened(
      fakeSetup({ gate: new Promise<void>(() => {}) }),
    );

    advanceTo(controller, "tests");

    const running = controller.runOnce();

    await new Promise((resolve) => setTimeout(resolve, 10));
    await controller.stop();
    await controller.stop();
    await running;

    expect(fake.calls.filter((call) => call === "setup.stop")).toHaveLength(1);
    expect(wizard(controller).tried.kind).toBe("done");
  });

  it("moves the apply bar per command and shows the current row running before any event", async () => {
    let release: () => void = () => {};
    const { controller } = await opened(
      fakeSetup({
        holdAfterCommand: new Promise<void>((resolve) => {
          release = resolve;
        }),
      }),
    );

    advanceTo(controller, "review");

    const finished = controller.apply();

    await Promise.resolve();

    const held = wizard(controller).apply;
    const total = held?.rows.length ?? 0;

    expect(held?.rows[0]?.state).toBe("running");
    expect(held?.rows[0]?.step).toBe(1);
    expect(held?.rows[0]?.command).toBeTruthy();
    expect(held?.fill).toBeGreaterThan(0);
    expect(held?.fill).toBeLessThan(1);
    expect(total).toBeGreaterThan(1);

    release();
    await finished;

    const end = wizard(controller).apply;

    expect(end?.state).toBe("done");
    expect(end?.fill).toBe(1);
    expect(end?.checking.state).toBe("done");
    expect(end?.loading.state).toBe("done");
  });

  it("falls back to a bar per finished change when the toolchain sends no command events", async () => {
    const fake = fakeSetup();
    const base = fake.apply;
    const { controller } = await opened(fake);

    fake.apply = (choices, onEvent) =>
      base(choices, (event) => {
        if (event.event !== "command" && event.event !== "doctor") {
          onEvent(
            (event.event === "start"
              ? { event: "start", total: event.total }
              : event) as ApplyEvent,
          );
        }
      });
    advanceTo(controller, "review");
    await controller.apply();

    const end = wizard(controller).apply;

    expect(end?.state).toBe("done");
    expect(end?.fill).toBe(1);
    expect(end?.checking.state).toBe("done");
  });

  it("asks the service for the changes on open and again only when a choice changes", async () => {
    const { controller, fake } = await opened();

    await turns();

    expect(fake.previewed).toHaveLength(1);
    expect(fake.previewed[0]?.run).toBe(wizard(controller).run);
    expect(fake.previewed[0]?.choices).toEqual(choicesOf(wizard(controller)));

    controller.next();
    await turns();

    expect(fake.previewed).toHaveLength(1);

    controller.setTool("cargo-llvm-cov", false);
    await turns();

    expect(fake.previewed).toHaveLength(2);
    expect(fake.previewed[1]?.choices).toEqual(choicesOf(wizard(controller)));
    expect(fake.calls).toEqual(["survey+extract"]);
  });

  it("shows the changes and dropped runners the service returned", async () => {
    const { controller } = await opened();

    controller.setTool("@vitest/coverage-v8", false);
    await turns();
    advanceTo(controller, "review");

    const state = wizard(controller);
    const planned = buildChanges(LOOM_SURVEY, choicesOf(state));

    expect(droppedOf(state).length).toBeGreaterThan(0);
    expect(droppedOf(state)).toEqual(planned.dropped);
    expect(changesOf(state)).toEqual(planned.changes);
  });

  it("keeps Apply off until the changes for the current choices arrive", async () => {
    const hold = held();
    const { controller, fake } = await opened(
      fakeSetup({ holdPreview: hold.gate }),
    );

    advanceTo(controller, "review");

    expect(canNext(wizard(controller))).toBe(false);
    expect(reviewFoot(wizard(controller))).toEqual({ kind: "waiting" });

    const pending = controller.apply();

    await turns();

    expect(fake.applied).toEqual([]);

    const arrived: WizardState[] = [];

    controller.subscribe((state) => {
      if (
        state.kind === "wizard" &&
        previewOf(state) !== null &&
        arrived.length === 0
      ) {
        arrived.push(state);
      }
    });
    hold.release();
    await turns();

    const landed = arrived[0] as WizardState;
    const count = buildChanges(LOOM_SURVEY, choicesOf(landed)).changes.length;

    expect(count).toBeGreaterThan(0);
    expect(currentKey(landed)).toBe("review");
    expect(canNext(landed)).toBe(true);
    expect(reviewFoot(landed)).toEqual({ kind: "apply", count });

    await pending;

    expect(fake.applied).toHaveLength(1);
  });

  it("drops an answer for choices that have since changed", async () => {
    const hold = held();
    const { controller } = await opened(fakeSetup({ holdPreview: hold.gate }));

    controller.setTool("cargo-llvm-cov", false);

    const thirty = choicesKey(wizard(controller));

    controller.setTool("@vitest/coverage-v8", false);

    const forty = choicesKey(wizard(controller));
    const seen: { preview: string | undefined; current: string }[] = [];

    controller.subscribe((state) => {
      if (state.kind === "wizard") {
        seen.push({ preview: state.preview?.key, current: choicesKey(state) });
      }
    });
    hold.release();
    await turns(20);

    expect(seen.length).toBeGreaterThan(0);
    expect(
      seen.some((one) => one.preview === thirty && one.current === forty),
    ).toBe(false);

    const current = previewOf(wizard(controller));
    const expected = buildChanges(
      LOOM_SURVEY,
      choicesOf(wizard(controller)),
    ).changes;

    expect(choicesOf(wizard(controller)).tools).not.toContain(
      "@vitest/coverage-v8",
    );
    expect(choicesOf(wizard(controller)).tools).not.toContain("cargo-llvm-cov");
    expect(thirty).not.toBe(forty);
    expect(current?.changes).toEqual(expected);
  });

  it("shows why the changes cannot be listed and leaves Apply off", async () => {
    const { controller, fake } = await opened(
      fakeSetup({ previewFailure: "the service exited" }),
    );

    await turns();

    const state = wizard(controller);

    expect(state.previewFailure?.message).toBe("the service exited");
    expect(state.previewFailure?.key).toBe(choicesKey(state));

    advanceTo(controller, "review");

    expect(canNext(wizard(controller))).toBe(false);

    await controller.apply();

    expect(fake.applied).toEqual([]);
  });

  it("Run once shows a row for each change of the service's Run once list", async () => {
    const { controller } = await opened();

    advanceTo(controller, "tests");

    const choices = choicesOf(wizard(controller));
    const expected = Rehearsal.of(SurveyWireMapping.read(LOOM_SURVEY).survey())
      .changes(buildChanges(LOOM_SURVEY, choices).changes)
      .map((change) => change.title);

    expect(expected.length).toBeGreaterThan(0);

    await controller.runOnce();

    const tried = wizard(controller).tried;

    expect(tried.kind).toBe("done");
    expect(
      tried.kind === "done" ? tried.rows.map((row) => row.title) : [],
    ).toEqual(expected);
  });

  describe("fixing one problem from the done screen", () => {
    const problem = (
      code: SetupProblem["code"],
      subject: string,
      command: string | null,
    ): SetupProblem => ({
      code,
      subject,
      title: `Problem ${subject}`,
      line: "line",
      fix: { text: "fix it", command },
      severity: "problem",
    });
    const report = (...list: SetupProblem[]): DoctorReport => ({
      repository: "/repo",
      ok: list.length === 0,
      problems: list.length,
      warnings: 0,
      areas:
        list.length === 0
          ? []
          : [{ name: "config", skipped: null, problems: list }],
    });
    const fixable = problem(
      "config-retired",
      "k1",
      "recognizer config --unset k1",
    );
    const survey: SurveyWire = {
      ...LOOM_SURVEY,
      fixes: [
        {
          code: "config-retired",
          subject: "k1",
          title: "Problem k1",
          line: "line",
          fix_text: "fix it",
          command: "recognizer config --unset k1",
        },
      ],
    };
    const finished = async (applyDoctor: DoctorReport) => {
      const fake = fakeSetup({
        surveyRead: runs.read(survey, CLEAN_DOCTOR),
        applyDoctor,
      });
      const made = await opened(fake);

      advanceTo(made.controller, "review");
      await made.controller.apply();

      return made;
    };

    it("pressing a problem's fix runs only that fix and re-reads doctor", async () => {
      const { controller, fake, seen } = await finished(report(fixable));
      const before = {
        applies: fake.calls.filter((call) => call === "apply").length,
        applied: fake.applied.length,
        sensors: seen.sensors,
        scans: seen.scans,
        doctors: seen.doctors,
      };

      fake.applyDoctor = report();
      await controller.fixProblem("config-retired:k1");

      expect(fake.applied.length).toBe(before.applied + 1);
      expect(fake.applied.at(-1)).toEqual({
        fixes: ["recognizer config --unset k1"],
      });
      expect(fake.calls.filter((call) => call === "apply").length).toBe(
        before.applies + 1,
      );
      expect(fake.calls).not.toContain("try");
      expect(wizard(controller).apply?.doctor).toEqual({
        status: "ok",
        report: report(),
      });
      expect(wizard(controller).apply?.fixed).toEqual(["config-retired:k1"]);
      expect(seen.sensors).toBe(before.sensors + 1);
      expect(seen.scans).toBe(before.scans + 1);
      expect(seen.doctors).toBe(before.doctors + 1);
    });

    it("ignores a second press while the first fix is running", async () => {
      const { controller, fake } = await finished(report(fixable));
      let release = () => {};

      fake.gate = new Promise<void>((resolve) => {
        release = resolve;
      });

      const first = controller.fixProblem("config-retired:k1");

      await Promise.resolve();

      const count = fake.applied.length;

      await controller.fixProblem("config-retired:k1");
      expect(fake.applied.length).toBe(count);
      expect(wizard(controller).apply?.fixing).toEqual({
        "config-retired:k1": "running",
      });

      fake.gate = null;
      release();
      await first;
    });

    it("marks a fix that leaves its problem in the report as failed", async () => {
      const { controller } = await finished(report(fixable));

      await controller.fixProblem("config-retired:k1");

      expect(wizard(controller).apply?.fixing).toEqual({
        "config-retired:k1": "failed",
      });
      expect(wizard(controller).apply?.fixed).toEqual([]);
    });

    it("does nothing for a problem with no runnable fix", async () => {
      const hand = problem("config-duplicate-suite", "unit", null);
      const { controller, fake } = await finished(report(hand));
      const count = fake.applied.length;

      await controller.fixProblem("config-duplicate-suite:unit");

      expect(fake.applied.length).toBe(count);
    });

    it("picks the fix choice for a problem", () => {
      const claude = {
        id: "claude",
        display: "Claude",
        description: "",
        always_on: false,
        enabled: false,
        runs_tests: false,
        kind: "describer" as const,
        mark: null,
      };
      const withClaude: SurveyWire = {
        ...survey,
        checks: [...survey.checks, claude],
      };

      expect(
        fixChoicesOf(
          withClaude,
          problem(
            "unregistered-plugin",
            "claude",
            "recognizer plugin add claude",
          ),
        ),
      ).toBeNull();
      expect(fixChoicesOf(survey, fixable)).toEqual({
        fixes: ["recognizer config --unset k1"],
      });
      expect(
        fixChoicesOf(survey, problem("config-duplicate-suite", "unit", null)),
      ).toBeNull();
      expect(
        fixChoicesOf(survey, problem("config-retired", "k9", "recognizer x")),
      ).toBeNull();
    });

    it("counts the lines of an output", () => {
      expect(lineCount("")).toBe(0);
      expect(lineCount("a\nb\n")).toBe(2);
      expect(lineCount("a\nb")).toBe(2);
    });
  });

  it("labels one line singular and any other count plural", () => {
    expect(linesLabel(1)).toBe("1 line");
    expect(linesLabel(0)).toBe("0 lines");
    expect(linesLabel(3)).toBe("3 lines");
  });
});

describe("testRunnerNames", () => {
  it("names the checks that run tests, following the survey", () => {
    expect(testRunnerNames(LOOM_SURVEY)).toBe("C.R.A.P. or Mutation");

    const foo = {
      ...LOOM_SURVEY,
      checks: [
        {
          ...(LOOM_SURVEY.checks[0] as SurveyWire["checks"][number]),
          id: "foo",
          display: "Foo",
          always_on: false,
          runs_tests: true,
        },
      ],
    };

    expect(testRunnerNames(foo)).toBe("Foo");
    expect(testRunnerNames({ ...LOOM_SURVEY, checks: [] })).toBe("");
  });
});

describe("a rerun of Setup on a configured repository", () => {
  const unregistered: SetupProblem = {
    code: "unregistered-plugin",
    subject: "claude",
    title: "The claude plugin is not registered",
    line: "claude is installed but not registered",
    fix: {
      text: "Register the plugin",
      command: "recognizer plugin add claude",
    },
    severity: "problem",
  };
  const doctor: DoctorReport = {
    repository: "/repo",
    ok: false,
    problems: 1,
    warnings: 0,
    areas: [{ name: "describers", skipped: null, problems: [unregistered] }],
  };
  const ports = {
    version: "0.0.0-test",
    files: {
      children: () => [],
      exists: () => false,
    },
    listing: { list: () => ({ from: "none", warning: null }) },
    config: {
      setupDocument: () => ({
        present: true,
        document: { sensors: { structure: {} } },
      }),
    },
    plugins: {
      installedReads: () =>
        InstalledScannerReads.read([], () => ({ ok: false, reason: "" })),
      pluginFacts: () => ({
        protocol: 1,
        scanSchemaVersion: 1,
        scanBreakingVersions: [],
        findingsVersion: 1,
      }),
      answers: async () => [],
    },
    keys: { entries: () => [] },
    policy: { rules: () => [], present: () => false },
    reads: {
      cachedScans: () => null,
      sensors: () => [],
      describers: () => [
        {
          name: "claude",
          display: "Claude",
          description: "",
          runs_tests: false,
        },
      ],
      languageRules: () => [],
      diagnose: () => doctor,
    },
    json: JSON,
  } as unknown as ConfigurationPorts;

  it("lists the installed describer enabled with no mark and plans no change for it", async () => {
    const read = await new ReadSetupUseCase(ports).execute({
      root: RepositoryRoot.of("/repo"),
      parts: "survey",
      extract: false,
      onLine: () => {},
    });

    if (read.status !== "ok") {
      throw new Error(read.failure.reason());
    }

    const survey = new SurveyWireMapping(read.survey).wire();
    const offered = survey.checks.find((check) => check.id === "claude");

    expect(offered?.mark).toBeNull();
    expect(offered?.enabled).toBe(true);

    const fake = fakeSetup({
      surveyRead: runs.read(survey, { status: "ok", report: doctor }),
    });
    const { controller } = await opened(fake);

    advanceTo(controller, "review");

    const reviewed = wizard(controller);
    const planned = buildChanges(reviewed.survey, choicesOf(reviewed)).changes;

    expect(reviewed.survey.fixes).toEqual([]);
    expect(choicesOf(reviewed).fixes).toEqual([]);
    expect(planned.filter((change) => change.title.includes("claude"))).toEqual(
      [],
    );
  });
});

describe("Setup's opening screen on the survey events the service emits", () => {
  const event = (value: unknown) => JSON.stringify(value);
  const scanEvents = [
    event({
      event: "phase",
      phase: "extract",
      state: "run",
      commit: null,
      languages: ["typescript"],
    }),
    event({
      event: "plugin",
      phase: "extract",
      name: "typescript",
      data: { event: "start", total: 125, unit: "files" },
    }),
    event({
      event: "entry",
      phase: "extract",
      name: "typescript",
      outcome: "ok",
      modules: 3,
      edges: 2,
    }),
    event({ event: "structure", state: "run" }),
    event({ event: "structure", state: "done", files: 125 }),
  ];
  const doctor: DoctorReport = {
    repository: "/repo",
    ok: true,
    problems: 0,
    warnings: 0,
    areas: [],
  };
  const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 0));
  const ports = {
    version: "0.0.0-test",
    files: { children: () => [], exists: () => false },
    listing: { list: () => ({ from: "none", warning: null }) },
    config: {
      setupDocument: () => ({ present: true, document: { sensors: {} } }),
    },
    plugins: {
      installedReads: () =>
        InstalledScannerReads.read([], () => ({ ok: false, reason: "" })),
      pluginFacts: () => ({
        protocol: 1,
        scanSchemaVersion: 1,
        scanBreakingVersions: [],
        findingsVersion: 1,
      }),
      answers: async () => [],
    },
    keys: { entries: () => [] },
    policy: { rules: () => [], present: () => false },
    reads: {
      cachedScans: () => null,
      sensors: () => [],
      describers: () => [],
      languageRules: () => [],
      diagnose: () => doctor,
    },
    scan: {
      extract: async (_root: string, onLine: (line: string) => void) => {
        for (const line of scanEvents) {
          onLine(line);

          await tick();
        }

        return { ok: true };
      },
    },
    json: JSON,
  } as unknown as ConfigurationPorts;

  it("keeps the read row pending until the scan row has finished", async () => {
    const fake = fakeSetup();
    const port: FakeSetup = {
      ...fake,
      survey: async (extract, onLine) => {
        const read = await new ReadSetupUseCase(ports).execute({
          root: RepositoryRoot.of("/repo"),
          parts: "survey-and-doctor",
          extract,
          onLine: (text) => onLine(JSON.parse(text) as SetupLine),
        });

        return (
          read.status === "ok"
            ? { ...read, survey: new SurveyWireMapping(read.survey).wire() }
            : read
        ) as typeof fake.surveyRead;
      },
    };
    const seen: Array<{ scan: string; reading: string }> = [];
    const controller = createSetupController(setupDeps(port));

    controller.subscribe(() => {
      const state = controller.state();

      if (state.kind === "loading" && state.progress.scan !== null) {
        seen.push({
          scan: state.progress.scan.state,
          reading: state.progress.reading.state,
        });
      }
    });

    await controller.open();

    expect(seen.length).toBeGreaterThan(scanEvents.length);
    expect(seen.some((one) => one.scan === "running")).toBe(true);
    expect(
      seen.filter((one) => one.scan !== "done").map((one) => one.reading),
    ).not.toContain("running");
    expect(
      seen.filter((one) => one.scan !== "done").map((one) => one.reading),
    ).not.toContain("done");
  });
});
