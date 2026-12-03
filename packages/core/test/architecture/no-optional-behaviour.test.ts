import { describe, expect, it } from "vitest";
import {
  FixtureTree,
  REPOSITORY,
  RealTree,
  WORKED_EXAMPLE,
} from "./fixture-tree.js";
import { NoOptionalBehaviour } from "./no-optional-behaviour.js";
import { SENSOR_STRUCTURE } from "./source-tree.js";

const SERVICE = "packages/cli/src/serve/service.ts";
const SIGNALS = "packages/cli/src/serve/signals.ts";
const RUN = "packages/cli/src/plugin-run.ts";
const VIEW = "packages/app/src/settings-modal-view.ts";
const RUN_MODEL = "packages/app/src/scan-run-model.ts";
const ENTITY = "packages/core/src/domain/run/run.entity.ts";
const STATE = "packages/core/src/domain/run/repository-state.value-object.ts";

describe("no optional behaviour in any function, constructor or the bags they take", () => {
  it("reports the worked example's function that falls back when its collaborator is left out, whatever the function is named", () => {
    expect(
      new NoOptionalBehaviour(
        new FixtureTree(WORKED_EXAMPLE).root,
      ).violations(),
    ).toEqual(["packages/cli/src/wire.ts: make given is optional: GitAdapter"]);
  });

  it("reports an optional value whose type has a method or call signature, whatever the type is named", () => {
    const root = new FixtureTree({
      [SIGNALS]: [
        "export interface Signals {",
        "  on(signal: string, handler: () => void): void;",
        "}",
        "",
      ].join("\n"),
      [SERVICE]: [
        'import type { Signals } from "./signals.js";',
        "export interface Polls { activeMs: number; idleMs: number }",
        "export interface ServiceOptions {",
        "  signals?: Signals;",
        "  polls?: Polls;",
        "  backstopMs?: number;",
        "}",
        "export class Service {",
        "  constructor(private readonly options: ServiceOptions) {}",
        "}",
        "",
      ].join("\n"),
    }).root;

    expect(new NoOptionalBehaviour(root).violations()).toEqual([
      `${SERVICE}: ServiceOptions signals is optional: Signals`,
    ]);
  });

  it("reads every function's parameters and bags, not only factories, and optional methods in a nested bag", () => {
    const root = new FixtureTree({
      [RUN]: [
        "export interface RunOptions { onStdoutLine?: (line: string) => void }",
        "export function runPlugin(",
        "  name: string,",
        "  onEvent?: (name: string, event: unknown) => void,",
        ") {}",
        "export const spawnAsync = (command: string, options: RunOptions) => command;",
        "",
      ].join("\n"),
      [VIEW]: [
        "export type SettingsModalDeps = {",
        "  sensors: { sensorList?(): Promise<string[]>; title?: string };",
        "};",
        "export function openSettingsModal(deps: SettingsModalDeps) {}",
        "",
      ].join("\n"),
    }).root;

    expect(new NoOptionalBehaviour(root).violations()).toEqual([
      `${VIEW}: SettingsModalDeps sensors sensorList is optional: sensorList?(): Promise<string[]>`,
      `${RUN}: RunOptions onStdoutLine is optional: (line: string) => void`,
      `${RUN}: runPlugin onEvent is optional: (name: string, event: unknown) => void`,
    ]);
  });

  it("reports nothing for required behaviour, optional plain data, or a data type sharing a name with a behaviour type elsewhere", () => {
    const root = new FixtureTree({
      [RUN_MODEL]:
        "export type RunView = { display: (name: string) => string };\n",
      [ENTITY]: "export interface RunView { readonly id: string }\n",
      [STATE]: [
        'import type { RunView } from "./run.entity.js";',
        "export type StateParts = { run: RunView | null };",
        "export class RepositoryState {",
        "  constructor(parts?: StateParts) {}",
        "}",
        "",
      ].join("\n"),
      [VIEW]: [
        "export function toElk(",
        "  measure: (text: string) => number,",
        "  noted: ReadonlySet<string> = new Set(),",
        "  limit?: number,",
        "  named = false,",
        ") {}",
        "",
      ].join("\n"),
    }).root;

    expect(new NoOptionalBehaviour(root).violations()).toEqual([]);
  });

  it("the real tree matches its baseline", () => {
    expect(
      new RealTree().comparison("no-optional-behaviour", (root) =>
        new NoOptionalBehaviour(root).violations(),
      ),
    ).toEqual({ unlisted: [], stale: [] });
  });

  it("the structure sensor's tree has none", () => {
    expect(
      new NoOptionalBehaviour(REPOSITORY, [SENSOR_STRUCTURE]).violations(),
    ).toEqual([]);
  });
});
