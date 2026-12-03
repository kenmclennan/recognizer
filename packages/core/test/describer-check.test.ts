import { describe, expect, it } from "vitest";
import { DescriberCheck } from "../src/domain/describing/describer-check.value-object.js";
import { SensorCommand } from "../src/domain/plugins/sensor-command.value-object.js";
import { RepositoryRoot } from "../src/domain/shared/repository-root.value-object.js";

type Result = { started: boolean; status: number | null };

function recorder(result: Result) {
  const calls: { program: string; args: string[]; cwd: string }[] = [];

  return {
    calls,
    run: (program: string, args: string[], cwd: RepositoryRoot): Result => {
      calls.push({ program, args, cwd: cwd.value });

      return result;
    },
  };
}

describe("DescriberCheck.probe", () => {
  it("a command with no run element is no-run and never probed", () => {
    const probe = recorder({ started: true, status: 0 });

    expect(
      new DescriberCheck(["program-d", "--model", "m"]).probe(
        probe.run,
        RepositoryRoot.of("/r"),
      ),
    ).toEqual({ kind: "no-run" });
    expect(probe.calls).toEqual([]);
  });

  it("probes the words before run with check, in the repository", () => {
    const probe = recorder({ started: true, status: 0 });

    expect(
      new DescriberCheck([
        "d",
        "--flag",
        "{repository}",
        "run",
        "--model",
        "m",
      ]).probe(probe.run, RepositoryRoot.of("/r")),
    ).toEqual({ kind: "passed" });
    expect(probe.calls).toEqual([
      { program: "d", args: ["--flag", "/r", "check"], cwd: "/r" },
    ]);
  });

  it("a non-zero exit and a program that does not start are both failed", () => {
    const command = ["d", "run"];

    expect(
      new DescriberCheck(command).probe(
        recorder({ started: true, status: 3 }).run,
        RepositoryRoot.of("/r"),
      ),
    ).toEqual({
      kind: "failed",
      program: "d",
      words: ["d"],
      started: true,
      status: 3,
    });
    expect(
      new DescriberCheck(command).probe(
        recorder({ started: false, status: null }).run,
        RepositoryRoot.of("/r"),
      ),
    ).toMatchObject({ kind: "failed", started: false });
  });
});

describe("SensorCommand.splitAtRun", () => {
  it("splits at the first run when there are two", () => {
    expect(new SensorCommand(["a", "run", "b", "run"]).splitAtRun()).toEqual({
      prefix: ["a"],
      rest: ["b", "run"],
    });
  });

  it("a lone run gives an empty prefix and rest", () => {
    expect(new SensorCommand(["run"]).splitAtRun()).toEqual({
      prefix: [],
      rest: [],
    });
  });

  it("run as the last element gives an empty rest", () => {
    expect(new SensorCommand(["a", "run"]).splitAtRun()).toEqual({
      prefix: ["a"],
      rest: [],
    });
  });

  it("no run gives null", () => {
    expect(new SensorCommand(["a", "b"]).splitAtRun()).toBeNull();
  });
});
