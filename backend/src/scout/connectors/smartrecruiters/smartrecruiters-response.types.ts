// Shape of the SmartRecruiters public Posting API response.
// GET https://api.smartrecruiters.com/v1/companies/{companyId}/postings
export interface SmartRecruitersPosting {
  id: string;
  uuid?: string;
  name: string;
  refNumber?: string;
  releasedDate?: string;
  company?: { identifier?: string; name?: string };
  location?: {
    city?: string;
    region?: string;
    country?: string;
    remote?: boolean;
  };
  department?: { label?: string };
  function?: { label?: string };
  typeOfEmployment?: { label?: string };
}

export interface SmartRecruitersResponse {
  offset: number;
  limit: number;
  totalFound: number;
  content: SmartRecruitersPosting[];
}
