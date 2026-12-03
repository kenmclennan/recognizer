import { chmodSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { RepositoryRoot } from "@recognizer/core";
import { describe, expect, it } from "vitest";
import { makeTempDir } from "../../../tools/scripts/temp-dirs.mjs";
import { ForgeAdapter } from "../src/adapters/git/forge-adapter.js";
import { type Io, nodeIo } from "../src/cli.js";

function ioWithPath(path: string): Io {
  const base = nodeIo();

  return {
    ...base,
    runAsync: (command, args, options) =>
      base.runAsync(command, args, { ...options, env: { PATH: path } }),
  };
}

function stub(body: string): string {
  const bin = makeTempDir("recognizer-forge-bin-");
  const file = join(bin, "gh");

  writeFileSync(file, `#!/bin/sh\n${body}\n`);
  chmodSync(file, 0o755);

  return bin;
}

describe("ForgeAdapter", () => {
  it("runs the program named gh from a directory it is given and reports its output", async () => {
    const bin = stub('printf \'{"cwd":"%s"}\' "$(pwd)"\necho "$1" >&2\nexit 0');
    const cwd = makeTempDir("recognizer-forge-cwd-");
    const result = await new ForgeAdapter(ioWithPath(bin)).run(
      RepositoryRoot.of(cwd),
      ["pr", "list"],
      10_000,
    );
    const document = result.document as { cwd: string };

    expect(result.started).toBe(true);
    expect(result.status).toBe(0);
    expect(document.cwd.endsWith(cwd.split("/").pop() as string)).toBe(true);
    expect(result.stderr.trim()).toBe("pr");
  });

  it("reports no document when gh fails, and a parse failure when it prints text that is not JSON", async () => {
    const cwd = makeTempDir("recognizer-forge-cwd-");
    const failed = await new ForgeAdapter(
      ioWithPath(stub('echo "[]"\nexit 3')),
    ).run(RepositoryRoot.of(cwd), [], 10_000);
    const garbled = await new ForgeAdapter(
      ioWithPath(stub("echo not-json\nexit 0")),
    ).run(RepositoryRoot.of(cwd), [], 10_000);

    expect(failed.status).toBe(3);
    expect(failed.document).toBeNull();
    expect(failed.unparseable).toBeUndefined();
    expect(garbled.status).toBe(0);
    expect(garbled.document).toBeNull();
    expect(garbled.unparseable).toEqual(expect.any(String));
  });

  it("reports started false when gh is not on the path", async () => {
    const empty = makeTempDir("recognizer-forge-empty-");
    const result = await new ForgeAdapter(ioWithPath(empty)).run(
      RepositoryRoot.of(empty),
      [],
      10_000,
    );

    expect(result.started).toBe(false);
  });

  it("stops gh after the timeout it is given", async () => {
    const bin = stub("sleep 5");
    const cwd = makeTempDir("recognizer-forge-cwd-");
    const result = await new ForgeAdapter(
      ioWithPath(`${bin}:/bin:/usr/bin`),
    ).run(RepositoryRoot.of(cwd), [], 200);

    expect(result.timedOut).toBe(true);
  });
});
