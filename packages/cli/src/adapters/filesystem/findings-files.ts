import { join } from "node:path";
import {
  type AccumulatedOverlay,
  Checkpoint,
  type CheckpointFacts,
  CommitId,
  type CommitResults,
  type CompletedRun,
  InvalidEntity,
  InvalidRequest,
  Replacement,
  RepositoryRoot,
  type RunScope,
  type SensorFindings,
  type SettleEnding,
  type StoredFindings,
  type StoredOverlay,
} from "@recognizer/core";
import type { Io } from "../../cli.js";
import { ensureCacheIgnore } from "./cache-ignore.js";
import { FilesystemFailure } from "./filesystem-failure.js";
import {
  overlayDocumentOf,
  readOverlayDocument,
  readSensorFindings,
  sensorFindingsDocument,
} from "./findings-translator.js";

export const COMMIT_RETENTION = 20;

export function commitsFolder(root: string): string {
  return join(root, RepositoryRoot.FOLDER, "cache", "commits");
}

function base(root: string, scope: RunScope): string {
  if (scope.kind === "working-tree") {
    return join(root, RepositoryRoot.FOLDER, "cache");
  }

  if (!CommitId.isFull(scope.commit)) {
    throw new InvalidEntity(
      "RunScope",
      "a commit is a full lowercase 40-character or 64-character hexadecimal id",
      scope.commit,
    );
  }

  return join(commitsFolder(root), scope.commit);
}

export function findingsFolder(
  root: string,
  scope: RunScope = { kind: "working-tree" },
): string {
  return join(base(root, scope), "findings");
}

export function findingsFile(
  root: string,
  name: string,
  scope: RunScope = { kind: "working-tree" },
): string {
  return join(findingsFolder(root, scope), `${name}.json`);
}

export function overlayFolder(
  root: string,
  scope: RunScope = { kind: "working-tree" },
): string {
  return join(base(root, scope), "overlays");
}

export function overlayFile(
  root: string,
  name: string,
  scope: RunScope = { kind: "working-tree" },
): string {
  return join(overlayFolder(root, scope), `${name}.json`);
}

export function readStoredOverlays(
  io: Io,
  root: string,
  scope: RunScope = { kind: "working-tree" },
): StoredOverlay[] {
  let names: string[];

  try {
    names = io
      .readDir(overlayFolder(root, scope))
      .filter((entry) => entry.kind === "file" && entry.name.endsWith(".json"))
      .map((entry) => entry.name.slice(0, -".json".length))
      .sort();
  } catch (error) {
    if (!FilesystemFailure.of(error).isAbsentPath()) {
      throw error;
    }

    return [];
  }

  return names.map((name): StoredOverlay => {
    let text: string;

    try {
      text = io.readFile(overlayFile(root, name, scope));
    } catch (error) {
      return { name, status: "invalid", reason: (error as Error).message };
    }

    try {
      return { name, status: "read", overlay: readOverlayDocument(text) };
    } catch (error) {
      return { name, status: "refused", reason: (error as Error).message };
    }
  });
}

export function writeFindings(
  io: Io,
  root: string,
  findings: SensorFindings,
): void {
  const target = findingsFile(root, findings.sensor.name);
  const temp = `${target}.tmp`;

  ensureCacheIgnore(io, temp);

  try {
    io.writeFile(
      temp,
      `${JSON.stringify(sensorFindingsDocument(findings), null, 2)}\n`,
    );
    io.rename(temp, target);
  } catch (error) {
    io.remove(temp);

    throw error;
  }
}

export function readStoredFindings(
  io: Io,
  root: string,
  scope: RunScope = { kind: "working-tree" },
): StoredFindings[] {
  let names: string[];

  try {
    names = io
      .readDir(findingsFolder(root, scope))
      .filter((entry) => entry.kind === "file" && entry.name.endsWith(".json"))
      .map((entry) => entry.name.slice(0, -".json".length))
      .sort();
  } catch (error) {
    if (!FilesystemFailure.of(error).isAbsentPath()) {
      throw error;
    }

    return [];
  }

  return names.map((name): StoredFindings => {
    try {
      return {
        name,
        status: "read",
        document: readSensorFindings(
          JSON.parse(io.readFile(findingsFile(root, name, scope))),
          scope.kind === "commit" ? { name, commit: scope.commit } : { name },
        ),
      };
    } catch (error) {
      return { name, status: "invalid", reason: (error as Error).message };
    }
  });
}

export function stagePair(
  io: Io,
  root: string,
  scope: RunScope,
  document: SensorFindings,
  overlay: AccumulatedOverlay | null,
): void {
  const name = document.sensor.name;
  const findings = `${findingsFile(root, name, scope)}.tmp`;
  const overlays = `${overlayFile(root, name, scope)}.tmp`;
  const text = `${JSON.stringify(sensorFindingsDocument(document), null, 2)}\n`;

  if (scope.kind === "commit" && document.modified) {
    throw new InvalidEntity(
      "SensorFindings",
      "a commit document is never modified",
      document.modified,
    );
  }

  ensureCacheIgnore(io, findings);

  try {
    io.writeFile(findings, text);

    if (overlay === null) {
      io.remove(overlays);
    } else {
      io.writeFile(
        overlays,
        `${JSON.stringify(overlayDocumentOf(document, overlay), null, 2)}\n`,
      );
    }
  } catch (error) {
    io.remove(findings);
    io.remove(overlays);

    throw error;
  }
}

function isCommitFolder(name: string): boolean {
  return CommitId.isFull(name);
}

export function readCommits(io: Io, root: string): CommitResults[] {
  let names: string[];

  try {
    names = io
      .readDir(commitsFolder(root))
      .filter(
        (entry) => entry.kind === "directory" && isCommitFolder(entry.name),
      )
      .map((entry) => entry.name)
      .sort();
  } catch (error) {
    if (!FilesystemFailure.of(error).isAbsentPath()) {
      throw error;
    }

    return [];
  }

  return names.map((commit) => {
    const scope: RunScope = { kind: "commit", commit };

    return {
      commit,
      stored: readStoredFindings(io, root, scope),
      overlays: readStoredOverlays(io, root, scope),
    };
  });
}

export function removeCommit(io: Io, root: string, commit: string): void {
  base(root, { kind: "commit", commit });
  io.removeDir(join(commitsFolder(root), commit));
}

function prune(io: Io, root: string): void {
  let folders: { name: string; at: number }[];

  try {
    folders = io
      .readDir(commitsFolder(root))
      .filter(
        (entry) => entry.kind === "directory" && isCommitFolder(entry.name),
      )
      .map((entry) => ({
        name: entry.name,
        at: io.modified?.(join(commitsFolder(root), entry.name)) ?? 0,
      }));
  } catch {
    return;
  }

  folders.sort((a, b) =>
    a.at !== b.at ? b.at - a.at : a.name < b.name ? -1 : 1,
  );

  for (const { name } of folders.slice(COMMIT_RETENTION)) {
    removeCommit(io, root, name);
  }
}

type StagedRead =
  | { facts: CheckpointFacts; refusal?: undefined }
  | { refusal: string | null; facts?: undefined };

type Staged =
  | { status: "absent" }
  | { status: "replaced" }
  | { status: "refused"; reason: string | null };

function settleStaged(
  io: Io,
  paths: { findings: string; overlays: string; name: string },
  read: (staged: string) => StagedRead,
  replacement: Replacement,
  overlay: "moves" | "leaves",
): Staged {
  const stagedFindings = `${paths.findings}.tmp`;
  const stagedOverlay = `${paths.overlays}.tmp`;

  if (!io.exists(stagedFindings)) {
    if (overlay === "moves") {
      io.remove(stagedOverlay);
    }

    return { status: "absent" };
  }

  const staged = read(stagedFindings);

  if (
    staged.refusal !== undefined ||
    !replacement.allows(
      () => storedFindings(io, paths.findings, paths.name),
      staged.facts,
    )
  ) {
    io.remove(stagedFindings);

    if (overlay === "moves") {
      io.remove(stagedOverlay);
    }

    return { status: "refused", reason: staged.refusal ?? null };
  }

  io.rename(stagedFindings, paths.findings);

  if (overlay === "moves" && io.exists(stagedOverlay)) {
    io.rename(stagedOverlay, paths.overlays);
  }

  return { status: "replaced" };
}

function pathsOf(root: string, scope: RunScope, name: string) {
  return {
    findings: findingsFile(root, name, scope),
    overlays: overlayFile(root, name, scope),
    name,
  };
}

export function settlePair(
  io: Io,
  root: string,
  scope: RunScope,
  name: string,
  ending: SettleEnding,
): "replaced" | "kept" {
  const expected =
    scope.kind === "commit" ? { name, commit: scope.commit } : { name };

  const validated = (staged: string): StagedRead => {
    try {
      return {
        facts: readSensorFindings(JSON.parse(io.readFile(staged)), expected),
      };
    } catch (error) {
      return { refusal: (error as Error).message };
    }
  };

  const result =
    ending === "checkpoint"
      ? settleStaged(
          io,
          pathsOf(root, scope, name),
          validated,
          Replacement.GUARDED,
          "moves",
        )
      : settleStaged(
          io,
          pathsOf(root, scope, name),
          validated,
          Replacement.ALWAYS,
          "moves",
        );

  if (result.status !== "replaced") {
    return "kept";
  }

  if (scope.kind === "commit") {
    prune(io, root);
  }

  return "replaced";
}

export function promotePair(
  io: Io,
  root: string,
  scope: RunScope,
  name: string,
  commit: string,
): "promoted" | "discarded" | "absent" {
  const read = (staged: string): StagedRead => {
    try {
      const incoming = readSensorFindings(JSON.parse(io.readFile(staged)), {
        name,
        commit,
      });

      return new Checkpoint(incoming).isCheckpoint()
        ? { facts: incoming }
        : { refusal: null };
    } catch {
      return { refusal: null };
    }
  };

  const result = settleStaged(
    io,
    pathsOf(root, scope, name),
    read,
    Replacement.GUARDED,
    "moves",
  );

  return result.status === "replaced"
    ? "promoted"
    : result.status === "refused"
      ? "discarded"
      : "absent";
}

export function concludePair(
  io: Io,
  root: string,
  scope: RunScope,
  name: string,
  commit: string,
): CompletedRun {
  const read = (staged: string): StagedRead => {
    let document: unknown;

    try {
      document = JSON.parse(io.readFile(staged));
    } catch (error) {
      return {
        refusal: `findings is not valid JSON: ${(error as Error).message}`,
      };
    }

    try {
      return { facts: readSensorFindings(document, { name, commit }) };
    } catch (error) {
      return { refusal: (error as Error).message };
    }
  };

  const result = settleStaged(
    io,
    pathsOf(root, scope, name),
    read,
    Replacement.ALWAYS,
    "leaves",
  );

  return result.status === "replaced"
    ? { status: "stored" }
    : result.status === "refused"
      ? { status: "invalid", reason: result.reason ?? "" }
      : { status: "absent" };
}

function storedFindings(
  io: Io,
  stored: string,
  name: string,
): SensorFindings | null {
  if (!io.exists(stored)) {
    return null;
  }

  let text: string;

  try {
    text = io.readFile(stored);
  } catch (error) {
    if (!FilesystemFailure.of(error).isAbsentPath()) {
      throw error;
    }

    return null;
  }

  let document: SensorFindings;

  try {
    document = readSensorFindings(JSON.parse(text));
  } catch (error) {
    throw new InvalidRequest([
      `${stored} is not a findings document: ${(error as Error).message}; fix or remove it`,
    ]);
  }

  return document.sensor.name === name ? document : null;
}
