import type { DescribeModulesRequest } from "../../../domain/describing/describe-files.value-object.js";
import type { DescribeResult } from "../../../domain/run/scan-event.event.js";
import {
  type DescribeModulesPorts,
  DescribeModulesService,
} from "../services/describe-modules.service.js";
import type { DescribeModules } from "./describe-modules.port.js";

export class DescribeModulesUseCase implements DescribeModules {
  private readonly modules: DescribeModulesService;

  constructor(ports: DescribeModulesPorts) {
    this.modules = new DescribeModulesService(ports);
  }

  describe(request: DescribeModulesRequest): Promise<DescribeResult> {
    return this.modules.describe(request);
  }
}
