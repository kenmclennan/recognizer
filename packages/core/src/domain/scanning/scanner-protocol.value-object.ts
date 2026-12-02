import { unsupportedMessage } from "../plugins/installed-plugin.js";
import { judgeProtocol } from "../plugins/manifest.js";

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
    const judgement = judgeProtocol(manifest, this.current);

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
      message: unsupportedMessage(
        { kind: "scanner", name, manifest },
        this.current,
      ),
    };
  }
}
