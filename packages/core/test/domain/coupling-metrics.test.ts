import { describe, expect, it } from "vitest";
import {
  CouplingMetrics,
  MeasuredFiles,
  type Overlay,
  type Repository,
  type StoredOverlay,
} from "../../src/index.js";
import { repositoryWith } from "../fakes/dependency-of.js";

function repository(): Repository {
  return repositoryWith(["a/x.py", "a/y.py", "b/z.py"], []);
}

function overlayOf(
  name: string,
  values: Overlay["values"],
  granularities: Record<string, "module" | "folder"> = {},
  over: Partial<Overlay> = {},
): StoredOverlay {
  return {
    name,
    status: "read",
    overlay: {
      overlay_version: 2,
      commit: "c0ffee",
      modified: false,
      producer: { name, version: "1" },
      metrics: Object.keys(values).map((metric) => ({
        name: metric,
        type: "count" as const,
        granularity: granularities[metric] ?? "module",
        bad: "high" as const,
      })),
      values,
      inputs: new MeasuredFiles(repository(), null).inputs(),
      ...over,
    },
  };
}

const fresh = (overlay: Overlay): boolean =>
  overlay.inputs !== undefined &&
  Object.entries(overlay.inputs).every(
    ([path, hash]) => repository().scannedHashes().get(path) === hash,
  );

function rowsFrom(stored: StoredOverlay[], said: string[] = []) {
  return new CouplingMetrics(stored, repository(), fresh, (line) =>
    said.push(line),
  ).coupling();
}

describe("couplingRowsOf", () => {
  it("builds the module and folder rows from a fresh overlay", () => {
    const { modules, folders } = rowsFrom([
      overlayOf(
        "one",
        {
          afferent: { "a/x.py": 1, "a/y.py": 0 },
          efferent: { "a/x.py": 2, "a/y.py": 1 },
          instability: { "a/y.py": 1 },
          folder_modules: { a: 2, b: 1 },
        },
        { folder_modules: "folder" },
      ),
    ]);

    expect(modules).toEqual([
      {
        id: "a/x.py",
        kind: "module",
        afferent: 1,
        efferent: 2,
        instability: null,
      },
      {
        id: "a/y.py",
        kind: "module",
        afferent: 0,
        efferent: 1,
        instability: 1,
      },
    ]);
    expect(Object.keys(modules?.[0] ?? {})).toEqual([
      "id",
      "kind",
      "afferent",
      "efferent",
      "instability",
    ]);
    expect(folders).toEqual([
      { id: "a", folder_modules: 2 },
      { id: "b", folder_modules: 1 },
    ]);
  });

  it("a stale, missing or non-declaring overlay gives null, not an empty list", () => {
    const stale = overlayOf(
      "one",
      { afferent: { "a/x.py": 1 } },
      {},
      { inputs: { "a/x.py": "changed" } },
    );
    const onlyModules = overlayOf("two", { afferent: { "a/x.py": 1 } });

    expect(rowsFrom([stale])).toEqual({ modules: null, folders: null });
    expect(rowsFrom([])).toEqual({ modules: null, folders: null });
    expect(rowsFrom([onlyModules]).folders).toBeNull();
    expect(rowsFrom([onlyModules]).modules).not.toBeNull();
  });

  it("rows carry whatever names the overlay declares", () => {
    const { modules } = rowsFrom([
      overlayOf("one", {
        alpha_x: { "a/x.py": 3 },
        beta_y: { "a/x.py": 4 },
      }),
    ]);

    expect(modules).toEqual([
      { id: "a/x.py", kind: "module", alpha_x: 3, beta_y: 4 },
    ]);
    expect(Object.keys(modules?.[0] ?? {})).toEqual([
      "id",
      "kind",
      "alpha_x",
      "beta_y",
    ]);
  });

  it("two fresh overlays merge by declaration", () => {
    const { modules } = rowsFrom([
      overlayOf("one", { alpha_x: { "a/x.py": 1 }, shared: { "a/x.py": 10 } }),
      overlayOf("two", { beta_y: { "a/x.py": 2 }, shared: { "a/x.py": 20 } }),
      overlayOf(
        "three",
        { gamma_z: { "a/x.py": 9 } },
        {},
        { inputs: { "a/x.py": "changed" } },
      ),
    ]);

    expect(modules).toEqual([
      { id: "a/x.py", kind: "module", alpha_x: 1, shared: 10, beta_y: 2 },
    ]);
  });

  it("a metric named id or kind is dropped", () => {
    const said: string[] = [];
    const { modules } = rowsFrom(
      [overlayOf("one", { id: { "a/x.py": 5 }, kind: { "a/x.py": 6 } })],
      said,
    );

    expect(modules).toBeNull();
    expect(said.join("")).toContain("id is reserved");
    expect(said.join("")).toContain("kind is reserved");
  });
});
