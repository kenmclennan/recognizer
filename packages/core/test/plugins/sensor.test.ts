import { describe, expect, it } from "vitest";
import { RepositoryRoot } from "../../src/domain/shared/repository-root.value-object.js";
import { type ProgramRun, Sensor } from "../../src/index.js";

const ROOT = RepositoryRoot.of("/r");

const sensor = () =>
  new Sensor({
    name: "crap",
    command: ["sense-crap", "run", "--repository", "{repository}"],
    manifest: ["sense-crap", "manifest", "{repository}"],
  });

const parse = (text: string) => ({
  parsed: true as const,
  document: JSON.parse(text) as unknown,
});

const ran = (fields: Partial<ProgramRun>): ProgramRun => ({
  started: true,
  status: 0,
  stdout: "",
  stderr: "",
  ...fields,
});

describe("Sensor", () => {
  it("is not checkable without a manifest command", () => {
    expect(
      new Sensor({ name: "crap", command: ["sense-crap", "run"] }).checkable(),
    ).toBe(false);
  });

  it("fills the repository into its manifest command", () => {
    expect(sensor().manifestCommand(ROOT)).toEqual([
      "sense-crap",
      "manifest",
      "/r",
    ]);
  });

  it("bounds a check that does not run the tests by the check timeout", () => {
    expect(sensor().checkRunOptions(ROOT, {}).timeoutMs).toBeGreaterThan(0);
    expect(sensor().checkRunOptions(ROOT, { run: true })).toEqual({
      cwd: "/r",
    });
  });

  it("asks its program for the guide verb", () => {
    expect(sensor().guideArguments()).toEqual(["sense-crap", "guide"]);
  });

  it("reports a program that did not start as not installed", () => {
    expect(sensor().checked(ran({ started: false }), parse).gaps).toEqual([
      {
        code: "sensors-missing",
        suite: null,
        line: "sense-crap is not installed",
      },
    ]);
  });

  it("reports a failed check by its first stderr line", () => {
    expect(
      sensor().checked(ran({ status: 2, stderr: "\nno uv\nmore" }), parse)
        .gaps[0]?.line,
    ).toBe("the readiness check of crap did not answer: no uv");
  });

  it("is ready when its answer names no gaps", () => {
    expect(sensor().checked(ran({ stdout: '{"gaps":[]}\n' }), parse)).toEqual({
      name: "crap",
      ready: true,
      checked: true,
      gaps: [],
      notes: [],
    });
  });
});
