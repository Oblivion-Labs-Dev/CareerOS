import { useState, useRef } from 'react';
import { Plus, Trash2, User, Briefcase, GraduationCap, Wrench, FolderOpen, Award, Library, Search, X, FileText, Star, Upload, Download } from 'lucide-react';
import { TopBar } from '../components/layout/Sidebar';
import { useTC } from '../lib/tc';
import {
  useCertifications, useCreateCertification, useCreateEducation, useCreateProfile, useCreateProject,
  useCreateSkill, useCreateWorkExperience, useDeleteCertification, useDeleteEducation, useDeleteProject,
  useDeleteSkill, useDeleteWorkExperience, useEducation, useProfiles, useProjects, useSkills,
  useUpdateProfile, useWorkExperience,
  useRecallAnswers, useCreateRecallAnswer, useDeleteRecallAnswer,
  useResumeFiles, useUploadResume, useSetDefaultResume, useDeleteResumeFile,
} from '../api/hooks';
import { EmptyState, LoadingSpinner } from '../components/layout/Sidebar';
import { Button } from '../components/ui/Button';
import { Card, CardHeader, CardTitle } from '../components/ui/Card';
import { Input } from '../components/ui/Input';
import { MultiSelect } from '../components/ui/MultiSelect';
import { JOB_TITLE_OPTIONS, LOCATION_OPTIONS, RESUME_TAG_OPTIONS, TECH_SKILL_OPTIONS } from '../lib/presets';
import { Modal } from '../components/ui/Modal';
import { Badge } from '../components/ui/Badge';
import { cn, formatDate, formatMonthYear, formatRelative } from '../lib/utils';
import type { CandidateProfile } from '../types';
import { RecallAnswerScope } from '../types';

// ── Profile page (routed) ─────────────────────────────────────────────────────

export function ProfilePage() {
  return (
    <div className="lg:ml-60 p-4 sm:p-6 xl:p-8">
      <TopBar title="Profile" subtitle="Your career profile and application vault" />
      <ProfilePanelContent />
    </div>
  );
}

type Tab = 'overview' | 'resumes' | 'experience' | 'education' | 'skills' | 'projects' | 'certs' | 'vault';

const tabs: { id: Tab; label: string; icon: React.ElementType }[] = [
  { id: 'overview', label: 'Overview', icon: User },
  { id: 'resumes', label: 'Resumes', icon: FileText },
  { id: 'experience', label: 'Experience', icon: Briefcase },
  { id: 'education', label: 'Education', icon: GraduationCap },
  { id: 'skills', label: 'Skills', icon: Wrench },
  { id: 'projects', label: 'Projects', icon: FolderOpen },
  { id: 'certs', label: 'Certifications', icon: Award },
  { id: 'vault', label: 'Answer Vault', icon: Library },
];

export function ProfilePanelContent() {
  const [tab, setTab] = useState<Tab>('overview');
  const [showCreate, setShowCreate] = useState(false);
  const { data: profiles, isLoading } = useProfiles();
  const tc = useTC();
  const profile = profiles?.[0];

  if (isLoading) return <LoadingSpinner />;

  if (!profile) {
    return (
      <div>
        <div className="flex flex-col items-center justify-center py-16">
          <div className={cn('w-20 h-20 rounded-2xl flex items-center justify-center mb-6', tc.d ? 'glass' : 'bg-white border border-slate-100 shadow-sm')}>
            <User size={36} className={tc.t4} />
          </div>
          <h3 className={cn('text-lg font-semibold mb-2', tc.t2)}>No profile yet</h3>
          <p className={cn('text-sm mb-6 max-w-xs text-center', tc.t4)}>Create your profile to enable job matching, form auto-fill, and overnight autopilot.</p>
          <Button onClick={() => setShowCreate(true)}>
            <Plus size={14} /> Create Profile
          </Button>
        </div>
        <CreateProfileModal open={showCreate} onClose={() => setShowCreate(false)} />
      </div>
    );
  }

  return (
    <div>

      {/* Profile header card */}
      <Card className="mb-6" glow>
        <div className="flex flex-wrap items-start gap-5">
          <div className="w-16 h-16 rounded-2xl gradient-brand flex items-center justify-center flex-shrink-0 shadow-lg shadow-teal-500/25">
            <span className="text-xl font-bold text-white">{profile.firstName[0]}{profile.lastName[0]}</span>
          </div>
          <div className="flex-1">
            <h2 className={cn('text-lg font-bold', tc.t1)}>{profile.firstName} {profile.lastName}</h2>
            <p className={cn('text-sm mt-0.5', tc.t3)}>{profile.emailAddress}</p>
            <div className="flex flex-wrap gap-2 mt-3">
              {profile.targetJobTitles.slice(0, 4).map((t) => (
                <Badge key={t} variant="purple">{t}</Badge>
              ))}
              {profile.isOpenToRemote && <Badge variant="cyan">Remote OK</Badge>}
              <Badge variant="default">{profile.locationCity ?? profile.locationCountryCode}</Badge>
            </div>
          </div>
          <div className="text-right">
            <p className={cn('text-xs mb-1', tc.t4)}>Min salary</p>
            <p className={cn('text-lg font-bold', tc.t1)}>
              {profile.minimumAnnualSalaryUsd > 0 ? `$${(profile.minimumAnnualSalaryUsd / 1000).toFixed(0)}k` : 'Ask me'}
            </p>
          </div>
        </div>
      </Card>

      {/* Tabs */}
      <div className={cn('flex gap-1 mb-6 rounded-xl p-1 overflow-x-auto', tc.tabBar)}>
        {tabs.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            onClick={() => setTab(id)}
            className={cn(
              'flex items-center gap-2 px-3 sm:px-4 py-2 rounded-lg text-sm transition-all cursor-pointer whitespace-nowrap flex-shrink-0',
              tab === id ? tc.tabActive : tc.tabInactive,
            )}
          >
            <Icon size={14} className="flex-shrink-0" />
            <span className="hidden sm:inline">{label}</span>
            <span className="sm:hidden">{label.split(' ')[0]}</span>
          </button>
        ))}
      </div>

      {tab === 'overview' && <OverviewTab profile={profile} />}
      {tab === 'resumes' && <ResumesTab profileId={profile.candidateProfileId} />}
      {tab === 'experience' && <ExperienceTab profileId={profile.candidateProfileId} />}
      {tab === 'education' && <EducationTab profileId={profile.candidateProfileId} />}
      {tab === 'skills' && <SkillsTab profileId={profile.candidateProfileId} />}
      {tab === 'projects' && <ProjectsTab profileId={profile.candidateProfileId} />}
      {tab === 'certs' && <CertsTab profileId={profile.candidateProfileId} />}
      {tab === 'vault' && <VaultTab />}
    </div>
  );
}

// ── Overview Tab ──────────────────────────────────────────────────────────────

function OverviewTab({ profile }: { profile: CandidateProfile }) {
  const [editing, setEditing] = useState(false);
  const updateProfile = useUpdateProfile(profile.candidateProfileId);
  const tc = useTC();
  const [form, setForm] = useState({
    firstName: profile.firstName,
    lastName: profile.lastName,
    emailAddress: profile.emailAddress,
    phoneNumber: profile.phoneNumber ?? '',
    locationCity: profile.locationCity ?? '',
    locationStateOrRegion: profile.locationStateOrRegion ?? '',
    locationCountryCode: profile.locationCountryCode,
    linkedInProfileUrl: profile.linkedInProfileUrl ?? '',
    githubProfileUrl: profile.githubProfileUrl ?? '',
    personalWebsiteUrl: profile.personalWebsiteUrl ?? '',
    professionalSummary: profile.professionalSummary ?? '',
    minimumAnnualSalaryUsd: profile.minimumAnnualSalaryUsd > 0 ? String(profile.minimumAnnualSalaryUsd) : '',
    yearsOfExperience: profile.yearsOfExperience != null ? String(profile.yearsOfExperience) : '',
    targetJobTitles: profile.targetJobTitles,
    targetLocations: profile.targetLocations,
    isOpenToRemote: profile.isOpenToRemote,
    authorizedToWorkInUS: profile.workAuthorization?.authorizedToWorkInUS ?? null,
    requiresVisaSponsorship: profile.workAuthorization?.requiresVisaSponsorship ?? null,
    gender: profile.demographics?.gender ?? '',
    raceEthnicity: profile.demographics?.raceEthnicity ?? '',
  });

  const save = () => {
    updateProfile.mutate(
      {
        firstName: form.firstName.trim(),
        lastName: form.lastName.trim(),
        emailAddress: form.emailAddress.trim(),
        phoneNumber: form.phoneNumber.trim() || null,
        locationCity: form.locationCity.trim() || null,
        locationStateOrRegion: form.locationStateOrRegion.trim() || null,
        locationCountryCode: form.locationCountryCode.trim() || 'US',
        linkedInProfileUrl: form.linkedInProfileUrl.trim() || null,
        githubProfileUrl: form.githubProfileUrl.trim() || null,
        personalWebsiteUrl: form.personalWebsiteUrl.trim() || null,
        professionalSummary: form.professionalSummary.trim() || null,
        minimumAnnualSalaryUsd: Number(form.minimumAnnualSalaryUsd) || 0,
        yearsOfExperience: form.yearsOfExperience.trim() ? Number(form.yearsOfExperience) : null,
        targetJobTitles: form.targetJobTitles,
        targetLocations: form.targetLocations,
        isOpenToRemote: form.isOpenToRemote,
        workAuthorization: {
          ...profile.workAuthorization,
          authorizedToWorkInUS: form.authorizedToWorkInUS,
          requiresVisaSponsorship: form.requiresVisaSponsorship,
        },
        demographics: {
          ...profile.demographics,
          gender: form.gender.trim() || null,
          raceEthnicity: form.raceEthnicity.trim() || null,
        },
      },
      { onSuccess: () => setEditing(false) },
    );
  };

  const formatOptBool = (val: boolean | null | undefined) =>
    val === true ? 'Yes' : val === false ? 'No' : 'Not set';

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle>Personal Details</CardTitle>
          <Button variant="ghost" size="sm" onClick={() => setEditing(!editing)}>{editing ? 'Cancel' : 'Edit'}</Button>
        </CardHeader>
        {editing ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input label="First Name" value={form.firstName} onChange={(e) => setForm((p) => ({ ...p, firstName: e.target.value }))} />
            <Input label="Last Name" value={form.lastName} onChange={(e) => setForm((p) => ({ ...p, lastName: e.target.value }))} />
            <Input label="Email" value={form.emailAddress} onChange={(e) => setForm((p) => ({ ...p, emailAddress: e.target.value }))} />
            <Input label="Phone" value={form.phoneNumber} onChange={(e) => setForm((p) => ({ ...p, phoneNumber: e.target.value }))} />
            <Input label="City" value={form.locationCity} onChange={(e) => setForm((p) => ({ ...p, locationCity: e.target.value }))} />
            <Input label="State / Region" value={form.locationStateOrRegion} onChange={(e) => setForm((p) => ({ ...p, locationStateOrRegion: e.target.value }))} placeholder="CA, NY, WA..." />
            <Input label="Country Code" value={form.locationCountryCode} onChange={(e) => setForm((p) => ({ ...p, locationCountryCode: e.target.value }))} />
            <Input label="Years of Experience" type="number" value={form.yearsOfExperience} onChange={(e) => setForm((p) => ({ ...p, yearsOfExperience: e.target.value }))} />
            <Input label="LinkedIn" value={form.linkedInProfileUrl} onChange={(e) => setForm((p) => ({ ...p, linkedInProfileUrl: e.target.value }))} />
            <Input label="GitHub" value={form.githubProfileUrl} onChange={(e) => setForm((p) => ({ ...p, githubProfileUrl: e.target.value }))} />
            <Input label="Portfolio / Website" value={form.personalWebsiteUrl} onChange={(e) => setForm((p) => ({ ...p, personalWebsiteUrl: e.target.value }))} />
            <Input label="Min Salary (USD)" type="number" value={form.minimumAnnualSalaryUsd} onChange={(e) => setForm((p) => ({ ...p, minimumAnnualSalaryUsd: e.target.value }))} placeholder="Leave blank to ask per role" />
            <MultiSelect
              label="Target Job Titles"
              options={JOB_TITLE_OPTIONS}
              value={form.targetJobTitles}
              onChange={(next) => setForm((p) => ({ ...p, targetJobTitles: next }))}
              placeholder="Select target roles or add custom…"
            />
            <MultiSelect
              label="Target Locations"
              options={LOCATION_OPTIONS}
              value={form.targetLocations}
              onChange={(next) => setForm((p) => ({ ...p, targetLocations: next }))}
              placeholder="Select cities/remote or add custom…"
            />

            <div className="sm:col-span-2 grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
              <label className={cn('flex items-center gap-2 text-xs font-medium cursor-pointer', tc.t2)}>
                <input
                  type="checkbox"
                  checked={form.isOpenToRemote}
                  onChange={(e) => setForm((p) => ({ ...p, isOpenToRemote: e.target.checked }))}
                  className="rounded accent-teal-600"
                />
                Open to Remote Roles
              </label>

              <div>
                <p className={cn('text-[11px] font-medium mb-1', tc.t4)}>Authorized to work in US?</p>
                <div className="flex gap-1">
                  {([
                    { label: 'Yes', v: true },
                    { label: 'No', v: false },
                    { label: 'Unset', v: null },
                  ] as const).map((opt) => (
                    <button
                      key={String(opt.v)}
                      type="button"
                      onClick={() => setForm((p) => ({ ...p, authorizedToWorkInUS: opt.v }))}
                      className={cn(
                        'px-2.5 py-1 rounded-lg text-xs border cursor-pointer',
                        form.authorizedToWorkInUS === opt.v ? tc.tabActive : tc.filterInactive,
                      )}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <p className={cn('text-[11px] font-medium mb-1', tc.t4)}>Requires Visa Sponsorship?</p>
                <div className="flex gap-1">
                  {([
                    { label: 'No', v: false },
                    { label: 'Yes', v: true },
                    { label: 'Unset', v: null },
                  ] as const).map((opt) => (
                    <button
                      key={String(opt.v)}
                      type="button"
                      onClick={() => setForm((p) => ({ ...p, requiresVisaSponsorship: opt.v }))}
                      className={cn(
                        'px-2.5 py-1 rounded-lg text-xs border cursor-pointer',
                        form.requiresVisaSponsorship === opt.v ? tc.tabActive : tc.filterInactive,
                      )}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <Input
              label="Gender (optional, EEO auto-fill)"
              value={form.gender}
              onChange={(e) => setForm((p) => ({ ...p, gender: e.target.value }))}
              placeholder="Leave blank or enter preference / Decline to self-identify"
            />
            <Input
              label="Race / Ethnicity (optional, EEO auto-fill)"
              value={form.raceEthnicity}
              onChange={(e) => setForm((p) => ({ ...p, raceEthnicity: e.target.value }))}
              placeholder="Leave blank or enter preference / Decline to self-identify"
            />

            <div className="sm:col-span-2">
              <Input label="Professional Summary" value={form.professionalSummary} onChange={(e) => setForm((p) => ({ ...p, professionalSummary: e.target.value }))} />
            </div>
            <div className="sm:col-span-2 flex justify-end">
              <Button size="sm" loading={updateProfile.isPending} onClick={save}>Save Changes</Button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-3">
            {[
              ['Email', profile.emailAddress],
              ['Phone', profile.phoneNumber ?? '—'],
              ['Location', [profile.locationCity, profile.locationStateOrRegion, profile.locationCountryCode].filter(Boolean).join(', ') || '—'],
              ['Target Locations', profile.targetLocations.length ? profile.targetLocations.join(', ') : (profile.isOpenToRemote ? 'Remote' : '—')],
              ['Experience', profile.yearsOfExperience != null ? `${profile.yearsOfExperience} yrs` : '—'],
              ['Min Salary', profile.minimumAnnualSalaryUsd > 0 ? `$${profile.minimumAnnualSalaryUsd.toLocaleString()}` : 'Not set (will ask)'],
              ['LinkedIn', profile.linkedInProfileUrl ?? '—'],
              ['GitHub', profile.githubProfileUrl ?? '—'],
              ['Website', profile.personalWebsiteUrl ?? '—'],
              ['US Work Auth / Sponsorship', `${formatOptBool(profile.workAuthorization?.authorizedToWorkInUS)} / Sponsor: ${formatOptBool(profile.workAuthorization?.requiresVisaSponsorship)}`],
              ['EEO Gender', profile.demographics?.gender || 'Not set (auto-declines EEO)'],
              ['EEO Race / Ethnicity', profile.demographics?.raceEthnicity || 'Not set (auto-declines EEO)'],
            ].map(([k, v]) => (
              <div key={k}>
                <p className={cn('text-xs uppercase tracking-wider', tc.t4)}>{k}</p>
                <p className={cn('text-sm mt-0.5 truncate', tc.t2)}>{v}</p>
              </div>
            ))}
          </div>
        )}
      </Card>

      {profile.professionalSummary && (
        <Card>
          <CardTitle className="mb-3">Summary</CardTitle>
          <p className={cn('text-sm leading-relaxed', tc.t3)}>{profile.professionalSummary}</p>
        </Card>
      )}
    </div>
  );
}

// ── Resumes Tab ───────────────────────────────────────────────────────────────

function ResumesTab({ profileId }: { profileId: string }) {
  const { data: resumes = [], isLoading } = useResumeFiles(profileId);
  const uploadResume = useUploadResume(profileId);
  const setDefaultResume = useSetDefaultResume(profileId);
  const deleteResume = useDeleteResumeFile(profileId);
  const tc = useTC();

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [label, setLabel] = useState('');
  const [tags, setTags] = useState<string[]>([]);
  const [isDefault, setIsDefault] = useState(false);

  const handleUpload = () => {
    if (!selectedFile) return;
    uploadResume.mutate(
      {
        file: selectedFile,
        label: label.trim() || selectedFile.name.replace(/\.(pdf|docx?)$/i, ''),
        tags,
        isDefault: isDefault || resumes.length === 0,
      },
      {
        onSuccess: () => {
          setSelectedFile(null);
          setLabel('');
          setTags([]);
          setIsDefault(false);
          if (fileInputRef.current) fileInputRef.current.value = '';
        },
      },
    );
  };

  if (isLoading) return <LoadingSpinner />;

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle>Upload Resume (PDF or DOCX)</CardTitle>
        </CardHeader>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="sm:col-span-2">
            <input
              ref={fileInputRef}
              type="file"
              accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
              onChange={(e) => {
                const f = e.target.files?.[0] ?? null;
                setSelectedFile(f);
                if (f && !label) setLabel(f.name.replace(/\.(pdf|docx?)$/i, ''));
              }}
              className={cn(
                'w-full text-xs file:mr-3 file:py-2 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:cursor-pointer cursor-pointer rounded-xl p-2 border',
                tc.d
                  ? 'text-slate-300 border-white/10 bg-white/[0.03] file:bg-teal-600/20 file:text-teal-300'
                  : 'text-slate-600 border-slate-200 bg-white file:bg-teal-50 file:text-teal-700',
              )}
            />
          </div>
          <Input label="Variant Label" value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Backend Systems Resume" />
          <MultiSelect
            label="Role / Domain Tags"
            options={RESUME_TAG_OPTIONS}
            value={tags}
            onChange={setTags}
            placeholder="Select tags or type custom…"
          />
          <div className="sm:col-span-2 flex items-center justify-between gap-3 pt-1">
            <label className={cn('flex items-center gap-2 text-xs cursor-pointer', tc.t3)}>
              <input
                type="checkbox"
                checked={isDefault || resumes.length === 0}
                onChange={(e) => setIsDefault(e.target.checked)}
                className="rounded accent-teal-600"
              />
              Set as default resume
            </label>
            <Button size="sm" disabled={!selectedFile} loading={uploadResume.isPending} onClick={handleUpload}>
              <Upload size={13} /> Upload Resume
            </Button>
          </div>
        </div>
      </Card>

      {resumes.length === 0 ? (
        <EmptyState
          icon={FileText}
          title="No resumes uploaded"
          body="Upload one or more role-tailored PDF or DOCX resumes. Zapply automatically selects the highest-matching resume variant for each job."
        />
      ) : (
        <div className="space-y-3">
          {resumes.map((r) => (
            <Card key={r.resumeFileId}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <FileText size={15} className={tc.d ? 'text-teal-400' : 'text-teal-600'} />
                    <p className={cn('text-sm font-semibold truncate', tc.t1)}>{r.label}</p>
                    {r.isDefault && <Badge variant="success">Default</Badge>}
                  </div>
                  <p className={cn('text-xs mt-1 truncate', tc.t4)}>
                    {r.originalFilename || r.filePath.split('/').pop()} · Added {formatRelative(r.createdAtUtc)}
                  </p>
                  {r.tags && r.tags.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 mt-2">
                      {r.tags.map((t) => (
                        <Badge key={t} variant="cyan">{t}</Badge>
                      ))}
                    </div>
                  )}
                </div>
                <div className="flex items-center gap-1.5">
                  {!r.isDefault && (
                    <Button
                      variant="ghost"
                      size="sm"
                      loading={setDefaultResume.isPending}
                      onClick={() => setDefaultResume.mutate(r.resumeFileId)}
                    >
                      <Star size={12} /> Set Default
                    </Button>
                  )}
                  <a
                    href={`/api/persona/profiles/${profileId}/resume-files/${r.resumeFileId}/download`}
                    target="_blank"
                    rel="noreferrer"
                    className={cn('p-2 rounded-lg transition-colors', tc.t4, tc.d ? 'hover:text-teal-300 hover:bg-white/[0.04]' : 'hover:text-teal-700 hover:bg-slate-100')}
                    title="Download resume"
                  >
                    <Download size={14} />
                  </a>
                  <button
                    onClick={() => deleteResume.mutate(r.resumeFileId)}
                    className={cn('p-2 rounded-lg transition-colors cursor-pointer', tc.t4, 'hover:text-rose-400')}
                    title="Delete resume"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

// ── Experience Tab ────────────────────────────────────────────────────────────

function ExperienceTab({ profileId }: { profileId: string }) {
  const { data: items = [], isLoading } = useWorkExperience(profileId);
  const deleteExp = useDeleteWorkExperience(profileId);
  const [showAdd, setShowAdd] = useState(false);
  const createExp = useCreateWorkExperience(profileId);
  const [form, setForm] = useState({ companyName: '', jobTitle: '', startDateMonthYear: '', description: '' });
  const tc = useTC();

  if (isLoading) return <LoadingSpinner />;

  return (
    <div>
      <div className="flex justify-end mb-4">
        <Button size="sm" onClick={() => setShowAdd(true)}><Plus size={13} /> Add Experience</Button>
      </div>
      {items.length === 0 ? (
        <EmptyState icon={Briefcase} title="No work experience yet" body="Add your work history to improve matching and form auto-fill accuracy." />
      ) : (
        <div className="space-y-3">
          {items.map((item) => (
            <Card key={item.workExperienceEntryId}>
              <div className="flex items-start justify-between">
                <div className="flex-1 min-w-0">
                  <p className={cn('text-sm font-semibold', tc.t1)}>{item.jobTitle}</p>
                  <p className={cn('text-sm mt-0.5', tc.link)}>{item.companyName}</p>
                  <p className={cn('text-xs mt-1', tc.t5)}>{formatMonthYear(item.startDateMonthYear)} — {item.isCurrent ? 'Present' : formatMonthYear(item.endDateMonthYear)}</p>
                  {item.responsibilitiesAndAchievements.length > 0 && (
                    <ul className="mt-2 space-y-1">
                      {item.responsibilitiesAndAchievements.map((r, i) => (
                        <li key={i} className={cn('text-xs leading-relaxed', tc.t3)}>· {r}</li>
                      ))}
                    </ul>
                  )}
                </div>
                <Button variant="ghost" size="sm" onClick={() => deleteExp.mutate(item.workExperienceEntryId)}>
                  <Trash2 size={13} className="text-red-400" />
                </Button>
              </div>
            </Card>
          ))}
        </div>
      )}
      <Modal open={showAdd} onClose={() => setShowAdd(false)} title="Add Work Experience" size="md">
        <div className="space-y-4">
          <Input label="Company" value={form.companyName} onChange={(e) => setForm((p) => ({ ...p, companyName: e.target.value }))} placeholder="Acme Corp" />
          <Input label="Job Title" value={form.jobTitle} onChange={(e) => setForm((p) => ({ ...p, jobTitle: e.target.value }))} placeholder="Software Engineer" />
          <Input label="Start Date (YYYY-MM)" value={form.startDateMonthYear} onChange={(e) => setForm((p) => ({ ...p, startDateMonthYear: e.target.value }))} placeholder="2024-01" />
          <Input label="Description / Achievements" value={form.description} onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))} placeholder="What did you build or accomplish?" />
          <div className="flex justify-end gap-2">
            <Button variant="secondary" size="sm" onClick={() => setShowAdd(false)}>Cancel</Button>
            <Button
              size="sm"
              loading={createExp.isPending}
              onClick={() => createExp.mutate(
                {
                  companyName: form.companyName,
                  jobTitle: form.jobTitle,
                  workExperienceType: 'FULL_TIME',
                  startDateMonthYear: form.startDateMonthYear,
                  endDateMonthYear: null,
                  isCurrent: true,
                  locationCity: null,
                  locationCountryCode: null,
                  isRemote: false,
                  responsibilitiesAndAchievements: form.description ? [form.description] : [],
                } as any,
                { onSuccess: () => { setShowAdd(false); setForm({ companyName: '', jobTitle: '', startDateMonthYear: '', description: '' }); } },
              )}
            >
              Add
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

// ── Education Tab ─────────────────────────────────────────────────────────────

function EducationTab({ profileId }: { profileId: string }) {
  const { data: items = [], isLoading } = useEducation(profileId);
  const deleteEdu = useDeleteEducation(profileId);
  const createEdu = useCreateEducation(profileId);
  const [showAdd, setShowAdd] = useState(false);
  const [form, setForm] = useState({ institutionName: '', degreeTitle: '', fieldOfStudy: '', startYear: '', graduationYear: '' });
  const tc = useTC();

  if (isLoading) return <LoadingSpinner />;

  return (
    <div>
      <div className="flex justify-end mb-4">
        <Button size="sm" onClick={() => setShowAdd(true)}><Plus size={13} /> Add Education</Button>
      </div>
      {items.length === 0 ? (
        <EmptyState icon={GraduationCap} title="No education added" body="Add your degrees and credentials." />
      ) : (
        <div className="space-y-3">
          {items.map((item) => (
            <Card key={item.educationEntryId}>
              <div className="flex items-start justify-between">
                <div>
                  <p className={cn('text-sm font-semibold', tc.t1)}>{item.degreeTitle}{item.fieldOfStudy ? ` in ${item.fieldOfStudy}` : ''}</p>
                  <p className={cn('text-sm mt-0.5', tc.linkCyan)}>{item.institutionName}</p>
                  <p className={cn('text-xs mt-1', tc.t5)}>{item.startYear ?? '—'} — {item.graduationYear ?? 'Present'}</p>
                </div>
                <Button variant="ghost" size="sm" onClick={() => deleteEdu.mutate(item.educationEntryId)}>
                  <Trash2 size={13} className="text-red-400" />
                </Button>
              </div>
            </Card>
          ))}
        </div>
      )}
      <Modal open={showAdd} onClose={() => setShowAdd(false)} title="Add Education">
        <div className="space-y-4">
          <Input label="Institution" value={form.institutionName} onChange={(e) => setForm((p) => ({ ...p, institutionName: e.target.value }))} placeholder="MIT" />
          <Input label="Degree" value={form.degreeTitle} onChange={(e) => setForm((p) => ({ ...p, degreeTitle: e.target.value }))} placeholder="B.S. Computer Science" />
          <Input label="Field of Study" value={form.fieldOfStudy} onChange={(e) => setForm((p) => ({ ...p, fieldOfStudy: e.target.value }))} />
          <div className="grid grid-cols-2 gap-3">
            <Input label="Start Year" type="number" value={form.startYear} onChange={(e) => setForm((p) => ({ ...p, startYear: e.target.value }))} placeholder="2018" />
            <Input label="Graduation Year" type="number" value={form.graduationYear} onChange={(e) => setForm((p) => ({ ...p, graduationYear: e.target.value }))} placeholder="2022" />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" size="sm" onClick={() => setShowAdd(false)}>Cancel</Button>
            <Button
              size="sm"
              loading={createEdu.isPending}
              onClick={() => createEdu.mutate(
                {
                  institutionName: form.institutionName,
                  degreeTitle: form.degreeTitle,
                  fieldOfStudy: form.fieldOfStudy,
                  startYear: form.startYear ? Number(form.startYear) : null,
                  graduationYear: form.graduationYear ? Number(form.graduationYear) : null,
                  gpaScore: null,
                  relevantCoursework: [],
                } as any,
                { onSuccess: () => { setShowAdd(false); setForm({ institutionName: '', degreeTitle: '', fieldOfStudy: '', startYear: '', graduationYear: '' }); } },
              )}
            >
              Add
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

// ── Skills Tab ────────────────────────────────────────────────────────────────

function SkillsTab({ profileId }: { profileId: string }) {
  const { data: items = [], isLoading } = useSkills(profileId);
  const deleteSkill = useDeleteSkill(profileId);
  const createSkill = useCreateSkill(profileId);
  const [showAdd, setShowAdd] = useState(false);
  const [form, setForm] = useState({ skillName: '', proficiencyLevel: 'Intermediate', yearsOfExperience: '' });
  const tc = useTC();

  if (isLoading) return <LoadingSpinner />;

  const proficiencyColors: Record<string, string> = {
    Beginner: 'info', Intermediate: 'purple', Advanced: 'cyan', Expert: 'success',
  };

  return (
    <div>
      <div className="flex justify-end mb-4">
        <Button size="sm" onClick={() => setShowAdd(true)}><Plus size={13} /> Add Skill</Button>
      </div>
      {items.length === 0 ? (
        <EmptyState icon={Wrench} title="No skills added" body="List your technical and soft skills to power form auto-fill." />
      ) : (
        <div className="flex flex-wrap gap-2">
          {items.map((item) => (
            <div key={item.skillEntryId} className={tc.skillChip}>
              <span className={cn('text-sm', tc.t2)}>{item.skillName}</span>
              <Badge variant={(proficiencyColors[item.proficiencyLevel] ?? 'default') as any} className="text-[10px]">{item.proficiencyLevel}</Badge>
              {item.yearsOfExperience && <span className={cn('text-[10px]', tc.t5)}>{item.yearsOfExperience}y</span>}
              <button onClick={() => deleteSkill.mutate(item.skillEntryId)} className="opacity-0 group-hover:opacity-100 transition-opacity text-red-400 hover:text-red-300 cursor-pointer ml-1">
                <Trash2 size={11} />
              </button>
            </div>
          ))}
        </div>
      )}
      <Modal open={showAdd} onClose={() => setShowAdd(false)} title="Add Skill">
        <div className="space-y-4">
          <Input label="Skill Name" value={form.skillName} onChange={(e) => setForm((p) => ({ ...p, skillName: e.target.value }))} placeholder="TypeScript" />
          <div>
            <label className="text-xs font-medium text-slate-400 uppercase tracking-wide mb-1.5 block">Proficiency</label>
            <div className="flex gap-2">
              {['Beginner', 'Intermediate', 'Advanced', 'Expert'].map((l) => (
                <button key={l} onClick={() => setForm((p) => ({ ...p, proficiencyLevel: l }))} className={cn('flex-1 py-2 rounded-lg text-xs border transition-all cursor-pointer', form.proficiencyLevel === l ? tc.tabActive : tc.filterInactive)}>
                  {l}
                </button>
              ))}
            </div>
          </div>
          <Input label="Years of Experience" type="number" value={form.yearsOfExperience} onChange={(e) => setForm((p) => ({ ...p, yearsOfExperience: e.target.value }))} />
          <div className="flex justify-end gap-2">
            <Button variant="secondary" size="sm" onClick={() => setShowAdd(false)}>Cancel</Button>
            <Button size="sm" loading={createSkill.isPending} onClick={() => createSkill.mutate({ skillName: form.skillName, skillCategory: 'General', proficiencyLevel: form.proficiencyLevel, yearsOfExperience: form.yearsOfExperience ? Number(form.yearsOfExperience) : null } as any, { onSuccess: () => { setShowAdd(false); setForm({ skillName: '', proficiencyLevel: 'Intermediate', yearsOfExperience: '' }); } })}>
              Add
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

// ── Projects Tab ──────────────────────────────────────────────────────────────

function ProjectsTab({ profileId }: { profileId: string }) {
  const { data: items = [], isLoading } = useProjects(profileId);
  const deleteProject = useDeleteProject(profileId);
  const createProject = useCreateProject(profileId);
  const [showAdd, setShowAdd] = useState(false);
  const [form, setForm] = useState({ projectName: '', description: '', techStack: [] as string[], projectUrl: '' });
  const tc = useTC();

  if (isLoading) return <LoadingSpinner />;

  return (
    <div>
      <div className="flex justify-end mb-4">
        <Button size="sm" onClick={() => setShowAdd(true)}><Plus size={13} /> Add Project</Button>
      </div>
      {items.length === 0 ? (
        <EmptyState icon={FolderOpen} title="No projects" body="Showcase your work and side projects." />
      ) : (
        <div className="space-y-3">
          {items.map((item) => (
            <Card key={item.projectEntryId}>
              <div className="flex items-start justify-between">
                <div className="flex-1">
                  <div className="flex items-center gap-2">
                    <p className={cn('text-sm font-semibold', tc.t1)}>{item.projectName}</p>
                    {item.projectUrl && <a href={item.projectUrl} target="_blank" rel="noopener noreferrer" className={cn('text-xs hover:opacity-70', tc.link)}>↗</a>}
                  </div>
                  <p className={cn('text-xs mt-1 leading-relaxed', tc.t3)}>{item.projectDescription}</p>
                  <div className="flex flex-wrap gap-1.5 mt-2">
                    {item.technologiesUsed.map((t) => <Badge key={t} variant="default" className="text-[10px]">{t}</Badge>)}
                  </div>
                </div>
                <Button variant="ghost" size="sm" onClick={() => deleteProject.mutate(item.projectEntryId)}>
                  <Trash2 size={13} className="text-red-400" />
                </Button>
              </div>
            </Card>
          ))}
        </div>
      )}
      <Modal open={showAdd} onClose={() => setShowAdd(false)} title="Add Project">
        <div className="space-y-4">
          <Input label="Project Name" value={form.projectName} onChange={(e) => setForm((p) => ({ ...p, projectName: e.target.value }))} />
          <Input label="Description" value={form.description} onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))} />
          <MultiSelect
            label="Tech Stack"
            options={TECH_SKILL_OPTIONS}
            value={form.techStack}
            onChange={(next) => setForm((p) => ({ ...p, techStack: next }))}
            placeholder="Select technologies or add custom…"
          />
          <Input label="URL (optional)" value={form.projectUrl} onChange={(e) => setForm((p) => ({ ...p, projectUrl: e.target.value }))} />
          <div className="flex justify-end gap-2">
            <Button variant="secondary" size="sm" onClick={() => setShowAdd(false)}>Cancel</Button>
            <Button size="sm" loading={createProject.isPending} onClick={() => createProject.mutate({ projectName: form.projectName, projectDescription: form.description, technologiesUsed: form.techStack, projectUrl: form.projectUrl || null, repositoryUrl: null, startDateMonthYear: new Date().toISOString().substring(0, 7), endDateMonthYear: null, isCurrent: true } as any, { onSuccess: () => { setShowAdd(false); setForm({ projectName: '', description: '', techStack: [], projectUrl: '' }); } })}>
              Add
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

// ── Certs Tab ─────────────────────────────────────────────────────────────────

function CertsTab({ profileId }: { profileId: string }) {
  const { data: items = [], isLoading } = useCertifications(profileId);
  const deleteCert = useDeleteCertification(profileId);
  const createCert = useCreateCertification(profileId);
  const [showAdd, setShowAdd] = useState(false);
  const [form, setForm] = useState({ certificationName: '', issuingOrganization: '', issueDate: '', credentialUrl: '' });
  const tc = useTC();

  if (isLoading) return <LoadingSpinner />;

  return (
    <div>
      <div className="flex justify-end mb-4">
        <Button size="sm" onClick={() => setShowAdd(true)}><Plus size={13} /> Add Certification</Button>
      </div>
      {items.length === 0 ? (
        <EmptyState icon={Award} title="No certifications" body="Add your professional certifications and licenses." />
      ) : (
        <div className="space-y-3">
          {items.map((item) => (
            <Card key={item.certificationEntryId}>
              <div className="flex items-start justify-between">
                <div>
                  <p className={cn('text-sm font-semibold', tc.t1)}>{item.certificationName}</p>
                  <p className={cn('text-sm mt-0.5', tc.linkAmber)}>{item.issuingOrganization}</p>
                  <p className={cn('text-xs mt-1', tc.t5)}>Issued {formatMonthYear(item.issuedDateMonthYear)}</p>
                </div>
                <Button variant="ghost" size="sm" onClick={() => deleteCert.mutate(item.certificationEntryId)}>
                  <Trash2 size={13} className="text-red-400" />
                </Button>
              </div>
            </Card>
          ))}
        </div>
      )}
      <Modal open={showAdd} onClose={() => setShowAdd(false)} title="Add Certification">
        <div className="space-y-4">
          <Input label="Certification Name" value={form.certificationName} onChange={(e) => setForm((p) => ({ ...p, certificationName: e.target.value }))} placeholder="AWS Solutions Architect" />
          <Input label="Issuing Organization" value={form.issuingOrganization} onChange={(e) => setForm((p) => ({ ...p, issuingOrganization: e.target.value }))} placeholder="Amazon Web Services" />
          <Input label="Issue Date" type="date" value={form.issueDate} onChange={(e) => setForm((p) => ({ ...p, issueDate: e.target.value }))} />
          <Input label="Credential URL (optional)" value={form.credentialUrl} onChange={(e) => setForm((p) => ({ ...p, credentialUrl: e.target.value }))} />
          <div className="flex justify-end gap-2">
            <Button variant="secondary" size="sm" onClick={() => setShowAdd(false)}>Cancel</Button>
            <Button size="sm" loading={createCert.isPending} onClick={() => createCert.mutate({ certificationName: form.certificationName, issuingOrganization: form.issuingOrganization, issuedDateMonthYear: form.issueDate ? form.issueDate.substring(0, 7) : null, expirationDateMonthYear: null, credentialId: null, credentialUrl: form.credentialUrl || null } as any, { onSuccess: () => { setShowAdd(false); setForm({ certificationName: '', issuingOrganization: '', issueDate: '', credentialUrl: '' }); } })}>
              Add
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

// ── Vault Tab ─────────────────────────────────────────────────────────────────

function VaultTab() {
  const { data: answers = [], isLoading } = useRecallAnswers();
  const deleteAnswer = useDeleteRecallAnswer();
  const createAnswer = useCreateRecallAnswer();
  const [showAdd, setShowAdd] = useState(false);
  const [search, setSearch] = useState('');
  const [scopeFilter, setScopeFilter] = useState<RecallAnswerScope | 'all'>('all');
  const tc = useTC();
  const [form, setForm] = useState<{ questionLabel: string; answerText: string; companyName: string; scope: RecallAnswerScope }>({
    questionLabel: '', answerText: '', companyName: '', scope: RecallAnswerScope.Global,
  });

  const filtered = answers.filter((a) => {
    const matchScope = scopeFilter === 'all' || a.scope === scopeFilter;
    const matchSearch = !search || [a.questionLabel, a.answerText, a.companyName ?? ''].join(' ').toLowerCase().includes(search.toLowerCase());
    return matchScope && matchSearch;
  });

  const globalCount = answers.filter((a) => a.scope === RecallAnswerScope.Global).length;
  const companyCount = answers.filter((a) => a.scope === RecallAnswerScope.Company).length;

  if (isLoading) return <LoadingSpinner />;

  return (
    <div>
      {/* Stats */}
      <div className="grid grid-cols-3 gap-3 mb-5">
        {[
          { label: 'Total Answers', value: answers.length, color: tc.purple },
          { label: 'Global', value: globalCount, color: tc.sky },
          { label: 'Company-specific', value: companyCount, color: tc.mint },
        ].map((s) => (
          <div key={s.label} className={tc.vaultStat}>
            <p className={cn('text-2xl font-bold', s.color)}>{s.value}</p>
            <p className={cn('text-xs mt-0.5', tc.t4)}>{s.label}</p>
          </div>
        ))}
      </div>

      {/* Controls */}
      <div className="flex items-center gap-3 mb-5">
        <div className="relative flex-1">
          <Search size={14} className={cn('absolute left-3 top-1/2 -translate-y-1/2', tc.t5)} />
          <input
            className={cn(tc.searchInput, 'pl-9')}
            placeholder="Search questions or answers..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          {search && (
            <button onClick={() => setSearch('')} className={cn('absolute right-3 top-1/2 -translate-y-1/2 cursor-pointer', tc.t5)}>
              <X size={12} />
            </button>
          )}
        </div>
        <div className={cn('flex rounded-xl p-0.5 gap-0.5', tc.tabBar)}>
          {(['all', RecallAnswerScope.Global, RecallAnswerScope.Company] as const).map((s) => (
            <button
              key={s}
              onClick={() => setScopeFilter(s)}
              className={cn('px-3 py-1.5 rounded-lg text-xs transition-all cursor-pointer capitalize', scopeFilter === s ? tc.tabActive : tc.tabInactive)}
            >
              {s === 'all' ? 'All' : s.toLowerCase()}
            </button>
          ))}
        </div>
        <Button size="sm" onClick={() => setShowAdd(true)}><Plus size={13} /> Add Answer</Button>
      </div>

      {/* Answer list */}
      {filtered.length === 0 ? (
        <EmptyState icon={Library} title="No answers yet" body="Add saved answers for common form fields. The resolver checks these before falling back to AI." />
      ) : (
        <div className="space-y-2">
          {filtered.map((answer) => (
            <Card key={answer.recallAnswerId} className="group">
              <div className="flex items-start justify-between gap-4">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap mb-1">
                    <p className={cn('text-sm font-medium', tc.t2)}>{answer.questionLabel}</p>
                    <Badge variant={answer.scope === RecallAnswerScope.Global ? 'cyan' : 'purple'} className="text-[10px]">
                      {answer.scope === RecallAnswerScope.Global ? 'Global' : answer.companyName ?? 'Company'}
                    </Badge>
                  </div>
                  <p className={cn('text-sm italic', tc.link)}>"{answer.answerText || '(empty)'}"</p>
                  <div className={cn('flex gap-3 mt-2 text-xs', tc.t5)}>
                    <span>Used {answer.useCount}×</span>
                    {answer.lastUsedAtUtc && <span>Last used {formatRelative(answer.lastUsedAtUtc)}</span>}
                    <span>Added {formatDate(answer.createdAtUtc)}</span>
                  </div>
                </div>
                <button
                  onClick={() => deleteAnswer.mutate(answer.recallAnswerId)}
                  className="opacity-0 group-hover:opacity-100 transition-opacity text-slate-600 hover:text-red-400 cursor-pointer"
                >
                  <Trash2 size={14} />
                </button>
              </div>
            </Card>
          ))}
        </div>
      )}

      {/* Add modal */}
      <Modal open={showAdd} onClose={() => setShowAdd(false)} title="Add Answer" size="md">
        <div className="space-y-4">
          <Input
            label="Question Label"
            value={form.questionLabel}
            onChange={(e) => setForm((p) => ({ ...p, questionLabel: e.target.value }))}
            placeholder="Why do you want to work here?"
            hint="Exact or partial label as it appears on the form"
          />
          <div>
            <label className={cn('text-xs font-medium uppercase tracking-wide mb-1.5 block', tc.d ? 'text-slate-400' : 'text-slate-500')}>Answer</label>
            <textarea
              className={cn(
                'w-full px-3.5 py-2.5 rounded-xl text-sm outline-none transition-all resize-none',
                tc.d
                  ? 'text-slate-200 placeholder:text-slate-500 bg-white/5 border border-white/10 focus:border-teal-500/60'
                  : 'text-slate-800 placeholder:text-slate-400 bg-white border border-slate-200 focus:border-teal-400 shadow-sm',
              )}
              rows={3}
              placeholder="Your answer..."
              value={form.answerText}
              onChange={(e) => setForm((p) => ({ ...p, answerText: e.target.value }))}
            />
          </div>
          <div>
            <label className={cn('text-xs font-medium uppercase tracking-wide mb-1.5 block', tc.d ? 'text-slate-400' : 'text-slate-500')}>Scope</label>
            <div className="flex gap-2">
              {[
                { value: RecallAnswerScope.Global, label: 'Global', desc: 'Used for all companies' },
                { value: RecallAnswerScope.Company, label: 'Company-specific', desc: 'Only for one company' },
              ].map((opt) => (
                <button
                  key={opt.value}
                  onClick={() => setForm((p) => ({ ...p, scope: opt.value }))}
                  className={cn('flex-1 px-3 py-2.5 rounded-xl text-xs border transition-all cursor-pointer text-left', form.scope === opt.value ? tc.tabActive : tc.filterInactive)}
                >
                  <p className="font-medium">{opt.label}</p>
                  <p className="text-[10px] opacity-60 mt-0.5">{opt.desc}</p>
                </button>
              ))}
            </div>
          </div>
          {form.scope === RecallAnswerScope.Company && (
            <Input
              label="Company Name"
              value={form.companyName}
              onChange={(e) => setForm((p) => ({ ...p, companyName: e.target.value }))}
              placeholder="Stripe"
            />
          )}
          <div className="flex justify-end gap-2">
            <Button variant="secondary" size="sm" onClick={() => setShowAdd(false)}>Cancel</Button>
            <Button
              size="sm"
              loading={createAnswer.isPending}
              onClick={() => createAnswer.mutate(
                { ...form, companyName: form.scope === RecallAnswerScope.Company ? form.companyName : null },
                { onSuccess: () => { setShowAdd(false); setForm({ questionLabel: '', answerText: '', companyName: '', scope: RecallAnswerScope.Global }); } },
              )}
            >
              Save Answer
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

// ── Create Profile Modal ──────────────────────────────────────────────────────

function CreateProfileModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const createProfile = useCreateProfile();
  const [form, setForm] = useState({
    firstName: '', lastName: '', emailAddress: '',
    locationCountryCode: 'US', locationCity: '',
    minimumAnnualSalaryUsd: '', isOpenToRemote: true,
    targetJobTitles: [] as string[],
  });

  const save = () => {
    createProfile.mutate({
      ...form,
      minimumAnnualSalaryUsd: Number(form.minimumAnnualSalaryUsd) || 0,
      targetJobTitles: form.targetJobTitles,
      targetLocations: [],
      preferredCompanySizes: [],
      targetWorkExperienceTypes: [],
      excludedIndustries: [],
      maximumCommuteDistanceKm: 50,
    }, { onSuccess: onClose });
  };

  return (
    <Modal open={open} onClose={onClose} title="Create Profile" size="md">
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <Input label="First Name" value={form.firstName} onChange={(e) => setForm((p) => ({ ...p, firstName: e.target.value }))} />
          <Input label="Last Name" value={form.lastName} onChange={(e) => setForm((p) => ({ ...p, lastName: e.target.value }))} />
        </div>
        <Input label="Email" type="email" value={form.emailAddress} onChange={(e) => setForm((p) => ({ ...p, emailAddress: e.target.value }))} />
        <Input label="City" value={form.locationCity} onChange={(e) => setForm((p) => ({ ...p, locationCity: e.target.value }))} />
        <MultiSelect
          label="Target Job Titles"
          options={JOB_TITLE_OPTIONS}
          value={form.targetJobTitles}
          onChange={(next) => setForm((p) => ({ ...p, targetJobTitles: next }))}
          placeholder="Select target roles or type your own…"
        />
        <Input label="Min Annual Salary (USD)" type="number" value={form.minimumAnnualSalaryUsd} onChange={(e) => setForm((p) => ({ ...p, minimumAnnualSalaryUsd: e.target.value }))} placeholder="Leave blank to ask per role" />
        <div className="flex justify-end gap-2">
          <Button variant="secondary" size="sm" onClick={onClose}>Cancel</Button>
          <Button size="sm" loading={createProfile.isPending} onClick={save}>Create Profile</Button>
        </div>
      </div>
    </Modal>
  );
}
