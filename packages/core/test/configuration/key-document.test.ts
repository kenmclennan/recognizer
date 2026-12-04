import { describe, expect, it } from "vitest";
import {
  CoreKeys,
  KeyDocument,
  type KeyedDocument,
  type KeySchema,
  KeySchemas,
} from "../../src/index.js";
import { FakeKeyedText } from "../fakes/fake-keyed-text.js";
import { STRUCTURE_KEYS } from "./structure-manifest.js";

const key = (
  name: string,
  type: string,
  extra: Record<string, unknown> = {},
) => ({
  key: name,
  type,
  description: "d",
  example: "e",
  ...extra,
});

const OTHER = {
  keys_version: 1,
  owner: "other",
  placeholders: { name: "^.+$" },
  sections: [
    {
      key: "tests.<name>",
      shape: "list-entry",
      identity: "name",
      description: "d",
      example: "e",
    },
  ],
  keys: [
    key("tests.<name>.directory", "path"),
    key("sensors.mutation.carry", "string", { multi: true }),
  ],
} as unknown as KeySchema;

const KEYS = KeySchemas.of([
  new CoreKeys().schema(),
  OTHER,
  STRUCTURE_KEYS,
]).publish("config");

const json = (value: unknown) => JSON.stringify(value, null, 2);

function documentOver(value: unknown) {
  const fake = new FakeKeyedText();
  const subjects: string[] = [];

  const doc = new KeyDocument(KEYS, (subject) => {
    subjects.push(subject);

    return fake.open(json(value), subject);
  });

  return { doc, subjects };
}

const emitted = (doc: KeyDocument) => JSON.parse(doc.emit());

describe("KeyDocument", () => {
  it("sets a key on an empty document and reports a change", () => {
    const { doc } = documentOver({});

    expect(doc.set("scanners.python", "2")).toEqual({
      status: "ok",
      changed: true,
    });
    expect(emitted(doc)).toEqual({ scanners: { python: "2" } });
  });

  it("reports no change when set writes the value already held", () => {
    const { doc } = documentOver({ scanners: { python: "2" } });

    expect(doc.get("scanners.python")).toEqual({ status: "ok", lines: ["2"] });
    expect(doc.set("scanners.python", "2")).toEqual({
      status: "ok",
      changed: false,
    });
  });

  it("reports no change when add repeats a list item", () => {
    const { doc } = documentOver({ sensors: { mutation: { carry: ["a"] } } });

    expect(doc.add("sensors.mutation.carry", "a")).toEqual({
      status: "ok",
      changed: false,
    });
  });

  it("reports a change when add appends a new list item", () => {
    const { doc } = documentOver({ sensors: { mutation: { carry: ["a"] } } });

    expect(doc.add("sensors.mutation.carry", "b")).toEqual({
      status: "ok",
      changed: true,
    });
    expect(emitted(doc)).toEqual({
      sensors: { mutation: { carry: ["a", "b"] } },
    });
  });

  it("drops an emptied holder for a warnings key on unset", () => {
    const { doc } = documentOver({
      sensors: { structure: { warnings: { complexity: { limit: 5 } } } },
    });

    expect(doc.unset("sensors.structure.warnings.complexity.limit")).toEqual({
      status: "ok",
      changed: true,
    });
    expect(emitted(doc).sensors.structure.warnings).toEqual({});
  });

  it("leaves the holder of an ordinary key on unset", () => {
    const { doc } = documentOver({ scanners: { python: "2" } });

    expect(doc.unset("scanners.python")).toEqual({
      status: "ok",
      changed: true,
    });
    expect(emitted(doc)).toEqual({ scanners: {} });
  });

  it("opens the document as config when unsetting a retired key", () => {
    const { doc, subjects } = documentOver({ overlays: [] });

    expect(doc.unset("overlays")).toEqual({ status: "ok", changed: true });
    expect(subjects).toEqual(["config"]);
  });

  it("resolves the key before it opens the document", () => {
    let opens = 0;

    const doc = new KeyDocument(KEYS, () => {
      opens += 1;

      return { refused: "x" };
    });

    const unknown = doc.set("no.such.key", "1");

    expect(unknown.status).toBe("refused");
    expect(unknown).not.toEqual({ status: "refused", reason: "x" });
    expect(opens).toBe(0);
    expect(doc.set("scanners.python", "2")).toEqual({
      status: "refused",
      reason: "x",
    });
  });

  it("reports no change when the section already exists", () => {
    const { doc } = documentOver({ sensors: { crap: {} } });

    expect(doc.addSection("sensors.crap")).toEqual({
      status: "ok",
      changed: false,
    });
  });

  it("reports no change when the list entry section already exists", () => {
    const { doc } = documentOver({ tests: [{ name: "mine" }] });

    expect(doc.addSection("tests.mine")).toEqual({
      status: "ok",
      changed: false,
    });
  });

  it("refuses to add a section where the key holds a scalar", () => {
    const { doc } = documentOver({ sensors: { crap: 5 } });

    expect(doc.addSection("sensors.crap").status).toBe("refused");
  });

  it("removes the holder when the last list entry section goes", () => {
    const { doc } = documentOver({ tests: [{ name: "mine" }] });

    expect(doc.removeSection("tests.mine")).toEqual({
      status: "ok",
      changed: true,
    });
    expect(emitted(doc)).toEqual({});
  });

  it("removes the list key when unset takes its only item", () => {
    const { doc } = documentOver({ sensors: { mutation: { carry: ["a"] } } });

    expect(doc.unset("sensors.mutation.carry", "a")).toEqual({
      status: "ok",
      changed: true,
    });
    expect(emitted(doc).sensors.mutation).toEqual({});
  });

  it("keeps the list key when unset leaves another item", () => {
    const { doc } = documentOver({
      sensors: { mutation: { carry: ["a", "b"] } },
    });

    doc.unset("sensors.mutation.carry", "a");

    expect(emitted(doc).sensors.mutation).toEqual({ carry: ["b"] });
  });

  it("lists listable names and skips the unlistable ones", () => {
    const { doc } = documentOver({ scanners: { python: "2" }, "a.b": "x" });

    expect(doc.list()).toEqual({
      lines: ["scanners.python=2"],
      skipped: ["a.b"],
    });
  });

  it("throws on emit when nothing opened the document", () => {
    const opened: KeyedDocument | { refused: string } = { refused: "x" };
    const doc = new KeyDocument(KEYS, () => opened);

    expect(() => doc.emit()).toThrow();
  });
});
