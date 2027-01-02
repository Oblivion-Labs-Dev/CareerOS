export interface StartAutopilotInput {
  candidateProfileId: string;
  batchSize?: number;   // override maxPerNight for this run (defaults to Vigil settings)
}
