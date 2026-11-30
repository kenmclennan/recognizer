import type { Io, RunOptions, RunResult } from "./cli.js";
import { registerPending } from "./pending-checkpoints.js";

export interface RegisteredRun {
  reason: string | null;
  stopped?: boolean;
  command: string[];
  status: number | null;
  stderr: string;
}

export function fill(
  item: string,
  root: string,
  commit: string,
  output: string,
): string {
  return item
    .split("{repository}")
    .join(root)
    .split("{commit}")
    .join(commit)
    .split("{output}")
    .join(output);
}

interface Prepared {
  filled: string[];
  program: string;
  rest: string[];
  written: string;
}

function prepare(
  root: string,
  command: string[],
  commit: string,
  output: string,
  promote?: () => void,
): Prepared {
  const written = `${output}.tmp`;

  promote?.();

  const filled = command.map((item) => fill(item, root, commit, written));
  const [program, ...rest] = filled as [string, ...string[]];

  return { filled, program, rest, written };
}

export async function runRegisteredAsync(
  io: Io,
  root: string,
  command: string[],
  commit: string,
  output: string,
  what: string,
  validate: (document: unknown, anyCommit?: boolean) => void,
  options: Omit<RunOptions, "cwd">,
  keepStderr: (stderr: string) => string,
  reports: () => boolean = () => false,
  promote?: () => void,
): Promise<RegisteredRun> {
  const prepared = prepare(root, command, commit, output, promote);
  const unregister = registerPending(() => {
    promote?.();
  });
  let result: RunResult;

  try {
    result = await io.runAsync(prepared.program, prepared.rest, {
      cwd: root,
      ...options,
    }).result;
  } finally {
    unregister();
  }

  return conclude(
    io,
    prepared,
    { ...result, stderr: keepStderr(result.stderr) },
    output,
    what,
    validate,
    reports(),
    promote,
  );
}

function conclude(
  io: Io,
  { filled, program, written }: Prepared,
  result: RunResult,
  output: string,
  what: string,
  validate: (document: unknown, anyCommit?: boolean) => void,
  reported: boolean,
  promote?: () => void,
): RegisteredRun {
  const stderr = result.stderr.trim();
  const ran = (reason: string | null): RegisteredRun => ({
    reason,
    command: filled,
    status: result.started ? result.status : null,
    stderr: result.stderr,
  });

  if (
    !reported &&
    (result.timedOut || !result.started || result.status !== 0)
  ) {
    promote?.();
  }

  if (result.timedOut) {
    return ran("timed out");
  }

  if (result.stopped === true) {
    return { ...ran("stopped"), stopped: true };
  }

  if (!result.started) {
    return ran(stderr !== "" ? stderr : `command did not start: ${program}`);
  }

  if (result.status !== 0) {
    return ran(
      stderr !== "" ? stderr : `command exited with status ${result.status}`,
    );
  }

  if (reported) {
    return ran(null);
  }

  if (!io.exists(written)) {
    return ran(`command wrote no ${what} file`);
  }

  let document: unknown;

  try {
    document = JSON.parse(io.readFile(written));
  } catch (error) {
    io.remove(written);

    return ran(`${what} is not valid JSON: ${(error as Error).message}`);
  }

  try {
    validate(document);
  } catch (error) {
    io.remove(written);

    return ran((error as Error).message);
  }

  io.rename(written, output);

  return ran(null);
}
