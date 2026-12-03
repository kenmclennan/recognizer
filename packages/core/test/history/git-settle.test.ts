import { describe, expect, it } from "vitest";
import {
  BeginGitWatchUseCase,
  EndGitWatchUseCase,
  type Git,
  GitSettle,
  LimiterService,
  PollGitWatchUseCase,
  RepositoryRoot,
  WindowId,
} from "../../src/index.js";
import { FakeGit } from "../fakes/fake-git.js";
import { FakeScanWindows } from "../fakes/fake-scan-windows.js";

interface WatchPorts {
  readonly git: Git;
  readonly limiter: LimiterService;
}

const beginGitWatch = (
  ports: WatchPorts,
  windows: FakeScanWindows<WindowId>,
  window: string,
  root: string,
) =>
  new BeginGitWatchUseCase(ports, windows).execute(
    WindowId.of(window),
    RepositoryRoot.of(root),
  );
const pollGitWatch = (
  ports: WatchPorts,
  windows: FakeScanWindows<WindowId>,
  window: string,
  root: string,
) =>
  new PollGitWatchUseCase(ports, windows).execute(
    WindowId.of(window),
    RepositoryRoot.of(root),
  );
const endGitWatch = (windows: FakeScanWindows<WindowId>, window: string) =>
  new EndGitWatchUseCase(windows).execute(WindowId.of(window));

function polled(last: string, polls: string[]): boolean[] {
  let state = GitSettle.from(last);

  return polls.map((next) => {
    state = state.poll(next);

    return state.settled;
  });
}

function settle(last: string, polls: string[]): number | null {
  const at = polled(last, polls).indexOf(true);

  return at === -1 ? null : at;
}

describe("GitSettle", () => {
  it("snapshot changed is false for equal snapshots and true otherwise", async () => {
    const git = new FakeGit(null);
    const windows = new FakeScanWindows<WindowId>();
    const ports = { git, limiter: new LimiterService(4) };

    await beginGitWatch(ports, windows, "w-1", "/r");

    expect(await pollGitWatch(ports, windows, "w-1", "/r")).toEqual({
      changed: false,
    });

    git.state = "state-1";

    expect(await pollGitWatch(ports, windows, "w-1", "/r")).toEqual({
      changed: false,
    });
    expect(await pollGitWatch(ports, windows, "w-1", "/r")).toEqual({
      changed: true,
    });

    endGitWatch(windows, "w-1");

    expect(await pollGitWatch(ports, windows, "w-1", "/r")).toEqual({
      changed: false,
    });
  });

  it("settle emits nothing while the snapshot is unchanged", () => {
    expect(settle("a", ["a", "a", "a"])).toBeNull();
  });

  it("settle emits at the poll that sees the change unchanged", () => {
    expect(settle("a", ["b", "b"])).toBe(1);
  });

  it("settle emits on the bound when every poll changes", () => {
    expect(settle("a", "bcdefghijklmnop".split(""))).toBe(8);
  });

  it("settle does not emit one poll before the bound", () => {
    expect(settle("a", "bcdefghi".split(""))).toBeNull();
  });

  it("settle emits again for a second change", () => {
    expect(polled("a", ["b", "b", "b", "c", "c"])).toEqual([
      false,
      true,
      false,
      false,
      true,
    ]);
  });
});
