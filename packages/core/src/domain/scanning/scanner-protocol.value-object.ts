import { PluginProgram } from "../plugins/plugin-program.value-object.js";
import { PluginProtocol } from "../plugins/plugin-protocol.value-object.js";

export type ScannerProtocolOutcome =
  | { readonly run: true; readonly note: string | null }
  | {
      readonly run: false;
      readonly reason: "unsupported-protocol";
      readonly message: string;
    };

export interface ProtocolScanner {
  readonly name: string;
  readonly command: string;
  readonly manifest: { protocol: number; install: string };
}

export class ScannerProtocol {
  private constructor(
    private readonly scanner: ProtocolScanner,
    private readonly current: number,
  ) {}

  static of(scanner: ProtocolScanner, current: number): ScannerProtocol {
    return new ScannerProtocol(scanner, current);
  }

  outcome(): ScannerProtocolOutcome {
    const { name, command, manifest } = this.scanner;
    const protocol = new PluginProtocol(this.current);
    const judgement = protocol.judge(manifest.protocol);

    if (judgement === "current") {
      return { run: true, note: null };
    }

    if (judgement === "previous") {
      return {
        run: true,
        note: `${command} speaks the previous protocol ${manifest.protocol}: install ${manifest.install}\n`,
      };
    }

    return {
      run: false,
      reason: "unsupported-protocol",
      message: protocol.unsupportedMessage(
        new PluginProgram("scanner", name).text(),
        manifest.protocol,
        manifest.install,
      ),
    };
  }
}
