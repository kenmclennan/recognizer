import { describe, expect, it } from "vitest";
import { serveRoot } from "./support/serve-root.js";

const DIR = "/cfg";

function root() {
  return serveRoot({ env: { RECOGNIZER_APP_CONFIG_DIR: DIR } });
}

describe("recognizer serve: app state", () => {
  it("recent.folders.record then recent.folders.read round trips most recent first", async () => {
    const served = root();

    await served.call("recent.folders.record", { folder: "/a" });
    const recorded = await served.call("recent.folders.record", {
      folder: "/b",
    });
    const read = await served.call("recent.folders.read", {});

    expect(recorded.ok).toEqual({ folders: ["/b", "/a"] });
    expect(read.ok).toEqual({ folders: ["/b", "/a"] });
    expect(JSON.parse(served.io.files.readFile(`${DIR}/recent.json`))).toEqual([
      "/b",
      "/a",
    ]);

    await served.close();
  });

  it("recent.folders.forget and recent.folders.clear reply the new list", async () => {
    const served = root();

    await served.call("recent.folders.record", { folder: "/a" });
    await served.call("recent.folders.record", { folder: "/b" });

    expect(
      (await served.call("recent.folders.forget", { folder: "/a" })).ok,
    ).toEqual({ folders: ["/b"] });
    expect((await served.call("recent.folders.clear", {})).ok).toEqual({
      folders: [],
    });
    expect(served.io.files.readFile(`${DIR}/recent.json`)).toBe("[]\n");

    await served.close();
  });

  it("recent.folders.record without a folder replies an error", async () => {
    const served = root();
    const reply = await served.call("recent.folders.record", {});

    expect(reply.error).toMatch(/folder must be a non-empty string/);

    await served.close();
  });

  it("recent.views.record then recent.views.read round trips, capped at five", async () => {
    const served = root();

    for (const name of ["a", "b", "c", "d", "e", "f"]) {
      expect(
        (await served.call("recent.views.record", { repository: "/r", name }))
          .ok,
      ).toBeNull();
    }

    expect(
      (await served.call("recent.views.read", { repository: "/r" })).ok,
    ).toEqual({ views: ["f", "e", "d", "c", "b"] });

    await served.close();
  });

  it("recent.views.record with a bad name replies an error and writes nothing", async () => {
    const served = root();

    await served.call("recent.views.record", { repository: "/r", name: "a" });

    const before = served.io.files.readFile(`${DIR}/recent-views.json`);

    expect(before).toContain('"a"');

    const reply = await served.call("recent.views.record", {
      repository: "/r",
      name: "bad name",
    });

    expect(reply.error).toBe('"bad name" is not a valid view name');
    expect(served.io.files.readFile(`${DIR}/recent-views.json`)).toBe(before);

    await served.close();
  });

  it("an unreadable views file replies an error on read and record and is never overwritten", async () => {
    const served = root();

    served.io.files.writeFile(`${DIR}/recent-views.json`, "not json");

    const read = await served.call("recent.views.read", { repository: "/r" });
    const recorded = await served.call("recent.views.record", {
      repository: "/r",
      name: "a",
    });

    expect(read.error).toBe(
      `${DIR}/recent-views.json is not valid JSON; fix or remove it`,
    );
    expect(recorded.error).toBe(read.error);
    expect(served.io.files.readFile(`${DIR}/recent-views.json`)).toBe(
      "not json",
    );

    await served.close();
  });

  it("ticks.write then ticks.read round trips", async () => {
    const served = root();
    const fresh = await served.call("ticks.read", { repository: "/r" });

    expect(fresh.ok).toEqual({
      describe: false,
      ticked: [],
      onlyView: false,
      remembered: false,
      suites: {},
      folds: [],
    });

    const written = await served.call("ticks.write", {
      repository: "/r",
      describe: true,
      ticked: ["a"],
      onlyView: true,
      suites: null,
      folds: null,
    });

    expect(written.ok).toBeNull();
    expect((await served.call("ticks.read", { repository: "/r" })).ok).toEqual({
      describe: true,
      ticked: ["a"],
      onlyView: true,
      remembered: true,
      suites: {},
      folds: [],
    });

    await served.close();
  });

  it("a read with repository omitted replies an error", async () => {
    const served = root();

    for (const op of ["ticks.read", "recent.views.read"]) {
      expect((await served.call(op, {})).error).toMatch(
        /repository must be a non-empty string/,
      );
    }

    await served.close();
  });

  it("forty concurrent recent.views.record calls to different folders all survive", async () => {
    const served = root();
    const folders = Array.from({ length: 40 }, (_, index) => `/r${index}`);

    await Promise.all(
      folders.map((repository) =>
        served.call("recent.views.record", { repository, name: "v" }),
      ),
    );

    const stored = JSON.parse(
      served.io.files.readFile(`${DIR}/recent-views.json`),
    );

    expect(Object.keys(stored).sort()).toEqual([...folders].sort());

    await served.close();
  });

  it("forty concurrent ticks.write calls to different folders all survive", async () => {
    const served = root();
    const folders = Array.from({ length: 40 }, (_, index) => `/r${index}`);

    await Promise.all(
      folders.map((repository) =>
        served.call("ticks.write", {
          repository,
          describe: true,
          ticked: [],
          onlyView: false,
        }),
      ),
    );

    const stored = JSON.parse(
      served.io.files.readFile(`${DIR}/scan-ticks.json`),
    );

    expect(Object.keys(stored).sort()).toEqual([...folders].sort());

    await served.close();
  });

  it("forty concurrent recent.folders.record calls leave a list of ten", async () => {
    const served = root();
    const folders = Array.from({ length: 40 }, (_, index) => `/f${index}`);

    await Promise.all(
      folders.map((folder) => served.call("recent.folders.record", { folder })),
    );

    const stored: string[] = JSON.parse(
      served.io.files.readFile(`${DIR}/recent.json`),
    );

    expect(stored).toHaveLength(10);
    expect(new Set(stored).size).toBe(10);

    for (const entry of stored) {
      expect(folders).toContain(entry);
    }

    await served.close();
  });
});
