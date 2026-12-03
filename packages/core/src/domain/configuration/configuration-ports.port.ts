import type { LanguageRule } from "../language-rule.js";
import type { DoctorReport } from "../plugins/doctor-report.value-object.js";
import type { Repository } from "../repository.js";
import type { Clock } from "../shared/clock.port.js";
import type { RepositoryFiles } from "../shared/repository-files.port.js";
import type { RepositoryRoot } from "../shared/repository-root.value-object.js";
import type { ScanLock } from "../shared/scan-lock.port.js";
import type { Assistant } from "./assistant.port.js";
import type { ConfigRepository } from "./config.repository.js";
import type { ConfigKeys } from "./config-keys.port.js";
import type { JsonText } from "./json-text.port.js";
import type { KeyOwners } from "./key-owners.port.js";
import type { KeyedText } from "./keyed-text.port.js";
import type { PolicyRepository } from "./policy.repository.js";
import type { PolicyDocuments } from "./policy-documents.port.js";
import type { SetupFiles } from "./setup-files.port.js";
import type { SetupPrograms } from "./setup-programs.port.js";
import type { SetupScan } from "./setup-scan.port.js";
import type { SetupSurveyRepository } from "./setup-survey.repository.js";
import type { SurveyPlugins } from "./survey-plugins.port.js";

export type SetupDoctorReport = DoctorReport;

export interface InstalledCheck {
  readonly name: string;
  readonly display: string;
  readonly description?: string;
  readonly runs_tests: boolean;
}

export interface SetupReads {
  languageRules(): LanguageRule[];
  cachedScans(root: RepositoryRoot): Repository | null;
  sensors(): InstalledCheck[];
  describers(): InstalledCheck[];
  diagnose(root: RepositoryRoot): SetupDoctorReport;
}

export interface KeyEditPorts {
  readonly config: Pick<ConfigRepository, "load" | "save">;
  readonly policy: Pick<PolicyRepository, "load" | "save" | "problems">;
  readonly keyedText: KeyedText;
  readonly keyOwners: KeyOwners;
}

export interface PolicyEditPorts {
  readonly policy: Pick<PolicyRepository, "load" | "save" | "problems">;
  readonly keyedText: KeyedText;
}

export interface ConfigurationPorts {
  readonly files: SetupFiles;
  readonly listing: RepositoryFiles;
  readonly plugins: SurveyPlugins;
  readonly assistant: Assistant;
  readonly scan: SetupScan;
  readonly surveys: SetupSurveyRepository;
  readonly keys: ConfigKeys;
  readonly keyedText: KeyedText;
  readonly keyOwners: KeyOwners;
  readonly config: ConfigRepository;
  readonly policy: PolicyRepository;
  readonly policyDocuments: PolicyDocuments;
  readonly programs: SetupPrograms;
  readonly lock: ScanLock;
  readonly clock: Clock;
  readonly reads: SetupReads;
  readonly json: JsonText;
  readonly version: string;
}
