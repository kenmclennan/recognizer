import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { type PolicyDocuments, RepositoryRoot } from "@recognizer/core";
import { describe, expect, it } from "vitest";
import { stringify } from "yaml";
import { makeTempDir } from "../../../../tools/scripts/temp-dirs.mjs";
import { FakePolicyDocuments } from "../../../core/test/fakes/fake-policy-documents.js";
import { policyFile } from "../../src/adapters/filesystem/config-files.js";
import { PolicyDocumentsAdapter } from "../../src/adapters/filesystem/filesystem-policy-documents-adapter.js";
import { nodeIo } from "../../src/cli.js";

interface Subject {
  documents: PolicyDocuments;
  root: RepositoryRoot;
  hold(document: Record<string, unknown>): void;
  breakRead(): void;
}

function suite(title: string, make: () => Subject): void {
  describe(title, () => {
    it("reads an empty document when nothing is held", () => {
      const subject = make();

      expect(subject.documents.read(subject.root)).toEqual({
        ok: true,
        document: {},
      });
    });

    it("reads back the mapping the policy holds", () => {
      const subject = make();
      const document = {
        ignore: ["scripts/*"],
        forbid: [{ from: ["ui/**"], to: ["db/**"] }],
      };

      subject.hold(document);

      expect(subject.documents.read(subject.root)).toEqual({
        ok: true,
        document,
      });
    });

    it("reports a failed read with a reason, never as an empty document", () => {
      const subject = make();

      subject.breakRead();

      const read = subject.documents.read(subject.root);

      expect(read.ok).toBe(false);
      expect(!read.ok && read.reason.trim()).not.toBe("");
    });
  });
}

function realRoot(): { root: string; file: string } {
  const root = makeTempDir("policy-documents-");
  const file = policyFile(root);

  mkdirSync(dirname(file), { recursive: true });

  return { root, file };
}

suite("PolicyDocuments contract (fake)", () => {
  const documents = new FakePolicyDocuments();
  const root = RepositoryRoot.of("/work/repository");

  return {
    documents,
    root,
    hold: (document) => documents.hold(root, document),
    breakRead: () => documents.fail(root, "the policy could not be read"),
  };
});

suite("PolicyDocuments contract (real adapter)", () => {
  const { root, file } = realRoot();

  return {
    documents: new PolicyDocumentsAdapter(nodeIo()),
    root: RepositoryRoot.of(root),
    hold: (document) => writeFileSync(file, stringify(document)),
    breakRead: () => writeFileSync(file, "forbid: [a\n"),
  };
});

describe("PolicyDocumentsAdapter", () => {
  const readOf = (text: string) => {
    const { root, file } = realRoot();

    writeFileSync(file, text);

    return {
      file,
      read: new PolicyDocumentsAdapter(nodeIo()).read(RepositoryRoot.of(root)),
    };
  };

  it("is empty for an empty or comment-only policy file", () => {
    expect(readOf("").read).toEqual({ ok: true, document: {} });
    expect(readOf("# nothing yet\n").read).toEqual({ ok: true, document: {} });
  });

  it("is the parsed mapping of a present policy file", () => {
    expect(readOf("forbid:\n  - a/** -> b/**\n").read).toEqual({
      ok: true,
      document: { forbid: ["a/** -> b/**"] },
    });
  });

  it("refuses a policy file that is not valid YAML, naming the file", () => {
    const { file, read } = readOf("forbid: [a\n");

    expect(read.ok).toBe(false);
    expect(!read.ok && read.reason).toContain(`${file} is not valid YAML`);
  });

  it("refuses a policy file that does not hold a mapping", () => {
    const { file, read } = readOf("- a\n- b\n");

    expect(read).toEqual({
      ok: false,
      reason: `${file} does not hold a policy mapping`,
    });
  });

  it("reports a policy file it cannot read, naming the file", () => {
    const { root, file } = realRoot();

    mkdirSync(file);

    const read = new PolicyDocumentsAdapter(nodeIo()).read(
      RepositoryRoot.of(root),
    );

    expect(read.ok).toBe(false);
    expect(!read.ok && read.reason).toContain(`cannot read ${file}`);
  });
});
