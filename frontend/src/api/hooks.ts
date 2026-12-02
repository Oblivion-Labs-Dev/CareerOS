import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  ApplicationTrackerEntry,
  AutopilotStatus,
  CandidateProfile,
  Certification,
  CompassMatchesResult,
  DeferredJob,
  Education,
  JobBoard,
  JobListing,
  LevelsFyiPayResult,
  MaskedAppSettings,
  OutreachDraft,
  OutreachRunSummary,
  OutreachSettings,
  OutreachStatus,
  ParsedResumeDraft,
  PilotRun,
  Project,
  Prospect,
  QuestionGroup,
  RecallAnswer,
  ResumeAtsMatchResult,
  ResumeFile,
  Skill,
  StageTransition,
  SubmissionReceipt,
  UpdateAppSettingsInput,
  VigilQueueItem,
  VigilSettings,
  WorkExperience,
  Accomplishment,
  CoverLetterRecord,
  InterviewPrepItem,
  MarketTargetRecord,
  ReferralRecord,
  ResumeTailorResult,
  SystemDiagnosticsSnapshot,
  TargetCompanyRecord,
} from '../types';
import { api } from './client';

// ── Persona ───────────────────────────────────────────────────────────────────

export const useProfiles = () =>
  useQuery({ queryKey: ['profiles'], queryFn: () => api.get<CandidateProfile[]>('/persona/profiles') });

export const useProfile = (id: string) =>
  useQuery({
    queryKey: ['profile', id],
    queryFn: () => api.get<CandidateProfile>(`/persona/profiles/${id}`),
    enabled: !!id,
  });

export const useCreateProfile = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: Partial<CandidateProfile>) => api.post<CandidateProfile>('/persona/profiles', data),
    onSuccess: (newProfile) => {
      qc.setQueryData<CandidateProfile[]>(['profiles'], (old) => [...(old ?? []), newProfile]);
    },
  });
};

export const useUpdateProfile = (id: string) => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: Partial<CandidateProfile>) => api.patch<CandidateProfile>(`/persona/profiles/${id}`, data),
    onSuccess: (updated) => {
      qc.setQueryData<CandidateProfile[]>(['profiles'], (old) =>
        (old ?? []).map((p) => (p.candidateProfileId === updated.candidateProfileId ? updated : p)),
      );
      qc.setQueryData(['profile', id], updated);
    },
  });
};

export const useWorkExperience = (profileId: string) =>
  useQuery({ queryKey: ['workexp', profileId], queryFn: () => api.get<WorkExperience[]>(`/persona/profiles/${profileId}/work-experience`), enabled: !!profileId });

export const useCreateWorkExperience = (profileId: string) => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: Partial<WorkExperience>) => api.post<WorkExperience>(`/persona/profiles/${profileId}/work-experience`, data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['workexp', profileId] }),
  });
};

export const useDeleteWorkExperience = (profileId: string) => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.delete(`/persona/profiles/${profileId}/work-experience/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['workexp', profileId] }),
  });
};

export const useEducation = (profileId: string) =>
  useQuery({ queryKey: ['education', profileId], queryFn: () => api.get<Education[]>(`/persona/profiles/${profileId}/education`), enabled: !!profileId });

export const useCreateEducation = (profileId: string) => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: Partial<Education>) => api.post<Education>(`/persona/profiles/${profileId}/education`, data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['education', profileId] }),
  });
};

export const useDeleteEducation = (profileId: string) => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.delete(`/persona/profiles/${profileId}/education/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['education', profileId] }),
  });
};

export const useSkills = (profileId: string) =>
  useQuery({ queryKey: ['skills', profileId], queryFn: () => api.get<Skill[]>(`/persona/profiles/${profileId}/skills`), enabled: !!profileId });

export const useCreateSkill = (profileId: string) => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: Partial<Skill>) => api.post<Skill>(`/persona/profiles/${profileId}/skills`, data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['skills', profileId] }),
  });
};

export const useDeleteSkill = (profileId: string) => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.delete(`/persona/profiles/${profileId}/skills/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['skills', profileId] }),
  });
};

export const useProjects = (profileId: string) =>
  useQuery({ queryKey: ['projects', profileId], queryFn: () => api.get<Project[]>(`/persona/profiles/${profileId}/projects`), enabled: !!profileId });

export const useCreateProject = (profileId: string) => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: Partial<Project>) => api.post<Project>(`/persona/profiles/${profileId}/projects`, data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['projects', profileId] }),
  });
};

export const useDeleteProject = (profileId: string) => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.delete(`/persona/profiles/${profileId}/projects/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['projects', profileId] }),
  });
};

export const useCertifications = (profileId: string) =>
  useQuery({ queryKey: ['certs', profileId], queryFn: () => api.get<Certification[]>(`/persona/profiles/${profileId}/certifications`), enabled: !!profileId });

export const useCreateCertification = (profileId: string) => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: Partial<Certification>) => api.post<Certification>(`/persona/profiles/${profileId}/certifications`, data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['certs', profileId] }),
  });
};

export const useDeleteCertification = (profileId: string) => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.delete(`/persona/profiles/${profileId}/certifications/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['certs', profileId] }),
  });
};

// ── Scout ─────────────────────────────────────────────────────────────────────

export const useBoards = () =>
  useQuery({ queryKey: ['boards'], queryFn: () => api.get<JobBoard[]>('/scout/boards') });

export const useCreateBoard = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: Partial<JobBoard>) => api.post<JobBoard>('/scout/boards', data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['boards'] }),
  });
};

export const useRefreshBoard = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (boardId: string) => api.post(`/scout/boards/${boardId}/refresh`),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['boards'] }); qc.invalidateQueries({ queryKey: ['jobs'] }); },
  });
};

export interface RefreshAllBoardsResult {
  boardsProcessed: number;
  boardsFailed: number;
  totalDiscovered: number;
  totalUpdated: number;
  totalClosed: number;
  durationMs: number;
}

export const useRefreshAllBoards = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.post<RefreshAllBoardsResult>('/scout/boards/refresh-all'),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['boards'] });
      qc.invalidateQueries({ queryKey: ['jobs'] });
      qc.invalidateQueries({ queryKey: ['matches'] });
    },
  });
};

export const useClearScout = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.delete('/scout/jobs/clear'),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['jobs'] });
      qc.invalidateQueries({ queryKey: ['matches'] });
    },
  });
};

export const useDeleteListing = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (jobListingId: string) => api.delete(`/scout/jobs/${jobListingId}`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['jobs'] });
      qc.invalidateQueries({ queryKey: ['matches'] });
    },
  });
};

export const useJobs = (boardSlug?: string) =>
  useQuery({
    queryKey: ['jobs', boardSlug],
    queryFn: () => api.get<JobListing[]>(boardSlug ? `/scout/jobs?boardSlug=${boardSlug}` : '/scout/jobs'),
  });

export const useJob = (id: string) =>
  useQuery({ queryKey: ['job', id], queryFn: () => api.get<JobListing>(`/scout/jobs/${id}`), enabled: !!id });

// ── Compass ───────────────────────────────────────────────────────────────────

export const useMatches = (profileId: string) =>
  useQuery({
    queryKey: ['matches', profileId],
    queryFn: () => api.get<CompassMatchesResult>(`/compass/matches?candidateProfileId=${profileId}`),
    enabled: !!profileId,
    refetchInterval: 30_000,
    refetchIntervalInBackground: true,
  });

// ── Ledger ────────────────────────────────────────────────────────────────────

export const useLedgerEntries = (profileId?: string) =>
  useQuery({
    queryKey: ['ledger', profileId],
    queryFn: () => api.get<ApplicationTrackerEntry[]>(profileId ? `/ledger/entries?candidateProfileId=${profileId}` : '/ledger/entries'),
    refetchInterval: 8000,
    refetchIntervalInBackground: true,
  });

export const useUpdateStage = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, stage }: { id: string; stage: string }) =>
      api.patch(`/ledger/entries/${id}/stage`, { newLifecycleStage: stage }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['ledger'] }),
  });
};

export const useClearLedger = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.delete('/ledger/entries/clear'),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['ledger'] }),
  });
};

export const useDeleteLedgerEntry = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.delete(`/ledger/entries/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['ledger'] }),
  });
};

export interface CreateManualApplicationPayload {
  candidateProfileId: string;
  companyName: string;
  jobTitle: string;
  applyUrl?: string;
  sourcePlatform?: string;
  locationText?: string;
  notes?: string;
  initialStage?: string;
  appliedAtUtc?: string;
}

export const useCreateManualApplication = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: CreateManualApplicationPayload) =>
      api.post<ApplicationTrackerEntry>('/ledger/entries', {
        ...data,
        applicationOrigin: 'MANUAL',
        pilotRunId: null,
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['ledger'] }),
  });
};

export interface EmailSyncResult {
  syncedAtUtc: string;
  scannedEmails: number;
  newManualLogged: number;
  autoConfirmed: number;
  downgradedUnconfirmed?: number;
  stagesUpdated: number;
  skippedDuplicates: number;
  error: string | null;
}

export interface EmailSyncStatus {
  configured: boolean;
  syncing: boolean;
  autoSyncIntervalMinutes: number;
  lastSyncedAtUtc: string | null;
  lastResult: EmailSyncResult | null;
  totalProcessedEmails: number;
}

export const useEmailSyncStatus = () =>
  useQuery({
    queryKey: ['email-sync-status'],
    queryFn: () => api.get<EmailSyncStatus>('/ledger/email-sync/status'),
    refetchInterval: 30_000,
  });

export const useRunEmailSync = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body?: { candidateProfileId?: string; lookbackDays?: number }) =>
      api.post<EmailSyncResult>('/ledger/email-sync/run', body ?? {}),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['email-sync-status'] });
      qc.invalidateQueries({ queryKey: ['ledger'] });
    },
  });
};

// ── Vigil ─────────────────────────────────────────────────────────────────────

export const useVigilSettings = () =>
  useQuery({ queryKey: ['vigil-settings'], queryFn: () => api.get<VigilSettings>('/vigil/settings') });

export const useUpdateVigilSettings = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: Partial<VigilSettings>) => api.patch<VigilSettings>('/vigil/settings', data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['vigil-settings'] }),
  });
};

export const useVigilQueue = () =>
  useQuery({ queryKey: ['vigil-queue'], queryFn: () => api.get<VigilQueueItem[]>('/vigil/queue'), refetchInterval: 3000, refetchIntervalInBackground: true });

export const useEnqueueJob = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: { candidateProfileId: string; jobListingId: string; companyName: string; jobTitle: string; applyUrl: string; fitScore?: number }) =>
      api.post<VigilQueueItem>('/vigil/queue/enqueue', data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['vigil-queue'] }),
  });
};

export const useClearQueue = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.post('/vigil/queue/clear'),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['vigil-queue'] }),
  });
};

export const useRequeueItem = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.post(`/vigil/queue/${id}/requeue`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['vigil-queue'] }),
  });
};

export const useDeleteQueueItem = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.delete(`/vigil/queue/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['vigil-queue'] }),
  });
};

// ── Pilot / Autopilot ─────────────────────────────────────────────────────────

export const useAutopilotStatus = () =>
  useQuery({ queryKey: ['autopilot'], queryFn: () => api.get<AutopilotStatus>('/pilot/autopilot/status'), refetchInterval: 2000, refetchIntervalInBackground: true });

export const useStartAutopilot = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: { candidateProfileId: string; batchSize?: number }) =>
      api.post<AutopilotStatus>('/pilot/autopilot/start', data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['autopilot'] }),
  });
};

export const useLaunchAutopilot = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: { candidateProfileId: string; batchSize?: number }) =>
      api.post<AutopilotStatus>('/pilot/autopilot/launch', data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['autopilot'] });
      qc.invalidateQueries({ queryKey: ['vigil-queue'] });
      qc.invalidateQueries({ queryKey: ['matches'] });
    },
  });
};

export const useTriggerDailyCampaign = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (
      data: { enabled?: boolean; dailyGoal?: number; triggerNow?: boolean } = {
        enabled: true,
        dailyGoal: 0,
        triggerNow: true,
      },
    ) => api.patch<AutopilotStatus['dailyCampaign']>('/pilot/autopilot/daily-campaign', data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['autopilot'] });
      qc.invalidateQueries({ queryKey: ['vigil-queue'] });
      qc.invalidateQueries({ queryKey: ['matches'] });
      qc.invalidateQueries({ queryKey: ['boards'] });
      qc.invalidateQueries({ queryKey: ['ledger'] });
    },
  });
};

export const usePauseAutopilot = () => {
  const qc = useQueryClient();
  return useMutation({ mutationFn: () => api.post('/pilot/autopilot/pause'), onSuccess: () => qc.invalidateQueries({ queryKey: ['autopilot'] }) });
};

export const useResumeAutopilot = () => {
  const qc = useQueryClient();
  return useMutation({ mutationFn: () => api.post('/pilot/autopilot/resume'), onSuccess: () => qc.invalidateQueries({ queryKey: ['autopilot'] }) });
};

export const useStopAutopilot = () => {
  const qc = useQueryClient();
  return useMutation({ mutationFn: () => api.post('/pilot/autopilot/stop'), onSuccess: () => qc.invalidateQueries({ queryKey: ['autopilot'] }) });
};

export const usePilotRuns = () =>
  useQuery({ queryKey: ['runs'], queryFn: () => api.get<PilotRun[]>('/pilot/runs') });

export const usePilotRun = (pilotRunId: string | null) =>
  useQuery({
    queryKey: ['run', pilotRunId],
    queryFn: () => api.get<PilotRun>(`/pilot/runs/${pilotRunId}`),
    enabled: !!pilotRunId,
    staleTime: 5 * 60 * 1000,
  });

export const usePendingQuestions = (profileId: string) =>
  useQuery({
    queryKey: ['pending-questions', profileId],
    queryFn: () => api.get<QuestionGroup[]>(`/pilot/questions/pending?candidateProfileId=${profileId}`),
    enabled: !!profileId,
    refetchInterval: 10_000,
  });

export const useAnswerQuestionGroup = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: { candidateProfileId: string; questionLabel: string; answerText: string; jobListingIds: string[] }) =>
      api.post<{ saved: boolean; requeued: number }>('/pilot/questions/answer', data),
    onSuccess: (_res, vars) => {
      const answeredLower = vars.questionLabel.toLowerCase().trim();
      qc.setQueriesData<QuestionGroup[]>({ queryKey: ['pending-questions'] }, (old) =>
        old
          ? old.filter((g) => {
              const qLower = g.question.toLowerCase().trim();
              return qLower !== answeredLower && !qLower.includes(answeredLower) && !answeredLower.includes(qLower);
            })
          : old,
      );
      qc.invalidateQueries({ queryKey: ['pending-questions'] });
      qc.invalidateQueries({ queryKey: ['recall'] });
      qc.invalidateQueries({ queryKey: ['vigil-queue'] });
      qc.invalidateQueries({ queryKey: ['ledger'] });
    },
  });
};

// ── Recall ────────────────────────────────────────────────────────────────────

export const useRecallAnswers = () =>
  useQuery({ queryKey: ['recall'], queryFn: () => api.get<RecallAnswer[]>('/recall/answers') });

export const useCreateRecallAnswer = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: Partial<RecallAnswer>) => api.post<RecallAnswer>('/recall/answers', data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['recall'] }),
  });
};

export const useUpdateRecallAnswer = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({
      id,
      data,
    }: {
      id: string;
      data: { questionLabel: string; answerText: string; companyName?: string | null };
    }) => {
      try {
        return await api.patch<RecallAnswer>(`/recall/answers/${id}`, data);
      } catch (err) {
        const msg = err instanceof Error ? err.message : '';
        // Fallback if backend process hasn't restarted to load PATCH route yet
        if (msg.startsWith('404')) {
          const created = await api.post<RecallAnswer>('/recall/answers', {
            questionLabel: data.questionLabel,
            answerText: data.answerText,
            companyName: data.companyName ?? null,
          });
          await api.delete(`/recall/answers/${id}`).catch(() => {});
          return created;
        }
        throw err;
      }
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['recall'] }),
  });
};

export const useDeleteRecallAnswer = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.delete(`/recall/answers/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['recall'] }),
  });
};

// ── Deferred jobs ─────────────────────────────────────────────────────────────

export const useDeferredJobs = () =>
  useQuery({ queryKey: ['deferred'], queryFn: () => api.get<DeferredJob[]>('/deferred/jobs'), refetchInterval: 30_000 });

export const useClearDeferred = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.delete('/deferred/jobs'),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['deferred'] }),
  });
};

export const useDeleteDeferredJob = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (deferredJobId: string) => api.delete(`/deferred/jobs/${deferredJobId}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['deferred'] }),
  });
};

// ── Outreach ──────────────────────────────────────────────────────────────────

export const useOutreachStatus = () =>
  useQuery({
    queryKey: ['outreach-status'],
    queryFn: () => api.get<OutreachStatus>('/outreach/status'),
    refetchInterval: 10_000,
  });

export const useUpdateOutreachSettings = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: Partial<OutreachSettings>) => api.patch<OutreachSettings>('/outreach/settings', data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['outreach-status'] }),
  });
};

export const useOutreachProspects = () =>
  useQuery({
    queryKey: ['outreach-prospects'],
    queryFn: () => api.get<Prospect[]>('/outreach/prospects'),
  });

export const useOutreachDrafts = () =>
  useQuery({
    queryKey: ['outreach-drafts'],
    queryFn: () => api.get<OutreachDraft[]>('/outreach/drafts'),
  });

export const useDiscoverProspects = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.post<{ discoveredCount: number; totalNewProspects: number }>('/outreach/prospects/discover'),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['outreach-prospects'] });
      qc.invalidateQueries({ queryKey: ['outreach-status'] });
    },
  });
};

export const useRunOutreachBatch = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data?: { count?: number; safeReviewMode?: boolean; sendDigest?: boolean }) =>
      api.post<OutreachRunSummary>('/outreach/run', data ?? {}),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['outreach-drafts'] });
      qc.invalidateQueries({ queryKey: ['outreach-prospects'] });
      qc.invalidateQueries({ queryKey: ['outreach-status'] });
    },
  });
};

export const useImportProspects = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: {
      csv?: string;
      prospects?: Array<{
        name: string;
        email: string;
        title?: string;
        companyName: string;
        roleHiringFor?: string;
        locationText?: string;
        contextSnippet?: string;
      }>;
    }) => api.post<{ importedCount: number }>('/outreach/prospects/import', data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['outreach-prospects'] });
      qc.invalidateQueries({ queryKey: ['outreach-status'] });
    },
  });
};

export const usePromoteDraftToLive = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (draftId: string) => api.post<OutreachDraft>(`/outreach/drafts/${draftId}/promote`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['outreach-drafts'] });
      qc.invalidateQueries({ queryKey: ['outreach-status'] });
    },
  });
};

// ── Resumes & ATS Match ───────────────────────────────────────────────────────

export const useResumeFiles = (profileId: string) =>
  useQuery({
    queryKey: ['resumes', profileId],
    queryFn: () => api.get<ResumeFile[]>(`/persona/profiles/${profileId}/resume-files`),
    enabled: !!profileId,
  });

export const useParseResume = () =>
  useMutation({
    mutationFn: (file: File) => {
      const fd = new FormData();
      fd.append('file', file);
      return api.upload<ParsedResumeDraft>('/persona/resumes/parse', fd);
    },
  });

export const useUploadResume = (profileId: string) => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { file: File; label?: string; tags?: string[]; isDefault?: boolean }) => {
      const fd = new FormData();
      fd.append('file', input.file);
      if (input.label) fd.append('label', input.label);
      if (input.tags?.length) fd.append('tags', input.tags.join(','));
      if (input.isDefault !== undefined) fd.append('isDefault', String(input.isDefault));
      return api.upload<ResumeFile>(`/persona/profiles/${profileId}/resume-files/upload`, fd);
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['resumes', profileId] }),
  });
};

export const useSetDefaultResume = (profileId: string) => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (resumeFileId: string) =>
      api.patch<ResumeFile>(`/persona/profiles/${profileId}/resume-files/${resumeFileId}/default`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['resumes', profileId] }),
  });
};

export const useDeleteResumeFile = (profileId: string) => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (resumeFileId: string) =>
      api.delete(`/persona/profiles/${profileId}/resume-files/${resumeFileId}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['resumes', profileId] }),
  });
};

export const useResumeAtsMatch = (profileId: string) =>
  useMutation({
    mutationFn: (input: { jobTitle: string; descriptionText: string; resumeFileId?: string }) =>
      api.post<ResumeAtsMatchResult>(`/persona/profiles/${profileId}/resume-match`, input),
  });

// ── Levels.fyi Pay & Job Details ──────────────────────────────────────────────

export const useJobDetail = (jobListingId: string | null) =>
  useQuery({
    queryKey: ['job-detail', jobListingId],
    queryFn: () => api.get<JobListing>(`/scout/jobs/${jobListingId}`),
    enabled: !!jobListingId,
  });

export const useJobPay = (jobListingId: string | null) =>
  useQuery({
    queryKey: ['job-pay', jobListingId],
    queryFn: () => api.get<LevelsFyiPayResult>(`/scout/jobs/${jobListingId}/pay`),
    enabled: !!jobListingId,
    retry: false,
  });

// ── Submission Receipts, Transitions & Assisted Fill ──────────────────────────

export const useLedgerReceipt = (entryId: string | null) =>
  useQuery({
    queryKey: ['ledger-receipt', entryId],
    queryFn: () => api.get<SubmissionReceipt>(`/ledger/entries/${entryId}/receipt`),
    enabled: !!entryId,
    retry: false,
  });

export const useLedgerTransitions = (entryId: string | null) =>
  useQuery({
    queryKey: ['ledger-transitions', entryId],
    queryFn: () => api.get<StageTransition[]>(`/ledger/entries/${entryId}/transitions`),
    enabled: !!entryId,
  });

export const useStartAssistedFill = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { candidateProfileId: string; jobListingId: string }) =>
      api.post<PilotRun>('/pilot/runs/assisted-fill', input),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['pilot-runs'] });
      qc.invalidateQueries({ queryKey: ['ledger'] });
    },
  });
};

// ── Settings ──────────────────────────────────────────────────────────────────

export const useAppSettings = () =>
  useQuery({
    queryKey: ['app-settings'],
    queryFn: () => api.get<MaskedAppSettings>('/settings'),
  });

export const useUpdateAppSettings = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: UpdateAppSettingsInput) => api.patch<MaskedAppSettings>('/settings', input),
    onSuccess: (updated) => {
      qc.setQueryData(['app-settings'], updated);
      qc.invalidateQueries({ queryKey: ['outreach-status'] });
      qc.invalidateQueries({ queryKey: ['email-sync-status'] });
    },
  });
};

// ── Miscellaneous (Retained CareerOS & Lunova Features) ──────────────────────

export const useAccomplishments = (profileId?: string) =>
  useQuery({
    queryKey: ['misc-accomplishments', profileId],
    queryFn: () =>
      api.get<Accomplishment[]>(
        profileId ? `/misc/accomplishments?candidateProfileId=${profileId}` : '/misc/accomplishments',
      ),
  });

export const useCreateAccomplishment = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: Partial<Accomplishment>) => api.post<Accomplishment>('/misc/accomplishments', data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['misc-accomplishments'] }),
  });
};

export const useDeleteAccomplishment = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.delete(`/misc/accomplishments/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['misc-accomplishments'] }),
  });
};

export const useTailorResume = () =>
  useMutation({
    mutationFn: (input: { candidateProfileId?: string; jobTitle: string; descriptionText: string; resumeFileId?: string }) =>
      api.post<ResumeTailorResult>('/misc/resume-tailor', input),
  });

export const useCoverLetters = (profileId?: string) =>
  useQuery({
    queryKey: ['misc-cover-letters', profileId],
    queryFn: () =>
      api.get<CoverLetterRecord[]>(
        profileId ? `/misc/cover-letters?candidateProfileId=${profileId}` : '/misc/cover-letters',
      ),
  });

export const useGenerateCoverLetter = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { candidateProfileId?: string; companyName: string; jobTitle: string; jobDescription?: string }) =>
      api.post<CoverLetterRecord>('/misc/cover-letters/generate', input),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['misc-cover-letters'] }),
  });
};

export const useDeleteCoverLetter = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.delete(`/misc/cover-letters/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['misc-cover-letters'] }),
  });
};

export const useReferrals = (profileId?: string) =>
  useQuery({
    queryKey: ['misc-referrals', profileId],
    queryFn: () =>
      api.get<ReferralRecord[]>(
        profileId ? `/misc/referrals?candidateProfileId=${profileId}` : '/misc/referrals',
      ),
  });

export const useCreateReferral = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: Partial<ReferralRecord>) => api.post<ReferralRecord>('/misc/referrals', data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['misc-referrals'] }),
  });
};

export const useUpdateReferral = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...patch }: { id: string } & Partial<ReferralRecord>) =>
      api.patch<ReferralRecord>(`/misc/referrals/${id}`, patch),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['misc-referrals'] }),
  });
};

export const useDeleteReferral = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.delete(`/misc/referrals/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['misc-referrals'] }),
  });
};

export const useTargetCompanies = (profileId?: string) =>
  useQuery({
    queryKey: ['misc-target-companies', profileId],
    queryFn: () =>
      api.get<TargetCompanyRecord[]>(
        profileId ? `/misc/target-companies?candidateProfileId=${profileId}` : '/misc/target-companies',
      ),
  });

export const useCreateTargetCompany = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: Partial<TargetCompanyRecord>) => api.post<TargetCompanyRecord>('/misc/target-companies', data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['misc-target-companies'] }),
  });
};

export const useDeleteTargetCompany = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.delete(`/misc/target-companies/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['misc-target-companies'] }),
  });
};

export const useMarkets = (profileId?: string) =>
  useQuery({
    queryKey: ['misc-markets', profileId],
    queryFn: () =>
      api.get<MarketTargetRecord[]>(
        profileId ? `/misc/markets?candidateProfileId=${profileId}` : '/misc/markets',
      ),
  });

export const useCreateMarket = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: Partial<MarketTargetRecord>) => api.post<MarketTargetRecord>('/misc/markets', data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['misc-markets'] }),
  });
};

export const useDeleteMarket = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.delete(`/misc/markets/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['misc-markets'] }),
  });
};

export const useInterviewPrep = (profileId?: string) =>
  useQuery({
    queryKey: ['misc-prep', profileId],
    queryFn: () =>
      api.get<InterviewPrepItem[]>(
        profileId ? `/misc/interview-prep?candidateProfileId=${profileId}` : '/misc/interview-prep',
      ),
  });

export const useCreatePrepItem = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: Partial<InterviewPrepItem>) => api.post<InterviewPrepItem>('/misc/interview-prep', data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['misc-prep'] }),
  });
};

export const useUpdatePrepItem = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...patch }: { id: string } & Partial<InterviewPrepItem>) =>
      api.patch<InterviewPrepItem>(`/misc/interview-prep/${id}`, patch),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['misc-prep'] }),
  });
};

export const useDeletePrepItem = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.delete(`/misc/interview-prep/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['misc-prep'] }),
  });
};

export const useSystemDiagnostics = () =>
  useQuery({
    queryKey: ['misc-diagnostics'],
    queryFn: () => api.get<SystemDiagnosticsSnapshot>('/misc/diagnostics'),
    refetchInterval: 15_000,
  });

export const useReleaseLease = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (claimKey: string) => api.delete(`/misc/diagnostics/leases/${encodeURIComponent(claimKey)}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['misc-diagnostics'] }),
  });
};
