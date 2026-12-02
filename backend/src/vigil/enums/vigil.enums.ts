export enum VigilQueueItemStatus {
  Pending = 'PENDING',     // waiting to be picked up by the batch loop
  Applying = 'APPLYING',   // autopilot is currently running this item
  Applied = 'APPLIED',     // live-run completed and confirmed
  Failed = 'FAILED',       // live-run crashed or errored
  Skipped = 'SKIPPED',     // filtered out by role/score/caps at run time
}

export enum AutoApplyRole {
  SoftwareEngineer = 'SOFTWARE_ENGINEER',
  ProductManager = 'PRODUCT_MANAGER',
  Designer = 'DESIGNER',
  DataScientist = 'DATA_SCIENTIST',
  DevOps = 'DEVOPS',
  DataEngineer = 'DATA_ENGINEER',
  MachineLearning = 'MACHINE_LEARNING',
  Other = 'OTHER',
}
