export interface AddResumeFileInput {
  label: string;
  filePath: string;
  originalFilename?: string | null;
  mimeType?: string | null;
  extractedText?: string | null;
  tags?: string[];
  isDefault: boolean;
}
