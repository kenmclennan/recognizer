import { describe, expect, it } from "vitest";
import {
  AssistantOutcome,
  type AssistantResult,
  NoStop,
  PolicyRecommendationSchema,
  RecommendPolicyUseCase,
  RepositoryRoot,
  SetupAssistantText,
  SetupRunId,
} from "../../src/index.js";
import { PROPOSAL } from "../fakes/fake-assistant.js";
import { ManualStop } from "./setup-run-world.js";
import { SurveyFactory } from "./survey-factory.js";
import { ROOT, worldOf } from "./world.js";

function outcomeOf(facts: AssistantResult) {
  return AssistantOutcome.of(facts).outcome();
}

function describing(world: ReturnType<typeof worldOf>) {
  world.ports.reads = {
    ...world.ports.reads,
    describers: () => [
      { name: "claude", display: "Claude", runs_tests: false },
    ],
  };
}

const SURVEY = new SurveyFactory().of(ROOT);

const ask = {
  root: RepositoryRoot.of(ROOT),
  model: "sonnet",
  run: SetupRunId.of("u1"),
  onLine: () => {},
  stop: new NoStop(),
};

function surveyed() {
  const world = worldOf();

  world.fakes.setupSurveys.put(ask.run, SURVEY);

  return world;
}

function result(facts: Partial<AssistantResult>): AssistantResult {
  return { answer: null, exit: 0, stderr: "", started: true, ...facts };
}

function answer(over: Partial<NonNullable<AssistantResult["answer"]>>) {
  return { ...PROPOSAL, ...over };
}

describe("recommendPolicy", () => {
  it("a result is a proposal, a failure or a signal exit", () => {
    expect(
      outcomeOf(
        result({
          answer: answer({
            structured: { changes: [] },
            costUsd: 1,
            durationMs: 9,
          }),
        }),
      ),
    ).toMatchObject({ status: "proposal", costUsd: 1, durationMs: 9 });

    expect(
      outcomeOf(
        result({
          answer: answer({ structured: null, subtype: "success" }),
        }),
      ).status,
    ).toBe("failed");

    const limited = outcomeOf(
      result({ exit: 1, stderr: "Claude usage limit reached" }),
    );

    expect(limited.status).toBe("failed");
    expect(limited.status === "failed" && limited.reason).toContain("limit");

    const signalled = outcomeOf(result({ exit: null, stderr: "killed" }));

    expect(signalled.status === "failed" && signalled.reason).toBe(
      "the assistant exited by signal without an answer: killed",
    );
  });

  it("a signed out assistant gets the app's own reason and a limit keeps its own", () => {
    const signedOut = outcomeOf(
      result({
        exit: 1,
        answer: answer({
          structured: null,
          isError: true,
          text: "Not logged in · Please run /login",
          costUsd: 0,
          durationMs: 53,
        }),
      }),
    );

    expect(signedOut).toMatchObject({
      status: "failed",
      reason: new SetupAssistantText().signedOutReason,
    });

    const limited = outcomeOf(
      result({
        exit: 1,
        answer: answer({
          structured: null,
          isError: true,
          text: "Claude usage limit reached",
        }),
      }),
    );

    expect(limited).toMatchObject({
      status: "failed",
      reason: "Claude usage limit reached",
    });
  });

  it("matches limit wording in any case and anything else is an exit", () => {
    const limited = outcomeOf(
      result({ exit: 1, stderr: "Usage limit reached" }),
    );

    expect(limited.status === "failed" && limited.reason).toBe(
      "the assistant hit a usage or rate limit: Usage limit reached",
    );

    const other = outcomeOf(result({ exit: 1, stderr: "boom" }));

    expect(other.status === "failed" && other.reason).toBe(
      "the assistant exited 1 without an answer: boom",
    );
  });

  it("keeps the last 2000 characters of stderr", () => {
    const outcome = outcomeOf(
      result({ exit: 2, stderr: `${"a".repeat(2500)}END` }),
    );

    expect(outcome.status === "failed" && outcome.reason).toBe(
      `the assistant exited 2 without an answer: ${"a".repeat(1997)}END`,
    );
  });

  it("asks the assistant with the read-only allow list and runs recommend over the proposal", async () => {
    const world = surveyed();

    world.fakes.assistant.lines = ["Read a.ts"];
    world.fakes.assistant.next = result({
      answer: answer({
        structured: {
          entries: [
            { kind: "ignore", globs: ["scripts/*"], why: "w", based_on: "b" },
          ],
        },
      }),
    });

    const lines: string[] = [];
    const outcome = await new RecommendPolicyUseCase(world.ports).execute({
      ...ask,
      onLine: (line) => lines.push(line),
      environment: { PATH: "/x" },
    });

    expect(lines).toEqual(["Read a.ts"]);
    expect(world.fakes.assistant.asked[0]).toMatchObject({
      root: ROOT,
      model: "sonnet",
      environment: { PATH: "/x" },
      allow: {
        readsRepository: true,
        commands: [
          { command: "recognizer help", anyArguments: true },
          { command: "recognizer plugins", anyArguments: true },
          { command: "recognizer doctor", anyArguments: true },
          { command: "recognizer scan --extract", anyArguments: false },
          { command: "recognizer uses", anyArguments: true },
          { command: "recognizer used-by", anyArguments: true },
        ],
      },
    });
    expect(outcome).toMatchObject({
      status: "proposal",
      output: {
        entries: [{ kind: "ignore", globs: ["scripts/*"] }],
        dropped: [],
      },
    });
  });

  it("builds the prompt and schema itself from the survey held for the run", async () => {
    const world = surveyed();

    await new RecommendPolicyUseCase(world.ports).execute(ask);

    const asked = world.fakes.assistant.asked[0];
    const prompt = asked?.prompt ?? "";
    const header = "The setup survey of this repository:\n\n";
    const document = new SurveyFactory().documentOf(ROOT);

    expect(prompt).toContain(header);
    expect(
      JSON.parse(prompt.slice(prompt.indexOf(header) + header.length)),
    ).toEqual({ ...document, notes: document.notes ?? [] });
    expect(asked?.prompt).toContain("You recommend policy entries");
    expect(JSON.parse(asked?.schema ?? "")).toEqual(
      new PolicyRecommendationSchema().document(),
    );
  });

  it("fails with the reason when the proposal has the wrong shape", async () => {
    const world = surveyed();

    world.fakes.assistant.next = result({
      answer: answer({ structured: { entries: [{ kind: "x" }] } }),
    });

    expect(
      await new RecommendPolicyUseCase(world.ports).execute(ask),
    ).toMatchObject({
      status: "failed",
      reason: "entry 1 has the wrong shape",
      costUsd: 0.25,
    });
  });

  it("is refused with the read's reason, and asks nothing, when the policy cannot be read", async () => {
    const world = surveyed();

    world.fakes.policyDocuments.fail(
      ask.root,
      "policy.yaml is not valid YAML: bad indentation",
    );

    expect(await new RecommendPolicyUseCase(world.ports).execute(ask)).toEqual({
      status: "refused",
      reason:
        "the policy could not be read: policy.yaml is not valid YAML: bad indentation",
    });
    expect(world.fakes.assistant.asked).toEqual([]);
  });

  it("drops a proposed entry the policy it reads already holds", async () => {
    const world = surveyed();

    world.fakes.policyDocuments.hold(ask.root, { ignore: ["scripts/*"] });
    world.fakes.assistant.next = result({
      answer: answer({
        structured: {
          entries: [
            { kind: "ignore", globs: ["scripts/*"], why: "w", based_on: "b" },
          ],
        },
      }),
    });

    expect(
      await new RecommendPolicyUseCase(world.ports).execute(ask),
    ).toMatchObject({
      status: "proposal",
      output: {
        entries: [],
        dropped: [{ index: 0, reason: "already in the policy" }],
      },
    });
  });

  it("is refused while a scan holds the repository", async () => {
    const world = surveyed();

    world.fakes.lock.acquire(RepositoryRoot.of(ROOT), {
      sensors: [],
      describe: false,
    });

    expect(await new RecommendPolicyUseCase(world.ports).execute(ask)).toEqual({
      status: "refused",
      reason: "a scan is already running",
    });
    expect(world.fakes.assistant.asked).toEqual([]);
  });

  it("is refused with a reason, and asks nothing, when no survey is held for the run", async () => {
    const world = worldOf();

    expect(await new RecommendPolicyUseCase(world.ports).execute(ask)).toEqual({
      status: "refused",
      reason:
        "no survey of this repository is held for setup run u1; open setup again to survey it",
    });
    expect(world.fakes.assistant.asked).toEqual([]);
  });

  it("is refused when the survey held for the run is another repository's", async () => {
    const world = worldOf();

    world.fakes.setupSurveys.put(
      ask.run,
      new SurveyFactory().of("/work/another"),
    );

    expect(
      await new RecommendPolicyUseCase(world.ports).execute(ask),
    ).toMatchObject({ status: "refused" });
    expect(world.fakes.assistant.asked).toEqual([]);
  });

  it("the failure wording is the same with and without a describer registered", async () => {
    const withDescriber = surveyed();

    describing(withDescriber);
    withDescriber.fakes.assistant.next = result({ exit: 2, stderr: "boom" });

    expect(
      await new RecommendPolicyUseCase(withDescriber.ports).execute(ask),
    ).toMatchObject({
      reason: "the assistant exited 2 without an answer: boom",
    });

    const without = surveyed();

    without.fakes.assistant.next = result({ exit: 2, stderr: "boom" });

    expect(
      await new RecommendPolicyUseCase(without.ports).execute(ask),
    ).toMatchObject({
      reason: "the assistant exited 2 without an answer: boom",
    });
  });

  it("is unavailable when the assistant does not start", async () => {
    const world = surveyed();

    world.fakes.assistant.next = result({
      started: false,
      stderr: "claude could not start: not found",
    });

    expect(await new RecommendPolicyUseCase(world.ports).execute(ask)).toEqual({
      status: "unavailable",
      reason: "claude could not start: not found",
    });

    world.fakes.assistant.next = result({ started: false, stderr: " " });

    expect(await new RecommendPolicyUseCase(world.ports).execute(ask)).toEqual({
      status: "unavailable",
      reason: "the assistant could not start",
    });
  });

  it("a stop kills the assistant and the outcome is cancelled", async () => {
    const world = surveyed();
    const stop = new ManualStop();

    world.fakes.assistant.hold = true;

    const asking = new RecommendPolicyUseCase(world.ports).execute({
      ...ask,
      stop,
    });

    stop.request();

    expect(await asking).toEqual({ status: "cancelled" });
    expect(world.fakes.assistant.killed).toBe(1);
  });
});
