import { describe, expect, it } from "vitest";
import {
  FixtureTree,
  REPOSITORY,
  RealTree,
  WORKED_EXAMPLE,
} from "./fixture-tree.js";
import { NoOptionalCollaborators } from "./no-optional-collaborators.js";
import { SENSOR_STRUCTURE } from "./source-tree.js";

const PORT = "packages/core/src/domain/describing/describer.port.ts";
const SERVICE =
  "packages/core/src/application/describing/services/describe.service.ts";

describe("no optional or defaulted collaborator", () => {
  it("reports nothing in the worked example, whose optional values sit outside constructors, ports and requests", () => {
    expect(
      new NoOptionalCollaborators(
        new FixtureTree(WORKED_EXAMPLE).root,
      ).violations(),
    ).toEqual([]);
  });

  it("reports optional and defaulted collaborators in constructors, ports bags, inputs, requests and port methods", () => {
    const root = new FixtureTree({
      [PORT]: [
        "export interface Describer {",
        "  open(root: string, say?: Say): Session;",
        "  close: (session?: Session) => void;",
        "}",
        "export interface Session { readSource(path: string): string }",
        "export type Say = (text: string) => void;",
        "",
      ].join("\n"),
      [SERVICE]: [
        "export interface DescribePorts {",
        "  readonly describer?: Describer;",
        "  readonly clock: ClockPort | undefined;",
        "}",
        "export interface DescribeRequest {",
        "  readonly confirm?: (cost: number) => Promise<boolean>;",
        "}",
        "export type SetupInput = { stop?: StopPort } & { name: string };",
        "export class DescribeService {",
        "  constructor(",
        "    private readonly ports: DescribePorts,",
        "    private readonly say: Say = () => {},",
        "    private readonly adapters: { files?: FilesAdapter } = {},",
        "  ) {}",
        "}",
        "",
      ].join("\n"),
    }).root;

    expect(new NoOptionalCollaborators(root).violations()).toEqual([
      `${SERVICE}: DescribePorts clock is optional: ClockPort | undefined`,
      `${SERVICE}: DescribePorts describer is optional: Describer`,
      `${SERVICE}: DescribeRequest confirm is optional: (cost: number) => Promise<boolean>`,
      `${SERVICE}: DescribeService constructor adapters files is optional: FilesAdapter`,
      `${SERVICE}: DescribeService constructor say has a default: Say`,
      `${SERVICE}: SetupInput stop is optional: StopPort`,
      `${PORT}: Describer.close session is optional: Session`,
      `${PORT}: Describer.open say is optional: Say`,
    ]);
  });

  it("reports nothing for required or nullable collaborators, optional plain data, or optional values outside the checked places", () => {
    const root = new FixtureTree({
      [PORT]: [
        "export interface Describer {",
        "  open(root: string, lock: Lock | null, limit?: number): Session;",
        "}",
        "export interface Limits { readonly count: number }",
        "export interface Session { readSource(path: string): string }",
        "",
      ].join("\n"),
      [SERVICE]: [
        "export interface DescribePorts {",
        "  readonly describer: Describer;",
        "  readonly limits?: Limits;",
        "}",
        "export interface DescribeRequest {",
        "  readonly confirm: (cost: number) => Promise<boolean>;",
        "  readonly message?: string;",
        "  readonly repository?: Repository;",
        "}",
        "export interface Notes { readonly say?: Say }",
        "export class InvalidEntity {",
        "  constructor(readonly messages: string[] = [], count?: number) {}",
        "  run(say?: Say, reader: Reader = () => 1) {}",
        "}",
        "export type Say = (text: string) => void;",
        "",
      ].join("\n"),
    }).root;

    expect(new NoOptionalCollaborators(root).violations()).toEqual([]);
  });

  it("the real tree matches its baseline", () => {
    expect(
      new RealTree().comparison("no-optional-collaborators", (root) =>
        new NoOptionalCollaborators(root).violations(),
      ),
    ).toEqual({ unlisted: [], stale: [] });
  });

  it("the structure sensor's tree has none", () => {
    expect(
      new NoOptionalCollaborators(REPOSITORY, [SENSOR_STRUCTURE]).violations(),
    ).toEqual([]);
  });
});
