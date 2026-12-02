import { describe, expect, it } from "vitest";
import { FindDescriberGapsUseCase } from "../src/application/describing/find-describer-gaps/find-describer-gaps.use-case.js";
import { FindCommitGapsUseCase } from "../src/application/sensing/find-commit-gaps/find-commit-gaps.use-case.js";
import { FindProgramGapsUseCase } from "../src/application/sensing/find-program-gaps/find-program-gaps.use-case.js";
import { FindReadinessGapsUseCase } from "../src/application/sensing/find-readiness-gaps/find-readiness-gaps.use-case.js";
import {
  type CommitGapsInput,
  DetectedLanguages,
  NONE_REGISTERED,
  type PluginLimits,
  type ProgramGapsInput,
  type ReadinessInput,
  RepositoryRoot,
  type SensorReport,
  type Sensors,
} from "../src/index.js";
import { createFakes, scanOver } from "./fakes/container.js";

const SENSE = ["recognizer", "sense", ""].join("-");
const DESCRIBE = ["recognizer", "describe", ""].join("-");

const findCommitGaps = (input: CommitGapsInput) =>
  new FindCommitGapsUseCase().find(input);

const findProgramGaps = (
  ports: { sensors: Sensors },
  input: ProgramGapsInput,
) => new FindProgramGapsUseCase(ports.sensors).find(input);

const findReadinessGaps = (
  ports: { sensors: Sensors },
  input: Omit<ReadinessInput, "root"> & { root: string },
) =>
  new FindReadinessGapsUseCase(ports.sensors).find({
    ...input,
    root: RepositoryRoot.of(input.root),
  });

const FIRST_COMMIT =
  "make the first commit (git add the files, then git commit)";

function sensor(name: string) {
  return {
    name,
    command: [`${SENSE}${name}`, "run"],
    manifest: [`${SENSE}${name}`, "manifest"],
  };
}

function sensing() {
  const fakes = createFakes();

  return {
    fakes,
    ports: {
      sensors: fakes.sensors,
      config: fakes.config,
      clock: fakes.clock,
      catalog: fakes.catalog,
      files: fakes.files,
      findings: fakes.findings,
    },
  };
}

function install(fakes: ReturnType<typeof createFakes>, name: string): void {
  fakes.sensors.installed.set(name, {
    name,
    runsTests: false,
    held: false,
  });
}

describe("no-commit gap", () => {
  it("names every ticked sensor and the first-commit fix", () => {
    expect(
      findCommitGaps({
        commit: null,
        sensors: [sensor("ruler"), sensor("tally")],
      }),
    ).toEqual([
      {
        id: "no-commit",
        line: "the folder has no git commit",
        needs: ["ruler", "tally"],
        fix: {
          text: FIRST_COMMIT,
          command: null,
          cwd: "",
          env: {},
          kind: "outside",
        },
      },
    ]);
  });

  it("is absent with no sensors or with a commit", () => {
    expect(findCommitGaps({ commit: null, sensors: [] })).toEqual([]);
    expect(
      findCommitGaps({ commit: "c0ffee", sensors: [sensor("ruler")] }),
    ).toEqual([]);
  });
});

describe("program gaps", () => {
  it("reports an installed sensor whose program is missing or exits non-zero", () => {
    const { fakes, ports } = sensing();

    install(fakes, "ruler");
    install(fakes, "tally");
    install(fakes, "pencil");
    fakes.sensors.unavailable.add("tally");

    const gaps = findProgramGaps(ports, {
      sensors: [
        sensor("ruler"),
        sensor("tally"),
        { name: "own", command: ["own", "run"] },
      ],
      install: {},
    });

    expect(gaps).toEqual([
      {
        id: "sensors:missing:tally",
        line: `${SENSE}tally is not installed`,
        needs: ["tally"],
        fix: {
          text: `install ${SENSE}tally`,
          command: null,
          cwd: "",
          env: {},
          kind: "outside",
        },
      },
    ]);
  });

  it("probes a custom program by its manifest and reports only a program that did not start", () => {
    const { ports } = sensing();
    const custom = {
      name: "mine",
      command: ["python3", "sense.py", "run"],
      manifest: ["python3", "sense.py", "manifest"],
    };

    expect(findProgramGaps(ports, { sensors: [custom], install: {} })).toEqual(
      [],
    );

    ports.sensors.probe = () => ({ started: true, status: 3 });

    expect(findProgramGaps(ports, { sensors: [custom], install: {} })).toEqual(
      [],
    );

    const other = sensing();

    other.fakes.sensors.unavailable.add("python3");

    expect(
      findProgramGaps(other.ports, { sensors: [custom], install: {} }).map(
        (one) => one.id,
      ),
    ).toEqual(["sensors:missing:mine"]);
  });

  it("probes the command a registered sensor runs, never its bare program name", () => {
    const { ports } = sensing();
    const probed: string[] = [];
    const absolute = `/opt/registered/${SENSE}ruler`;

    ports.sensors.probe = (program: string) => {
      probed.push(program);

      return { started: program === absolute, status: 0 };
    };

    const registered = {
      name: "ruler",
      command: [absolute, "run"],
      manifest: [`${SENSE}ruler`, "manifest"],
    };

    expect(
      findProgramGaps(ports, { sensors: [registered], install: {} }),
    ).toEqual([]);
    expect(probed).toEqual([absolute]);
  });

  it("does not probe a sensor with no manifest", () => {
    const { fakes, ports } = sensing();

    fakes.sensors.unavailable.add("ruler");

    expect(
      findProgramGaps(ports, {
        sensors: [{ name: "ruler", command: [`${SENSE}ruler`, "run"] }],
        install: {},
      }),
    ).toEqual([]);
  });

  it("uses the install map entry when present", () => {
    const { fakes, ports } = sensing();

    install(fakes, "ruler");
    fakes.sensors.unavailable.add("ruler");

    const [gap] = findProgramGaps(ports, {
      sensors: [sensor("ruler")],
      install: { [`${SENSE}ruler`]: "brew install ruler" },
    });

    expect(gap?.fix.text).toBe("brew install ruler");
  });
});

describe("readiness gaps", () => {
  const limits = {} as PluginLimits;

  function report(gaps: SensorReport["gaps"], ready: boolean): SensorReport {
    return { name: "ruler", ready, checked: true, gaps, notes: [] };
  }

  it("builds an id from the suite or config and points at the help", () => {
    const { fakes, ports } = sensing();

    fakes.sensors.reports.push(
      report(
        [
          { code: "no-runner", suite: "unit", line: "unit has no runner" },
          { code: "no-setting", suite: null, line: "ruler has no setting" },
        ],
        false,
      ),
    );

    const fix = {
      text: "recognizer help sensors ruler",
      command: null,
      cwd: "",
      env: {},
      kind: "outside",
    };

    expect(
      findReadinessGaps(ports, {
        root: "/work",
        commit: "c0ffee",
        sensors: [sensor("ruler")],
        limits,
      }),
    ).toEqual([
      {
        id: "ruler:unit:no-runner",
        line: "unit has no runner",
        needs: ["ruler"],
        fix,
      },
      {
        id: "ruler:config:no-setting",
        line: "ruler has no setting",
        needs: ["ruler"],
        fix,
      },
    ]);
  });

  it("is empty for a ready report and with no commit", () => {
    const { fakes, ports } = sensing();
    const input = {
      root: "/work",
      sensors: [sensor("ruler")],
      limits,
    };

    fakes.sensors.reports.push(report([], true));

    expect(findReadinessGaps(ports, { ...input, commit: "c0ffee" })).toEqual(
      [],
    );

    fakes.sensors.reports.push(
      report([{ code: "x", suite: null, line: "x" }], false),
    );

    expect(findReadinessGaps(ports, { ...input, commit: null })).toEqual([]);
  });
});

describe("describer gaps", () => {
  function describing(command: string[] | null) {
    const fakes = createFakes();

    fakes.describer.registered = command !== null;

    if (command !== null) {
      fakes.describer.command = command;
    }

    return {
      fakes,
      ports: {
        describer: fakes.describer,
        confirm: fakes.confirm,
        clock: fakes.clock,
        responsibilities: fakes.responsibilities,
        runLog: fakes.runLog,
      },
    };
  }

  function gapsOf(
    world: ReturnType<typeof describing>,
    describe = true,
    install: Record<string, string> = {},
  ) {
    return new FindDescriberGapsUseCase(world.ports.describer).find({
      root: RepositoryRoot.of("/work"),
      describe,
      located: world.fakes.describer.locate(),
      install,
    });
  }

  it("is empty when describing is off", () => {
    expect(gapsOf(describing(null), false)).toEqual([]);
  });

  it("reports a missing describer with the registration instruction", () => {
    expect(gapsOf(describing(null))).toEqual([
      {
        id: "describe:missing",
        line: "no describer is registered",
        needs: ["describe"],
        fix: {
          text: NONE_REGISTERED,
          command: null,
          cwd: "",
          env: {},
          kind: "outside",
        },
      },
    ]);
  });

  it("reports a reference describer with no run element", () => {
    const [gap] = gapsOf(describing([`${DESCRIBE}claude`]));

    expect(gap?.id).toBe("describe:arguments");
    expect(gap?.line).toBe(
      "the describer does not speak the plugin verbs: its command has no run element",
    );
    expect(gap?.fix.text).toBe(`install ${DESCRIBE}claude`);
  });

  it("names the install fix when the arguments check fails", () => {
    const world = describing(["node", "/work/x/dist/bin.js", "run"]);

    world.fakes.describer.unavailable.add("node");

    const [gap] = gapsOf(world);

    expect(gap?.fix).toEqual({
      text: "install node",
      command: null,
      cwd: "",
      env: {},
      kind: "outside",
    });
  });

  it("holds a reference-prefixed describer to the arguments check", () => {
    const world = describing([`${DESCRIBE}claude`]);

    const [gap] = gapsOf(world);

    expect(gap?.id).toBe("describe:arguments");
    expect(gap?.fix.text).toBe(`install ${DESCRIBE}claude`);
  });

  it("names the manifest install line for a describer that does not start, and only that", () => {
    const world = describing(["quill", "run"]);

    expect(gapsOf(world)).toEqual([]);

    world.fakes.describer.unavailable.add("quill");

    const [gap, ...rest] = gapsOf(world, true, { quill: "brew install quill" });

    expect(rest).toEqual([]);
    expect(gap?.id).toBe("describe:arguments");
    expect(gap?.fix.text).toBe("brew install quill");
  });

  it("reports describe:unreadable for a describer whose manifest cannot be read", () => {
    const world = describing(["quill", "run"]);

    world.fakes.describer.unreadableReason =
      "quill manifest has no prompt_version";

    expect(gapsOf(world)).toEqual([
      {
        id: "describe:unreadable",
        line: "the describer's manifest cannot be read",
        needs: ["describe"],
        fix: {
          text: "quill manifest has no prompt_version",
          command: null,
          cwd: "",
          env: {},
          kind: "outside",
        },
      },
    ]);
  });
});

describe("language gap", () => {
  it("is one gap with the scanner need and an outside fix for an empty list", () => {
    expect(DetectedLanguages.of([]).gaps()).toEqual([
      {
        id: "scanners:none-claims-files",
        line: "no installed scanner reads this repository's files",
        needs: ["scanner"],
        fix: {
          text: "run recognizer plugins to see what is installed; the README says how to get the official scanners",
          command: null,
          cwd: "",
          env: {},
          kind: "outside",
        },
      },
    ]);
  });

  it("is none when a language was detected", () => {
    expect(DetectedLanguages.of(["python"]).gaps()).toEqual([]);
  });
});

describe("install lines from the registry", () => {
  async function refusedBy(
    configure: (fakes: ReturnType<typeof createFakes>) => void,
  ) {
    const fakes = createFakes();

    fakes.scanners.languages.set("python", {
      modules: 1,
      edges: 0,
      fails: false,
    });
    fakes.sensors.unavailable.add("ruler");
    fakes.sensors.installed.set("ruler", {
      name: "ruler",
      runsTests: false,
      held: false,
    });
    configure(fakes);

    const outcome = await scanOver(fakes).start({
      repository: "/work/repository",
      mode: "full",
      describe: false,
      sensors: [{ name: "ruler" }],
      ignoreRetiredConfig: false,
      invocation: [],
    }).outcome;

    return outcome.status === "refused" && outcome.reason === "preflight"
      ? outcome.gaps
      : [];
  }

  it("names the manifest install line as the fix for a registered sensor that does not start", async () => {
    const gaps = await refusedBy((fakes) => {
      const ruler = fakes.sensors.installed.get("ruler");

      if (ruler !== undefined) {
        ruler.install = "brew install ruler";
      }
    });

    expect(gaps.map((one) => one.fix.text)).toEqual(["brew install ruler"]);
  });

  it("falls back to install <program> when no manifest line is readable", async () => {
    const gaps = await refusedBy(() => {});

    expect(gaps.map((one) => one.fix.text)).toEqual([`install ${SENSE}ruler`]);
  });
});
