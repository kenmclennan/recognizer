export type SuiteRef = { name: string; language: string };

export type ScanIntent = {
  describe: boolean;
  describeAll: boolean;
  analysis?: boolean;
  sense: string[];
  modules: string[] | null;
  suites?: Record<string, string[]>;
};

export type SensorRow = {
  name: string;
  display: string;
  runsTests: boolean;
  scoped: boolean;
  registered: boolean;
  suites?: SuiteRef[];
};

export type LineKind = "current" | "out-of-date" | "missing" | "unknown";

export type Measured = { inputs?: Record<string, string>; tests?: string };
