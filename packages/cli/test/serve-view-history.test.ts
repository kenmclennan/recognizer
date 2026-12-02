import { describe, expect, it } from "vitest";
import {
  type Line,
  type ScenarioOptions,
  typescriptScanner,
  typescriptScenario,
} from "./support/index.js";

function historyRepository(options: ScenarioOptions = {}) {
  const { root, repository } = typescriptScenario({
    scanner: { fromTree: true },
    ...options,
  });
  const first = root.io
    .run("git", ["-C", repository, "rev-parse", "HEAD"])
    .stdout.trim();

  root.io.files.writeFile(
    `${repository}/web/src/extra-module.ts`,
    "export const extra = 1;\n",
  );
  root.io.files.writeFile(
    `${repository}/web/src/orders.ts`,
    'import { Customer, Order } from "@sample/api";\n\nconsole.log(Customer, Order, "edited");\n',
  );

  const second = root.repositories.commitAll(repository, "second");

  return { root, repository, first, second };
}

async function scanned(root: ReturnType<typeof historyRepository>["root"]) {
  const started = await root.call("scan.start", {
    repository: "/repo",
    describe: false,
    analysis: false,
    sense: [],
  });

  await root.outcome(started.ok);
}

function viewText(commit: string, modules: string[]): string {
  return JSON.stringify({
    schema_version: 4,
    title: "Orders",
    description: "Orders.",
    commit,
    steps: modules.map((module) => ({ kind: "pick", module })),
  });
}

type Drawn = {
  ok: boolean;
  reason?: string;
  files: { id: string; mark: string; box: string }[];
  drawn: { files: { path: string }[] };
  headUnreadable?: string;
  baseUnreadable?: string;
};

function drawnPaths(reply: Line): string[] {
  return (reply.ok as Drawn).drawn.files.map((file) => file.path).sort();
}

describe("recognizer serve: history operations", () => {
  it("view.drawn reads the scans of the base and the head commit", async () => {
    const { root, repository, first, second } = historyRepository();
    const reply = await root.call("view.drawn", {
      repository,
      base: first,
      head: second,
    });
    const found = reply.ok as Drawn;

    expect(found.ok).toBe(true);
    expect(found.files).toContainEqual(
      expect.objectContaining({
        id: "web/src/extra-module.ts",
        mark: "added",
      }),
    );
    expect(drawnPaths(reply)).toContain("web/src/extra-module.ts");
    expect(found.headUnreadable).toBeUndefined();
    expect(found.baseUnreadable).toBeUndefined();

    await root.close();
  });

  it("view.members scans only the modified files and returns both texts", async () => {
    const { root, repository, first, second } = historyRepository();
    const reply = await root.call("view.members", {
      repository,
      base: first,
      head: second,
    });
    const found = reply.ok as {
      ok: boolean;
      baseScans: { text: string }[];
      headScans: { text: string }[];
      files: { path: string; baseText: string; headText: string }[];
    };

    expect(found.ok).toBe(true);
    expect(found.files).toHaveLength(1);
    expect(found.files[0]?.path).toBe("web/src/orders.ts");
    expect(found.files[0]?.baseText).not.toContain("edited");
    expect(found.files[0]?.headText).toContain("edited");
    expect(JSON.stringify(found.headScans)).not.toContain("memory-store");

    await root.close();
  });

  it("view.members reads a renamed and edited file", async () => {
    const { root, repository } = historyRepository();
    const lines = Array.from(
      { length: 20 },
      (_, index) => `console.log("line ${index} edited");\n`,
    );

    root.io.files.writeFile(
      `${repository}/web/src/orders.ts`,
      `import { Customer, Order } from "@sample/api";\n${lines.join("")}console.log(Customer, Order);\n`,
    );

    const padded = root.repositories.commitAll(repository, "padded");

    root.io.files.remove(`${repository}/web/src/orders.ts`);
    root.io.files.writeFile(
      `${repository}/web/src/purchases.ts`,
      `import { Customer, Order } from "@sample/api";\n${lines.join("")}console.log(Customer, Order, "renamed");\n`,
    );

    const third = root.repositories.commitAll(repository, "third");
    const reply = await root.call("view.members", {
      repository,
      base: padded,
      head: third,
    });
    const found = reply.ok as {
      ok: boolean;
      files: {
        path: string;
        basePath: string;
        baseText: string | null;
        headText: string | null;
      }[];
    };

    expect(found.ok).toBe(true);
    expect(found.files).toEqual([
      {
        path: "web/src/purchases.ts",
        basePath: "web/src/orders.ts",
        baseText: expect.stringContaining("edited"),
        headText: expect.stringContaining("renamed"),
      },
    ]);

    await root.close();
  });

  it("view.members scans the modified files at the head commit with another branch checked out", async () => {
    const { root, repository, first, second } = historyRepository();

    root.repositories.checkout(repository, "other", first);

    const reply = await root.call("view.members", {
      repository,
      base: first,
      head: second,
    });
    const found = reply.ok as {
      ok: boolean;
      files: { headText: string }[];
    };

    expect(found.ok).toBe(true);
    expect(found.files[0]?.headText).toContain("edited");

    await root.close();
  });

  it("view.range, view.renames and view.author answer over the wire", async () => {
    const { root, repository, first, second } = historyRepository();
    const range = await root.call("view.range", {
      repository,
      base: first,
      head: second,
    });

    expect(range.ok).toEqual({
      baseCommit: first,
      headCommit: second,
      merged: false,
      changes: [
        { status: "A", path: "web/src/extra-module.ts" },
        { status: "M", path: "web/src/orders.ts" },
      ],
    });
    expect((await root.call("view.author", { repository })).ok).toBe("t");
    expect(
      (await root.call("view.renames", { repository, commit: first })).ok,
    ).toEqual([]);

    await root.close();
  });
  it("view.staleness reports a renamed pick, a missing pick and the changes since the view's commit", async () => {
    const { root, repository, first } = historyRepository();

    await scanned(root);

    const reply = await root.call("view.staleness", {
      repository,
      text: viewText(first, [
        "web/src/orders.ts",
        "web/src/gone-a.ts",
        "web/src/gone-b.ts",
      ]),
      renames: [{ from: "web/src/gone-a.ts", to: "web/src/extra-module.ts" }],
    });
    const report = reply.ok as {
      missing: { path: string; renamedTo: string | null }[];
      changed: unknown;
      unavailable: string | null;
      stale: boolean;
    };

    expect(report.unavailable).toBeNull();
    expect(report.changed).not.toBeNull();
    expect(
      report.missing.map(({ path, renamedTo }) => ({ path, renamedTo })),
    ).toEqual([
      { path: "web/src/gone-a.ts", renamedTo: "web/src/extra-module.ts" },
      { path: "web/src/gone-b.ts", renamedTo: null },
    ]);
    expect(report.stale).toBe(true);

    await root.close();
  });

  it("view.staleness says the view's commit could not be scanned and why", async () => {
    const { root, repository } = historyRepository();

    await scanned(root);

    const reply = await root.call("view.staleness", {
      repository,
      text: viewText("0000000", ["web/src/orders.ts"]),
      renames: [],
    });
    const report = reply.ok as {
      changed: unknown;
      newlyRelevant: unknown;
      unavailable: string;
      stale: boolean;
    };

    expect(report.changed).toBeNull();
    expect(report.newlyRelevant).toBeNull();
    expect(report.unavailable).toMatch(
      /^commit 0000000 could not be scanned: /,
    );
    expect(report.stale).toBe(true);

    await root.close();
  });

  it("view.staleness says a view at the scan's commit whose picks all resolve is not stale", async () => {
    const { root, repository, second } = historyRepository();

    await scanned(root);

    const reply = await root.call("view.staleness", {
      repository,
      text: viewText(second, ["web/src/orders.ts"]),
      renames: [],
    });
    const report = reply.ok as { missing: unknown[]; stale: boolean };

    expect(report.missing).toEqual([]);
    expect(report.stale).toBe(false);

    await root.close();
  });

  it("view.staleness refuses text that is not a view", async () => {
    const { root, repository } = historyRepository();
    const reply = await root.call("view.staleness", {
      repository,
      text: "{}",
      renames: [],
    });

    expect(reply.ok).toBeUndefined();
    expect(reply.error).toEqual(expect.any(String));

    await root.close();
  });

  it("view.drawn adds a file the head removed from the base scan and marks it removed", async () => {
    const { root, repository, second } = historyRepository();

    await scanned(root);
    root.io.files.remove(`${repository}/web/src/extra-module.ts`);

    const third = root.repositories.commitAll(repository, "third");
    const reply = await root.call("view.drawn", {
      repository,
      base: second,
      head: third,
    });
    const found = reply.ok as Drawn;

    expect(found.ok).toBe(true);
    expect(found.files).toContainEqual(
      expect.objectContaining({
        id: "web/src/extra-module.ts",
        mark: "removed",
        box: "base",
      }),
    );
    expect(drawnPaths(reply)).toContain("web/src/extra-module.ts");
    expect(found.headUnreadable).toBeUndefined();
    expect(found.baseUnreadable).toBeUndefined();

    await root.close();
  });

  it("view.drawn draws the present scan as the head when the head is the scan's commit", async () => {
    const { root, repository, first, second } = historyRepository();

    root.io.files.writeFile(
      `${repository}/web/src/uncommitted.ts`,
      "export const uncommitted = 1;\n",
    );
    await scanned(root);

    const reply = await root.call("view.drawn", {
      repository,
      base: first,
      head: second,
    });
    const found = reply.ok as Drawn;

    expect(found.ok).toBe(true);
    expect(drawnPaths(reply)).toContain("web/src/uncommitted.ts");
    expect(found.headUnreadable).toBeUndefined();

    await root.close();
  });

  it("view.drawn says why the base could not be read and draws the head alone", async () => {
    const scanner = typescriptScanner({ fromTree: true });
    const { root, repository, first } = historyRepository({
      programs: {
        "recognizer-scan-typescript": (call) => {
          const tree = call.args[1] ?? "";

          if (
            call.args[0] === "run" &&
            !call.files.exists(`${tree}/web/src/extra-module.ts`)
          ) {
            return {
              started: true,
              status: 1,
              stdout: "",
              stderr: "the base would not scan\n",
            };
          }

          return scanner(call);
        },
      },
    });

    root.io.files.remove(`${repository}/web/src/orders.ts`);

    const third = root.repositories.commitAll(repository, "third");

    await scanned(root);

    const reply = await root.call("view.drawn", {
      repository,
      base: first,
      head: third,
    });
    const found = reply.ok as Drawn;
    const head = await root.call("structure.read", { repository });
    const headPaths = (
      head.ok as { scans: { repository: { files: { path: string }[] } }[] }
    ).scans
      .flatMap((scan) => scan.repository.files.map((file) => file.path))
      .sort();

    expect(found.ok).toBe(true);
    expect(found.baseUnreadable).toContain("the base would not scan");
    expect(found.headUnreadable).toBeUndefined();
    expect(drawnPaths(reply)).toEqual(headPaths);
    expect(drawnPaths(reply)).not.toContain("web/src/orders.ts");

    await root.close();
  });

  it("view.drawn answers why when the change names a ref git does not know", async () => {
    const { root, repository, first } = historyRepository();
    const reply = await root.call("view.drawn", {
      repository,
      base: first,
      head: "no-such-branch",
    });

    expect(reply.ok).toEqual({
      ok: false,
      reason: expect.stringMatching(/.+/),
    });

    await root.close();
  });
});
