import { useEffect, useState } from 'react';
import { Check } from 'lucide-react';
import {
  CHARACTER_ROSTER,
  getRangerPreviewDataUrl,
} from '../game/characters';

interface CharacterSelectorProps {
  selectedCharacterId: string;
  onSelectCharacter: (characterId: string) => void;
  customFaceUrl: string | null;
}

export function CharacterSelector({
  selectedCharacterId,
  onSelectCharacter,
  customFaceUrl,
}: CharacterSelectorProps) {
  const [rangerPreview, setRangerPreview] = useState<string>('');

  useEffect(() => {
    let active = true;
    getRangerPreviewDataUrl(customFaceUrl).then((url) => {
      if (active) setRangerPreview(url);
    });
    return () => {
      active = false;
    };
  }, [customFaceUrl]);

  return (
    <div>
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-stone-100">
          Character Selection
        </h2>
        <span className="text-xs text-slate-500 dark:text-stone-400">
          Choose target character
        </span>
      </div>

      <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
        {CHARACTER_ROSTER.map((character) => {
          const isSelected = selectedCharacterId === character.id;
          const previewSrc =
            character.kind === 'sprite' ? character.spriteUrl : rangerPreview;

          return (
            <div
              key={character.id}
              className={`flex flex-col justify-between rounded-xl border p-3.5 transition-colors ${
                isSelected
                  ? 'border-emerald-600 bg-emerald-50/70 ring-2 ring-emerald-500/25 dark:border-emerald-500 dark:bg-emerald-950/55 dark:ring-emerald-400/25'
                  : 'border-slate-200 bg-slate-50/70 hover:border-slate-300 dark:border-emerald-950/90 dark:bg-[#09150e]/85 dark:hover:border-emerald-800/80'
              }`}
            >
              <div className="flex items-center gap-3.5">
                <div className="flex h-24 w-20 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-white/90 p-1.5 dark:border-emerald-900/60 dark:bg-[#102418]">
                  {previewSrc ? (
                    <img
                      src={previewSrc}
                      alt={character.name}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-contain"
                    />
                  ) : (
                    <div className="h-12 w-12 rounded-md bg-slate-200 dark:bg-emerald-900/40" />
                  )}
                </div>

                <div className="min-w-0 flex-1">
                  <div className="text-sm font-semibold text-slate-900 dark:text-stone-100 truncate">
                    {character.name}
                  </div>
                  <p className="mt-1 text-xs leading-snug text-slate-500 dark:text-stone-400">
                    {character.description}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => onSelectCharacter(character.id)}
                aria-pressed={isSelected}
                className={`mt-3 inline-flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-500 ${
                  isSelected
                    ? 'bg-emerald-600 text-white hover:bg-emerald-500'
                    : 'border border-slate-300 bg-white text-slate-800 hover:bg-slate-100 dark:border-emerald-800/80 dark:bg-[#13291c] dark:text-stone-100 dark:hover:bg-[#193524]'
                }`}
              >
                {isSelected && <Check className="h-3.5 w-3.5" aria-hidden="true" />}
                <span>{isSelected ? 'Selected' : 'Select Character'}</span>
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
