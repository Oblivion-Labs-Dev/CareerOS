import { FormFieldType } from '../enums/pilot.enums';

export interface FormField {
  fieldLabel: string;
  fieldId: string;
  fieldType: FormFieldType;
  required: boolean;
  personaFieldMapped: string | null;
  answer: string | null;
  provenance?: string;
  groupName?: string | null;
  groupLabel?: string | null;
  options?: string[];
}
