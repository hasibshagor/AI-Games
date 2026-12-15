import { useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Check,
  LogIn,
  LogOut,
  Moon,
  Music,
  RotateCcw,
  Sun,
  Trash2,
  Upload,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  cropAndFormatFaceFile,
  getDefaultMascotPreviewDataUrl,
} from '../game/faceTexture';
import type { EnvironmentMode } from '../game/BorderWatchScene';
import {
  removeCustomMusicFromCloud,
  saveCustomMusicToCloud,
  validateAndNormalizeAudioFile,
  type ActiveCustomMusicMetadata,
} from '../game/customMusicStore';
import { soundEngine } from '../game/sound';
import { CharacterSelector } from './CharacterSelector';

export type UiTheme = 'light' | 'dark';

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
  selectedCharacterId: string;
  onSelectCharacter: (characterId: string) => void;
  envMode: EnvironmentMode;
  onEnvModeChange: (mode: EnvironmentMode) => void;
  uiTheme: UiTheme;
  onUiThemeChange: (theme: UiTheme) => void;
  customFaceUrl: string | null;
  onCustomFaceChange: (dataUrl: string | null) => void;
  musicEnabled: boolean;
  onMusicEnabledChange: (enabled: boolean) => void;
  musicVolume: number;
  onMusicVolumeChange: (volume: number) => void;
  sfxEnabled: boolean;
  onSfxEnabledChange: (enabled: boolean) => void;
  adminUser: User | null;
  isAdmin: boolean;
  authChecking: boolean;
  activeCustomMusic: ActiveCustomMusicMetadata;
  onAdminSignIn: () => Promise<void>;
  onAdminSignOut: () => Promise<void>;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function SettingsModal({
  open,
  onClose,
  selectedCharacterId,
  onSelectCharacter,
  envMode,
  onEnvModeChange,
  uiTheme,
  onUiThemeChange,
  customFaceUrl,
  onCustomFaceChange,
  musicEnabled,
  onMusicEnabledChange,
  musicVolume,
  onMusicVolumeChange,
  sfxEnabled,
  onSfxEnabledChange,
  adminUser,
  isAdmin,
  authChecking,
  activeCustomMusic,
  onAdminSignIn,
  onAdminSignOut,
}: SettingsModalProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const musicInputRef = useRef<HTMLInputElement | null>(null);
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);

  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);

  const [stagedMusicFile, setStagedMusicFile] = useState<File | null>(null);
  const [stagedPreviewUrl, setStagedPreviewUrl] = useState<string | null>(null);
  const [musicError, setMusicError] = useState<string | null>(null);
  const [musicStatus, setMusicStatus] = useState<string | null>(null);
  const [musicSaving, setMusicSaving] = useState(false);
  const [musicProgress, setMusicProgress] = useState(0);
  const [musicRemoving, setMusicRemoving] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const defaultFacePreview = useMemo(() => {
    if (typeof document === 'undefined') return '';
    return getDefaultMascotPreviewDataUrl();
  }, []);

  const clearStagedMusic = () => {
    if (previewAudioRef.current) {
      previewAudioRef.current.pause();
      previewAudioRef.current.currentTime = 0;
    }
    soundEngine.setPreviewDucking(false);
    setStagedPreviewUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
    setStagedMusicFile(null);
  };

  useEffect(() => {
    if (!open) {
      setUploadError(null);
      setMusicError(null);
      setMusicStatus(null);
      setAuthError(null);
      clearStagedMusic();
      return;
    }
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  useEffect(() => {
    return () => {
      soundEngine.setPreviewDucking(false);
    };
  }, []);

  if (!open) return null;

  const handleFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setUploadError(null);
    setUploading(true);
    try {
      const croppedDataUrl = await cropAndFormatFaceFile(file);
      onCustomFaceChange(croppedDataUrl);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Failed to load image.');
    } finally {
      setUploading(false);
    }
  };

  const handleMusicFileSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setMusicError(null);
    setMusicStatus(null);
    try {
      validateAndNormalizeAudioFile(file);
      if (previewAudioRef.current) {
        previewAudioRef.current.pause();
      }
      soundEngine.setPreviewDucking(false);
      setStagedPreviewUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return URL.createObjectURL(file);
      });
      setStagedMusicFile(file);
    } catch (err) {
      setMusicError(err instanceof Error ? err.message : 'Invalid audio file.');
    }
  };

  const handleSaveCustomMusic = async () => {
    if (!stagedMusicFile || !adminUser || !isAdmin) return;
    setMusicError(null);
    setMusicStatus(null);
    setMusicSaving(true);
    setMusicProgress(5);
    try {
      if (previewAudioRef.current) {
        previewAudioRef.current.pause();
      }
      soundEngine.setPreviewDucking(false);

      const saved = await saveCustomMusicToCloud(stagedMusicFile, adminUser, (pct) => {
        setMusicProgress(pct);
      });
      clearStagedMusic();
      setMusicStatus(`Applied "${saved.fileName}" for all players.`);
    } catch (err) {
      setMusicError(
        err instanceof Error
          ? err.message
          : 'Failed to upload custom background music. Please try again.'
      );
    } finally {
      setMusicSaving(false);
      setMusicProgress(0);
    }
  };

  const handleRemoveCustomMusic = async () => {
    if (!adminUser || !isAdmin) return;
    setMusicError(null);
    setMusicStatus(null);
    setMusicRemoving(true);
    try {
      await removeCustomMusicFromCloud(adminUser);
      clearStagedMusic();
      setMusicStatus('Restored default forest background music.');
    } catch (err) {
      setMusicError(
        err instanceof Error ? err.message : 'Failed to remove custom background music.'
      );
    } finally {
      setMusicRemoving(false);
    }
  };

  const handleAdminSignInClick = async () => {
    setAuthError(null);
    try {
      await onAdminSignIn();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Sign in failed.');
    }
  };

  const previewSrc = customFaceUrl ?? defaultFacePreview;
  const volumePercent = Math.round(musicVolume * 100);

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-black/55 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-xl border border-slate-200 bg-white p-6 text-slate-900 shadow-2xl dark:border-emerald-900/70 dark:bg-[#0e2016] dark:text-stone-100"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-200 pb-4 dark:border-emerald-950/90">
          <h2
            id="settings-title"
            className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-stone-50"
          >
            Settings
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200 text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600 dark:border-emerald-900/70 dark:text-stone-300 dark:hover:bg-emerald-950/60 dark:hover:text-stone-100 cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="divide-y divide-slate-200 dark:divide-emerald-950/90">
          {/* 0. Character Selection */}
          <section className="py-5">
            <CharacterSelector
              selectedCharacterId={selectedCharacterId}
              onSelectCharacter={onSelectCharacter}
              customFaceUrl={customFaceUrl}
            />
          </section>

          {/* 1. Character Face Customization */}
          <section className="py-5">
            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-4">
                <div className="h-14 w-14 shrink-0 overflow-hidden rounded-full border border-slate-300 bg-slate-100 dark:border-emerald-800 dark:bg-[#142b1d]">
                  {previewSrc ? (
                    <img
                      src={previewSrc}
                      alt="Target character face preview"
                      className="h-full w-full object-cover"
                    />
                  ) : null}
                </div>
                <div>
                  <div className="text-sm font-semibold text-slate-900 dark:text-stone-100">
                    Ranger Custom Face
                  </div>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-stone-400">
                    {customFaceUrl ? 'Custom image active' : 'Default mascot'} · PNG, JPG, WEBP
                  </p>
                </div>
              </div>
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-3">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={handleFileSelected}
              />
              <button
                type="button"
                disabled={uploading}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-emerald-500 disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-500 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{uploading ? 'Processing...' : 'Upload Face'}</span>
              </button>

              <button
                type="button"
                disabled={!customFaceUrl}
                onClick={() => {
                  setUploadError(null);
                  onCustomFaceChange(null);
                }}
                className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-45 dark:border-stone-700 dark:bg-stone-900/60 dark:text-stone-200 dark:hover:bg-stone-800 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Reset to Default</span>
              </button>
            </div>

            {uploadError && (
              <p className="mt-2.5 text-xs font-medium text-red-600 dark:text-red-400">
                {uploadError}
              </p>
            )}
          </section>

          {/* 2. Day / Night Environment & 3. Light / Dark UI Theme */}
          <section className="space-y-4 py-5">
            <div className="flex items-center justify-between gap-4">
              <div>
                <div className="text-sm font-semibold text-slate-900 dark:text-stone-100">
                  Forest Environment
                </div>
                <p className="text-xs text-slate-500 dark:text-stone-400">
                  Daylight clearing or moonlit night watch
                </p>
              </div>

              <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-[#09150e]">
                <button
                  type="button"
                  onClick={() => onEnvModeChange('day')}
                  className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    envMode === 'day'
                      ? 'bg-white text-slate-900 shadow-sm dark:bg-emerald-700 dark:text-white'
                      : 'text-slate-600 hover:text-slate-900 dark:text-stone-400 dark:hover:text-stone-200'
                  }`}
                >
                  <Sun className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Day</span>
                </button>
                <button
                  type="button"
                  onClick={() => onEnvModeChange('night')}
                  className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    envMode === 'night'
                      ? 'bg-white text-slate-900 shadow-sm dark:bg-emerald-700 dark:text-white'
                      : 'text-slate-600 hover:text-slate-900 dark:text-stone-400 dark:hover:text-stone-200'
                  }`}
                >
                  <Moon className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Night</span>
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between gap-4">
              <div>
                <div className="text-sm font-semibold text-slate-900 dark:text-stone-100">
                  Interface Theme
                </div>
                <p className="text-xs text-slate-500 dark:text-stone-400">
                  Light or dark menus and scoreboard
                </p>
              </div>

              <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-[#09150e]">
                <button
                  type="button"
                  onClick={() => onUiThemeChange('light')}
                  className={`inline-flex min-h-[36px] items-center rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    uiTheme === 'light'
                      ? 'bg-white text-slate-900 shadow-sm dark:bg-emerald-700 dark:text-white'
                      : 'text-slate-600 hover:text-slate-900 dark:text-stone-400 dark:hover:text-stone-200'
                  }`}
                >
                  Light
                </button>
                <button
                  type="button"
                  onClick={() => onUiThemeChange('dark')}
                  className={`inline-flex min-h-[36px] items-center rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    uiTheme === 'dark'
                      ? 'bg-white text-slate-900 shadow-sm dark:bg-emerald-700 dark:text-white'
                      : 'text-slate-600 hover:text-slate-900 dark:text-stone-400 dark:hover:text-stone-200'
                  }`}
                >
                  Dark
                </button>
              </div>
            </div>
          </section>

          {/* 4. Background Music, Volume & Sound Effects */}
          <section className="space-y-4 py-5">
            <div className="flex items-center justify-between gap-4">
              <div>
                <div className="text-sm font-semibold text-slate-900 dark:text-stone-100">
                  Background Music
                </div>
                <p className="text-xs text-slate-500 dark:text-stone-400">
                  Calm forest breeze and ambient synth
                </p>
              </div>

              <button
                type="button"
                onClick={() => onMusicEnabledChange(!musicEnabled)}
                aria-pressed={musicEnabled}
                className={`inline-flex min-h-[38px] min-w-[76px] items-center justify-center rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  musicEnabled
                    ? 'bg-emerald-600 text-white hover:bg-emerald-500'
                    : 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 dark:border-stone-700 dark:bg-stone-900/60 dark:text-stone-300 dark:hover:bg-stone-800'
                }`}
              >
                {musicEnabled ? 'On' : 'Off'}
              </button>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <label
                  htmlFor="music-volume-slider"
                  className="font-medium text-slate-700 dark:text-stone-300"
                >
                  Music Volume
                </label>
                <span className="font-mono-tabular font-semibold text-slate-900 dark:text-stone-100">
                  {volumePercent}%
                </span>
              </div>
              <input
                id="music-volume-slider"
                type="range"
                min={0}
                max={100}
                value={volumePercent}
                disabled={!musicEnabled}
                onChange={(e) => onMusicVolumeChange(Number(e.target.value) / 100)}
                className="h-2 w-full cursor-pointer accent-emerald-600 disabled:cursor-not-allowed disabled:opacity-45"
              />
            </div>

            <div className="flex items-center justify-between gap-4 pt-1">
              <div>
                <div className="text-sm font-semibold text-slate-900 dark:text-stone-100">
                  Sound Effects
                </div>
                <p className="text-xs text-slate-500 dark:text-stone-400">
                  Rifle shots, hit chimes, and timer cues
                </p>
              </div>

              <button
                type="button"
                onClick={() => onSfxEnabledChange(!sfxEnabled)}
                aria-pressed={sfxEnabled}
                className={`inline-flex min-h-[38px] min-w-[76px] items-center justify-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  sfxEnabled
                    ? 'bg-emerald-600 text-white hover:bg-emerald-500'
                    : 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 dark:border-stone-700 dark:bg-stone-900/60 dark:text-stone-300 dark:hover:bg-stone-800'
                }`}
              >
                {sfxEnabled ? (
                  <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <VolumeX className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span>{sfxEnabled ? 'On' : 'Off'}</span>
              </button>
            </div>
          </section>

          {/* 5. Admin-Only Custom Background Music Management */}
          {isAdmin && (
            <section className="space-y-3 py-5">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <Music className="h-4 w-4 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                  <div className="text-sm font-semibold text-slate-900 dark:text-stone-100">
                    Custom Music
                  </div>
                </div>
                <span className="text-xs text-slate-500 dark:text-stone-400">
                  MP3, WAV, OGG · Max 10 MB
                </span>
              </div>

              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs dark:border-emerald-950/90 dark:bg-[#09150e]">
                <div className="text-slate-500 dark:text-stone-400">Active music</div>
                <div className="mt-0.5 truncate font-medium text-slate-900 dark:text-stone-100">
                  {activeCustomMusic.active && activeCustomMusic.fileName
                    ? `${activeCustomMusic.fileName} (${formatBytes(activeCustomMusic.sizeBytes)})`
                    : 'Default forest ambient music'}
                </div>
              </div>

              <input
                ref={musicInputRef}
                type="file"
                accept=".mp3,.wav,.ogg,audio/mpeg,audio/wav,audio/ogg"
                className="hidden"
                onChange={handleMusicFileSelected}
              />

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  disabled={musicSaving || musicRemoving}
                  onClick={() => musicInputRef.current?.click()}
                  className="inline-flex min-h-[38px] items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-50 disabled:opacity-50 dark:border-emerald-800/80 dark:bg-[#13291c] dark:text-stone-100 dark:hover:bg-[#183323] whitespace-nowrap cursor-pointer"
                >
                  <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>
                    {stagedMusicFile || activeCustomMusic.active ? 'Replace Track' : 'Upload Music'}
                  </span>
                </button>

                {activeCustomMusic.active && (
                  <button
                    type="button"
                    disabled={musicSaving || musicRemoving}
                    onClick={handleRemoveCustomMusic}
                    className="inline-flex min-h-[38px] items-center gap-2 rounded-lg border border-red-200 bg-white px-3.5 py-2 text-xs font-medium text-red-700 transition-colors hover:bg-red-50 disabled:opacity-50 dark:border-red-900/60 dark:bg-red-950/20 dark:text-red-300 dark:hover:bg-red-950/40 whitespace-nowrap cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{musicRemoving ? 'Removing...' : 'Restore Default'}</span>
                  </button>
                )}
              </div>

              {stagedMusicFile && stagedPreviewUrl && (
                <div className="space-y-3 rounded-lg border border-emerald-200 bg-emerald-50/70 p-3.5 dark:border-emerald-800/60 dark:bg-emerald-950/30">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="truncate font-semibold text-slate-900 dark:text-stone-100">
                      Preview: {stagedMusicFile.name}
                    </span>
                    <span className="shrink-0 font-mono-tabular text-slate-500 dark:text-stone-400">
                      {formatBytes(stagedMusicFile.size)}
                    </span>
                  </div>

                  <audio
                    ref={previewAudioRef}
                    controls
                    src={stagedPreviewUrl}
                    onPlay={() => soundEngine.setPreviewDucking(true)}
                    onPause={() => soundEngine.setPreviewDucking(false)}
                    onEnded={() => soundEngine.setPreviewDucking(false)}
                    className="h-9 w-full"
                  />

                  <div className="flex flex-wrap items-center gap-2.5">
                    <button
                      type="button"
                      disabled={musicSaving}
                      onClick={handleSaveCustomMusic}
                      className="inline-flex min-h-[38px] items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-emerald-500 disabled:opacity-60 whitespace-nowrap cursor-pointer"
                    >
                      <Check className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>
                        {musicSaving ? `Saving ${musicProgress}%...` : 'Save & Apply'}
                      </span>
                    </button>
                    <button
                      type="button"
                      disabled={musicSaving}
                      onClick={clearStagedMusic}
                      className="inline-flex min-h-[38px] items-center rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50 dark:border-stone-700 dark:bg-stone-900/60 dark:text-stone-200 dark:hover:bg-stone-800 whitespace-nowrap cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}

              {musicStatus && (
                <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
                  {musicStatus}
                </p>
              )}

              {musicError && (
                <p className="text-xs font-medium text-red-600 dark:text-red-400">
                  {musicError}
                </p>
              )}
            </section>
          )}
        </div>

        <div className="mt-2 flex items-center justify-between gap-3 border-t border-slate-200 pt-4 dark:border-emerald-950/90">
          <div className="min-w-0">
            {(!adminUser || adminUser.isAnonymous) && (
              <button
                type="button"
                disabled={authChecking}
                onClick={handleAdminSignInClick}
                className="inline-flex min-h-[36px] items-center gap-1.5 text-xs font-medium text-slate-400 transition-colors hover:text-slate-600 disabled:opacity-50 dark:text-stone-500 dark:hover:text-stone-300 whitespace-nowrap cursor-pointer"
              >
                <LogIn className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Admin Sign In</span>
              </button>
            )}

            {adminUser && !adminUser.isAnonymous && !isAdmin && (
              <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-stone-400">
                <span className="truncate">Signed in (player)</span>
                <button
                  type="button"
                  onClick={() => void onAdminSignOut()}
                  className="inline-flex items-center gap-1 font-medium text-slate-600 underline hover:text-slate-900 dark:text-stone-300 dark:hover:text-stone-100 whitespace-nowrap cursor-pointer"
                >
                  <LogOut className="h-3 w-3" aria-hidden="true" />
                  <span>Sign out</span>
                </button>
              </div>
            )}

            {adminUser && !adminUser.isAnonymous && isAdmin && (
              <button
                type="button"
                onClick={() => void onAdminSignOut()}
                className="inline-flex min-h-[36px] items-center gap-1.5 text-xs font-medium text-slate-500 transition-colors hover:text-slate-800 dark:text-stone-400 dark:hover:text-stone-200 whitespace-nowrap cursor-pointer"
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Sign out admin</span>
              </button>
            )}

            {authError && (
              <p className="mt-1 text-xs text-red-600 dark:text-red-400">{authError}</p>
            )}
          </div>

          <button
            type="button"
            onClick={onClose}
            className="inline-flex min-h-[42px] shrink-0 items-center justify-center rounded-lg bg-slate-900 px-6 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-slate-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 whitespace-nowrap cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
