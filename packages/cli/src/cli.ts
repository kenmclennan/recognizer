import { type ChildProcess, spawn, spawnSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import {
  appendFileSync,
  existsSync,
  linkSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { FilesystemFailure } from "./adapters/filesystem/filesystem-failure.js";
import { COMMANDS } from "./commands.js";
import { errorText, InputError } from "./errors.js";
import { commandHelp, shortHelp } from "./help.js";
import { pluginEnvironmentFrom } from "./plugin-bootstrap.js";
import {
  awakeClock,
  liveScopes,
  processScope,
  STOP_GRACE_MS,
  type StopScope,
  wasStopped,
} from "./stop-scope.js";

const CEILING_EXIT = 124;

const CEILING_SCRIPT = `
kill_tree() {
  for child in $(pgrep -P "$1" 2>/dev/null); do kill_tree "$child"; done
  if [ -n "$RECOGNIZER_CEILING_PAUSE" ]; then sleep "$RECOGNIZER_CEILING_PAUSE"; fi
  kill -KILL "$1" 2>/dev/null
}
limit=$1
shift
case $1 in
  */*) [ -e "$1" ] ;;
  *) command -v "$1" >/dev/null 2>&1 ;;
esac || { printf "%s: not found\\n" "$1" >&2; printf missing >&3; exit 127; }
exec 3>&-
done_file=$(mktemp)
sleep "$limit" >/dev/null 2>&1 &
sleeper_pid=$!
( "$@"; echo $? > "$done_file"; kill -KILL "$sleeper_pid" 2>/dev/null ) &
runner_pid=$!
wait "$sleeper_pid" 2>/dev/null
if [ -s "$done_file" ]; then
  wait "$runner_pid" 2>/dev/null
  status=$(cat "$done_file")
  rm -f "$done_file"
  exit "$status"
fi
kill_tree "$runner_pid"
wait "$runner_pid" 2>/dev/null
rm -f "$done_file"
exit ${CEILING_EXIT}
`;

export interface DirEntry {
  name: string;
  kind: "file" | "directory" | "other";
}

export const STDERR_TAIL_LIMIT = 262_144;

export interface RunResult {
  started: boolean;
  status: number | null;
  stdout: string;
  stderr: string;
  timedOut?: boolean;
  stopped?: boolean;
}

export interface RunOptions {
  cwd?: string;
  timeoutMs?: number;
  graceMs?: number;
  env?: Record<string, string>;
  input?: string;
  onStdoutLine?: (line: string) => void;
  onStderrLine?: (line: string) => boolean | void;
}

export type RunSyncOptions = Omit<RunOptions, "input">;

type SpawnRequest = Omit<RunOptions, "onStdoutLine" | "onStderrLine"> & {
  onStdoutLine: (line: string) => void;
  onStderrLine: (line: string) => boolean | void;
};

export interface Running {
  result: Promise<RunResult>;
  kill(signal?: "SIGTERM" | "SIGKILL"): void;
}

export interface LaunchResult {
  started: boolean;
  message: string;
}

export interface RequestResult {
  connected: boolean;
  response: string;
  message: string;
}

export interface Io {
  scope?: StopScope;
  modified(path: string): number | null;
  exists(path: string): boolean;
  readFile(path: string): string;
  readStdin(): string;
  readLine(signal?: AbortSignal): Promise<string | null>;
  wait(ms: number): Promise<void>;
  after(ms: number, action: () => void): () => void;
  stamp(path: string): string;
  readBytes(path: string): Buffer;
  hashFile(path: string): string | null;
  writeFile(path: string, content: string, mode?: number): void;
  rename(from: string, to: string): void;
  readDir(path: string): DirEntry[];
  remove(path: string): void;
  makeTempDir(): string;
  removeDir(path: string): void;
  run(command: string, args: string[], options?: RunSyncOptions): RunResult;
  runAsync(command: string, args: string[], options?: RunOptions): Running;
  launch(command: string, args: string[]): LaunchResult;
  request(socket: string, text: string): RequestResult;
  env(name: string): string | undefined;
  now(): number;
  awake(): number;
  pid(): number;
  pidAlive(pid: number): boolean;
  processGroup(pid: number): number | null;
  createExclusive(path: string, content: string): boolean;
  append(path: string, content: string): void;
  stdout(text: string): void;
  stderr(text: string): void;
}

const REQUEST_SCRIPT = [
  'const net = require("net");',
  "const [socket, text] = process.argv.slice(1);",
  "const connection = net.connect(socket);",
  'let received = "";',
  'connection.on("connect", () => connection.write(text + "\\n"));',
  'connection.on("data", (chunk) => {',
  "  received += chunk;",
  '  if (received.includes("\\n")) {',
  '    process.stdout.write(received.split("\\n")[0]);',
  "    process.exit(0);",
  "  }",
  "});",
  'connection.on("error", (error) => {',
  "  process.stderr.write(error.message);",
  "  process.exit(1);",
  "});",
  'connection.on("end", () => process.exit(1));',
].join("\n");

export { STOP_GRACE_MS };

export function onStop(hook: () => Promise<void>): () => void {
  return processScope.onStop(hook);
}

export function stopEverything(
  exit?: number,
  graceMs: number = STOP_GRACE_MS,
): Promise<void> {
  return Promise.all([
    processScope.stop(exit, graceMs),
    ...[...liveScopes].map((scope) => scope.stop(exit, graceMs)),
  ]).then(() => undefined);
}

function withoutOptionalGitLocks<Options extends RunSyncOptions>(
  command: string,
  options: Options,
): Options {
  if (command !== "git") {
    return options;
  }

  return { ...options, env: { GIT_OPTIONAL_LOCKS: "0", ...options.env } };
}

function spawnAsync(
  scope: StopScope,
  command: string,
  args: string[],
  options: SpawnRequest,
): Running {
  let child: ChildProcess;
  let timer: (() => void) | undefined;

  const result = new Promise<RunResult>((resolve) => {
    child = spawn(command, args, {
      cwd: options.cwd,
      stdio: [options.input === undefined ? "ignore" : "pipe", "pipe", "pipe"],
      env: { ...pluginEnvironmentFrom(process.env), ...options.env },
    });
    scope.children.add(child);

    if (options.input !== undefined) {
      child.stdin?.on("error", () => {});
      child.stdin?.end(options.input);
    }

    let stdout = "";
    let stderr = "";
    let pending = "";
    let pendingOut = "";
    let timedOut = false;
    let settled = false;
    let grace: (() => void) | undefined;

    const keepStderr = (text: string) => {
      stderr += text;

      if (stderr.length > STDERR_TAIL_LIMIT) {
        stderr = stderr.slice(-STDERR_TAIL_LIMIT);
      }
    };

    const deliver = (chunk: string) => {
      pending += chunk;

      const lines = pending.split("\n");

      pending = lines.pop() ?? "";

      for (const line of lines) {
        if (options.onStderrLine(line) !== true) {
          keepStderr(`${line}\n`);
        }
      }
    };

    const settle = (value: RunResult) => {
      if (settled) {
        return;
      }

      settled = true;
      timer?.();
      grace?.();
      scope.children.delete(child);
      resolve(value);
    };

    child.stdout?.setEncoding("utf8");
    child.stderr?.setEncoding("utf8");
    child.stdout?.on("data", (chunk: string) => {
      stdout += chunk;
      pendingOut += chunk;

      const lines = pendingOut.split("\n");

      pendingOut = lines.pop() ?? "";

      for (const line of lines) {
        options.onStdoutLine(line);
      }
    });
    child.stderr?.on("data", deliver);
    child.on("error", (error: NodeJS.ErrnoException) => {
      settle({
        started: error.code !== "ENOENT",
        status: null,
        stdout,
        stderr: error.message,
      });
    });
    child.on("close", (status, signal) => {
      if (pendingOut !== "") {
        options.onStdoutLine(pendingOut);
        pendingOut = "";
      }

      if (pending !== "") {
        if (options.onStderrLine(pending) !== true) {
          keepStderr(pending);
        }

        pending = "";
      }

      settle({
        started: true,
        status: status ?? (signal === null ? null : 128),
        stdout,
        stderr,
        ...(timedOut ? { timedOut } : {}),
        ...(wasStopped(child) && !timedOut ? { stopped: true } : {}),
      });
    });

    if (options.timeoutMs !== undefined) {
      timer = awakeClock().after(options.timeoutMs, () => {
        timedOut = true;

        if (options.graceMs === undefined) {
          child.kill("SIGKILL");

          return;
        }

        child.kill("SIGTERM");
        grace = awakeClock().after(options.graceMs, () => {
          child.kill("SIGKILL");
        });
      });
    }
  });

  return {
    result,
    kill: (signal = "SIGTERM") => {
      child.kill(signal);
    },
  };
}

function readStdinLine(signal?: AbortSignal): Promise<string | null> {
  return new Promise((resolve) => {
    let buffered = "";

    const finish = (line: string | null) => {
      signal?.removeEventListener("abort", onAbort);
      process.stdin.off("data", onData);
      process.stdin.off("end", onEnd);
      process.stdin.pause();
      resolve(line);
    };

    const onData = (chunk: Buffer | string) => {
      buffered += chunk.toString();

      const newline = buffered.indexOf("\n");

      if (newline !== -1) {
        finish(buffered.slice(0, newline));
      }
    };

    const onEnd = () => finish(buffered === "" ? null : buffered);
    const onAbort = () => finish(null);

    if (signal?.aborted) {
      resolve(null);

      return;
    }

    signal?.addEventListener("abort", onAbort);
    process.stdin.on("data", onData);
    process.stdin.on("end", onEnd);
    process.stdin.resume();
  });
}

export function nodeIo(scope: StopScope = processScope): Io {
  const unreadStdoutLine = (_line: string): void => {};
  const keptStderrLine = (_line: string): boolean => false;

  return {
    scope,
    exists: (path) => existsSync(path),
    readFile: (path) => readFileSync(path, "utf8"),
    readStdin: () => readFileSync(0, "utf8"),
    readLine: readStdinLine,
    wait: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    after: (ms, action) => {
      const timer = setTimeout(action, ms);

      return () => clearTimeout(timer);
    },
    stamp: (path) => {
      const stat = statSync(path, { bigint: true, throwIfNoEntry: false });

      return stat === undefined ? "0:0" : `${stat.mtimeNs}:${stat.size}`;
    },
    readBytes: (path) => readFileSync(path),
    hashFile: (path) => {
      try {
        return createHash("sha256").update(readFileSync(path)).digest("hex");
      } catch (error) {
        if (FilesystemFailure.of(error).isAbsentFile()) {
          return null;
        }

        throw error;
      }
    },
    writeFile: (path, content, mode) => {
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, content, mode === undefined ? undefined : { mode });
    },
    rename: (from, to) => renameSync(from, to),
    readDir: (path) =>
      readdirSync(path, { withFileTypes: true }).map((entry) => ({
        name: entry.name,
        kind: entry.isDirectory()
          ? "directory"
          : entry.isFile()
            ? "file"
            : "other",
      })),
    modified: (path) => {
      try {
        return statSync(path).mtimeMs;
      } catch (error) {
        if (FilesystemFailure.of(error).isAbsentPath()) {
          return null;
        }

        throw error;
      }
    },
    remove: (path) => rmSync(path, { force: true }),
    makeTempDir: () => {
      const directory = mkdtempSync(join(tmpdir(), "recognizer-scan-"));

      scope.tempDirs.add(directory);

      return directory;
    },
    removeDir: (path) => {
      scope.tempDirs.delete(path);
      rmSync(path, { recursive: true, force: true });
    },
    run: (command, args, requested) => {
      const options = withoutOptionalGitLocks(command, requested ?? {});
      const timeoutMs = options.timeoutMs;
      const result =
        timeoutMs === undefined
          ? spawnSync(command, args, {
              cwd: options.cwd,
              encoding: "utf8",
              maxBuffer: 256 * 1024 * 1024,
              env: { ...pluginEnvironmentFrom(process.env), ...options.env },
            })
          : spawnSync(
              "sh",
              [
                "-c",
                CEILING_SCRIPT,
                "sh",
                String(timeoutMs / 1000),
                command,
                ...args,
              ],
              {
                cwd: options.cwd,
                encoding: "utf8",
                maxBuffer: 256 * 1024 * 1024,
                env: { ...pluginEnvironmentFrom(process.env), ...options.env },
                stdio: ["pipe", "pipe", "pipe", "pipe"],
              },
            );
      const code = (result.error as NodeJS.ErrnoException | undefined)?.code;
      const missing =
        timeoutMs !== undefined && (result.output?.[3] ?? "") !== "";
      const timedOut =
        timeoutMs !== undefined && result.status === CEILING_EXIT;

      return {
        started: code !== "ENOENT" && !missing,
        status: missing ? null : result.status,
        stdout: result.stdout ?? "",
        stderr: result.error ? result.error.message : (result.stderr ?? ""),
        ...(timedOut ? { timedOut } : {}),
      };
    },
    runAsync: (command, args, options) =>
      spawnAsync(
        scope,
        command,
        args,
        withoutOptionalGitLocks(command, {
          ...options,
          onStdoutLine: options?.onStdoutLine ?? unreadStdoutLine,
          onStderrLine: options?.onStderrLine ?? keptStderrLine,
        }),
      ),
    launch: (command, args) => {
      try {
        const child = spawn(command, args, { detached: true, stdio: "ignore" });

        child.on("error", () => {});
        child.unref();

        return { started: true, message: "" };
      } catch (error) {
        return { started: false, message: (error as Error).message };
      }
    },
    request: (socket, text) => {
      const result = spawnSync(
        process.execPath,
        ["-e", REQUEST_SCRIPT, socket, text],
        { encoding: "utf8", timeout: 5000 },
      );
      const response = result.stdout ?? "";

      if (result.status === 0 && response !== "") {
        return { connected: true, response, message: "" };
      }

      return {
        connected: false,
        response: "",
        message:
          result.error?.message ??
          (result.stderr !== "" ? result.stderr : "no reply"),
      };
    },
    env: (name) => pluginEnvironmentFrom(process.env)[name],
    now: () => Date.now(),
    awake: () => awakeClock().now(),
    pid: () => process.pid,
    pidAlive: (pid) => {
      try {
        process.kill(pid, 0);

        return true;
      } catch (error) {
        return (error as NodeJS.ErrnoException).code === "EPERM";
      }
    },
    processGroup: (pid) => {
      const result = spawnSync("ps", ["-o", "pgid=", "-p", String(pid)], {
        encoding: "utf8",
      });
      const text = result.status === 0 ? result.stdout.trim() : "";

      return /^\d+$/.test(text) ? Number(text) : null;
    },
    createExclusive: (path, content) => {
      mkdirSync(dirname(path), { recursive: true });

      const temporary = `${path}.${process.pid}.${randomUUID()}.tmp`;

      writeFileSync(temporary, content, { flag: "wx" });

      try {
        linkSync(temporary, path);

        return true;
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "EEXIST") {
          return false;
        }

        throw error;
      } finally {
        rmSync(temporary, { force: true });
      }
    },
    append: (path, content) => {
      appendFileSync(path, content);
    },
    stdout: (text) => process.stdout.write(text),
    stderr: (text) => process.stderr.write(text),
  };
}

export function packageVersion(): string {
  const manifest = JSON.parse(
    readFileSync(new URL("../package.json", import.meta.url), "utf8"),
  ) as { version: string };

  return manifest.version;
}

function execute(argv: string[], io: Io): number | Promise<number> {
  const [first, ...rest] = argv;

  if (first === undefined) {
    io.stderr(shortHelp());

    return 2;
  }

  if (argv.length === 1 && (first === "--help" || first === "-h")) {
    io.stdout(shortHelp());

    return 0;
  }

  if (argv.length === 1 && (first === "--version" || first === "-V")) {
    io.stdout(`${packageVersion()}\n`);

    return 0;
  }

  const command = COMMANDS.find((entry) => entry.name === first);

  if (command === undefined) {
    throw new InputError([shortHelp().trimEnd()]);
  }

  if (rest.includes("--help") || rest.includes("-h")) {
    io.stdout(commandHelp(command, io));

    return 0;
  }

  return command.run(rest, io);
}

function failed(error: unknown, io: Io): number {
  io.stderr(`${errorText(error)}\n`);

  return 2;
}

export function run(argv: string[], io: Io): number | Promise<number> {
  try {
    const outcome = execute(argv, io);

    return outcome instanceof Promise
      ? outcome.catch((error: unknown) => failed(error, io))
      : outcome;
  } catch (error) {
    return failed(error, io);
  }
}
