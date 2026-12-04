import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { run } from "../src/cli.js";
import { loadKeys } from "../src/config-keys.js";
import { RETIRED_KEYS } from "../src/config-retired.js";
import { unsetValue } from "../src/key-text.js";
import { registeredPlugins } from "./registered-plugins.js";
import { fakeIo, ROOT, scanJson } from "./scan-helpers.js";
import { structureInstalled } from "./support/structure-installed.js";

beforeEach(() => {
  vi.spyOn(process, "cwd").mockReturnValue(ROOT);
});

afterEach(() => {
  vi.restoreAllMocks();
});

const COMMIT = "abc123";
const CACHE = `${ROOT}/.recognizer/cache/scan.python.json`;
const CONFIG = `${ROOT}/.recognizer/config.yaml`;
const POLICY_FILE = `${ROOT}/.recognizer/policy.yaml`;

interface Setup {
  config?: string;
  policy?: string;
  cache?: string;
  status?: string;
}

const STRUCTURE = registeredPlugins([{ kind: "sensor", name: "structure" }]);

function setup(options: Setup = {}) {
  return fakeIo({
    commit: COMMIT,
    status: options.status,
    env: STRUCTURE.env,
    programs: structureInstalled().programs,
    files: {
      ...STRUCTURE.files,
      [`${ROOT}/m0.py`]: "",
      ...(options.config === undefined ? {} : { [CONFIG]: options.config }),
      ...(options.policy === undefined
        ? {}
        : { [POLICY_FILE]: options.policy }),
      ...(options.cache === undefined ? {} : { [CACHE]: options.cache }),
    },
    scanners: { "recognizer-scan-python": {} },
  });
}

interface Problem {
  code: string;
  subject: string;
  line: string;
  fix: { text: string; command: string | null };
}

function problems(fake: ReturnType<typeof setup>, area: string): Problem[] {
  const before = fake.out().length;

  run(["doctor", "--json"], fake.io);

  return JSON.parse(fake.out().slice(before)).areas.find(
    (found: { name: string }) => found.name === area,
  ).problems;
}

function words(command: string): string[] {
  return [...command.matchAll(/'((?:[^']|'\\'')*)'|(\S+)/g)].map((match) =>
    (match[1] ?? match[2] ?? "").replaceAll("'\\''", "'"),
  );
}

function apply(fake: ReturnType<typeof setup>, command: string | null) {
  for (const single of (command as string).split(" && ")) {
    const [, ...argv] = words(single);

    const status = run([...argv, "--repository", ROOT], fake.io);

    expect({ status, err: fake.err() }).toEqual({ status: 0, err: "" });
  }
}

const current = scanJson(2, 1, { commit: COMMIT }, "  ");

describe("a dirty tree is named, not rescanned", () => {
  const dirty = (count: number) =>
    Array.from({ length: count }, (_, index) => ` M m${index}.py\n`).join("");

  it("gives the uncommitted-changes line and a text fix for one path", () => {
    const [problem] = problems(
      setup({
        policy: "entry:\n  - m*.py\n",
        cache: current,
        status: " M m0.py\n",
      }),
      "policy",
    ) as [Problem];

    expect(problem.code).toBe("scan-stale");
    expect(problem.line).toContain("uncommitted");
    expect(problem.line).toContain("(m0.py)");
    expect(problem.fix.command).toBeNull();
    expect(problem.fix.text).toContain("commit, ignore or stash");
    expect(problem.fix.text).toContain("recognizer scan");
  });

  it("names the first three of seven paths and counts the rest", () => {
    const [problem] = problems(
      setup({
        policy: "entry:\n  - m*.py\n",
        cache: current,
        status: dirty(7),
      }),
      "policy",
    ) as [Problem];

    expect(problem.line).toContain("7 uncommitted changes");
    expect(problem.line).toContain("(m0.py, m1.py, m2.py and 4 more)");
  });

  it("names exactly three paths with no more", () => {
    const [problem] = problems(
      setup({
        policy: "entry:\n  - m*.py\n",
        cache: current,
        status: dirty(3),
      }),
      "policy",
    ) as [Problem];

    expect(problem.line).toContain("(m0.py, m1.py, m2.py)");
    expect(problem.line).not.toContain("more");
  });

  it("keeps recognizer scan as the fix for a clean tree at another commit", () => {
    const [problem] = problems(
      setup({
        policy: "entry:\n  - m*.py\n",
        cache: scanJson(2, 1, { commit: "old" }, "  "),
      }),
      "policy",
    ) as [Problem];

    expect(problem.fix.command).toBe("recognizer scan");
    expect(problem.line).toContain("out of date with the working tree");
  });

  it("keeps the git adapter's dirty a boolean over the same git call", () => {
    const stale = scanJson(2, 1, { commit: "old" }, "  ");
    const lineFor = (status?: string) =>
      (
        problems(
          setup({ policy: "entry:\n  - m*.py\n", cache: stale, status }),
          "policy",
        ) as [Problem]
      )[0].line;

    expect(lineFor()).not.toContain("uncommitted");
    expect(lineFor(" M a.py\n")).toContain("uncommitted");
  });
});

describe("a retired key's fix leaves no empty section", () => {
  const published = loadKeys(
    fakeIo({
      ...STRUCTURE,
      programs: structureInstalled().programs,
    }).io,
    ROOT,
  );
  const WHOLE_SECTIONS: Record<string, string> = {
    overlays: "overlays:\n  crap:\n    command: [x]\n",
    describer: 'describer:\n  command: [x]\n  version: "1"\n',
    install: "install:\n  recognizer-sense-crap: x\n",
  };
  const sampleFor = (path: string[]) =>
    path.length === 1
      ? (WHOLE_SECTIONS[path[0] as string] as string)
      : path
          .map(
            (step, index) =>
              `${"  ".repeat(index)}${step}:${
                index === path.length - 1
                  ? path[1] === "thresholds"
                    ? " off"
                    : path[2] === "warnings" || path[index - 1] === "warnings"
                      ? " true"
                      : " 1"
                  : ""
              }`,
          )
          .join("\n")
          .concat("\n");

  it.each(RETIRED_KEYS.map((retired) => [retired.path.join(".")]))(
    "the printed fix for %s leaves a file of {}",
    (listed) => {
      const key = listed.replace("*", "crap");
      const fake = setup({ config: sampleFor(key.split(".")) });
      const [problem] = problems(fake, "config") as [Problem];

      expect(problem.code).toBe("config-retired");

      apply(fake, problem.fix.command);

      const after = fake.files.get(CONFIG) as string;

      expect(after.trim()).toBe("{}");
      expect(problems(fake, "config")).toEqual([]);
    },
  );

  it("keeps a sibling and its parents", () => {
    const text =
      "sensors:\n  structure:\n    warnings:\n      hub: true\n      cycle: true\n  crap:\n    threshold: 1\n";
    const outcome = unsetValue(
      text,
      published,
      "sensors.structure.warnings.hub",
    );

    expect((outcome as { text: string }).text).toBe(
      "sensors:\n  structure:\n    warnings:\n      cycle: true\n  crap:\n    threshold: 1\n",
    );
  });

  it("prunes a parent only once its last retired key is gone", () => {
    const fake = setup({
      config:
        "sensors:\n  structure:\n    hub_threshold: 1\n    instability_gap: 1\n",
    });

    const first = problems(fake, "config");

    expect(first).toHaveLength(2);

    apply(fake, (first[0] as Problem).fix.command);

    expect(fake.files.get(CONFIG)).toContain("structure:");

    const second = problems(fake, "config");

    expect(second).toHaveLength(1);

    apply(fake, (second[0] as Problem).fix.command);

    expect((fake.files.get(CONFIG) as string).trim()).toBe("{}");
    expect(problems(fake, "config")).toEqual([]);
  });

  it("no longer names the old message", () => {
    expect(RETIRED_KEYS[1]?.message).not.toContain(
      "delete the section it leaves empty",
    );
  });
});

describe("policy problems carry a recognizer policy command", () => {
  const scanOfIds = (...ids: string[]) =>
    scanJson(
      0,
      0,
      {
        commit: COMMIT,
        modules: ids.map((id) => ({
          id,
          language: "python",
          kind: "module",
          members: [],
        })),
      },
      "  ",
    );

  const scanned = scanOfIds("app/a.py");

  it("removes an entry glob matching nothing", () => {
    const policy = "entry:\n  - app/**\n  - gone/**\n";
    const fake = setup({ policy, cache: scanned });
    const found = problems(fake, "policy");

    expect(found).toHaveLength(1);
    expect(found[0]?.code).toBe("policy-entry");
    expect(found[0]?.fix.command).toBe(
      "recognizer policy --unset entry 'gone/**'",
    );
    expect(found[0]?.fix.text).toBe(found[0]?.fix.command);

    apply(fake, found[0]?.fix.command ?? null);

    expect(problems(fake, "policy")).toEqual([]);
  });

  it("reports an entry glob listed twice once", () => {
    const policy = "entry:\n  - app/**\n  - gone/**\n  - gone/**\n";
    const found = problems(setup({ policy, cache: scanned }), "policy");

    expect(found).toHaveLength(1);
  });

  it("offers the migration for a retired key and applying it clears the problem", () => {
    const policy =
      "components:\n  core:\n    - app/**\n  edge:\n    - app/*.py\nlevels:\n  - core\n  - edge\n";
    const fake = setup({ policy, cache: scanned });
    const found = problems(fake, "policy");

    expect(found).toHaveLength(1);
    expect(found[0]?.code).toBe("policy-retired");
    expect(found[0]?.fix.command).toBe("recognizer policy --migrate");

    apply(fake, found[0]?.fix.command ?? null);

    expect(problems(fake, "policy").map((one) => one.code)).toEqual([]);
  });

  it("names the repository in the migration fix when it was named", () => {
    const fake = setup({ policy: "components:\n  a: x/**\n" });

    run(["doctor", ROOT, "--json"], fake.io);

    const found = JSON.parse(fake.out()).areas.find(
      (area: { name: string }) => area.name === "policy",
    ).problems;

    expect(found[0].fix.command).toBe(
      `recognizer policy --migrate --repository ${ROOT}`,
    );
  });

  it("gives hand-edit text and no command for an invalid value", () => {
    const found = problems(
      setup({ policy: "forbid:\n  - x/** -> y/**\nwhat: 1\n" }),
      "policy",
    );

    expect(found).toHaveLength(1);
    expect(found[0]?.fix.command).toBeNull();
    expect(found[0]?.fix.text).toContain("recognizer policy cannot repair");
    expect(found[0]?.fix.text).toContain(".recognizer/policy.yaml");
  });

  it("never names the policy file outside the structural case", () => {
    const fake = setup({
      policy: "entry:\n  - gone/**\n",
      cache: scanOfIds("app/a.py", "other/b.py"),
    });

    for (const problem of problems(fake, "policy")) {
      expect(problem.fix.text).not.toContain("policy.yaml");
    }
  });
});

describe("config --list shows a registered empty section", () => {
  const list = (config: string, ...argv: string[]) => {
    const fake = setup({ config });

    return {
      status: run(["config", "--repository", ROOT, ...argv], fake.io),
      out: fake.out(),
      err: fake.err(),
    };
  };

  it("prints sensors.crap= for an empty map", () => {
    expect(list("sensors:\n  crap: {}\n", "--list").out).toBe(
      "sensors.crap=\n",
    );
  });

  it("prints a line for each empty section and none for the parent", () => {
    expect(list("sensors:\n  crap: {}\n  mutation: {}\n", "--list").out).toBe(
      "sensors.crap=\nsensors.mutation=\n",
    );
  });

  it("round-trips --add-section then --list", () => {
    const fake = setup({ config: "describer:\n  command: x\n" });

    run(
      ["config", "--repository", ROOT, "--add-section", "sensors.crap"],
      fake.io,
    );
    fake.io.stdout("");

    const listed = setup({ config: fake.files.get(CONFIG) as string });

    run(["config", "--repository", ROOT, "--list"], listed.io);

    expect(listed.out()).toContain("sensors.crap=\n");
  });

  it("still refuses --get of a section", () => {
    const result = list("sensors:\n  crap: {}\n", "--get", "sensors.crap");

    expect(result.status).toBe(2);
    expect(result.err).toContain("is a section, not a key");
  });
});
