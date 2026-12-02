import { useState } from 'react';
import {
  Check,
  Edit3,
  Library,
  MessageSquareWarning,
  Plus,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  useAnswerQuestionGroup,
  useCreateRecallAnswer,
  useDeleteRecallAnswer,
  usePendingQuestions,
  useProfiles,
  useRecallAnswers,
  useUpdateRecallAnswer,
} from '../api/hooks';
import { PageShell, TopBar, EmptyState, LoadingSpinner } from '../components/layout/Sidebar';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { Badge } from '../components/ui/Badge';
import { Input } from '../components/ui/Input';
import { Modal } from '../components/ui/Modal';
import { useTC } from '../lib/tc';
import { useToast } from '../lib/toast';
import { RecallAnswerScope, type QuestionGroup } from '../types';
import { cn, formatDate, formatRelative } from '../lib/utils';

function PendingQuestionRow({
  group,
  profileId,
}: {
  group: QuestionGroup;
  profileId: string;
}) {
  const tc = useTC();
  const toast = useToast();
  const answerGroup = useAnswerQuestionGroup();
  const [answer, setAnswer] = useState('');

  const handleSubmit = () => {
    const trimmed = answer.trim();
    if (!trimmed || !profileId) return;
    answerGroup.mutate(
      {
        candidateProfileId: profileId,
        questionLabel: group.question,
        answerText: trimmed,
        jobListingIds: group.jobListingIds,
      },
      {
        onSuccess: (res) => {
          setAnswer('');
          toast({
            message: `Saved answer & requeued ${res.requeued} job${res.requeued === 1 ? '' : 's'}`,
            variant: 'success',
          });
        },
      },
    );
  };

  return (
    <div className={cn('p-4 rounded-2xl flex flex-col gap-3', tc.card)}>
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div className="flex-1 min-w-0">
          <p className={cn('text-sm font-semibold leading-snug', tc.t1)}>{group.question}</p>
          <div className="flex items-center gap-2 mt-1.5 flex-wrap">
            <Badge variant="warning" className="text-[10px]">
              Blocks {group.jobCount} job{group.jobCount === 1 ? '' : 's'}
            </Badge>
            {group.unblocksAlone > 0 && (
              <Badge variant="success" className="text-[10px]">
                Unblocks {group.unblocksAlone} immediately
              </Badge>
            )}
            {group.companies?.map((company) => (
              <Badge key={company} variant="default" className="text-[10px]">
                {company}
              </Badge>
            ))}
            <span className={cn('text-[11px] font-mono-num', tc.t5)}>{group.fieldType}</span>
          </div>
          {group.options && group.options.length > 0 && (
            group.options.length <= 12 ? (
              <div className="flex flex-wrap gap-1.5 mt-2.5">
                {group.options.map((opt) => {
                  const selected = answer === opt;
                  return (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => setAnswer(opt)}
                      className={cn(
                        'text-xs px-2.5 py-1 rounded-lg border transition-colors cursor-pointer',
                        selected
                          ? 'bg-indigo-600 border-indigo-500 text-white'
                          : tc.d
                            ? 'bg-white/[0.04] border-white/[0.1] text-slate-300 hover:border-indigo-400/60'
                            : 'bg-slate-50 border-slate-200 text-slate-700 hover:border-indigo-400',
                      )}
                    >
                      {opt}
                    </button>
                  );
                })}
              </div>
            ) : (
              <select
                value={answer}
                onChange={(e) => setAnswer(e.target.value)}
                className={cn(
                  'mt-2.5 text-xs rounded-xl px-3 py-2 border outline-none max-w-full',
                  tc.d
                    ? 'bg-white/[0.05] border-white/[0.1] text-slate-100'
                    : 'bg-slate-50 border-slate-200 text-slate-800',
                )}
              >
                <option value="">Choose an option ({group.options.length})…</option>
                {group.options.map((opt) => (
                  <option key={opt} value={opt}>{opt}</option>
                ))}
              </select>
            )
          )}
        </div>
      </div>

      <div className="flex flex-col sm:flex-row gap-2">
        <input
          type="text"
          value={answer}
          onChange={(e) => setAnswer(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') handleSubmit(); }}
          placeholder="Type your standing answer to save & requeue…"
          className={cn(
            'flex-1 rounded-xl px-3.5 py-2.5 text-sm outline-none transition-all border',
            tc.d
              ? 'bg-white/[0.05] border-white/[0.1] text-slate-100 placeholder:text-slate-500 focus:border-indigo-400/60'
              : 'bg-slate-50 border-slate-200 text-slate-800 placeholder:text-slate-400 focus:bg-white focus:border-indigo-400',
          )}
        />
        <Button
          size="md"
          disabled={!answer.trim() || answerGroup.isPending}
          loading={answerGroup.isPending}
          onClick={handleSubmit}
        >
          <Sparkles size={13} />
          Save &amp; Requeue ({group.jobCount})
        </Button>
      </div>
    </div>
  );
}

export function Recall() {
  const tc = useTC();
  const toast = useToast();
  const { data: profiles } = useProfiles();
  const profileId = profiles?.[0]?.candidateProfileId ?? '';

  const { data: answers = [], isLoading } = useRecallAnswers();
  const { data: pendingQuestions = [] } = usePendingQuestions(profileId);
  const deleteAnswer = useDeleteRecallAnswer();
  const createAnswer = useCreateRecallAnswer();
  const updateAnswer = useUpdateRecallAnswer();

  const [activeTab, setActiveTab] = useState<'vault' | 'pending'>('vault');
  const [showAdd, setShowAdd] = useState(false);
  const [search, setSearch] = useState('');
  const [scopeFilter, setScopeFilter] = useState<'all' | 'STANDING' | 'COMPANY'>('all');
  const [form, setForm] = useState<{
    questionLabel: string;
    answerText: string;
    companyName: string;
    scope: RecallAnswerScope;
  }>({
    questionLabel: '',
    answerText: '',
    companyName: '',
    scope: RecallAnswerScope.Standing,
  });

  // Inline edit state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editText, setEditText] = useState('');

  const isGlobalScope = (scope: string) => scope === 'STANDING' || scope === 'GLOBAL';

  const filtered = answers.filter((a) => {
    const matchScope =
      scopeFilter === 'all' ||
      (scopeFilter === 'STANDING' ? isGlobalScope(a.scope) : a.scope === 'COMPANY');
    const matchSearch =
      !search ||
      [a.questionLabel, a.answerText, a.companyName ?? '']
        .join(' ')
        .toLowerCase()
        .includes(search.toLowerCase());
    return matchScope && matchSearch;
  });

  const globalCount = answers.filter((a) => isGlobalScope(a.scope)).length;
  const companyCount = answers.filter((a) => a.scope === 'COMPANY').length;
  const totalUses = answers.reduce((sum, a) => sum + (a.useCount ?? 0), 0);

  return (
    <PageShell>
      <TopBar
        title="Answer Vault"
        subtitle="Standing answers that power Autopilot form filling — answer once, unblock everywhere"
        actions={
          <Button size="sm" onClick={() => setShowAdd(true)}>
            <Plus size={13} /> Add Answer
          </Button>
        }
      />

      {/* 2.5D Clay Vault Banner + Stats */}
      <div className="grid grid-cols-1 lg:grid-cols-5 gap-3.5 mb-6">
        <div className={cn('p-4 flex items-center gap-3.5 lg:col-span-1', tc.card)}>
          <div className="w-14 h-14 rounded-[18px] bg-white p-1.5 flex-shrink-0 shadow-[0_10px_22px_rgba(79,70,229,0.18),inset_0_2px_0_rgba(255,255,255,1)] animate-float">
            <img src="/clay/vault.png" alt="Answer Vault" className="w-full h-full object-contain" />
          </div>
          <div className="min-w-0">
            <p className={cn('text-xs font-bold font-display', tc.t1)}>Memory Core</p>
            <p className={cn('text-[10px] leading-snug mt-0.5', tc.t4)}>Reusable Q&amp;A</p>
          </div>
        </div>
        {[
          { label: 'Saved Answers', value: answers.length, color: tc.purple, cls: tc.statPurple },
          { label: 'Standing (Global)', value: globalCount, color: tc.sky, cls: tc.statSky },
          { label: 'Company-Specific', value: companyCount, color: tc.amber, cls: tc.statAmber },
          { label: 'Total Auto-Fills', value: totalUses, color: tc.mint, cls: tc.statMint },
        ].map((s) => (
          <div key={s.label} className={cn('p-4 text-center flex flex-col justify-center', s.cls)}>
            <p className={cn('text-2xl font-bold font-mono-num', s.color)}>{s.value}</p>
            <p className={cn('text-xs font-medium mt-1', tc.t4)}>{s.label}</p>
          </div>
        ))}
      </div>

      {/* Mode tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
        <div className={cn('inline-flex gap-1', tc.tabBar)}>
          <button
            onClick={() => setActiveTab('vault')}
            className={cn(
              'flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-xs transition-all cursor-pointer',
              activeTab === 'vault' ? tc.tabActive : tc.tabInactive,
            )}
          >
            <Library size={13} />
            Saved Library ({answers.length})
          </button>
          <button
            onClick={() => setActiveTab('pending')}
            className={cn(
              'flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-xs transition-all cursor-pointer',
              activeTab === 'pending' ? tc.tabActive : tc.tabInactive,
            )}
          >
            <MessageSquareWarning size={13} />
            Unanswered Blockers
            {pendingQuestions.length > 0 && (
              <span
                className={cn(
                  'px-1.5 py-0.5 rounded-full text-[10px] font-bold font-mono-num leading-none',
                  activeTab === 'pending'
                    ? 'bg-white/20 text-white'
                    : tc.d
                      ? 'bg-amber-400/20 text-amber-300'
                      : 'bg-amber-100 text-amber-700',
                )}
              >
                {pendingQuestions.length}
              </span>
            )}
          </button>
        </div>

        {activeTab === 'vault' && (
          <div className={cn('flex gap-0.5', tc.tabBar)}>
            {([
              ['all', 'All'],
              ['STANDING', 'Standing'],
              ['COMPANY', 'Company'],
            ] as const).map(([val, label]) => (
              <button
                key={val}
                onClick={() => setScopeFilter(val)}
                className={cn(
                  'px-3 py-1.5 rounded-lg text-xs transition-all cursor-pointer',
                  scopeFilter === val ? tc.tabActive : tc.tabInactive,
                )}
              >
                {label}
              </button>
            ))}
          </div>
        )}
      </div>

      {activeTab === 'pending' ? (
        pendingQuestions.length === 0 ? (
          <EmptyState
            icon={Sparkles}
            title="Zero pending screening questions"
            body="When Autopilot encounters an unfamiliar required question across your applications, it groups them here so one answer unblocks every matching job."
          />
        ) : (
          <div className="space-y-3">
            {pendingQuestions.map((group) => (
              <PendingQuestionRow key={group.question} group={group} profileId={profileId} />
            ))}
          </div>
        )
      ) : (
        <>
          {/* Search */}
          <div className="relative mb-4">
            <Search size={14} className={cn('absolute left-3.5 top-1/2 -translate-y-1/2', tc.t4)} />
            <input
              className={cn(tc.searchInput, 'pl-10')}
              placeholder="Search questions, answers, or company names…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            {search && (
              <button
                onClick={() => setSearch('')}
                className={cn('absolute right-3 top-1/2 -translate-y-1/2 cursor-pointer', tc.t4)}
              >
                <X size={13} />
              </button>
            )}
          </div>

          {/* Answer list */}
          {isLoading ? (
            <LoadingSpinner />
          ) : filtered.length === 0 ? (
            <EmptyState
              icon={Library}
              title="No answers found"
              body="Add standing answers for common screening questions. Autopilot checks this vault before falling back to AI."
            />
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
              {filtered.map((answer) => {
                const isEditing = editingId === answer.recallAnswerId;
                return (
                  <Card key={answer.recallAnswerId} className="group flex flex-col justify-between gap-3">
                    <div>
                      <div className="flex items-start justify-between gap-3 mb-2">
                        <div className="flex items-center gap-2 flex-wrap flex-1 min-w-0">
                          <p className={cn('text-sm font-semibold leading-snug', tc.t1)}>
                            {answer.questionLabel}
                          </p>
                          <Badge
                            variant={isGlobalScope(answer.scope) ? 'cyan' : 'purple'}
                            className="text-[10px]"
                          >
                            {isGlobalScope(answer.scope) ? 'Standing' : answer.companyName ?? 'Company'}
                          </Badge>
                        </div>

                        <div className="flex items-center gap-1 flex-shrink-0">
                          {!isEditing && (
                            <button
                              onClick={() => {
                                setEditingId(answer.recallAnswerId);
                                setEditText(answer.answerText);
                              }}
                              title="Edit answer"
                              className={cn(
                                'p-1.5 rounded-lg transition-all cursor-pointer',
                                tc.d
                                  ? 'text-slate-500 hover:text-indigo-300 hover:bg-indigo-500/10'
                                  : 'text-slate-400 hover:text-indigo-600 hover:bg-indigo-50',
                              )}
                            >
                              <Edit3 size={13} />
                            </button>
                          )}
                          <button
                            onClick={() => {
                              deleteAnswer.mutate(answer.recallAnswerId, {
                                onSuccess: () => toast({ message: 'Deleted saved answer', variant: 'default' }),
                              });
                            }}
                            title="Delete answer"
                            className={cn(
                              'p-1.5 rounded-lg transition-all cursor-pointer',
                              tc.d
                                ? 'text-slate-500 hover:text-red-400 hover:bg-red-500/10'
                                : 'text-slate-400 hover:text-red-600 hover:bg-red-50',
                            )}
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </div>

                      {isEditing ? (
                        <div className="flex flex-col gap-2 mt-2">
                          <textarea
                            rows={2}
                            value={editText}
                            onChange={(e) => setEditText(e.target.value)}
                            className={cn(
                              'w-full px-3 py-2 rounded-xl text-sm outline-none border resize-none',
                              tc.d
                                ? 'bg-white/[0.06] border-indigo-400/40 text-slate-100'
                                : 'bg-slate-50 border-indigo-300 text-slate-800',
                            )}
                          />
                          <div className="flex justify-end gap-1.5">
                            <Button variant="ghost" size="sm" onClick={() => setEditingId(null)}>
                              Cancel
                            </Button>
                            <Button
                              size="sm"
                              loading={updateAnswer.isPending}
                              disabled={!editText.trim()}
                              onClick={() =>
                                updateAnswer.mutate(
                                  {
                                    id: answer.recallAnswerId,
                                    data: {
                                      questionLabel: answer.questionLabel,
                                      answerText: editText.trim(),
                                      companyName: answer.companyName,
                                    },
                                  },
                                  {
                                    onSuccess: () => {
                                      setEditingId(null);
                                      toast({ message: 'Updated saved answer', variant: 'success' });
                                    },
                                    onError: (err) => {
                                      toast({
                                        message: err instanceof Error ? err.message : 'Failed to save answer',
                                        variant: 'error',
                                      });
                                    },
                                  },
                                )
                              }
                            >
                              <Check size={12} /> Save
                            </Button>
                          </div>
                        </div>
                      ) : (
                        <p
                          className={cn(
                            'text-sm rounded-xl px-3 py-2 border',
                            tc.d
                              ? 'bg-teal-500/[0.08] border-teal-400/20 text-teal-100'
                              : 'bg-teal-50/75 border-teal-200/70 text-slate-800',
                          )}
                        >
                          {answer.answerText || '(empty)'}
                        </p>
                      )}
                    </div>

                    <div className={cn('flex items-center gap-3 text-[11px] pt-1', tc.t5)}>
                      <span className="font-mono-num">Used {answer.useCount}×</span>
                      {answer.lastUsedAtUtc && <span>· Last used {formatRelative(answer.lastUsedAtUtc)}</span>}
                      <span className="ml-auto">Added {formatDate(answer.createdAtUtc)}</span>
                    </div>
                  </Card>
                );
              })}
            </div>
          )}
        </>
      )}

      {/* Add modal */}
      <Modal open={showAdd} onClose={() => setShowAdd(false)} title="Add Standing Answer" size="md">
        <div className="space-y-4">
          <Input
            label="Question Label"
            value={form.questionLabel}
            onChange={(e) => setForm((p) => ({ ...p, questionLabel: e.target.value }))}
            placeholder="Are you legally authorized to work in the United States?"
            hint="Exact or partial label as it appears on application forms"
          />
          <div>
            <label className={cn('text-xs font-medium uppercase tracking-wide mb-1.5 block', tc.t4)}>
              Answer
            </label>
            <textarea
              className={cn(
                'w-full px-3.5 py-2.5 rounded-xl text-sm outline-none transition-all resize-none border',
                tc.d
                  ? 'text-slate-100 placeholder:text-slate-500 bg-white/5 border-white/10 focus:border-indigo-400/60'
                  : 'text-slate-800 placeholder:text-slate-400 bg-white border-slate-200 focus:border-indigo-400',
              )}
              rows={3}
              placeholder="Your answer…"
              value={form.answerText}
              onChange={(e) => setForm((p) => ({ ...p, answerText: e.target.value }))}
            />
          </div>
          <div>
            <label className={cn('text-xs font-medium uppercase tracking-wide mb-1.5 block', tc.t4)}>
              Scope
            </label>
            <div className="flex gap-2">
              {[
                { value: RecallAnswerScope.Standing, label: 'Standing (Global)', desc: 'Used for all companies' },
                { value: RecallAnswerScope.Company, label: 'Company-specific', desc: 'Only for one company' },
              ].map((opt) => (
                <button
                  key={opt.value}
                  onClick={() => setForm((p) => ({ ...p, scope: opt.value }))}
                  className={cn(
                    'flex-1 px-3 py-2.5 rounded-xl text-xs border transition-all cursor-pointer text-left',
                    form.scope === opt.value ? tc.filterActive : tc.filterInactive,
                  )}
                >
                  <p className="font-semibold">{opt.label}</p>
                  <p className="text-[10px] opacity-75 mt-0.5">{opt.desc}</p>
                </button>
              ))}
            </div>
          </div>
          {form.scope === RecallAnswerScope.Company && (
            <Input
              label="Company Name"
              value={form.companyName}
              onChange={(e) => setForm((p) => ({ ...p, companyName: e.target.value }))}
              placeholder="Databricks"
            />
          )}
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" size="sm" onClick={() => setShowAdd(false)}>
              Cancel
            </Button>
            <Button
              size="sm"
              loading={createAnswer.isPending}
              disabled={!form.questionLabel.trim() || !form.answerText.trim()}
              onClick={() =>
                createAnswer.mutate(
                  {
                    questionLabel: form.questionLabel.trim(),
                    answerText: form.answerText.trim(),
                    scope: form.scope,
                    companyName: form.scope === RecallAnswerScope.Company ? form.companyName.trim() : null,
                  },
                  {
                    onSuccess: () => {
                      setShowAdd(false);
                      setForm({
                        questionLabel: '',
                        answerText: '',
                        companyName: '',
                        scope: RecallAnswerScope.Standing,
                      });
                      toast({ message: 'Saved answer to vault', variant: 'success' });
                    },
                  },
                )
              }
            >
              Save Answer
            </Button>
          </div>
        </div>
      </Modal>
    </PageShell>
  );
}
