import type { User } from 'firebase/auth';
import {
  doc,
  getDoc,
  onSnapshot,
  serverTimestamp,
  setDoc,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';

export type AllowedAudioMime = 'audio/mpeg' | 'audio/wav' | 'audio/ogg';

export const MAX_MUSIC_FILE_BYTES = 10 * 1024 * 1024; // 10 MB
const CHUNK_CHAR_LIMIT = 450_000; // < 500,000 rule limit & well below 1 MiB Firestore doc cap
const MAX_CHUNKS = 32;
const WRITE_BATCH_SIZE = 6; // ~2.7 MB max per batch, safely under 10 MiB Firestore batch limit

const SETTINGS_COLLECTION = 'game_settings';
const CUSTOM_MUSIC_DOC_ID = 'custom_music';
const TRACKS_COLLECTION = 'music_tracks';

export interface ActiveCustomMusicMetadata {
  active: boolean;
  trackId: string | null;
  fileName: string | null;
  mimeType: AllowedAudioMime | null;
  sizeBytes: number;
}

export interface LoadedCustomMusic extends ActiveCustomMusicMetadata {
  arrayBuffer: ArrayBuffer | null;
  blob: Blob | null;
}

export function validateAndNormalizeAudioFile(file: File): {
  mimeType: AllowedAudioMime;
  fileName: string;
  sizeBytes: number;
} {
  const cleanName = file.name.trim().slice(0, 160) || 'custom-music.mp3';
  const ext = cleanName.split('.').pop()?.toLowerCase() ?? '';
  const rawType = file.type.toLowerCase();

  let mimeType: AllowedAudioMime | null = null;
  if (rawType === 'audio/mpeg' || rawType === 'audio/mp3' || ext === 'mp3') {
    mimeType = 'audio/mpeg';
  } else if (
    rawType === 'audio/wav' ||
    rawType === 'audio/x-wav' ||
    rawType === 'audio/wave' ||
    ext === 'wav'
  ) {
    mimeType = 'audio/wav';
  } else if (rawType === 'audio/ogg' || rawType === 'application/ogg' || ext === 'ogg') {
    mimeType = 'audio/ogg';
  }

  if (!mimeType) {
    throw new Error('Unsupported audio format. Please upload an MP3, WAV, or OGG file.');
  }
  if (file.size <= 0) {
    throw new Error('The selected audio file is empty.');
  }
  if (file.size > MAX_MUSIC_FILE_BYTES) {
    throw new Error('Audio file exceeds the 10 MB cloud limit. Please choose a smaller file.');
  }

  return {
    mimeType,
    fileName: cleanName,
    sizeBytes: file.size,
  };
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const sliceSize = 0x8000;
  const parts: string[] = [];
  for (let i = 0; i < bytes.length; i += sliceSize) {
    const chunk = bytes.subarray(i, i + sliceSize);
    parts.push(String.fromCharCode(...chunk));
  }
  return btoa(parts.join(''));
}

function base64ToUint8Array(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function formatChunkId(index: number): string {
  return `chunk_${String(index).padStart(4, '0')}`;
}

async function deleteTrackDocuments(trackId: string, chunkCount: number): Promise<void> {
  if (!trackId || trackId === 'default') return;
  try {
    for (let start = 0; start < chunkCount; start += WRITE_BATCH_SIZE) {
      const batch = writeBatch(db);
      const end = Math.min(chunkCount, start + WRITE_BATCH_SIZE);
      for (let i = start; i < end; i++) {
        batch.delete(doc(db, TRACKS_COLLECTION, trackId, 'chunks', formatChunkId(i)));
      }
      await batch.commit();
    }
    const trackBatch = writeBatch(db);
    trackBatch.delete(doc(db, TRACKS_COLLECTION, trackId));
    await trackBatch.commit();
  } catch {
    // Cleanup of superseded tracks is best-effort and must not disrupt the active switch
  }
}

export async function saveCustomMusicToCloud(
  file: File,
  adminUser: User,
  onProgress?: (percent: number) => void
): Promise<ActiveCustomMusicMetadata> {
  const { mimeType, fileName, sizeBytes } = validateAndNormalizeAudioFile(file);
  const buffer = await file.arrayBuffer();
  const base64 = arrayBufferToBase64(buffer);

  const chunks: string[] = [];
  for (let offset = 0; offset < base64.length; offset += CHUNK_CHAR_LIMIT) {
    chunks.push(base64.slice(offset, offset + CHUNK_CHAR_LIMIT));
  }

  if (chunks.length === 0 || chunks.length > MAX_CHUNKS) {
    throw new Error('Encoded audio file exceeds the maximum cloud chunk limit (10 MB).');
  }

  const trackId = `track_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const configPath = `${SETTINGS_COLLECTION}/${CUSTOM_MUSIC_DOC_ID}`;

  let previousTrackId: string | null = null;
  let previousChunkCount = 0;
  try {
    const existingSnap = await getDoc(doc(db, SETTINGS_COLLECTION, CUSTOM_MUSIC_DOC_ID));
    if (existingSnap.exists()) {
      const existingData = existingSnap.data();
      if (existingData?.active && typeof existingData.trackId === 'string') {
        previousTrackId = existingData.trackId;
        previousChunkCount = Number(existingData.chunkCount) || 0;
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, configPath);
  }

  onProgress?.(10);

  // 1. Create parent track metadata document first (satisfies Master Gate for chunk subcollection)
  const trackPath = `${TRACKS_COLLECTION}/${trackId}`;
  try {
    await setDoc(doc(db, TRACKS_COLLECTION, trackId), {
      trackId,
      fileName,
      mimeType,
      sizeBytes,
      chunkCount: chunks.length,
      uploadedByUid: adminUser.uid,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, trackPath);
  }

  // 2. Upload immutable chunks in bounded batches
  for (let start = 0; start < chunks.length; start += WRITE_BATCH_SIZE) {
    const batch = writeBatch(db);
    const end = Math.min(chunks.length, start + WRITE_BATCH_SIZE);
    for (let i = start; i < end; i++) {
      const chunkRef = doc(db, TRACKS_COLLECTION, trackId, 'chunks', formatChunkId(i));
      batch.set(chunkRef, {
        trackId,
        index: i,
        data: chunks[i],
        uploadedByUid: adminUser.uid,
      });
    }
    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `${trackPath}/chunks`);
    }
    onProgress?.(Math.min(90, Math.round(15 + (end / chunks.length) * 75)));
  }

  // 3. Atomically point game_settings/custom_music to the completed track
  try {
    await setDoc(doc(db, SETTINGS_COLLECTION, CUSTOM_MUSIC_DOC_ID), {
      active: true,
      trackId,
      fileName,
      mimeType,
      sizeBytes,
      chunkCount: chunks.length,
      updatedByUid: adminUser.uid,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, configPath);
  }

  onProgress?.(100);

  // 4. Clean up superseded track asynchronously
  if (previousTrackId && previousTrackId !== 'default') {
    void deleteTrackDocuments(previousTrackId, previousChunkCount);
  }

  return {
    active: true,
    trackId,
    fileName,
    mimeType,
    sizeBytes,
  };
}

export async function removeCustomMusicFromCloud(adminUser: User): Promise<void> {
  const configPath = `${SETTINGS_COLLECTION}/${CUSTOM_MUSIC_DOC_ID}`;

  let previousTrackId: string | null = null;
  let previousChunkCount = 0;
  try {
    const existingSnap = await getDoc(doc(db, SETTINGS_COLLECTION, CUSTOM_MUSIC_DOC_ID));
    if (existingSnap.exists()) {
      const existingData = existingSnap.data();
      if (existingData?.active && typeof existingData.trackId === 'string') {
        previousTrackId = existingData.trackId;
        previousChunkCount = Number(existingData.chunkCount) || 0;
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, configPath);
  }

  try {
    await setDoc(doc(db, SETTINGS_COLLECTION, CUSTOM_MUSIC_DOC_ID), {
      active: false,
      trackId: 'default',
      fileName: '',
      mimeType: 'audio/mpeg',
      sizeBytes: 0,
      chunkCount: 0,
      updatedByUid: adminUser.uid,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, configPath);
  }

  if (previousTrackId && previousTrackId !== 'default') {
    await deleteTrackDocuments(previousTrackId, previousChunkCount);
  }
}

export function subscribeToCustomMusic(
  onTrackLoaded: (music: LoadedCustomMusic) => void,
  onError?: (error: Error) => void
): () => void {
  const configPath = `${SETTINGS_COLLECTION}/${CUSTOM_MUSIC_DOC_ID}`;
  let currentLoadToken = 0;
  let lastLoadedTrackId: string | null = null;

  const unsubscribe = onSnapshot(
    doc(db, SETTINGS_COLLECTION, CUSTOM_MUSIC_DOC_ID),
    async (snapshot) => {
      const loadToken = ++currentLoadToken;

      if (!snapshot.exists()) {
        lastLoadedTrackId = null;
        onTrackLoaded({
          active: false,
          trackId: null,
          fileName: null,
          mimeType: null,
          sizeBytes: 0,
          arrayBuffer: null,
          blob: null,
        });
        return;
      }

      const data = snapshot.data();
      if (!data?.active || typeof data.trackId !== 'string' || data.trackId === 'default') {
        lastLoadedTrackId = null;
        onTrackLoaded({
          active: false,
          trackId: null,
          fileName: null,
          mimeType: null,
          sizeBytes: 0,
          arrayBuffer: null,
          blob: null,
        });
        return;
      }

      const trackId = data.trackId;
      if (trackId === lastLoadedTrackId) {
        return;
      }

      const chunkCount = Math.max(0, Math.min(MAX_CHUNKS, Number(data.chunkCount) || 0));
      const mimeType: AllowedAudioMime =
        data.mimeType === 'audio/wav' || data.mimeType === 'audio/ogg'
          ? data.mimeType
          : 'audio/mpeg';
      const fileName = typeof data.fileName === 'string' ? data.fileName : 'custom-music';
      const sizeBytes = Number(data.sizeBytes) || 0;

      if (chunkCount === 0) {
        return;
      }

      try {
        const chunkPromises = Array.from({ length: chunkCount }, (_, idx) => {
          const chunkId = formatChunkId(idx);
          return getDoc(doc(db, TRACKS_COLLECTION, trackId, 'chunks', chunkId));
        });

        const chunkSnaps = await Promise.all(chunkPromises);
        if (loadToken !== currentLoadToken) return;

        const base64Parts: string[] = [];
        for (const snap of chunkSnaps) {
          if (!snap.exists()) {
            throw new Error('Custom music track data is incomplete.');
          }
          const chunkData = snap.data()?.data;
          if (typeof chunkData !== 'string') {
            throw new Error('Invalid custom music chunk payload.');
          }
          base64Parts.push(chunkData);
        }

        const bytes = base64ToUint8Array(base64Parts.join(''));
        const arrayBuffer = bytes.buffer.slice(
          bytes.byteOffset,
          bytes.byteOffset + bytes.byteLength
        ) as ArrayBuffer;
        const blob = new Blob([arrayBuffer], { type: mimeType });

        lastLoadedTrackId = trackId;
        onTrackLoaded({
          active: true,
          trackId,
          fileName,
          mimeType,
          sizeBytes,
          arrayBuffer,
          blob,
        });
      } catch (err) {
        if (loadToken !== currentLoadToken) return;
        onError?.(err instanceof Error ? err : new Error('Failed to load custom background music.'));
      }
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, configPath);
      } catch (wrapped) {
        onError?.(wrapped instanceof Error ? wrapped : new Error('Failed to sync custom music.'));
      }
    }
  );

  return unsubscribe;
}
