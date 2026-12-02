import type {
  DescribeFilesInput,
  DescribeOutcome,
} from "../../../domain/describing/describe-files.value-object.js";

export interface DescribeFiles {
  describe(input: DescribeFilesInput): Promise<DescribeOutcome>;
}
