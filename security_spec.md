# Security Specification — Border Watch (Custom Music + Global Leaderboard)

## 1. Data Invariants
1. Regular (unauthenticated or non-admin) players may only **read (`get`)** `game_settings/custom_music` and referenced `music_tracks/{trackId}` + `chunks/{chunkId}`; they have zero write, delete, or list access to music collections.
2. Only a verified admin (`request.auth.token.email_verified == true` and matching `hrshagor42@gmail.com` or `/admins/{uid}`) may create/update `game_settings/custom_music` or create/delete `music_tracks`.
3. Public users may read (`get` and bounded `list` up to 10 entries) `leaderboard/{playerUid}` (which contains no PII: only `uid`, `displayName`, `bestScore`, `updatedAt`).
4. Authenticated players (including Firebase Anonymous Auth users) may only create/update their own `leaderboard/{playerUid}` document (`request.auth.uid == playerUid` and `incoming().uid == request.auth.uid`).
5. Players cannot delete any leaderboard record, cannot modify another player's record, and cannot lower their own `bestScore` (`incoming().bestScore >= existing().bestScore`).
6. Score bounds are constrained (`0 <= bestScore <= 5000`, integer) and `updatedAt` must equal `request.time`.

## 2. Residual Client-Side Risk (Transparent Documentation)
- Because **Border Watch** runs purely on Firebase Spark plan (client-side React + Phaser + Firestore without server-side Cloud Functions / authoritative game simulation), client-submitted `bestScore` integers in `0..5000` are validated for type, ownership, range, and monotonicity (`bestScore >= existing().bestScore`), **not** cryptographically verified against individual shots on a game server. A user tampering with client memory/devtools could submit a fabricated integer within `0..5000` for their own `uid` only. Preventing forged client scores completely would require moving round simulation/validation onto a trusted backend server (e.g., Blaze Cloud Functions or dedicated Node game server).

## 3. The "Dirty Dozen" Adversarial Payloads (Expected: `PERMISSION_DENIED`)
1. **Unauthenticated Music Write**: Unauthenticated client writes `game_settings/custom_music` -> Denied.
2. **Non-Admin Music Write**: Non-admin user updates `game_settings/custom_music` -> Denied.
3. **Unverified Admin Email Spoof**: Email matches admin with `email_verified: false` -> Denied.
4. **Unauthenticated Leaderboard Write**: `request.auth == null` creates `leaderboard/abc` -> Denied.
5. **Cross-Player Leaderboard Hijack**: Player A (`uid_a`) tries to update `leaderboard/uid_b` -> Denied (`request.auth.uid == playerUid`).
6. **Leaderboard Identity Spoof**: Player A creates `leaderboard/uid_a` with `{ uid: 'uid_b', ... }` -> Denied (`incoming().uid == request.auth.uid`).
7. **Score Downgrade Attack**: Player tries to overwrite `bestScore: 40` with `bestScore: 10` -> Denied (`bestScore >= existing().bestScore`).
8. **Score Overflow / Type Poisoning**: Player submits `bestScore: 999999` or `bestScore: "100"` -> Denied (`is int && >= 0 && <= 5000`).
9. **Leaderboard Delete Attempt**: Player tries `deleteDoc(doc(db, 'leaderboard', uid))` -> Denied (`allow delete: if false`).
10. **Shadow Ghost Field Injection**: Player sends `{ ...validEntry, isAdmin: true }` -> Denied (`hasOnly(...)`).
11. **Forged Leaderboard Timestamp**: Player submits `updatedAt: new Date(0)` -> Denied (`updatedAt == request.time`).
12. **Unbounded Leaderboard Scraping**: Client runs `getDocs(collection(db, 'leaderboard'))` without `limit(<= 10)` -> Denied (`request.query.limit <= 10`).
