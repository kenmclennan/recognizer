import type { DoctorReport } from "../../../domain/plugins/doctor-report.value-object.js";
import type { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";

export interface DiagnoseSetup {
  diagnose(root: RepositoryRoot, named: boolean): DoctorReport;
}
