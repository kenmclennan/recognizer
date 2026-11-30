import { describe, expect, it } from "vitest";
import { NO_CHANGES } from "../../src/footer-scan";
import { createPlanAnswers, latestPlanOnly } from "../../src/plan-answers";
import type { PlanRequest, ScanPlanView } from "../../src/scan-freshness";
import { NO_RUN, type PanelInput, scanPanel } from "../../src/scan-panel-model";
import { configOf, plainSensor, planSync } from "../fixtures";
import { type LoadedPlanData, planFromFacts } from "../plan-service-fake";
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
  edited: [],
  added: [],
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
  missed: [],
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

  it("asks the service once per distinct request and revision key", async () => {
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

describe("the plan fixture and core", () => {
  it("agree_on_the_missed_modules_over_the_same_seeded_facts", async () => {
    const scans = repositoryFrom([
      {
        modules: ["a.py", "b.py", "c.py"].map((id) => ({
          id,
          members: [{ kind: "function" }],
        })),
        edges: [],
        files: [
          { path: "a.py", hash: "ha" },
          { path: "b.py", hash: "hb" },
          { path: "c.py", hash: "hc" },
        ],
      } as unknown as DocScan,
    ]);
    const facts: LoadedPlanData = {
      scans,
      measured: { crap: { inputs: { "a.py": "ha", "b.py": "x" } } },
      tests: null,
      describerRegistered: false,
      lineKinds: () => "current",
      sensors: [
        {
          name: "crap",
          display: "C.R.A.P.",
          runsTests: false,
          scoped: false,
          registered: true,
        },
      ],
      documents: {
        crap: { excluded: ["a.py", "b.py", "gone.py"], unowned: ["a.py"] },
      },
      structure: { unknownFiles: { languages: ["python"], files: ["c.py"] } },
    };
    const asked = request(["c.py"]);
    const fake = planSync({ ...asked, changed: [] }, facts);
    const real = await planFromFacts({ ...asked, changed: [] }, facts);

    expect(real.missed.length).toBeGreaterThan(0);
    expect(fake.missed).toEqual(real.missed);
  });
});
