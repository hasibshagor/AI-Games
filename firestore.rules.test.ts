import assert from 'node:assert/strict';

type AuthContext = {
  uid: string;
  email: string;
  email_verified: boolean;
} | null;

const SERVER_TIME = Symbol('SERVER_TIME');

function isValidId(id: unknown): id is string {
  return (
    typeof id === 'string' &&
    id.length >= 1 &&
    id.length <= 128 &&
    /^[a-zA-Z0-9_-]+$/.test(id)
  );
}

function isAdmin(auth: AuthContext, adminUids: Set<string>): boolean {
  if (!auth || !auth.email_verified) return false;
  return auth.email === 'hrshagor42@gmail.com' || adminUids.has(auth.uid);
}

function isAllowedMime(mime: unknown): boolean {
  return mime === 'audio/mpeg' || mime === 'audio/wav' || mime === 'audio/ogg';
}

function validateCustomMusicConfig(
  data: Record<string, unknown>,
  auth: AuthContext,
  existingTracks: Set<string>,
  adminUids: Set<string>
): boolean {
  if (!isAdmin(auth, adminUids)) return false;
  const required = [
    'active',
    'trackId',
    'fileName',
    'mimeType',
    'sizeBytes',
    'chunkCount',
    'updatedByUid',
    'updatedAt',
  ];
  const keys = Object.keys(data);
  if (!required.every((k) => keys.includes(k))) return false;
  if (!keys.every((k) => required.includes(k))) return false;
  if (typeof data.active !== 'boolean') return false;
  if (!isValidId(data.trackId) || data.trackId.length > 80) return false;
  if (typeof data.fileName !== 'string' || data.fileName.length > 160) return false;
  if (!isAllowedMime(data.mimeType)) return false;
  if (!Number.isInteger(data.sizeBytes) || (data.sizeBytes as number) < 0 || (data.sizeBytes as number) > 10485760) return false;
  if (!Number.isInteger(data.chunkCount) || (data.chunkCount as number) < 0 || (data.chunkCount as number) > 32) return false;
  if (!isValidId(data.updatedByUid) || data.updatedByUid !== auth!.uid) return false;
  if (data.updatedAt !== SERVER_TIME) return false;
  if (data.active) {
    if (data.trackId === 'default' || (data.fileName as string).length < 1 || (data.sizeBytes as number) < 1 || (data.chunkCount as number) < 1) {
      return false;
    }
    return existingTracks.has(data.trackId);
  }
  return data.trackId === 'default' && (data.fileName as string).length === 0 && data.sizeBytes === 0 && data.chunkCount === 0;
}

function validateLeaderboardWrite(
  incoming: Record<string, unknown>,
  existing: Record<string, unknown> | null,
  playerUid: string,
  auth: AuthContext
): boolean {
  if (!auth || !isValidId(playerUid) || auth.uid !== playerUid) return false;
  const required = ['uid', 'displayName', 'bestScore', 'updatedAt'];
  const keys = Object.keys(incoming);
  if (!required.every((k) => keys.includes(k)) || !keys.every((k) => required.includes(k))) return false;
  if (incoming.uid !== playerUid || incoming.uid !== auth.uid) return false;
  if (typeof incoming.displayName !== 'string' || incoming.displayName.length < 2 || incoming.displayName.length > 24) return false;
  if (!Number.isInteger(incoming.bestScore) || (incoming.bestScore as number) < 0 || (incoming.bestScore as number) > 5000) return false;
  if (incoming.updatedAt !== SERVER_TIME) return false;
  if (!existing) return true;
  if (incoming.uid !== existing.uid) return false;
  return (incoming.bestScore as number) >= (existing.bestScore as number);
}

const adminAuth: AuthContext = { uid: 'admin_1', email: 'hrshagor42@gmail.com', email_verified: true };
const spoofedAuth: AuthContext = { uid: 'spoof_1', email: 'hrshagor42@gmail.com', email_verified: false };
const playerA: AuthContext = { uid: 'anon_a', email: '', email_verified: false };
const playerB: AuthContext = { uid: 'anon_b', email: '', email_verified: false };
const tracks = new Set<string>(['track_123']);
const admins = new Set<string>();

const validConfig = {
  active: true,
  trackId: 'track_123',
  fileName: 'forest.mp3',
  mimeType: 'audio/mpeg',
  sizeBytes: 1024,
  chunkCount: 1,
  updatedByUid: 'admin_1',
  updatedAt: SERVER_TIME,
};

// Music security tests
assert.equal(validateCustomMusicConfig(validConfig, null, tracks, admins), false, 'Unauthenticated music write blocked');
assert.equal(validateCustomMusicConfig({ ...validConfig, updatedByUid: 'spoof_1' }, spoofedAuth, tracks, admins), false, 'Spoofed admin blocked');
assert.equal(validateCustomMusicConfig({ ...validConfig, extraAdminFlag: true }, adminAuth, tracks, admins), false, 'Shadow field blocked');
assert.equal(validateCustomMusicConfig(validConfig, adminAuth, tracks, admins), true, 'Valid admin config allowed');

// Leaderboard security tests
const validEntryA = { uid: 'anon_a', displayName: 'ScoutAlpha', bestScore: 24, updatedAt: SERVER_TIME };
assert.equal(validateLeaderboardWrite(validEntryA, null, 'anon_a', null), false, 'Unauthenticated leaderboard write blocked');
assert.equal(validateLeaderboardWrite(validEntryA, null, 'anon_a', playerB), false, 'Cross-player write blocked');
assert.equal(validateLeaderboardWrite({ ...validEntryA, uid: 'anon_b' }, null, 'anon_a', playerA), false, 'Identity spoof blocked');
assert.equal(validateLeaderboardWrite({ ...validEntryA, bestScore: 12 }, validEntryA, 'anon_a', playerA), false, 'Lower score overwrite blocked');
assert.equal(validateLeaderboardWrite({ ...validEntryA, bestScore: 99999 }, validEntryA, 'anon_a', playerA), false, 'Overflow score blocked');
assert.equal(validateLeaderboardWrite({ ...validEntryA, extra: 1 }, null, 'anon_a', playerA), false, 'Ghost field blocked');
assert.equal(validateLeaderboardWrite({ ...validEntryA, updatedAt: new Date(0) }, null, 'anon_a', playerA), false, 'Forged timestamp blocked');
assert.equal(validateLeaderboardWrite(validEntryA, null, 'anon_a', playerA), true, 'New anonymous player score allowed');
assert.equal(validateLeaderboardWrite({ ...validEntryA, displayName: 'ScoutBeta' }, validEntryA, 'anon_a', playerA), true, 'Self displayName update allowed');
assert.equal(validateLeaderboardWrite({ ...validEntryA, bestScore: 31 }, validEntryA, 'anon_a', playerA), true, 'Strictly higher personal best allowed');

console.log('All security rule invariant tests passed.');
