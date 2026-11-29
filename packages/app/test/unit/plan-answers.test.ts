import { describe, expect, it } from "vitest";
import { NO_CHANGES } from "../../src/footer-scan";
import {
  createPlanAnswers,
  latestPlanOnly,
  planStampOf,
} from "../../src/plan-answers";
import type { PlanRequest, ScanPlanView } from "../../src/scan-freshness";
import { NO_RUN, type PanelInput, scanPanel } from "../../src/scan-panel-model";
import { configOf, plainSensor } from "../fixtures";
import { type DocScan, repositoryFrom } from "./repository-from";

const request = (changed: string[] = []): PlanRequest => ({
  repository: ".",
  mode: "bring",
  ticks: {
    describe: false,
    analysis: true,
    ticked: [],
    armed: [],
    onlyView: false,
    suites: {},
    folds: [],
  },
  scope: null,
  changed,
});

const view = (modules: number): ScanPlanView => ({
  intent: {
    describe: false,
    describeAll: false,
    analysis: true,
    sense: [],
    modules: null,
  },
  dropped: [],
  modules,
  idle: false,
  work: {},
  gaps: {},
  never: [],
});

function deferred<T>() {
  let resolve: (value: T) => void = () => {};
  const promise = new Promise<T>((done) => {
    resolve = done;
  });

  return { promise, resolve };
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

function panelInput(plan: PanelInput["plan"]): PanelInput {
  return {
    scan: {
      origin: { branch: "main", commit: "abc1234" },
      scannedAt: 0,
      changes: NO_CHANGES,
      scanning: null,
    },
    config: configOf("sensors:\n  crap: {}\n"),
    registeredSensors: ["crap"],
    describerRegistered: false,
    sensors: [],
    lines: { modules: ["a.py"], of: () => ({ kind: "current", line: "x" }) },
    describedAt: null,
    ticks: request().ticks,
    run: NO_RUN,
    scanning: false,
    now: 0,
    installed: { status: "ok", sensors: [plainSensor("crap")] },
    plan,
  };
}

describe("plan answers", () => {
  it("the_latest_reply_wins_and_the_panel_renders_again", async () => {
    const first = deferred<ScanPlanView>();
    const second = deferred<ScanPlanView>();
    const replies = [first, second];
    let rendered = 0;
    const answers = createPlanAnswers(
      () =>
        (replies.shift() as ReturnType<typeof deferred<ScanPlanView>>).promise,
      () => {
        rendered += 1;
      },
    );
    const older = request(["a.py"]);
    const newer = request(["a.py", "b.py"]);

    answers.ask(older);
    answers.ask(newer);
    second.resolve(view(2));
    await settle();
    first.resolve(view(1));
    await settle();

    expect(rendered).toBe(1);
    expect(answers.answerFor(newer)).toEqual({ view: view(2), settled: true });
    expect(answers.answerFor(older)?.view).toEqual(view(2));
    expect(answers.answerFor(older)?.settled).toBe(false);
  });

  it("before_the_first_reply_the_primary_action_is_disabled", async () => {
    const reply = deferred<ScanPlanView>();
    const answers = createPlanAnswers(
      () => reply.promise,
      () => {},
    );
    const asked = request();

    answers.ask(asked);

    expect(answers.answerFor(asked)).toBeNull();
    expect(
      scanPanel(panelInput(answers.answerFor(asked))).freshness.action.primary
        .disabled,
    ).toBe(true);

    reply.resolve(view(0));
    await settle();

    const answer = answers.answerFor(asked);

    expect(answer).not.toBeNull();
    expect(
      scanPanel(panelInput(answer)).freshness.action.primary.disabled,
    ).toBe(false);
  });
});

describe("plan answers", () => {
  it("drops a reply that arrives after a newer request", async () => {
    const answers: ((view: ScanPlanView) => void)[] = [];
    const ask = latestPlanOnly(
      () =>
        new Promise<ScanPlanView>((resolve) => {
          answers.push(resolve);
        }),
    );
    const reply = view(1);
    const older = ask(request());
    const newer = ask(request());

    answers[1]?.(reply);
    answers[0]?.(reply);

    expect(await newer).toBe(reply);
    expect(await older).toBeNull();
  });

  it("asks the service once per distinct request and stamp", async () => {
    const asked: PlanRequest[] = [];
    const answers = createPlanAnswers(
      async (one) => {
        asked.push(one);

        return view(1);
      },
      () => {},
    );

    answers.ask(request(), "s");
    answers.ask(request(), "s");
    answers.ask(request(["a.py"]), "s");
    answers.ask(request(), "t");

    expect(asked).toHaveLength(3);
  });
});

describe("plan stamp", () => {
  const stamp = (over: Partial<PanelInput> = {}) =>
    planStampOf({ ...panelInput(null), ...over });

  it("is equal for equal inputs", () => {
    expect(stamp()).not.toBe("");
    expect(stamp()).toBe(stamp());
  });

  it("changes when a measured fact, the tests, the describer or a line kind changes", () => {
    const crap = (measured: object) => [
      { name: "crap", status: "ran" as const, measured } as never,
    ];

    expect(stamp({ sensors: crap({ tests: "a" }) })).not.toBe(
      stamp({ sensors: crap({ tests: "b" }) }),
    );
    expect(stamp({ tests: "a" })).not.toBe(stamp({ tests: "b" }));
    expect(stamp({ describerRegistered: true })).not.toBe(stamp());
    expect(
      stamp({
        lines: { modules: ["a.py"], of: () => ({ kind: "missing" }) },
      }),
    ).not.toBe(stamp());
  });

  it("changes when an extraction hash changes and not when the clock does", () => {
    const scans = (hash: string) =>
      repositoryFrom([
        {
          modules: [],
          edges: [],
          files: [{ path: "a.py", hash }],
        } as unknown as DocScan,
      ]);

    expect(stamp({ scans: scans("x") })).not.toBe(stamp({ scans: scans("y") }));
    expect(stamp({ now: 1 })).toBe(stamp({ now: 2 }));
  });
});
