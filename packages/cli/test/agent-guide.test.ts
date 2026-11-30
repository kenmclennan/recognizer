import { describe, expect, it } from "vitest";
import { agentGuide } from "../src/agent-guide.js";
import { COMMANDS } from "../src/commands.js";
import { shortHelp } from "../src/help.js";
import { cliRoot } from "./roots.js";
import { FakeIo } from "./support/fake-io.js";

describe("agent guide", () => {
  it("is what help agents prints", async () => {
    const cli = cliRoot({ over: new FakeIo() });

    expect(await cli.run(["help", "agents"])).toBe(0);
    expect(cli.out()).toBe(agentGuide());
  });

  it("says .recognizer/ is never touched except config.yaml and policy.yaml, policy changes go through recognizer policy, and check --scan is not for agents", () => {
    const guide = agentGuide();

    expect(guide).toMatch(
      /Never read, write or list anything under \.recognizer\/ except config\.yaml and policy\.yaml/,
    );
    expect(guide).toMatch(
      /Change the policy only with recognizer policy; never edit policy\.yaml by hand/,
    );
    expect(guide).toMatch(/check --scan[^\n]*CI and fixtures/);
  });

  it("names --repository, direct-only rules and describe for a missing responsibility", () => {
    const guide = agentGuide();

    expect(guide).toMatch(/--repository <dir>/);
    expect(guide).toMatch(/--uses and --used-by[^\n]*direct[^\n]*only/);
    expect(guide).toMatch(/\[missing\][^\n]*recognizer describe/);
  });

  it("has a recipe for checking the setup that names recognizer doctor", () => {
    const guide = agentGuide();

    expect(guide).toMatch(/Check the setup[^\n]*\n[^\n]*recognizer doctor/);
    expect(guide).toContain("fix.command");
  });

  it("has a recipe for planning a change", () => {
    const guide = agentGuide();

    expect(guide).toContain("views new <name> --description <text> --plan");
    expect(guide).toMatch(/moves needs --from/);
  });

  it("has a recipe for reporting a review", () => {
    const guide = agentGuide();

    expect(guide).toContain("recognizer report --as");
    expect(guide).toMatch(/violation is a defect[^\n]*block a merge/);
    expect(guide).toMatch(/warning is a recommendation/);
    expect(guide).toMatch(/file and lines/);
  });

  it("is pointed at by the short help", () => {
    expect(shortHelp()).toContain(
      "run `recognizer help agents` for the guide an agent follows",
    );
  });

  it("has a line for every command in the table", () => {
    expect(COMMANDS).toHaveLength(26);

    for (const command of COMMANDS) {
      expect(agentGuide()).toContain(
        `recognizer ${command.name} - ${command.summary}`,
      );
    }
  });

  it("names only commands that are in the table", () => {
    const names = new Set(COMMANDS.map((command) => command.name));
    const words = [...agentGuide().matchAll(/recognizer ([a-z][a-z-]*)/g)].map(
      (match) => match[1] as string,
    );

    expect(words.filter((word) => !names.has(word))).toEqual([]);
  });

  it("generates its command section from the table it is given", () => {
    const only = {
      ...(COMMANDS[0] as (typeof COMMANDS)[number]),
      name: "solo",
      summary: "the only one",
    };
    const lines = agentGuide([only])
      .split("\n")
      .filter((line) => line.endsWith(" - the only one"));

    expect(lines).toEqual(["recognizer solo - the only one"]);
    expect(agentGuide([only])).not.toContain("recognizer check - ");
  });
});
