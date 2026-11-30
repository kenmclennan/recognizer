import { randomBytes } from "node:crypto";
import { psListing } from "./service-scratch-teardown.mjs";

export const MARKER_ENV = "RECOGNIZER_TEST_RUN";

export const TEST_FILE_ENV = "RECOGNIZER_TEST_FILE";

const COMMAND_CUT = 200;

export function newMarker() {
  return `${process.pid}-${randomBytes(4).toString("hex")}`;
}

function environmentValue(line, name) {
  const match = new RegExp(`(?:^|\\s)${name}=(\\S*)`).exec(line);

  return match === null ? undefined : match[1];
}

function testFileOf(line) {
  const explicit = environmentValue(line, TEST_FILE_ENV);

  if (explicit !== undefined && explicit !== "") {
    return explicit;
  }

  const pytest = environmentValue(line, "PYTEST_CURRENT_TEST");

  if (pytest !== undefined && pytest !== "") {
    return pytest.split("::")[0];
  }

  return "unknown";
}

function commandOf(line) {
  const text = line.trim().replace(/^\d+\s+/, "");
  const at = text.search(/\s[A-Z_][A-Z0-9_]*=/);

  return (at === -1 ? text : text.slice(0, at)).slice(0, COMMAND_CUT);
}

function carriesMarker(line, marker) {
  const needle = `${MARKER_ENV}=${marker}`;
  let at = line.indexOf(needle);

  while (at !== -1) {
    const after = line[at + needle.length];

    const before = line[at - 1];
    const bounded = before === undefined || /\s/.test(before);

    if (bounded && (after === undefined || /\s/.test(after))) {
      return true;
    }

    at = line.indexOf(needle, at + 1);
  }

  return false;
}

export function markedProcesses(
  marker,
  listing = psListing(),
  ownPid = process.pid,
) {
  return listing
    .split("\n")
    .filter((line) => carriesMarker(line, marker))
    .map((line) => ({
      pid: Number(line.trim().split(/\s+/)[0]),
      command: commandOf(line),
      testFile: testFileOf(line),
      line,
    }))
    .filter(
      (found) =>
        Number.isInteger(found.pid) &&
        found.pid > 0 &&
        found.pid !== ownPid &&
        !/^(\S*\/)?ps(\s|$)/.test(found.command),
    )
    .map(({ pid, command, testFile }) => ({ pid, command, testFile }));
}

export function staleMarked(listing, isAlive) {
  const pattern = new RegExp(
    `(?:^|\\s)${MARKER_ENV}=(\\d+)-[0-9a-f]{8}(?=\\s|$)`,
  );

  return listing
    .split("\n")
    .map((line) => ({ line, match: pattern.exec(line) }))
    .filter(({ match }) => match !== null && !isAlive(Number(match[1])))
    .map(({ line }) => Number(line.trim().split(/\s+/)[0]))
    .filter((pid) => Number.isInteger(pid) && pid > 0 && pid !== process.pid);
}
