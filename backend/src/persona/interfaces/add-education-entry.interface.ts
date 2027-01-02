export interface AddEducationEntryInput {
  institutionName: string;
  degreeTitle: string;
  fieldOfStudy: string;
  startYear: number | null;
  graduationYear: number | null;
  gpaScore: number | null;
  relevantCoursework: string[];
}
