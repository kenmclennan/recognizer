import { Repository, RepositoryWire } from "@recognizer/core";
import { describe, expect, it } from "vitest";
import { createViewsSource } from "../../src/views-source";
import { repositoryOfDocuments } from "../scan-documents";

describe("the views source", () => {
  it("routes_each_call_through_core_call", async () => {
    const calls: { command: string; args: Record<string, unknown> }[] = [];
    const replies: Record<string, unknown> = {
      "view.range": null,
      "view.renames": [{ from: "a", to: "b" }],
      "view.author": "Ada",
      "view.staleness": {
        missing: [],
        changed: null,
        newlyRelevant: null,
        unavailable: "no",
      },
      "view.members": { ok: false, reason: "no" },
    };
    const source = createViewsSource((async (
      command: string,
      args: Record<string, unknown> = {},
    ) => {
      calls.push({ command, args });

      return { ok: replies[(args.op as string) ?? ""] };
    }) as never);

    expect(await source.changeRange("main", "topic")).toBeNull();
    expect(await source.renamesSince("abcdef1")).toEqual([
      { from: "a", to: "b" },
    ]);
    expect(await source.author()).toBe("Ada");
    expect(await source.staleness("<text>", [])).toEqual({
      missing: [],
      changed: null,
      newlyRelevant: null,
      unavailable: "no",
    });
    expect(await source.rangeMembers("main", "topic")).toEqual({
      ok: false,
      reason: "no",
    });

    expect(calls.map((call) => call.command)).toEqual(
      Array(5).fill("core_call"),
    );
    expect(calls.map((call) => call.args)).toEqual([
      { op: "view.range", args: { base: "main", head: "topic" } },
      { op: "view.renames", args: { commit: "abcdef1" } },
      { op: "view.author", args: {} },
      { op: "view.staleness", args: { text: "<text>", renames: [] } },
      { op: "view.members", args: { base: "main", head: "topic" } },
    ]);
  });

  it("routes_view_files_through_core_call", async () => {
    const calls: { command: string; args: Record<string, unknown> }[] = [];
    const replies: Record<string, unknown> = {
      "view.list": { views: [{ name: "a", text: "t" }], refused: ["x: no"] },
      "view.save": { text: "saved\n" },
      "view.rename": null,
      "view.remove": null,
    };
    const source = createViewsSource((async (
      command: string,
      args: Record<string, unknown> = {},
    ) => {
      calls.push({ command, args });

      return { ok: replies[(args.op as string) ?? ""] };
    }) as never);
    const view = {
      schema_version: 4,
      description: "d",
      commit: null,
      steps: [],
    } as never;

    expect(await source.list()).toEqual(replies["view.list"]);
    expect(await source.save("a", view)).toBe("saved\n");
    await source.rename("a", "b");
    await source.remove("b");

    expect(calls).toEqual([
      { command: "core_call", args: { op: "view.list", args: {} } },
      {
        command: "core_call",
        args: { op: "view.save", args: { name: "a", view } },
      },
      {
        command: "core_call",
        args: { op: "view.rename", args: { from: "a", to: "b" } },
      },
      {
        command: "core_call",
        args: { op: "view.remove", args: { name: "b" } },
      },
    ]);

    const refusing = createViewsSource((async () => ({ error: "x" })) as never);

    await expect(refusing.list()).rejects.toThrow("x");
    await expect(refusing.save("a", view)).rejects.toThrow("x");
    await expect(refusing.rename("a", "b")).rejects.toThrow("x");
    await expect(refusing.remove("a")).rejects.toThrow("x");
  });

  it("saves a change view without its kind, which the file never holds", async () => {
    const calls: Record<string, unknown>[] = [];
    const source = createViewsSource((async (
      _command: string,
      args: Record<string, unknown> = {},
    ) => {
      calls.push(args);

      return { ok: { text: "saved\n" } };
    }) as never);

    await source.save("a", {
      schema_version: 4,
      description: "d",
      commit: null,
      steps: [],
      change: {
        base: "b",
        head: "h",
        name: "branch h",
        kind: { kind: "branch", name: "h" },
      },
    });

    const sent = calls[0] as { args: { view: { change?: object } } };

    expect(sent.args.view.change).toEqual({
      base: "b",
      head: "h",
      name: "branch h",
    });
  });

  it("maps a members reply to the port's snake-case file fields", async () => {
    const source = createViewsSource((async () => ({
      ok: {
        ok: true,
        baseScans: [],
        headScans: [],
        files: [
          { path: "a.ts", basePath: "b.ts", baseText: "old", headText: null },
        ],
        marks: [["a.ts", [["f", "modified"]]]],
      },
    })) as never);
    const found = await source.rangeMembers("main", "topic");

    expect(found.ok && found.value.files).toEqual([
      { path: "a.ts", base_path: "b.ts", base_text: "old", head_text: null },
    ]);
    expect(found.ok && found.value.marks).toEqual(
      new Map([["a.ts", new Map([["f", "modified"]])]]),
    );
  });

  it("asks core for the drawn change of a range and the classification of an opened change", async () => {
    const calls: Record<string, unknown>[] = [];
    const source = createViewsSource((async (
      _command: string,
      args: Record<string, unknown> = {},
    ) => {
      calls.push(args);

      return {
        ok:
          args.op === "view.drawn"
            ? {
                ok: true,
                files: [],
                unmatched: 2,
                drawn: RepositoryWire.of(Repository.empty),
              }
            : {
                added: ["a.ts"],
                modified: [],
                renamed: [],
                removed: [],
                elsewhere: [],
              },
      };
    }) as never);

    expect(await source.drawn("main", "topic")).toEqual({
      ok: true,
      value: { files: [], unmatched: 2, drawn: Repository.empty },
    });
    expect(
      (await source.classificationOf([], [{ status: "A", path: "a.ts" }]))
        .added,
    ).toEqual(["a.ts"]);
    expect(calls).toEqual([
      { op: "view.drawn", args: { base: "main", head: "topic" } },
      {
        op: "view.classify",
        args: { marked: [], changes: [{ status: "A", path: "a.ts" }] },
      },
    ]);
  });

  it("builds the drawn repository from the wire form the reply carries", async () => {
    const document = {
      schema_version: 7,
      scanner: { name: "recognizer-scan-typescript", version: "0" },
      commit: null,
      modified: null,
      files: [],
      selection: {
        extensions: [".ts"],
        skip_directory_names: [],
        skip_directory_prefixes: [],
        skip_directory_suffixes: [],
        skip_directories_containing: [],
        skip_file_globs: [],
      },
      modules: [
        { id: "a.ts", language: "typescript", kind: "module", members: [] },
      ],
      edges: [],
      foreign: [],
    };
    const repository = repositoryOfDocuments([
      { language: "typescript", document },
    ]);
    const source = createViewsSource((async () => ({
      ok: {
        ok: true,
        files: [],
        unmatched: 0,
        drawn: RepositoryWire.of(repository),
      },
    })) as never);
    const reply = await source.drawn("main", "topic");

    expect(reply.ok && reply.value.drawn.files[0].language).toBe("typescript");
    expect(reply.ok && reply.value.drawn).toEqual(repository);
  });
});
