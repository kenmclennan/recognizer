import { describe, expect, it } from "vitest";
import { changeAnswers, changeWorld } from "../look-change-answers";

const none = () => undefined;

const answers = (given: Parameters<typeof changeWorld>[0]) => {
  const world = changeWorld(given);

  return { world, ask: changeAnswers(world, none) };
};

const renames = (ask: ReturnType<typeof changeAnswers>) =>
  ask("core_call", { op: "view.renames", args: { commit: "old1234" } });

describe("the shared views answers", () => {
  it("answers view.renames with the seeded pairs and an empty list when unseeded", () => {
    const pairs = [{ from: "lib/deleted.py", to: "lib/e.py" }];

    expect(renames(answers({ renames: pairs }).ask)).toEqual({ ok: pairs });
    expect(renames(answers({}).ask)).toEqual({ ok: [] });
  });

  it("moves a file on rename_view and records the pair", () => {
    const { world, ask } = answers({ files: new Map([["x", "text"]]) });

    expect(ask("rename_view", { from: "x", to: "y" })).toBeNull();
    expect([...world.files]).toEqual([["y", "text"]]);
    expect(world.renamed).toEqual([{ from: "x", to: "y" }]);
  });

  it("refuses rename_view for a missing source, leaving the files untouched", () => {
    const { world, ask } = answers({ files: new Map([["x", "text"]]) });

    expect(() => ask("rename_view", { from: "nope", to: "y" })).toThrow(
      "there is no view named nope",
    );
    expect([...world.files]).toEqual([["x", "text"]]);
    expect(world.renamed).toEqual([]);
  });

  it("refuses rename_view onto a taken name, leaving the files untouched", () => {
    const { world, ask } = answers({
      files: new Map([
        ["x", "one"],
        ["y", "two"],
      ]),
    });

    expect(() => ask("rename_view", { from: "x", to: "y" })).toThrow(
      "y already exists",
    );
    expect([...world.files]).toEqual([
      ["x", "one"],
      ["y", "two"],
    ]);
    expect(world.renamed).toEqual([]);
  });

  it("throws the writeError from write_view and leaves the files as they were, and writes without it", () => {
    const failing = answers({
      files: new Map([["x", "text"]]),
      writeError: "disk full",
    });

    expect(() => failing.ask("write_view", { name: "z", text: "new" })).toThrow(
      "disk full",
    );
    expect([...failing.world.files]).toEqual([["x", "text"]]);

    const working = answers({ files: new Map([["x", "text"]]) });

    working.ask("write_view", { name: "z", text: "new" });
    expect(working.world.files.get("z")).toBe("new");
  });

  it("throws the listError from list_views, and otherwise lists the files with the refused names as given", () => {
    expect(() =>
      answers({ listError: "no folder" }).ask("list_views", {}),
    ).toThrow("no folder");

    const { ask } = answers({
      files: new Map([
        ["a", "one"],
        ["b", "two"],
      ]),
      refused: ["views/x.json: unreadable"],
    });

    expect(ask("list_views", {})).toEqual({
      views: [
        { name: "a", text: "one" },
        { name: "b", text: "two" },
      ],
      refused: ["views/x.json: unreadable"],
    });
  });
});
