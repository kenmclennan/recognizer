import { Repository } from "@recognizer/core";
import { describe, expect, it } from "vitest";
import { changeAnswers, changeWorld } from "../look-change-answers";

const none = () => undefined;

const savedText = () => ({ ok: { text: "saved\n" } });

const answers = (given: Parameters<typeof changeWorld>[0]) => {
  const world = changeWorld(given);

  const answer = changeAnswers(world, (command, args) =>
    command === "core_call" && args.op === "view.save" ? savedText() : none(),
  );

  return {
    world,
    ask: (op: string, args: Record<string, unknown>) =>
      answer("core_call", { op, args }),
  };
};

const renames = (ask: ReturnType<typeof answers>["ask"]) =>
  ask("view.renames", { commit: "old1234" });

describe("the shared views answers", () => {
  it("answers view.renames with the seeded pairs and an empty list when unseeded", () => {
    const pairs = [{ from: "lib/deleted.py", to: "lib/e.py" }];

    expect(renames(answers({ renames: pairs }).ask)).toEqual({ ok: pairs });
    expect(renames(answers({}).ask)).toEqual({ ok: [] });
  });

  it("moves a file on view.rename and records the pair", () => {
    const { world, ask } = answers({ files: new Map([["x", "text"]]) });

    expect(ask("view.rename", { from: "x", to: "y" })).toEqual({ ok: null });
    expect([...world.files]).toEqual([["y", "text"]]);
    expect(world.renamed).toEqual([{ from: "x", to: "y" }]);
  });

  it("refuses view.rename for a missing source, leaving the files untouched", () => {
    const { world, ask } = answers({ files: new Map([["x", "text"]]) });

    expect(ask("view.rename", { from: "nope", to: "y" })).toEqual({
      error: "no such view: nope",
    });
    expect([...world.files]).toEqual([["x", "text"]]);
    expect(world.renamed).toEqual([]);
  });

  it("refuses view.rename onto a taken name, leaving the files untouched", () => {
    const { world, ask } = answers({
      files: new Map([
        ["x", "one"],
        ["y", "two"],
      ]),
    });

    expect(ask("view.rename", { from: "x", to: "y" })).toEqual({
      error: "view already exists: y",
    });
    expect([...world.files]).toEqual([
      ["x", "one"],
      ["y", "two"],
    ]);
    expect(world.renamed).toEqual([]);
  });

  it("throws the writeError from view.save and leaves the files as they were, and saves without it", () => {
    const failing = answers({
      files: new Map([["x", "text"]]),
      writeError: "disk full",
    });

    expect(failing.ask("view.save", { name: "z", view: {} })).toEqual({
      error: "disk full",
    });
    expect([...failing.world.files]).toEqual([["x", "text"]]);

    const working = answers({ files: new Map([["x", "text"]]) });

    expect(working.ask("view.save", { name: "z", view: {} })).toEqual(
      savedText(),
    );
    expect(working.world.files.get("z")).toBe("saved\n");
  });

  it("throws the listError from view.list, and otherwise lists the files with the refused names as given", () => {
    expect(answers({ listError: "no folder" }).ask("view.list", {})).toEqual({
      error: "no folder",
    });

    const { ask } = answers({
      files: new Map([
        ["a", "one"],
        ["b", "two"],
      ]),
      refused: ["views/x.json: unreadable"],
    });

    expect(ask("view.list", {})).toEqual({
      ok: {
        views: [
          { name: "a", text: "one" },
          { name: "b", text: "two" },
        ],
        refused: ["views/x.json: unreadable"],
      },
    });
  });

  it("answers view.staleness with a commit that could not be scanned when its documents are unseeded", () => {
    const { ask } = answers({ present: Repository.empty });
    const text = JSON.stringify({
      schema_version: 4,
      description: "d",
      commit: "old1234",
      steps: [{ kind: "pick", module: "lib/a.py" }],
    });

    expect(ask("view.staleness", { text, renames: [] })).toEqual({
      ok: {
        missing: [{ step: 1, kind: "pick", path: "lib/a.py", renamedTo: null }],
        changed: null,
        newlyRelevant: null,
        unavailable: "commit old1234 could not be scanned",
        stale: true,
      },
    });
  });

  it("answers view.drawn with why the change could not be read for an unseeded range", () => {
    const { ask } = answers({ present: Repository.empty });

    expect(ask("view.drawn", { base: "main", head: "topic" })).toEqual({
      ok: { ok: false, reason: "the change could not be read" },
    });
  });
});
