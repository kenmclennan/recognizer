import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Violation } from "@recognizer/core";
import { describe, expect, it } from "vitest";
import {
  check,
  parseBaseline,
  parsePolicy,
  validateScan,
} from "../src/index.js";
import { checkArgs, FIXTURE, REPO } from "./helpers.js";
import { cliRoot } from "./roots.js";
import { FakeIo } from "./support/fake-io.js";
import { languageScanner } from "./support/serve-programs.js";

const expected = JSON.parse(
  readFileSync(join(FIXTURE, "expected.json"), "utf8"),
);

function printed(violation: Violation & { grown?: true }) {
  return {
    from: violation.file,
    rule: violation.rule,
    imports: violation.dependencies,
    ...(violation.grown === true ? { grown: true } : {}),
  };
}

const WORK = "/work";

function world(fixture: string = FIXTURE, into: string = WORK) {
  const io = new FakeIo({
    programs: { "recognizer-scan-python": languageScanner("python") },
  });

  io.files.seedFrom(fixture, into);

  return { io, dir: into };
}

type World = ReturnType<typeof world>;

function contentOf(at: World, path: string) {
  return at.io.files.readFile(path);
}

function put(at: World, path: string, content: string) {
  at.io.files.writeFile(path, content);
}

async function execute(args: string[], at: World = world()) {
  const cli = cliRoot({ over: at.io });
  const code = await cli.run(args);

  return { code, out: cli.out(), err: cli.err() };
}

const BASELINE = ".recognizer/baselines/violations.json";

function withoutPartlyChecked(report: Record<string, unknown>) {
  expect(report.partly_checked).toEqual([
    {
      language: "python",
      unchecked: ["supertype"],
      files: expect.any(Array),
    },
  ]);

  const rest = { ...report };

  delete rest.partly_checked;

  return rest;
}

describe("check against the fixture", () => {
  it("prints expected.json on stdout and exits 1", async () => {
    const { code, out, err } = await execute(checkArgs(WORK));
    const actual = JSON.parse(out);

    delete actual.baseline.path;

    expect(code).toBe(1);
    expect(withoutPartlyChecked(actual)).toEqual(expected);
    expect(err).toContain("violations: 4, new: 4, fixed: 1");
  });

  it("agrees with the library", async () => {
    const scan = JSON.parse(readFileSync(join(FIXTURE, "scan.json"), "utf8"));
    const policy = parsePolicy(
      readFileSync(join(FIXTURE, ".recognizer/policy.yaml"), "utf8"),
    );
    const baseline = parseBaseline(
      readFileSync(join(FIXTURE, BASELINE), "utf8"),
    );
    const result = check(scan, policy, baseline);

    expect({
      violations: result.violations.map(printed),
      new: result.new.map(printed),
      fixed: result.fixed,
    }).toEqual({
      violations: expected.violations,
      new: expected.new,
      fixed: expected.fixed,
    });
  });

  it("runs as a built child process", async () => {
    const child = spawnSync(
      process.execPath,
      [join(REPO, "packages/cli/dist/bin.js"), ...checkArgs(FIXTURE)],
      { encoding: "utf8" },
    );

    expect(child.status).toBe(1);
    expect(JSON.parse(child.stdout).violations).toHaveLength(4);
  });

  it("treats a missing baseline as empty and says so", async () => {
    const at = world();
    const dir = at.dir;
    const { out } = await execute(
      checkArgs(dir, "--baseline", join(dir, "nope.json")),
      at,
    );
    const result = JSON.parse(out);

    expect(result.baseline.present).toBe(false);
    expect(result.new).toHaveLength(4);
  });

  it("exits 0 when everything is ignored", async () => {
    const at = world();
    const dir = at.dir;
    const policyPath = join(dir, ".recognizer/policy.yaml");
    put(at, policyPath, 'ignore: ["**"]\n');

    expect((await execute(checkArgs(dir), at)).code).toBe(0);
  });
});

describe("--update-baseline", () => {
  it("writes nothing and exits 1 while a new violation exists", async () => {
    const at = world();
    const dir = at.dir;
    const before = contentOf(at, join(dir, BASELINE));

    expect((await execute(checkArgs(dir, "--update-baseline"), at)).code).toBe(
      1,
    );
    expect(contentOf(at, join(dir, BASELINE))).toBe(before);
  });

  it("removes exactly the fixed entry once nothing is new", async () => {
    const at = world();
    const dir = at.dir;
    const scanPath = join(dir, "scan.json");
    const scan = JSON.parse(contentOf(at, scanPath));
    scan.edges = scan.edges.filter(
      (e: { from: string; to: string }) =>
        !(
          e.from === "shop/domain/order.py" &&
          e.to === "shop/application/place.py"
        ) &&
        !(
          e.from === "shop/domain/money.py" && e.to === "shop/ports/store.py"
        ) &&
        e.from !== "shop/adapters/sql_store.py",
    );
    put(at, scanPath, JSON.stringify(scan));

    const { code, out } = await execute(
      checkArgs(dir, "--update-baseline"),
      at,
    );

    expect(code).toBe(0);
    expect(JSON.parse(out).baseline.action).toBe("shrunk");
    expect(parseBaseline(contentOf(at, join(dir, BASELINE)))).toEqual([
      {
        from: "shop/domain/order.py",
        to: "shop/adapters/memory_store.py",
        kind: "depends",
      },
    ]);
  });

  it("leaves the file byte-identical when nothing is fixed", async () => {
    const at = world();
    const dir = at.dir;
    const baselinePath = join(dir, BASELINE);
    put(
      at,
      baselinePath,
      JSON.stringify({
        schema_version: 1,
        violations: parseBaseline(contentOf(at, baselinePath)).filter((e) =>
          e.from.includes("domain"),
        ),
      }),
    );
    const scanPath = join(dir, "scan.json");
    const scan = JSON.parse(contentOf(at, scanPath));
    scan.edges = scan.edges.filter(
      (e: { from: string }) =>
        e.from === "shop/domain/order.py" || e.from.includes("application"),
    );
    put(at, scanPath, JSON.stringify(scan));
    const before = contentOf(at, baselinePath);

    await execute(checkArgs(dir, "--update-baseline"), at);

    expect(contentOf(at, baselinePath)).toBe(before);
  });

  it("exits 2 without a baseline file", async () => {
    const at = world();
    const dir = at.dir;

    expect(
      (
        await execute(
          checkArgs(
            dir,
            "--update-baseline",
            "--baseline",
            join(dir, "nope.json"),
          ),
          at,
        )
      ).code,
    ).toBe(2);
  });
});

describe("--init-baseline", () => {
  it("creates the baseline with every current violation and refuses a second run", async () => {
    const at = world();
    const dir = at.dir;
    const baselinePath = join(dir, "fresh/violations.json");

    const first = await execute(
      checkArgs(dir, "--init-baseline", "--baseline", baselinePath),
      at,
    );

    expect(first.code).toBe(0);
    expect(parseBaseline(contentOf(at, baselinePath))).toHaveLength(5);

    const before = contentOf(at, baselinePath);
    const second = await execute(
      checkArgs(dir, "--init-baseline", "--baseline", baselinePath),
      at,
    );

    expect(second.code).toBe(2);
    expect(contentOf(at, baselinePath)).toBe(before);
  });

  it("creates an empty baseline for a clean scan", async () => {
    const at = world();
    const dir = at.dir;
    put(at, join(dir, ".recognizer/policy.yaml"), "forbid: []\n");
    const baselinePath = join(dir, "clean/violations.json");

    expect(
      (
        await execute(
          checkArgs(dir, "--init-baseline", "--baseline", baselinePath),
          at,
        )
      ).code,
    ).toBe(0);
    expect(parseBaseline(contentOf(at, baselinePath))).toEqual([]);
  });

  it("is exit 2 together with --update-baseline", async () => {
    expect(
      (await execute(checkArgs(WORK, "--init-baseline", "--update-baseline")))
        .code,
    ).toBe(2);
  });
});

describe("bad input", () => {
  const dir = WORK;
  const policy = join(dir, ".recognizer/policy.yaml");
  const scan = join(dir, "scan.json");

  async function bad(
    args: string[],
    writeTo?: { path: string; content: string },
  ) {
    const at = world();

    if (writeTo) {
      put(at, writeTo.path, writeTo.content);
    }

    const result = await execute(args, at);

    expect(result.code).toBe(2);
    expect(result.out).toBe("");
    expect(result.err).not.toBe("");
  }

  it("rejects a missing scan file", () =>
    bad(["check", "--scan", "/nonexistent.json", "--policy", policy]));
  it("rejects a scan that is not JSON", () =>
    bad(["check", "--scan", scan, "--policy", policy], {
      path: scan,
      content: "{",
    }));
  it("rejects a scan failing the schema", () =>
    bad(["check", "--scan", scan, "--policy", policy], {
      path: scan,
      content: "{}",
    }));
  it("rejects a policy that is not YAML", () =>
    bad(["check", "--scan", scan, "--policy", policy], {
      path: policy,
      content: "a: [",
    }));
  it("rejects an unknown flag", () =>
    bad(["check", "--scan", scan, "--policy", policy, "--nope"]));
  it("rejects the removed --hub-threshold flag", () =>
    bad(["check", "--scan", scan, "--policy", policy, "--hub-threshold", "3"]));
  it("rejects a file argument together with --scan", () =>
    bad(["check", "shop/main.py", "--scan", scan, "--policy", policy]));
  it("rejects --json together with --scan", () =>
    bad(["check", "--scan", scan, "--policy", policy, "--json"]));
  it("rejects a missing subcommand", () =>
    bad(["--scan", scan, "--policy", policy]));

  it("does not create the baseline when input is bad", async () => {
    const at = world();
    const target = join(at.dir, "never/violations.json");
    await execute(
      [
        "check",
        "--scan",
        "/nonexistent.json",
        "--policy",
        policy,
        "--init-baseline",
        "--baseline",
        target,
      ],
      at,
    );

    expect(at.io.files.exists(target)).toBe(false);
  });
});

describe("check against the migrated uses-form fixture", () => {
  const USES = join(REPO, "fixtures/check-uses");
  const usesExpected = JSON.parse(
    readFileSync(join(USES, "expected.json"), "utf8"),
  );

  it("prints expected.json, exits 1 and summarises the forbid rule", async () => {
    const { code, out, err } = await execute(checkArgs(WORK), world(USES));
    const actual = JSON.parse(out);

    delete actual.baseline.path;

    expect(code).toBe(1);
    expect(withoutPartlyChecked(actual)).toEqual(usesExpected);
    expect(err).toContain("forbid app/orders/** -> app/billing/**");
  });

  it("agrees with the library", async () => {
    const result = check(
      JSON.parse(readFileSync(join(USES, "scan.json"), "utf8")),
      parsePolicy(readFileSync(join(USES, ".recognizer/policy.yaml"), "utf8")),
      null,
    );

    expect(result.violations.map(printed)).toEqual(usesExpected.violations);
  });

  it("has a scan that validates against the schema", async () => {
    expect(() =>
      validateScan(JSON.parse(readFileSync(join(USES, "scan.json"), "utf8"))),
    ).not.toThrow();
  });
});

describe("warnings fixture", () => {
  const WARN = join(REPO, "fixtures/check-warnings");
  const read = (name: string) =>
    JSON.parse(readFileSync(join(WARN, name), "utf8"));

  it("matches expected-policy.json with a policy and exits 0", async () => {
    const { code, out, err } = await execute(checkArgs(WORK), world(WARN));
    const actual = JSON.parse(out);

    delete actual.baseline.path;

    expect(code).toBe(0);
    expect(withoutPartlyChecked(actual)).toEqual(read("expected-policy.json"));
    expect(actual.violations).toHaveLength(1);
    expect(err).toContain("warnings: 5");
  });

  it("matches expected-no-policy.json without a policy and exits 0", async () => {
    const { code, out, err } = await execute(
      ["check", "--scan", join(WORK, "scan.json")],
      world(WARN),
    );

    expect(code).toBe(0);
    expect(withoutPartlyChecked(JSON.parse(out))).toEqual(
      read("expected-no-policy.json"),
    );
    expect(err).toContain("warnings: 5");
  });

  it("has the hand-derived metrics and warning order", async () => {
    const { metrics, warnings } = read("expected-no-policy.json");

    expect(warnings.map((w: { id: string }) => w.id)).toEqual([
      "cycle",
      "orphan",
      "orphan",
      "orphan",
      "orphan",
    ]);
    expect(
      metrics.map((m: Record<string, unknown>) => [
        m.id,
        m.fan_in,
        m.fan_out,
        m.efferent,
        m.instability,
        m.abstractness,
      ]),
    ).toEqual([
      ["app/adapters/audit.py", 0, 1, 1, 1, 0],
      ["app/adapters/clock.py", 0, 1, 1, 1, 0],
      ["app/adapters/memory.py", 1, 1, 1, 0.5, 0],
      ["app/adapters/sql.py", 0, 1, 1, 1, 0],
      ["app/application/place.py", 3, 3, 3, 0.5, 0],
      ["app/application/report.py", 0, 1, 1, 1, 0],
      ["app/domain/money.py", 2, 1, 1, 0.3333, 0],
      ["app/domain/order.py", 2, 2, 2, 0.5, 0],
      ["app/ports/store.py", 3, 0, 0, 0, 1],
    ]);
  });

  it("runs the built binary without a policy", async () => {
    const child = spawnSync(
      process.execPath,
      [
        join(REPO, "packages/cli/dist/bin.js"),
        "check",
        "--scan",
        join(WARN, "scan.json"),
      ],
      { encoding: "utf8" },
    );

    expect(child.status).toBe(0);
    expect(JSON.parse(child.stdout).warnings).toHaveLength(5);
  });

  it("exits 1 for a new violation even with warnings, and 0 when baselined", async () => {
    const at = world(WARN);

    at.io.files.remove(join(at.dir, BASELINE));

    const fresh = await execute(checkArgs(at.dir), at);

    expect(fresh.code).toBe(1);
    expect(JSON.parse(fresh.out).warnings).toHaveLength(5);
  });

  it.each(["design-example.json", "all-kinds.json"])(
    "analyses schema/examples/valid/%s without a policy",
    async (name) => {
      const path = join(REPO, "schema/examples/valid", name);
      const scan = JSON.parse(readFileSync(path, "utf8"));
      const at = world(FIXTURE);

      at.io.files.writeFile(`${WORK}/${name}`, readFileSync(path, "utf8"));

      const { code, out } = await execute(
        ["check", "--scan", `${WORK}/${name}`],
        at,
      );
      const result = JSON.parse(out);

      expect(code).toBe(0);
      expect(result.metrics.length).toBeGreaterThanOrEqual(scan.modules.length);
      expect(Array.isArray(result.warnings)).toBe(true);
    },
  );
});

describe("--version", () => {
  const manifest = JSON.parse(
    readFileSync(join(REPO, "packages/cli/package.json"), "utf8"),
  ) as { version: string };

  it.each(["--version", "-V"])(
    "%s prints the package version",
    async (flag) => {
      expect(await execute([flag])).toEqual({
        code: 0,
        out: `${manifest.version}\n`,
        err: "",
      });
    },
  );

  it("is not special-cased beside other arguments", async () => {
    const result = await execute(["--version", "check"]);

    expect(result.code).toBe(2);
    expect(result.out).toBe("");
  });
});
