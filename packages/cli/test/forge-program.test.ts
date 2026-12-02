import { ListPullRequestsUseCase, RepositoryRoot } from "@recognizer/core";
import { describe, expect, it } from "vitest";
import { FakeIo } from "./support/fake-io.js";
import {
  type ForgePullRequest,
  type ForgeState,
  forgePorts,
  forgeProgram,
} from "./support/forge-program.js";

const PULL: ForgePullRequest = {
  number: 9,
  title: "Gift cards",
  headRefName: "feature/x",
  headRefOid: "f".repeat(40),
  author: { login: "lc" },
  updatedAt: "2026-11-10T10:00:00Z",
  isDraft: false,
  statusCheckRollup: [],
};

const OTHER: ForgePullRequest = { ...PULL, number: 10, title: "Docs only" };

function reply(state: ForgeState | null) {
  const io = new FakeIo();

  if (state !== null) {
    io.install("gh", forgeProgram(state));
  }

  return new ListPullRequestsUseCase(forgePorts(io)).execute(
    RepositoryRoot.of("/repo"),
  );
}

describe("the fake gh program", () => {
  it("answers pr list as gh does", async () => {
    const found = await reply({ pullRequests: [PULL, OTHER] });

    expect(found.status).toBe("ok");
    expect(found.rows.map((row) => row.number)).toEqual([9, 10]);
    expect(found.rows[0]?.title).toBe("Gift cards");
    expect(found.skipped).toBe(0);
  });

  it("answers a signed-out gh as classifyForge reads it", async () => {
    const found = await reply({ mode: "signed-out" });

    expect(found.status).toBe("signed-out");
    expect(found.detail).toContain("gh auth login");
    expect(found.rows).toEqual([]);
  });

  it("answers a failing gh with its stderr", async () => {
    const found = await reply({ mode: "failed", detail: "rate limited" });

    expect(found.status).toBe("failed");
    expect(found.detail).toBe("rate limited");
  });

  it("is missing when no gh program is installed", async () => {
    expect((await reply(null)).status).toBe("missing");
    expect((await reply({ mode: "missing" })).status).toBe("missing");
  });
});
