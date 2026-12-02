import { useState } from 'react';
import { Bot, Compass, ExternalLink, Filter } from 'lucide-react';
import { useEnqueueJob, useMatches, useProfiles, useVigilSettings } from '../api/hooks';
import { PageShell, TopBar, EmptyState, LoadingSpinner } from '../components/layout/Sidebar';
import { Button } from '../components/ui/Button';
import { cn, scoreBg } from '../lib/utils';
import type { CompassMatch } from '../types';

export function Matches() {
  const { data: profiles } = useProfiles();
  const profileId = profiles?.[0]?.candidateProfileId ?? '';
  const { data: result, isLoading } = useMatches(profileId);
  const enqueue = useEnqueueJob();
  const { data: vigilSettings } = useVigilSettings();
  const [minScore, setMinScore] = useState(0);
  const [enqueuedIds, setEnqueuedIds] = useState<Set<string>>(new Set());

  const matches = (result?.matches ?? []).filter((m) => m.matchScore >= minScore);

  const handleEnqueue = (match: CompassMatch) => {
    if (!profileId) return;
    enqueue.mutate({
      candidateProfileId: profileId,
      jobListingId: match.jobListingId,
      companyName: match.companyName,
      jobTitle: match.jobTitle,
      applyUrl: match.applyUrl,
      fitScore: match.matchScore,
    }, {
      onSuccess: () => setEnqueuedIds((prev) => new Set([...prev, match.jobListingId])),
    });
  };

  if (!profileId) {
    return (
      <PageShell>
        <EmptyState icon={Compass} title="No profile" body="Create a profile to see matched jobs." />
      </PageShell>
    );
  }

  return (
    <PageShell>
      <TopBar
        title="Compass Matches"
        subtitle={result ? `${result.totalPassed} matches from ${result.totalJobsScanned} jobs scanned` : 'AI-powered job matching'}
      />

      {/* Stats bar */}
      {result && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-6">
          {[
            { label: 'Jobs Scanned', value: result.totalJobsScanned, color: 'text-slate-300' },
            { label: 'Matched', value: result.totalPassed, color: 'text-indigo-400' },
            { label: 'High Score (80+)', value: matches.filter((m) => m.matchScore >= 80).length, color: 'text-emerald-400' },
            { label: 'Queued for Auto-Apply', value: enqueuedIds.size, color: 'text-cyan-400' },
          ].map((s) => (
            <div key={s.label} className="glass rounded-xl p-3 text-center">
              <p className={cn('text-2xl font-bold', s.color)}>{s.value}</p>
              <p className="text-xs text-slate-500 mt-0.5">{s.label}</p>
            </div>
          ))}
        </div>
      )}

      {/* Filter bar */}
      <div className="flex flex-wrap items-center gap-3 mb-5 glass rounded-xl px-4 py-3">
        <Filter size={14} className="text-slate-500" />
        <span className="text-xs text-slate-400">Min score:</span>
        <div className="flex gap-2">
          {[0, 50, 70, 80, 90].map((s) => (
            <button
              key={s}
              onClick={() => setMinScore(s)}
              className={cn('px-3 py-1 rounded-lg text-xs border transition-all cursor-pointer', minScore === s ? 'bg-indigo-500/20 border-indigo-500/40 text-indigo-300' : 'border-white/10 text-slate-400 hover:text-slate-200')}
            >
              {s === 0 ? 'All' : `${s}+`}
            </button>
          ))}
        </div>
        <span className="ml-auto text-xs text-slate-500">{matches.length} results</span>
      </div>

      {isLoading ? (
        <LoadingSpinner />
      ) : matches.length === 0 ? (
        <EmptyState icon={Compass} title="No matches" body="Refresh job boards and re-run scoring to see matches." />
      ) : (
        <div className="space-y-2">
          {matches.map((match) => {
            const queued = enqueuedIds.has(match.jobListingId);
            return (
              <div key={match.jobListingId} className="glass rounded-xl p-4 border border-transparent hover:border-indigo-500/15 transition-all">
                <div className="flex items-start gap-4">
                  {/* Score ring */}
                  <div className={cn('w-14 h-14 rounded-xl flex items-center justify-center flex-shrink-0 border text-lg font-bold', scoreBg(match.matchScore))}>
                    {match.matchScore}
                  </div>

                  <div className="flex-1 min-w-0">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <p className="text-sm font-semibold text-white">{match.jobTitle}</p>
                        <p className="text-sm text-indigo-400 mt-0.5">{match.companyName}</p>
                        <p className="text-xs text-slate-500 mt-1">📍 {match.locationText || 'Remote'}{match.departmentName ? ` · ${match.departmentName}` : ''}</p>
                      </div>
                      <div className="flex items-center gap-2 flex-shrink-0">
                        <a href={match.applyUrl} target="_blank" rel="noopener noreferrer">
                          <Button variant="ghost" size="sm"><ExternalLink size={12} /></Button>
                        </a>
                        {vigilSettings?.enabled ? (
                          <Button
                            size="sm"
                            variant={queued ? 'secondary' : 'primary'}
                            disabled={queued}
                            loading={enqueue.isPending}
                            onClick={() => handleEnqueue(match)}
                          >
                            <Bot size={12} />
                            {queued ? 'Queued' : 'Auto-Apply'}
                          </Button>
                        ) : (
                          <a href={match.applyUrl} target="_blank" rel="noopener noreferrer">
                            <Button size="sm" variant="secondary">Apply</Button>
                          </a>
                        )}
                      </div>
                    </div>

                    {/* Score breakdown */}
                    <div className="flex flex-wrap gap-3 mt-3">
                      {[
                        { label: 'Title', score: match.titleScore },
                        { label: 'Location', score: match.locationScore },
                        { label: 'Seniority', score: match.seniorityScore },
                      ].map((s) => (
                        <div key={s.label} className="flex items-center gap-1.5">
                          <span className="text-[10px] text-slate-500">{s.label}</span>
                          <div className="w-16 sm:w-24 h-1 rounded-full bg-white/10">
                            <div
                              className="h-full rounded-full transition-all"
                              style={{
                                width: `${s.score}%`,
                                background: s.score >= 80 ? '#10b981' : s.score >= 60 ? '#f59e0b' : '#ef4444',
                              }}
                            />
                          </div>
                          <span className="text-[10px] text-slate-400">{s.score}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </PageShell>
  );
}
