"""CareerOS Job Ingestion V2 Source Adapters."""

from app.services.job_discover.sources.arbeitnow import ArbeitnowSource
from app.services.job_discover.sources.ashby import AshbySource
from app.services.job_discover.sources.base import (
    SOURCE_QUALITY_TIERS,
    JobSource,
    JobSourceAdapter,
    NormalizedJob,
    SourceHealth,
    SourceRole,
)
from app.services.job_discover.sources.bigtech import BigTechSourceAdapter
from app.services.job_discover.sources.breezy import BreezySource
from app.services.job_discover.sources.github_feed import GitHubFeedSource
from app.services.job_discover.sources.greenhouse import GreenhouseSource
from app.services.job_discover.sources.hackernews import HackerNewsSource
from app.services.job_discover.sources.himalayas import HimalayasSource
from app.services.job_discover.sources.fastaijobs import FastAIJobsSource
from app.services.job_discover.sources.fantasticjobs import FantasticJobsSource
from app.services.job_discover.sources.theirstack import TheirStackSource
from app.services.job_discover.sources.icims import ICIMSSource
from app.services.job_discover.sources.jazzhr import JazzHRSource
from app.services.job_discover.sources.jobicy import JobicySource
from app.services.job_discover.sources.jobvite import JobviteSource
from app.services.job_discover.sources.lever import LeverSource
from app.services.job_discover.sources.oracle import OracleSource
from app.services.job_discover.sources.personio import PersonioSource
from app.services.job_discover.sources.pinpoint import PinpointSource
from app.services.job_discover.sources.playwright_fallback import PlaywrightCareerPageSource
from app.services.job_discover.sources.recruitee import RecruiteeSource
from app.services.job_discover.sources.remoteok import RemoteOKSource
from app.services.job_discover.sources.remotive import RemotiveSource
from app.services.job_discover.sources.themuse import TheMuseSource
from app.services.job_discover.sources.serpapi_google_jobs import SerpApiGoogleJobsSource
from app.services.job_discover.sources.smartrecruiters import SmartRecruitersSource
from app.services.job_discover.sources.structured_career_page import (
    StructuredCareerPageAdapter,
    parse_jsonld_job_postings,
)
from app.services.job_discover.sources.weworkremotely import WeWorkRemotelySource
from app.services.job_discover.sources.workable import WorkableSource
from app.services.job_discover.sources.workday import WorkdaySource

# Backwards compatibility alias
GenericCareerPageSource = StructuredCareerPageAdapter

__all__ = [
    "SOURCE_QUALITY_TIERS",
    "SourceRole",
    "JobSource",
    "JobSourceAdapter",
    "NormalizedJob",
    "SourceHealth",
    "GreenhouseSource",
    "LeverSource",
    "AshbySource",
    "SmartRecruitersSource",
    "WorkdaySource",
    "WorkableSource",
    "OracleSource",
    "ICIMSSource",
    "RecruiteeSource",
    "PersonioSource",
    "BreezySource",
    "JazzHRSource",
    "JobviteSource",
    "PinpointSource",
    "BigTechSourceAdapter",
    "JobicySource",
    "ArbeitnowSource",
    "RemotiveSource",
    "RemoteOKSource",
    "TheMuseSource",
    "HimalayasSource",
    "FastAIJobsSource",
    "FantasticJobsSource",
    "TheirStackSource",
    "WeWorkRemotelySource",
    "HackerNewsSource",
    "GitHubFeedSource",
    "SerpApiGoogleJobsSource",
    "StructuredCareerPageAdapter",
    "GenericCareerPageSource",
    "parse_jsonld_job_postings",
    "PlaywrightCareerPageSource",
]
