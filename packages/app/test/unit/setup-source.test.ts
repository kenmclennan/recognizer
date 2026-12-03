import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SetupPort, SetupPreview } from "../../src/setup-port";
import { SetupSource } from "../../src/setup-source";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));
vi.mock("@tauri-apps/api/event", () => ({ listen: vi.fn() }));

type SetupChoices = Parameters<SetupPort["preview"]>[1];

const choices: SetupChoices = { tools: ["cargo-llvm-cov"] };
const REPLY: SetupPreview = { changes: [], dropped: [], rehearsal: [] };

describe("setupSource", () => {
  beforeEach(() => {
    vi.mocked(invoke).mockReset();
  });

  const setupSource = new SetupSource();

  it("preview names the setup run, sends no survey, and returns the setup.preview reply", async () => {
    vi.mocked(invoke).mockResolvedValueOnce({ ok: REPLY });

    const preview = await setupSource.preview("u3", choices);

    expect(invoke).toHaveBeenCalledTimes(1);
    expect(invoke).toHaveBeenCalledWith("core_call", {
      op: "setup.preview",
      args: { run: "u3", choices },
    });
    expect(preview).toEqual(REPLY);

    vi.mocked(invoke).mockResolvedValueOnce({ error: "boom" });

    await expect(setupSource.preview("u3", choices)).rejects.toThrow("boom");
  });

  it("recommend names the setup run and sends no survey", async () => {
    vi.mocked(listen).mockResolvedValueOnce(() => {});
    vi.mocked(invoke).mockResolvedValueOnce({ ok: { status: "cancelled" } });

    const read = await setupSource.recommend("u3", () => {});

    expect(invoke).toHaveBeenCalledWith("core_call", {
      op: "setup.start",
      args: { action: "recommend", run: "u3" },
    });
    expect(read).toEqual({ status: "cancelled" });
  });
});
