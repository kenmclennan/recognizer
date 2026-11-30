import { describe, expect, it } from "vitest";
import {
  MARKER_ENV,
  markedProcesses,
  newMarker,
  staleMarked,
} from "./run-marker.mjs";

const marker = "100-abcd1234";

const line = (pid, command, environment) => `${pid} ${command} ${environment}`;

describe("markedProcesses", () => {
  it("returns the line carrying the marker and not a sibling sharing its prefix", () => {
    const listing = [
      line(11, "node a.js", `PATH=/bin ${MARKER_ENV}=${marker} HOME=/h`),
      line(12, "node b.js", `${MARKER_ENV}=${marker}9 HOME=/h`),
      line(13, "node c.js", `${MARKER_ENV}=${marker}`),
      line(14, "node d.js", `X${MARKER_ENV}=${marker} HOME=/h`),
    ].join("\n");

    expect(markedProcesses(marker, listing, 1).map((p) => p.pid)).toEqual([
      11, 13,
    ]);
  });

  it("never returns the wrapper's own pid or ps", () => {
    const listing = [
      line(100, "node wrapper.mjs", `${MARKER_ENV}=${marker}`),
      line(101, "ps eww -A -o pid=,command=", `${MARKER_ENV}=${marker}`),
      line(102, "node leak.js", `${MARKER_ENV}=${marker}`),
    ].join("\n");

    expect(markedProcesses(marker, listing, 100).map((p) => p.pid)).toEqual([
      102,
    ]);
  });

  it("reads the test file from RECOGNIZER_TEST_FILE first", () => {
    const listing = line(
      5,
      "node x",
      `PYTEST_CURRENT_TEST=a/b.py::t RECOGNIZER_TEST_FILE=/t/x.test.ts ${MARKER_ENV}=${marker}`,
    );

    expect(markedProcesses(marker, listing, 1)[0].testFile).toBe(
      "/t/x.test.ts",
    );
  });

  it("reads the file part of PYTEST_CURRENT_TEST", () => {
    const listing = line(
      5,
      "node x",
      `PYTEST_CURRENT_TEST=a/b.py::t_(call) ${MARKER_ENV}=${marker}`,
    );

    expect(markedProcesses(marker, listing, 1)[0].testFile).toBe("a/b.py");
  });

  it("reports unknown when no test file is set", () => {
    const listing = line(5, "node x", `${MARKER_ENV}=${marker}`);

    expect(markedProcesses(marker, listing, 1)[0].testFile).toBe("unknown");
  });
});

describe("newMarker", () => {
  it("starts with the wrapper pid and is unique", () => {
    const first = newMarker();

    expect(first).toMatch(new RegExp(`^${process.pid}-[0-9a-f]{8}$`));
    expect(newMarker()).not.toBe(first);
  });
});

describe("staleMarked", () => {
  it("returns processes whose wrapper pid is dead", () => {
    const listing = [
      line(11, "node a", `${MARKER_ENV}=900-abcd1234`),
      line(12, "node b", `${MARKER_ENV}=901-abcd1234`),
    ].join("\n");

    expect(staleMarked(listing, (pid) => pid === 901)).toEqual([11]);
  });
});
