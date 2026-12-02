import { CommandWords } from "./command-words.value-object.js";
import type { PolicyCard } from "./policy-card.value-object.js";
import { ProposedCard } from "./proposed-card.value-object.js";
import { SetupCommandGrammar } from "./setup-command-grammar.specification.js";
import type { Survey, SurveyRunner } from "./setup-survey.value-object.js";

export interface ChangeStep {
  readonly argv: string[];
  readonly cwd: string;
}

export type ChangeGroup = "fixes" | "tests" | "policy";

export interface PlannedChange {
  readonly id: string;
  readonly group: ChangeGroup;
  readonly title: string;
  readonly detail?: string;
  readonly steps: ChangeStep[];
  readonly restores?: string[];
  readonly undo?: string[];
  readonly undo_note?: string;
}

export interface RunnerChoice {
  readonly name: string;
  readonly command?: string;
  readonly env?: Record<string, string>;
}

export interface SetupChoices {
  readonly runners?: RunnerChoice[];
  readonly tools?: string[];
  readonly policy?: PolicyCard[];
  readonly fixes?: string[];
  readonly remove_suites?: string[];
}

export interface DroppedRunner {
  readonly runner: string;
  readonly tool: string;
}

export interface BuiltChanges {
  readonly changes: PlannedChange[];
  readonly dropped: DroppedRunner[];
  readonly needing_user: { command: string; reason: string }[];
}

export class SetupChanges {
  private constructor(private readonly survey: Survey) {}

  static of(survey: Survey): SetupChanges {
    return new SetupChanges(survey);
  }

  private step(argv: string[], cwd?: string): ChangeStep {
    return { argv, cwd: cwd ?? this.survey.repository };
  }

  private configStep(key: string, value: string): ChangeStep {
    return this.step(["recognizer", "config", key, value]);
  }

  private runnerSteps(
    runner: SurveyRunner,
    choice: RunnerChoice,
  ): ChangeStep[] {
    const key = (name: string) => `tests.${runner.name}.${name}`;
    const env = Object.entries(choice.env ?? runner.env ?? {}).sort(
      ([a], [b]) => (a < b ? -1 : a > b ? 1 : 0),
    );

    return [
      this.configStep(key("language"), runner.language),
      this.configStep(key("directory"), runner.directory),
      this.configStep(key("command"), choice.command ?? runner.command),
      ...(runner.activate === undefined
        ? []
        : [this.configStep(key("activate"), runner.activate)]),
      ...Object.entries(runner.settings ?? {})
        .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
        .map(([name, value]) => this.configStep(key(name), value)),
      ...env.map(([name, value]) => this.configStep(key(`env.${name}`), value)),
    ];
  }

  private testsWanted(): boolean {
    return this.survey.checks.some((check) => check.runs_tests);
  }

  private toolChanges(choices: SetupChoices): PlannedChange[] {
    if (!this.testsWanted()) {
      return [];
    }

    const kept = new Set(choices.tools ?? []);
    const wanted = new Set((choices.runners ?? []).map((one) => one.name));

    return this.survey.tools
      .filter((tool) => !tool.installed && kept.has(tool.name))
      .filter((tool) => tool.needed_by.some((name) => wanted.has(name)))
      .map((tool) => {
        const cwd =
          tool.cwd === "."
            ? this.survey.repository
            : `${this.survey.repository}/${tool.cwd}`;

        return {
          id: `tool-${tool.name}${tool.cwd === "." ? "" : `-${tool.cwd}`}`,
          group: "tests" as const,
          title: `Install ${tool.name}`,
          steps: [...(tool.prepare ?? []), tool.command].map((argv) =>
            this.step(argv, cwd),
          ),
          ...(tool.files === undefined
            ? {}
            : {
                restores: tool.files.map(
                  (file) => `${this.survey.repository}/${file}`,
                ),
              }),
          ...(tool.undo === undefined ? {} : { undo: tool.undo }),
          ...(tool.undo_note === undefined
            ? {}
            : { undo_note: tool.undo_note }),
        };
      });
  }

  private droppedRunners(choices: SetupChoices): DroppedRunner[] {
    if (!this.testsWanted()) {
      return [];
    }

    const kept = new Set(choices.tools ?? []);
    const dropped: DroppedRunner[] = [];

    for (const choice of choices.runners ?? []) {
      const runner = this.survey.runners.find(
        (one) => one.name === choice.name,
      );
      const tool = this.survey.tools.find((one) =>
        one.needed_by.includes(choice.name),
      );

      if (
        runner !== undefined &&
        tool !== undefined &&
        !tool.installed &&
        !kept.has(tool.name)
      ) {
        dropped.push({ runner: choice.name, tool: tool.name });
      }
    }

    return dropped;
  }

  private runnerChanges(
    choices: SetupChoices,
    dropped: DroppedRunner[],
  ): PlannedChange[] {
    if (!this.testsWanted()) {
      return [];
    }

    const out = new Set(dropped.map((one) => one.runner));
    const changes: PlannedChange[] = [];

    for (const choice of choices.runners ?? []) {
      const runner = this.survey.runners.find(
        (one) => one.name === choice.name,
      );

      if (runner !== undefined && !out.has(runner.name)) {
        changes.push({
          id: `tests-${runner.name}`,
          group: "tests",
          title: `Add the ${runner.name} test runner`,
          steps: this.runnerSteps(runner, choice),
        });
      }
    }

    return changes;
  }

  private suiteRemoveChanges(choices: SetupChoices): PlannedChange[] {
    return [...new Set(choices.remove_suites ?? [])].flatMap((name) => {
      const suite = this.survey.suites.find((one) => one.name === name);

      if (suite === undefined || suite.mark !== "gone") {
        return [];
      }

      return [
        {
          id: `suite-remove-${name}`,
          group: "tests" as const,
          title: `Remove the ${name} test suite`,
          steps: [
            this.step([
              "recognizer",
              "config",
              "--remove-section",
              `tests.${name}`,
            ]),
          ],
        },
      ];
    });
  }

  private policyChanges(choices: SetupChoices): PlannedChange[] {
    const cards = choices.policy ?? [];
    const changes: PlannedChange[] = cards.map((card, index) => ({
      id: `policy-${index + 1}`,
      group: "policy",
      title: ProposedCard.of(card).summary(),
      steps: ProposedCard.of(card)
        .commands()
        .map((argv) => this.step(argv)),
    }));
    const broken = cards.some(
      (card) => card.kind === "forbid" && (card.today?.count ?? 0) > 0,
    );

    if (broken) {
      changes.push({
        id: "policy-baseline",
        group: "policy",
        title: "Record today's violations as the baseline",
        steps: [this.step(["recognizer", "check", "--init-baseline"])],
      });
    }

    return changes;
  }

  private fixChanges(choices: SetupChoices): {
    changes: PlannedChange[];
    needing: BuiltChanges["needing_user"];
  } {
    const changes: PlannedChange[] = [];
    const needing: BuiltChanges["needing_user"] = [];

    for (const command of choices.fixes ?? []) {
      const known = this.survey.fixes.find((one) => one.command === command);
      const argv = CommandWords.parse(command).withoutRepository().argv;
      const refusal =
        known === undefined
          ? "not a finding of the survey"
          : new SetupCommandGrammar().refusalOf(argv);

      if (refusal !== null) {
        needing.push({ command, reason: refusal });
      } else {
        changes.push({
          id: `fix-${changes.length + 1}`,
          group: "fixes",
          title: known?.title ?? command,
          ...(known === undefined ? {} : { detail: known.line }),
          steps: [this.step(argv)],
        });
      }
    }

    return { changes, needing };
  }

  build(choices: SetupChoices): BuiltChanges {
    const dropped = this.droppedRunners(choices);
    const fixes = this.fixChanges(choices);

    return {
      changes: [
        ...fixes.changes,
        ...this.suiteRemoveChanges(choices),
        ...this.toolChanges(choices),
        ...this.runnerChanges(choices, dropped),
        ...this.policyChanges(choices),
      ],
      dropped,
      needing_user: fixes.needing,
    };
  }
}
