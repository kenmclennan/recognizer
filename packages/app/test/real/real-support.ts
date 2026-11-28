import { spawnSync } from "node:child_process";
import { symlinkSync } from "node:fs";
import { join } from "node:path";
import { scaledTimeout } from "../../../../tools/scripts/pool-scale.mjs";
import { OPEN_RUN } from "../../src/scan-freshness";
import { appRoot, type RecordingView, untilHolds } from "../roots";
import {
  type Language,
  repositoryFiles,
  TYPESCRIPT_GITIGNORE,
} from "./real-repositories";

export const SCAN_CEILING_MS = 120_000;
const END_MESSAGE_WAIT_MS = 20_000;

export const REAL_TEST_TIMEOUT = scaledTimeout(SCAN_CEILING_MS) * 2;

export const SCANNERS = [
  { command: "recognizer-scan-python", language: "python" },
  { command: "recognizer-scan-typescript", language: "typescript" },
  { command: "recognizer-scan-kotlin", language: "kotlin" },
  { command: "recognizer-scan-csharp", language: "csharp" },
  { command: "recognizer-scan-rust", language: "rust" },
] as const satisfies readonly { command: string; language: Language }[];

export const SENSORS = [
  "recognizer-sense-crap",
  "recognizer-sense-mutation",
] as const;

export type PublishedManifest = {
  name: string;
  display: string;
  description?: string;
  expansion?: string;
  install: string;
  metrics?: { name: string; label: string }[];
  findings?: { principle?: string }[];
  principles?: { id: string }[];
};

export function pluginFolder(): string {
  const folder = process.env.RECOGNIZER_REAL_PLUGIN_FOLDER;

  if (folder === undefined || folder === "") {
    throw new Error(
      "the real-plugin run's global setup did not resolve a plugin folder",
    );
  }

  return folder;
}

export function manifestOf(command: string): PublishedManifest {
  const result = spawnSync(join(pluginFolder(), command), ["manifest"], {
    encoding: "utf8",
  });

  if (result.status !== 0) {
    throw new Error(`${command} manifest exited ${result.status}`);
  }

  return JSON.parse(result.stdout) as PublishedManifest;
}

export type RealRootOptions = {
  files?: Record<string, string>;
  ticked?: string[];
};

const NODE_MODULES = join(__dirname, "../../../../node_modules");

const VITEST = join(__dirname, "../../../../node_modules/.bin/vitest");

export async function realRoot(
  language: Language,
  options: RealRootOptions = {},
) {
  const ignore =
    language === "typescript" ? { ".gitignore": TYPESCRIPT_GITIGNORE } : {};

  const root = await appRoot({
    plugins: pluginFolder(),
    repositoryFiles: Object.fromEntries(
      Object.entries({
        ...repositoryFiles(language),
        ...ignore,
        ...options.files,
      }).map(([path, text]) => [path, text.replaceAll("__VITEST__", VITEST)]),
    ),
    ticked: options.ticked ?? [],
    analysis: true,
    sensors: (options.ticked ?? []).length > 0,
  });

  if (language === "typescript") {
    symlinkSync(NODE_MODULES, join(root.repository, "node_modules"));
  }

  return root;
}

export type RealRoot = Awaited<ReturnType<typeof realRoot>>;

export async function openedHost(root: RealRoot) {
  return untilHolds(
    root.service,
    () => root.view.explorer()?.host,
    SCAN_CEILING_MS,
  );
}

export async function scanToEnd(
  root: RealRoot,
  sense: string[] = [],
): Promise<string> {
  const host = await openedHost(root);

  const before = host.runView?.()?.run?.id;

  host.run(
    null,
    sense.length === 0
      ? undefined
      : { ...OPEN_RUN, plan: { ...OPEN_RUN.plan, analysis: true, sense } },
  );

  const state = await untilHolds(
    root.service,
    () => {
      const run = host.runView?.()?.run;
      const state = run?.id === before ? undefined : run?.state;

      return state === "finished" || state === "failed" || state === "refused"
        ? state
        : undefined;
    },
    SCAN_CEILING_MS,
  );

  await untilHolds(
    root.service,
    () => (endMessages(root.view).length > 0 ? true : undefined),
    END_MESSAGE_WAIT_MS,
  ).catch(() => undefined);

  await root.service.signal(500);

  return state;
}

export function trayTexts(view: RecordingView): string[] {
  return view.posted.map((input) => input.text);
}

export function endMessages(view: RecordingView): string[] {
  return trayTexts(view).filter((text) => /^Scan (complete|failed)/.test(text));
}
