export interface UnitFormula {
  formula: string;
  command: string;
  [field: string]: unknown;
}

export interface Unit {
  unit: string;
  formulae: UnitFormula[];
  [field: string]: unknown;
}

export function loadUnits(root: string): Unit[];
