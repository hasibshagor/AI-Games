import {
  collection,
  doc,
  getDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Timestamp,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';

const LEADERBOARD_COLLECTION = 'leaderboard';
const PLAYER_PROFILE_STORAGE_KEY = 'border-watch-player-profile-v1';

export const MIN_DISPLAY_NAME_LENGTH = 2;
export const MAX_DISPLAY_NAME_LENGTH = 24;
export const MAX_VALID_SCORE = 5000;

export interface LeaderboardEntry {
  uid: string;
  displayName: string;
  bestScore: number;
  updatedAtMs: number;
}

interface CachedPlayerProfile {
  uid: string;
  displayName: string;
}

export function validateDisplayName(rawName: string): string {
  const cleaned = rawName.replace(/\s+/g, ' ').trim();
  if (cleaned.length < MIN_DISPLAY_NAME_LENGTH) {
    throw new Error(`Display name must be at least ${MIN_DISPLAY_NAME_LENGTH} characters.`);
  }
  if (cleaned.length > MAX_DISPLAY_NAME_LENGTH) {
    throw new Error(`Display name must be ${MAX_DISPLAY_NAME_LENGTH} characters or fewer.`);
  }
  return cleaned;
}

export function loadCachedPlayerProfile(): CachedPlayerProfile | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(PLAYER_PROFILE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CachedPlayerProfile>;
    if (
      typeof parsed.uid === 'string' &&
      parsed.uid.length > 0 &&
      typeof parsed.displayName === 'string' &&
      parsed.displayName.trim().length >= MIN_DISPLAY_NAME_LENGTH
    ) {
      return {
        uid: parsed.uid,
        displayName: parsed.displayName.trim().slice(0, MAX_DISPLAY_NAME_LENGTH),
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function saveCachedPlayerProfile(uid: string, displayName: string): void {
  if (typeof window === 'undefined') return;
  try {
    const payload: CachedPlayerProfile = { uid, displayName };
    window.localStorage.setItem(PLAYER_PROFILE_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota errors
  }
}

function toTimestampMs(value: unknown): number {
  if (!value) return Number.MAX_SAFE_INTEGER;
  if (typeof (value as Timestamp).toMillis === 'function') {
    return (value as Timestamp).toMillis();
  }
  return Number.MAX_SAFE_INTEGER;
}

export async function fetchPlayerLeaderboardRecord(
  uid: string
): Promise<LeaderboardEntry | null> {
  const path = `${LEADERBOARD_COLLECTION}/${uid}`;
  try {
    const snap = await getDoc(doc(db, LEADERBOARD_COLLECTION, uid));
    if (!snap.exists()) return null;
    const data = snap.data();
    return {
      uid: typeof data.uid === 'string' ? data.uid : uid,
      displayName: typeof data.displayName === 'string' ? data.displayName : 'Player',
      bestScore: typeof data.bestScore === 'number' ? data.bestScore : 0,
      updatedAtMs: toTimestampMs(data.updatedAt),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function savePlayerDisplayName(
  uid: string,
  rawDisplayName: string
): Promise<LeaderboardEntry> {
  const displayName = validateDisplayName(rawDisplayName);
  const path = `${LEADERBOARD_COLLECTION}/${uid}`;
  const docRef = doc(db, LEADERBOARD_COLLECTION, uid);

  let existingSnap;
  try {
    existingSnap = await getDoc(docRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }

  if (existingSnap.exists()) {
    const existingData = existingSnap.data();
    const currentBest =
      typeof existingData.bestScore === 'number' ? existingData.bestScore : 0;
    try {
      await updateDoc(docRef, {
        displayName,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
    saveCachedPlayerProfile(uid, displayName);
    return {
      uid,
      displayName,
      bestScore: currentBest,
      updatedAtMs: Date.now(),
    };
  }

  try {
    await setDoc(docRef, {
      uid,
      displayName,
      bestScore: 0,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }

  saveCachedPlayerProfile(uid, displayName);
  return {
    uid,
    displayName,
    bestScore: 0,
    updatedAtMs: Date.now(),
  };
}

export async function submitCompletedRoundScore(
  uid: string,
  rawDisplayName: string,
  rawScore: number
): Promise<{ saved: boolean; newPersonalBest: boolean; bestScore: number }> {
  const displayName = validateDisplayName(rawDisplayName);
  const score = Math.max(0, Math.min(MAX_VALID_SCORE, Math.floor(rawScore)));
  const path = `${LEADERBOARD_COLLECTION}/${uid}`;
  const docRef = doc(db, LEADERBOARD_COLLECTION, uid);

  let existingSnap;
  try {
    existingSnap = await getDoc(docRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }

  if (existingSnap.exists()) {
    const existingBest = Number(existingSnap.data()?.bestScore) || 0;
    if (score <= existingBest) {
      return {
        saved: false,
        newPersonalBest: false,
        bestScore: existingBest,
      };
    }

    try {
      await updateDoc(docRef, {
        bestScore: score,
        displayName,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }

    saveCachedPlayerProfile(uid, displayName);
    return {
      saved: true,
      newPersonalBest: true,
      bestScore: score,
    };
  }

  try {
    await setDoc(docRef, {
      uid,
      displayName,
      bestScore: score,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }

  saveCachedPlayerProfile(uid, displayName);
  return {
    saved: true,
    newPersonalBest: score > 0,
    bestScore: score,
  };
}

export function subscribeToTopLeaderboard(
  onEntries: (entries: LeaderboardEntry[]) => void,
  onError: (error: Error) => void
): () => void {
  const path = LEADERBOARD_COLLECTION;
  const leaderboardQuery = query(
    collection(db, LEADERBOARD_COLLECTION),
    where('bestScore', '>=', 0),
    orderBy('bestScore', 'desc'),
    limit(10)
  );

  return onSnapshot(
    leaderboardQuery,
    (snapshot) => {
      const entries: LeaderboardEntry[] = snapshot.docs.map((docSnap) => {
        const data = docSnap.data();
        return {
          uid: typeof data.uid === 'string' ? data.uid : docSnap.id,
          displayName: typeof data.displayName === 'string' ? data.displayName : 'Player',
          bestScore: typeof data.bestScore === 'number' ? data.bestScore : 0,
          updatedAtMs: toTimestampMs(data.updatedAt),
        };
      });

      // Consistent deterministic tie-breaking: higher score first, earliest achiever first, then UID
      entries.sort((a, b) => {
        if (b.bestScore !== a.bestScore) return b.bestScore - a.bestScore;
        if (a.updatedAtMs !== b.updatedAtMs) return a.updatedAtMs - b.updatedAtMs;
        return a.uid.localeCompare(b.uid);
      });

      onEntries(entries.slice(0, 10));
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(
          wrapped instanceof Error ? wrapped : new Error('Failed to load global leaderboard.')
        );
      }
    }
  );
}
