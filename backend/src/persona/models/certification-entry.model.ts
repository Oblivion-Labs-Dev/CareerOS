export interface CertificationEntry {
  certificationEntryId: string;
  candidateProfileId: string;
  certificationName: string;
  issuingOrganization: string;
  issuedDateMonthYear: string | null;
  expirationDateMonthYear: string | null;
  credentialId: string | null;
  credentialUrl: string | null;
  createdAtUtc: Date;
}
