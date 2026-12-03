import type {
  SelectionStandings,
  SensorFindings,
  Violation,
} from "@recognizer/core";
import {
  type FindingNote,
  type PolicyProblem,
  PolicyProblems,
  ViolatedRuleText,
} from "recognizer";
import type { Loaded } from "./scan-loading";
import type { FolderNode, TreeNode } from "./tree-model";

export type { FindingNote };

export type Disc = "red" | "amber" | "grey" | "green";

export type Health = {
  documents: SensorFindings[];
  hidden: SensorFindings[];
  disc: (id: string) => Disc;
  folderDisc: (path: string) => Disc;
  lines: (id: string) => string[];
  findings: (id: string) => readonly FindingNote[];
  selections: SelectionStandings;
  notices: string[];
  policyProblems: PolicyProblem[];
};

export type NodeHealth = { disc: Disc; hover: string };

const MAX_HOVER_LINES = 10;

export function violationLine(violation: Violation): string {
  return `violation: ${violation.text()} (${new ViolatedRuleText(violation.rule).text()})`;
}

export function computeHealth(
  loaded: Pick<
    Loaded,
    | "repository"
    | "policy"
    | "findings"
    | "split"
    | "standing"
    | "folders"
    | "selections"
  > &
    Partial<Pick<Loaded, "baselineProblem">>,
): Health {
  const notices: string[] = [];

  if (loaded.baselineProblem != null) {
    notices.push(`baseline: ${loaded.baselineProblem}`);
  }

  const documents: SensorFindings[] = [];
  const hidden: SensorFindings[] = [];

  for (const document of loaded.findings) {
    const { visible, hidden: drop } = loaded.split[document.sensor.name];

    documents.push({ ...document, findings: visible });

    if (drop.length > 0) {
      hidden.push({ ...document, findings: drop });
    }
  }

  const findingsOf = (id: string) => loaded.standing[id]?.findings ?? [];
  const linesOf = (id: string) =>
    findingsOf(id).map((finding) =>
      finding.severity === "violation"
        ? `violation: ${finding.text} (${finding.why})`
        : finding.text,
    );

  return {
    documents,
    hidden,
    disc: (id) => loaded.standing[id]?.disc ?? "grey",
    folderDisc: (path) => loaded.folders[path] ?? "grey",
    lines: linesOf,
    findings: findingsOf,
    selections: loaded.selections,
    notices,
    policyProblems: new PolicyProblems(
      loaded.repository,
      loaded.policy,
    ).found(),
  };
}

function hoverText(lines: string[], fallback: string): string {
  if (lines.length === 0) {
    return fallback;
  }

  const shown = lines.slice(0, MAX_HOVER_LINES);
  const rest = lines.length - shown.length;

  return [...shown, ...(rest > 0 ? [`and ${rest} more`] : [])].join("\n");
}

type Entry = { path: string; line: string };

function walk(
  node: TreeNode,
  health: Health,
  into: Map<string, NodeHealth>,
): { disc: Disc; entries: Entry[] } {
  if (node.kind === "file") {
    const disc = health.disc(node.path);
    const lines = health.lines(node.path);
    const fallback = disc === "grey" ? "not measured" : "no findings";

    into.set(node.path, { disc, hover: hoverText(lines, fallback) });

    return { disc, entries: lines.map((line) => ({ path: node.name, line })) };
  }

  const entries: Entry[] = [];

  for (const child of node.children) {
    const result = walk(child, health, into);

    for (const entry of result.entries) {
      entries.push({
        path:
          child.kind === "file" ? entry.path : `${child.name}/${entry.path}`,
        line: entry.line,
      });
    }
  }

  const disc = health.folderDisc(node.path);
  const fallback =
    disc === "grey" ? "some files are not measured" : "no findings";
  const lines = entries.map((entry) => `${entry.path}: ${entry.line}`);

  into.set(node.path, { disc, hover: hoverText(lines, fallback) });

  return { disc, entries };
}

export function describeTree(
  root: FolderNode,
  health: Health,
): Map<string, NodeHealth> {
  const into = new Map<string, NodeHealth>();

  walk(root, health, into);

  return into;
}
