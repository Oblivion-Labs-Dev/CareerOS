export interface FilledQuestionAnswerRecord {
  fieldLabel: string;
  questionType?: string;
  answer: string;
  provenance: string;
}

export interface SubmissionReceipt {
  receiptId: string;
  candidateProfileId: string;
  ledgerEntryId: string;
  pilotRunId: string | null;
  jobListingId: string;
  companyName: string;
  jobTitle: string;
  applyUrl: string;
  resumeFileId: string | null;
  resumeFilename: string | null;
  filledQa: FilledQuestionAnswerRecord[];
  preSubmitScreenshot: string | null;
  confirmationScreenshot: string | null;
  policyDecision: string;
  submissionHash: string;
  createdAtUtc: Date;
}
