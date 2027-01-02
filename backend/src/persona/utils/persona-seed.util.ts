import { CompanySize } from '../enums/company-size.enum';
import { ProficiencyLevel } from '../enums/proficiency-level.enum';
import { WorkExperienceType } from '../enums/work-experience-type.enum';
import { CandidateProfile } from '../models/candidate-profile.model';
import { WorkExperienceEntry } from '../models/work-experience-entry.model';
import { EducationEntry } from '../models/education-entry.model';
import { SkillEntry } from '../models/skill-entry.model';
import { ProjectEntry } from '../models/project-entry.model';
import { CertificationEntry } from '../models/certification-entry.model';
import { ResumeFile } from '../models/resume-file.model';
import { PERSONA_CONFIG } from '../config/persona.config';

const { SDE: SDE_ID, AI: AI_ID, NewGrad: NEWGRAD_ID, NDE: NDE_ID } = PERSONA_CONFIG.profileIds;
const SEEDED_AT = new Date('2026-12-17T00:00:00.000Z');

export interface SeededProfileBundle {
  profile: CandidateProfile;
  workExperiences: WorkExperienceEntry[];
  educationEntries: EducationEntry[];
  skillEntries: SkillEntry[];
  projectEntries: ProjectEntry[];
  certificationEntries: CertificationEntry[];
  resumeFiles: ResumeFile[];
}

const BASE_CONTACT = {
  firstName: 'Sumeet Laxman',
  middleName: null,
  lastName: 'Suryawanshi',
  emailAddress: 's.l.suryawanshi4@gmail.com',
  phoneNumber: '857-701-6872',
  locationCity: 'Redmond',
  locationStateOrRegion: 'WA',
  locationCountryCode: 'US',
  linkedInProfileUrl: 'https://linkedin.com/in/sumeetsuryawanshi',
  githubProfileUrl: 'https://github.com/IMSUMEET',
  personalWebsiteUrl: 'https://imsumeet.github.io/Portfolio',
  targetLocations: ['Redmond, WA', 'Seattle, WA', 'San Francisco, CA', 'New York, NY', 'Remote'],
  minimumAnnualSalaryUsd: 120_000,
  isOpenToRemote: true,
  preferredCompanySizes: [CompanySize.Startup, CompanySize.Midsize, CompanySize.Enterprise],
  targetWorkExperienceTypes: [WorkExperienceType.FullTime, WorkExperienceType.Contract],
  excludedIndustries: [],
  maximumCommuteDistanceKm: 50,
  createdAtUtc: SEEDED_AT,
  lastUpdatedAtUtc: SEEDED_AT,
};

function makeEducation(profileId: string, prefix: string): EducationEntry[] {
  return [
    {
      educationEntryId: `edu_${prefix}_asu`,
      candidateProfileId: profileId,
      institutionName: 'Arizona State University',
      degreeTitle: "Master's in Computer Science (Software Engineering)",
      fieldOfStudy: 'Computer Science Software Engineering',
      startYear: 2023,
      graduationYear: 2025,
      gpaScore: 3.7,
      relevantCoursework: ['Distributed Systems', 'Software Engineering', 'Cloud Computing', 'Artificial Intelligence'],
      createdAtUtc: SEEDED_AT,
    },
    {
      educationEntryId: `edu_${prefix}_sppu`,
      candidateProfileId: profileId,
      institutionName: 'Savitribai Phule Pune University',
      degreeTitle: "Bachelor's in Computer Science and Engineering",
      fieldOfStudy: 'Computer Science and Engineering',
      startYear: 2019,
      graduationYear: 2023,
      gpaScore: 3.8,
      relevantCoursework: ['Data Structures & Algorithms', 'Operating Systems', 'Computer Networks', 'Database Systems'],
      createdAtUtc: SEEDED_AT,
    },
  ];
}

function makeCoreProjects(profileId: string, prefix: string): ProjectEntry[] {
  return [
    {
      projectEntryId: `prj_${prefix}_raftlab`,
      candidateProfileId: profileId,
      projectName: 'RaftLab',
      projectDescription:
        'A distributed key-value store using a from-scratch Raft consensus algorithm in Go and gRPC, supporting leader election, replicated logs, state persistence, and network partition recovery, with approximately 1-second failover in the demo.',
      technologiesUsed: ['Go', 'gRPC', 'Raft', 'Distributed Systems'],
      projectUrl: null,
      repositoryUrl: 'https://github.com/IMSUMEET',
      startDateMonthYear: '2025-01',
      endDateMonthYear: '2025-05',
      isCurrent: false,
      createdAtUtc: SEEDED_AT,
    },
    {
      projectEntryId: `prj_${prefix}_castlens`,
      candidateProfileId: profileId,
      projectName: 'CastLens',
      projectDescription:
        'A serverless video intelligence pipeline using AWS Lambda, S3, DynamoDB, and Terraform, integrating MTCNN, FaceNet, and FFmpeg to automatically generate cast timelines, scene boundaries, smart thumbnails, and skip-intro markers from video content.',
      technologiesUsed: ['AWS Lambda', 'S3', 'DynamoDB', 'Terraform', 'MTCNN', 'FaceNet', 'FFmpeg', 'Python'],
      projectUrl: null,
      repositoryUrl: 'https://github.com/IMSUMEET',
      startDateMonthYear: '2024-09',
      endDateMonthYear: '2024-12',
      isCurrent: false,
      createdAtUtc: SEEDED_AT,
    },
    {
      projectEntryId: `prj_${prefix}_velocity`,
      candidateProfileId: profileId,
      projectName: 'Velocity',
      projectDescription:
        'A real-time dispatch simulation engine using Dijkstra routing, spatial order batching, and greedy TSP optimization, benchmarking 5 dispatch strategies through reproducible experiments and reducing simulated fleet distance by 10.6% while completing more deliveries.',
      technologiesUsed: ['TypeScript', 'Node.js', 'Dijkstra', 'Algorithms', 'Simulation'],
      projectUrl: null,
      repositoryUrl: 'https://github.com/IMSUMEET',
      startDateMonthYear: '2024-05',
      endDateMonthYear: '2024-08',
      isCurrent: false,
      createdAtUtc: SEEDED_AT,
    },
  ];
}

function makeSweSkills(profileId: string, prefix: string, yoe: number): SkillEntry[] {
  const entries: Array<[string, string]> = [
    ['Java', 'Languages & Frameworks'],
    ['C#', 'Languages & Frameworks'],
    ['Python', 'Languages & Frameworks'],
    ['C', 'Languages & Frameworks'],
    ['C++', 'Languages & Frameworks'],
    ['JavaScript', 'Languages & Frameworks'],
    ['TypeScript', 'Languages & Frameworks'],
    ['SQL', 'Languages & Frameworks'],
    ['KQL', 'Languages & Frameworks'],
    ['.NET', 'Languages & Frameworks'],
    ['Spring Boot', 'Languages & Frameworks'],
    ['Node.js', 'Languages & Frameworks'],
    ['Go', 'Languages & Frameworks'],
    ['Distributed Systems', 'Backend & Distributed Systems'],
    ['Microservices', 'Backend & Distributed Systems'],
    ['System Design', 'Backend & Distributed Systems'],
    ['Event-Driven Architecture', 'Backend & Distributed Systems'],
    ['REST APIs', 'Backend & Distributed Systems'],
    ['gRPC', 'Backend & Distributed Systems'],
    ['Kafka', 'Backend & Distributed Systems'],
    ['Microsoft Azure', 'Cloud & Infrastructure'],
    ['AWS', 'Cloud & Infrastructure'],
    ['Kubernetes', 'Cloud & Infrastructure'],
    ['Docker', 'Cloud & Infrastructure'],
    ['Azure Durable Task', 'Cloud & Infrastructure'],
    ['Azure Event Hubs', 'Cloud & Infrastructure'],
    ['Service Fabric', 'Cloud & Infrastructure'],
    ['AWS CDK', 'Cloud & Infrastructure'],
    ['AWS Lambda', 'Cloud & Infrastructure'],
    ['ECS', 'Cloud & Infrastructure'],
    ['SQS', 'Cloud & Infrastructure'],
    ['SNS', 'Cloud & Infrastructure'],
    ['Step Functions', 'Cloud & Infrastructure'],
    ['Terraform', 'Cloud & Infrastructure'],
    ['PostgreSQL', 'Databases & Storage'],
    ['MySQL', 'Databases & Storage'],
    ['MongoDB', 'Databases & Storage'],
    ['Cosmos DB', 'Databases & Storage'],
    ['DynamoDB', 'Databases & Storage'],
    ['Redis', 'Databases & Storage'],
    ['Elasticsearch', 'Databases & Storage'],
    ['CI/CD', 'Reliability & Engineering'],
    ['GitHub Actions', 'Reliability & Engineering'],
    ['Azure DevOps', 'Reliability & Engineering'],
    ['Linux', 'Reliability & Engineering'],
    ['Observability', 'Reliability & Engineering'],
    ['Kusto', 'Reliability & Engineering'],
    ['Agentic AI', 'AI & Machine Learning'],
    ['Generative AI', 'AI & Machine Learning'],
    ['LLMs', 'AI & Machine Learning'],
    ['RAG', 'AI & Machine Learning'],
    ['Model Context Protocol (MCP)', 'AI & Machine Learning'],
    ['Azure AI Search', 'AI & Machine Learning'],
    ['LangGraph', 'AI & Machine Learning'],
    ['Vector Databases', 'AI & Machine Learning'],
    ['Amazon Bedrock', 'AI & Machine Learning'],
    ['SageMaker', 'AI & Machine Learning'],
  ];
  return entries.map(([skillName, skillCategory], idx) => ({
    skillEntryId: `skl_${prefix}_${idx + 1}`,
    candidateProfileId: profileId,
    skillName,
    skillCategory,
    proficiencyLevel: yoe >= 2 ? ProficiencyLevel.Advanced : ProficiencyLevel.Intermediate,
    yearsOfExperience: yoe,
    createdAtUtc: SEEDED_AT,
  }));
}

function makeNdeSkills(profileId: string): SkillEntry[] {
  const entries: Array<[string, string]> = [
    ['TCP/IP', 'Networking & Routing'],
    ['IPv4/IPv6', 'Networking & Routing'],
    ['BGP', 'Networking & Routing'],
    ['OSPF', 'Networking & Routing'],
    ['EIGRP', 'Networking & Routing'],
    ['MPLS', 'Networking & Routing'],
    ['EVPN-VXLAN', 'Networking & Routing'],
    ['VLAN', 'Networking & Routing'],
    ['HSRP', 'Networking & Routing'],
    ['EtherChannel', 'Networking & Routing'],
    ['DNS', 'Networking & Routing'],
    ['DHCP', 'Networking & Routing'],
    ['NAT', 'Networking & Routing'],
    ['IPSec', 'Network Security & Performance'],
    ['VPN', 'Network Security & Performance'],
    ['ACLs', 'Network Security & Performance'],
    ['NSG', 'Network Security & Performance'],
    ['RADIUS', 'Network Security & Performance'],
    ['AAA', 'Network Security & Performance'],
    ['QoS', 'Network Security & Performance'],
    ['Cisco ASR', 'Network Equipment & Platforms'],
    ['Cisco Catalyst 3K Series', 'Network Equipment & Platforms'],
    ['Cisco NX-OS', 'Network Equipment & Platforms'],
    ['Cisco Meraki', 'Network Equipment & Platforms'],
    ['Juniper', 'Network Equipment & Platforms'],
    ['SONiC', 'Network Equipment & Platforms'],
    ['Linux', 'Network Equipment & Platforms'],
    ['SDN', 'Network Equipment & Platforms'],
    ['Azure VNet', 'Cloud Networking'],
    ['Azure Virtual Network Manager', 'Cloud Networking'],
    ['ExpressRoute', 'Cloud Networking'],
    ['Network Watcher', 'Cloud Networking'],
    ['Private DNS', 'Cloud Networking'],
    ['AWS VPC', 'Cloud Networking'],
    ['ALB', 'Cloud Networking'],
    ['Route 53', 'Cloud Networking'],
    ['Wireshark', 'Network Monitoring & Diagnostics'],
    ['tcpdump', 'Network Monitoring & Diagnostics'],
    ['SNMP', 'Network Monitoring & Diagnostics'],
    ['SolarWinds', 'Network Monitoring & Diagnostics'],
    ['Nagios', 'Network Monitoring & Diagnostics'],
    ['Azure Monitor', 'Network Monitoring & Diagnostics'],
    ['Kusto', 'Network Monitoring & Diagnostics'],
    ['Python', 'Programming & Network Automation'],
    ['Bash', 'Programming & Network Automation'],
    ['Ansible', 'Programming & Network Automation'],
    ['AWS CDK', 'Programming & Network Automation'],
    ['EV2', 'Programming & Network Automation'],
  ];
  return entries.map(([skillName, skillCategory], idx) => ({
    skillEntryId: `skl_nde_${idx + 1}`,
    candidateProfileId: profileId,
    skillName,
    skillCategory,
    proficiencyLevel: ProficiencyLevel.Advanced,
    yearsOfExperience: 3,
    createdAtUtc: SEEDED_AT,
  }));
}

function makeInternships(profileId: string, prefix: string): WorkExperienceEntry[] {
  return [
    {
      workExperienceEntryId: `wex_${prefix}_yhills`,
      candidateProfileId: profileId,
      companyName: 'YHills',
      jobTitle: 'Software Engineering Intern',
      workExperienceType: WorkExperienceType.Internship,
      startDateMonthYear: '2021-05',
      endDateMonthYear: '2021-10',
      isCurrent: false,
      locationCity: 'Pune',
      locationCountryCode: 'IN',
      isRemote: true,
      responsibilitiesAndAchievements: [
        'Designed and developed a self-service content management platform, integrating automated content validation, schema enforcement, and CI/CD deployment pipelines to streamline publishing workflows, reducing QA cycles by 70%, and deployment failures by 50%+.',
      ],
      createdAtUtc: SEEDED_AT,
    },
    {
      workExperienceEntryId: `wex_${prefix}_sparue`,
      candidateProfileId: profileId,
      companyName: 'Sparue Private Limited',
      jobTitle: 'Software Engineer Intern',
      workExperienceType: WorkExperienceType.Internship,
      startDateMonthYear: '2021-01',
      endDateMonthYear: '2021-04',
      isCurrent: false,
      locationCity: 'Hyderabad',
      locationCountryCode: 'IN',
      isRemote: true,
      responsibilitiesAndAchievements: [
        'Designed and engineered InfraFlow, an event-driven observability microservice leveraging IMAP, Redis Pub/Sub, and Socket.IO to automate operational health monitoring, real-time event streaming, and reducing incident triage time by 80%, achieving sub-30-second detection latency.',
      ],
      createdAtUtc: SEEDED_AT,
    },
  ];
}

// ── 1. SDE (Primary / Default / Main) ─────────────────────────────────────────

const SDE_BUNDLE: SeededProfileBundle = {
  profile: {
    ...BASE_CONTACT,
    candidateProfileId: SDE_ID,
    profileLabel: 'SDE (Main)',
    profileTrack: 'SDE',
    autoApplyEnabled: true,
    isPrimary: true,
    yearsOfExperience: 3,
    professionalSummary:
      'Software Engineer with 3 years of experience building distributed systems, backend platforms, and cloud infrastructure across Azure and AWS. Experienced in high-throughput data processing, fault-tolerant microservices, infrastructure orchestration, and production-grade AI systems.',
    targetJobTitles: [
      'Software Engineer',
      'Software Engineer I',
      'Software Engineer II',
      'Software Development Engineer',
      'SDE II',
      'Backend Engineer',
      'Distributed Systems Engineer',
      'Platform Engineer',
      'Infrastructure Engineer',
      'Cloud Engineer',
      'Full Stack Engineer',
      'AI Engineer',
      'Applied AI Engineer',
    ],
  },
  workExperiences: [
    {
      workExperienceEntryId: 'wex_sde_microsoft',
      candidateProfileId: SDE_ID,
      companyName: 'Microsoft',
      jobTitle: 'Software Engineer',
      workExperienceType: WorkExperienceType.FullTime,
      startDateMonthYear: '2025-10',
      endDateMonthYear: null,
      isCurrent: true,
      locationCity: 'Redmond',
      locationCountryCode: 'US',
      isRemote: false,
      responsibilitiesAndAchievements: [
        'Led CapacityFlow, an Azure Durable Task platform orchestrating distributed batch processing across 23 stacks (VMSS nodes, Event Hubs, Event Grids), increasing review frequency 7×, saving 5+ engineering hours weekly, and exposing deterministic evaluation APIs to AI agents.',
        'Designed ARN Infrastructure Model, a typed resource hierarchy centralizing infrastructure discovery and incrementally synchronizing live Azure changes, adopted by 9 orchestration tools, reducing lookup latency from 20-30 seconds to sub-second, integration time from 2-3 days to hours.',
        'Engineered PolarBear, an inventory processing service using Azure Event Hubs for parallel processing and checkpointing for failure recovery, enabling 500M+ daily resource records with completeness and zero-downtime FullSync migration through Kusto-based reconciliation.',
        "Architected ARN's infrastructure lifecycle orchestration, automating EV2 configuration updates for Infra scale-outs, and throttling adjustments through dependency-aware deployments across Service Fabric services, reducing capacity scale-out time from 3 weeks to 1 day.",
        'Built a selective notification replay service for ARN to recover failed deliveries without reprocessing successful events, using Cosmos DB for delivery state persistence, secondary indexes for cross-partition failure lookup, supporting 100M+ daily updates, reducing query latency by 85%.',
        'Established a resilience layer across 4 distributed services, using circuit breakers to isolate dependency failures and bounded retries to prevent cascading outages, with automated fault-injection tests improving fault detection coverage by 65%, reducing manual validation by 80%.',
        'Delivered ARN Capacity Assistant, an Agentic AI platform connecting capacity evaluation APIs via MCP with Azure AI Search-backed RAG over Teams, Outlook, and Loop to correlate infrastructure capacity with historical decisions, reducing investigations from 15-20 min to sec.',
        'Introduced an AI incident-investigation agent, using MCP to access Azure diagnostics and Kusto telemetry, with RAG over ICM histories to automate root cause analysis and remediation planning for ARN services handling 100B+ publisher and 500B+ subscriber notifications/day.',
      ],
      createdAtUtc: SEEDED_AT,
    },
    {
      workExperienceEntryId: 'wex_sde_dawgzonline',
      candidateProfileId: SDE_ID,
      companyName: 'Dawgzonline',
      jobTitle: 'Software Engineer - Freelance',
      workExperienceType: WorkExperienceType.Freelance,
      startDateMonthYear: '2021-10',
      endDateMonthYear: '2022-12',
      isCurrent: false,
      locationCity: 'Mumbai',
      locationCountryCode: 'IN',
      isRemote: true,
      responsibilitiesAndAchievements: [
        'Built SwiftStock, an event-driven inventory and fulfillment processing system, using DynamoDB Streams, AWS Lambda, Amazon SQS, and Step Functions to orchestrate asynchronous SKU updates across 15K+ products, reducing shipment delays by 14%.',
        'Replaced periodic inventory synchronization with an event-driven cache invalidation architecture using Redis Pub/Sub and TTL-based expiration, maintaining data consistency across inventory and order processing systems, achieving 95% cache accuracy and preventing overselling.',
        'Built a 0→1 self-service developer platform automating infrastructure provisioning, API configuration, identity and access management, and vendor onboarding using AWS CDK, Amazon ECS, API Gateway, DynamoDB, and IAM, reducing integration time from 3 days to 1 hour.',
        'Launched NotifyNow, a real-time inventory replenishment and customer notification system, processing 50K+ daily inventory events through Amazon SNS, SQS, Lambda, and DynamoDB to re-engage customers on restocked products, recovering $18K+/month in lost orders.',
        'Designed a unified service communication layer for order, payment, and fulfillment systems using REST for external integrations and gRPC with Protocol Buffers for internal calls, standardizing API contracts across 12+ services and reducing inter-service latency by 45%.',
        'Standardized containerized deployment infrastructure through PromoPilot, building reusable GitHub Actions CI/CD workflows and Docker-based deployment automation across 20+ services, reducing deployment misconfigurations by 35%.',
        'Optimized PostgreSQL workloads across order processing and product catalog services using composite indexes, execution plan analysis, and connection pooling to eliminate database bottlenecks, reducing P99 query latency by 70% and increasing transaction throughput by 3×.',
        'Designed a distributed transaction management framework using the Saga pattern and compensating transactions to coordinate orders, payment authorization, and inventory reservation, automating recovery from partial failures and reducing failed order transactions by 85%.',
        'Engineered a product search and discovery platform using Elasticsearch, implementing inverted indexing, faceted filtering, fuzzy matching, and relevance ranking across 15K+ products, reducing search latency by 65% and increasing search-driven purchase conversions by 12%.',
        'Developed an automated payment reconciliation service integrating payment gateway APIs with transactional order records to detect duplicate charges, incomplete refunds, and settlement discrepancies, reducing manual reconciliation by 90% and saving 15+ hours weekly.',
        'Optimized AWS infrastructure by rightsizing compute resources, implementing workload-aware auto-scaling policies and S3 storage lifecycle rules, reducing monthly cloud infrastructure costs by 30% while maintaining service availability during peak sales events.',
        'Implemented centralized authentication and authorization framework using OAuth 2.0, JWT, and RBAC to enforce consistent access policies across customer, vendor, and administrative APIs, reducing authorization-related defects by 80% and new service integration effort by 50%.',
      ],
      createdAtUtc: SEEDED_AT,
    },
    ...makeInternships(SDE_ID, 'sde'),
  ],
  educationEntries: makeEducation(SDE_ID, 'sde'),
  skillEntries: makeSweSkills(SDE_ID, 'sde', 3),
  projectEntries: makeCoreProjects(SDE_ID, 'sde'),
  certificationEntries: [],
  resumeFiles: [
    {
      resumeFileId: 'rsf_sumeet_sde',
      candidateProfileId: SDE_ID,
      label: 'SDE Resume (Resume.pdf)',
      filePath: 'data/resumes/SDE Resume/Resume.pdf',
      isDefault: true,
      createdAtUtc: SEEDED_AT,
    },
  ],
};

// ── 2. AI ─────────────────────────────────────────────────────────────────────

const AI_BUNDLE: SeededProfileBundle = {
  profile: {
    ...BASE_CONTACT,
    candidateProfileId: AI_ID,
    profileLabel: 'AI',
    profileTrack: 'AI',
    autoApplyEnabled: true,
    isPrimary: false,
    yearsOfExperience: 3,
    professionalSummary:
      'Software Engineer specializing in Applied AI, with experience building and deploying LLM-powered applications, Agentic AI systems, RAG pipelines, and evaluation frameworks at Microsoft. Strong foundation in context engineering, MCP, AI safety, LLMOps, and cloud-native distributed systems.',
    targetJobTitles: [
      'AI Engineer',
      'Applied AI Engineer',
      'Agentic AI Engineer',
      'AI Software Engineer',
      'LLM Engineer',
      'GenAI Engineer',
      'AI Platform Engineer',
      'AI Infrastructure Engineer',
      'AI Systems Engineer',
      'AI Evaluation Engineer',
    ],
  },
  workExperiences: [
    {
      workExperienceEntryId: 'wex_ai_microsoft',
      candidateProfileId: AI_ID,
      companyName: 'Microsoft',
      jobTitle: 'Software Engineer',
      workExperienceType: WorkExperienceType.FullTime,
      startDateMonthYear: '2025-10',
      endDateMonthYear: null,
      isCurrent: true,
      locationCity: 'Redmond',
      locationCountryCode: 'US',
      isRemote: false,
      responsibilitiesAndAchievements: [
        'Replaced manual Azure capacity reviews with an Agentic AI workflow, increasing review frequency 7× and saving 5+ engineering hours weekly by building CapacityFlow on Azure Durable Task and exposing deterministic capacity evaluation APIs through an MCP server.',
        'Unified fragmented capacity decisions across Teams, Outlook, and Loop, reducing investigations from 15–20 minutes to seconds by developing ARN Capacity Assistant using LLM APIs, context engineering, and Azure AI Search-backed RAG over historical decisions and live infrastructure.',
        'Automated root cause investigation for ARN production services handling 100B+ publisher and 500B+ subscriber notifications/day, cutting incident triage time by 60% through AI tool calling, Azure diagnostics, Kusto telemetry, and ICM retrieval for evidence-backed remediation.',
        'Built a shared infrastructure context layer for intelligent orchestration, reducing resource lookups from 20–30 seconds to sub-second through a typed ARN Infrastructure Model with incremental Azure synchronization, enabling consistent resource context across 9 internal tools.',
        'Turned manual capacity scale-outs and throttling onboarding into AI-assisted workflows, increasing team-wide PR throughput by 42% by building reusable agent skills integrating Azure DevOps APIs, structured function calling, and automated CI/CD validation.',
        'Reduced unsupported capacity recommendations from 18% to 7% by developing an LLM evaluation framework using PromptFlow, LLM-as-a-judge scoring, groundedness checks, deterministic validation, and regression testing across model versions and prompt engineering strategies.',
        'Made long-running infrastructure automation recoverable after agent and tool failures, achieving 99.9% workflow completion across 10K+ executions through stateful agent orchestration, durable checkpointing, idempotent function execution, and automated workflow recovery.',
        'Hardened AI-driven infrastructure changes against unsafe tool requests, reducing unauthorized tool-call success from 22% to 3% in adversarial tests using PyRIT-based prompt injection testing, identity-aware authorization, and Semantic Kernel invocation filters.',
        'Enabled cross-service diagnosis of failed AI capacity investigations, cutting debugging time from 30 to 8 minutes by implementing LLMOps instrumentation across model requests, agent traces, function execution, token consumption, retries, and latency attribution.',
        'Closed retrieval gaps in historical capacity records, improving Recall from 71% to 89% by building a document ingestion pipeline with MarkItDown, semantic chunking, embedding generation, and incremental Azure AI Search vector indexing across enterprise knowledge sources.',
        'Replaced manual weekly capacity reporting with an automated decision digest, reducing report preparation from 2 hours to 15 minutes using Microsoft Scout agents and Copilot Cowork to consolidate EV2 deployment blockers, quota reconciliation, and capacity analysis.',
      ],
      createdAtUtc: SEEDED_AT,
    },
    {
      workExperienceEntryId: 'wex_ai_dawgzonline',
      candidateProfileId: AI_ID,
      companyName: 'Dawgzonline',
      jobTitle: 'Software Engineer - Freelance',
      workExperienceType: WorkExperienceType.Freelance,
      startDateMonthYear: '2021-10',
      endDateMonthYear: '2022-12',
      isCurrent: false,
      locationCity: 'Mumbai',
      locationCountryCode: 'IN',
      isRemote: true,
      responsibilitiesAndAchievements: [
        'Built SwiftStock, an event-driven inventory and fulfillment processing system, using DynamoDB Streams, AWS Lambda, Amazon SQS, and Step Functions to orchestrate asynchronous SKU updates across 15K+ products, reducing shipment delays by 14%.',
        'Replaced periodic inventory synchronization with an event-driven cache invalidation architecture using Redis Pub/Sub and TTL-based expiration, maintaining data consistency across inventory and order processing systems, achieving 95% cache accuracy and preventing overselling.',
        'Built a 0→1 self-service developer platform automating infrastructure provisioning, API configuration, identity and access management, and vendor onboarding using AWS CDK, Amazon ECS, API Gateway, DynamoDB, and IAM, reducing integration time from 3 days to 1 hour.',
        'Launched NotifyNow, a real-time inventory replenishment and customer notification system, processing 50K+ daily inventory events through Amazon SNS, SQS, Lambda, and DynamoDB to re-engage customers on restocked products, recovering $18K+/month in lost orders.',
        'Designed a unified service communication layer for order, payment, and fulfillment systems using REST for external integrations and gRPC with Protocol Buffers for internal calls, standardizing API contracts across 12+ services and reducing inter-service latency by 45%.',
        'Standardized containerized deployment infrastructure through PromoPilot, building reusable GitHub Actions CI/CD workflows and Docker-based deployment automation across 20+ services, reducing deployment misconfigurations by 35%.',
        'Engineered a product search and discovery platform using Elasticsearch, implementing inverted indexing, faceted filtering, fuzzy matching, and relevance ranking across 15K+ products, reducing search latency by 65% and increasing search-driven purchase conversions by 12%.',
        'Developed an automated payment reconciliation service integrating payment gateway APIs with transactional order records to detect duplicate charges, incomplete refunds, and settlement discrepancies, reducing manual reconciliation by 90% and saving 15+ hours weekly.',
        'Implemented centralized authentication and authorization framework using OAuth 2.0, JWT, and RBAC to enforce consistent access policies across customer, vendor, and administrative APIs, reducing authorization-related defects by 80% and new service integration effort by 50%.',
      ],
      createdAtUtc: SEEDED_AT,
    },
    ...makeInternships(AI_ID, 'ai'),
  ],
  educationEntries: makeEducation(AI_ID, 'ai'),
  skillEntries: makeSweSkills(AI_ID, 'ai', 3),
  projectEntries: makeCoreProjects(AI_ID, 'ai'),
  certificationEntries: [],
  resumeFiles: [
    {
      resumeFileId: 'rsf_sumeet_ai',
      candidateProfileId: AI_ID,
      label: 'AI Resume (Resume.pdf)',
      filePath: 'data/resumes/AI Resume/Resume.pdf',
      isDefault: true,
      createdAtUtc: SEEDED_AT,
    },
  ],
};

// ── 3. NewGrad ────────────────────────────────────────────────────────────────

const NEWGRAD_BUNDLE: SeededProfileBundle = {
  profile: {
    ...BASE_CONTACT,
    candidateProfileId: NEWGRAD_ID,
    profileLabel: 'NewGrad',
    profileTrack: 'NewGrad',
    autoApplyEnabled: true,
    isPrimary: false,
    yearsOfExperience: 1,
    minimumAnnualSalaryUsd: 120_000,
    professionalSummary:
      'Software Engineer with an M.S. in Computer Science and hands-on experience building production-scale distributed systems, cloud infrastructure, backend microservices, and Agentic AI solutions supporting Microsoft Azure. Skilled in Java, Python, C#, AWS, and Azure, with expertise in event-driven architectures, infrastructure automation, system reliability, and performance optimization.',
    targetJobTitles: [
      'New Grad Software Engineer',
      'Software Engineer - New Grad',
      'Software Engineer I',
      'Entry Level Software Engineer',
      'Associate Software Engineer',
      'University Graduate Software Engineer',
      'Early Career Software Engineer',
    ],
  },
  workExperiences: [
    {
      workExperienceEntryId: 'wex_ng_microsoft',
      candidateProfileId: NEWGRAD_ID,
      companyName: 'Microsoft',
      jobTitle: 'Software Engineer',
      workExperienceType: WorkExperienceType.FullTime,
      startDateMonthYear: '2025-10',
      endDateMonthYear: null,
      isCurrent: true,
      locationCity: 'Redmond',
      locationCountryCode: 'US',
      isRemote: false,
      responsibilitiesAndAchievements: [
        'Led CapacityFlow, an Azure Durable Task platform that increased review frequency 7× and saved 5+ engineering hours weekly by orchestrating distributed batch processing across 23 stacks (VMSS, Event Hubs, Event Grids) with durable checkpoints, idempotent workflows, and deterministic evaluation APIs enabling AI agents to perform repeatable capacity reviews across resource domains.',
        'Designed ARN Infrastructure Model, reducing lookup latency from 20 to 30 seconds to sub-second and integration time from 2 to 3 days to hours by centralizing infrastructure discovery in a typed resource hierarchy, modeling parent-child resource relationships and synchronizing live Azure changes, while standardizing resource schemas and lookup interfaces across 9 orchestration tools.',
        'Engineered PolarBear, processing 500M+ daily resource records with 99.99% data completeness and enabling zero-downtime FullSync migration across 50+ resource types by implementing partitioned ingestion, parallel processing, and checkpoint-based recovery through Azure Event Hubs, using Kusto-based reconciliation and parity validation across 200M+ daily inventory snapshots.',
        "Architected ARN's infrastructure lifecycle orchestration, reducing capacity scale-out time from 3 weeks to 1 day by automating EV2 configuration updates, infra scale-outs, and throttling adjustments using reusable IaC templates, environment configuration management, and dependency-aware rollout sequencing across Receiver, Worker, and Dispatcher Service Fabric services.",
        'Built a selective notification replay service for ARN that supported 100M+ daily updates, reducing query latency by 85%, recovering failed deliveries without reprocessing successful events by partitioned delivery-level state in Cosmos DB, optimizing secondary indexes for cross-partition failure lookup, and identifying eligible notifications using delivery status and failure metadata.',
        'Established a resilience layer across 4 distributed services, improving fault detection coverage by 65% and reducing manual validation by 80% through automated fault-injection and regression tests simulating dependency outages, transient errors, throttling, and recovery paths, using circuit breakers and bounded retries to isolate failures and prevent downstream cascading outages.',
        'Delivered ARN Capacity Assistant, reducing capacity investigations from 15 to 20 minutes to seconds by integrating MCP-based tool orchestration and Azure AI Search-backed RAG over Teams chats, Outlook emails, and Loop documents, combining structured capacity evaluations and resource utilization with historical decisions to generate context-aware infrastructure recommendations.',
        'Introduced an AI incident-investigation agent that automated root cause analysis and remediation planning for ARN services handling 100B+ publisher and 500B+ subscriber notifications/day using MCP-based diagnostic queries, correlating Azure diagnostic data and Kusto telemetry with RAG over historical ICM incidents, recurring failures, and previously documented mitigations.',
      ],
      createdAtUtc: SEEDED_AT,
    },
  ],
  educationEntries: makeEducation(NEWGRAD_ID, 'ng'),
  skillEntries: makeSweSkills(NEWGRAD_ID, 'ng', 1),
  projectEntries: [
    ...makeCoreProjects(NEWGRAD_ID, 'ng'),
    {
      projectEntryId: 'prj_ng_catalogiq',
      candidateProfileId: NEWGRAD_ID,
      projectName: 'CatalogIQ',
      projectDescription:
        'A high-performance search and data platform using Elasticsearch and PostgreSQL, implementing inverted indexing, fuzzy matching, relevance ranking, composite indexes, and connection pooling, with P99 query latency and transaction throughput.',
      technologiesUsed: ['Elasticsearch', 'PostgreSQL', 'Java', 'SQL'],
      projectUrl: null,
      repositoryUrl: 'https://github.com/IMSUMEET',
      startDateMonthYear: '2024-01',
      endDateMonthYear: '2024-04',
      isCurrent: false,
      createdAtUtc: SEEDED_AT,
    },
    {
      projectEntryId: 'prj_ng_gatewaykit',
      candidateProfileId: NEWGRAD_ID,
      projectName: 'GatewayKit',
      projectDescription:
        'A centralized identity and API security platform using Spring Security, OAuth 2.0, OpenID Connect, JWT, and Redis, implementing RBAC, token rotation, rate limiting, and cross service authentication to enforce security policies across microservices.',
      technologiesUsed: ['Spring Security', 'OAuth 2.0', 'OpenID Connect', 'JWT', 'Redis', 'Java'],
      projectUrl: null,
      repositoryUrl: 'https://github.com/IMSUMEET',
      startDateMonthYear: '2023-09',
      endDateMonthYear: '2023-12',
      isCurrent: false,
      createdAtUtc: SEEDED_AT,
    },
    {
      projectEntryId: 'prj_ng_devlaunch',
      candidateProfileId: NEWGRAD_ID,
      projectName: 'DevLaunch',
      projectDescription:
        'A self-service developer platform using AWS CDK, ECS, API Gateway, IAM, Docker, and GitHub Actions, automating infrastructure provisioning, deployments, service onboarding, workload-aware autoscaling, and cloud resource optimization.',
      technologiesUsed: ['AWS CDK', 'ECS', 'API Gateway', 'IAM', 'Docker', 'GitHub Actions'],
      projectUrl: null,
      repositoryUrl: 'https://github.com/IMSUMEET',
      startDateMonthYear: '2023-05',
      endDateMonthYear: '2023-08',
      isCurrent: false,
      createdAtUtc: SEEDED_AT,
    },
  ],
  certificationEntries: [],
  resumeFiles: [
    {
      resumeFileId: 'rsf_sumeet_newgrad',
      candidateProfileId: NEWGRAD_ID,
      label: 'NewGrad Resume (Resume.pdf)',
      filePath: 'data/resumes/NewGrad Resume/Resume.pdf',
      isDefault: true,
      createdAtUtc: SEEDED_AT,
    },
  ],
};

// ── 4. NDE (Personal use only — excluded from auto-matching) ──────────────────

const NDE_BUNDLE: SeededProfileBundle = {
  profile: {
    ...BASE_CONTACT,
    candidateProfileId: NDE_ID,
    profileLabel: 'Network (NDE)',
    profileTrack: 'NDE',
    autoApplyEnabled: false,
    isPrimary: false,
    yearsOfExperience: 3,
    professionalSummary:
      'Software Engineer with an M.S. in Computer Science and experience in cloud and enterprise networking. Skilled in BGP, OSPF, TCP/IP, routing, switching, network security, Python, and Ansible, with a focus on network automation and reliability.',
    targetJobTitles: [
      'Network Development Engineer',
      'Network Engineer',
      'Cloud Network Engineer',
      'Network Automation Engineer',
      'Software Engineer - Network',
    ],
  },
  workExperiences: [
    {
      workExperienceEntryId: 'wex_nde_microsoft',
      candidateProfileId: NDE_ID,
      companyName: 'Syrencloud Inc - Microsoft',
      jobTitle: 'Software Engineer - Network',
      workExperienceType: WorkExperienceType.Contract,
      startDateMonthYear: '2025-10',
      endDateMonthYear: null,
      isCurrent: true,
      locationCity: 'Redmond',
      locationCountryCode: 'US',
      isRemote: false,
      responsibilitiesAndAchievements: [
        'Engineered Azure VNet and subnet security automation for ARN, reducing noncompliant network configurations by 85% across 40+ VNets by evaluating CIDR allocations, NSG rules, and default outbound access, detecting configuration drift, and performing pre- and post-change connectivity checks to validate remediation without disrupting required dependencies during deployments.',
        'Implemented Azure Private DNS resource-change notification integration across ARN and Azure Resource Graph, achieving 99.9% notification coverage across 12 regions by configuring receiver DNS settings, validating publisher authorization and subscriber filters, and reconciling resource-change events to detect missed notifications and delivery discrepancies during regional rollouts.',
        'Engineered a flow-state validation component for Project Banksy, improving regression coverage by 65% across 30+ scenarios by benchmarking concurrent TCP/UDP connection handling, NAT translations, flow expiration, and packet-processing correctness under load, detecting connection-state inconsistencies during traffic bursts, backend failures, and recovery scenarios at scale.',
        'Implemented switch configuration and recovery validation for SONiC infrastructure, reducing manual validation effort by 70% by automating interface health, administrative and operational state checks, configuration consistency, and post-reboot connectivity tests across heterogeneous network hardware, detecting regressions in configuration handling and switch recovery paths.',
        'Engineered a control-plane reconciliation component for Azure Virtual Network Manager, reducing configuration inconsistencies by 75% across 100+ VNets by translating desired connectivity and security policies into idempotent deployment actions, detecting drift between desired and observed states, and implementing bounded retries and deployment-status reporting for each rollout.',
        'Developed network diagnostics integrating Network Watcher and VNet Verifier, reducing investigation time from 25 minutes to 3 minutes by correlating effective route tables, NSG rules, TCP/UDP reachability, and network-path telemetry to distinguish routing and firewall misconfigurations from runtime failures, identifying blocked traffic and unreachable endpoints across Azure VNets.',
        'Built network hardware qualification automation for Project Alloy, reducing qualification cycles from 3 weeks to 5 days by orchestrating connectivity, packet-loss, and throughput tests, implementing failure classification and targeted test reruns, and enforcing deployment readiness gates to identify hardware-specific network regressions across multiple switching platforms.',
        'Developed ExpressRoute connectivity monitoring, reducing failover validation time by 80% across 20+ scenarios by correlating BGP peering status, advertised and learned routes, circuit utilization, packet loss, and round-trip latency to detect routing failures, verify redundant private connectivity paths, and measure route restoration across redundant BGP peers during failover.',
      ],
      createdAtUtc: SEEDED_AT,
    },
    {
      workExperienceEntryId: 'wex_nde_dawgzonline',
      candidateProfileId: NDE_ID,
      companyName: 'Dawgzonline',
      jobTitle: 'Network Engineer - Freelance',
      workExperienceType: WorkExperienceType.Freelance,
      startDateMonthYear: '2021-10',
      endDateMonthYear: '2022-12',
      isCurrent: false,
      locationCity: 'Mumbai',
      locationCountryCode: 'IN',
      isRemote: true,
      responsibilitiesAndAchievements: [
        'Engineered multi-homed MPLS WAN connectivity, reducing routing convergence time by 75% by configuring BGP and OSPF across Cisco ASR and Juniper routers, implementing EIGRP within Cisco routing domains, and applying route maps and prefix filtering to optimize route selection and validate redundant connectivity across 15+ locations.',
        'Designed resilient Layer 2/Layer 3 network infrastructure, improving availability to 99.95% by configuring VLANs, HSRP, EtherChannel, DHCP, and ACLs on Cisco Catalyst 3K switches, integrating Cisco NX-OS EVPN-VXLAN fabrics with Cisco Meraki branch networks, and validating gateway redundancy, segmentation, and link aggregation across 20+ network segments.',
        'Strengthened enterprise network security, reducing unauthorized-access incidents by 80% by implementing redundant IPSec VPN tunnels, RADIUS-based AAA integrated with Active Directory for network-device and remote-access authentication, applying least-privilege ACLs, and automating security policy configuration across Linux-based network gateways and routers.',
        'Automated network management using Ansible, cutting manual interventions by 70% and P95 latency by 40% by monitoring SNMP telemetry through SolarWinds and Nagios, using Wireshark and tcpdump to troubleshoot TCP/IP traffic, packet loss, and retransmissions, and implementing QoS policies, traffic shaping, and bandwidth management during peak application traffic.',
      ],
      createdAtUtc: SEEDED_AT,
    },
  ],
  educationEntries: makeEducation(NDE_ID, 'nde'),
  skillEntries: makeNdeSkills(NDE_ID),
  projectEntries: [
    {
      projectEntryId: 'prj_nde_proxiguard',
      candidateProfileId: NDE_ID,
      projectName: 'ProxiGuard',
      projectDescription:
        "UWB-based privacy mitigation system using Qorvo DWM3001CDK beacons, Two-Way Ranging, and Apple's Nearby Interaction API for real-time spatial tracking, proximity-based IoT sensor discovery, and context-aware privacy controls.",
      technologiesUsed: ['UWB', 'Qorvo DWM3001CDK', 'Swift', 'Nearby Interaction API', 'IoT'],
      projectUrl: null,
      repositoryUrl: 'https://github.com/IMSUMEET',
      startDateMonthYear: '2024-09',
      endDateMonthYear: '2025-05',
      isCurrent: false,
      createdAtUtc: SEEDED_AT,
    },
    {
      projectEntryId: 'prj_nde_compiler',
      candidateProfileId: NDE_ID,
      projectName: 'Compiler and Virtual Machine',
      projectDescription: 'Built a custom programming language, parser, and runtime using Python and Prolog.',
      technologiesUsed: ['Python', 'Prolog', 'Compilers'],
      projectUrl: null,
      repositoryUrl: 'https://github.com/IMSUMEET',
      startDateMonthYear: '2024-01',
      endDateMonthYear: '2024-05',
      isCurrent: false,
      createdAtUtc: SEEDED_AT,
    },
  ],
  certificationEntries: [],
  resumeFiles: [
    {
      resumeFileId: 'rsf_sumeet_nde',
      candidateProfileId: NDE_ID,
      label: 'Network (NDE) Resume (Resume.pdf)',
      filePath: 'data/resumes/NDE Resume/Resume.pdf',
      isDefault: true,
      createdAtUtc: SEEDED_AT,
    },
  ],
};

export const SEEDED_PROFILE_BUNDLES: SeededProfileBundle[] = [
  SDE_BUNDLE,
  AI_BUNDLE,
  NEWGRAD_BUNDLE,
  NDE_BUNDLE,
];

// Backward-compatible primary exports (point to SDE main profile)
export const SEEDED_CANDIDATE_PROFILE: CandidateProfile = SDE_BUNDLE.profile;
export const SEEDED_WORK_EXPERIENCES: WorkExperienceEntry[] = SDE_BUNDLE.workExperiences;
export const SEEDED_EDUCATION_ENTRIES: EducationEntry[] = SDE_BUNDLE.educationEntries;
export const SEEDED_SKILL_ENTRIES: SkillEntry[] = SDE_BUNDLE.skillEntries;
export const SEEDED_PROJECT_ENTRIES: ProjectEntry[] = SDE_BUNDLE.projectEntries;
export const SEEDED_CERTIFICATION_ENTRIES: CertificationEntry[] = SDE_BUNDLE.certificationEntries;
export const SEEDED_RESUME_FILES: ResumeFile[] = SDE_BUNDLE.resumeFiles;
