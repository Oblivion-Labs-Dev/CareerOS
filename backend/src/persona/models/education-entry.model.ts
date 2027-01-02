export interface EducationEntry {
  educationEntryId: string;
  candidateProfileId: string;
  institutionName: string;
  degreeTitle: string;
  fieldOfStudy: string;
  startYear: number | null;
  graduationYear: number | null;
  gpaScore: number | null;
  relevantCoursework: string[];
  createdAtUtc: Date;
}
