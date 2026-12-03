import type { DescribeModulesRequest } from "../../../domain/describing/describe-files.value-object.js";
import type { DescribeResult } from "../../../domain/run/scan-event.event.js";

export interface DescribeModules {
  describe(request: DescribeModulesRequest): Promise<DescribeResult>;
}
