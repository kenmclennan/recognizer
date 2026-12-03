import { spawnSync } from "node:child_process";
import { rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { type HoldRepositoryState, LimiterService } from "@recognizer/core";
import { describe, expect, it } from "vitest";
import { makeTempDir } from "../../../tools/scripts/temp-dirs.mjs";
import { GitAdapter } from "../src/adapters/git/git-adapter.js";
import { nodeIo } from "../src/cli.js";
import {
  WorkingTreeWatch,
  workingTreeFingerprint,
} from "../src/serve/working-tree-watch.js";
import { processScope } from "../src/stop-scope.js";

function git(root: string, ...args: string[]): void {
  const result = spawnSync(
    "git",
    [
      "-c",
      "user.name=test",
      "-c",
      "user.email=test@example.com",
      "-c",
      "commit.gpgsign=false",
      ...args,
    ],
    { cwd: root, encoding: "utf8" },
  );

  if (result.status !== 0) {
    throw new Error(`git ${args.join(" ")}: ${result.stderr}`);
  }
}

function committed(): string {
  const root = makeTempDir("working-tree-watch-");

  writeFileSync(join(root, "tracked.txt"), "one");
  git(root, "init", "-q");
  git(root, "add", ".");
  git(root, "commit", "-q", "-m", "initial");

  return root;
}

function ports() {
  return {
    git: new GitAdapter(nodeIo(processScope)),
    limiter: new LimiterService(2),
    stamp: nodeIo(processScope).stamp,
  };
}

function holderStub(): {
  holder: HoldRepositoryState;
  fired: () => number;
  setActive: (value: boolean) => void;
  digestCached: () => void;
  onChange: (handler: () => void) => void;
} {
  let active = false;
  let count = 0;
  let changes = 0;
  let onChange = () => {};

  return {
    holder: {
      active: () => active,
      testsDigestChanges: () => changes,
      readTestsDigest: () => {
        count += 1;
        onChange();
      },
      verifyTestsDigest: () => {},
    } as unknown as HoldRepositoryState,
    fired: () => count,
    setActive: (value) => {
      active = value;
    },
    onChange: (handler) => {
      onChange = handler;
    },
    digestCached: () => {
      changes += 1;
    },
  };
}

describe("working tree watch", () => {
  it("the_fingerprint_changes_when_a_file_joins_the_dirty_list", async () => {
    const root = committed();
    const clean = await workingTreeFingerprint(ports(), root);

    writeFileSync(join(root, "added.txt"), "x");

    expect(clean).toBe("");
    expect(await workingTreeFingerprint(ports(), root)).not.toBe(clean);
  });

  it("the_fingerprint_changes_when_an_already_dirty_file_is_edited_again", async () => {
    const root = committed();

    writeFileSync(join(root, "tracked.txt"), "two");

    const first = await workingTreeFingerprint(ports(), root);

    writeFileSync(join(root, "tracked.txt"), "three more");

    expect(await workingTreeFingerprint(ports(), root)).not.toBe(first);
  });

  it("the_fingerprint_is_equal_across_two_reads_with_nothing_between", async () => {
    const root = committed();

    writeFileSync(join(root, "tracked.txt"), "two");

    expect(await workingTreeFingerprint(ports(), root)).toBe(
      await workingTreeFingerprint(ports(), root),
    );
  });

  it("the_fingerprint_returns_to_clean_when_the_dirty_list_empties", async () => {
    const root = committed();

    writeFileSync(join(root, "tracked.txt"), "two");
    expect(await workingTreeFingerprint(ports(), root)).not.toBe("");

    writeFileSync(join(root, "tracked.txt"), "one");

    expect(await workingTreeFingerprint(ports(), root)).toBe("");
  });

  it("the_fingerprint_stamps_a_deleted_dirty_file_as_zero", async () => {
    const root = committed();

    rmSync(join(root, "tracked.txt"));

    expect(await workingTreeFingerprint(ports(), root)).toContain(
      "tracked.txt:0:0",
    );
  });

  it("a_run_ending_refreshes_the_holder", async () => {
    const root = committed();
    const { holder, fired, setActive } = holderStub();
    const watch = new WorkingTreeWatch(ports(), root, holder);

    await watch.tick();
    expect(fired()).toBe(0);

    setActive(true);
    await watch.tick();
    expect(fired()).toBe(0);

    setActive(false);
    await watch.tick();
    expect(fired()).toBe(1);

    await watch.tick();
    expect(fired()).toBe(1);
  });

  it("an_edit_fires_the_holder_once", async () => {
    const root = committed();
    const { holder, fired } = holderStub();
    const watch = new WorkingTreeWatch(ports(), root, holder);

    writeFileSync(join(root, "tracked.txt"), "two");
    await watch.tick();
    await watch.tick();

    expect(fired()).toBe(1);
  });

  it("a_tests_digest_cached_from_an_edit_the_fingerprint_never_saw_fires_the_holder_once", async () => {
    const root = committed();
    const { holder, fired, digestCached } = holderStub();
    const watch = new WorkingTreeWatch(ports(), root, holder);

    await watch.tick();
    expect(fired()).toBe(0);

    writeFileSync(join(root, "tracked.txt"), "two");
    digestCached();
    writeFileSync(join(root, "tracked.txt"), "one");

    await watch.tick();
    expect(fired()).toBe(1);

    await watch.tick();
    expect(fired()).toBe(1);
  });

  it("an_edit_landing_while_the_digest_is_computed_is_recomputed_and_its_revert_is_seen", async () => {
    const root = committed();
    const { holder, fired, setActive, onChange } = holderStub();
    const watch = new WorkingTreeWatch(ports(), root, holder);

    await watch.tick();
    setActive(true);
    await watch.tick();

    let edits = 0;

    onChange(() => {
      edits += 1;

      if (edits === 1) {
        writeFileSync(join(root, "tracked.txt"), "two");
      }
    });
    setActive(false);
    await watch.tick();

    expect(fired()).toBe(2);

    writeFileSync(join(root, "tracked.txt"), "one");
    await watch.tick();

    expect(fired()).toBe(3);
  });

  it("a_failed_working_tree_read_is_reported_and_never_read_as_clean", async () => {
    const root = committed();
    const { holder, fired } = holderStub();
    const failing = {
      ...ports(),
      git: {
        workingTree: () => Promise.reject(new Error("boom: git failed")),
      } as unknown as GitAdapter,
    };
    const watch = new WorkingTreeWatch(failing, root, holder);

    await expect(workingTreeFingerprint(failing, root)).rejects.toThrow(
      "boom: git failed",
    );
    await expect(watch.tick()).rejects.toThrow("boom: git failed");
    expect(fired()).toBe(0);
  });

  it("a_non_git_folder_never_fires", async () => {
    const root = makeTempDir("working-tree-watch-plain-");
    const { holder, fired } = holderStub();
    const watch = new WorkingTreeWatch(ports(), root, holder);

    writeFileSync(join(root, "file.txt"), "x");
    await watch.tick();
    writeFileSync(join(root, "file.txt"), "xy");
    await watch.tick();

    expect(fired()).toBe(0);
  });
});
