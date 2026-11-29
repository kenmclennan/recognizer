import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";
import { makeTempDir } from "../../../../tools/scripts/temp-dirs.mjs";
import {
  checkWaiting,
  type Exception,
  readBaseline,
} from "./no-wall-clock-wait-check";

const REPO = join(__dirname, "../../../..");
const TEST_DIRECTORY = "packages/app/test";
const BASELINE = join(
  REPO,
  "packages/app/test/unit/no-wall-clock-wait-baseline.txt",
);

const EXCEPTIONS: Exception[] = [];

const TIMER = ["set", "Timeout"].join("");
const INTERVAL = ["set", "Interval"].join("");
const WAIT_FOR = ["vi.wait", "For"].join("");
const POLL = ["expect.", "poll"].join("");
const PAUSE = ["wait", "ForTimeout"].join("");
const TIMERS_MODULE = ["node", ["timers", "promises"].join("/")].join(":");

const CLEAN = `export const fine = 1;\n`;

function waits(delay: string): string {
  return `export const go = () => ${TIMER}(() => undefined, ${delay});\n`;
}

function tree(files: Record<string, string>): string {
  const root = makeTempDir("no-wall-clock-wait-");

  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  }

  return root;
}

function check(root: string, baseline: string[], exceptions: Exception[] = []) {
  return checkWaiting({
    repositoryRoot: root,
    testDirectory: "test",
    baseline,
    exceptions,
  });
}

describe("a behaviour test waits on no wall-clock time", () => {
  it("a timer with a delay of 50 fails", () => {
    const root = tree({
      "test/new.test.ts": waits("50"),
      "test/ok.test.ts": CLEAN,
    });
    const report = check(root, []);

    expect(report.flagged).toEqual(["test/new.test.ts"]);
    expect(report.unlisted).toEqual(["test/new.test.ts"]);
  });

  it("a timer with a delay of 0 passes while a flagged file in the same tree fails", () => {
    const root = tree({
      "test/yield.test.ts": waits("0"),
      "test/new.test.ts": waits("50"),
    });

    expect(check(root, []).flagged).toEqual(["test/new.test.ts"]);
  });

  it("a timer with a delay of 1 fails", () => {
    const root = tree({ "test/new.test.ts": waits("1") });

    expect(check(root, []).flagged).toEqual(["test/new.test.ts"]);
  });

  it.each([
    ["a variable", "ms"],
    ["a scaled call", "scaledTimeout(150)"],
  ])("a timer whose delay is %s fails", (_name, delay) => {
    const root = tree({ "test/new.test.ts": waits(delay) });

    expect(check(root, []).flagged).toEqual(["test/new.test.ts"]);
  });

  it("a timer call split across lines fails", () => {
    const root = tree({
      "test/new.test.ts": `export const go = () =>\n  ${TIMER}(\n    () => {\n      run(1, 2);\n    },\n    scaledTimeout(150),\n  );\n`,
    });

    expect(check(root, []).flagged).toEqual(["test/new.test.ts"]);
  });

  it.each([
    [
      "an interval",
      `export const go = () => ${INTERVAL}(() => undefined, 1);\n`,
    ],
    ["a waitFor", `await ${WAIT_FOR}(() => ok());\n`],
    ["an expect.poll", `await ${POLL}(() => ok()).toBe(1);\n`],
    ["a waitForTimeout", `await page.${PAUSE}(100);\n`],
    [
      "a timers/promises import",
      `import { setTimeout as sleep } from "${TIMERS_MODULE}";\n`,
    ],
  ])("%s fails", (_name, text) => {
    const root = tree({ "test/new.test.ts": text });

    expect(check(root, []).flagged).toEqual(["test/new.test.ts"]);
  });

  it.each(["adapter-contract", "end-to-end", "real"])(
    "the same flagged file inside %s passes",
    (folder) => {
      const root = tree({ [`test/${folder}/new.test.ts`]: waits("50") });
      const report = check(root, []);

      expect(report.flagged).toEqual([]);
      expect(report.unlisted).toEqual([]);
    },
  );

  it("a file whose only offender is in a helper it imports passes while the helper fails", () => {
    const root = tree({
      "test/helper.ts": waits("50"),
      "test/uses.test.ts": `import { go } from "./helper.js";\nexport const u = go;\n`,
    });
    const report = check(root, []);

    expect(report.flagged).toEqual(["test/helper.ts"]);
  });

  it("a stale baseline line fails", () => {
    const root = tree({ "test/ok.test.ts": CLEAN });
    const report = check(root, ["test/ok.test.ts", "test/gone.test.ts"]);

    expect(report.stale).toEqual(["test/ok.test.ts", "test/gone.test.ts"]);
  });

  it("the mixed case reports the unlisted file and the stale line and passes the baselined and the excepted file", () => {
    const root = tree({
      "test/baselined.test.ts": waits("50"),
      "test/excepted.ts": waits("50"),
      "test/unlisted.test.ts": waits("50"),
    });
    const report = check(
      root,
      ["test/baselined.test.ts", "test/gone.test.ts"],
      [{ path: "test/excepted.ts", reason: "waits on a real stream" }],
    );

    expect(report.unlisted).toEqual(["test/unlisted.test.ts"]);
    expect(report.stale).toEqual(["test/gone.test.ts"]);
    expect(report.excepted).toEqual(["test/excepted.ts"]);
  });

  it("the real tree matches its baseline", () => {
    const baseline = readBaseline(BASELINE);
    const report = checkWaiting({
      repositoryRoot: REPO,
      testDirectory: TEST_DIRECTORY,
      baseline,
      exceptions: EXCEPTIONS,
    });

    expect(report.unlisted).toEqual([]);
    expect(report.stale).toEqual([]);
    expect(report.excepted.length).toBe(EXCEPTIONS.length);
    expect(report.flagged.length).toBe(baseline.length);
  });
});
