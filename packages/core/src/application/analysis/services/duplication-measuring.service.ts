import type { Digest } from "../../../domain/analysis/digest.port.js";
import { DuplicationFindings } from "../../../domain/analysis/duplication/duplication-findings.value-object.js";
import { DuplicationUnit } from "../../../domain/analysis/duplication/duplication-unit.value-object.js";
import { FunctionUnits } from "../../../domain/analysis/duplication/function-units.value-object.js";
import { GrammarCatalogue } from "../../../domain/analysis/duplication/grammar-catalogue.value-object.js";
import type { GrammarRule } from "../../../domain/analysis/duplication/grammar-rule.value-object.js";
import { RankedFindings } from "../../../domain/analysis/duplication/ranked-findings.value-object.js";
import { SourceFileName } from "../../../domain/analysis/duplication/source-file-name.value-object.js";
import type { Parsers } from "../../../domain/analysis/duplication/syntax.port.js";
import { Utf8Source } from "../../../domain/analysis/duplication/utf8-source.value-object.js";
import type { FindingsRepository } from "../../../domain/analysis/findings.repository.js";
import type { SourceFiles } from "../../../domain/analysis/source-files.port.js";
import {
  type CacheEntry,
  UnitCache,
} from "../../../domain/analysis/unit-cache.value-object.js";
import type { Warning } from "../../../domain/analysis/warning.entity.js";
import type { DuplicationSettings } from "../../../domain/duplication-settings.js";
import type { File } from "../../../domain/file.js";
import type { Repository } from "../../../domain/repository.js";
import type { Say } from "../../../domain/shared/process.port.js";
import type { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";

export interface MeasurePorts {
  readonly source: SourceFiles;
  readonly digest: Digest;
  readonly findings: Pick<
    FindingsRepository,
    "readUnitCache" | "writeUnitCache"
  >;
}

interface Tally {
  parsed: number;
  reused: number;
}

export interface DuplicationRun {
  readonly say: Say;
  readonly parsers: Parsers;
  readonly rules: readonly GrammarRule[];
}

interface Collection {
  readonly run: DuplicationRun;
  readonly catalogue: GrammarCatalogue;
  readonly root: RepositoryRoot;
  readonly hashes: ReadonlyMap<string, string>;
  readonly settings: DuplicationSettings;
  readonly cache: UnitCache | null;
  readonly next: Map<string, CacheEntry>;
  readonly tally: Tally;
}

export class DuplicationMeasuringService {
  constructor(private readonly ports: MeasurePorts) {}

  measure(
    run: DuplicationRun,
    root: RepositoryRoot,
    repository: Repository,
    settings: DuplicationSettings,
    reuse = false,
  ): Warning[] {
    let cache: UnitCache | null = null;

    if (reuse) {
      const read = this.ports.findings.readUnitCache(root);

      cache = read.cache;

      if (read.problem !== null) {
        run.say("stderr", read.problem);
      }
    }

    const collection: Collection = {
      run,
      catalogue: new GrammarCatalogue(run.rules),
      root,
      hashes: repository.scannedHashes(),
      settings,
      cache,
      next: new Map<string, CacheEntry>(),
      tally: { parsed: 0, reused: 0 },
    };
    const findings = repository.extractions.flatMap(({ language }) =>
      new DuplicationFindings(
        this.collectUnits(
          collection,
          repository.files.filter((file) => file.language === language),
        ),
        settings,
      ).all(),
    );

    if (cache !== null) {
      const { problem } = this.ports.findings.writeUnitCache(
        root,
        UnitCache.of(collection.next),
      );

      if (problem !== null) {
        run.say("stderr", problem);
      }

      const { parsed, reused } = collection.tally;

      if (parsed + reused > 0) {
        run.say(
          "stderr",
          `duplication: ${parsed} files parsed, ${reused} reused\n`,
        );
      }
    }

    return new RankedFindings(findings).ordered();
  }

  private unitsIn(
    parsers: Parsers,
    module: string,
    source: string,
    rule: GrammarRule,
    settings: DuplicationSettings,
  ): DuplicationUnit[] {
    const tree = parsers.get(rule.name)?.parse(source) ?? null;

    if (tree === null) {
      return [];
    }

    try {
      return new FunctionUnits(rule, settings, this.ports.digest.sha1Prefix).in(
        module,
        tree.rootNode,
      );
    } finally {
      tree.delete();
    }
  }

  private collectUnits(
    collection: Collection,
    files: readonly File[],
  ): DuplicationUnit[] {
    const { run, catalogue, root, hashes, settings, cache, next, tally } =
      collection;
    const units: DuplicationUnit[] = [];

    for (const module of files) {
      const rule = catalogue.ruleFor(new SourceFileName(module.path));

      if (!hashes.has(module.path) || rule === null) {
        continue;
      }

      const hash = hashes.get(module.path);
      const ruleHash = this.ports.digest.sha1Prefix(JSON.stringify(rule));
      const kept =
        cache?.reusable(module, {
          hash,
          grammar: rule.name,
          ruleHash,
          settings,
        }) ?? null;

      if (kept !== null) {
        next.set(module.path, kept);
        tally.reused += 1;
        units.push(
          ...kept.units.map((one) =>
            DuplicationUnit.fromCache(module.path, one),
          ),
        );

        continue;
      }

      let bytes: Uint8Array;

      try {
        bytes = this.ports.source.readBytes(root, module.path);
      } catch {
        continue;
      }

      const decoded = new Utf8Source(module.path, bytes);
      const source = decoded.text();

      if (source === null) {
        run.say("stderr", decoded.skipped("duplication"));

        continue;
      }

      const found = this.unitsIn(
        run.parsers,
        module.path,
        source,
        rule,
        settings,
      );

      tally.parsed += 1;
      units.push(...found);

      if (cache !== null && hash !== undefined) {
        next.set(module.path, {
          hash,
          grammar: rule.name,
          rule_hash: ruleHash,
          min_lines: settings.min_lines,
          min_nodes: settings.min_nodes,
          units: found.map((unit) => unit.cached()),
        });
      }
    }

    return DuplicationUnit.identified(units);
  }
}
