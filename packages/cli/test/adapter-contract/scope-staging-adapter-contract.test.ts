import { basename, dirname } from "node:path";
import type { ScopeFiles, ScopeStaging } from "@recognizer/core";
import { describe, expect, it } from "vitest";
import { ScopeStagingAdapter } from "../../src/adapters/plugins/scope-staging-adapter.js";
import {
  FakeIo,
  FakeScopeStaging,
  REPOSITORY,
  typescriptScenario,
} from "../support/index.js";

const cache = `${REPOSITORY}/.recognizer/cache`;

type Subject = { staging: ScopeStaging; present: (path: string) => boolean };

function suite(title: string, make: () => Subject): void {
  describe(title, () => {
    it("a modules file is returned only when modules are given", () => {
      const { staging, present } = make();
      const files = staging.stage(REPOSITORY, "work", ["a"], undefined);

      expect(present(files.modules as string)).toBe(true);
      expect(files.suites).toBeUndefined();
    });

    it("a suites file is returned only when suites are given", () => {
      const { staging, present } = make();
      const files = staging.stage(REPOSITORY, "scan", undefined, {
        crap: ["unit"],
      });

      expect(present(files.suites as string)).toBe(true);
      expect(files.modules).toBeUndefined();
    });

    it("remove leaves no staged file", () => {
      const { staging, present } = make();
      const files = staging.stage(REPOSITORY, "scan", ["a"], {
        crap: ["unit"],
      });
      const paths = [files.modules as string, files.suites as string];

      expect(paths.map(present)).toEqual([true, true]);

      files.remove();

      expect(paths.map(present)).toEqual([false, false]);
    });
  });
}

suite("Scope staging contract (fake)", () => {
  const staging = new FakeScopeStaging();

  return { staging, present: (path) => staging.staged.has(path) };
});

suite("Scope staging contract (shared, real adapter)", () => {
  const io = new FakeIo();

  return {
    staging: new ScopeStagingAdapter(io),
    present: (path) => io.exists(path),
  };
});

describe("Scope staging contract (real adapter)", () => {
  it("the_suites_scope_file_is_written_for_the_run_and_removed_after_it", () => {
    const io = new FakeIo();
    const files = new ScopeStagingAdapter(io).stage(
      REPOSITORY,
      "scan",
      undefined,
      { crap: ["unit"] },
    );

    expect(io.exists(files.suites as string)).toBe(true);
    expect(JSON.parse(io.readFile(files.suites as string))).toEqual({
      crap: ["unit"],
    });

    files.remove();

    expect(io.exists(files.suites as string)).toBe(false);
  });

  it("the_modules_file_is_named_for_the_kind_and_holds_the_modules", () => {
    const io = new FakeIo();
    const files = new ScopeStagingAdapter(io).stage(
      REPOSITORY,
      "work",
      ["a", "b"],
      undefined,
    );

    expect(dirname(files.modules as string)).toBe(cache);
    expect(basename(files.modules as string)).toMatch(
      /^serve-work-modules-\d+-\d+\.json$/,
    );
    expect(JSON.parse(io.readFile(files.modules as string))).toEqual([
      "a",
      "b",
    ]);
    expect(files.suites).toBeUndefined();
  });

  it("two_stagings_never_share_a_file_name", () => {
    const io = new FakeIo();
    const first = new ScopeStagingAdapter(io).stage(
      REPOSITORY,
      "scan",
      ["a"],
      undefined,
    );
    const second = new ScopeStagingAdapter(io).stage(
      REPOSITORY,
      "scan",
      ["a"],
      undefined,
    );

    expect(second.modules).not.toBe(first.modules);
  });

  it("a_failed_second_write_removes_the_first_file", () => {
    const base = new FakeIo();
    const written: string[] = [];
    const io = Object.assign(Object.create(base), {
      writeFile(path: string, content: string) {
        written.push(path);

        if (path.includes("suites")) {
          throw new Error("disk full");
        }

        base.writeFile(path, content);
      },
    }) as FakeIo;

    expect(() =>
      new ScopeStagingAdapter(io).stage(REPOSITORY, "scan", ["a"], {
        crap: [],
      }),
    ).toThrow("disk full");
    expect(written[0]).toContain("serve-scan-modules-");
    expect(
      base.files
        .readDir(cache)
        .filter((entry) => entry.name.startsWith("serve-")),
    ).toEqual([]);
  });

  it("an_absent_modules_and_suites_stage_nothing", () => {
    const io = new FakeIo();
    const files = new ScopeStagingAdapter(io).stage(
      REPOSITORY,
      "scan",
      undefined,
      undefined,
    );

    expect(files.modules).toBeUndefined();
    expect(files.suites).toBeUndefined();
    expect(
      (io.files.exists(cache) ? io.files.readDir(cache) : []).filter(
        (entry) => entry.name !== ".gitignore",
      ),
    ).toEqual([]);
    expect(() => files.remove()).not.toThrow();
  });
});

describe("Scope staging stale sweep (real adapter)", () => {
  it("a_staging_removes_serve_files_whose_owning_process_is_gone_and_keeps_live_ones", () => {
    const io = new FakeIo();
    const gone = `${cache}/serve-work-modules-424242-1.json`;
    const live = `${cache}/serve-scan-suites-535353-7.json`;
    const other = `${cache}/scan.json`;

    for (const path of [gone, live, other]) {
      io.writeFile(path, "[]");
    }

    io.alive.add(535353);

    const files = new ScopeStagingAdapter(io).stage(
      REPOSITORY,
      "scan",
      ["a"],
      undefined,
    );

    expect(io.exists(gone)).toBe(false);
    expect(io.exists(live)).toBe(true);
    expect(io.exists(other)).toBe(true);
    expect(io.exists(files.modules as string)).toBe(true);
  });
});

describe("Scope staging through the service (real adapter)", () => {
  it("sensor_work_stages_through_the_received_port_and_removes_the_files", async () => {
    let real: ScopeStagingAdapter | undefined;
    const calls: { kind: string; modules: string[] | undefined }[] = [];
    const names: string[] = [];
    let removals = 0;
    const staging = {
      stage(
        repository: string,
        kind: string,
        modules: string[] | undefined,
        suites: unknown | undefined,
      ): ScopeFiles {
        calls.push({ kind, modules });

        const files = (real as ScopeStagingAdapter).stage(
          repository,
          kind,
          modules,
          suites,
        );

        names.push(files.modules ?? "");

        return {
          ...files,
          remove() {
            removals += 1;
            files.remove();
          },
        };
      },
    };
    const { root, repository } = typescriptScenario({
      sensors: ["crap"],
      adapters: { staging },
    });

    real = new ScopeStagingAdapter(root.io);

    await root.call("sensor.work", {
      repository,
      sensor: "crap",
      modules: ["sample"],
    });

    expect(calls).toEqual([{ kind: "work", modules: ["sample"] }]);
    expect(names).toHaveLength(1);
    expect(names[0]).toContain("/serve-work-modules-");
    expect(removals).toBe(1);
    expect(
      root.io.files
        .readDir(`${repository}/.recognizer/cache`)
        .filter((entry) => entry.name.startsWith("serve-work-")),
    ).toEqual([]);

    await root.close();
  });
});
