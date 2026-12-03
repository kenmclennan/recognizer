import type { DescribeFilesInput } from "../../../domain/describing/describe-files.value-object.js";
import type { DescribeResult } from "../../../domain/run/scan-event.event.js";

export interface DescribeFiles {
  describe(input: DescribeFilesInput): Promise<DescribeResult>;
}
