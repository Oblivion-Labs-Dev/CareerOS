export interface QuestionBatchItem {
  fieldLabel: string;
  fieldType: 'TEXT' | 'TEXTAREA' | 'COMBOBOX' | 'SELECT' | 'RADIO' | 'CHECKBOX';
  required: boolean;
  options?: string[]; // For COMBOBOX / SELECT / RADIO / CHECKBOX — available choices
}

export interface QuestionBatchContext {
  companyName: string;
  jobTitle: string;
  profileSummary: string;
}

export type QuestionBatchResult = Map<string, string>; // fieldLabel → answer
