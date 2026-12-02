import { unsupportedMessage } from "../../domain/plugins/installed-plugin.js";
import { judgeProtocol } from "../../domain/plugins/manifest.js";

export type ScannerProtocolOutcome =
  | { run: true; note: string | null }
  | { run: false; reason: "unsupported-protocol"; message: string };

export function scannerProtocolOutcome(
  scanner: {
    name: string;
    command: string;
    manifest: { protocol: number; install: string };
  },
  current: number,
): ScannerProtocolOutcome {
  const judgement = judgeProtocol(scanner.manifest, current);

  if (judgement === "current") {
    return { run: true, note: null };
  }

  if (judgement === "previous") {
    return {
      run: true,
      note: `${scanner.command} speaks the previous protocol ${scanner.manifest.protocol}: install ${scanner.manifest.install}\n`,
    };
  }

  return {
    run: false,
    reason: "unsupported-protocol",
    message: unsupportedMessage(
      { kind: "scanner", name: scanner.name, manifest: scanner.manifest },
      current,
    ),
  };
}
