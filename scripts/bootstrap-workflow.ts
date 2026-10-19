import type { BootstrapIdentity } from "./bootstrap-input";
import { sanitizeBootstrapFailure, type BootstrapStage } from "./bootstrap-diagnostics";
export { BootstrapFailure } from "./bootstrap-diagnostics";
export type BootstrapOperations = {
  provision: (identity: BootstrapIdentity, markCreationAttempt: () => void,
    setStage: (stage: BootstrapStage) => void) => Promise<void>;
  enableAuthIdentity: () => Promise<void>;
};

// Auth API and PostgreSQL cannot share an atomic transaction. Identity stays
// banned until the durable profile + audit commit has completed. Failures never
// automatically delete records or pretend the cross-system write was atomic.
export async function runBootstrap(identity: BootstrapIdentity, operations: BootstrapOperations) {
  let creationAttempted = false;
  let stage: BootstrapStage = "database_preconditions";
  try {
    await operations.provision(identity, () => { creationAttempted = true; }, (next) => { stage = next; });
    stage = "auth_identity_activation";
    await operations.enableAuthIdentity();
  } catch (error) { throw sanitizeBootstrapFailure(error, creationAttempted, stage); }
}
