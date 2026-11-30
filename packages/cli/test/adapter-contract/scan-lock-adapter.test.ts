import { readFileSync, writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { makeTempDir } from "../../../../tools/scripts/temp-dirs.mjs";
import { ScanLockAdapter } from "../../src/adapters/filesystem/scan-lock-adapter.js";
import {
  answerPath,
  markerPath,
} from "../../src/adapters/filesystem/scan-run-paths.js";
import { nodeIo } from "../../src/cli.js";
import { parseMarker } from "../../src/scan-marker.js";

describe("scan lock adapter", () => {
  it("the_held_lock_reports_the_start_the_marker_records", () => {
    const root = makeTempDir("scan-lock-start-");
    const io = { ...nodeIo(), now: () => 1_764_211_131_494 };
    const acquired = new ScanLockAdapter(io).acquire(root, {
      sensors: [],
      describe: false,
    });

    expect(acquired.ok).toBe(true);

    if (!acquired.ok) {
      return;
    }

    const marker = parseMarker(readFileSync(markerPath(root), "utf8"));

    expect(acquired.lock.startedAt).toBe(Date.parse(marker?.started_at ?? ""));
    expect(new Date(acquired.lock.startedAt).toISOString()).toBe(
      marker?.started_at,
    );

    acquired.lock.release();
  });

  it("the_held_lock_reports_the_run_the_marker_records", () => {
    const root = makeTempDir("scan-lock-run-");
    const acquired = new ScanLockAdapter(nodeIo()).acquire(root, {
      sensors: [],
      describe: false,
    });

    expect(acquired.ok).toBe(true);

    if (!acquired.ok) {
      return;
    }

    const marker = parseMarker(readFileSync(markerPath(root), "utf8"));

    expect(marker?.run_id).toBeTruthy();
    expect(acquired.lock.runId).toBe(marker?.run_id);

    acquired.lock.release();
  });

  it("refusal names the marker path", () => {
    const root = makeTempDir("scan-lock-refusal-");
    const adapter = new ScanLockAdapter(nodeIo());
    const acquired = adapter.acquire(root, { sensors: [], describe: false });

    expect(acquired.ok).toBe(true);

    const marker = parseMarker(readFileSync(markerPath(root), "utf8"));

    if (marker === null) {
      throw new Error("no marker");
    }

    const text = adapter.refusal(root, marker);

    expect(text).toContain(markerPath(root));
    expect(text).toContain(`process ${marker.pid}`);

    if (acquired.ok) {
      acquired.lock.release();
    }
  });

  it("answer writes the answer for a running scan, refuses a second, and refuses with no scan", () => {
    const root = makeTempDir("scan-lock-answer-");
    const adapter = new ScanLockAdapter(nodeIo());

    expect(() => adapter.answer(root, true)).toThrow(
      "no scan is waiting for an answer",
    );

    const acquired = adapter.acquire(root, { sensors: [], describe: false });

    if (!acquired.ok) {
      throw new Error("not acquired");
    }

    expect(() => adapter.answer(root, true)).toThrow(
      "no scan is waiting for an answer",
    );

    acquired.lock.running();
    adapter.answer(root, true);

    expect(JSON.parse(readFileSync(answerPath(root), "utf8"))).toEqual({
      version: 1,
      run_id: acquired.lock.runId,
      describe: true,
    });
    expect(() => adapter.answer(root, false)).toThrow(
      "this scan was already answered",
    );

    acquired.lock.release();
  });

  it("status reports no scan when the marker's pid is alive but started after the run", () => {
    const root = makeTempDir("scan-lock-recycled-");
    const adapter = new ScanLockAdapter(nodeIo());
    const acquired = adapter.acquire(root, { sensors: [], describe: false });

    if (!acquired.ok) {
      throw new Error("not acquired");
    }

    expect(adapter.status(root).running).toBe(true);

    const marker = JSON.parse(readFileSync(markerPath(root), "utf8"));

    writeFileSync(
      markerPath(root),
      JSON.stringify({ ...marker, started_at: "2020-01-01T00:00:00.000Z" }),
    );

    expect(adapter.status(root)).toEqual({ running: false });

    acquired.lock.release();
  });
});
