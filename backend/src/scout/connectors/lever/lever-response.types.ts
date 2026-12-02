export interface LeverJobCategories {
  commitment?: string;
  department?: string;
  location?: string;
  team?: string;
}

export interface LeverJobPosting {
  id: string;
  text: string;
  hostedUrl: string;
  applyUrl: string;
  categories: LeverJobCategories;
  description: string;
  descriptionPlain: string;
  updatedAt: number;
  createdAt: number;
}
