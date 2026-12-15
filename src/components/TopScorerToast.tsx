import { AnimatePresence, motion } from 'motion/react';
import { Crown } from 'lucide-react';

export interface TopScorerAlert {
  id: string;
  displayName: string;
  score: number;
}

interface TopScorerToastProps {
  alert: TopScorerAlert | null;
}

export function TopScorerToast({ alert }: TopScorerToastProps) {
  return (
    <div className="pointer-events-none fixed top-16 left-3 z-30 sm:left-4">
      <AnimatePresence>
        {alert && (
          <motion.div
            key={alert.id}
            initial={{ opacity: 0, x: -20, scale: 0.95 }}
            animate={{ opacity: 1, x: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8, scale: 0.96 }}
            transition={{ duration: 0.25, ease: 'easeOut' }}
            className="flex items-center gap-2.5 rounded-lg border border-amber-400/80 bg-white/95 px-3.5 py-2.5 text-slate-900 shadow-lg backdrop-blur-sm dark:border-amber-500/60 dark:bg-[#0e2016]/95 dark:text-stone-100"
            role="status"
            aria-live="polite"
          >
            <Crown className="h-4 w-4 shrink-0 text-amber-500 dark:text-amber-400" aria-hidden="true" />
            <div className="min-w-0 leading-tight">
              <div className="text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                New #1 Global Record
              </div>
              <div className="mt-0.5 flex items-baseline gap-1.5 text-xs">
                <span className="max-w-[140px] truncate font-semibold text-slate-900 dark:text-stone-100">
                  {alert.displayName}
                </span>
                <span className="font-mono-tabular font-bold text-emerald-700 dark:text-emerald-300">
                  {alert.score} pts
                </span>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
