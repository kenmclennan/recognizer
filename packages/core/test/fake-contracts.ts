export interface FakeContract {
  fake: string;
  fakeName: string;
  adapter: string;
  adapterName: string;
  proofs: string[];
}

export const FAKE_CONTRACTS: FakeContract[] = [
  {
    fake: "packages/core/test/fakes/fake-git.ts",
    fakeName: "FakeGit",
    adapter: "packages/cli/src/adapters/git/git-adapter.ts",
    adapterName: "GitAdapter",
    proofs: ["packages/cli/test/git-adapter-git-fake-conformance.test.ts"],
  },
  {
    fake: "packages/core/test/fakes/fake-clock.ts",
    fakeName: "FakeClock",
    adapter: "packages/cli/src/adapters/system/clock-adapter.ts",
    adapterName: "ClockAdapter",
    proofs: [
      "packages/cli/test/adapter-contract/clock-adapter-contract.test.ts",
    ],
  },
  {
    fake: "packages/core/test/fakes/fake-process.ts",
    fakeName: "FakeProcess",
    adapter: "packages/cli/src/adapters/plugins/process-adapter.ts",
    adapterName: "ProcessAdapter",
    proofs: [
      "packages/cli/test/adapter-contract/process-adapter-contract.test.ts",
    ],
  },
  {
    fake: "packages/core/test/fakes/fake-process-starts.ts",
    fakeName: "FakeProcessStarts",
    adapter: "packages/cli/src/adapters/plugins/process-starts-adapter.ts",
    adapterName: "ProcessStartsAdapter",
    proofs: [
      "packages/cli/test/adapter-contract/process-starts-adapter-contract.test.ts",
    ],
  },
  {
    fake: "packages/core/test/fakes/fake-repository-files.ts",
    fakeName: "FakeRepositoryFiles",
    adapter: "packages/cli/src/adapters/filesystem/repository-files-adapter.ts",
    adapterName: "RepositoryFilesAdapter",
    proofs: [
      "packages/cli/test/adapter-contract/repository-files-adapter-contract.test.ts",
    ],
  },
  {
    fake: "packages/core/test/fakes/fake-run-log-repository.ts",
    fakeName: "FakeRunLogRepository",
    adapter: "packages/cli/src/adapters/filesystem/run-log-adapter.ts",
    adapterName: "RunLogAdapter",
    proofs: [
      "packages/cli/test/adapter-contract/run-log-adapter-contract.test.ts",
    ],
  },
  {
    fake: "packages/core/test/fakes/fake-scratch.ts",
    fakeName: "FakeScratch",
    adapter: "packages/cli/src/adapters/system/scratch-adapter.ts",
    adapterName: "ScratchAdapter",
    proofs: [
      "packages/cli/test/adapter-contract/scratch-adapter-contract.test.ts",
    ],
  },
  {
    fake: "packages/core/test/fakes/fake-scope-staging.ts",
    fakeName: "FakeScopeStaging",
    adapter: "packages/cli/src/adapters/plugins/scope-staging-adapter.ts",
    adapterName: "ScopeStagingAdapter",
    proofs: [
      "packages/cli/test/adapter-contract/scope-staging-adapter-contract.test.ts",
    ],
  },
  {
    fake: "packages/core/test/fakes/fake-policy-documents.ts",
    fakeName: "FakePolicyDocuments",
    adapter:
      "packages/cli/src/adapters/filesystem/filesystem-policy-documents-adapter.ts",
    adapterName: "PolicyDocumentsAdapter",
    proofs: [
      "packages/cli/test/adapter-contract/policy-documents-adapter-contract.test.ts",
    ],
  },
  {
    fake: "packages/core/test/fakes/fake-scan-staging.ts",
    fakeName: "FakeScanStaging",
    adapter: "packages/cli/src/adapters/filesystem/scan-staging-adapter.ts",
    adapterName: "ScanStagingAdapter",
    proofs: [
      "packages/cli/test/adapter-contract/scan-staging-adapter-contract.test.ts",
    ],
  },
  {
    fake: "packages/core/test/fakes/fake-scan-cache.ts",
    fakeName: "FakeScanCache",
    adapter: "packages/cli/src/adapters/filesystem/scan-cache-adapter.ts",
    adapterName: "ScanCacheAdapter",
    proofs: [
      "packages/cli/test/adapter-contract/scan-cache-adapter-contract.test.ts",
    ],
  },
  {
    fake: "packages/core/test/fakes/fake-plugin-registrations.ts",
    fakeName: "FakePluginRegistrations",
    adapter:
      "packages/cli/src/adapters/filesystem/plugin-registrations-adapter.ts",
    adapterName: "PluginRegistrationsAdapter",
    proofs: [
      "packages/cli/test/adapter-contract/plugin-registrations-adapter-contract.test.ts",
    ],
  },
  {
    fake: "packages/core/test/fakes/fake-app-settings.ts",
    fakeName: "FakeAppSettings",
    adapter: "packages/cli/src/adapters/filesystem/app-settings-adapter.ts",
    adapterName: "AppSettingsAdapter",
    proofs: [
      "packages/cli/test/adapter-contract/app-settings-adapter-contract.test.ts",
    ],
  },
  {
    fake: "packages/core/test/fakes/fake-agent-files.ts",
    fakeName: "FakeAgentFiles",
    adapter: "packages/cli/src/adapters/filesystem/agent-files-adapter.ts",
    adapterName: "AgentFilesAdapter",
    proofs: [
      "packages/cli/test/adapter-contract/agent-files-adapter-contract.test.ts",
    ],
  },
  {
    fake: "packages/core/test/fakes/fake-recent-folders.ts",
    fakeName: "FakeRecentFolders",
    adapter: "packages/cli/src/adapters/filesystem/recent-folders-adapter.ts",
    adapterName: "RecentFoldersAdapter",
    proofs: [
      "packages/cli/test/adapter-contract/recent-folders-adapter-contract.test.ts",
    ],
  },
  {
    fake: "packages/core/test/fakes/fake-recent-views.ts",
    fakeName: "FakeRecentViews",
    adapter: "packages/cli/src/adapters/filesystem/recent-views-adapter.ts",
    adapterName: "RecentViewsAdapter",
    proofs: [
      "packages/cli/test/adapter-contract/recent-views-adapter-contract.test.ts",
    ],
  },
  {
    fake: "packages/core/test/fakes/fake-scan-ticks.ts",
    fakeName: "FakeScanTicks",
    adapter: "packages/cli/src/adapters/filesystem/scan-ticks-adapter.ts",
    adapterName: "ScanTicksAdapter",
    proofs: [
      "packages/cli/test/adapter-contract/scan-ticks-adapter-contract.test.ts",
    ],
  },
  {
    fake: "packages/core/test/fakes/fake-config-schema.ts",
    fakeName: "FakeConfigSchema",
    adapter: "packages/cli/src/adapters/plugins/config-schema-adapter.ts",
    adapterName: "ConfigSchemaAdapter",
    proofs: [
      "packages/cli/test/adapter-contract/config-schema-adapter-contract.test.ts",
    ],
  },
  {
    fake: "packages/cli/test/support/fake-io.ts",
    fakeName: "FakeIo",
    adapter: "packages/cli/src/cli.ts",
    adapterName: "nodeIo",
    proofs: [
      "packages/cli/test/fake-io.test.ts",
      "packages/cli/test/adapter-contract/io-real.test.ts",
    ],
  },
  {
    fake: "packages/core/test/fakes/fake-plugin-commands.ts",
    fakeName: "FakePluginCommands",
    adapter: "packages/cli/src/adapters/plugins/programs-adapter.ts",
    adapterName: "ProgramsAdapter",
    proofs: [
      "packages/cli/test/adapter-contract/programs-adapter-plugin-commands-contract.test.ts",
    ],
  },
  {
    fake: "packages/core/test/fakes/fake-plugin-manifests.ts",
    fakeName: "FakePluginManifests",
    adapter: "packages/cli/src/adapters/plugins/programs-adapter.ts",
    adapterName: "ProgramsAdapter",
    proofs: [
      "packages/cli/test/adapter-contract/programs-adapter-plugin-manifests-contract.test.ts",
    ],
  },
  {
    fake: "packages/core/test/fakes/fake-plugin-programs.ts",
    fakeName: "FakePluginPrograms",
    adapter: "packages/cli/src/adapters/plugins/programs-adapter.ts",
    adapterName: "ProgramsAdapter",
    proofs: [
      "packages/cli/test/adapter-contract/programs-adapter-plugin-programs-contract.test.ts",
    ],
  },
  {
    fake: "packages/core/test/fakes/fake-sample-repositories.ts",
    fakeName: "FakeSampleRepositories",
    adapter: "packages/cli/src/adapters/plugins/programs-adapter.ts",
    adapterName: "ProgramsAdapter",
    proofs: [
      "packages/cli/test/adapter-contract/programs-adapter-sample-repositories-contract.test.ts",
    ],
  },
  {
    fake: "packages/core/test/fakes/fake-scan-windows.ts",
    fakeName: "FakeScanWindows",
    adapter: "packages/cli/src/adapters/memory/memory-scan-windows-adapter.ts",
    adapterName: "MemoryScanWindowsAdapter",
    proofs: [
      "packages/cli/test/adapter-contract/memory-scan-windows-adapter-contract.test.ts",
    ],
  },
  {
    fake: "packages/core/test/fakes/fake-sensor-findings-files.ts",
    fakeName: "FakeSensorFindingsFiles",
    adapter:
      "packages/cli/src/adapters/filesystem/filesystem-sensor-findings-files-adapter.ts",
    adapterName: "SensorFindingsFilesAdapter",
    proofs: [
      "packages/cli/test/adapter-contract/sensor-findings-files-adapter-contract.test.ts",
    ],
  },
  {
    fake: "packages/core/test/fakes/fake-test-hashes.ts",
    fakeName: "FakeTestHashes",
    adapter:
      "packages/cli/src/adapters/filesystem/filesystem-test-hashes-adapter.ts",
    adapterName: "TestHashesAdapter",
    proofs: [
      "packages/cli/test/adapter-contract/test-hashes-adapter-contract.test.ts",
    ],
  },
  {
    fake: "packages/core/test/fakes/fake-setup-surveys.ts",
    fakeName: "FakeSetupSurveys",
    adapter: "packages/cli/src/adapters/memory/memory-setup-surveys-adapter.ts",
    adapterName: "MemorySetupSurveysAdapter",
    proofs: [
      "packages/cli/test/adapter-contract/memory-setup-surveys-adapter-contract.test.ts",
    ],
  },
  {
    fake: "packages/cli/test/support/fake-structure-sensor.ts",
    fakeName: "FakeStructureSensor",
    adapter: "packages/sensor-structure/src/bin.ts",
    adapterName: "sensor-structure/dist/bin.js",
    proofs: [
      "packages/cli/test/adapter-contract/structure-sensor-contract.test.ts",
    ],
  },
];

export const FAKE_DIRECTORIES = [
  "packages/core/test/fakes",
  "packages/cli/test/support",
];
