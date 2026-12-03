import { DirectoryPath } from "../../../domain/configuration/directory-path.value-object.js";
import { joinPath } from "../../../domain/path.js";
import type { PluginPorts } from "../../../domain/plugins/plugin-ports.port.js";
import {
  KINDS,
  PluginProgram,
} from "../../../domain/plugins/plugin-program.value-object.js";
import { ScaffoldUsage } from "../../../domain/plugins/scaffold-usage.value-object.js";
import {
  TemplateSet,
  TemplateValues,
} from "../../../domain/plugins/template-set.value-object.js";
import type {
  ScaffoldPlugin,
  ScaffoldPluginRequest,
  ScaffoldPluginResult,
} from "./scaffold-plugin.port.js";

export type ScaffoldPluginPorts = Pick<
  PluginPorts,
  "sandbox" | "templates" | "validators"
>;

export class ScaffoldPluginUseCase implements ScaffoldPlugin {
  constructor(private readonly ports: ScaffoldPluginPorts) {}

  scaffold(request: ScaffoldPluginRequest): ScaffoldPluginResult {
    const { sandbox, templates, validators } = this.ports;
    const set = new TemplateSet(templates.bundled(), (text) =>
      validators.parse(text),
    );
    const languages = set.languages();
    const usage = new ScaffoldUsage(languages);
    const kind = usage.chosen("--kind", request.kind, KINDS);
    const language = usage.chosen("--language", request.language, languages);
    const name = usage.validName(request.name);
    const program = new PluginProgram(kind, name).text();
    const { folder } = request;
    const values = new TemplateValues(kind, name, validators.facts);
    const files = set.render(language, kind, values);
    const launch = set.launch(language, values);
    const build = set.build(language, values);
    const refusal = this.refusalOf(folder);

    if (refusal !== null) {
      return { status: "failed", message: refusal };
    }

    for (const file of files) {
      sandbox.writeFile(
        joinPath(folder, file.path),
        file.content,
        file.executable ? 0o755 : undefined,
      );
    }

    return {
      status: "done",
      text: `${[
        `wrote ${kind} ${name} in ${language} to ${folder}:`,
        ...files.map((file) => `  ${file.path}`),
        "",
        ...usage.nextSteps({ launch, build }, kind, name, program),
      ].join("\n")}\n`,
    };
  }

  private refusalOf(folder: string): string | null {
    const { sandbox } = this.ports;

    if (!sandbox.exists(folder)) {
      return null;
    }

    const path = DirectoryPath.of(folder);
    const kind = sandbox
      .readDir(path.parent())
      .find((entry) => entry.name === path.name())?.kind;

    if (kind === "file") {
      return `${folder} is a file, not a folder`;
    }

    const [first] = sandbox
      .readDir(folder)
      .map((entry) => entry.name)
      .sort();

    return first === undefined
      ? null
      : `${folder} is not empty (it holds ${first})`;
  }
}
