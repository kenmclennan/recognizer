import { File } from "@recognizer/core";
import { describe, expect, it } from "vitest";
import { filesOf } from "../../src/tree-model";
import { expectedModuleIds } from "../fixtures";
import { treeOf } from "../tree-of";

describe("buildTree", () => {
  it("holds every python fixture module as a file", () => {
    const ids = expectedModuleIds("python");

    expect(ids).toHaveLength(15);
    expect(filesOf(treeOf(ids))).toHaveLength(15);
  });

  it("holds every typescript fixture module as a file", () => {
    const ids = expectedModuleIds("typescript");

    expect(ids).toHaveLength(15);
    expect(filesOf(treeOf(ids))).toHaveLength(15);
  });

  it("sorts folders before files, each by code unit", () => {
    const root = treeOf(["b.py", "Z/x.py", "a/y.py", "a.py", "a/b/z.py"]);

    expect(root.children.map((child) => `${child.kind}:${child.name}`)).toEqual(
      ["folder:Z", "folder:a", "file:a.py", "file:b.py"],
    );

    const a = root.children[1];

    expect(
      a?.kind === "folder" && a.children.map((child) => child.name),
    ).toEqual(["b", "y.py"]);
  });

  it("compacts a chain of single-child folders into one row", () => {
    const root = treeOf(["a/b/c/d.py"]);
    const folder = root.children[0];

    expect(root.children).toHaveLength(1);
    expect(folder?.kind === "folder" && folder.name).toBe("a/b/c");
    expect(folder?.kind === "folder" && folder.path).toBe("a/b/c");
  });

  it("treats a module directly at the root as a root-level file", () => {
    const root = treeOf(["setup.py", "pkg/a.py"]);

    expect(root.children.map((child) => child.path)).toEqual([
      "pkg",
      "setup.py",
    ]);
  });
});

describe("File.nameOf", () => {
  it("keeps the file extension and drops the folders", () => {
    expect(File.nameOf("a/b/x.py")).toBe("x.py");
    expect(File.nameOf("top.ts")).toBe("top.ts");
  });

  it("is the name a tree file row shows", () => {
    const tree = treeOf(["a/b/x.py"]);

    expect(filesOf(tree).map((file) => file.name)).toEqual([
      File.nameOf("a/b/x.py"),
    ]);
  });
});
