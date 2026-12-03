import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Neighbours } from "@recognizer/core";
import { describe, expect, it } from "vitest";
import { run } from "../src/cli.js";
import { COMMANDS } from "../src/commands.js";
import { REPO } from "./helpers.js";
import { validatedRepository as validateScan } from "./repository-from.js";
import {
  BIN,
  type FakeOptions,
  fakeIo,
  hashedScan,
  mountedModules,
  ROOT,
} from "./scan-helpers.js";
import { FakeStructureSensor } from "./support/fake-structure-sensor.js";
import { describerManifestText } from "./support/manifest-text.js";
import { sensorManifest } from "./support/sensor-program.js";
import { StructureFindingFactory } from "./support/structure-finding-factory.js";
import { StructureMeasureFactory } from "./support/structure-measure-factory.js";
import { StructureResultFactory } from "./support/structure-result-factory.js";

const COMMIT = "abc123";
const EMPTY_HASH = createHash("sha256").update("").digest("hex");
const CACHE = `${ROOT}/.recognizer/cache/scan.python.json`;

function read(path: string) {
  return readFileSync(join(REPO, path), "utf8");
}

const python = JSON.parse(read("fixtures/python/expected-scan.json"));
const warnings = JSON.parse(read("fixtures/check-warnings/scan.json"));

function repository(
  scan: Record<string, unknown>,
  extra: Record<string, string> = {},
  options: FakeOptions = {},
  hashed = false,
) {
  return fakeIo({
    commit: COMMIT,
    files: {
      [`${ROOT}/a.py`]: "",
      ...(hashed ? mountedModules(scan) : {}),
      [CACHE]: JSON.stringify(
        hashed
          ? hashedScan(scan, COMMIT)
          : {
              ...scan,
              commit: COMMIT,
              modified: false,
              files: [],
            },
      ),
      ...extra,
    },
    ...options,
  });
}

function ask(
  scan: Record<string, unknown>,
  argv: string[],
  extra: Record<string, string> = {},
  options: FakeOptions = {},
  sensor: FakeStructureSensor | null = null,
) {
  const fake = repository(scan, extra, options, sensor !== null);

  sensor?.settle(
    {
      ...fake.io,
      files: {
        writeFile: (path: string, text: string) => fake.files.set(path, text),
      },
    } as never,
    ROOT,
  );

  const code = run([...argv, "--repository", ROOT], fake.io) as number;

  return { code, out: fake.out(), err: fake.err(), fake };
}

describe("find", () => {
  it("matches order by file path and by member name, in json", () => {
    const { code, out } = ask(python, ["find", "order", "--json"]);
    const document = JSON.parse(out);

    expect(code).toBe(0);
    expect(document.text).toBe("order");
    expect(document.modules.map((m: { id: string }) => m.id)).toEqual([
      "shop/domain/order.py",
    ]);
    expect(
      document.members.map(
        (m: { module: string; name: string }) => `${m.module}::${m.name}`,
      ),
    ).toEqual([
      "shop/domain/order.py::Order",
      "shop/domain/order.py::new_order",
    ]);
    expect(document.members[0]).toEqual({
      module: "shop/domain/order.py",
      name: "Order",
      kind: "class",
      line: 9,
      exported: true,
    });
  });

  it("prints both sections in text", () => {
    const { out } = ask(python, ["find", "order"]);

    expect(out.split("\n")[0]).toBe("1 file, 2 members matched");
    expect(out).toContain("files\n  shop/domain/order.py\n");
    expect(out).toContain("  shop/domain/order.py::Order  class  line 9");
  });

  it("prints only the files section for a path-only match", () => {
    const { out } = ask(python, ["find", "adapters"]);

    expect(out).toContain("files\n");
    expect(out).not.toContain("members\n");
  });

  it("prints only the members section for a name-only match", () => {
    const { out } = ask(python, ["find", "new_order"]);

    expect(out).toContain("members\n");
    expect(out).not.toContain("files\n");
  });

  it("is case-insensitive", () => {
    const { out } = ask(python, ["find", "ORDER", "--json"]);

    expect(JSON.parse(out).members).toHaveLength(2);
  });

  it("exits 0 with empty lists when nothing matches", () => {
    const { code, out } = ask(python, ["find", "zzzz", "--json"]);

    expect(code).toBe(0);
    expect(JSON.parse(out)).toEqual({ text: "zzzz", modules: [], members: [] });
  });

  it("exits 2 without the text", () => {
    expect(ask(python, ["find"]).code).toBe(2);
  });
});

describe("show", () => {
  const order = "shop/domain/order.py";

  it("lists only exported members and counts the rest as hidden", () => {
    const { code, out } = ask(python, ["show", order, "--json"]);
    const document = JSON.parse(out);

    expect(code).toBe(0);
    expect(document.module).toBe(order);
    expect(document.usedBy).toBe(4);
    expect(document.members.map((m: { name: string }) => m.name)).toEqual([
      "Order",
    ]);
    expect(document.hiddenPrivate).toBe(6);
    expect(document.members[0].visibility).toBe("public");
    expect(document.members[0].fields).toEqual([
      { signature: "id: str", line: 10, private: false },
      { signature: "items: int", line: 11, private: false },
    ]);
    expect(document.members[0].methods).toEqual([
      { signature: "total() → int", line: 14, private: false },
    ]);
  });

  it("recognizer show <folder> reads the folder row from the overlay", () => {
    const measures = new StructureMeasureFactory();
    const sensor = new FakeStructureSensor(
      new StructureResultFactory().result({
        commit: COMMIT,
        inputs: { [order]: EMPTY_HASH },
        metrics: [measures.module({ id: order })],
        folderMetrics: [measures.folder({ id: "shop/domain", afferent: 3 })],
      }),
    );
    const { code, out } = ask(
      python,
      ["show", "shop/domain", "--json"],
      {},
      {},
      sensor,
    );
    const document = JSON.parse(out);

    expect(code).toBe(0);
    expect(document.folder).toBe("shop/domain");
    expect(document.metrics.id).toBe("shop/domain");
    expect(document.metrics.folder_afferent).toBe(3);
    expect(document.measured).toBe(true);
    expect(document.line).toBe(
      Object.entries(document.metrics)
        .filter(([name]) => name !== "id")
        .map(
          ([name, value]) =>
            `${name} ${value === null ? "unknown" : Number.isInteger(value) ? value : (value as number).toFixed(2)}`,
        )
        .join(" \u00b7 "),
    );
    expect(ask(python, ["show", "shop/domain/"], {}, {}, sensor).out).toContain(
      document.line,
    );
    expect(ask(python, ["show", "nowhere"], {}, {}, sensor).code).toBe(2);
    expect(
      ask(python, ["show", "shop/domain"], {}, {}, sensor).out,
    ).not.toContain("Zone");
  });

  it("recognizer show <folder> with no overlay says not measured", () => {
    const text = ask(python, ["show", "shop/domain"]);
    const json = JSON.parse(ask(python, ["show", "shop/domain", "--json"]).out);

    expect(text.code).toBe(0);
    expect(text.out.split("\n")[0]).toMatch(
      /^shop\/domain {2}folder {2}\d+ files?$/,
    );
    expect(json).toMatchObject({
      folder: "shop/domain",
      metrics: null,
      line: null,
      measured: false,
    });
    expect(ask(python, ["show", "nowhere"]).code).toBe(2);
  });

  it("lists every member with --private", () => {
    const { out } = ask(python, ["show", order, "--private", "--json"]);
    const document = JSON.parse(out);
    const names = document.members.map((m: { name: string }) => m.name);

    expect(names).toEqual([
      "MAX_ITEMS",
      "Order",
      "new_order",
      "_build",
      "_private",
    ]);
    expect(document.hiddenPrivate).toBe(0);
    expect(document.members[1].fields).toHaveLength(3);
    expect(document.members[1].methods).toHaveLength(2);
  });

  it("writes signatures for a function, a constant and a class", () => {
    const { out } = ask(python, ["show", order, "--private", "--json"]);
    const signatures = Object.fromEntries(
      JSON.parse(out).members.map((m: { name: string; signature: string }) => [
        m.name,
        m.signature,
      ]),
    );

    expect(signatures.new_order).toBe("new_order(order_id) → Order");
    expect(signatures._build).toBe("_build(order_id: str) → Order");
    expect(signatures.MAX_ITEMS).toBe("MAX_ITEMS = 100");
    expect(signatures.Order).toBe("class Order dataclass");
  });

  it("writes a property as name: type and tags after a method", () => {
    const scan = structuredClone(python);
    const module = scan.modules.find((m: { id: string }) => m.id === order);

    module.members.push({
      name: "Shape",
      kind: "class",
      line: 40,
      exported: true,
      bases: ["Base"],
      methods: [
        {
          name: "area",
          line: 41,
          params: [],
          private: false,
          returns: "float",
          tags: ["property"],
        },
        {
          name: "make",
          line: 44,
          private: false,
          params: [{ name: "n", type: "int" }],
          tags: ["static", "async"],
        },
      ],
    });

    const document = JSON.parse(ask(scan, ["show", order, "--json"]).out);
    const shape = document.members.find(
      (m: { name: string }) => m.name === "Shape",
    );

    expect(shape.signature).toBe("class Shape extends Base");
    expect(
      shape.methods.map((m: { signature: string }) => m.signature),
    ).toEqual(["area: float", "make(n: int) static async"]);
  });

  it("prints a header, members with nested fields and the hidden count in text", () => {
    const { out } = ask(python, ["show", order]);
    const lines = out.split("\n");

    expect(lines[0]).toBe(`${order}  module  uses 0  used by 4`);
    expect(lines[1]).toBe("responsibility: [missing]");
    expect(lines[2]).toBe(`run recognizer describe ${order} to write it`);
    expect(lines[3]).toBe("9  public  class  Order dataclass");
    expect(lines[4]).toBe("    10  public  field  id: str");
    expect(out).toContain("    14  public  method  total() → int");
    expect(out).toContain("6 private hidden");
    expect(out).toContain("no findings");
    expect(out).not.toContain("zone");
  });

  it("reports the cycle warning the structure sensor found", () => {
    const money = "app/domain/money.py";
    const sensor = new FakeStructureSensor(
      new StructureResultFactory().result({
        commit: COMMIT,
        inputs: { [money]: EMPTY_HASH },
        warnings: [
          new StructureFindingFactory().warning("cycle", { files: [money] }),
        ],
        metrics: [new StructureMeasureFactory().module({ id: money })],
      }),
    );
    const cycle = JSON.parse(
      ask(warnings, ["show", money, "--json"], {}, {}, sensor).out,
    );

    expect(cycle.findings.map((f: { why: string }) => f.why)).toContain(
      "Levelization",
    );
    expect(cycle.findings[0]).toEqual(
      expect.objectContaining({ severity: expect.any(String) }),
    );
  });

  it("names a principle the installed sensor publishes", () => {
    const manifest = JSON.parse(sensorManifest("crap"));

    manifest.principles = [
      { id: "published-id", name: "A principle the sensor publishes" },
    ];

    const findings = JSON.parse(
      read("schema/findings-examples/valid/crap.json"),
    );

    findings.commit = COMMIT;
    findings.inputs = { [order]: EMPTY_HASH };
    findings.findings = [findings.findings[0]];
    findings.findings[0].principle = "published-id";
    findings.findings[0].evidence.modules = [order];
    findings.findings[0].evidence.members[0].module = order;
    findings.findings[0].evidence.members[0].file = order;

    const fake = repository(
      python,
      {
        [CACHE]: JSON.stringify({
          ...python,
          commit: COMMIT,
          modified: false,
          files: [{ path: order, hash: EMPTY_HASH }],
        }),
        [`${ROOT}/${order}`]: "",
        [`${ROOT}/.recognizer/cache/findings/crap.json`]:
          JSON.stringify(findings),
        [`${ROOT}/.recognizer/config.yaml`]: "sensors:\n  crap: {}\n",
      },
      {
        onPath: ["recognizer-sense-crap"],
        programs: {
          "recognizer-sense-crap": () => ({
            started: true,
            status: 0,
            stdout: JSON.stringify(manifest),
            stderr: "",
          }),
        },
      },
    );

    const code = run(["show", order, "--repository", ROOT], fake.io);

    expect(fake.err()).toBe("");
    expect(code).toBe(0);
    expect(fake.out()).toContain("(A principle the sensor publishes)");
  });

  it("refuses the removed --hub-threshold flag on show and files", () => {
    for (const argv of [
      ["show", "app/domain/money.py", "--hub-threshold", "3"],
      ["modules", "--hub-threshold", "3"],
    ]) {
      const result = ask(warnings, argv);

      expect(result.code).toBe(2);
      expect(result.out).toBe("");
      expect(result.err).not.toBe("");
    }
  });

  it("exits 2 for an unknown file", () => {
    const { code, err } = ask(python, ["show", "nope.py"]);

    expect(code).toBe(2);
    expect(err).toContain("no such file: nope.py");
  });

  describe("responsibility", () => {
    const describing: FakeOptions = {
      onPath: ["recognizer-describe-it"],
      programs: {
        "recognizer-describe-it": (args) =>
          args.at(-1) === "manifest"
            ? { stdout: describerManifestText("1") }
            : undefined,
      },
    };
    const source = "print('hi')\n";
    const hash = (text: string) =>
      createHash("sha256").update(text, "utf8").digest("hex");
    const entry = (sourceText: string) =>
      JSON.stringify({
        schema_version: 1,
        modules: {
          [order]: {
            line: "Holds an order.",
            source_hash: hash(sourceText),
            describer: [
              `${BIN}/recognizer-describe-it`,
              "run",
              "--model",
              "{model}",
              "{request}",
            ],
            version: "1",
          },
        },
      });
    const status = (
      extra: Record<string, string>,
      options: FakeOptions = {},
    ) => {
      const text = extra[`${ROOT}/${order}`];
      const cache: Record<string, string> =
        text === undefined
          ? {}
          : {
              [CACHE]: JSON.stringify({
                ...python,
                commit: COMMIT,
                modified: false,
                files: [{ path: order, hash: hash(text) }],
              }),
            };

      return JSON.parse(
        ask(python, ["show", order, "--json"], { ...cache, ...extra }, options)
          .out,
      ).responsibility;
    };

    it("is current when the line matches the source and the describer", () => {
      expect(
        status(
          {
            [`${ROOT}/.recognizer/responsibilities.json`]: entry(source),
            [`${ROOT}/${order}`]: source,
          },
          describing,
        ),
      ).toEqual({ status: "current", line: "Holds an order." });
    });

    it("is out of date after the source changes", () => {
      expect(
        status(
          {
            [`${ROOT}/.recognizer/responsibilities.json`]: entry(source),
            [`${ROOT}/${order}`]: "changed\n",
          },
          describing,
        ),
      ).toEqual({ status: "out-of-date", line: "Holds an order." });
    });

    it("is unchecked with an entry and no describer", () => {
      expect(
        status({
          [`${ROOT}/.recognizer/responsibilities.json`]: entry(source),
          [`${ROOT}/${order}`]: source,
        }),
      ).toEqual({ status: "unchecked", line: "Holds an order." });
    });

    it("is missing with no entry", () => {
      expect(status({})).toEqual({ status: "missing", line: null });
    });

    it("is unchecked with no line when the responsibilities file is invalid", () => {
      expect(
        status({
          [`${ROOT}/.recognizer/responsibilities.json`]: "not json",
        }),
      ).toEqual({ status: "unchecked", line: null });
    });
  });
});

describe("modules", () => {
  const sets = Neighbours.neighbourSets(
    python.edges,
    new Set(Neighbours.moduleNames(validateScan(python))),
  );
  const rows = (
    argv: string[],
    scan = python,
    sensor: FakeStructureSensor | null = null,
  ) =>
    JSON.parse(ask(scan, ["modules", ...argv, "--json"], {}, {}, sensor).out);
  const money = "app/domain/money.py";
  const audit = "app/adapters/audit.py";
  const findingsOnMoneyAndAudit = () => {
    const findings = new StructureFindingFactory();
    const measures = new StructureMeasureFactory();

    return new FakeStructureSensor(
      new StructureResultFactory().result({
        commit: COMMIT,
        inputs: { [money]: EMPTY_HASH, [audit]: EMPTY_HASH },
        warnings: [
          findings.warning("cycle", { files: [money] }),
          findings.warning("orphan", { files: [money] }),
          findings.warning("unused_exports", { files: [audit] }),
        ],
        metrics: [
          measures.module({ id: money }),
          measures.module({ id: audit }),
        ],
      }),
    );
  };

  it("lists every file with total and count", () => {
    const document = rows([]);

    expect(document.total).toBe(15);
    expect(document.count).toBe(15);
    expect(document.modules.map((m: { id: string }) => m.id)).toEqual(
      [...document.modules.map((m: { id: string }) => m.id)].sort(),
    );
  });

  it("agrees with moduleCounts", () => {
    for (const row of rows([]).modules) {
      expect({ uses: row.uses, usedBy: row.usedBy }).toEqual({
        uses: Neighbours.moduleCounts(sets, row.id).uses,
        usedBy: Neighbours.moduleCounts(sets, row.id).usedBy,
      });
    }
  });

  it("filters by folder", () => {
    const ids = rows(["--folder", "shop/domain"]).modules.map(
      (m: { id: string }) => m.id,
    );

    expect(ids.length).toBeGreaterThan(0);
    expect(ids.every((id: string) => id.startsWith("shop/domain/"))).toBe(true);
  });

  it("filters by used-by and uses minimums from the counts", () => {
    const expectedUsedBy = Neighbours.moduleNames(validateScan(python))
      .filter((id) => Neighbours.moduleCounts(sets, id).usedBy >= 4)
      .sort();
    const expectedUses = Neighbours.moduleNames(validateScan(python))
      .filter((id) => Neighbours.moduleCounts(sets, id).uses >= 2)
      .sort();

    expect(
      rows(["--min-used-by", "4"]).modules.map((m: { id: string }) => m.id),
    ).toEqual(expectedUsedBy);
    expect(expectedUsedBy).toContain("shop/domain/order.py");
    expect(
      rows(["--min-uses", "2"]).modules.map((m: { id: string }) => m.id),
    ).toEqual(expectedUses);
  });

  it("keeps total when a folder and a threshold match nothing", () => {
    const document = rows(["--folder", "shop/domain", "--min-uses", "99"]);

    expect(document.count).toBe(0);
    expect(document.total).toBe(15);
    expect(document.modules).toEqual([]);
  });

  it("keeps only files with findings for --findings", () => {
    const document = rows(["--findings"], warnings, findingsOnMoneyAndAudit());
    const ids = document.modules.map((m: { id: string }) => m.id);

    expect(ids).toEqual([audit, money]);
    expect(
      document.modules.every((m: { findings: number }) => m.findings > 0),
    ).toBe(true);
    expect(document.total).toBe(9);
  });

  it("sorts descending by each key with ties by id", () => {
    for (const [flag, key] of [
      ["uses", "uses"],
      ["used-by", "usedBy"],
    ] as const) {
      const sorted = rows(["--sort", flag]).modules;

      for (let i = 1; i < sorted.length; i += 1) {
        const [a, b] = [sorted[i - 1], sorted[i]];

        expect(a[key] > b[key] || (a[key] === b[key] && a.id < b.id)).toBe(
          true,
        );
      }
    }

    const byFindings = rows(
      ["--sort", "findings"],
      warnings,
      findingsOnMoneyAndAudit(),
    ).modules;

    expect(
      byFindings
        .slice(0, 2)
        .map((m: { id: string; findings: number }) => [m.id, m.findings]),
    ).toEqual([
      [money, 2],
      [audit, 1],
    ]);
  });

  it("sorts by id ascending and flips with --reverse", () => {
    const forward = rows(["--sort", "id"]).modules.map(
      (m: { id: string }) => m.id,
    );
    const reversed = rows(["--reverse"]).modules.map(
      (m: { id: string }) => m.id,
    );

    expect(reversed).toEqual([...forward].reverse());
  });

  it("limits after sorting", () => {
    const document = rows(["--sort", "used-by", "--limit", "2"]);

    expect(document.count).toBe(2);
    expect(document.total).toBe(15);
    expect(document.modules[0].id).toBe("shop/domain/customer.py");
  });

  it("prints a count line and one row per file in text", () => {
    const { out } = ask(python, ["modules", "--limit", "2"]);
    const lines = out.trimEnd().split("\n");

    expect(lines[0]).toBe("2 of 15 files");
    expect(lines).toHaveLength(3);
    expect(lines[1]).toMatch(
      /^\S+ {2}\w+ {2}uses \d+ {2}used by \d+ {2}findings \d+$/,
    );
  });

  it.each([
    [["--limit", "0"]],
    [["--limit", "x"]],
    [["--sort", "name"]],
    [["--min-uses", "-1"]],
    [["extra"]],
  ])("exits 2 for %j", (argv) => {
    expect(ask(python, ["modules", ...argv]).code).toBe(2);
  });
});

describe("json on a triggered scan", () => {
  it("keeps stdout parseable when a scan ran first", () => {
    const fake = fakeIo({
      commit: COMMIT,
      files: {
        [`${ROOT}/a.py`]: "",
        [CACHE]: JSON.stringify({ ...python, commit: "old", files: [] }),
      },
      scanners: {
        "recognizer-scan-python": {
          output: JSON.stringify({ ...python, commit: COMMIT, files: [] }),
        },
      },
    });
    const code = run(["modules", "--json", "--repository", ROOT], fake.io);

    expect(code).toBe(0);
    expect(JSON.parse(fake.out()).total).toBe(15);
    expect(fake.err()).not.toBe("");
  });
});

describe("table examples", () => {
  it.each(["find", "show", "modules", "check"])(
    "the %s example runs against the python sample and exits 0",
    (name) => {
      const example = COMMANDS.find((command) => command.name === name)
        ?.examples[0]?.command as string;
      const argv = example
        .split(" ")
        .slice(1)
        .map((word) => (word === "fixtures/python/sample" ? ROOT : word));
      const fake = repository(python);

      expect(run(argv, fake.io)).toBe(0);
    },
  );
});
