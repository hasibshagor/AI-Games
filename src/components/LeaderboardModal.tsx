import { useEffect, useState } from 'react';
import {
  AlertCircle,
  Check,
  Crown,
  Loader2,
  Pencil,
  Trophy,
  X,
} from 'lucide-react';
import {
  MAX_DISPLAY_NAME_LENGTH,
  validateDisplayName,
  type LeaderboardEntry,
} from '../game/leaderboardStore';

interface LeaderboardModalProps {
  open: boolean;
  onClose: () => void;
  entries: LeaderboardEntry[];
  loading: boolean;
  error: string | null;
  currentUid: string | null;
  currentDisplayName: string | null;
  currentBestScore: number | null;
  onUpdateDisplayName: (newName: string) => Promise<void>;
}

export function LeaderboardModal({
  open,
  onClose,
  entries,
  loading,
  error,
  currentUid,
  currentDisplayName,
  currentBestScore,
  onUpdateDisplayName,
}: LeaderboardModalProps) {
  const [editingName, setEditingName] = useState(false);
  const [draftName, setDraftName] = useState(currentDisplayName ?? '');
  const [savingName, setSavingName] = useState(false);
  const [nameError, setNameError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      setEditingName(false);
      setNameError(null);
      return;
    }
    setDraftName(currentDisplayName ?? '');
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, currentDisplayName, onClose]);

  if (!open) return null;

  const handleSaveName = async (e: React.FormEvent) => {
    e.preventDefault();
    setNameError(null);
    setSavingName(true);
    try {
      const cleaned = validateDisplayName(draftName);
      await onUpdateDisplayName(cleaned);
      setEditingName(false);
    } catch (err) {
      setNameError(err instanceof Error ? err.message : 'Unable to update display name.');
    } finally {
      setSavingName(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-black/55 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="leaderboard-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-xl border border-slate-200 bg-white p-6 text-slate-900 shadow-2xl dark:border-emerald-900/70 dark:bg-[#0e2016] dark:text-stone-100"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-200 pb-4 dark:border-emerald-950/90">
          <div className="flex items-center gap-2.5">
            <Trophy className="h-5 w-5 text-amber-500 dark:text-amber-400" aria-hidden="true" />
            <div>
              <h2
                id="leaderboard-title"
                className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-stone-50"
              >
                Global Leaderboard
              </h2>
              <p className="text-xs text-slate-500 dark:text-stone-400">
                Top 10 high scores worldwide · Live updates
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close leaderboard"
            className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200 text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600 dark:border-emerald-900/70 dark:text-stone-300 dark:hover:bg-emerald-950/60 dark:hover:text-stone-100 cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Current Player Identity & Editable Display Name */}
        <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-3.5 dark:border-emerald-950/90 dark:bg-[#09150e]">
          {!editingName ? (
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-xs text-slate-500 dark:text-stone-400">
                  Your Player Identity
                </div>
                <div className="mt-0.5 flex items-baseline gap-2.5">
                  <span className="truncate text-sm font-semibold text-slate-900 dark:text-stone-100">
                    {currentDisplayName ?? 'Unregistered Player'}
                  </span>
                  {currentBestScore !== null && (
                    <span className="font-mono-tabular text-xs font-medium text-emerald-700 dark:text-emerald-400">
                      Best: {currentBestScore}
                    </span>
                  )}
                </div>
              </div>
              {currentUid && (
                <button
                  type="button"
                  onClick={() => {
                    setDraftName(currentDisplayName ?? '');
                    setNameError(null);
                    setEditingName(true);
                  }}
                  className="inline-flex min-h-[34px] shrink-0 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:border-emerald-900/80 dark:bg-[#13291c] dark:text-stone-200 dark:hover:bg-[#183323] whitespace-nowrap cursor-pointer"
                >
                  <Pencil className="h-3 w-3" aria-hidden="true" />
                  <span>Edit Name</span>
                </button>
              )}
            </div>
          ) : (
            <form onSubmit={handleSaveName} className="space-y-2.5">
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  maxLength={MAX_DISPLAY_NAME_LENGTH}
                  value={draftName}
                  disabled={savingName}
                  onChange={(e) => setDraftName(e.target.value)}
                  placeholder="Enter new display name"
                  className="h-9 min-w-0 flex-1 rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-emerald-800 dark:bg-[#0e2016] dark:text-stone-100"
                />
                <button
                  type="submit"
                  disabled={savingName}
                  className="inline-flex h-9 shrink-0 items-center gap-1 rounded-md bg-emerald-600 px-3 text-xs font-semibold text-white transition-colors hover:bg-emerald-500 disabled:opacity-50 cursor-pointer"
                >
                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{savingName ? 'Saving...' : 'Save'}</span>
                </button>
                <button
                  type="button"
                  disabled={savingName}
                  onClick={() => {
                    setEditingName(false);
                    setNameError(null);
                  }}
                  className="inline-flex h-9 shrink-0 items-center rounded-md border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-stone-700 dark:bg-stone-900/60 dark:text-stone-200 cursor-pointer"
                >
                  Cancel
                </button>
              </div>
              {nameError && (
                <p className="text-xs font-medium text-red-600 dark:text-red-400">
                  {nameError}
                </p>
              )}
            </form>
          )}
        </div>

        {/* Leaderboard List */}
        <div className="mt-4">
          {loading && (
            <div className="flex flex-col items-center justify-center py-10 text-slate-500 dark:text-stone-400">
              <Loader2 className="h-6 w-6 animate-spin text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
              <p className="mt-2.5 text-xs font-medium">Loading global rankings...</p>
            </div>
          )}

          {!loading && error && (
            <div className="flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 p-4 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-300">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <div>
                <div className="font-semibold">Unable to load leaderboard</div>
                <p className="mt-0.5 opacity-90">{error}</p>
              </div>
            </div>
          )}

          {!loading && !error && entries.length === 0 && (
            <div className="rounded-lg border border-dashed border-slate-300 py-10 text-center dark:border-emerald-900/70">
              <p className="text-sm font-medium text-slate-700 dark:text-stone-300">
                No scores recorded yet
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-stone-400">
                Complete a 60-second round to claim the #1 spot.
              </p>
            </div>
          )}

          {!loading && !error && entries.length > 0 && (
            <div className="space-y-2">
              {entries.map((entry, idx) => {
                const rank = idx + 1;
                const isSelf = currentUid !== null && entry.uid === currentUid;

                let rowClass =
                  'border-slate-200 bg-white dark:border-emerald-950/80 dark:bg-[#11261a]';
                let rankClass =
                  'bg-slate-100 text-slate-600 dark:bg-[#09150e] dark:text-stone-400';
                let scoreClass = 'text-slate-900 dark:text-stone-100';

                if (rank === 1) {
                  rowClass =
                    'border-amber-400/80 bg-amber-50/90 shadow-sm dark:border-amber-500/60 dark:bg-amber-950/30';
                  rankClass =
                    'bg-amber-400 text-amber-950 dark:bg-amber-500 dark:text-amber-950';
                  scoreClass = 'text-amber-700 dark:text-amber-300';
                } else if (rank === 2) {
                  rowClass =
                    'border-slate-300 bg-slate-100/90 dark:border-slate-500/50 dark:bg-slate-800/40';
                  rankClass =
                    'bg-slate-300 text-slate-800 dark:bg-slate-400 dark:text-slate-950';
                  scoreClass = 'text-slate-700 dark:text-slate-200';
                } else if (rank === 3) {
                  rowClass =
                    'border-orange-300/80 bg-orange-50/80 dark:border-amber-700/60 dark:bg-orange-950/25';
                  rankClass =
                    'bg-orange-300 text-orange-950 dark:bg-amber-700 dark:text-amber-50';
                  scoreClass = 'text-orange-800 dark:text-amber-400';
                }

                return (
                  <div
                    key={entry.uid}
                    className={`flex items-center justify-between gap-3 rounded-lg border px-3.5 py-2.5 transition-colors ${rowClass} ${
                      isSelf ? 'ring-1 ring-emerald-500/70' : ''
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span
                        className={`font-mono-tabular flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-xs font-bold ${rankClass}`}
                      >
                        {rank}
                      </span>

                      <div className="flex min-w-0 items-center gap-2">
                        {rank === 1 && (
                          <Crown
                            className="h-4 w-4 shrink-0 text-amber-500 dark:text-amber-400"
                            aria-label="First place crown"
                          />
                        )}
                        <span className="truncate text-sm font-semibold text-slate-900 dark:text-stone-100">
                          {entry.displayName}
                        </span>
                        {isSelf && (
                          <span className="shrink-0 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                            (You)
                          </span>
                        )}
                      </div>
                    </div>

                    <div className={`font-mono-tabular shrink-0 text-base font-bold ${scoreClass}`}>
                      {entry.bestScore}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="mt-5 flex justify-end border-t border-slate-200 pt-4 dark:border-emerald-950/90">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex min-h-[42px] items-center justify-center rounded-lg bg-slate-900 px-6 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-slate-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 whitespace-nowrap cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
