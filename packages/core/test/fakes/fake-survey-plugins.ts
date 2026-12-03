import {
  type InstalledPlugin,
  InstalledScannerReads,
  type PluginAnswer,
  type PluginFacts,
  type SurveyPlugins,
  type SurveyRequest,
} from "../../src/index.js";

export class FakeSurveyPlugins implements SurveyPlugins {
  seeded: PluginAnswer[] = [];
  installed: { name: string; surveys: boolean }[] = [];
  readonly requests: SurveyRequest[] = [];
  readonly asked: string[][] = [];
  gate: Promise<void> | null = null;

  installedReads(): InstalledScannerReads {
    const installed = [...this.installed];

    return InstalledScannerReads.read(
      installed.map(({ name }) => ({
        kind: "scanner",
        name,
        command: [`${name}-scanner`],
        manifest: [`${name}-scanner`, "manifest"],
        source: "user",
      })),
      ([command]) => {
        const name = (command as string).slice(0, -"-scanner".length);
        const surveys = installed.some(
          (one) => one.name === name && one.surveys,
        );

        return {
          ok: true,
          manifest: {
            kind: "scanner",
            name,
            display: name,
            version: "0",
            protocol: 7,
            install: `install ${name}`,
            check: false,
            long_running: false,
            units: [],
            settings: [],
            ...(surveys ? { setup_survey: { order: 0 } } : {}),
          },
        };
      },
    );
  }

  pluginFacts(): PluginFacts {
    return {
      protocol: 7,
      scanSchemaVersion: 1,
      scanBreakingVersions: [],
      findingsVersion: 1,
    };
  }

  async answers(
    request: SurveyRequest,
    asked: readonly InstalledPlugin[],
  ): Promise<PluginAnswer[]> {
    this.requests.push(request);
    this.asked.push(asked.map((plugin) => plugin.name));

    if (this.gate !== null) {
      await this.gate;
    }

    return [...this.seeded].sort((a, b) => a.order - b.order);
  }
}
