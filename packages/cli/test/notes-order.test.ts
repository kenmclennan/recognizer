import {
  NoteDrop,
  NoteOrderError,
  type ViewNote,
  ViewNotes,
} from "@recognizer/core";
import { describe, expect, it } from "vitest";

const note = (module: string, text = module): ViewNote => ({
  module,
  text,
  by: "Ken",
});
const paths = (notes: ViewNote[]) => notes.map((n) => n.module);
const list = () => [note("a.py"), note("b.py"), note("c.py")];

describe("ViewNotes.append", () => {
  it("appends a new path last", () => {
    expect(paths(new ViewNotes(list()).append(note("d.py")))).toEqual([
      "a.py",
      "b.py",
      "c.py",
      "d.py",
    ]);
  });

  it("replaces a held path in its place", () => {
    const next = new ViewNotes(list()).append(note("b.py", "new"));

    expect(paths(next)).toEqual(["a.py", "b.py", "c.py"]);
    expect(next[1]?.text).toBe("new");
  });
});

describe("ViewNotes.place", () => {
  it("places after a held path", () => {
    expect(
      paths(new ViewNotes(list()).place(note("d.py"), { after: "a.py" })),
    ).toEqual(["a.py", "d.py", "b.py", "c.py"]);
  });

  it("places first and last", () => {
    expect(paths(new ViewNotes(list()).place(note("d.py"), "first"))[0]).toBe(
      "d.py",
    );
    expect(
      paths(new ViewNotes(list()).place(note("d.py"), "last")).at(-1),
    ).toBe("d.py");
  });

  it("moves a held note", () => {
    expect(paths(new ViewNotes(list()).place(note("c.py"), "first"))).toEqual([
      "c.py",
      "a.py",
      "b.py",
    ]);
    expect(
      paths(new ViewNotes(list()).place(note("a.py"), { after: "c.py" })),
    ).toEqual(["b.py", "c.py", "a.py"]);
  });

  it("throws after itself or after an unheld path", () => {
    expect(() =>
      new ViewNotes(list()).place(note("a.py"), { after: "a.py" }),
    ).toThrow("no note on a.py to place after");
    expect(() =>
      new ViewNotes(list()).place(note("d.py"), { after: "z.py" }),
    ).toThrow(NoteOrderError);
  });
});

describe("ViewNotes.move", () => {
  it("moves to the start, the end and clamps", () => {
    expect(paths(new ViewNotes(list()).move("c.py", 0))).toEqual([
      "c.py",
      "a.py",
      "b.py",
    ]);
    expect(paths(new ViewNotes(list()).move("a.py", 2))).toEqual([
      "b.py",
      "c.py",
      "a.py",
    ]);
    expect(paths(new ViewNotes(list()).move("a.py", 99))).toEqual([
      "b.py",
      "c.py",
      "a.py",
    ]);
    expect(paths(new ViewNotes(list()).move("c.py", -4))).toEqual([
      "c.py",
      "a.py",
      "b.py",
    ]);
  });

  it("leaves the list alone for an unheld path", () => {
    expect(paths(new ViewNotes(list()).move("z.py", 0))).toEqual([
      "a.py",
      "b.py",
      "c.py",
    ]);
  });
});

describe("ViewNotes.reorder", () => {
  it("returns the notes in the given order", () => {
    expect(
      paths(new ViewNotes(list()).reorder(["c.py", "a.py", "b.py"])),
    ).toEqual(["c.py", "a.py", "b.py"]);
  });

  it("names a missing, an extra and a repeated path together", () => {
    try {
      new ViewNotes(list()).reorder(["a.py", "a.py", "x.py", "b.py"]);
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(NoteOrderError);
      expect((error as NoteOrderError).messages).toEqual([
        "c.py is missing from the order",
        "no note on x.py",
        "a.py is repeated",
      ]);
    }
  });

  it("accepts an empty list for no notes", () => {
    expect(new ViewNotes([]).reorder([])).toEqual([]);
  });
});

describe("ViewNotes.numberOf", () => {
  it("is 1-based or null", () => {
    expect(new ViewNotes(list()).numberOf("a.py")).toBe(1);
    expect(new ViewNotes(list()).numberOf("c.py")).toBe(3);
    expect(new ViewNotes(list()).numberOf("z.py")).toBeNull();
  });
});

describe("NoteDrop.indexAt", () => {
  const midpoints = [10, 30, 50];

  it("finds the insertion index", () => {
    expect(new NoteDrop(midpoints).indexAt(0)).toBe(0);
    expect(new NoteDrop(midpoints).indexAt(20)).toBe(1);
    expect(new NoteDrop(midpoints).indexAt(10)).toBe(0);
    expect(new NoteDrop(midpoints).indexAt(51)).toBe(3);
    expect(new NoteDrop([]).indexAt(5)).toBe(0);
  });
});
