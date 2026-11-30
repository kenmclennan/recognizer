import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { runWithCleanTmpdir } from "./assert-clean-tmpdir.mjs";
import { scaledTimeout } from "./pool-scale.mjs";
import { makeTempDir } from "./temp-dirs.mjs";

const wrapper = fileURLToPath(
  new URL("./assert-clean-tmpdir.mjs", import.meta.url),
);

const holder = `
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const dir = fs.mkdtempSync(path.join(process.env.TMPDIR, "held-"));
const grandchild = spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"], { stdio: "ignore", env: process.env });
process.stdout.write("ready " + process.env.TMPDIR + " " + grandchild.pid + "\\n");
setInterval(() => {}, 1000);
`;

function startWrapper(source, tmp, errors = "ignore") {
  const child = spawn(
    process.execPath,
    [wrapper, process.execPath, "-e", source],
    {
      env: { ...process.env, TMPDIR: tmp },
      stdio: ["ignore", "pipe", errors],
    },
  );
  const ready = new Promise((resolve) => {
    let text = "";

    child.stdout.on("data", (chunk) => {
      text += chunk;

      const match = /ready (\S+) (\d+)\n/.exec(text);

      if (match) {
        resolve({ scratch: match[1], grandchild: Number(match[2]) });
      }
    });
  });
  let stderr = "";

  child.stderr?.on("data", (chunk) => {
    stderr += chunk;
  });

  const exited = new Promise((resolve) =>
    child.on("close", (code, name) =>
      resolve({ code, name, stderr: () => stderr }),
    ),
  );

  return { child, ready, exited };
}

function isDead(pid) {
  try {
    process.kill(pid, 0);

    return false;
  } catch {
    return true;
  }
}

const node = (source) => [process.execPath, ["-e", source]];

describe("runWithCleanTmpdir", () => {
  it("fails and names a directory the command leaves in TMPDIR", async () => {
    const { status, left } = await runWithCleanTmpdir(
      ...node(
        "require('node:fs').mkdtempSync(require('node:path').join(require('node:os').tmpdir(), 'leak-'))",
      ),
    );

    expect(status).toBe(1);
    expect(left).toHaveLength(1);
    expect(left[0]).toMatch(/^leak-/);
  });

  it("passes when the command removes what it made", async () => {
    const { status, left } = await runWithCleanTmpdir(
      ...node(
        "const fs = require('node:fs'); const d = fs.mkdtempSync(require('node:path').join(require('node:os').tmpdir(), 'tidy-')); fs.rmSync(d, { recursive: true })",
      ),
    );

    expect(status).toBe(0);
    expect(left).toEqual([]);
  });

  it("removes a service scratch folder the run's own teardown left behind", async () => {
    const { status, left } = await runWithCleanTmpdir(
      ...node(
        "const fs = require('node:fs'); const d = fs.mkdtempSync(require('node:path').join(require('node:os').tmpdir(), 'service-scratch-')); fs.writeFileSync(require('node:path').join(d, 'f'), 'x')",
      ),
    );

    expect(status).toBe(0);
    expect(left).toEqual([]);
  });

  it("keeps the command's own exit status when it fails", async () => {
    const { status } = await runWithCleanTmpdir(...node("process.exit(3)"));

    expect(status).toBe(3);
  });

  it("exits 128 plus the signal number when the command is killed by a signal", async () => {
    const { status } = await runWithCleanTmpdir(
      ...node("process.kill(process.pid, 'SIGTERM')"),
    );

    expect(status).toBe(143);
  });
});

describe("wrapper lifecycle", () => {
  it.each([
    ["SIGTERM", 143],
    ["SIGINT", 130],
    ["SIGHUP", 129],
  ])(
    "exits 128 plus the signal and removes the scratch after a signal (%s)",
    async (name, expected) => {
      const { child, ready, exited } = startWrapper(
        holder,
        makeTempDir("ac-signal-"),
      );
      const { scratch, grandchild } = await ready;

      expect(existsSync(scratch)).toBe(true);

      child.kill(name);

      const { code } = await exited;

      expect(code).toBe(expected);
      expect(existsSync(scratch)).toBe(false);
      expect(isDead(grandchild)).toBe(true);
    },
    scaledTimeout(30_000),
  );

  const leaker = (
    grandchildSource,
    options = "stdio: 'ignore', env: process.env, detached: true",
  ) => `
const { spawn } = require("node:child_process");
const g = spawn(process.execPath, ["-e", ${JSON.stringify(grandchildSource)}], { ${options} });
g.unref();
console.log("ready " + process.env.TMPDIR + " " + g.pid);
`;

  it(
    "fails the run and names a process the command left running",
    async () => {
      const { ready, exited } = startWrapper(
        leaker("setInterval(() => {}, 1000)"),
        makeTempDir("ac-orphan-"),
        "pipe",
      );
      const { scratch, grandchild } = await ready;
      const { code, stderr } = await exited;

      expect(code).toBe(1);
      expect(stderr()).toContain(`left process ${grandchild} running`);
      expect(stderr()).toContain("assert-clean-tmpdir.test.mjs");
      expect(existsSync(scratch)).toBe(false);
      expect(isDead(grandchild)).toBe(true);
    },
    scaledTimeout(30_000),
  );

  it(
    "kills a process that ignores SIGTERM and names it",
    async () => {
      const { ready, exited } = startWrapper(
        leaker("process.on('SIGTERM', () => {}); setInterval(() => {}, 1000)"),
        makeTempDir("ac-stubborn-"),
        "pipe",
      );
      const { grandchild } = await ready;
      const { code, stderr } = await exited;

      expect(code).toBe(1);
      expect(stderr()).toContain(`left process ${grandchild} running`);
      expect(isDead(grandchild)).toBe(true);
    },
    scaledTimeout(30_000),
  );

  it(
    "keeps the command status and names the leak",
    async () => {
      const { ready, exited } = startWrapper(
        `${leaker("setInterval(() => {}, 1000)")}\nprocess.exitCode = 3;`,
        makeTempDir("ac-failing-"),
        "pipe",
      );
      const { grandchild } = await ready;
      const { code, stderr } = await exited;

      expect(code).toBe(3);
      expect(stderr()).toContain(`left process ${grandchild} running`);
      expect(isDead(grandchild)).toBe(true);
    },
    scaledTimeout(30_000),
  );

  it(
    "reports only the process that outlives the settle window",
    async () => {
      const source = `
const { spawn } = require("node:child_process");
const options = { detached: true, stdio: "ignore", env: process.env };
const brief = spawn(process.execPath, ["-e", "setTimeout(() => {}, 300)"], options);
const stuck = spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"], options);
brief.unref();
stuck.unref();
console.log("ready " + process.env.TMPDIR + " " + stuck.pid);
`;
      const { ready, exited } = startWrapper(
        source,
        makeTempDir("ac-mixed-"),
        "pipe",
      );
      const { grandchild } = await ready;
      const { code, stderr } = await exited;
      const named = stderr().match(/left process \d+ running/g) ?? [];

      expect(code).toBe(1);
      expect(named).toEqual([`left process ${grandchild} running`]);
    },
    scaledTimeout(30_000),
  );

  it(
    "does not claim a process that dropped the marker from its environment",
    async () => {
      const { ready, exited } = startWrapper(
        leaker(
          "setInterval(() => {}, 1000)",
          "stdio: 'ignore', env: { PATH: process.env.PATH }, detached: true",
        ),
        makeTempDir("ac-unmarked-"),
        "pipe",
      );
      const { grandchild } = await ready;
      const { code, stderr } = await exited;

      try {
        expect(code).toBe(0);
        expect(stderr()).not.toContain("left process");
      } finally {
        try {
          process.kill(grandchild, "SIGKILL");
        } catch {}
      }
    },
    scaledTimeout(30_000),
  );

  it(
    "passes when the command waits for its own child",
    async () => {
      const { leaked, status } = await runWithCleanTmpdir(
        ...node(
          "require('node:child_process').spawnSync(process.execPath, ['-e', ''], { env: process.env })",
        ),
      );

      expect(status).toBe(0);
      expect(leaked).toEqual([]);
    },
    scaledTimeout(30_000),
  );

  it("sweeps scratch folders of dead wrappers", async () => {
    const tmp = makeTempDir("ac-sweep-");
    const gone = spawnSync(process.execPath, ["-e", ""]);
    const dead = join(tmp, `ac-${gone.pid}-x`);
    const alive = join(tmp, `ac-${process.pid}-y`);

    for (const folder of [dead, alive]) {
      mkdirSync(folder);
      writeFileSync(join(folder, "f"), "x");
    }

    const { exited } = startWrapper("", tmp);

    await exited;

    expect(existsSync(dead)).toBe(false);
    expect(existsSync(alive)).toBe(true);
  });
});

describe("forwarded signal log", () => {
  it(
    "records the wrapper's pid, ppid and pgid in the snapshot folder when it forwards a signal",
    async () => {
      const snapshots = makeTempDir("ac-forward-log-");
      const child = spawn(
        process.execPath,
        [wrapper, process.execPath, "-e", holder],
        {
          env: {
            ...process.env,
            TMPDIR: makeTempDir("ac-forward-tmp-"),
            RECOGNIZER_SIGTERM_SNAPSHOT_DIR: snapshots,
          },
          stdio: ["ignore", "pipe", "ignore"],
        },
      );
      const exited = new Promise((resolve) => child.on("close", resolve));

      await new Promise((resolve) => child.stdout.once("data", resolve));
      child.kill("SIGTERM");
      await exited;

      const record = readFileSync(
        join(snapshots, `forwarded-${child.pid}-SIGTERM.txt`),
        "utf8",
      );

      expect(record).toContain("wrapper forwarded SIGTERM");
      expect(record).toContain(`wrapper pid ${child.pid} ppid ${process.pid}`);
      expect(record).toMatch(/pgid \d+/);
    },
    scaledTimeout(30_000),
  );

  it("writes nothing when no snapshot folder is set", async () => {
    const { logForwardedSignal } = await import("./forwarded-signal-log.mjs");

    expect(() => logForwardedSignal("SIGTERM", 1, "")).not.toThrow();
  });
});
