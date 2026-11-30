import { resolve } from "node:path";
import {
  clearRecentFolders,
  forgetRecentFolder,
  readRecentViews,
  readScanTicks,
  recentFolders,
  recordRecentFolder,
  recordRecentView,
  type ScanTicksWrite,
  type StoredScanTicks,
  writeScanTicks,
} from "@recognizer/core";
import { RecentFoldersAdapter } from "../adapters/filesystem/recent-folders-adapter.js";
import { RecentViewsAdapter } from "../adapters/filesystem/recent-views-adapter.js";
import { ScanTicksAdapter } from "../adapters/filesystem/scan-ticks-adapter.js";
import type { Io } from "../cli.js";
import { text } from "./wire.js";

export function recentFoldersReply(
  io: Io,
  op: "read" | "record" | "forget" | "clear",
  args: Record<string, unknown>,
): { folders: string[] } {
  const repository = new RecentFoldersAdapter(io);

  switch (op) {
    case "read":
      return { folders: recentFolders(repository) };
    case "record":
      return { folders: recordRecentFolder(repository, text(args, "folder")) };
    case "forget":
      return { folders: forgetRecentFolder(repository, text(args, "folder")) };
    case "clear":
      return { folders: clearRecentFolders(repository) };
  }
}

export function recentViewsReadReply(
  io: Io,
  args: Record<string, unknown>,
): { views: string[] } {
  return {
    views: readRecentViews(
      new RecentViewsAdapter(io),
      resolve(text(args, "repository")),
    ),
  };
}

export function recentViewsRecordReply(
  io: Io,
  args: Record<string, unknown>,
): null {
  recordRecentView(
    new RecentViewsAdapter(io),
    resolve(text(args, "repository")),
    text(args, "name"),
  );

  return null;
}

export function ticksReadReply(
  io: Io,
  args: Record<string, unknown>,
): StoredScanTicks {
  return readScanTicks(
    new ScanTicksAdapter(io),
    resolve(text(args, "repository")),
  );
}

export function ticksWriteReply(io: Io, args: Record<string, unknown>): null {
  writeScanTicks(new ScanTicksAdapter(io), resolve(text(args, "repository")), {
    describe: args.describe,
    analysis: args.analysis,
    ticked: args.ticked,
    onlyView: args.onlyView,
    suites: args.suites,
    folds: args.folds,
  } as ScanTicksWrite);

  return null;
}
