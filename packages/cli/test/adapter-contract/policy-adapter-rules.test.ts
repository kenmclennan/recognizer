import { readFileSync } from "node:fs";
import { join } from "node:path";
import { InvalidRequest, RepositoryRoot } from "@recognizer/core";
import { describe, expect, it } from "vitest";
import { policyFile } from "../../src/adapters/filesystem/config-files.js";
import { PolicyAdapter } from "../../src/adapters/filesystem/policy-adapter.js";
import { parsePolicy } from "../../src/adapters/filesystem/policy-translator.js";
import { InputError } from "../../src/errors.js";
import { FakeIo } from "../support/index.js";

const ROOT = "/repo";
const REPO = join(__dirname, "../../../..");

const VALID = "forbid:\n  - a/** -> b/**\n";

describe("PolicyAdapter.rules", () => {
  it("is null when there is no policy file", () => {
    expect(
      new PolicyAdapter(new FakeIo()).rules(RepositoryRoot.of(ROOT)),
    ).toBeNull();
  });

  it("parses a present policy file", () => {
    const io = new FakeIo();

    io.writeFile(policyFile(ROOT), VALID);

    expect(new PolicyAdapter(io).rules(RepositoryRoot.of(ROOT))).toEqual(
      parsePolicy(VALID),
    );
  });

  it("throws the parse error for an invalid policy file", () => {
    const io = new FakeIo();

    io.writeFile(policyFile(ROOT), "forbid: 3\n");

    expect(() => new PolicyAdapter(io).rules(RepositoryRoot.of(ROOT))).toThrow(
      InputError,
    );
  });

  it("reads the committed fixture policy", () => {
    const text = readFileSync(
      join(REPO, "fixtures/check/.recognizer/policy.yaml"),
      "utf8",
    );
    const io = new FakeIo();

    io.writeFile(policyFile(ROOT), text);

    const rules = new PolicyAdapter(io).rules(RepositoryRoot.of(ROOT)) ?? [];

    expect(rules).toEqual(parsePolicy(text));
    expect(rules).toHaveLength(8);
    expect(rules.filter((rule) => rule.type === "forbid")).toHaveLength(6);
  });
});

describe("PolicyAdapter.document", () => {
  const documentOf = (text: string | null) => {
    const io = new FakeIo();

    if (text !== null) {
      io.writeFile(policyFile(ROOT), text);
    }

    return () => new PolicyAdapter(io).document(RepositoryRoot.of(ROOT));
  };

  it("is empty when there is no policy file", () => {
    expect(documentOf(null)()).toEqual({});
  });

  it("is empty for an empty or comment-only policy file", () => {
    expect(documentOf("")()).toEqual({});
    expect(documentOf("# nothing yet\n")()).toEqual({});
  });

  it("is the parsed mapping of a present policy file", () => {
    expect(documentOf(VALID)()).toEqual({ forbid: ["a/** -> b/**"] });
  });

  it("refuses a policy file that is not valid YAML, naming the file", () => {
    const read = documentOf("forbid: [a\n");

    expect(read).toThrow(InvalidRequest);
    expect(read).toThrow(`${policyFile(ROOT)} is not valid YAML`);
  });

  it("refuses a policy file that does not hold a mapping", () => {
    expect(documentOf("- a\n- b\n")).toThrow(
      `${policyFile(ROOT)} does not hold a policy mapping`,
    );
  });
});
