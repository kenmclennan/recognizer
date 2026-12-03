import { resolve } from "node:path";
import { parseArgs } from "node:util";
import {
  DiscoverPluginsUseCase,
  describerInEffect,
  type FileKind,
  type FindingNote,
  findingsByModuleFrom,
  findMatches,
  folderOf,
  listModules,
  MemberTokens,
  MODULE_SORTS,
  type ModuleSort,
  PublishedPrinciples,
  type Repository,
  type SensorResults,
  type ShownMemberFacts,
  showModule,
} from "@recognizer/core";
import { documentKind } from "./adapters/filesystem/scan-translator.js";
import type { Io } from "./cli.js";
import type { ConfigRead } from "./config.js";
import { describingFor } from "./describing-container.js";
import { InputError } from "./errors.js";
import { metricsLine, metricsTable } from "./folder-metrics.js";
import { freshScans } from "./freshness.js";
import { loadFindings } from "./load-findings.js";
import { manifestPorts } from "./manifest-ports.js";

interface Loaded {
  root: string;
  json: boolean;
  repository: Repository;
  values: Record<string, string | boolean | undefined>;
  positionals: string[];
  results?: SensorResults;
}

function load(
  argv: string[],
  io: Io,
  read: ConfigRead,
  usage: string,
  arity: number,
  extra: Record<string, { type: "string" | "boolean" }>,
): Loaded {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    strict: true,
    options: {
      json: { type: "boolean" },
      repository: { type: "string" },
      ...extra,
    },
  });

  if (positionals.length !== arity) {
    throw new InputError([`usage: ${usage}`]);
  }

  const root = resolve((values.repository as string | undefined) ?? ".");
  const { repository } = freshScans(io, root, read);

  return {
    root,
    json: values.json === true,
    repository,
    values,
    positionals,
  };
}

function resultsOf(loaded: Loaded, io: Io): SensorResults {
  loaded.results ??= loadFindings(io, loaded.root, loaded.repository);

  return loaded.results;
}

function findingsOf(loaded: Loaded, io: Io): Map<string, FindingNote[]> {
  return findingsByModuleFrom(
    resultsOf(loaded, io).documents,
    PublishedPrinciples.of(
      new DiscoverPluginsUseCase(manifestPorts(io)).discover(["sensor"])
        .plugins,
    ).merged(),
  );
}

function measuredFields(results: SensorResults) {
  return {
    measured: results.measured,
    not_measured: results.notMeasured,
    unmeasured_parts: results.unmeasuredParts,
  };
}

function row(parts: (string | number | undefined)[]): string {
  return parts.filter((part) => part !== undefined).join("  ");
}

function plural(count: number, word: string): string {
  return `${count} ${word}${count === 1 ? "" : "s"}`;
}

function displayKind(kind: FileKind | undefined): string {
  return kind === undefined ? "module" : documentKind(kind);
}

function print(io: Io, loaded: Loaded, document: unknown, text: string[]) {
  io.stdout(
    loaded.json
      ? `${JSON.stringify(document, null, 2)}\n`
      : `${text.join("\n")}\n`,
  );
}

const FIND_USAGE = "recognizer find <text> [--repository <dir>] [--json]";

export function runFind(argv: string[], io: Io): number {
  const loaded = load(argv, io, [], FIND_USAGE, 1, {});
  const text = loaded.positionals[0] as string;
  const found = findMatches(loaded.repository, text);
  const modules = found.files.map(({ path, kind }) => ({
    id: path,
    kind: documentKind(kind),
  }));
  const members = found.members;

  const lines = [
    `${plural(modules.length, "file")}, ${plural(members.length, "member")} matched`,
  ];

  if (modules.length > 0) {
    lines.push("files", ...modules.map((module) => `  ${module.id}`));
  }

  if (members.length > 0) {
    lines.push(
      "members",
      ...members.map(
        (member) =>
          `  ${member.module}::${member.name}${member.kind === undefined ? "" : `  ${member.kind}`}${member.line === undefined ? "" : `  line ${member.line}`}`,
      ),
    );
  }

  print(io, loaded, { text, modules, members }, lines);

  return 0;
}

interface ShownMember {
  name: string;
  kind?: string;
  line?: number;
  visibility: string;
  signature: string;
  fields?: { signature: string; line: number; private: boolean }[];
  methods?: { signature: string; line?: number; private: boolean }[];
}

function shownMember(
  facts: ShownMemberFacts,
  edges: Parameters<typeof MemberTokens.ofMember>[1],
): ShownMember {
  const { member } = facts;

  return {
    name: member.name,
    kind: member.kind,
    line: member.line,
    visibility: facts.visibility,
    signature: (
      MemberTokens.ofMember(member, edges) ??
      new MemberTokens([{ text: member.name, role: "name" }])
    ).text(),
    ...(facts.fields === undefined
      ? {}
      : {
          fields: facts.fields.map((field) => ({
            signature: MemberTokens.ofField(field).text(),
            line: field.line,
            private: field.private,
          })),
        }),
    ...(facts.methods === undefined
      ? {}
      : {
          methods: facts.methods.map((method) => ({
            signature: MemberTokens.ofMethod(method).text(),
            line: method.line,
            private: method.private === true,
          })),
        }),
  };
}

function tableSignature(member: ShownMember): string {
  const lead = `${member.kind} `;

  return member.kind !== undefined && member.signature.startsWith(lead)
    ? member.signature.slice(lead.length)
    : member.signature;
}

const SHOW_USAGE =
  "recognizer show <module> [--private] [--repository <dir>] [--json]";

function showFolder(loaded: Loaded, io: Io, id: string): number {
  const folder = id.replace(/\/+$/, "");
  const results = resultsOf(loaded, io);
  const rows = results.coupling.folders;

  if (rows === null) {
    const files = loaded.repository.files.filter(
      (file) => folderOf(file.path) === folder,
    );

    if (files.length === 0) {
      throw new InputError([`no such file: ${id}`]);
    }

    print(
      io,
      loaded,
      {
        folder,
        metrics: null,
        line: null,
        ...measuredFields(results),
      },
      [`${folder}  folder  ${plural(files.length, "file")}`],
    );

    return 0;
  }

  const found = rows.find((one) => one.id === folder);

  if (found === undefined) {
    throw new InputError([`no such file: ${id}`]);
  }

  const count = loaded.repository.files.filter(
    (file) => folderOf(file.path) === folder,
  ).length;
  const lines = [
    `${found.id}  folder  ${plural(count, "file")}`,
    metricsLine(found),
    ...metricsTable(found).map(([name, value]) => `${name}: ${value}`),
  ];

  print(
    io,
    loaded,
    {
      folder: found.id,
      metrics: found,
      line: metricsLine(found),
      ...measuredFields(results),
    },
    lines,
  );

  return 0;
}

export function runShow(argv: string[], io: Io): number {
  const loaded = load(argv, io, ["sensors"], SHOW_USAGE, 1, {
    private: { type: "boolean" },
  });
  const id = loaded.positionals[0] as string;

  const shownModule = showModule(
    loaded.repository,
    id,
    loaded.values.private === true,
  );

  if (shownModule === undefined) {
    return showFolder(loaded, io, id);
  }

  const shown = shownModule.members.map((one) =>
    shownMember(one, shownModule.edges),
  );
  const hidden = shownModule.hidden;
  const counts = { uses: shownModule.uses, usedBy: shownModule.usedBy };
  const found = describerInEffect(manifestPorts(io));
  const responsibility = describingFor(io).readResponsibility({
    root: loaded.root,
    repository: loaded.repository,
    id,
    describer:
      found === null || "unreadable" in found
        ? null
        : {
            describerRef: true,
            command: found.command,
            version: found.version,
          },
  });
  const findings = findingsOf(loaded, io).get(id) ?? [];
  const kind = displayKind(shownModule.kind);
  const document = {
    module: id,
    kind,
    uses: counts.uses,
    usedBy: counts.usedBy,
    responsibility,
    members: shown,
    hiddenPrivate: hidden,
    findings,
    ...measuredFields(resultsOf(loaded, io)),
  };
  const lines = [
    `${id}  ${kind}  uses ${counts.uses}  used by ${counts.usedBy}`,
    `responsibility:${responsibility.status === "current" ? "" : ` [${responsibility.status}]`} ${responsibility.line ?? ""}`.trimEnd(),
  ];

  if (responsibility.status === "missing") {
    lines.push(`run recognizer describe ${id} to write it`);
  }

  for (const member of shown) {
    lines.push(
      row([
        member.line,
        member.visibility,
        member.kind,
        tableSignature(member),
      ]),
    );

    for (const field of member.fields ?? []) {
      lines.push(
        `    ${row([field.line, field.private ? "private" : "public", "field", field.signature])}`,
      );
    }

    for (const method of member.methods ?? []) {
      lines.push(
        `    ${row([method.line, method.private ? "private" : "public", "method", method.signature])}`,
      );
    }
  }

  if (hidden > 0) {
    lines.push(`${hidden} private hidden`);
  }

  if (findings.length === 0) {
    lines.push("no findings");
  } else {
    lines.push(
      "findings:",
      ...findings.map(
        (finding) => `  ${finding.severity}  ${finding.text}  (${finding.why})`,
      ),
    );
  }

  print(io, loaded, document, lines);

  return 0;
}

const MODULES_USAGE =
  "recognizer modules [--folder <path>] [--findings] [--min-uses <n>] [--min-used-by <n>] [--sort <id|uses|used-by|findings>] [--reverse] [--limit <n>] [--repository <dir>] [--json]";

function integer(raw: unknown, flag: string, minimum: number): number | null {
  if (raw === undefined) {
    return null;
  }

  if (typeof raw !== "string" || !/^\d+$/.test(raw) || Number(raw) < minimum) {
    throw new InputError([`${flag} must be an integer >= ${minimum}: ${raw}`]);
  }

  return Number(raw);
}

export function runModules(argv: string[], io: Io): number {
  const loaded = load(argv, io, ["sensors"], MODULES_USAGE, 0, {
    folder: { type: "string" },
    findings: { type: "boolean" },
    "min-uses": { type: "string" },
    "min-used-by": { type: "string" },
    sort: { type: "string" },
    reverse: { type: "boolean" },
    limit: { type: "string" },
  });
  const { values } = loaded;
  const minUses = integer(values["min-uses"], "--min-uses", 0);
  const minUsedBy = integer(values["min-used-by"], "--min-used-by", 0);
  const limit = integer(values.limit, "--limit", 1);
  const sort = (values.sort ?? "id") as ModuleSort;

  if (!MODULE_SORTS.includes(sort)) {
    throw new InputError([
      `--sort must be one of ${MODULE_SORTS.join(", ")}: ${values.sort}`,
    ]);
  }

  const findings = findingsOf(loaded, io);
  const listing = listModules(loaded.repository, findings, {
    folder: values.folder as string | undefined,
    withFindings: values.findings === true,
    minUses,
    minUsedBy,
    sort,
    reverse: values.reverse === true,
    limit,
  });
  const rows = listing.rows.map((one) => ({
    id: one.id,
    kind: displayKind(one.kind),
    uses: one.uses,
    usedBy: one.usedBy,
    findings: one.findings,
  }));
  const lines = [
    `${rows.length} of ${listing.total} files`,
    ...rows.map(
      (row) =>
        `${row.id}  ${row.kind}  uses ${row.uses}  used by ${row.usedBy}  findings ${row.findings}`,
    ),
  ];

  print(
    io,
    loaded,
    {
      total: listing.total,
      count: rows.length,
      modules: rows,
      ...measuredFields(resultsOf(loaded, io)),
    },
    lines,
  );

  return 0;
}
