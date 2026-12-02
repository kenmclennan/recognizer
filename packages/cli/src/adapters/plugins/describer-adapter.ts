import { join } from "node:path";
import type {
  CallResult,
  DescribeRequest,
  Describer,
  DescriberRef,
  DescribeSession,
  DescribingSource,
  LocatedDescriber,
  RunningCall,
  Say,
} from "@recognizer/core";
import {
  describerInEffect,
  ManifestReaderService,
  SensorCommand,
} from "@recognizer/core";
import type { Io } from "../../cli.js";
import { InputError } from "../../errors.js";
import { manifestPorts } from "../../manifest-ports.js";
import { readSource } from "../../module-source.js";
import { createPluginLimits, prepareCall } from "../../plugin-run.js";
import { AppSettingsAdapter } from "../filesystem/app-settings-adapter.js";
import { ResponsibilitiesAdapter } from "../filesystem/responsibilities-adapter.js";
import { documentKind, documentMember } from "../filesystem/scan-translator.js";
import { sinkIo } from "./sink-io.js";

export class DescriberAdapter implements Describer {
  constructor(private readonly io: Io) {}

  locate(root: string): LocatedDescriber {
    const found = describerInEffect(manifestPorts(this.io));
    let located: LocatedDescriber = { describer: null };

    if (found !== null && "unreadable" in found) {
      located = { describer: null, unreadable: found.unreadable };
    } else if (found !== null) {
      located = {
        describer: {
          describerRef: true,
          command: found.command,
          version: found.version,
        },
        install: found.install,
      };
    }

    new ResponsibilitiesAdapter(this.io).read(root);

    return located;
  }

  probe(
    program: string,
    args: string[],
    cwd: string,
  ): { started: boolean; status: number | null } {
    const { started, status } = this.io.run(program, args, { cwd });

    return { started, status };
  }

  describingSource(describer: DescriberRef, root: string): DescribingSource {
    const config = new AppSettingsAdapter(this.io).load();
    const split = new SensorCommand(describer.command).splitAtRun();
    const manifest =
      split === null || split.prefix.length === 0
        ? null
        : new ManifestReaderService(manifestPorts(this.io)).readOf(
            split.prefix.map((item) => item.split("{repository}").join(root)),
          );

    if (manifest !== null && !manifest.ok) {
      throw new InputError([manifest.reason]);
    }

    return {
      config,
      published: manifest === null ? [] : manifest.manifest.settings,
      prices: manifest?.manifest.prices,
    };
  }

  readSource(
    root: string,
    path: string,
  ): { text: string; hash: string } | null {
    return readSource(this.io, root, path);
  }

  requestDocument(request: DescribeRequest): unknown {
    return {
      module: request.id,
      kind: documentKind(request.kind),
      files: request.files,
      source: request.source,
      members: request.members.map(documentMember),
      uses: request.uses,
      used_by: request.usedBy,
    };
  }

  open(root: string, say: Say): DescribeSession {
    return new Session(sinkIo(this.io, say), root);
  }
}

class Session implements DescribeSession {
  private temp: string | null = null;
  private readonly limits;

  constructor(
    private readonly io: Io,
    private readonly root: string,
  ) {
    this.limits = createPluginLimits(io, root);
  }

  readSource(path: string): { text: string; hash: string } | null {
    return readSource(this.io, this.root, path);
  }

  writeRequest(index: number, document: unknown): string {
    this.temp ??= this.io.makeTempDir();

    const file = join(this.temp, `request-${index}.json`);

    this.io.writeFile(file, `${JSON.stringify(document, null, 2)}\n`);

    return file;
  }

  start(
    command: readonly string[],
    onEvent: (name: string, event: Record<string, unknown>) => void,
  ): RunningCall {
    const [program, ...rest] = command as [string, ...string[]];
    const plugin = prepareCall(
      this.io,
      this.limits,
      command,
      "describer",
      onEvent,
    );
    const call = this.io.runAsync(program, rest, plugin.options);

    return {
      kill: () => call.kill(),
      result: call.result.then(
        (result): CallResult => ({
          started: result.started,
          status: result.status,
          stdout: result.stdout,
          stderr: plugin.reader.keep(result.stderr),
        }),
      ),
    };
  }

  close(): void {
    if (this.temp !== null) {
      this.io.removeDir(this.temp);
      this.temp = null;
    }
  }
}
