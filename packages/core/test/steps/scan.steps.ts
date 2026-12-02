import assert from "node:assert/strict";
import { Given, Then, When } from "@cucumber/cucumber";
import {
  DescribePrices,
  DescribeRequest,
  RepositoryRoot,
  type SensorRequest,
} from "../../src/index.js";
import { cachePath } from "../fakes/fake-structure-repository.js";
import { PRICES } from "../fakes/prices.js";
import { REPOSITORY, type ScanWorld } from "../fakes/world.js";

const language = (word: string): string => word.toLowerCase();

Given("a repository with Alpha files", function (this: ScanWorld) {
  this.addLanguage("alpha");
});

Given(
  "a repository with Alpha files and Beta files",
  function (this: ScanWorld) {
    this.addLanguage("alpha");
    this.addLanguage("beta");
  },
);

Given(
  /^its (Alpha|Beta) scan is current at the repository's commit$/,
  function (this: ScanWorld, word: string) {
    this.cacheLanguage(language(word), "c0ffee");
  },
);

Given(
  /^the config names the scanner "([a-z]+)" for (Alpha|Beta)$/,
  function (this: ScanWorld, scanner: string, word: string) {
    this.fakes.config.scanners[language(word)] = scanner;
  },
);

Given(
  /^the (Alpha|Beta) scanner speaks protocol (\d+)$/,
  function (this: ScanWorld, word: string, protocol: string) {
    const invented = this.fakes.scanners.languages.get(language(word));

    assert.ok(invented);

    invented.protocol = Number(protocol);
  },
);

Given("an old Alpha scan is in the cache", function (this: ScanWorld) {
  this.cacheLanguage("alpha", "old");
});

Given("an old Gamma scan is in the cache", function (this: ScanWorld) {
  this.cacheLanguage("gamma", "old");
});

Given("the Alpha scanner fails", function (this: ScanWorld) {
  this.failLanguage("alpha");
});

Given(
  "a Tally sensor and a Margin sensor are registered",
  function (this: ScanWorld) {
    this.addSensor("tally", false);
    this.addSensor("margin", false);
  },
);

Given("a Tally sensor is registered", function (this: ScanWorld) {
  this.addSensor("tally", false);
});

Given(
  "a Tally sensor is registered and held while it runs",
  function (this: ScanWorld) {
    this.addSensor("tally", false, true);
  },
);

Given(
  "a Tally sensor that runs tests and a Margin sensor that does not are registered",
  function (this: ScanWorld) {
    this.addSensor("tally", true);
    this.addSensor("margin", false);
  },
);

Given(
  "the suites {string} and {string} are configured",
  function (this: ScanWorld, first: string, second: string) {
    this.fakes.sensors.suites.push(first, second);
  },
);

Given(
  "a Pencil sensor and a Ruler sensor are registered whose programs do not start",
  function (this: ScanWorld) {
    for (const name of ["pencil", "ruler"]) {
      this.addSensor(name, false);
      this.fakes.sensors.unavailable.add(name);
    }
  },
);

Given("a Quill describer is registered", function (this: ScanWorld) {
  this.fakes.describer.registered = true;
});

Given(
  "describing would cost {int} dollars",
  function (this: ScanWorld, cost: number) {
    const sample = new DescribePrices(PRICES).project(
      [new DescribeRequest("f0", "source", ["f0"], "source of f0", [], [], [])],
      { model: "opus" },
    );
    const files = Math.round(cost / (sample.cost_usd ?? 1));

    this.fakes.describer.publishedSettings = [
      { key: "model", scope: "machine", default: "opus" },
    ];
    this.fakes.describer.prices = PRICES;
    this.fakes.scanners.languages.set("alpha", {
      modules: files,
      edges: 0,
      fails: false,
    });
  },
);

Given("the person declines to confirm", function (this: ScanWorld) {
  this.fakes.confirm.answer = false;
});

Given(
  "a scan ticking the Tally sensor is running",
  async function (this: ScanWorld) {
    const scan = this.begin({ mode: "full", sensors: [{ name: "tally" }] });

    void this.collect(scan);

    await this.fakes.sensors.started;
  },
);

When("an incremental scan runs", async function (this: ScanWorld) {
  await this.run({ mode: "incremental" });
});

When("a full scan runs", async function (this: ScanWorld) {
  await this.run({ mode: "full" });
});

When(
  "a full scan runs ticking the Tally sensor",
  async function (this: ScanWorld) {
    await this.run({ mode: "full", sensors: [{ name: "tally" }] });
  },
);

When(
  "a full scan runs ticking the Pencil and Ruler sensors",
  async function (this: ScanWorld) {
    await this.run({
      mode: "full",
      sensors: [{ name: "pencil" }, { name: "ruler" }],
    });
  },
);

When(
  "a full scan runs ticking both sensors with the suite {string} for the Tally sensor",
  async function (this: ScanWorld, suite: string) {
    const sensors: SensorRequest[] = [
      { name: "tally", suites: [suite] },
      { name: "margin" },
    ];

    await this.run({ mode: "full", sensors });
  },
);

When(
  "a full scan runs describing everything with confirmation above {int} dollars",
  async function (this: ScanWorld, limit: number) {
    this.confirmAbove = limit;

    await this.run({ mode: "full", describe: "all" });
  },
);

When(
  "a full scan runs describing everything",
  async function (this: ScanWorld) {
    await this.run({ mode: "full", describe: "all" });
  },
);

When("a second scan starts", async function (this: ScanWorld) {
  await this.readStatus();
  await this.beginSecond({ mode: "full", sensors: [{ name: "tally" }] });
});

When("the scan is stopped", async function (this: ScanWorld) {
  const scan = this.running;

  assert.ok(scan);

  await scan.stop();

  this.outcome = await scan.outcome;
});

Then("nothing is extracted", function (this: ScanWorld) {
  assert.deepEqual(this.fakes.scanners.extracted, []);
});

Then("the scan finishes", function (this: ScanWorld) {
  assert.deepEqual(this.outcome, { status: "finished" });
});

Then("each described module has its line saved", function (this: ScanWorld) {
  const saved = this.fakes.responsibilities.read(RepositoryRoot.of(REPOSITORY));

  assert.deepEqual(saved.ids(), [...this.fakes.describer.described].sort());
  assert.ok(saved.ids().length > 0);
  assert.equal(saved.get("f0")?.line, "line for f0");
});

Then("the scan reports the described count", function (this: ScanWorld) {
  const finished = this.events.find(
    (event) => event.type === "describing-finished",
  );

  assert.ok(finished !== undefined && finished.type === "describing-finished");
  assert.equal(finished.result.described.length, 3);
});

Then("the scan fails", function (this: ScanWorld) {
  assert.deepEqual(this.outcome, { status: "failed", reason: "phases" });
});

Then("Alpha and Beta are extracted", function (this: ScanWorld) {
  assert.deepEqual(this.fakes.scanners.extracted, ["alpha", "beta"]);
});

Then(
  /^the (Alpha|Beta) scan is written to the cache$/,
  function (this: ScanWorld, word: string) {
    assert.ok(
      this.fakes.structure.scans.has(cachePath(REPOSITORY, language(word))),
    );
  },
);

Then("the Alpha entry is reported as failed", function (this: ScanWorld) {
  const entry = this.eventsOf("entry").find(
    (one) => one.entry.name === "alpha",
  );

  assert.equal(entry?.entry.outcome, "failed");
});

Then(
  /^the Alpha entry fails with the reason ([a-z-]+)$/,
  function (this: ScanWorld, reason: string) {
    const entry = this.eventsOf("entry").find(
      (one) => one.entry.name === "alpha",
    );

    assert.equal(entry?.entry.outcome, "failed");
    assert.ok(entry?.entry.reason?.startsWith(`${reason} -`));
  },
);

Then(
  "the Alpha entry's reason ends with {string}",
  function (this: ScanWorld, ending: string) {
    const entry = this.eventsOf("entry").find(
      (one) => one.entry.name === "alpha",
    );

    assert.ok(
      entry?.entry.reason?.endsWith(ending),
      String(entry?.entry.reason),
    );
  },
);

Then("the scan said {string} once", function (this: ScanWorld, text: string) {
  const said = this.events.filter(
    (event) =>
      event.type === "notice" &&
      event.stream === "stderr" &&
      event.text === `${text}\n`,
  );

  assert.equal(said.length, 1);
});

Then("only Beta is extracted", function (this: ScanWorld) {
  assert.deepEqual(this.fakes.scanners.extracted, ["beta"]);
});

Then("only the Beta scanner is asked its version", function (this: ScanWorld) {
  assert.deepEqual(this.fakes.scanners.versionProbes, ["beta"]);
});

Then(
  "Alpha and Beta are extracted with the scanners alpha and beta",
  function (this: ScanWorld) {
    assert.deepEqual(this.fakes.scanners.extractedWith, ["alpha", "beta"]);
  },
);

Then("the old Alpha scan is kept", function (this: ScanWorld) {
  assert.equal(
    this.fakes.structure.scans.has(cachePath(REPOSITORY, "alpha")),
    true,
  );
});

Then(
  "the summary lists Alpha as failed and Beta as ok",
  function (this: ScanWorld) {
    const [summary] = this.eventsOf("summary");
    const entries = summary?.phases.find(
      (one) => one.phase === "extract",
    )?.entries;

    assert.deepEqual(
      entries?.map((one) => [one.name, one.outcome]),
      [
        ["alpha", "failed"],
        ["beta", "ok"],
      ],
    );
  },
);

Then(
  "the Tally sensor runs after Alpha is extracted",
  function (this: ScanWorld) {
    const log = this.fakes.scanners.log;

    assert.ok(log.indexOf("extract:alpha") < log.indexOf("sense:tally"));
    assert.ok(log.includes("sense:tally"));
  },
);

Then("the Margin sensor does not run", function (this: ScanWorld) {
  assert.equal(
    this.fakes.sensors.ran.some((one) => one.name === "margin"),
    false,
  );
});

Then("the Tally sensor does not run", function (this: ScanWorld) {
  assert.equal(
    this.fakes.sensors.ran.some((one) => one.name === "tally"),
    false,
  );
});

Then(
  "neither the Pencil sensor nor the Ruler sensor runs",
  function (this: ScanWorld) {
    assert.deepEqual(this.fakes.sensors.ran, []);
  },
);

Then(
  "the Tally sensor receives only the suite {string}",
  function (this: ScanWorld, suite: string) {
    const ran = this.fakes.sensors.ran.find((one) => one.name === "tally");

    assert.deepEqual(ran?.command.slice(-2), [
      "--suites",
      JSON.stringify([suite]),
    ]);
  },
);

Then("the Margin sensor receives no suites", function (this: ScanWorld) {
  const ran = this.fakes.sensors.ran.find((one) => one.name === "margin");

  assert.ok(!ran?.command.includes("--suites"));
});

Then("confirmation is asked", function (this: ScanWorld) {
  assert.equal(this.fakes.confirm.asked, 1);
});

Then("confirmation is not asked", function (this: ScanWorld) {
  assert.equal(this.fakes.confirm.asked, 0);
});

Then("nothing is described", function (this: ScanWorld) {
  assert.deepEqual(this.fakes.describer.described, []);
});

Then("every module is described", function (this: ScanWorld) {
  assert.equal(
    this.fakes.describer.described.length,
    this.fakes.scanners.languages.get("alpha")?.modules,
  );
});

Then("the scan is refused by preflight", function (this: ScanWorld) {
  assert.equal(this.outcome?.status, "refused");
  assert.equal(
    this.outcome?.status === "refused" && this.outcome.reason,
    "preflight",
  );
});

Then(
  "the gaps {string} and {string} are reported",
  function (this: ScanWorld, first: string, second: string) {
    const [event] = this.eventsOf("preflight").filter(
      (one) => one.state === "gaps",
    );

    assert.ok(event && event.state === "gaps");
    assert.deepEqual(
      event.gaps.map((gap) => gap.id),
      [first, second],
    );
  },
);

Then(
  "the second scan is refused because another scan holds the lock",
  function (this: ScanWorld) {
    assert.deepEqual(this.secondOutcome, { status: "refused", reason: "lock" });
  },
);

Then("the first scan's lock is untouched", function (this: ScanWorld) {
  const [first] = this.fakes.lock.locks;

  assert.equal(this.fakes.lock.locks.length, 1);
  assert.equal(first?.released, false);
  assert.equal(first?.phase, "running");

  this.fakes.sensors.releaseHeld();
});

Then(
  "the status reports a scan running in the running phase",
  function (this: ScanWorld) {
    assert.deepEqual(this.statusSeen, {
      running: true,
      phase: "running",
      sensors: ["tally"],
      describe: false,
      startedBy: "cli",
    });
  },
);

Then("the Tally sensor's process is stopped", function (this: ScanWorld) {
  assert.equal(this.fakes.process.stops, 1);
});

Then("the lock is released", function (this: ScanWorld) {
  assert.equal(this.fakes.lock.locks[0]?.released, true);
});

Then("the scan ends stopped", function (this: ScanWorld) {
  assert.deepEqual(this.outcome, { status: "stopped" });
});

Then(
  "the summary lists the extract phase with the Alpha entry",
  function (this: ScanWorld) {
    const [summary] = this.eventsOf("summary");
    const extract = summary?.phases.find((one) => one.phase === "extract");

    assert.deepEqual(
      extract?.entries.map((one) => one.name),
      ["alpha"],
    );
  },
);

Then(
  "the summary lists the sense phase with the Tally entry",
  function (this: ScanWorld) {
    const [summary] = this.eventsOf("summary");
    const sense = summary?.phases.find((one) => one.phase === "sense");

    assert.deepEqual(
      sense?.entries.map((one) => one.name),
      ["tally"],
    );
  },
);

Then(
  "the summary lists the old Gamma scan as removed",
  function (this: ScanWorld) {
    const [summary] = this.eventsOf("summary");

    assert.deepEqual(summary?.removed, [cachePath(REPOSITORY, "gamma")]);
  },
);

When(
  "a full scan runs with an empty module scope",
  async function (this: ScanWorld) {
    await this.run({
      mode: "full",
      sensors: [{ name: "tally" }],
      modules: { file: "/work/modules.json", names: [] },
    });
  },
);

Then(
  "the scan fails as an invalid request saying the file scope is empty",
  function (this: ScanWorld) {
    assert.deepEqual(this.outcome, {
      status: "failed",
      reason: "invalid-request",
      messages: ["the file scope is empty"],
    });
  },
);

Given(
  "a Mine sensor that runs tests is registered with a manifest",
  function (this: ScanWorld) {
    this.addSensor("mine", true);
  },
);

When(
  "a full scan runs ticking the Mine sensor",
  async function (this: ScanWorld) {
    await this.run({ mode: "full", sensors: [{ name: "mine" }] });
  },
);

function noticeAt(world: ScanWorld, includes: string): number {
  return world.events.findIndex(
    (event) => event.type === "notice" && event.text.includes(includes),
  );
}

function startAt(world: ScanWorld, name: string): number {
  return world.events.findIndex(
    (event) => event.type === "start" && event.name === name,
  );
}

Then(
  "the scan said the notice for {string} before the sensor ran",
  function (this: ScanWorld, name: string) {
    const said = noticeAt(
      this,
      `${name} declares nothing until its manifest is added`,
    );
    const started = startAt(this, name);

    assert.ok(said >= 0, "the notice was said");
    assert.ok(started >= 0, "the sensor started");
    assert.ok(said < started, "the notice came first");
  },
);

Then(
  "the scan said it did not measure {string} after the sensor ran",
  function (this: ScanWorld, name: string) {
    const said = noticeAt(
      this,
      `not measured ${name}: the configured suites were not handed to it`,
    );

    assert.ok(said > startAt(this, name), "the line came after the start");
  },
);

Then(
  "the scan did not say it did not measure {string}",
  function (this: ScanWorld, name: string) {
    assert.equal(noticeAt(this, `not measured ${name}:`), -1);
  },
);

Then(
  "the scan said no notice for {string}",
  function (this: ScanWorld, name: string) {
    assert.equal(noticeAt(this, `${name} declares nothing`), -1);
  },
);

Then("the Mine sensor receives no suites", function (this: ScanWorld) {
  const ran = this.fakes.sensors.ran.find((one) => one.name === "mine");

  assert.ok(ran !== undefined, "the Mine sensor ran");
  assert.ok(!ran.command.includes("--suites"));
});
