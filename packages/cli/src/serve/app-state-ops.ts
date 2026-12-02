import { resolve } from "node:path";
import {
  ClearRecentFoldersUseCase,
  ForgetRecentFolderUseCase,
  ListRecentFoldersUseCase,
  ReadRecentViewsUseCase,
  ReadScanTicksUseCase,
  RecordRecentFolderUseCase,
  RecordRecentViewUseCase,
  type ScanTicksWrite,
  type StoredScanTicks,
  WriteScanTicksUseCase,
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
      return { folders: new ListRecentFoldersUseCase(repository).execute() };
    case "record":
      return {
        folders: new RecordRecentFolderUseCase(repository).execute(
          text(args, "folder"),
        ),
      };
    case "forget":
      return {
        folders: new ForgetRecentFolderUseCase(repository).execute(
          text(args, "folder"),
        ),
      };
    case "clear":
      return { folders: new ClearRecentFoldersUseCase(repository).execute() };
  }
}

export function recentViewsReadReply(
  io: Io,
  args: Record<string, unknown>,
): { views: string[] } {
  return {
    views: new ReadRecentViewsUseCase(new RecentViewsAdapter(io)).execute(
      resolve(text(args, "repository")),
    ),
  };
}

export function recentViewsRecordReply(
  io: Io,
  args: Record<string, unknown>,
): null {
  new RecordRecentViewUseCase(new RecentViewsAdapter(io)).execute(
    resolve(text(args, "repository")),
    text(args, "name"),
  );

  return null;
}

export function ticksReadReply(
  io: Io,
  args: Record<string, unknown>,
): StoredScanTicks {
  return new ReadScanTicksUseCase(new ScanTicksAdapter(io)).execute(
    resolve(text(args, "repository")),
  );
}

export function ticksWriteReply(io: Io, args: Record<string, unknown>): null {
  new WriteScanTicksUseCase(new ScanTicksAdapter(io)).execute(
    resolve(text(args, "repository")),
    {
      describe: args.describe,
      ticked: args.ticked,
      onlyView: args.onlyView,
      suites: args.suites,
      folds: args.folds,
    } as ScanTicksWrite,
  );

  return null;
}
