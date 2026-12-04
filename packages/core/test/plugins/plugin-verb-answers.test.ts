import { describe, expect, it } from "vitest";
import {
  CommitId,
  PluginVerbAnswers,
  RepositoryRoot,
} from "../../src/index.js";
import { FakeDocumentValidators } from "../fakes/fake-document-validators.js";
import { PluginVerbFactory } from "./plugin-verb-factory.js";

const make = new PluginVerbFactory();
const answers = new PluginVerbAnswers(new FakeDocumentValidators());

describe("PluginVerbAnswers", () => {
  it("judges every verb as needing a manifest when there is none", () => {
    expect(answers.needManifest().map((one) => one.name)).toEqual([
      "check-verb",
      "guide-verb",
      "run-verb",
      "events",
      "stop",
    ]);
    expect(answers.needManifest()[0]?.status).toBe("fail");
  });

  it("fails every verb with the same reason", () => {
    expect(
      answers.allFail("no sample").every((one) => one.reason === "no sample"),
    ).toBe(true);
  });

  it("passes check-verb without running a plugin that declares no check", () => {
    let ran = false;

    expect(
      answers.checkVerb(make.scanner(), () => {
        ran = true;

        return make.run();
      }),
    ).toEqual({
      name: "check-verb",
      status: "ok",
      reason: "declares no check",
    });
    expect(ran).toBe(false);
  });

  it.each([
    [{ status: 3 }, "check exited 3"],
    [{ started: false, status: null }, "check exited without a status"],
    [{ stdout: "not json" }, "stdout is not one JSON document"],
    [{ stdout: "{}" }, "the check document is invalid"],
  ])("fails check-verb on %o", (overrides, reason) => {
    expect(answers.checkVerb(make.sensor(), () => make.run(overrides))).toEqual(
      { name: "check-verb", status: "fail", reason },
    );
  });

  it("passes check-verb on a valid check document", () => {
    expect(
      answers.checkVerb(make.sensor(), () =>
        make.run({ stdout: '{"ready":true}' }),
      ),
    ).toEqual({ name: "check-verb", status: "ok" });
  });

  it("fails guide-verb when guide writes to stderr", () => {
    expect(answers.guideVerb(make.run({ stderr: "oops" }))).toEqual({
      name: "guide-verb",
      status: "fail",
      reason: "guide wrote to stderr",
    });
  });

  it("fails guide-verb when guide exits non-zero", () => {
    expect(answers.guideVerb(make.run({ status: 1 })).reason).toBe(
      "guide exited 1",
    );
  });

  it("warns that a describer run without a request is not run", () => {
    expect(
      answers.runArguments(
        "run-verb",
        make.describer(),
        RepositoryRoot.of("repo"),
        CommitId.of("abc1234"),
        "out.json",
        undefined,
      ),
    ).toEqual({
      ready: false,
      result: {
        name: "run-verb",
        status: "warn",
        reason: "not run: pass --request",
      },
    });
  });

  it("gives a scanner its run arguments", () => {
    const prepared = answers.runArguments(
      "run-verb",
      make.scanner(),
      RepositoryRoot.of("repo"),
      CommitId.of("abc1234"),
      "out.json",
      undefined,
    );

    expect(prepared.ready && prepared.args).toContain("out.json");
  });

  it.each([
    [{ started: false }, "run could not be started"],
    [{ timedOut: true }, "run did not finish within its time limit"],
    [{ status: 2 }, "run exited 2 with no diagnosis event"],
  ])("fails run-verb on %o", (overrides, reason) => {
    expect(
      answers.runVerb(make.scanner(), make.run(overrides), () => ({
        state: "absent",
      })).reason,
    ).toBe(reason);
  });

  it("passes run-verb on a failed run that reports a diagnosis", () => {
    const diagnosis = make.event({
      event: "diagnosis",
      code: "x",
      message: "m",
    });

    expect(
      answers.runVerb(
        make.scanner(),
        make.run({ status: 2, stderr: diagnosis }),
        () => ({ state: "absent" }),
      ).status,
    ).toBe("ok");
  });

  it("fails run-verb when a scanner wrote no document or an invalid one", () => {
    expect(
      answers.runVerb(make.scanner(), make.run(), () => ({ state: "absent" }))
        .reason,
    ).toBe("wrote no document");
    expect(
      answers.runVerb(make.scanner(), make.run(), () => ({
        state: "invalid",
        message: "bad",
      })).reason,
    ).toBe("the document is invalid: bad");
  });

  it("fails run-verb when a describer printed nothing", () => {
    expect(
      answers.runVerb(make.describer(), make.run(), () => ({
        state: "absent",
      })).reason,
    ).toBe("run printed nothing");
  });

  it("passes events when the run was never made", () => {
    expect(answers.eventsOf(null)).toEqual({ name: "events", status: "ok" });
  });

  it("names the grace in a late stop", () => {
    expect(answers.lateStop(300).reason).toBe(
      "did not exit within 0.3 seconds of SIGTERM",
    );
  });

  it("reads a left document that is not JSON as invalid", () => {
    expect(answers.leftDocument(make.scanner(), "nope")).toEqual({
      state: "invalid",
      message: "it is not valid JSON",
    });
  });

  it("reads a valid scan as a valid left document", () => {
    expect(
      answers.leftDocument(make.scanner(), '{"schema_version":7}').state,
    ).toBe("valid");
  });
});
