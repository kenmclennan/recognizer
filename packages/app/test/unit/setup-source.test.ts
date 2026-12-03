import { invoke } from "@tauri-apps/api/core";
import { beforeEach, describe, expect, it, vi } from "vitest";
import loom from "../../../../schema/setup-survey-examples/valid/loom.json";
import type { SetupPort, SetupPreview } from "../../src/setup-port";
import { SetupSource } from "../../src/setup-source";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));
vi.mock("@tauri-apps/api/event", () => ({ listen: vi.fn() }));

type Survey = Parameters<SetupPort["preview"]>[0];
type SetupChoices = Parameters<SetupPort["preview"]>[1];

const survey = loom as unknown as Survey;
const choices: SetupChoices = { tools: ["cargo-llvm-cov"] };
const REPLY: SetupPreview = { changes: [], dropped: [], rehearsal: [] };

describe("setupSource", () => {
  beforeEach(() => {
    vi.mocked(invoke).mockReset();
  });

  const setupSource = new SetupSource();

  it("preview sends the survey and choices as setup.preview and returns the reply", async () => {
    vi.mocked(invoke).mockResolvedValueOnce({ ok: REPLY });

    const preview = await setupSource.preview(survey, choices);

    expect(invoke).toHaveBeenCalledTimes(1);
    expect(invoke).toHaveBeenCalledWith("core_call", {
      op: "setup.preview",
      args: { survey, choices },
    });
    expect(preview).toEqual(REPLY);

    vi.mocked(invoke).mockResolvedValueOnce({ error: "boom" });

    await expect(setupSource.preview(survey, choices)).rejects.toThrow("boom");
  });
});
