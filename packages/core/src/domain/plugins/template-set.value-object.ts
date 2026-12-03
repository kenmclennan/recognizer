import type { DocumentParser } from "./document-validators.port.js";
import type {
  PluginFacts,
  PluginKind,
} from "./plugin-manifest.value-object.js";
import { PluginProgram } from "./plugin-program.value-object.js";

export type TemplateKind = PluginKind;

export type TemplateLanguage = string;

export interface LanguageFacts {
  readonly order: number;
  readonly launch?: string;
  readonly build?: string;
}

export interface RenderedFile {
  readonly path: string;
  readonly content: string;
  readonly executable: boolean;
}

export class TemplateValues {
  readonly name: string;
  readonly program: string;
  readonly kind: string;
  readonly protocol: string;
  readonly scan_schema_version: string;
  readonly findings_version: string;

  constructor(kind: TemplateKind, name: string, facts: PluginFacts) {
    this.name = name;
    this.program = new PluginProgram(kind, name).text();
    this.kind = kind;
    this.protocol = String(facts.protocol);
    this.scan_schema_version = String(facts.scanSchemaVersion);
    this.findings_version = String(facts.findingsVersion);
  }

  substitute(text: string, where: string): string {
    const pairs = this.pairs();
    const replaced = text.replace(/\{\{([^{}]*)\}\}/g, (whole, placeholder) => {
      const value = pairs.get(placeholder);

      if (value === undefined) {
        throw new Error(`${where} names an unknown placeholder ${whole}`);
      }

      return value;
    });

    if (replaced.includes("{{")) {
      throw new Error(`${where} still holds {{ after rendering`);
    }

    return replaced;
  }

  private pairs(): Map<string, string> {
    return new Map([
      ["name", this.name],
      ["program", this.program],
      ["kind", this.kind],
      ["protocol", this.protocol],
      ["scan_schema_version", this.scan_schema_version],
      ["findings_version", this.findings_version],
    ]);
  }
}

export class TemplateSet {
  static readonly LANGUAGE_FILE = "language.json";

  static readonly PROGRAM_FILE = "{{program}}";

  static readonly TEMPLATE_SUFFIX = ".tmpl";

  private static readonly LANGUAGE_MEMBERS = new Set([
    "order",
    "launch",
    "build",
  ]);

  constructor(
    private readonly files: Readonly<Record<string, string>>,
    private readonly parse: DocumentParser,
  ) {}

  languages(): string[] {
    const suffix = `/${TemplateSet.LANGUAGE_FILE}`;

    return Object.keys(this.files)
      .filter(
        (key) =>
          key.endsWith(suffix) &&
          key.indexOf("/") === key.length - suffix.length,
      )
      .map((key) => key.slice(0, -suffix.length))
      .map((language) => ({
        language,
        order: this.facts(language).order,
      }))
      .sort(
        (left, right) =>
          left.order - right.order ||
          (left.language < right.language
            ? -1
            : left.language > right.language
              ? 1
              : 0),
      )
      .map((entry) => entry.language);
  }

  facts(language: TemplateLanguage): LanguageFacts {
    const key = TemplateSet.languageKey(language);
    const text = this.files[key];
    const read =
      text === undefined ? { parsed: false as const } : this.parse(text);

    if (!read.parsed) {
      throw new Error(`${key} is not JSON`);
    }

    const parsed = read.document;

    if (
      typeof parsed !== "object" ||
      parsed === null ||
      Array.isArray(parsed)
    ) {
      throw new Error(`${key} is not an object`);
    }

    const facts = parsed as Record<string, unknown>;
    const { order, launch, build } = facts;

    if (typeof order !== "number" || !Number.isInteger(order)) {
      throw new Error(`${key} lacks an integer order`);
    }

    for (const member of Object.keys(facts)) {
      if (!TemplateSet.LANGUAGE_MEMBERS.has(member)) {
        throw new Error(`${key} holds an unknown member ${member}`);
      }
    }

    if (launch !== undefined && typeof launch !== "string") {
      throw new Error(`${key} member launch is not a string`);
    }

    if (build !== undefined && typeof build !== "string") {
      throw new Error(`${key} member build is not a string`);
    }

    return {
      order,
      ...(launch === undefined ? {} : { launch }),
      ...(build === undefined ? {} : { build }),
    };
  }

  render(
    language: TemplateLanguage,
    kind: TemplateKind,
    values: TemplateValues,
  ): RenderedFile[] {
    const prefix = `${language}/${kind}/`;

    return Object.keys(this.files)
      .filter((key) => key.startsWith(prefix))
      .sort()
      .map((key) => {
        const relative = key.slice(prefix.length);
        const written = relative.endsWith(TemplateSet.TEMPLATE_SUFFIX)
          ? relative.slice(0, -TemplateSet.TEMPLATE_SUFFIX.length)
          : relative;

        return {
          path: values.substitute(written, key),
          content: values.substitute(this.files[key] as string, key),
          executable: relative === TemplateSet.PROGRAM_FILE,
        };
      });
  }

  launch(language: TemplateLanguage, values: TemplateValues): string {
    const facts = this.facts(language);

    return values.substitute(
      facts.launch ?? `./${TemplateSet.PROGRAM_FILE}`,
      TemplateSet.languageKey(language),
    );
  }

  build(language: TemplateLanguage, values: TemplateValues): string | null {
    const facts = this.facts(language);

    return facts.build === undefined
      ? null
      : values.substitute(facts.build, TemplateSet.languageKey(language));
  }

  private static languageKey(language: TemplateLanguage): string {
    return `${language}/${TemplateSet.LANGUAGE_FILE}`;
  }
}
