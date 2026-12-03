import {
  Finding,
  type FindingFields,
  principleOf,
  Warning,
  type WarningFields,
  type WarningKind,
} from "@recognizer/core";

export class StructureFindingFactory {
  private static readonly PRINCIPLES: Readonly<Record<WarningKind, string>> = {
    cycle: "levelization",
    orphan: "dead-code",
    unused_exports: "information-hiding",
    private_imports: "information-hiding",
    long_function: "small-functions",
    duplication: "dont-repeat-yourself",
    complexity: "cyclomatic-complexity-limit",
  };

  private built = 0;

  violation(overrides: Partial<FindingFields> = {}): Finding {
    const number = this.next();
    const from = overrides.files?.[0] ?? `src/module_${number}.py`;

    return this.forbidden(from, `src/forbidden_${number}.py`, overrides);
  }

  forbiddenImport(
    from: string,
    to: string,
    pattern = `${from} -> ${to}`,
  ): Finding {
    return this.forbidden(from, to, {}, pattern);
  }

  private forbidden(
    from: string,
    to: string,
    overrides: Partial<FindingFields>,
    pattern = `${from} -> ${to}`,
  ): Finding {
    return Finding.stored({
      id: `rule-violation:forbid ${pattern}:${from}`,
      kind: "rule-violation",
      severity: "violation",
      summary: `${from} imports ${to}, which the policy forbids.`,
      files: [from],
      dependencies: [
        {
          from,
          to,
          kind: "depends",
          lines: [1],
          rules: [{ type: "forbid", pattern }],
        },
      ],
      ...overrides,
      ...principleOf(overrides.principle ?? "repository-policy"),
    });
  }

  warning(
    kind: WarningKind = "cycle",
    overrides: Partial<Omit<WarningFields, "kind">> = {},
  ): Warning {
    const number = this.next();
    const file = overrides.files?.[0] ?? `src/module_${number}.py`;

    return new Warning({
      id: `${kind}:${file}`,
      principle: StructureFindingFactory.PRINCIPLES[kind],
      summary: `${file} carries a ${kind} warning.`,
      files: [file],
      ...overrides,
      kind,
    });
  }

  private next(): number {
    this.built += 1;

    return this.built;
  }
}
