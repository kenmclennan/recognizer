import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { makeTempDir } from "../../../tools/scripts/temp-dirs.mjs";
import { nodeIo, run } from "../src/cli.js";
import { cliRoot } from "./roots.js";
import { FakeIo } from "./support/fake-io.js";

const HOME = "/home/u";
const SETTINGS = `${HOME}/.claude/settings.json`;
const SKILL = `${HOME}/.claude/skills/recognizer/SKILL.md`;
const SETUP = `${HOME}/.claude/skills/recognizer-setup/SKILL.md`;
const READ = "Read(**/.recognizer/**)";
const EDIT = "Edit(**/.recognizer/**)";
const READ_EXCEPT = "Read(!**/.recognizer/config.yaml)";
const EDIT_EXCEPT = "Edit(!**/.recognizer/config.yaml)";
const FOUR = [READ, EDIT, READ_EXCEPT, EDIT_EXCEPT];

type Fake = ReturnType<typeof setup>;

function setup(
  files: Record<string, string> = {},
  env: Record<string, string> = { HOME },
) {
  const io = new FakeIo({ env });

  for (const [path, content] of Object.entries(files)) {
    io.files.writeFile(path, content);
  }

  const writes: string[] = [];
  const write = io.writeFile;

  io.writeFile = (path, content, mode) => {
    writes.push(path);
    write(path, content, mode);
  };

  const cli = cliRoot({ over: io });

  return {
    cli,
    writes,
    out: cli.out,
    err: cli.err,
    files: {
      get: (path: string) =>
        io.files.exists(path) ? io.files.readFile(path) : undefined,
      has: (path: string) => io.files.exists(path),
      set: (path: string, content: string) => io.files.writeFile(path, content),
    },
  };
}

function call(fake: Fake, ...argv: string[]) {
  return fake.cli.run(["agents", ...argv]);
}

function settingsOf(fake: Fake) {
  return JSON.parse(fake.files.get(SETTINGS) as string);
}

const EXISTING = {
  theme: "dark",
  permissions: { allow: ["Bash(ls)"], deny: ["Read(.env)"] },
};

describe("agents install", () => {
  it("writes the skill and exactly the four rules into an empty home", async () => {
    const fake = setup();

    expect(await call(fake, "install")).toBe(0);
    expect(fake.files.get(SKILL)).toContain("recognizer help agents");
    expect(settingsOf(fake).permissions.deny).toEqual(FOUR);
    expect(fake.out()).toBe(
      [
        `wrote ${SKILL}`,
        `wrote ${SETUP}`,
        ...FOUR.map((rule) => `added deny rule ${rule}`),
        "",
      ].join("\n"),
    );
  });

  it("merges into existing settings without losing other keys", async () => {
    const fake = setup({ [SETTINGS]: JSON.stringify(EXISTING) });

    await call(fake, "install");

    const settings = settingsOf(fake);

    expect(settings.theme).toBe("dark");
    expect(settings.permissions.allow).toEqual(["Bash(ls)"]);
    expect(settings.permissions.deny).toEqual(["Read(.env)", ...FOUR]);
  });

  it("is idempotent", async () => {
    const fake = setup();

    await call(fake, "install");

    const settings = fake.files.get(SETTINGS);
    const skill = fake.files.get(SKILL);
    const writes = fake.writes.length;
    const before = fake.out().length;

    expect(await call(fake, "install")).toBe(0);
    expect(fake.out().slice(before)).toBe("no change\n");
    expect(fake.writes.length).toBe(writes);
    expect(fake.files.get(SETTINGS)).toBe(settings);
    expect(fake.files.get(SKILL)).toBe(skill);
  });

  it("adds only the missing rule", async () => {
    const fake = setup({
      [SETTINGS]: JSON.stringify({ permissions: { deny: [READ] } }),
    });

    await call(fake, "install");

    expect(fake.out()).toContain(`added deny rule ${EDIT}`);
    expect(fake.out()).not.toContain(`added deny rule ${READ}`);
    expect(settingsOf(fake).permissions.deny).toEqual(FOUR);
  });

  it("adds exactly one rule when only the Edit rule is present", async () => {
    const fake = setup({
      [SETTINGS]: JSON.stringify({ permissions: { deny: [EDIT] } }),
      [SKILL]: "x",
    });

    await call(fake, "install");

    expect(
      fake
        .out()
        .split("\n")
        .filter((line) => line.startsWith("added")),
    ).toEqual([
      `added deny rule ${READ}`,
      `added deny rule ${READ_EXCEPT}`,
      `added deny rule ${EDIT_EXCEPT}`,
    ]);
  });

  it("gains exactly the two negations after the two old rules", async () => {
    const fake = setup({
      [SETTINGS]: JSON.stringify({ permissions: { deny: [READ, EDIT] } }),
      [SKILL]: "x",
    });

    await call(fake, "install");

    expect(settingsOf(fake).permissions.deny).toEqual(FOUR);
    expect(
      fake
        .out()
        .split("\n")
        .filter((line) => line.startsWith("added")),
    ).toEqual([
      `added deny rule ${READ_EXCEPT}`,
      `added deny rule ${EDIT_EXCEPT}`,
    ]);
  });

  it("moves a negation listed before the rule it narrows to after it", async () => {
    const fake = setup({
      [SETTINGS]: JSON.stringify({
        permissions: { deny: [READ_EXCEPT, READ, EDIT_EXCEPT, EDIT] },
      }),
      [SKILL]: "x",
    });

    await call(fake, "install");

    expect(settingsOf(fake).permissions.deny).toEqual(FOUR);
    expect(fake.out()).toContain(`moved deny rule ${READ_EXCEPT}`);
  });

  it("adds only the second skill to a home holding the first", async () => {
    const first = setup();

    await call(first, "install");

    const fake = setup({
      [SETTINGS]: first.files.get(SETTINGS) as string,
      [SKILL]: first.files.get(SKILL) as string,
    });

    await call(fake, "install");

    expect(fake.out()).toBe(`wrote ${SETUP}\n`);
    expect(fake.files.get(SETUP)).toContain("name: recognizer-setup");
  });

  it("reports a differing second skill as updated", async () => {
    const fake = setup({ [SETUP]: "old" });

    await call(fake, "install");

    expect(fake.out()).toContain(`updated ${SETUP}`);
    expect(fake.out()).not.toContain(`updated ${SKILL}`);
  });

  it("reports a differing skill as updated", async () => {
    const fake = setup({ [SKILL]: "old" });

    await call(fake, "install");

    expect(fake.out()).toContain(`updated ${SKILL}`);
    expect(fake.files.get(SKILL)).toContain("recognizer help agents");
  });

  it.each([
    ["not JSON", "{nope"],
    ["an array", "[]"],
    ["permissions a string", '{"permissions":"x"}'],
    ["deny an object", '{"permissions":{"deny":{}}}'],
  ])("refuses settings that are %s and writes nothing", async (_, content) => {
    const fake = setup({ [SETTINGS]: content });

    expect(await call(fake, "install")).toBe(2);
    expect(fake.err()).toContain(SETTINGS);
    expect(fake.files.get(SETTINGS)).toBe(content);
    expect(fake.files.has(SKILL)).toBe(false);
    expect(fake.writes).toEqual([]);
  });

  it.each(["install", "uninstall"])("%s exits 2 with no HOME", async (verb) => {
    const fake = setup({}, {});

    expect(await call(fake, verb)).toBe(2);
    expect(fake.err()).toContain("HOME");
  });

  it("prints changes as JSON", async () => {
    const fake = setup();

    await call(fake, "install", "--json");

    expect(JSON.parse(fake.out())).toEqual({
      changes: [
        `wrote ${SKILL}`,
        `wrote ${SETUP}`,
        ...FOUR.map((rule) => `added deny rule ${rule}`),
      ],
    });
  });

  it.each([[["bogus"]], [["install", "extra"]], [[]]])(
    "rejects arguments %j",
    async (argv) => {
      expect(await call(setup(), ...argv)).toBe(2);
    },
  );
});

describe("agents uninstall", () => {
  it("restores the original settings exactly", async () => {
    const original = `${JSON.stringify(EXISTING, null, 2)}\n`;
    const fake = setup({ [SETTINGS]: original });

    await call(fake, "install");

    expect(await call(fake, "uninstall")).toBe(0);
    expect(fake.files.get(SETTINGS)).toBe(original);
    expect(fake.files.has(SKILL)).toBe(false);
  });

  it("removes the skill and its folder from an empty home", async () => {
    const fake = setup();

    await call(fake, "install");
    await call(fake, "uninstall");

    expect(fake.files.has(SKILL)).toBe(false);
    expect(settingsOf(fake)).toEqual({});
    expect(fake.out()).toContain(`removed ${SKILL}`);
    expect(fake.out()).toContain(`removed deny rule ${READ}`);
  });

  it("removes both skills and keeps a folder that is not empty", async () => {
    const fake = setup();

    await call(fake, "install");
    fake.files.set(`${HOME}/.claude/skills/recognizer-setup/notes.md`, "x");
    await call(fake, "uninstall");

    expect(fake.files.has(SKILL)).toBe(false);
    expect(fake.files.has(SETUP)).toBe(false);
    expect(
      fake.files.has(`${HOME}/.claude/skills/recognizer-setup/notes.md`),
    ).toBe(true);
  });

  it("removes only the first skill from a home that holds only it", async () => {
    const fake = setup({ [SKILL]: "x" });

    await call(fake, "uninstall");

    expect(fake.out()).toBe(`removed ${SKILL}\n`);
  });

  it("reports no change the second time and with nothing installed", async () => {
    const fake = setup();

    await call(fake, "install");
    await call(fake, "uninstall");

    const before = fake.out().length;

    expect(await call(fake, "uninstall")).toBe(0);
    expect(fake.out().slice(before)).toBe("no change\n");
    expect(await call(setup(), "uninstall")).toBe(0);
    expect(setup().out()).toBe("");
  });

  it("prints changes as JSON", async () => {
    const fake = setup();

    await call(fake, "install");

    const before = fake.out().length;

    await call(fake, "uninstall", "--json");

    expect(JSON.parse(fake.out().slice(before))).toEqual({
      changes: [
        `removed ${SKILL}`,
        `removed ${SETUP}`,
        ...FOUR.map((rule) => `removed deny rule ${rule}`),
      ],
    });
  });
});

describe("agents on the real filesystem", () => {
  it("installs into and uninstalls from a temporary home", async () => {
    const home = makeTempDir("agents-home-");
    const io = {
      ...nodeIo(),
      env: (name: string) => (name === "HOME" ? home : undefined),
      stdout: () => {},
    };

    expect(run(["agents", "install"], io)).toBe(0);

    const settings = JSON.parse(
      readFileSync(join(home, ".claude", "settings.json"), "utf8"),
    );

    expect(settings.permissions.deny).toEqual(FOUR);
    expect(
      readFileSync(
        join(home, ".claude", "skills", "recognizer", "SKILL.md"),
        "utf8",
      ),
    ).toContain("recognizer help agents");
    expect(run(["agents", "uninstall"], io)).toBe(0);
    expect(nodeIo().exists(join(home, ".claude", "skills", "recognizer"))).toBe(
      false,
    );
  });
});
