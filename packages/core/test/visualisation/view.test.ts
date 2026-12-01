import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { View, type ViewStep } from "../../src/index.js";
import { repositoryWith, viewOf } from "./world.js";

describe("View.onView", () => {
  const resolved = (modules: string[], planned: string[] = []) => ({
    modules,
    planned,
    ghosts: [],
    folded: [],
    focus: null,
    unresolved: [],
  });
  const view = resolved(["shop/order/x.py", "main.py"], ["shop/new.py"]);

  it("is on for a listed file and a planned-only file", () => {
    expect(View.onView(view, "main.py")).toBe(true);
    expect(View.onView(view, "shop/new.py")).toBe(true);
  });

  it("is off for an absent file", () => {
    expect(view.modules.length).toBeGreaterThan(0);
    expect(View.onView(view, "other.py")).toBe(false);
  });

  it("is on for a folder with a file under it, with or without the trailing slash", () => {
    expect(View.onView(view, "shop/order/")).toBe(true);
    expect(View.onView(view, "shop//")).toBe(true);
    expect(View.onView(view, "shop/")).toBe(true);
  });

  it("is off for an empty folder and for a prefix sibling", () => {
    const only = resolved(["shop/order/x.py"]);

    expect(only.modules.length).toBeGreaterThan(0);
    expect(View.onView(only, "empty/")).toBe(false);
    expect(View.onView(only, "shop/ord/")).toBe(false);
  });

  it("is on for a folder equal to a listed module name", () => {
    expect(View.onView(resolved(["shop"]), "shop/")).toBe(true);
  });
});

describe("View", () => {
  it("sameContent ignores the key order of steps and notes", () => {
    const a = View.of({
      schema_version: 4,
      description: "d",
      commit: null,
      notes: [{ module: "a.py", text: "t", by: "x" }],
      steps: [{ kind: "pick", module: "a.py" }],
    });
    const b = View.of({
      schema_version: 4,
      commit: null,
      description: "d",
      steps: [{ module: "a.py", kind: "pick" }],
      notes: [{ by: "x", text: "t", module: "a.py" }],
    });

    expect(a.sameContent(b)).toBe(true);
  });

  it("sameContent tells one changed note text from a reorder", () => {
    const notes = (text: string) => [
      { module: "a.py", text, by: "x" },
      { module: "b.py", text: "u", by: "x" },
    ];

    expect(
      viewOf([], { notes: notes("t") }).sameContent(
        viewOf([], { notes: notes("t") }),
      ),
    ).toBe(true);
    expect(
      viewOf([], { notes: notes("t") }).sameContent(
        viewOf([], { notes: notes("changed") }),
      ),
    ).toBe(false);
    expect(
      viewOf([], { notes: notes("t") }).sameContent(
        viewOf([], { notes: [...notes("t")].reverse() }),
      ),
    ).toBe(false);
  });

  it("resolve reports exactly the missing pick among a resolved pick and an empty fold", () => {
    const view = viewOf([
      { kind: "pick", module: "a.py" },
      { kind: "pick", module: "gone.py" },
      { kind: "fold", folder: "empty" },
    ]);
    const resolved = view.resolve(repositoryWith(["a.py"]));

    expect(resolved.modules).toEqual(["a.py"]);
    expect(resolved.unresolved).toEqual([
      { step: 2, kind: "pick", path: "gone.py", what: "module" },
      { step: 3, kind: "fold", path: "empty", what: "folder" },
    ]);
  });

  it("with returns a new view and leaves the original unchanged", () => {
    const original = viewOf([{ kind: "pick", module: "a.py" }]);
    const changed = original.with({ description: "other" });

    expect(changed).not.toBe(original);
    expect(changed.description).toBe("other");
    expect(original.description).toBe("d");
  });

  it("with drops a field set to undefined", () => {
    const original = viewOf([], { title: "t" });

    expect("title" in original.with({ title: undefined })).toBe(false);
  });

  describe("change kind", () => {
    const withChange = (change: {
      base: string;
      head: string;
      name?: string;
      kind?: { kind: "other" };
    }) =>
      View.of({
        schema_version: 4,
        description: "",
        commit: null,
        steps: [],
        change,
      });

    it("fills the kind from a recognisable name", () => {
      expect(
        withChange({ base: "b", head: "h", name: "pull request #1026" }).change
          ?.kind,
      ).toEqual({ kind: "pr", number: 1026 });
    });

    it("keeps a kind it is given", () => {
      expect(
        withChange({
          base: "b",
          head: "h",
          name: "pull request #1026",
          kind: { kind: "other" },
        }).change?.kind,
      ).toEqual({ kind: "other" });
    });

    it("gives a recognisable and an odd name each a kind, with no error", () => {
      const kinds = [
        withChange({ base: "b", head: "h", name: "commit abc" }),
        withChange({ base: "b", head: "h", name: "odd name" }),
      ].map((view) => view.change?.kind);

      expect(kinds).toEqual([{ kind: "commit", sha: "h" }, { kind: "other" }]);
    });

    it("document omits kind", () => {
      for (const view of [
        withChange({ base: "b", head: "h", name: "pull request #1026" }),
        withChange({
          base: "b",
          head: "h",
          name: "x",
          kind: { kind: "other" },
        }),
      ]) {
        const change = view.document().change;

        expect(change).toBeDefined();
        expect(Object.keys(change ?? {}).sort()).toEqual([
          "base",
          "head",
          "name",
        ]);
      }
    });

    it("classifies the committed example files", () => {
      const root = join(
        dirname(fileURLToPath(import.meta.url)),
        "..",
        "..",
        "..",
        "..",
        "schema",
        "view-examples",
        "valid",
      );
      const read = (file: string) =>
        View.of(JSON.parse(readFileSync(join(root, file), "utf8")));

      expect(read("version-4-change-named.json").change?.kind).toEqual({
        kind: "branch",
        name: "feature/discounts",
      });
      expect(read("version-4-change.json").change?.kind).toEqual({
        kind: "other",
      });
    });
  });
});

describe("View.matchesScan", () => {
  it("is true when the view's commit is the scan's", () => {
    const scan = repositoryWith(["a.py"], [], { commit: "abc" });

    expect(viewOf([], { commit: "abc" }).matchesScan(scan)).toBe(true);
  });

  it("is false when the view has no commit, even if the scan has none", () => {
    expect(
      viewOf([]).matchesScan(repositoryWith(["a.py"], [], { commit: null })),
    ).toBe(false);
  });

  it("is false when the commits differ", () => {
    const scan = repositoryWith(["a.py"], [], { commit: "abc" });

    expect(viewOf([], { commit: "def" }).matchesScan(scan)).toBe(false);
  });
});

describe("View.refreshed", () => {
  const pick = (module: string) => ({ kind: "pick" as const, module });
  const viewWith = (steps: ViewStep[]) =>
    View.of({
      schema_version: 4,
      description: "d",
      commit: "old",
      steps,
    });
  const openOf = (...open: string[]) => {
    const set = new Set(open);

    return (module: string) => set.has(module);
  };
  const nothingNew = { newlyRelevant: [] };

  it("drops a missing step", () => {
    const next = viewWith([pick("a"), pick("b")]).refreshed(
      {
        missing: [{ step: 2, kind: "pick", renamedTo: null }],
        ...nothingNew,
      },
      openOf(),
      "new",
    );

    expect(next.steps).toEqual([pick("a")]);
    expect(next.commit).toBe("new");
  });

  it("replaces a missing pick with its open renamed module and drops one whose target is closed", () => {
    const view = viewWith([pick("a"), pick("b"), pick("e")]);
    const missing = [
      { step: 1, kind: "pick" as const, renamedTo: "c" },
      { step: 2, kind: "pick" as const, renamedTo: "d" },
    ];

    expect(
      view.refreshed({ missing, ...nothingNew }, openOf("c"), "new").steps,
    ).toEqual([pick("c"), pick("e")]);
    expect(
      view.refreshed({ missing, ...nothingNew }, openOf(), "new").steps,
    ).toEqual([pick("e")]);
  });

  it("keeps picks unique when the rename target is already picked", () => {
    const next = viewWith([pick("a"), pick("c")]).refreshed(
      {
        missing: [{ step: 1, kind: "pick", renamedTo: "c" }],
        ...nothingNew,
      },
      openOf("c"),
      "new",
    );

    expect(next.steps).toEqual([pick("c")]);
  });

  it("drops a missing fold step even when it names a rename", () => {
    const next = viewWith([
      { kind: "fold", folder: "f/" },
      pick("b"),
    ]).refreshed(
      {
        missing: [{ step: 1, kind: "fold", renamedTo: "g/" }],
        ...nothingNew,
      },
      openOf("g/"),
      "new",
    );

    expect(next.steps).toEqual([pick("b")]);
  });

  it("appends open newly relevant modules in order, skipping closed and already picked ones", () => {
    const view = viewWith([pick("a")]);

    expect(
      view.refreshed(
        { missing: [], newlyRelevant: ["x", "closed", "a", "y"] },
        openOf("x", "a", "y"),
        "new",
      ).steps,
    ).toEqual([pick("a"), pick("x"), pick("y")]);
    expect(
      view.refreshed({ missing: [], newlyRelevant: null }, openOf("x"), "new")
        .steps,
    ).toEqual([pick("a")]);
  });

  it("does not re-append a dropped pick's module from newly relevant", () => {
    const next = viewWith([pick("a"), pick("b")]).refreshed(
      {
        missing: [{ step: 2, kind: "pick", renamedTo: null }],
        newlyRelevant: ["b"],
      },
      openOf("b"),
      "new",
    );

    expect(next.steps).toEqual([pick("a")]);
  });

  it("only moves the commit when nothing is missing, and replaces a rename on the last step in place", () => {
    const view = viewWith([pick("a"), pick("b")]);

    expect(
      view.refreshed({ missing: [], newlyRelevant: [] }, openOf(), "new"),
    ).toMatchObject({ steps: [pick("a"), pick("b")], commit: "new" });
    expect(
      view.refreshed(
        {
          missing: [{ step: 2, kind: "pick", renamedTo: "z" }],
          newlyRelevant: [],
        },
        openOf("z"),
        "new",
      ).steps,
    ).toEqual([pick("a"), pick("z")]);
  });

  it("leaves the receiver unchanged", () => {
    const view = viewWith([pick("a"), pick("b")]);

    view.refreshed(
      {
        missing: [{ step: 1, kind: "pick", renamedTo: null }],
        newlyRelevant: ["q"],
      },
      openOf("q"),
      "new",
    );

    expect(view.steps).toEqual([pick("a"), pick("b")]);
    expect(view.commit).toBe("old");
  });
});
