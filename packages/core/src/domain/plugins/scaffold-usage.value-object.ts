import { InvalidRequest } from "../invalid-request.js";
import { PluginName } from "../shared/plugin-name.value-object.js";
import type { TemplateKind } from "./template-set.value-object.js";

export class ScaffoldUsage {
  constructor(private readonly languages: readonly string[]) {}

  refuse(problem: string, choices: readonly string[]): never {
    throw new InvalidRequest([
      problem,
      ...choices,
      `example: ${this.example()}`,
    ]);
  }

  chosen<T extends string>(
    flag: string,
    value: string | undefined,
    choices: readonly T[],
  ): T {
    const listed = [`${flag} is one of: ${choices.join(", ")}`];
    const usage = this.usage();

    if (value === undefined) {
      this.refuse(`${flag} is required`, [usage, ...listed]);
    }

    if (!choices.includes(value as T)) {
      this.refuse(`unknown ${flag} ${value}`, [usage, ...listed]);
    }

    return value as T;
  }

  validName(value: string | undefined): string {
    const choices = [this.usage(), `--name ${PluginName.RULE}`];

    if (value === undefined) {
      this.refuse("--name is required", choices);
    }

    if (PluginName.parse(value) === null) {
      this.refuse(`invalid --name ${JSON.stringify(value)}`, choices);
    }

    return value;
  }

  nextSteps(
    facts: { readonly launch: string; readonly build: string | null },
    kind: TemplateKind,
    name: string,
    program: string,
  ): string[] {
    const request =
      kind === "describer"
        ? " --request <a request file, as in the README>"
        : "";
    const tieBreak =
      kind === "scanner"
        ? [
            `  - only if two installed scanners claim the language ${name}: recognizer config scanners.${name} ${name}`,
          ]
        : [];

    return [
      "next:",
      ...(facts.build === null ? [] : [`  - build it: ${facts.build}`]),
      `  - check it: recognizer plugin check ${facts.launch}${request}`,
      `  - put ${program} on PATH (the README explains the three ways)`,
      `  - register it for the machine: recognizer plugin register ${program}`,
      ...tieBreak,
      "  - read the guide: recognizer help plugin-guide",
    ];
  }

  private example(): string {
    return `recognizer plugin init --kind scanner --language ${this.languages[0]} --name mylang ./recognizer-scan-mylang`;
  }

  private usage(): string {
    return `usage: recognizer plugin init --kind <scanner|sensor|describer> --language <${this.languages.join("|")}> --name <name> [folder]`;
  }
}
