import {
  analysisDescriptorOf,
  DEFAULT_STRUCTURE_SETTINGS,
} from "@recognizer/core";
import { describe, expect, it } from "vitest";
import { fakeRepositoryState } from "../../src/repository-state-fake";
import { structureDocument } from "../fixtures";

function headerOf(document: { findings: unknown }) {
  const { findings: _records, ...header } = document;

  return header as never;
}

describe("repository state fake", () => {
  it("publishes scripted revisions to a watcher and serves scripted texts", async () => {
    const fake = fakeRepositoryState();
    const seen: number[] = [];
    const stop = await fake.watch((item) => seen.push(item.state.revision));
    const state = {
      repository: "/repo",
      revision: 2,
      registry: { catalog: { state: "read" as const }, entries: [] },
      run: null,
      results: {},
      freshness: {},
      unreadableReports: 0,
      inputsDigest: "d",
      planInputsDigest: "p",
      analysis: analysisDescriptorOf(DEFAULT_STRUCTURE_SETTINGS),
      rows: {},
      outcomes: {},
    };

    fake.publish(state);
    fake.setResults("crap", { overlay: {} as never });

    expect(seen).toEqual([2]);
    expect((await fake.readResults()).plugins.crap?.overlay).toEqual({});

    await fake.clearResults("crap");
    stop();
    fake.publish({ ...state, revision: 3 });

    expect(fake.cleared).toEqual(["crap"]);
    expect(seen).toEqual([2]);
    expect(fake.watching).toBe(0);
  });

  it("answers structure first when analysis ran and omits a file with no findings", async () => {
    const fake = fakeRepositoryState();
    const state = {
      repository: "/repo",
      revision: 1,
      registry: { catalog: { state: "read" as const }, entries: [] },
      run: null,
      results: {},
      freshness: {},
      unreadableReports: 0,
      inputsDigest: "d",
      planInputsDigest: "p",
      analysis: analysisDescriptorOf(
        DEFAULT_STRUCTURE_SETTINGS,
        headerOf(structureDocument("check", null)),
      ),
      rows: {},
      outcomes: {},
    };

    fake.publish(state);
    fake.setResults("lint", { findings: {} as never });
    fake.setResults("structure", { findings: {} as never });
    fake.setResults("broken", { findingsProblem: "unreadable" });

    expect(state.analysis.status.status).toBe("ran");
    expect((await fake.readResults()).documentOrder).toEqual([
      "structure",
      "lint",
    ]);

    fake.publish({
      ...state,
      revision: 2,
      analysis: analysisDescriptorOf("off"),
    });

    expect((await fake.readResults()).documentOrder).toEqual(["lint"]);
  });
});
