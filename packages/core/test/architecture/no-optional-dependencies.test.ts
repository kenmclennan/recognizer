import { describe, expect, it } from "vitest";
import {
  REPOSITORY,
  realTreeComparison,
  WORKED_EXAMPLE,
  writeTree,
} from "./fixture-tree.js";
import { noOptionalDependencies } from "./no-optional-dependencies.js";
import { SENSOR_STRUCTURE } from "./source-tree.js";

const PORT = "packages/core/src/domain/history/git.port.ts";
const ADAPTER =
  "packages/cli/src/adapters/filesystem/recorded-scans-adapter.ts";
const SERVICE = "packages/cli/src/serve/service.ts";
const VIEW = "packages/app/src/setup-modal-view.ts";

describe("no optional dependency in any constructor or factory bag", () => {
  it("reports nothing in the worked example", () => {
    expect(noOptionalDependencies(writeTree(WORKED_EXAMPLE))).toEqual([]);
  });

  it("reports an untyped default that constructs a collaborator, and a typed constructed default in a factory", () => {
    const root = writeTree({
      [ADAPTER]: [
        "export class RecordedScansAdapter {",
        "  constructor(private readonly cache = new ScanCacheAdapter()) {}",
        "}",
        "",
      ].join("\n"),
      [VIEW]: [
        "export function buildCanvasView(",
        "  actions: CanvasActions,",
        "  scheduler: Scheduler = new TimerScheduler(),",
        "  onCount = () => {},",
        ") {}",
        "",
      ].join("\n"),
    });

    expect(noOptionalDependencies(root)).toEqual([
      `${VIEW}: buildCanvasView onCount has a default: () => {}`,
      `${VIEW}: buildCanvasView scheduler has a default: Scheduler`,
      `${ADAPTER}: RecordedScansAdapter constructor cache has a default: new ScanCacheAdapter()`,
    ]);
  });

  it("reports every collaborator inside an optional nested bag, required or not", () => {
    const root = writeTree({
      [PORT]: "export interface Git { log(): string[] }\n",
      [SERVICE]: [
        "export interface ServiceOptions {",
        "  write(message: unknown): void;",
        "  adapters?: {",
        "    git?: Git;",
        "    cache: ScanCacheRepository;",
        "    limit: number;",
        "  };",
        "}",
        "export class Service {",
        "  constructor(private readonly options: ServiceOptions) {}",
        "}",
        "",
      ].join("\n"),
    });

    expect(noOptionalDependencies(root)).toEqual([
      `${SERVICE}: ServiceOptions adapters cache sits in an optional bag: ScanCacheRepository`,
      `${SERVICE}: ServiceOptions adapters git is optional: Git`,
    ]);
  });

  it("reports optional function fields in a factory's bag whatever the bag is named", () => {
    const root = writeTree({
      [VIEW]: [
        "export type SetupModalDeps = {",
        "  port: SetupPort;",
        "  now?: () => number;",
        "  reloadSensors?: () => Promise<void> | void;",
        "};",
        "export const openSetupModal = (deps: SetupModalDeps) => deps;",
        "export function mountPanels(hooks: { count?: () => number }) {}",
        "",
      ].join("\n"),
    });

    expect(noOptionalDependencies(root)).toEqual([
      `${VIEW}: SetupModalDeps now is optional: () => number`,
      `${VIEW}: SetupModalDeps reloadSensors is optional: () => Promise<void> | void`,
      `${VIEW}: mountPanels hooks count is optional: () => number`,
    ]);
  });

  it("reports nothing for required collaborators, optional data, plain functions, static methods or bags no builder takes", () => {
    const root = writeTree({
      [VIEW]: [
        "export type SetupModalDeps = {",
        "  port: SetupPort;",
        "  now: () => number;",
        "  title?: string;",
        "  limits?: { count: number };",
        "};",
        "export type Notes = { say?: () => void };",
        "export function openSetupModal(deps: SetupModalDeps, named = false) {}",
        "export function keepsFocus(boxFor: (id: string) => string = (id) => id) {}",
        "export class ListedValue {",
        "  static ofItem(item: { json?: () => string }) {}",
        "  constructor(readonly messages: string[] = []) {}",
        "}",
        "",
      ].join("\n"),
    });

    expect(noOptionalDependencies(root)).toEqual([]);
  });

  it("the real tree matches its baseline", () => {
    expect(
      realTreeComparison("no-optional-dependencies", noOptionalDependencies),
    ).toEqual({ unlisted: [], stale: [] });
  });

  it("the structure sensor's tree has none", () => {
    expect(noOptionalDependencies(REPOSITORY, [SENSOR_STRUCTURE])).toEqual([]);
  });
});
