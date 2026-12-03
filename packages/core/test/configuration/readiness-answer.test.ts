import { describe, expect, it } from "vitest";
import { ReadinessAnswer } from "../../src/domain/configuration/readiness-answer.value-object.js";

const answerOf = (
  gaps: { suite: string | null; line: string; output?: string }[],
) => ReadinessAnswer.of(JSON, JSON.stringify({ sensors: [{ gaps }] }));

describe("ReadinessAnswer", () => {
  it("gives each suite its own distinct gap lines and outputs", () => {
    const answer = answerOf([
      { suite: "unit", line: "no runner", output: "boom" },
      { suite: "unit", line: "no runner", output: "boom" },
      { suite: "e2e", line: "no browser", output: "" },
    ]);

    expect(answer.answered()).toBe(true);
    expect(answer.linesFor("unit")).toEqual(["no runner"]);
    expect(answer.outputsFor("unit")).toEqual(["boom"]);
    expect(answer.linesFor("e2e")).toEqual(["no browser"]);
    expect(answer.outputsFor("e2e")).toEqual([]);
  });

  it("is unanswered for output that is not JSON, and names that as every suite's gap", () => {
    const answer = ReadinessAnswer.of(JSON, "not json");

    expect(answer.answered()).toBe(false);
    expect(answer.linesFor("unit")).toEqual([ReadinessAnswer.NO_ANSWER]);
    expect(answer.outputsFor("unit")).toEqual([]);
  });

  it("is answered with no gaps for a document that is null", () => {
    const answer = ReadinessAnswer.of(JSON, "null");

    expect(answer.answered()).toBe(true);
    expect(answer.linesFor("unit")).toEqual([]);
  });
});
