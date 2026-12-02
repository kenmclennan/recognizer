import { readFileSync } from "node:fs";
import { join } from "node:path";
import { CoreSettings } from "@recognizer/core";
import { describe, expect, it } from "vitest";
import { REPO } from "./helpers.js";
import { type Line, serveRoot } from "./support/serve-root.js";

const batch = CoreSettings.machine().setting("describing.batch_size");
const spend = CoreSettings.machine().setting("describing.confirm_above_usd");
const setup = CoreSettings.machine().setting("setup.model");
const CONFIG = "/cfg/config.json";

function describerRoot(stored?: unknown) {
  const manifest = JSON.parse(
    readFileSync(
      join(REPO, "schema/manifest-examples/valid/describer.json"),
      "utf8",
    ),
  );

  manifest.name = "fake";
  manifest.settings[0].default = "fake-default";

  let reads = 0;
  const root = serveRoot({
    env: { RECOGNIZER_APP_CONFIG_DIR: "/cfg" },
    programs: {
      "recognizer-describe-fake": (call) => {
        if (call.args[0] === "manifest") {
          reads += 1;
        }

        return {
          started: true,
          status: 0,
          stdout: JSON.stringify(manifest),
          stderr: "",
        };
      },
    },
  });

  if (stored !== undefined) {
    root.io.files.writeFile(CONFIG, JSON.stringify(stored));
  }

  return { root, reads: () => reads };
}

describe("recognizer serve: settings.read", () => {
  it("never reads a manifest without with_defaults", async () => {
    const { root, reads } = describerRoot();
    const reply = await root.call("settings.read", {
      with_defaults: false,
    });

    expect(reply.ok).toEqual({
      problem: null,
      settings: {
        editor: "",
        describing: {
          batchSize: batch.default,
          confirmAboveUsd: spend.default,
          published: {},
        },
        setup: { model: setup.default },
      },
    });
    expect(reads()).toBe(0);

    await root.close();
  });

  it("settings.read returns published defaults with with_defaults", async () => {
    const { root } = describerRoot();
    const reply = await root.call("settings.read", { with_defaults: true });

    expect(reply.ok.settings.describing.published).toEqual({
      model: "fake-default",
    });

    await root.close();
  });

  it("settings.write of published model stores describing.model", async () => {
    const { root } = describerRoot();
    const current = (await root.call("settings.read", {
      with_defaults: true,
    })) as Line;
    const settings = structuredClone(current.ok.settings);

    settings.describing.published = { model: "opus" };

    await root.call("settings.write", { settings });

    expect(JSON.parse(root.io.files.readFile(CONFIG))).toEqual({
      describing: { model: "opus" },
    });

    await root.close();
  });

  it("replies with the published model default when none is stored", async () => {
    const { root, reads } = describerRoot({ describing: { batch_size: 9 } });
    const reply = await root.call("settings.read", {
      with_defaults: true,
    });

    expect(reply.ok.settings.describing).toEqual({
      batchSize: 9,
      confirmAboveUsd: spend.default,
      published: { model: "fake-default" },
    });
    expect(reads()).toBe(1);

    await root.close();
  });

  it("keeps a stored model over the published default", async () => {
    const { root, reads } = describerRoot({ describing: { model: "mine" } });
    const reply = await root.call("settings.read", {
      with_defaults: true,
    });

    expect(reply.ok.settings.describing.published.model).toBe("mine");
    expect(reads()).toBe(1);

    await root.close();
  });

  it("replies the problem for a bad stored value", async () => {
    const { root } = describerRoot({
      describing: { batch_size: (batch.maximum as number) + 1 },
    });
    const reply = await root.call("settings.read", {
      with_defaults: true,
    });

    expect(reply.ok.problem).toMatch(/^describing\.batch_size/);
    expect(reply.ok.settings).toBeNull();

    await root.close();
  });

  it("replies an error for a file that is not valid JSON", async () => {
    const { root } = describerRoot();

    root.io.files.writeFile(CONFIG, "not json");

    const reply = await root.call("settings.read", {
      with_defaults: false,
    });

    expect(reply.error).toMatch(/^config\.json is not valid JSON/);

    await root.close();
  });
});

describe("recognizer serve: settings.write", () => {
  it("settings.write then settings.read round trips the editor", async () => {
    const { root } = describerRoot();
    const current = (await root.call("settings.read", {
      with_defaults: true,
    })) as Line;
    const settings = structuredClone(current.ok.settings);

    settings.editor = "code --goto";
    settings.describing.batchSize = 6;

    const written = await root.call("settings.write", { settings });

    expect(written.ok).toEqual({ problem: null });
    expect(JSON.parse(root.io.files.readFile(CONFIG))).toEqual({
      editor: "code --goto",
      describing: { batch_size: 6 },
    });

    const reread = await root.call("settings.read", {
      with_defaults: true,
    });

    expect(reread.ok.settings.editor).toBe("code --goto");
    expect(reread.ok.settings.describing.batchSize).toBe(6);

    await root.close();
  });

  it("settings.write replies the problem for a bad value and writes nothing", async () => {
    const stored = { editor: "code" };
    const { root } = describerRoot(stored);
    const current = (await root.call("settings.read", {
      with_defaults: true,
    })) as Line;
    const settings = structuredClone(current.ok.settings);

    settings.describing.batchSize = (batch.maximum as number) + 1;

    expect(root.io.files.exists(CONFIG)).toBe(true);

    const reply = await root.call("settings.write", { settings });

    expect(reply.ok.problem).toMatch(/^describing\.batch_size/);
    expect(JSON.parse(root.io.files.readFile(CONFIG))).toEqual(stored);

    await root.close();
  });
});
