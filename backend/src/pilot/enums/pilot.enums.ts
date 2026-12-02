export enum PilotMode {
  DryRun = 'DRY_RUN',
  Live = 'LIVE',
  AssistedFill = 'ASSISTED_FILL',
}

export enum PilotRunStatus {
  Running = 'RUNNING',
  Completed = 'COMPLETED',
  Failed = 'FAILED',
}

export enum FormFieldType {
  Text = 'TEXT',
  Textarea = 'TEXTAREA',
  Select = 'SELECT',
  Combobox = 'COMBOBOX',
  Checkbox = 'CHECKBOX',
  Radio = 'RADIO',
  File = 'FILE',
}
