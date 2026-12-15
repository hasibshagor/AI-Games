import { useCallback, useEffect, useRef, useState } from 'react';
import Phaser from 'phaser';
import type { User } from 'firebase/auth';
import { Pause, Play, RotateCcw, Settings, Trophy, Volume2 } from 'lucide-react';
import { CharacterSelector } from './components/CharacterSelector';
import { LeaderboardModal } from './components/LeaderboardModal';
import { PlayerNameModal } from './components/PlayerNameModal';
import { SettingsModal, type UiTheme } from './components/SettingsModal';
import { TopScorerToast, type TopScorerAlert } from './components/TopScorerToast';
import {
  checkIsAdminUser,
  signInAdminWithGoogle,
  signInPlayerAnonymously,
  signOutFirebase,
  subscribeToAuth,
} from './firebase';
import {
  BorderWatchScene,
  type EnvironmentMode,
  type GamePhase,
  type ScoreStats,
} from './game/BorderWatchScene';
import {
  CHARACTER_ROSTER,
  DEFAULT_CHARACTER_ID,
} from './game/characters';
import {
  subscribeToCustomMusic,
  type ActiveCustomMusicMetadata,
} from './game/customMusicStore';
import {
  fetchPlayerLeaderboardRecord,
  loadCachedPlayerProfile,
  saveCachedPlayerProfile,
  savePlayerDisplayName,
  submitCompletedRoundScore,
  subscribeToTopLeaderboard,
  type LeaderboardEntry,
} from './game/leaderboardStore';
import { soundEngine } from './game/sound';

const SETTINGS_STORAGE_KEY = 'border-watch-settings-v1';

interface StoredSettings {
  selectedCharacterId: string;
  envMode: EnvironmentMode;
  uiTheme: UiTheme;
  customFaceUrl: string | null;
  musicEnabled: boolean;
  musicVolume: number;
  sfxEnabled: boolean;
}

function loadStoredSettings(): StoredSettings {
  const defaults: StoredSettings = {
    selectedCharacterId: DEFAULT_CHARACTER_ID,
    envMode: 'day',
    uiTheme: 'dark',
    customFaceUrl: null,
    musicEnabled: true,
    musicVolume: 0.35,
    sfxEnabled: true,
  };
  if (typeof window === 'undefined') return defaults;
  try {
    const raw = window.localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<StoredSettings>;
    const validChar = CHARACTER_ROSTER.some((c) => c.id === parsed.selectedCharacterId)
      ? (parsed.selectedCharacterId as string)
      : DEFAULT_CHARACTER_ID;
    return {
      selectedCharacterId: validChar,
      envMode: parsed.envMode === 'night' ? 'night' : 'day',
      uiTheme: parsed.uiTheme === 'light' ? 'light' : 'dark',
      customFaceUrl: typeof parsed.customFaceUrl === 'string' ? parsed.customFaceUrl : null,
      musicEnabled: typeof parsed.musicEnabled === 'boolean' ? parsed.musicEnabled : true,
      musicVolume:
        typeof parsed.musicVolume === 'number'
          ? Math.max(0, Math.min(1, parsed.musicVolume))
          : 0.35,
      sfxEnabled: typeof parsed.sfxEnabled === 'boolean' ? parsed.sfxEnabled : true,
    };
  } catch {
    return defaults;
  }
}

export default function App() {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<BorderWatchScene | null>(null);
  const gameRef = useRef<Phaser.Game | null>(null);

  const initialSettings = useRef<StoredSettings>(loadStoredSettings());

  const [phase, setPhase] = useState<GamePhase>('TITLE_MENU');
  const [stats, setStats] = useState<ScoreStats>({
    score: 0,
    hits: 0,
    headshots: 0,
    bodyshots: 0,
    shots: 0,
  });
  const [timeLeft, setTimeLeft] = useState(60);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [manualPaused, setManualPaused] = useState(false);

  const [selectedCharacterId, setSelectedCharacterId] = useState<string>(
    initialSettings.current.selectedCharacterId
  );
  const [envMode, setEnvMode] = useState<EnvironmentMode>(initialSettings.current.envMode);
  const [uiTheme, setUiTheme] = useState<UiTheme>(initialSettings.current.uiTheme);
  const [customFaceUrl, setCustomFaceUrl] = useState<string | null>(
    initialSettings.current.customFaceUrl
  );
  const [musicEnabled, setMusicEnabled] = useState<boolean>(
    initialSettings.current.musicEnabled
  );
  const [musicVolume, setMusicVolume] = useState<number>(
    initialSettings.current.musicVolume
  );
  const [sfxEnabled, setSfxEnabled] = useState<boolean>(
    initialSettings.current.sfxEnabled
  );

  const [adminUser, setAdminUser] = useState<User | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [authChecking, setAuthChecking] = useState(true);
  const [autoplayBlocked, setAutoplayBlocked] = useState(false);
  const [activeCustomMusic, setActiveCustomMusic] = useState<ActiveCustomMusicMetadata>({
    active: false,
    trackId: null,
    fileName: null,
    mimeType: null,
    sizeBytes: 0,
  });

  const [leaderboardOpen, setLeaderboardOpen] = useState(false);
  const [leaderboardEntries, setLeaderboardEntries] = useState<LeaderboardEntry[]>([]);
  const [leaderboardLoading, setLeaderboardLoading] = useState(true);
  const [leaderboardError, setLeaderboardError] = useState<string | null>(null);
  const [topScorerAlert, setTopScorerAlert] = useState<TopScorerAlert | null>(null);

  const [playerDisplayName, setPlayerDisplayName] = useState<string | null>(null);
  const [playerBestScore, setPlayerBestScore] = useState<number | null>(null);
  const [namePromptOpen, setNamePromptOpen] = useState(false);
  const [savingInitialName, setSavingInitialName] = useState(false);
  const [initialNameError, setInitialNameError] = useState<string | null>(null);

  const playerRef = useRef<{ uid: string | null; displayName: string | null }>({
    uid: null,
    displayName: null,
  });
  const topBaselineReadyRef = useRef(false);
  const prevTopScoreRef = useRef(0);
  const toastTimerRef = useRef<number | null>(null);

  useEffect(() => {
    playerRef.current = {
      uid: adminUser?.uid ?? null,
      displayName: playerDisplayName,
    };
  }, [adminUser?.uid, playerDisplayName]);

  // Sync UI theme class (.dark) independently from Day/Night game environment
  useEffect(() => {
    document.documentElement.classList.toggle('dark', uiTheme === 'dark');
  }, [uiTheme]);

  // Track Firebase Auth (auto-creating a persistent Anonymous player UID) & restore player identity
  useEffect(() => {
    let active = true;
    const unsubscribe = subscribeToAuth((user) => {
      if (!active) return;

      if (!user) {
        setAdminUser(null);
        setIsAdmin(false);
        setAuthChecking(true);
        void signInPlayerAnonymously().catch((err) => {
          if (!active) return;
          setAuthChecking(false);
          const cached = loadCachedPlayerProfile();
          if (cached?.displayName) {
            setPlayerDisplayName(cached.displayName);
          } else {
            setNamePromptOpen(true);
            const message =
              err instanceof Error &&
              (err.message.includes('operation-not-allowed') ||
                err.message.includes('admin-restricted-operation'))
                ? 'Enable Anonymous Authentication in Firebase Console to register players.'
                : 'Unable to initialize player identity.';
            setInitialNameError(message);
          }
        });
        return;
      }

      setAdminUser(user);
      setAuthChecking(true);

      const syncAdminAndIdentity = async () => {
        try {
          const [allowed, record] = await Promise.all([
            checkIsAdminUser(user).catch(() => false),
            fetchPlayerLeaderboardRecord(user.uid).catch(() => null),
          ]);
          if (!active) return;

          setIsAdmin(allowed);

          const cached = loadCachedPlayerProfile();
          if (record) {
            setPlayerDisplayName(record.displayName);
            setPlayerBestScore(record.bestScore);
            saveCachedPlayerProfile(user.uid, record.displayName);
            setNamePromptOpen(false);
          } else if (cached && cached.uid === user.uid) {
            setPlayerDisplayName(cached.displayName);
            setNamePromptOpen(false);
          } else {
            setNamePromptOpen(true);
          }
        } finally {
          if (active) setAuthChecking(false);
        }
      };

      void syncAdminAndIdentity();
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  // Subscribe to cloud-stored active background music so all players hear the same track
  useEffect(() => {
    const unsubAutoplay = soundEngine.onAutoplayBlockedChange(setAutoplayBlocked);
    const unsubMusic = subscribeToCustomMusic(
      (loaded) => {
        setActiveCustomMusic({
          active: loaded.active,
          trackId: loaded.trackId,
          fileName: loaded.fileName,
          mimeType: loaded.mimeType,
          sizeBytes: loaded.sizeBytes,
        });

        if (loaded.active && loaded.trackId && loaded.blob && loaded.arrayBuffer) {
          void soundEngine.setCustomMusicTrack({
            trackId: loaded.trackId,
            blob: loaded.blob,
            arrayBuffer: loaded.arrayBuffer,
          });
        } else {
          soundEngine.clearCustomMusicTrack();
        }
      },
      (err) => {
        console.error('Custom music sync error:', err.message);
      }
    );

    return () => {
      unsubAutoplay();
      unsubMusic();
    };
  }, []);

  // Subscribe to real-time Global Top 10 Leaderboard and emit upper-left #1 notification
  useEffect(() => {
    setLeaderboardLoading(true);
    setLeaderboardError(null);

    const unsubscribe = subscribeToTopLeaderboard(
      (entries) => {
        setLeaderboardEntries(entries);
        setLeaderboardLoading(false);
        setLeaderboardError(null);

        const top = entries[0];
        if (!topBaselineReadyRef.current) {
          topBaselineReadyRef.current = true;
          prevTopScoreRef.current = top?.bestScore ?? 0;
          return;
        }

        if (top && top.bestScore > 0 && top.bestScore > prevTopScoreRef.current) {
          prevTopScoreRef.current = top.bestScore;
          setTopScorerAlert({
            id: `${top.uid}-${top.bestScore}-${Date.now()}`,
            displayName: top.displayName,
            score: top.bestScore,
          });
          if (toastTimerRef.current !== null) {
            window.clearTimeout(toastTimerRef.current);
          }
          toastTimerRef.current = window.setTimeout(() => {
            setTopScorerAlert(null);
            toastTimerRef.current = null;
          }, 4500);
        } else if (top) {
          prevTopScoreRef.current = Math.max(prevTopScoreRef.current, top.bestScore);
        }
      },
      (err) => {
        setLeaderboardLoading(false);
        setLeaderboardError(err.message || 'Unable to load global leaderboard.');
      }
    );

    return () => {
      unsubscribe();
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
        toastTimerRef.current = null;
      }
    };
  }, []);

  // Sync audio preferences without autoplaying music prior to user Play click
  useEffect(() => {
    soundEngine.setMusicEnabled(musicEnabled);
    soundEngine.setMusicVolume(musicVolume);
    soundEngine.setSfxEnabled(sfxEnabled);
  }, [musicEnabled, musicVolume, sfxEnabled]);

  // Persist user settings & selected character locally
  useEffect(() => {
    try {
      const payload: StoredSettings = {
        selectedCharacterId,
        envMode,
        uiTheme,
        customFaceUrl,
        musicEnabled,
        musicVolume,
        sfxEnabled,
      };
      window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore storage quota errors cleanly
    }
  }, [
    selectedCharacterId,
    envMode,
    uiTheme,
    customFaceUrl,
    musicEnabled,
    musicVolume,
    sfxEnabled,
  ]);

  // Pause active game timer & target while modals are open or Play/Pause toggled
  useEffect(() => {
    sceneRef.current?.setPaused(
      settingsOpen || leaderboardOpen || namePromptOpen || manualPaused
    );
  }, [settingsOpen, leaderboardOpen, namePromptOpen, manualPaused]);

  useEffect(() => {
    const parent = containerRef.current;
    if (!parent) return;

    const scene = new BorderWatchScene(
      {
        onScoreChange: (nextStats) => {
          setStats(nextStats);
        },
        onTimeChange: (secondsLeft) => {
          setTimeLeft(secondsLeft);
        },
        onGameOver: (finalStats) => {
          setStats(finalStats);
          setManualPaused(false);
          setPhase('GAME_OVER');

          const current = playerRef.current;
          if (current.uid && current.displayName) {
            void submitCompletedRoundScore(
              current.uid,
              current.displayName,
              finalStats.score
            )
              .then((res) => {
                setPlayerBestScore(res.bestScore);
              })
              .catch((err) => {
                console.error('Failed to submit round score:', err);
              });
          }
        },
      },
      initialSettings.current.envMode,
      initialSettings.current.customFaceUrl,
      initialSettings.current.selectedCharacterId
    );

    sceneRef.current = scene;

    const game = new Phaser.Game({
      type: Phaser.AUTO,
      parent,
      width: 1280,
      height: 720,
      backgroundColor: '#0f2216',
      scale: {
        mode: Phaser.Scale.FIT,
        autoCenter: Phaser.Scale.CENTER_BOTH,
      },
      scene: [scene],
    });

    gameRef.current = game;

    const observer = new ResizeObserver(() => {
      game.scale.refresh();
    });
    observer.observe(parent);

    return () => {
      observer.disconnect();
      soundEngine.dispose();
      game.destroy(true);
      gameRef.current = null;
      sceneRef.current = null;
    };
  }, []);

  const handleStartOrRestart = useCallback(() => {
    soundEngine.notifyUserInteraction();
    setSettingsOpen(false);
    setManualPaused(false);
    setStats({ score: 0, hits: 0, headshots: 0, bodyshots: 0, shots: 0 });
    setTimeLeft(60);
    setPhase('PLAYING');
    sceneRef.current?.startSession();
  }, []);

  const handleSelectCharacter = useCallback((characterId: string) => {
    setSelectedCharacterId(characterId);
    sceneRef.current?.setSelectedCharacter(characterId);
  }, []);

  const handleEnvModeChange = useCallback((mode: EnvironmentMode) => {
    setEnvMode(mode);
    sceneRef.current?.setEnvironmentMode(mode);
  }, []);

  const handleCustomFaceChange = useCallback((dataUrl: string | null) => {
    setCustomFaceUrl(dataUrl);
    sceneRef.current?.setCustomFace(dataUrl);
  }, []);

  const handleAdminSignIn = useCallback(async () => {
    const user = await signInAdminWithGoogle();
    const allowed = await checkIsAdminUser(user);
    setAdminUser(user);
    setIsAdmin(allowed);
  }, []);

  const handleAdminSignOut = useCallback(async () => {
    await signOutFirebase();
    setIsAdmin(false);
  }, []);

  const handleInitialNameSubmit = useCallback(
    async (displayName: string) => {
      setInitialNameError(null);
      setSavingInitialName(true);
      try {
        let uid = adminUser?.uid ?? null;
        if (!uid) {
          const anonUser = await signInPlayerAnonymously();
          uid = anonUser.uid;
        }
        const entry = await savePlayerDisplayName(uid, displayName);
        setPlayerDisplayName(entry.displayName);
        setPlayerBestScore(entry.bestScore);
        setNamePromptOpen(false);
      } catch (err) {
        const msg =
          err instanceof Error &&
          (err.message.includes('operation-not-allowed') ||
            err.message.includes('admin-restricted-operation'))
            ? 'Anonymous Authentication is not enabled yet in Firebase Console.'
            : err instanceof Error
              ? err.message
              : 'Failed to save display name.';
        setInitialNameError(msg);
      } finally {
        setSavingInitialName(false);
      }
    },
    [adminUser?.uid]
  );

  const handleUpdateDisplayName = useCallback(
    async (newName: string) => {
      if (!adminUser?.uid) {
        throw new Error('Player session is not ready yet.');
      }
      const entry = await savePlayerDisplayName(adminUser.uid, newName);
      setPlayerDisplayName(entry.displayName);
      setPlayerBestScore(entry.bestScore);
    },
    [adminUser?.uid]
  );

  const accuracy = stats.shots > 0 ? Math.round((stats.hits / stats.shots) * 100) : 0;
  const isUrgent = phase === 'PLAYING' && timeLeft <= 10;

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-slate-100 text-slate-900 transition-colors dark:bg-[#0a1810] dark:text-stone-100">
      {/* Unobtrusive Top HUD Bar */}
      <header className="flex h-14 shrink-0 items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 sm:gap-6 sm:px-6 dark:border-emerald-950/80 dark:bg-[#0d1f15]">
        <div className="font-display text-xl font-bold tracking-tight text-slate-900 sm:text-2xl dark:text-stone-100 whitespace-nowrap shrink-0">
          Border Watch
        </div>

        <div className="flex items-center gap-4 sm:gap-7">
          <div className="flex items-baseline gap-2 whitespace-nowrap">
            <span className="text-xs font-medium text-slate-500 dark:text-stone-400">
              Score
            </span>
            <span className="font-mono-tabular text-lg font-bold text-emerald-700 sm:text-xl dark:text-emerald-300">
              {stats.score}
            </span>
          </div>

          <span className="text-slate-300 dark:text-stone-700" aria-hidden="true">
            |
          </span>

          <div className="flex items-baseline gap-2 whitespace-nowrap">
            <span className="text-xs font-medium text-slate-500 dark:text-stone-400">
              Time
            </span>
            <span
              className={`font-mono-tabular text-lg font-bold sm:text-xl transition-colors ${
                isUrgent
                  ? 'text-amber-600 dark:text-amber-400'
                  : 'text-slate-900 dark:text-stone-100'
              }`}
            >
              {timeLeft}s
            </span>
            {isUrgent && (
              <span className="hidden text-xs font-semibold text-amber-600 md:inline dark:text-amber-400">
                Low time
              </span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
          {autoplayBlocked && musicEnabled && (
            <button
              type="button"
              onClick={() => soundEngine.notifyUserInteraction()}
              aria-label="Play background music"
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-emerald-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-500 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Play Music</span>
            </button>
          )}
          {phase === 'PLAYING' && (
            <>
              <button
                type="button"
                onClick={() => setManualPaused((prev) => !prev)}
                aria-label={manualPaused ? 'Resume game' : 'Pause game'}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600 dark:border-stone-700/80 dark:bg-stone-900/60 dark:text-stone-200 dark:hover:bg-stone-800 whitespace-nowrap shrink-0 cursor-pointer"
              >
                {manualPaused ? (
                  <Play className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                ) : (
                  <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span className="hidden sm:inline">
                  {manualPaused ? 'Resume' : 'Pause'}
                </span>
              </button>

              <button
                type="button"
                onClick={handleStartOrRestart}
                aria-label="Restart round"
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600 dark:border-stone-700/80 dark:bg-stone-900/60 dark:text-stone-200 dark:hover:bg-stone-800 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Restart</span>
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => setLeaderboardOpen(true)}
            aria-label="Open global leaderboard"
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600 dark:border-stone-700/80 dark:bg-stone-900/60 dark:text-stone-200 dark:hover:bg-stone-800 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Trophy className="h-4 w-4 text-amber-500 dark:text-amber-400" aria-hidden="true" />
            <span className="hidden sm:inline">Leaderboard</span>
          </button>
          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            aria-label="Open settings"
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600 dark:border-stone-700/80 dark:bg-stone-900/60 dark:text-stone-200 dark:hover:bg-stone-800 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Settings className="h-4 w-4 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
            <span className="hidden sm:inline">Settings</span>
          </button>
        </div>
      </header>

      {/* Main Playable Forest Viewport */}
      <main className="relative flex flex-1 items-center justify-center overflow-hidden bg-slate-200 dark:bg-[#0a1810]">
        <div ref={containerRef} className="h-full w-full" />

        {/* Upper-left New #1 Global Record Notification */}
        <TopScorerToast alert={topScorerAlert} />

        {/* Title Menu & Character Selection Overlay */}
        {phase === 'TITLE_MENU' && (
          <div className="absolute inset-0 z-20 flex items-center justify-center bg-black/45 p-4 sm:p-6 backdrop-blur-[2px]">
            <div className="w-full max-w-xl max-h-[88vh] overflow-y-auto rounded-xl border border-slate-200 bg-white/95 p-6 text-slate-900 shadow-2xl sm:p-7 dark:border-emerald-900/60 dark:bg-[#0e2016]/95 dark:text-stone-100">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h1 className="font-display text-4xl font-bold tracking-tight text-slate-900 dark:text-stone-50">
                  Border Watch
                </h1>
                <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-stone-400">
                  <span>Body shot: +1</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-semibold text-amber-600 dark:text-amber-300">
                    Headshot: +3
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>60s round</span>
                </div>
              </div>

              <p className="mt-2.5 text-sm leading-relaxed text-slate-600 dark:text-stone-300">
                Track your target moving behind the forest trees and bushes. Aim with the
                sniper scope and shoot before the 60-second timer runs out.
              </p>

              <div className="mt-5 border-t border-slate-200 pt-5 dark:border-emerald-950/90">
                <CharacterSelector
                  selectedCharacterId={selectedCharacterId}
                  onSelectCharacter={handleSelectCharacter}
                  customFaceUrl={customFaceUrl}
                />
              </div>

              <div className="mt-6 flex flex-col gap-3 sm:flex-row">
                <button
                  type="button"
                  onClick={handleStartOrRestart}
                  className="inline-flex min-h-[44px] flex-1 items-center justify-center rounded-lg bg-emerald-600 px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-emerald-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-500 whitespace-nowrap cursor-pointer"
                >
                  Start Game
                </button>
                <button
                  type="button"
                  onClick={() => setLeaderboardOpen(true)}
                  className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-5 py-3 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-emerald-900/80 dark:bg-[#13291c] dark:text-stone-200 dark:hover:bg-[#183323] whitespace-nowrap cursor-pointer"
                >
                  <Trophy className="h-4 w-4 text-amber-500 dark:text-amber-400" aria-hidden="true" />
                  <span>Leaderboard</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSettingsOpen(true)}
                  className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-5 py-3 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-emerald-900/80 dark:bg-[#13291c] dark:text-stone-200 dark:hover:bg-[#183323] whitespace-nowrap cursor-pointer"
                >
                  <Settings className="h-4 w-4" aria-hidden="true" />
                  <span>Settings</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Manual Pause Overlay */}
        {phase === 'PLAYING' && manualPaused && !settingsOpen && (
          <div className="absolute inset-0 z-20 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[2px]">
            <div className="w-full max-w-sm rounded-xl border border-slate-200 bg-white/95 p-7 text-slate-900 shadow-2xl dark:border-emerald-900/60 dark:bg-[#0e2016]/95 dark:text-stone-100">
              <h2 className="font-display text-3xl font-bold tracking-tight text-slate-900 dark:text-stone-50">
                Game Paused
              </h2>
              <p className="mt-2 text-sm text-slate-600 dark:text-stone-300">
                {timeLeft}s remaining · Current score: {stats.score}
              </p>

              <div className="mt-6 flex flex-col gap-3">
                <button
                  type="button"
                  onClick={() => setManualPaused(false)}
                  className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-emerald-600 px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-emerald-500 whitespace-nowrap cursor-pointer"
                >
                  <Play className="h-4 w-4" aria-hidden="true" />
                  <span>Resume</span>
                </button>
                <button
                  type="button"
                  onClick={handleStartOrRestart}
                  className="inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-6 py-2.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-emerald-900/80 dark:bg-[#13291c] dark:text-stone-200 dark:hover:bg-[#183323] whitespace-nowrap cursor-pointer"
                >
                  <RotateCcw className="h-4 w-4" aria-hidden="true" />
                  <span>Restart Round</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSettingsOpen(true)}
                  className="inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-6 py-2.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-emerald-900/80 dark:bg-[#13291c] dark:text-stone-200 dark:hover:bg-[#183323] whitespace-nowrap cursor-pointer"
                >
                  <Settings className="h-4 w-4" aria-hidden="true" />
                  <span>Settings</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Game Over Screen Overlay */}
        {phase === 'GAME_OVER' && (
          <div className="absolute inset-0 z-20 flex items-center justify-center bg-black/55 p-4 sm:p-6 backdrop-blur-[2px]">
            <div className="w-full max-w-xl max-h-[88vh] overflow-y-auto rounded-xl border border-slate-200 bg-white/95 p-6 text-slate-900 shadow-2xl sm:p-7 dark:border-emerald-900/60 dark:bg-[#0e2016]/95 dark:text-stone-100">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
                    Round Complete
                  </p>
                  <h2 className="font-display mt-1 text-4xl font-bold tracking-tight text-slate-900 dark:text-stone-50">
                    Game Over
                  </h2>
                </div>
                <div className="text-right">
                  <div className="text-xs font-medium text-slate-500 dark:text-stone-400">
                    Final Score
                  </div>
                  <div className="font-mono-tabular text-4xl font-bold text-emerald-700 dark:text-emerald-300">
                    {stats.score}
                  </div>
                </div>
              </div>

              <div className="mt-4 flex flex-wrap items-center gap-2 border-b border-slate-200 pb-4 text-xs text-slate-600 dark:border-emerald-950/90 dark:text-stone-300">
                <span className="font-mono-tabular">{stats.headshots} headshots</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono-tabular">{stats.bodyshots} body shots</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono-tabular">{accuracy}% accuracy</span>
              </div>

              <div className="mt-4">
                <CharacterSelector
                  selectedCharacterId={selectedCharacterId}
                  onSelectCharacter={handleSelectCharacter}
                  customFaceUrl={customFaceUrl}
                />
              </div>

              <div className="mt-6 flex flex-col gap-3 sm:flex-row">
                <button
                  type="button"
                  onClick={handleStartOrRestart}
                  className="inline-flex min-h-[44px] flex-1 items-center justify-center rounded-lg bg-emerald-600 px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-emerald-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-500 whitespace-nowrap cursor-pointer"
                >
                  Play Again
                </button>
                <button
                  type="button"
                  onClick={() => setLeaderboardOpen(true)}
                  className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-5 py-3 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-emerald-900/80 dark:bg-[#13291c] dark:text-stone-200 dark:hover:bg-[#183323] whitespace-nowrap cursor-pointer"
                >
                  <Trophy className="h-4 w-4 text-amber-500 dark:text-amber-400" aria-hidden="true" />
                  <span>Leaderboard</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSettingsOpen(true)}
                  className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-5 py-3 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-emerald-900/80 dark:bg-[#13291c] dark:text-stone-200 dark:hover:bg-[#183323] whitespace-nowrap cursor-pointer"
                >
                  <Settings className="h-4 w-4" aria-hidden="true" />
                  <span>Settings</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Global Top 10 Leaderboard Modal */}
        <LeaderboardModal
          open={leaderboardOpen}
          onClose={() => setLeaderboardOpen(false)}
          entries={leaderboardEntries}
          loading={leaderboardLoading}
          error={leaderboardError}
          currentUid={adminUser?.uid ?? null}
          currentDisplayName={playerDisplayName}
          currentBestScore={playerBestScore}
          onUpdateDisplayName={handleUpdateDisplayName}
        />

        {/* First-Visit Player Display Name Prompt */}
        <PlayerNameModal
          open={namePromptOpen && !settingsOpen}
          saving={savingInitialName}
          errorMessage={initialNameError}
          onSubmit={handleInitialNameSubmit}
        />

        {/* Settings Modal */}
        <SettingsModal
          open={settingsOpen}
          onClose={() => setSettingsOpen(false)}
          selectedCharacterId={selectedCharacterId}
          onSelectCharacter={handleSelectCharacter}
          envMode={envMode}
          onEnvModeChange={handleEnvModeChange}
          uiTheme={uiTheme}
          onUiThemeChange={setUiTheme}
          customFaceUrl={customFaceUrl}
          onCustomFaceChange={handleCustomFaceChange}
          musicEnabled={musicEnabled}
          onMusicEnabledChange={setMusicEnabled}
          musicVolume={musicVolume}
          onMusicVolumeChange={setMusicVolume}
          sfxEnabled={sfxEnabled}
          onSfxEnabledChange={setSfxEnabled}
          adminUser={adminUser}
          isAdmin={isAdmin}
          authChecking={authChecking}
          activeCustomMusic={activeCustomMusic}
          onAdminSignIn={handleAdminSignIn}
          onAdminSignOut={handleAdminSignOut}
        />
      </main>
    </div>
  );
}
