import { CheckCircle2, ExternalLink, FileText, Hand, ShieldCheck, X } from 'lucide-react';
import { useLedgerReceipt, useLedgerTransitions, useStartAssistedFill } from '../../api/hooks';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { useTheme } from '../../lib/theme';
import { useToast } from '../../lib/toast';
import { cn, formatRelative } from '../../lib/utils';
import { ApplicationLifecycleStage, type ApplicationTrackerEntry } from '../../types';

export function SubmissionReceiptDrawer({
  entry,
  onClose,
}: {
  entry: ApplicationTrackerEntry | null;
  onClose: () => void;
}) {
  const { theme } = useTheme();
  const isDark = theme === 'dark';
  const toast = useToast();

  const { data: receipt, isLoading: receiptLoading } = useLedgerReceipt(
    entry?.applicationTrackerEntryId ?? null,
  );
  const { data: transitions = [] } = useLedgerTransitions(
    entry?.applicationTrackerEntryId ?? null,
  );
  const assistedFill = useStartAssistedFill();

  if (!entry) return null;

  const canAssistedFill =
    entry.currentLifecycleStage === ApplicationLifecycleStage.NeedsReview ||
    entry.currentLifecycleStage === ApplicationLifecycleStage.Queued ||
    entry.currentLifecycleStage === ApplicationLifecycleStage.DraftReady;

  const handleAssistedFill = () => {
    assistedFill.mutate(
      { candidateProfileId: entry.candidateProfileId, jobListingId: entry.jobListingId },
      {
        onSuccess: () =>
          toast({
            message: `Opened Assisted Fill browser for ${entry.companyName} — complete & submit when ready`,
            variant: 'success',
          }),
        onError: (err) =>
          toast({ message: `Assisted Fill failed: ${(err as Error).message}`, variant: 'error' }),
      },
    );
  };

  return (
    <>
      <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-40" onClick={onClose} />
      <div
        className={cn(
          'fixed right-0 top-0 h-full w-full sm:w-[540px] flex flex-col z-50 border-l',
          isDark
            ? 'bg-[#0b1212] border-white/[0.08] text-slate-100'
            : 'bg-[#eef3f1] border-teal-200/70 text-slate-900 shadow-2xl',
        )}
      >
        {/* Header */}
        <div
          className={cn(
            'flex items-start justify-between gap-3 px-6 py-4 border-b',
            isDark ? 'border-white/[0.08]' : 'border-teal-200/60',
          )}
        >
          <div className="min-w-0">
            <p className="text-[11px] font-bold uppercase tracking-wider text-teal-500">
              Application Receipt & Journey
            </p>
            <h2 className="text-base font-bold truncate mt-0.5">{entry.jobTitle}</h2>
            <p className={cn('text-xs truncate', isDark ? 'text-slate-400' : 'text-slate-600')}>
              {entry.companyName} · {entry.currentLifecycleStage}
            </p>
          </div>
          <button
            onClick={onClose}
            className={cn(
              'p-1.5 rounded-lg cursor-pointer',
              isDark ? 'hover:bg-white/10 text-slate-400' : 'hover:bg-slate-200 text-slate-500',
            )}
          >
            <X size={16} />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {/* Quick Actions */}
          <div className="flex flex-wrap gap-2">
            {entry.applyUrl && (
              <a
                href={entry.applyUrl}
                target="_blank"
                rel="noopener noreferrer"
                className={cn(
                  'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border',
                  isDark
                    ? 'bg-white/5 border-white/10 text-slate-200 hover:bg-white/10'
                    : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50',
                )}
              >
                <ExternalLink size={12} /> Open Posting
              </a>
            )}
            {canAssistedFill && (
              <Button size="sm" loading={assistedFill.isPending} onClick={handleAssistedFill}>
                <Hand size={13} /> Assisted Fill (Open Browser)
              </Button>
            )}
          </div>

          {entry.notes && (
            <div
              className={cn(
                'rounded-2xl p-3.5 border text-xs',
                isDark ? 'bg-white/[0.03] border-white/[0.08] text-slate-300' : 'bg-white border-teal-100 text-slate-700',
              )}
            >
              <p className="font-semibold mb-1">Latest Note</p>
              <p className="leading-relaxed">{entry.notes}</p>
            </div>
          )}

          {/* Receipt summary */}
          <div
            className={cn(
              'rounded-2xl p-4 border space-y-3',
              isDark ? 'bg-white/[0.03] border-white/[0.08]' : 'bg-white border-teal-100',
            )}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-bold">
                <ShieldCheck size={15} className="text-teal-500" />
                <span>Submission Receipt</span>
              </div>
              {receipt && (
                <Badge variant={receipt.policyDecision === 'READY_TO_SUBMIT' ? 'success' : 'warning'}>
                  {receipt.policyDecision}
                </Badge>
              )}
            </div>

            {receiptLoading ? (
              <p className="text-xs opacity-60">Loading receipt…</p>
            ) : !receipt ? (
              <p className="text-xs opacity-70">
                No automated receipt recorded yet (created manually or not yet filled by Pilot).
              </p>
            ) : (
              <>
                <div className="flex flex-wrap gap-3 text-xs opacity-80">
                  {receipt.resumeFilename && (
                    <span className="inline-flex items-center gap-1">
                      <FileText size={12} /> {receipt.resumeFilename}
                    </span>
                  )}
                  <span className="font-mono-num">Hash: {receipt.submissionHash}</span>
                </div>

                {receipt.filledQa.length > 0 && (
                  <div className="space-y-2 pt-2 border-t border-white/10">
                    <p className="text-[11px] font-bold uppercase tracking-wider opacity-60">
                      Filled Questions ({receipt.filledQa.length})
                    </p>
                    <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                      {receipt.filledQa.map((qa, i) => (
                        <div
                          key={`${qa.fieldLabel}-${i}`}
                          className={cn(
                            'rounded-xl p-2.5 text-xs border',
                            isDark ? 'bg-black/20 border-white/5' : 'bg-slate-50 border-slate-100',
                          )}
                        >
                          <div className="flex items-center justify-between gap-2 mb-0.5">
                            <span className="font-semibold truncate">{qa.fieldLabel}</span>
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-teal-500/15 text-teal-500 font-mono-num flex-shrink-0">
                              {qa.provenance}
                            </span>
                          </div>
                          <p className="opacity-85 break-words">{qa.answer || '—'}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>

          {/* Journey Timeline */}
          <div
            className={cn(
              'rounded-2xl p-4 border space-y-3',
              isDark ? 'bg-white/[0.03] border-white/[0.08]' : 'bg-white border-teal-100',
            )}
          >
            <p className="text-xs font-bold flex items-center gap-2">
              <CheckCircle2 size={14} className="text-teal-500" />
              Stage Timeline ({transitions.length})
            </p>
            {transitions.length === 0 ? (
              <p className="text-xs opacity-60">Created {formatRelative(entry.createdAtUtc)}.</p>
            ) : (
              <div className="space-y-2.5">
                {transitions.map((t) => (
                  <div key={t.transitionId} className="text-xs border-l-2 border-teal-500/40 pl-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold">
                        {t.previousLifecycleStage ? `${t.previousLifecycleStage} → ` : ''}
                        {t.newLifecycleStage}
                      </span>
                      <span className="text-[11px] opacity-60">{formatRelative(t.transitionedAtUtc)}</span>
                    </div>
                    {t.note && <p className="opacity-75 mt-0.5">{t.note}</p>}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </>
  );
}
