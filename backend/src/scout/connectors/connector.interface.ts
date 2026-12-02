import { JobBoardSource } from '../enums/scout.enums';
import { NormalizedJobListing } from '../interfaces/normalized-job-listing.interface';

export interface IJobBoardConnector {
  readonly sourceSystem: JobBoardSource;
  fetchListings(boardSlug: string): Promise<NormalizedJobListing[]>;
}
