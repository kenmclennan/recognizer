import assert from "node:assert/strict";
import { Given, Then, When } from "@cucumber/cucumber";
import {
  type CheckableSensor,
  CheckPluginUseCase,
  CheckSensorsUseCase,
  ChooseScannersUseCase,
  DiagnoseSetupUseCase,
  DiscoverPluginsUseCase,
  type Discovery,
  type DoctorReport,
  GuideSensorUseCase,
  InstalledPlugin,
  InvalidRequest,
  type PlannedWork,
  PlanWorkUseCase,
  type PluginCheckReport,
  type PluginKind,
  PluginVerbAnswers,
  type ProgramRun,
  Registration,
  RegistrationFileName,
  RepositoryRoot,
  SelectSensorsToCheckUseCase,
  type SensorReport,
  type WorkScope,
} from "../../src/index.js";
import { pluginPortsOf } from "../fakes/container.js";
import type { ScanWorld } from "../fakes/world.js";

const VERBS: Record<PluginKind, string> = {
  scanner: "scan",
  sensor: "sense",
  describer: "describe",
};

interface PluginState {
  discovery: Discovery | null;
  refusal: string | null;
  report: DoctorReport | null;
  check: PluginCheckReport | null;
  reports: SensorReport[];
  answers: Map<string, Partial<ProgramRun>>;
  selection: CheckableSensor[];
  guide: { text: string } | { failure: string } | null;
  scanners: InstalledPlugin[];
  choices: ReadonlyMap<string, readonly string[]> | null | undefined;
  planned: PlannedWork | null | undefined;
}

const states = new WeakMap<ScanWorld, PluginState>();

function state(world: ScanWorld): PluginState {
  let found = states.get(world);

  if (found === undefined) {
    found = {
      discovery: null,
      refusal: null,
      report: null,
      check: null,
      reports: [],
      answers: new Map(),
      selection: [],
      guide: null,
      scanners: [],
      choices: undefined,
      planned: undefined,
    };
    states.set(world, found);
  }

  return found;
}

function manifest(
  kind: string,
  name: string,
  protocol: number,
): Record<string, unknown> {
  return {
    kind,
    name,
    display: name,
    version: "1.0.0",
    protocol,
    install: `brew install ${name}`,
    check: false,
    long_running: false,
    units: [],
    settings: [],
    prompt_version: "p1",
  };
}

function install(
  world: ScanWorld,
  directory: string,
  program: string,
  stdout: string,
): void {
  world.fakes.programs.install(directory, program, (args) =>
    args[0] === "manifest" ? { stdout } : {},
  );
}

function ports(world: ScanWorld) {
  return pluginPortsOf(world.fakes);
}

Given(
  "the {word} {string} at {string} is registered",
  function (this: ScanWorld, kind: string, name: string, command: string) {
    this.fakes.pluginRegistrations.place(
      "user",
      new RegistrationFileName(kind as PluginKind, name).text(),
      new Registration({
        kind: kind as PluginKind,
        name,
        command: [command],
        manifest: [command, "manifest"],
      }).serialized(),
      1,
    );
  },
);

Given(
  "{word} holds the {word} {string} with a valid manifest",
  function (this: ScanWorld, directory: string, kind: string, name: string) {
    const current = this.fakes.documentValidators.facts.protocol;

    install(
      this,
      directory,
      `recognizer-${VERBS[kind as PluginKind]}-${name}`,
      JSON.stringify(manifest(kind, name, current)),
    );
  },
);

Given(
  "{word} holds the sensor {string} on protocol {int}",
  function (
    this: ScanWorld,
    directory: string,
    name: string,
    protocol: number,
  ) {
    install(
      this,
      directory,
      `recognizer-sense-${name}`,
      JSON.stringify(manifest("sensor", name, protocol)),
    );
  },
);

Given(
  "{word} holds a program {string} whose manifest says it is a {word} called {string}",
  function (
    this: ScanWorld,
    directory: string,
    program: string,
    kind: string,
    name: string,
  ) {
    install(
      this,
      directory,
      program,
      JSON.stringify(
        manifest(kind, name, this.fakes.documentValidators.facts.protocol),
      ),
    );
  },
);

Given(
  "{word} holds a program {string} that prints no manifest",
  function (this: ScanWorld, directory: string, program: string) {
    install(this, directory, program, "usage: tool");
  },
);

Given("the repository has a config", function (this: ScanWorld) {
  this.fakes.repositoryChecks.directories.add("/repo");
  this.fakes.repositoryChecks.configDocumentValue = {
    kind: "parsed",
    document: {},
  };
});

Given(
  "a program {string} that prints {string} on stdout",
  function (this: ScanWorld, program: string, text: string) {
    install(this, "/bin", program, text);
  },
);

When("plugins are discovered", function (this: ScanWorld) {
  state(this).discovery = new DiscoverPluginsUseCase(ports(this)).discover();
});

When("the doctor runs", function (this: ScanWorld) {
  state(this).report = new DiagnoseSetupUseCase(ports(this)).diagnose(
    RepositoryRoot.of("/repo"),
    false,
  );
});

When(
  "the plugin check runs on {string}",
  async function (this: ScanWorld, program: string) {
    const plugins = ports(this);

    state(this).check = await new CheckPluginUseCase(
      plugins,
      new PluginVerbAnswers(plugins.validators),
    ).check(`/bin/${program}`, undefined, {});
  },
);

function discovery(world: ScanWorld): Discovery {
  const found = state(world).discovery;

  assert.ok(found !== null, "plugins were discovered");

  return found;
}

Then(
  "the discovery lists the sensor {string} then the describer {string}",
  function (this: ScanWorld, sensor: string, describer: string) {
    assert.deepEqual(
      discovery(this).plugins.map((one) => `${one.kind} ${one.name}`),
      [`sensor ${sensor}`, `describer ${describer}`],
    );
  },
);

Then("nothing is unreadable", function (this: ScanWorld) {
  assert.deepEqual(discovery(this).unreadable, []);
});

Then("the discovery lists no plugin", function (this: ScanWorld) {
  assert.deepEqual(discovery(this).plugins, []);
});

Then(
  "the unreadable entry for {string} says {string}",
  function (this: ScanWorld, command: string, text: string) {
    const entry = discovery(this).unreadable.find(
      (one) => one.command === command,
    );

    assert.ok(entry !== undefined, `${command} is unreadable`);
    assert.ok(entry.reason.includes(text), entry.reason);
  },
);

Then(
  "the plugin {string} is judged {string}",
  function (this: ScanWorld, name: string, judgement: string) {
    assert.equal(
      discovery(this).plugins.find((one) => one.name === name)?.judgement,
      judgement,
    );
  },
);

Then(
  "the discovery lists exactly {int} plugin",
  function (this: ScanWorld, count: number) {
    assert.equal(discovery(this).plugins.length, count);
  },
);

Then(
  "the discovery has {int} unreadable entries",
  function (this: ScanWorld, count: number) {
    assert.equal(discovery(this).unreadable.length, count);
  },
);

Then(
  "the unreadable commands are {string} and {string}",
  function (this: ScanWorld, first: string, second: string) {
    assert.deepEqual(
      discovery(this).unreadable.map((one) => one.command),
      [first, second],
    );
  },
);

Then(
  "the sensors area has a plugin-missing problem for {string} fixed by {string}",
  function (this: ScanWorld, name: string, fix: string) {
    const area = state(this).report?.areas.find(
      (one) => one.name === "sensors",
    );
    const problem = area?.problems.find(
      (one) => one.code === "plugin-missing" && one.subject === name,
    );

    assert.ok(problem !== undefined, `${name} is reported missing`);
    assert.equal(problem.fix.text, fix);
  },
);

Then(
  "the sensors area has no problem for {string}",
  function (this: ScanWorld, name: string) {
    const area = state(this).report?.areas.find(
      (one) => one.name === "sensors",
    );

    assert.deepEqual(
      area?.problems.filter((one) => one.subject === name),
      [],
    );
  },
);

Then(
  "the check result {string} fails",
  function (this: ScanWorld, name: string) {
    const entry = state(this).check?.results.find((one) => one.name === name);

    assert.equal(entry?.status, "fail");
  },
);

function sensorCommand(name: string): string[] {
  return [
    `/bin/recognizer-sense-${name}`,
    "run",
    "--repository",
    "{repository}",
  ];
}

function manifestCommand(name: string): string[] {
  return [`/bin/recognizer-sense-${name}`, "manifest"];
}

function installSensor(
  world: ScanWorld,
  name: string,
  declaresCheck: boolean,
): void {
  const answers = state(world).answers;

  world.fakes.programs.install("/bin", `recognizer-sense-${name}`, (args) => {
    if (args[0] === "manifest") {
      return {
        stdout: JSON.stringify({
          ...manifest(
            "sensor",
            name,
            world.fakes.documentValidators.facts.protocol,
          ),
          check: declaresCheck,
        }),
      };
    }

    return answers.get(name) ?? { stdout: '{"gaps":[]}' };
  });
}

function registerMachineWide(
  world: ScanWorld,
  name: string,
  directory = "",
): void {
  const command = [`${directory}recognizer-sense-${name}`];

  world.fakes.pluginRegistrations.place(
    "user",
    new RegistrationFileName("sensor", name).text(),
    new Registration({
      kind: "sensor",
      name,
      command,
      manifest: [...command, "manifest"],
    }).serialized(),
    1,
  );
}

function reportOf(world: ScanWorld, name: string): SensorReport {
  const found = state(world).reports.find((one) => one.name === name);

  assert.ok(found !== undefined, `a report for ${name}`);

  return found;
}

function checkCalls(world: ScanWorld) {
  return world.fakes.programs.runs.filter((one) => one.args[0] === "check");
}

Given(
  "the sensor {string} declares a readiness check",
  function (this: ScanWorld, name: string) {
    installSensor(this, name, true);
  },
);

Given(
  "the sensor {string} declares no readiness check",
  function (this: ScanWorld, name: string) {
    installSensor(this, name, false);
  },
);

Given(
  "the check of {string} prints {string} and exits {int} with stderr {string}",
  function (
    this: ScanWorld,
    name: string,
    stdout: string,
    status: number,
    stderr: string,
  ) {
    state(this).answers.set(name, { stdout, status, stderr });
  },
);

Given(
  "the check of {string} times out",
  function (this: ScanWorld, name: string) {
    state(this).answers.set(name, { timedOut: true, status: null });
  },
);

Given(
  "the repository registers the checkable sensors {string} and {string}",
  function (this: ScanWorld, first: string, second: string) {
    for (const name of [first, second]) {
      installSensor(this, name, false);
      registerMachineWide(this, name);
    }
  },
);

Given("the repository registers no sensor", function (this: ScanWorld) {});

When(
  "the sensors {string} are checked",
  function (this: ScanWorld, names: string) {
    state(this).reports = new CheckSensorsUseCase(ports(this)).check(
      RepositoryRoot.of("/repo"),
      names.split(",").map((name) => ({
        name,
        command: sensorCommand(name),
        manifest: manifestCommand(name),
      })),
      {},
    );
  },
);

When(
  "the sensors {string} are checked with --run",
  function (this: ScanWorld, names: string) {
    state(this).reports = new CheckSensorsUseCase(ports(this)).check(
      RepositoryRoot.of("/repo"),
      names.split(",").map((name) => ({
        name,
        command: sensorCommand(name),
        manifest: manifestCommand(name),
      })),
      { run: true },
    );
  },
);

When(
  "the command {string} is checked as {string}",
  function (this: ScanWorld, command: string, name: string) {
    state(this).reports = new CheckSensorsUseCase(ports(this)).check(
      RepositoryRoot.of("/repo"),
      [{ name, command: command.split(" ") }],
      {},
    );
  },
);

When(
  "the sensors to check are chosen with name {string}",
  function (this: ScanWorld, name: string) {
    try {
      state(this).selection = new SelectSensorsToCheckUseCase(
        ports(this),
      ).select(RepositoryRoot.of("/repo"), name === "" ? undefined : name);
    } catch (error) {
      assert.ok(error instanceof InvalidRequest);
      state(this).refusal = error.messages.join("\n");
    }
  },
);

When(
  "the sensors to check are chosen without suites",
  function (this: ScanWorld) {
    state(this).selection = new SelectSensorsToCheckUseCase(ports(this)).select(
      RepositoryRoot.of("/repo"),
      undefined,
      false,
    );
  },
);

When(
  "the setup guide of the command {string} is read",
  function (this: ScanWorld, command: string) {
    state(this).guide = new GuideSensorUseCase(ports(this)).guide(
      RepositoryRoot.of("/repo"),
      {
        name: "alpha",
        command: command.split(" "),
      },
    );
  },
);

When(
  "the setup guide of the command {string} with the manifest {string} is read",
  function (this: ScanWorld, command: string, manifest: string) {
    state(this).guide = new GuideSensorUseCase(ports(this)).guide(
      RepositoryRoot.of("/repo"),
      {
        name: "alpha",
        command: command.split(" "),
        manifest: manifest.split(" "),
      },
    );
  },
);

Then("no check call was made", function (this: ScanWorld) {
  assert.deepEqual(checkCalls(this), []);
});

Then("no program was run", function (this: ScanWorld) {
  assert.deepEqual(this.fakes.programs.runs, []);
});

Then(
  "the report of {string} is ready and unchecked",
  function (this: ScanWorld, name: string) {
    const report = reportOf(this, name);

    assert.deepEqual(
      [report.ready, report.checked, report.gaps],
      [true, false, []],
    );
  },
);

Then(
  "the report of {string} is ready and checked",
  function (this: ScanWorld, name: string) {
    const report = reportOf(this, name);

    assert.deepEqual(
      [report.ready, report.checked, report.gaps],
      [true, true, []],
    );
  },
);

Then(
  "the report of {string} has the gap {string} reading {string}",
  function (this: ScanWorld, name: string, code: string, line: string) {
    const report = reportOf(this, name);

    assert.equal(report.ready, false);
    assert.deepEqual(
      report.gaps.map((gap) => [gap.code, gap.line]),
      [[code, line]],
    );
  },
);

Then(
  "the reports come in the order {string}",
  function (this: ScanWorld, names: string) {
    assert.deepEqual(
      state(this).reports.map((one) => one.name),
      names.split(","),
    );
  },
);

Then(
  "the report of {string} has a gap with code {string}",
  function (this: ScanWorld, name: string, code: string) {
    assert.deepEqual(
      reportOf(this, name).gaps.map((gap) => gap.code),
      [code],
    );
  },
);

Then(
  "the report of {string} has no work",
  function (this: ScanWorld, name: string) {
    assert.equal(reportOf(this, name).work, undefined);
  },
);

Then(
  "the report of {string} has the work {string} with {int} to perform and {int} reusable",
  function (
    this: ScanWorld,
    name: string,
    unit: string,
    perform: number,
    reusable: number,
  ) {
    assert.deepEqual(reportOf(this, name).work, {
      unit,
      to_perform: perform,
      reusable,
    });
  },
);

Then(
  "the check call has a timeout of {int} ms",
  function (this: ScanWorld, ms: number) {
    assert.equal(checkCalls(this)[0]?.options?.timeoutMs, ms);
  },
);

Then("the check call has no timeout", function (this: ScanWorld) {
  const [call] = checkCalls(this);

  assert.ok(call !== undefined);
  assert.equal(call.options?.timeoutMs, undefined);
});

Then(
  "the sensors to check are {string}",
  function (this: ScanWorld, names: string) {
    assert.deepEqual(
      state(this).selection.map((one) => one.name),
      names.split(","),
    );
  },
);

Then(
  "the request is refused with {string}",
  function (this: ScanWorld, text: string) {
    assert.ok(state(this).refusal?.includes(text), state(this).refusal ?? "");
  },
);

Then(
  "the refusal lists {string} before {string}",
  function (this: ScanWorld, a: string, b: string) {
    const text = state(this).refusal ?? "";

    assert.ok(text.indexOf(a) !== -1 && text.indexOf(a) < text.indexOf(b));
  },
);

Given(
  "the repository's tests list cannot be read: {string}",
  function (this: ScanWorld, message: string) {
    this.fakes.repositoryChecks.suitesUnreadable = message;
  },
);

Then(
  "the suites were read {int} times",
  function (this: ScanWorld, count: number) {
    assert.equal(this.fakes.repositoryChecks.suiteReads, count);
  },
);

Then("the setup guide is empty", function (this: ScanWorld) {
  assert.deepEqual(state(this).guide, { text: "" });
});

Then(
  "the setup guide fails with {string}",
  function (this: ScanWorld, failure: string) {
    assert.deepEqual(state(this).guide, { failure });
  },
);

Given(
  "the guide of {string} exits {int} with stderr {string}",
  function (this: ScanWorld, name: string, status: number, stderr: string) {
    this.fakes.programs.install("/bin", `recognizer-sense-${name}`, (args) =>
      args[0] === "guide" ? { status, stderr } : {},
    );
  },
);

function scanner(name: string, languages: string): InstalledPlugin {
  return new InstalledPlugin({
    kind: "scanner",
    name,
    command: name,
    manifest: {
      ...manifest("scanner", name, 1),
      languages: languages.split(",").map((language) => ({ name: language })),
    } as unknown as InstalledPlugin["manifest"],
    judgement: "current",
    schema: "current",
  });
}

function useScanners(world: ScanWorld, pairs: [string, string][]): void {
  state(world).scanners = pairs.map(([name, languages]) =>
    scanner(name, languages),
  );
}

function listOf(text: string): string[] | undefined {
  return text === "" ? undefined : text.split(",");
}

function readPlannedWork(
  world: ScanWorld,
  name: string,
  scope: WorkScope,
): void {
  const wired = ports(world);

  state(world).planned = new PlanWorkUseCase({
    staging: world.fakes.scopeStaging,
    checks: {
      work: (root, sensor, options) =>
        new CheckSensorsUseCase(wired).check(
          root,
          new SelectSensorsToCheckUseCase(wired).select(root, sensor),
          options,
        )[0]?.work,
    },
  }).plannedWork(RepositoryRoot.of("/repo"), name, scope);
}

Given(
  "the scanners {string} claiming {string} and {string} claiming {string}",
  function (
    this: ScanWorld,
    first: string,
    firstLanguages: string,
    second: string,
    secondLanguages: string,
  ) {
    useScanners(this, [
      [first, firstLanguages],
      [second, secondLanguages],
    ]);
  },
);

Given(
  "the scanners {string} claiming {string}, {string} claiming {string} and {string} claiming {string}",
  function (
    this: ScanWorld,
    first: string,
    firstLanguages: string,
    second: string,
    secondLanguages: string,
    third: string,
    thirdLanguages: string,
  ) {
    useScanners(this, [
      [first, firstLanguages],
      [second, secondLanguages],
      [third, thirdLanguages],
    ]);
  },
);

Given(
  "the detected languages are {string}",
  function (this: ScanWorld, languages: string) {
    this.fakes.repositoryChecks.languageNames = languages.split(",");
  },
);

Given(
  "the config names the scanner {string} for {string}",
  function (this: ScanWorld, name: string, language: string) {
    this.fakes.config.scanners = { [language]: name };
  },
);

Given("the scanner setup cannot be read", function (this: ScanWorld) {
  this.fakes.config.failScannerSetup = true;
});

Given(
  "the repository registers the sensor {string} with a readiness check",
  function (this: ScanWorld, name: string) {
    installSensor(this, name, true);
    registerMachineWide(this, name, "/bin/");
  },
);

When("the scanner choices are read", function (this: ScanWorld) {
  state(this).choices = new ChooseScannersUseCase({
    config: this.fakes.config,
    repository: this.fakes.repositoryChecks,
  }).choose(RepositoryRoot.of("/repo"), state(this).scanners);
});

When(
  "the planned work of {string} is read with modules {string} and suites {string}",
  function (this: ScanWorld, name: string, modules: string, suites: string) {
    const moduleNames = listOf(modules);
    const suiteNames = listOf(suites);

    readPlannedWork(this, name, {
      ...(moduleNames === undefined ? {} : { modules: moduleNames }),
      ...(suiteNames === undefined ? {} : { suites: suiteNames }),
    });
  },
);

When(
  "the planned work of {string} is requested with modules {string} and suites {string}",
  function (this: ScanWorld, name: string, modules: string, suites: string) {
    const moduleNames = listOf(modules);

    try {
      readPlannedWork(this, name, {
        ...(moduleNames === undefined ? {} : { modules: moduleNames }),
        ...(listOf(suites) === undefined ? {} : { suites: listOf(suites) }),
      });
    } catch (error) {
      assert.ok(error instanceof InvalidRequest);
      state(this).refusal = error.messages.join("\n");
    }
  },
);

When("the scanner choices are requested", function (this: ScanWorld) {
  try {
    state(this).choices = new ChooseScannersUseCase({
      config: this.fakes.config,
      repository: this.fakes.repositoryChecks,
    }).choose(RepositoryRoot.of("/repo"), state(this).scanners);
  } catch (error) {
    state(this).refusal = (error as Error).message;
  }
});

When(
  "the planned work of {string} is read with an empty modules list",
  function (this: ScanWorld, name: string) {
    try {
      readPlannedWork(this, name, { modules: [] });
    } catch (error) {
      assert.ok(error instanceof InvalidRequest);
      state(this).refusal = JSON.stringify(error.messages);
    }
  },
);

Then(
  "the scanner choices are {string}",
  function (this: ScanWorld, expected: string) {
    const choices = state(this).choices;

    assert.ok(choices !== null && choices !== undefined);
    assert.deepEqual(
      [...choices].map(([name, languages]) => [name, [...languages]]),
      expected.split("; ").map((entry) => {
        const [name, languages] = entry.split(": ") as [string, string];

        return [name, languages.split(", ")];
      }),
    );
  },
);

Then("there are no scanner choices", function (this: ScanWorld) {
  assert.equal(state(this).choices, null);
});

Then(
  "the planned work is {string} with {int} to perform",
  function (this: ScanWorld, unit: string, perform: number) {
    assert.deepEqual(state(this).planned, { unit, to_perform: perform });
  },
);

Then("there is no planned work", function (this: ScanWorld) {
  assert.equal(state(this).planned, null);
});

Then("one check call was made", function (this: ScanWorld) {
  assert.equal(checkCalls(this).length, 1);
});

Then(
  "the scope was staged once as {string} with modules {string} and no suites",
  function (this: ScanWorld, kind: string, modules: string) {
    assert.deepEqual(this.fakes.scopeStaging.calls, [
      {
        repository: "/repo",
        kind,
        modules: modules.split(","),
        suites: undefined,
      },
    ]);
  },
);

Then(
  "the scope was staged once as {string} with no modules and no suites",
  function (this: ScanWorld, kind: string) {
    assert.deepEqual(this.fakes.scopeStaging.calls, [
      { repository: "/repo", kind, modules: undefined, suites: undefined },
    ]);
  },
);

Then(
  "the check call passes --work, the staged modules file and the suites {string}",
  function (this: ScanWorld, suites: string) {
    const [call] = checkCalls(this);
    assert.ok(call !== undefined);
    assert.equal(checkCalls(this).length, 1);

    const work = call.args.indexOf("--work");
    const modules = call.args.indexOf("--modules");
    const suitesAt = call.args.indexOf("--suites");

    assert.ok(work >= 0 && work < modules && modules < suitesAt);
    assert.equal(
      call.args[modules + 1],
      "/repo/.recognizer/cache/serve-work-modules-1.json",
    );
    assert.equal(call.args[suitesAt + 1], suites);
  },
);

Then("the check call passes --work and no scope", function (this: ScanWorld) {
  const calls = checkCalls(this);

  assert.equal(calls.length, 1);
  assert.ok(calls[0]?.args.includes("--work"));
  assert.ok(!calls[0]?.args.includes("--modules"));
  assert.ok(!calls[0]?.args.includes("--suites"));
});

Then("the staged scope was removed once", function (this: ScanWorld) {
  assert.equal(this.fakes.scopeStaging.removals, 1);
  assert.equal(this.fakes.scopeStaging.staged.size, 0);
});

Then(
  "the planned work is refused with exactly {string}",
  function (this: ScanWorld, message: string) {
    assert.equal(state(this).refusal, JSON.stringify([message]));
  },
);

Then("no scope was staged", function (this: ScanWorld) {
  assert.deepEqual(this.fakes.scopeStaging.calls, []);
});
