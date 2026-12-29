export interface AddCertificationEntryInput {
  certificationName: string;
  issuingOrganization: string;
  issuedDateMonthYear: string | null;
  expirationDateMonthYear: string | null;
  credentialId: string | null;
  credentialUrl: string | null;
}
