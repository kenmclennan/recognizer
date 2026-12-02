import { PolicyGlobs } from "./policy-globs.value-object.js";

export interface MigratedRule {
  readonly from: string[];
  readonly to: string[];
}

export class RetiredPolicy {
  private constructor(
    readonly components: Map<string, string[]>,
    readonly levels: string[],
    readonly uses: Map<string, string[]> | null,
  ) {}

  static read(raw: Record<string, unknown>): RetiredPolicy | string[] {
    const errors: string[] = [];
    const components = RetiredPolicy.readComponents(raw, errors);
    const levels = RetiredPolicy.readLevels(raw, components, errors);
    const uses = RetiredPolicy.readUses(raw, components, errors);

    return errors.length > 0
      ? errors
      : new RetiredPolicy(components, levels, uses);
  }

  private static isPlainObject(
    value: unknown,
  ): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value);
  }

  private static isNonEmptyString(value: unknown): value is string {
    return typeof value === "string" && value.trim() !== "";
  }

  private static readComponents(
    raw: Record<string, unknown>,
    errors: string[],
  ): Map<string, string[]> {
    const components = new Map<string, string[]>();

    if (raw.components === undefined) {
      return components;
    }

    if (!RetiredPolicy.isPlainObject(raw.components)) {
      errors.push("components: must map component names to globs");

      return components;
    }

    for (const [name, value] of Object.entries(raw.components)) {
      if (name.trim() === "") {
        errors.push("components: every name must be non-empty");
      } else {
        components.set(
          name,
          PolicyGlobs.of(value, `components.${name}`).read(errors),
        );
      }
    }

    return components;
  }

  private static readLevels(
    raw: Record<string, unknown>,
    components: Map<string, string[]>,
    errors: string[],
  ): string[] {
    const levels: string[] = [];

    if (raw.levels === undefined) {
      return levels;
    }

    if (!Array.isArray(raw.levels) || raw.levels.length === 0) {
      errors.push("levels: must be a non-empty list of component names");

      return levels;
    }

    for (const level of raw.levels) {
      if (!RetiredPolicy.isNonEmptyString(level)) {
        errors.push("levels: every level must be a non-empty string");
      } else if (levels.includes(level)) {
        errors.push(`levels: duplicate level "${level}"`);
      } else if (!components.has(level)) {
        errors.push(`levels: "${level}" is not in components`);
      } else {
        levels.push(level);
      }
    }

    return levels;
  }

  private static readUses(
    raw: Record<string, unknown>,
    components: Map<string, string[]>,
    errors: string[],
  ): Map<string, string[]> | null {
    if (raw.uses === undefined) {
      return null;
    }

    if (
      !RetiredPolicy.isPlainObject(raw.uses) ||
      Object.keys(raw.uses).length === 0
    ) {
      errors.push("uses: must be a non-empty map of component names to lists");

      return null;
    }

    const uses = new Map<string, string[]>();

    for (const [name, allowed] of Object.entries(raw.uses)) {
      if (!components.has(name)) {
        errors.push(`uses: "${name}" is not in components`);
      }

      if (
        !Array.isArray(allowed) ||
        !allowed.every((entry) => typeof entry === "string")
      ) {
        errors.push(`uses.${name}: must be a list of component names`);
        continue;
      }

      for (const target of allowed) {
        if (!components.has(target)) {
          errors.push(`uses.${name}: "${target}" is not in components`);
        }
      }

      uses.set(name, allowed);
    }

    return uses;
  }

  private isLiteralPath(glob: string): boolean {
    return !glob.includes("*") && !glob.includes("?");
  }

  private forbids(from: string, to: string): boolean {
    if (this.levels.length === 0 && this.uses === null) {
      return false;
    }

    const fromIndex = this.levels.indexOf(from);
    const toIndex = this.levels.indexOf(to);

    if (fromIndex >= 0 && toIndex >= 0 && fromIndex >= toIndex) {
      return false;
    }

    return this.uses?.get(from)?.includes(to) !== true;
  }

  migratedRules(): MigratedRule[] {
    const rules: MigratedRule[] = [];

    for (const [from, fromGlobs] of this.components) {
      const to: string[] = [];

      for (const [target, targetGlobs] of this.components) {
        if (target !== from && this.forbids(from, target)) {
          to.push(...targetGlobs);
        }
      }

      if (to.length > 0) {
        rules.push({ from: fromGlobs, to });
      }
    }

    return rules;
  }

  literalPaths(): string[] {
    const paths: string[] = [];

    for (const globs of this.components.values()) {
      for (const glob of globs) {
        if (this.isLiteralPath(glob) && !paths.includes(glob)) {
          paths.push(glob);
        }
      }
    }

    return paths;
  }
}
