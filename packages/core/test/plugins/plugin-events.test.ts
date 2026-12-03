import { describe, expect, it } from "vitest";
import { PluginEvents } from "../../src/index.js";
import { FakeDocumentValidators } from "../fakes/fake-document-validators.js";

const line = (value: object) => `recognizer-event ${JSON.stringify(value)}`;
const stderr = (...values: object[]) => values.map(line).join("\n");
const accept = () => true;
const parse = (text: string) => new FakeDocumentValidators().parse(text);

const start = { event: "start", unit: "files", total: 2 };
const progress = (done: number, unit = "files", total = 2) => ({
  event: "progress",
  unit,
  done,
  total,
});

describe("PluginEvents", () => {
  it("passes_a_run_with_a_start_progress_and_stage", () => {
    const events = new PluginEvents(
      stderr(start, progress(1), { event: "stage", index: 1, of: 2 }),
      accept,
      parse,
    );

    expect(events.verdict()).toEqual({ status: "ok" });
  });

  it("warns_when_the_run_reported_nothing", () => {
    expect(new PluginEvents("plain text\n", accept, parse).verdict()).toEqual({
      status: "warn",
      reason: "the run reported nothing",
    });
  });

  it("fails_a_line_that_is_not_a_valid_event", () => {
    const bad = "recognizer-event {not json";

    expect(new PluginEvents(bad, accept, parse).verdict()).toEqual({
      status: "fail",
      reason: `an event line is not a valid event: ${bad}`,
    });
  });

  it("names_a_stage_past_its_total", () => {
    expect(
      new PluginEvents(
        stderr(start, { event: "stage", index: 3, of: 2 }),
        accept,
        parse,
      ).verdict(),
    ).toEqual({ status: "fail", reason: "a stage reports index 3 of 2" });
  });

  it("fails_a_stage_estimate_result_or_settled_before_any_start", () => {
    for (const name of ["stage", "estimate", "result", "settled"]) {
      expect(
        new PluginEvents(stderr({ event: name }), accept, parse).verdict(),
      ).toEqual({
        status: "fail",
        reason: `a ${name} event came before any start event`,
      });
    }
  });

  it("fails_progress_before_any_start", () => {
    expect(
      new PluginEvents(stderr(progress(1)), accept, parse).verdict(),
    ).toEqual({
      status: "fail",
      reason: "a progress event came before any start event",
    });
  });

  it("fails_progress_done_past_total_and_passes_done_equal_to_total", () => {
    expect(
      new PluginEvents(stderr(start, progress(2)), accept, parse).verdict(),
    ).toEqual({ status: "ok" });
    expect(
      new PluginEvents(stderr(start, progress(3)), accept, parse).verdict(),
    ).toEqual({ status: "fail", reason: "progress reports 3 done of 2" });
  });

  it("fails_progress_counting_another_unit", () => {
    expect(
      new PluginEvents(
        stderr(start, progress(1, "modules")),
        accept,
        parse,
      ).verdict(),
    ).toEqual({
      status: "fail",
      reason: "progress counts modules, but the last start counted files",
    });
  });

  it("reports_the_first_problem_among_valid_lines", () => {
    const bad = "recognizer-event {nope";
    const text = [line(start), bad, line(progress(3))].join("\n");

    expect(new PluginEvents(text, accept, parse).verdict()).toEqual({
      status: "fail",
      reason: `an event line is not a valid event: ${bad}`,
    });
    expect(
      new PluginEvents(
        stderr(progress(1), { event: "stage" }),
        accept,
        parse,
      ).verdict().reason,
    ).toBe("a progress event came before any start event");
  });

  it("names_the_invalid_line_among_valid_ones", () => {
    const bad = 'recognizer-event {"event":"reject"}';
    const text = [line(start), line(progress(1)), bad, line(progress(2))].join(
      "\n",
    );
    const events = new PluginEvents(
      text,
      (value) => (value as { event?: string }).event !== "reject",
      parse,
    );

    expect(events.verdict()).toEqual({
      status: "fail",
      reason: `an event line is not a valid event: ${bad}`,
    });
  });

  it("reports_a_diagnosis_event_and_ignores_an_invalid_one", () => {
    const bad = 'recognizer-event {"event":"reject"}';
    const reject = (value: unknown) =>
      (value as { event?: string }).event !== "reject";
    const diagnosis = line({ event: "diagnosis" });

    expect(
      new PluginEvents(`${bad}\n${diagnosis}`, reject, parse).hasDiagnosis(),
    ).toBe(true);
    expect(new PluginEvents(bad, reject, parse).hasDiagnosis()).toBe(false);
    expect(new PluginEvents(stderr(start), accept, parse).hasDiagnosis()).toBe(
      false,
    );
  });

  it("reaches_the_start_total_only_when_progress_is_at_or_past_it", () => {
    expect(
      new PluginEvents(stderr(start), accept, parse).reachedStartTotal(),
    ).toBe(false);
    expect(
      new PluginEvents(
        stderr(start, progress(1)),
        accept,
        parse,
      ).reachedStartTotal(),
    ).toBe(false);
    expect(
      new PluginEvents(
        stderr(start, progress(2)),
        accept,
        parse,
      ).reachedStartTotal(),
    ).toBe(true);
    expect(
      new PluginEvents(
        stderr(start, progress(2), start),
        accept,
        parse,
      ).reachedStartTotal(),
    ).toBe(false);
  });
});
