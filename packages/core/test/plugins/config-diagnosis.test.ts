import { describe, expect, it } from "vitest";
import {
  ConfigDiagnosis,
  type PluginRegistrations,
  Registration,
  RegistrationFileName,
  type RepositoryChecks,
  RepositoryRoot,
  RepositoryTarget,
} from "../../src/index.js";
import { FakePluginRegistrations } from "../fakes/fake-plugin-registrations.js";
import { FakeRepositoryChecks } from "../fakes/fake-repository-checks.js";

const ROOT = "/repo";

function readConfigArea(
  repository: RepositoryChecks,
  registrations: PluginRegistrations,
  root: string,
  named: boolean,
) {
  const repositoryRoot = RepositoryRoot.of(root);
  const diagnosis = new ConfigDiagnosis(
    repository.configDocument(repositoryRoot),
    repository.configDisplayName,
    new RepositoryTarget(root, named),
    registrations.entries(),
  );

  return diagnosis.reading(
    diagnosis.parsed()
      ? {
          keys: repository.publishedKeys(repositoryRoot),
          schema: repository.configSchemaMessages(diagnosis.cleaned()),
        }
      : { keys: [], schema: [] },
  );
}
const CONFIG_FILE = ".recognizer/config.yaml";
const SENSE = ["recognizer", "sense", ""].join("-");
const DESCRIBE = ["recognizer", "describe", ""].join("-");

function area(
  document: unknown,
  options: { named?: boolean; messages?: string[] } = {},
) {
  const repository = new FakeRepositoryChecks();

  repository.configDocumentValue = { kind: "parsed", document };
  repository.schemaMessageList = options.messages ?? [];

  return {
    repository,
    read: () =>
      readConfigArea(
        repository,
        new FakePluginRegistrations(),
        ROOT,
        options.named ?? false,
      ),
  };
}

describe("ConfigDiagnosis.reading", () => {
  it("reports nothing and the empty registration for an absent config", () => {
    const repository = new FakeRepositoryChecks();
    const reading = readConfigArea(
      repository,
      new FakePluginRegistrations(),
      ROOT,
      false,
    );

    expect(reading).toEqual({
      problems: [],
      registered: {
        specs: [],
        named: {},
        install: {},
        sensors: [],
        describer: false,
      },
    });
    expect(repository.keyReads).toBe(0);
  });

  it("reports one config-yaml problem and skips registration for unparseable YAML", () => {
    const repository = new FakeRepositoryChecks();

    repository.configDocumentValue = { kind: "unparseable", message: "bad" };

    const reading = readConfigArea(
      repository,
      new FakePluginRegistrations(),
      ROOT,
      false,
    );

    expect(reading).toEqual({
      problems: [
        {
          code: "config-yaml",
          subject: CONFIG_FILE,
          line: "config is not valid YAML: bad",
          fix: {
            text: `correct the YAML in ${CONFIG_FILE}`,
            command: null,
          },
        },
      ],
      registered: { skipped: "config has problems" },
    });
    expect(repository.keyReads).toBe(0);
  });

  describe("retired keys", () => {
    it("gives an unset command, quoted repository when named", () => {
      const plain = area({ overlays: {} }).read();
      const named = area({ overlays: {} }, { named: true }).read();

      expect(plain.problems).toEqual([
        {
          code: "config-retired",
          subject: "overlays",
          line: expect.stringContaining("config/overlays is retired"),
          fix: {
            text: "recognizer config --unset overlays",
            command: "recognizer config --unset overlays",
          },
        },
      ]);
      expect(named.problems[0]?.fix.command).toBe(
        "recognizer config --unset overlays --repository /repo",
      );
    });

    it("quotes a repository path that needs it", () => {
      const repository = new FakeRepositoryChecks();

      repository.configDocumentValue = {
        kind: "parsed",
        document: { overlays: {} },
      };

      const reading = readConfigArea(
        repository,
        new FakePluginRegistrations(),
        "/my repo's",
        true,
      );

      expect(reading.problems[0]?.fix.command).toBe(
        "recognizer config --unset overlays --repository '/my repo'\\''s'",
      );
    });

    it("gives the migration for the tolerated thresholds sensor", () => {
      const found = area(
        { sensors: { thresholds: {} } },
        { named: true },
      ).read().problems[0];

      expect(found?.code).toBe("config-retired");
      expect(found?.subject).toBe("sensors.thresholds");
      expect(found?.line).not.toContain("recognizer doctor gives the commands");
      expect(found?.fix.command).toContain("--repository /repo");
    });
  });

  describe("empty sections", () => {
    it("gives a remove-section command for a sensor entry", () => {
      const found = area({ sensors: { mine: null } }, { named: true }).read()
        .problems[0];

      expect(found).toEqual({
        code: "config-empty",
        subject: "sensors.mine",
        line: "config sensors.mine is empty: delete the section or give it settings",
        fix: {
          text: "recognizer config --remove-section sensors.mine --repository /repo",
          command:
            "recognizer config --remove-section sensors.mine --repository /repo",
        },
      });
    });

    it("gives a text fix for a top-level key", () => {
      expect(area({ scanners: null }).read().problems[0]).toEqual({
        code: "config-empty",
        subject: "scanners",
        line: "config scanners is empty: delete the section or give it settings",
        fix: {
          text: `delete scanners in ${CONFIG_FILE}, or give it settings`,
          command: null,
        },
      });
    });
  });

  it("reports a duplicate suite with a text fix", () => {
    const found = area({
      tests: [{ name: "unit" }, { name: "unit" }],
    }).read().problems[0];

    expect(found).toEqual({
      code: "config-duplicate-suite",
      subject: "unit",
      line: "config/tests the test suite name unit is used twice",
      fix: {
        text: `rename or remove one of the test suites named unit in ${CONFIG_FILE}`,
        command: null,
      },
    });
  });

  it("reports a retired published setting", () => {
    const { read, repository } = area({ coverage: { old: 1 } });

    repository.keyList = [{ key: "coverage.old", retired: "use new" }];

    expect(read().problems).toEqual([
      {
        code: "config-retired",
        subject: "coverage.old",
        line: "config/coverage/old is retired: use new",
        fix: {
          text: "recognizer config --unset coverage.old",
          command: "recognizer config --unset coverage.old",
        },
      },
    ]);
  });

  it("reports schema messages as config-invalid and skips registration", () => {
    const reading = area(
      { sensors: {} },
      { messages: ["config/sensors/x must be object", "config must have y"] },
    ).read();

    expect(reading.problems).toEqual([
      {
        code: "config-invalid",
        subject: "sensors.x",
        line: "config/sensors/x must be object",
        fix: {
          text: `correct sensors.x in ${CONFIG_FILE}`,
          command: null,
        },
      },
      {
        code: "config-invalid",
        subject: "config",
        line: "config must have y",
        fix: { text: `correct config in ${CONFIG_FILE}`, command: null },
      },
    ]);
    expect(reading.registered).toEqual({ skipped: "config has problems" });
  });

  it("skips the manifest check when a schema message is present", () => {
    const reading = area(
      { sensors: { mine: { command: [`${SENSE}mine`] } } },
      { messages: ["config bad"] },
    ).read();

    expect(reading.problems.map((one) => one.code)).toEqual(["config-invalid"]);
  });

  it("orders retired keys, empty sections, duplicates, retired settings, invalid", () => {
    const { read, repository } = area(
      {
        overlays: {},
        scanners: null,
        tests: [{ name: "a" }, { name: "a" }],
        coverage: { old: 1 },
      },
      { messages: ["config bad"] },
    );

    repository.keyList = [{ key: "coverage.old", retired: "gone" }];

    expect(read().problems.map((one) => one.code)).toEqual([
      "config-retired",
      "config-empty",
      "config-duplicate-suite",
      "config-retired",
      "config-invalid",
    ]);
  });

  it("a registered structure sensor adds a spec and no problem to the config area", () => {
    const repository = new FakeRepositoryChecks();
    const registrations = new FakePluginRegistrations();

    repository.configDocumentValue = {
      kind: "parsed",
      document: { sensors: { structure: { duplication: false } } },
    };
    registrations.place(
      "user",
      new RegistrationFileName("sensor", "structure").text(),
      new Registration({
        kind: "sensor",
        name: "structure",
        command: [`${SENSE}structure`],
        manifest: [`${SENSE}structure`, "manifest"],
      }).serialized(),
      1,
    );

    const reading = readConfigArea(repository, registrations, ROOT, false);

    expect(reading.problems).toEqual([]);
    expect(
      "skipped" in reading.registered
        ? []
        : reading.registered.specs.map((spec) => spec.subject),
    ).toEqual(["structure"]);
    expect(
      "skipped" in reading.registered ? [] : reading.registered.sensors,
    ).toEqual(["structure"]);
  });

  it("registers specs from the registry, with the settings the config holds, and the describer", () => {
    const repository = new FakeRepositoryChecks();
    const registrations = new FakePluginRegistrations();

    repository.configDocumentValue = {
      kind: "parsed",
      document: {
        scanners: { typescript: "ts" },
        install: { [`${SENSE}b`]: "brew install b" },
        describer: { command: [`${DESCRIBE}other`, "run"] },
        sensors: {
          a: { k: 1 },
          gone: { command: [`${SENSE}gone`, "run"] },
        },
      },
    };

    for (const name of ["a", "b"]) {
      registrations.place(
        "user",
        new RegistrationFileName("sensor", name).text(),
        new Registration({
          kind: "sensor",
          name,
          command: [`${SENSE}${name}`],
          manifest: [`${SENSE}${name}`, "manifest"],
        }).serialized(),
        1,
      );
    }

    registrations.place(
      "user",
      new RegistrationFileName("describer", "x").text(),
      new Registration({
        kind: "describer",
        name: "x",
        command: [`${DESCRIBE}x`],
        manifest: [`${DESCRIBE}x`, "manifest"],
      }).serialized(),
      1,
    );

    const reading = readConfigArea(repository, registrations, ROOT, false);

    expect(reading.registered).toEqual({
      specs: [
        {
          kind: "sensor",
          subject: "a",
          name: "a",
          program: `${SENSE}a`,
          command: [
            `${SENSE}a`,
            "run",
            "--repository",
            "{repository}",
            "--commit",
            "{commit}",
            "--output",
            "{output}",
            "--settings",
            '{"k":1}',
          ],
          manifest: [`${SENSE}a`, "manifest"],
          settings: { k: 1 },
          installLine: null,
        },
        {
          kind: "sensor",
          subject: "b",
          name: "b",
          program: `${SENSE}b`,
          command: [
            `${SENSE}b`,
            "run",
            "--repository",
            "{repository}",
            "--commit",
            "{commit}",
            "--output",
            "{output}",
            "--settings",
            "{}",
          ],
          manifest: [`${SENSE}b`, "manifest"],
          settings: {},
          installLine: null,
        },
        {
          kind: "describer",
          subject: "describer",
          name: "x",
          program: `${DESCRIBE}x`,
          command: [`${DESCRIBE}x`, "run", "--model", "{model}", "{request}"],
          manifest: [`${DESCRIBE}x`, "manifest"],
          settings: null,
          installLine: null,
        },
      ],
      named: { typescript: "ts" },
      install: {},
      sensors: ["a", "b"],
      describer: true,
    });
  });

  it("lists a sensor the registry holds even when the config does not name it", () => {
    const repository = new FakeRepositoryChecks();
    const registrations = new FakePluginRegistrations();

    repository.configDocumentValue = { kind: "parsed", document: {} };
    registrations.place(
      "user",
      new RegistrationFileName("sensor", "solo").text(),
      new Registration({
        kind: "sensor",
        name: "solo",
        command: [`${SENSE}solo`],
        manifest: [`${SENSE}solo`, "manifest"],
      }).serialized(),
      1,
    );

    const reading = readConfigArea(repository, registrations, ROOT, false);

    expect(
      "skipped" in reading.registered ? [] : reading.registered.sensors,
    ).toEqual(["solo"]);
  });

  describe("published keys are read once for a parsed document", () => {
    it("reads them once for a parsed document without suites", () => {
      const { read, repository } = area({ install: {} });

      read();

      expect(repository.keyReads).toBe(1);
    });

    it("reads them once when the schema is clean and suites exist", () => {
      const { read, repository } = area({ tests: [{ name: "unit" }] });
      const reading = read();

      expect(reading.problems).toEqual([]);
      expect(repository.keyReads).toBe(1);
    });

    it("reads them once when the schema reports errors", () => {
      const { read, repository } = area(
        { tests: [{ name: "unit" }] },
        { messages: ["config bad"] },
      );

      expect(read().problems.map((one) => one.code)).toEqual([
        "config-invalid",
      ]);
      expect(repository.keyReads).toBe(1);
    });
  });

  describe("sensor setting faults", () => {
    const DUPLICATION_LINE =
      "config/sensors/duplication was removed: the structure sensor checks duplication, set under sensors.structure.duplication; move its settings there (threshold, min_lines, pair_min_lines, min_nodes), or set sensors.structure.duplication to false to switch it off, and delete the sensors.duplication key";
    const PREFIX = "config/sensors/structure/duplication";
    const lines = (document: unknown, messages: string[] = []) =>
      area(document, { messages })
        .read()
        .problems.map((one) => [one.code, one.line]);

    it("reports a retired sensors.duplication as one config-retired problem", () => {
      const { problems } = area({
        sensors: { duplication: { min_lines: 5 } },
      }).read();

      expect(problems).toEqual([
        {
          code: "config-retired",
          subject: "sensors.duplication",
          line: DUPLICATION_LINE,
          fix: {
            text: `delete sensors.duplication in ${CONFIG_FILE} after moving its settings`,
            command: null,
          },
        },
      ]);
    });

    it("reports a command-less unused-exports and accepts one with a command", () => {
      const bare = area({ sensors: { "unused-exports": {} } }).read();

      expect(bare.problems.map((one) => [one.code, one.subject])).toEqual([
        ["config-retired", "sensors.unused-exports"],
      ]);
      expect(bare.problems[0]?.fix.text).toBe(
        `delete sensors.unused-exports in ${CONFIG_FILE} after moving its settings`,
      );
      expect(
        area({ sensors: { "unused-exports": { command: ["x"] } } }).read()
          .problems,
      ).toEqual([]);
    });

    it("reports a bad threshold once as config-invalid with the parseConfig wording", () => {
      const { problems } = area(
        { sensors: { structure: { duplication: { threshold: 1.5 } } } },
        { messages: [`${PREFIX}/threshold must be <= 1`] },
      ).read();

      expect(problems).toEqual([
        {
          code: "config-invalid",
          subject: "sensors.structure.duplication.threshold",
          line: `${PREFIX}/threshold must be <= 1`,
          fix: {
            text: `correct sensors.structure.duplication.threshold in ${CONFIG_FILE}`,
            command: null,
          },
        },
      ]);
    });

    it("lists an unknown setting before a bad threshold", () => {
      expect(
        lines(
          {
            sensors: {
              structure: { duplication: { extra: 1, threshold: 1.5 } },
            },
          },
          [
            `${PREFIX} must NOT have additional properties (extra)`,
            `${PREFIX}/threshold must be <= 1`,
          ],
        ),
      ).toEqual([
        [
          "config-invalid",
          `${PREFIX} must NOT have additional properties (extra)`,
        ],
        ["config-invalid", `${PREFIX}/threshold must be <= 1`],
      ]);
    });

    it("lists the retired sensor before a bad duplication", () => {
      expect(
        lines(
          {
            sensors: {
              "unused-exports": {},
              structure: { duplication: { min_nodes: 0 } },
            },
          },
          [`${PREFIX}/min_nodes must be >= 1`],
        ).map(([code]) => code),
      ).toEqual(["config-retired", "config-invalid"]);
    });

    it("reports a valid structure.duplication as no problem", () => {
      expect(
        area({
          sensors: { structure: { duplication: { threshold: 0.5 } } },
        }).read().problems,
      ).toEqual([]);
    });

    it("reports a null sensors.duplication as config-retired then config-empty", () => {
      expect(
        area({ sensors: { duplication: null } })
          .read()
          .problems.map((one) => one.code),
      ).toEqual(["config-retired", "config-empty"]);
    });
  });
});
