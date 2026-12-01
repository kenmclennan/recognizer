import { readFileSync } from "node:fs";

export const PROTOCOL = 4;

export const NAME = "structural";

export const PROGRAM = "recognizer-sense-structural";

export const LONG_FUNCTION_LIMIT_DEFAULT = 20;

export const HUGE_FUNCTION_LIMIT_DEFAULT = 50;

const PACKAGE_FILE = new URL("../package.json", import.meta.url);

export function packageVersion(): string {
  return (JSON.parse(readFileSync(PACKAGE_FILE, "utf8")) as { version: string })
    .version;
}

export function manifest() {
  return {
    kind: "sensor",
    name: NAME,
    display: "Structural",
    description:
      "Finds rule violations, cycles, orphans, private imports, long and complex functions and duplicated code from the scan.",
    version: packageVersion(),
    protocol: PROTOCOL,
    install: `put ${PROGRAM} on PATH`,
    check: true,
    long_running: true,
    units: ["modules"],
    settings: [
      {
        key: "long_function_limit",
        type: "integer",
        scope: "repository",
        label: "Long function",
        unit: "lines",
        default: LONG_FUNCTION_LIMIT_DEFAULT,
        minimum: 1,
        description:
          "the length in lines above which a function is long and gets a finding",
        example: "long_function_limit 20",
        order: 1,
      },
      {
        key: "huge_function_limit",
        type: "integer",
        scope: "repository",
        label: "Huge function",
        unit: "lines",
        default: HUGE_FUNCTION_LIMIT_DEFAULT,
        minimum: 1,
        description:
          "the length in lines above which a long function counts as huge, never below the long function limit",
        example: "huge_function_limit 50",
        order: 2,
      },
    ],
    metrics: [],
    findings: [],
    runs_tests: false,
    scoped: false,
  };
}

export function manifestText(): string {
  return `${JSON.stringify(manifest(), null, 2)}\n`;
}
