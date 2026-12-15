import { useState } from 'react';
import { Crosshair } from 'lucide-react';
import {
  MAX_DISPLAY_NAME_LENGTH,
  MIN_DISPLAY_NAME_LENGTH,
  validateDisplayName,
} from '../game/leaderboardStore';

interface PlayerNameModalProps {
  open: boolean;
  saving: boolean;
  errorMessage: string | null;
  onSubmit: (displayName: string) => Promise<void>;
}

export function PlayerNameModal({
  open,
  saving,
  errorMessage,
  onSubmit,
}: PlayerNameModalProps) {
  const [nameInput, setNameInput] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);

  if (!open) return null;

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    try {
      const cleaned = validateDisplayName(nameInput);
      await onSubmit(cleaned);
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Please enter a valid display name.');
    }
  };

  const combinedError = localError ?? errorMessage;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="player-name-title"
    >
      <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 text-slate-900 shadow-2xl dark:border-emerald-900/70 dark:bg-[#0e2016] dark:text-stone-100">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-emerald-100 text-emerald-700 dark:bg-emerald-900/50 dark:text-emerald-300">
            <Crosshair className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <h2
              id="player-name-title"
              className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-stone-50"
            >
              Enter Display Name
            </h2>
            <p className="text-xs text-slate-500 dark:text-stone-400">
              Shown on the Global Leaderboard · No email or account required
            </p>
          </div>
        </div>

        <form onSubmit={handleFormSubmit} className="mt-5 space-y-4">
          <div>
            <label
              htmlFor="initial-player-name"
              className="block text-xs font-medium text-slate-700 dark:text-stone-300"
            >
              Player Name ({MIN_DISPLAY_NAME_LENGTH}–{MAX_DISPLAY_NAME_LENGTH} characters)
            </label>
            <input
              id="initial-player-name"
              type="text"
              autoFocus
              maxLength={MAX_DISPLAY_NAME_LENGTH}
              value={nameInput}
              disabled={saving}
              onChange={(e) => {
                setNameInput(e.target.value);
                if (localError) setLocalError(null);
              }}
              placeholder="e.g. ForestHawk"
              className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none dark:border-emerald-900/80 dark:bg-[#09150e] dark:text-stone-100 dark:placeholder:text-stone-500"
            />
          </div>

          {combinedError && (
            <p className="text-xs font-medium text-red-600 dark:text-red-400">
              {combinedError}
            </p>
          )}

          <button
            type="submit"
            disabled={saving}
            className="inline-flex min-h-[44px] w-full items-center justify-center rounded-lg bg-emerald-600 px-6 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-500 disabled:opacity-60 cursor-pointer"
          >
            {saving ? 'Saving Identity...' : 'Continue to Game'}
          </button>
        </form>
      </div>
    </div>
  );
}
