import {
  type CheckDescriptionsRequest,
  type DescribeModulesRequest,
  type DescribeRecordedRequest,
  type DescriberRef,
  describingOver,
  type ReadResponsibilityRequest,
  type RepositoryRoot,
} from "@recognizer/core";
import { ResponsibilitiesAdapter } from "./adapters/filesystem/responsibilities-adapter.js";
import { RunLogAdapter } from "./adapters/filesystem/run-log-adapter.js";
import { DescriberAdapter } from "./adapters/plugins/describer-adapter.js";
import { ClockAdapter } from "./adapters/system/clock-adapter.js";
import { ConfirmAdapter } from "./adapters/terminal/confirm-adapter.js";
import type { Io } from "./cli.js";
import { asInputError } from "./errors.js";

type DescribingCore = ReturnType<typeof describingOver>;

export class DescribingContainer {
  private readonly core: DescribingCore;

  constructor(io: Io) {
    this.core = describingOver({
      describer: new DescriberAdapter(io),
      confirm: new ConfirmAdapter(io),
      clock: new ClockAdapter(io),
      responsibilities: new ResponsibilitiesAdapter(io),
      runLog: new RunLogAdapter(io),
    });
  }

  readDescriber(root: RepositoryRoot) {
    return asInputError(() => this.core.readDescriber.read(root));
  }

  describingSettings(describer: DescriberRef, root: RepositoryRoot) {
    return asInputError(() =>
      this.core.describingSettings.read(describer, root),
    );
  }

  readResponsibility(request: ReadResponsibilityRequest) {
    return asInputError(() => this.core.readResponsibility.read(request));
  }

  checkDescriptions(request: CheckDescriptionsRequest) {
    return asInputError(() => this.core.checkDescriptions.check(request));
  }

  async describeRecorded(request: DescribeRecordedRequest) {
    try {
      return await this.core.describeRecorded.describe(request);
    } catch (error) {
      return asInputError(() => {
        throw error;
      });
    }
  }

  async describeModules(request: DescribeModulesRequest) {
    try {
      return await this.core.describeModules.describe(request);
    } catch (error) {
      return asInputError(() => {
        throw error;
      });
    }
  }
}
