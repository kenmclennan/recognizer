import { readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { makeTempDir } from "../../../tools/scripts/temp-dirs.mjs";
import { run } from "../src/cli.js";
import { capture } from "./helpers.js";

type Edge = [string, string];

function scanOf(edges: Edge[]) {
  return {
    schema_version: 7,
    scanner: { name: "t", version: "0" },
    commit: null,
    modified: false,
    files: [],
    selection: {
      extensions: [],
      skip_directory_names: [],
      skip_directory_prefixes: [],
      skip_directory_suffixes: [],
      skip_directories_containing: [],
      skip_file_globs: [],
    },
    modules: [],
    edges: edges.map(([from, to], index) => ({
      from,
      to,
      kind: "depends",
      line: index + 1,
    })),
    foreign: [],
  };
}

async function execute(args: string[]) {
  const captured = capture();
  const code = await run(args, captured.io);

  return { code, out: captured.out(), err: captured.err() };
}

function writeScan(dir: string, edges: Edge[]) {
  const path = join(dir, "scan.json");
  writeFileSync(path, JSON.stringify(scanOf(edges)));

  return path;
}

describe("policy-free mode", () => {
  it.each(["--baseline", "--update-baseline", "--init-baseline"])(
    "refuses %s without a policy and writes nothing",
    async (flag) => {
      const dir = makeTempDir("recognizer-warn-");
      const scan = writeScan(dir, [["a", "b"]]);
      const before = readdirSync(dir);
      const extra =
        flag === "--baseline" ? [flag, join(dir, "b.json")] : [flag];
      const { code } = await execute(["check", "--scan", scan, ...extra]);

      expect(code).toBe(2);
      expect(readdirSync(dir)).toEqual(before);
    },
  );
});
