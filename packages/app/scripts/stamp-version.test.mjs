import { cpSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { makeTempDir } from "../../../tools/scripts/temp-dirs.mjs";
import {
  committedVersion,
  stampVersion,
  UNIT_FILES,
} from "./stamp-version.mjs";

const FILES = {
  "packages/app/src-tauri/tauri.conf.json":
    '{\n  "productName": "Recognizer",\n  "version": "0.1.0",\n  "identifier": "x"\n}\n',
  "packages/app/src-tauri/Cargo.toml":
    '[package]\nname = "recognizer_app"\nversion = "0.1.0"\n\n[dependencies]\nserde = { version = "1" }\n',
  "packages/app/package.json":
    '{\n  "name": "@recognizer/app",\n  "version": "0.1.0",\n  "dependencies": { "a": "^0.1.0" }\n}\n',
  "package.json": '{\n  "version": "0.1.0",\n  "private": true\n}\n',
  "packages/cli/package.json":
    '{\n  "name": "recognizer",\n  "version": "0.1.0",\n  "dependencies": { "a": "^0.1.0" }\n}\n',
  "packages/scanners/typescript/package.json":
    '{\n  "name": "recognizer-scan-typescript",\n  "version": "0.1.0"\n}\n',
  "packages/scanners/python/pyproject.toml":
    '[project]\nname = "recognizer-scan-python"\nversion = "0.1.0"\ndependencies = []\n\n[tool.x]\nversion = "1"\n',
  "packages/scanners/kotlin/pyproject.toml":
    '[project]\nname = "recognizer-scan-kotlin"\nversion = "0.1.0"\ndependencies = []\n\n[tool.x]\nversion = "1"\n',
  "packages/scanners/csharp/pyproject.toml":
    '[project]\nname = "recognizer-scan-csharp"\nversion = "0.1.0"\ndependencies = []\n\n[tool.x]\nversion = "1"\n',
  "packages/sensors/pyproject.toml":
    '[project]\nname = "recognizer-sensors"\nversion = "0.1.0"\ndependencies = []\n\n[tool.x]\nversion = "1"\n',
  "packages/sensor-structure/package.json":
    '{\n  "name": "recognizer-sense-structure",\n  "version": "0.1.0"\n}\n',
  "packages/describers/claude/package.json":
    '{\n  "name": "recognizer-describe-claude",\n  "version": "0.1.0"\n}\n',
  "packages/scanners/rust/Cargo.toml":
    '[package]\nname = "recognizer-scan-rust"\nversion = "0.1.0"\n\n[dependencies]\nserde = { version = "1" }\n',
  "packages/scanners/rust/Cargo.lock":
    '[[package]]\nname = "serde"\nversion = "0.1.0"\n\n[[package]]\nname = "recognizer-scan-rust"\nversion = "0.1.0"\ndependencies = [\n "serde",\n]\n',
};

function fixture() {
  const root = makeTempDir("stamp-");

  mkdirSync(join(root, "packages/app/src-tauri"), { recursive: true });
  mkdirSync(join(root, "packages/cli"), { recursive: true });
  mkdirSync(join(root, "packages/scanners/typescript"), { recursive: true });
  mkdirSync(join(root, "packages/scanners/python"), { recursive: true });
  mkdirSync(join(root, "packages/scanners/kotlin"), { recursive: true });
  mkdirSync(join(root, "packages/scanners/csharp"), { recursive: true });
  mkdirSync(join(root, "packages/scanners/rust"), { recursive: true });
  mkdirSync(join(root, "packages/sensors"), { recursive: true });
  mkdirSync(join(root, "packages/sensor-structure"), { recursive: true });
  mkdirSync(join(root, "packages/describers/claude"), { recursive: true });

  for (const [path, text] of Object.entries(FILES)) {
    writeFileSync(join(root, path), text);
  }

  return root;
}

describe("stampVersion", () => {
  it("throws when a file has no version", () => {
    const root = fixture();

    writeFileSync(
      join(root, "packages/app/package.json"),
      '{\n  "name": "x"\n}\n',
    );

    expect(() => stampVersion(root, "0.3.4")).toThrow(
      /No version found in .*app\/package\.json/,
    );
  });

  const CLI_FILES = [
    "packages/app/src-tauri/tauri.conf.json",
    "packages/app/src-tauri/Cargo.toml",
    "packages/app/package.json",
    "package.json",
    "packages/cli/package.json",
  ];

  function stamped(path, text) {
    return path === "packages/scanners/rust/Cargo.lock"
      ? text.replace(
          'name = "recognizer-scan-rust"\nversion = "0.1.0"',
          'name = "recognizer-scan-rust"\nversion = "0.3.4"',
        )
      : text
          .replace('version = "0.1.0"', 'version = "0.3.4"')
          .replace('"version": "0.1.0"', '"version": "0.3.4"');
  }

  it("with no unit changes the five CLI and app versions and no plugin file", () => {
    const root = fixture();

    stampVersion(root, "0.3.4");

    for (const [path, text] of Object.entries(FILES)) {
      expect(readFileSync(join(root, path), "utf8")).toBe(
        CLI_FILES.includes(path) ? stamped(path, text) : text,
      );
    }
  });

  it("changes the eleven versions and no other byte", () => {
    const root = fixture();

    stampVersion(root, "0.3.4");

    for (const unit of Object.keys(UNIT_FILES)) {
      stampVersion(root, "0.3.4", unit);
    }

    for (const [path, text] of Object.entries(FILES)) {
      expect(readFileSync(join(root, path), "utf8")).toBe(stamped(path, text));
    }
  });

  it("stamping scan-rust rewrites its Cargo.toml and Cargo.lock entry and nothing else", () => {
    const root = fixture();

    stampVersion(root, "0.3.4", "scan-rust");

    for (const [path, text] of Object.entries(FILES)) {
      expect(readFileSync(join(root, path), "utf8")).toBe(
        path.startsWith("packages/scanners/rust/") ? stamped(path, text) : text,
      );
    }
  });

  it.each([
    ["scan-python", ["packages/scanners/python/pyproject.toml"]],
    ["scan-typescript", ["packages/scanners/typescript/package.json"]],
    ["scan-kotlin", ["packages/scanners/kotlin/pyproject.toml"]],
    ["scan-csharp", ["packages/scanners/csharp/pyproject.toml"]],
    ["sensors", ["packages/sensors/pyproject.toml"]],
    ["sense-structural", ["packages/sensor-structure/package.json"]],
    ["describe-claude", ["packages/describers/claude/package.json"]],
  ])("stamping %s rewrites only its own files", (unit, own) => {
    const root = fixture();

    stampVersion(root, "0.3.4", unit);

    for (const [path, text] of Object.entries(FILES)) {
      expect(readFileSync(join(root, path), "utf8")).toBe(
        own.includes(path) ? stamped(path, text) : text,
      );
    }
  });

  it("refuses a unit it does not know", () => {
    expect(() => stampVersion(fixture(), "0.3.4", "scan-cobol")).toThrow(
      /No unit scan-cobol/,
    );
  });
});

describe("stampVersion on the real manifests", () => {
  it("leaves every manifest reading the stamped version", () => {
    const repo = fileURLToPath(new URL("../../..", import.meta.url));
    const root = makeTempDir("stamp-real-");
    const files = [
      "package.json",
      "packages/cli/package.json",
      "packages/scanners/typescript/package.json",
      "packages/app/package.json",
      "packages/app/src-tauri/tauri.conf.json",
      "packages/app/src-tauri/Cargo.toml",
      "packages/scanners/python/pyproject.toml",
      "packages/scanners/kotlin/pyproject.toml",
      "packages/scanners/csharp/pyproject.toml",
      "packages/sensors/pyproject.toml",
      "packages/sensor-structure/package.json",
      "packages/describers/claude/package.json",
      "packages/scanners/rust/Cargo.toml",
      "packages/scanners/rust/Cargo.lock",
    ];

    for (const file of files) {
      mkdirSync(dirname(join(root, file)), { recursive: true });
      cpSync(join(repo, file), join(root, file));
    }

    stampVersion(root, "7.8.9");

    for (const unit of Object.keys(UNIT_FILES)) {
      stampVersion(root, "7.8.9", unit);
    }

    const lockBefore = readFileSync(
      join(repo, "packages/scanners/rust/Cargo.lock"),
      "utf8",
    );

    for (const file of files.filter((name) => name.endsWith(".json"))) {
      expect(JSON.parse(readFileSync(join(root, file), "utf8")).version).toBe(
        "7.8.9",
      );
    }

    expect(
      readFileSync(
        join(root, "packages/scanners/python/pyproject.toml"),
        "utf8",
      ),
    ).toMatch(/^version = "7\.8\.9"$/m);
    expect(
      readFileSync(join(root, "packages/app/src-tauri/Cargo.toml"), "utf8"),
    ).toMatch(/^version = "7\.8\.9"$/m);
    expect(
      readFileSync(
        join(root, "packages/scanners/kotlin/pyproject.toml"),
        "utf8",
      ),
    ).toMatch(/^version = "7\.8\.9"$/m);
    expect(
      readFileSync(
        join(root, "packages/scanners/csharp/pyproject.toml"),
        "utf8",
      ),
    ).toMatch(/^version = "7\.8\.9"$/m);
    expect(
      readFileSync(join(root, "packages/sensors/pyproject.toml"), "utf8"),
    ).toMatch(/^version = "7\.8\.9"$/m);
    expect(
      readFileSync(join(root, "packages/scanners/rust/Cargo.toml"), "utf8"),
    ).toMatch(/^version = "7\.8\.9"$/m);

    const lockAfter = readFileSync(
      join(root, "packages/scanners/rust/Cargo.lock"),
      "utf8",
    );

    expect(lockAfter).toContain(
      'name = "recognizer-scan-rust"\nversion = "7.8.9"',
    );
    expect(
      lockAfter.replace(
        'name = "recognizer-scan-rust"\nversion = "7.8.9"',
        'name = "recognizer-scan-rust"\nversion = "0.1.0"',
      ),
    ).toBe(lockBefore);
  });
});

describe("committedVersion", () => {
  it("reads the version a unit commits in its first manifest file", () => {
    const root = fixture();

    expect(committedVersion(root, "scan-rust")).toBe("0.1.0");
    expect(committedVersion(root, "scan-typescript")).toBe("0.1.0");
    expect(committedVersion(root, "sensors")).toBe("0.1.0");
    expect(() => committedVersion(root, "scan-cobol")).toThrow(/No unit/);
  });
});
