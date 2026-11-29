import {
  Finding,
  type FindingDependency,
  type FindingMember,
} from "../../src/index.js";

export type FindingLiteral = { [key: string]: unknown };

function given<K extends string, V>(key: K, value: V | undefined) {
  return value === undefined ? {} : ({ [key]: value } as { [P in K]: V });
}

type Evidence = {
  modules: string[];
  edges?: {
    from: string;
    to: string;
    kind?: string;
    lines?: number[];
    rules?: Record<string, string>[];
  }[];
  members?: {
    module: string;
    name: string;
    file?: string;
    lines?: [number, number];
    test_files?: string[];
  }[];
  measures?: Record<string, number>;
  test_importers?: { file: string; names: string[] }[];
};

function ruleOf(rule: Record<string, string>) {
  if (rule.type === "level") {
    return {
      type: "level" as const,
      fromLevel: rule.from_level as string,
      toLevel: rule.to_level as string,
    };
  }

  if (rule.type === "uses") {
    return {
      type: "uses" as const,
      fromComponent: rule.from_component as string,
      toComponent: rule.to_component as string,
    };
  }

  return { type: "forbid" as const, pattern: rule.pattern as string };
}

export function findingOfLiteral(record: FindingLiteral): Finding {
  const evidence = record.evidence as Evidence;

  return Finding.stored({
    id: record.id as string,
    kind: record.kind as string,
    severity: record.severity as "violation" | "warning",
    principle: record.principle as string,
    summary: record.summary as string,
    files: evidence.modules,
    ...given(
      "dependencies",
      evidence.edges?.map(
        (edge): FindingDependency => ({
          from: edge.from,
          to: edge.to,
          ...given("kind", edge.kind),
          ...given("lines", edge.lines),
          ...given("rules", edge.rules?.map(ruleOf)),
        }),
      ),
    ),
    ...given(
      "members",
      evidence.members?.map(
        (member): FindingMember => ({
          file: member.module,
          name: member.name,
          ...given("sourceFile", member.file),
          ...given("lines", member.lines),
          ...given("testFiles", member.test_files),
        }),
      ),
    ),
    ...given("measures", evidence.measures),
    ...given("testImporters", evidence.test_importers),
  });
}
