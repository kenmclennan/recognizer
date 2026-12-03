import type { Repository } from "../../repository.js";
import type { Say } from "../../shared/process.port.js";
import type { RepositoryRoot } from "../../shared/repository-root.value-object.js";
import { GrammarCatalogue } from "../duplication/grammar-catalogue.value-object.js";
import type {
  Grammar,
  GrammarRule,
} from "../duplication/grammar-rule.value-object.js";
import { SourceFileName } from "../duplication/source-file-name.value-object.js";
import type { SyntaxParser } from "../duplication/syntax.port.js";
import type { LanguageBehaviour } from "../language-behaviour.value-object.js";
import { PolicyCheck } from "../policy-check.value-object.js";
import type { PolicyRule } from "../policy-rule.value-object.js";
import type { SourceFiles } from "../source-files.port.js";
import type { Warning } from "../warning.entity.js";
import type { ComplexityLimit } from "./complexity-limit.value-object.js";
import { ComplexityMeasure } from "./complexity-measure.value-object.js";
import { ModuleSource } from "./module-source.value-object.js";

const DECODER = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });

export class ComplexityScope {
  constructor(
    private readonly repository: Repository,
    private readonly policy: readonly PolicyRule[] | null,
    private readonly rules: readonly GrammarRule[],
    private readonly behaviour: LanguageBehaviour,
  ) {}

  measure(
    source: SourceFiles,
    root: RepositoryRoot,
    say: Say,
    parsers: ReadonlyMap<Grammar, SyntaxParser>,
    limit: ComplexityLimit,
  ): ComplexityMeasure {
    const warnings: Warning[] = [];
    const values: Record<string, number> = {};

    for (const module of this.sources(source, root, say)) {
      for (const fn of module.functions(parsers)) {
        const key = fn.keyIn(module.module);

        values[key] = Math.max(values[key] ?? 0, fn.complexity);

        if (limit.isExceededBy(fn)) {
          warnings.push(limit.warningFor(module.module, fn));
        }
      }
    }

    return new ComplexityMeasure(warnings, values);
  }

  private *sources(
    source: SourceFiles,
    root: RepositoryRoot,
    say: Say,
  ): Generator<ModuleSource> {
    const { ids } = new PolicyCheck(this.repository, this.policy).keptGraph();
    const catalogue = new GrammarCatalogue(this.rules);

    for (const module of this.repository.files) {
      const rule = catalogue.ruleFor(new SourceFileName(module.path));

      if (
        rule === null ||
        !ids.has(module.path) ||
        this.behaviour.isTestFile(module.path)
      ) {
        continue;
      }

      const text = this.textOf(source, root, say, module.path);

      if (text !== null) {
        yield new ModuleSource(module.path, text, rule);
      }
    }
  }

  private textOf(
    source: SourceFiles,
    root: RepositoryRoot,
    say: Say,
    module: string,
  ): string | null {
    let bytes: Uint8Array;

    try {
      bytes = source.readBytes(root, module);
    } catch {
      return null;
    }

    try {
      return DECODER.decode(bytes);
    } catch {
      say("stderr", `complexity: skipped ${module}: not valid UTF-8\n`);

      return null;
    }
  }
}
