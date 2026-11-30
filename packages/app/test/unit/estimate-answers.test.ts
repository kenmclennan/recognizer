import { describe, expect, it } from "vitest";
import { createEstimateAnswers } from "../../src/estimate-answers";
import type { EstimateAnswer, EstimateRequest } from "../../src/estimate-text";

const REQUEST: EstimateRequest = {
  intent: { describe: false, analysis: true, sense: [] },
  planWork: {},
  parts: [],
  work: {},
};

const answer = (lastRun: string): EstimateAnswer => ({
  lastRun,
  describeRateMs: null,
  parts: [],
});

describe("createEstimateAnswers", () => {
  it("answers nothing before the first reply and asks once per request and stamp", async () => {
    const asked: EstimateRequest[] = [];
    const answers = createEstimateAnswers(
      async (request) => {
        asked.push(request);

        return answer("one");
      },
      () => {},
    );

    expect(answers.answerFor(REQUEST, "a")).toBeNull();

    answers.ask(REQUEST, "a");
    answers.ask(REQUEST, "a");
    await Promise.resolve();
    await Promise.resolve();

    expect(asked).toHaveLength(1);
    expect(answers.answerFor(REQUEST, "a")?.lastRun).toBe("one");
  });

  it("keeps showing the last reply while a new stamp is answered, then switches", async () => {
    let turn = 0;
    const changes: number[] = [];
    const answers = createEstimateAnswers(
      async () => answer(`reply-${++turn}`),
      () => changes.push(turn),
    );

    answers.ask(REQUEST, "a");
    await Promise.resolve();
    await Promise.resolve();
    answers.ask(REQUEST, "b");

    expect(answers.answerFor(REQUEST, "b")?.lastRun).toBe("reply-1");

    await Promise.resolve();
    await Promise.resolve();

    expect(answers.answerFor(REQUEST, "b")?.lastRun).toBe("reply-2");
    expect(changes).toEqual([1, 2]);
  });

  const flush = async () => {
    await Promise.resolve();
    await Promise.resolve();
  };

  const failing = () => {
    const calls = { count: 0 };
    const changes = { count: 0 };
    const answers = createEstimateAnswers(
      async () => {
        calls.count += 1;

        throw new Error("estimate failed");
      },
      () => {
        changes.count += 1;
      },
    );

    return { calls, changes, answers };
  };

  it("does not ask again for a request and stamp whose estimate failed", async () => {
    const { calls, answers } = failing();

    answers.ask(REQUEST, "a");
    await flush();
    answers.ask(REQUEST, "a");
    await flush();

    expect(calls.count).toBe(1);
  });

  it("reports a failure for its request and stamp, and tells the panel", async () => {
    const { changes, answers } = failing();

    answers.ask(REQUEST, "a");
    await flush();

    expect(answers.hasFailed(REQUEST, "a")).toBe(true);
    expect(answers.hasFailed(REQUEST, "b")).toBe(false);
    expect(changes.count).toBe(1);
  });

  it("reads a new stamp as having nothing to show while no estimate has ever been worked out", async () => {
    const { answers } = failing();

    expect(answers.hasNoneToShow(REQUEST, "b")).toBe(false);

    answers.ask(REQUEST, "a");
    await flush();

    expect(answers.hasNoneToShow(REQUEST, "a")).toBe(true);
    expect(answers.hasNoneToShow(REQUEST, "b")).toBe(true);
  });

  it("asks again when the stamp changes after a failure", async () => {
    const { calls, answers } = failing();

    answers.ask(REQUEST, "a");
    await flush();
    answers.ask(REQUEST, "b");
    await flush();

    expect(calls.count).toBe(2);
  });

  it("asks again when the request changes after a failure", async () => {
    const { calls, answers } = failing();

    answers.ask(REQUEST, "a");
    await flush();
    answers.ask(
      { ...REQUEST, intent: { describe: true, analysis: true, sense: [] } },
      "a",
    );
    await flush();

    expect(calls.count).toBe(2);
  });

  it("keeps showing the last good reply after a later failure", async () => {
    let turn = 0;
    const changes: number[] = [];
    const answers = createEstimateAnswers(
      async () => {
        turn += 1;

        if (turn === 2) {
          throw new Error("estimate failed");
        }

        return answer("one");
      },
      () => changes.push(turn),
    );

    answers.ask(REQUEST, "a");
    await flush();
    answers.ask(REQUEST, "b");
    await flush();

    expect(answers.answerFor(REQUEST, "b")?.lastRun).toBe("one");
    expect(changes).toHaveLength(1);
  });

  it("forgets the oldest failure once 32 are kept", async () => {
    const { calls, answers } = failing();

    for (let i = 0; i <= 32; i += 1) {
      answers.ask(REQUEST, `s${i}`);
      await flush();
    }

    expect(calls.count).toBe(33);

    answers.ask(REQUEST, "s0");
    await flush();

    expect(calls.count).toBe(34);

    answers.ask(REQUEST, "s32");
    await flush();

    expect(calls.count).toBe(34);
  });
});
