import type { DescribeRecordedRequest } from "../../../domain/describing/describe-files.value-object.js";
import type { DescribeResult } from "../../../domain/run/scan-event.event.js";

export interface DescribeRecorded {
  describe(request: DescribeRecordedRequest): Promise<DescribeResult>;
}
