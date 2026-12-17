# NAKEIC Firestore Security Specification

## Data Invariants
1. A `/publicUsers/{userId}` document must have `uid == userId == request.auth.uid`, verified email (`request.auth.token.email_verified == true`), zero PII fields (`email`, `phoneNumber`), and may publish bounded ECDH P-256 public identity keys (`e2eePublicKey <= 512` chars, `e2eeFingerprint <= 128` hex chars). Private keys are NEVER stored in Firestore.
2. A `/users/{userId}/private/account` document contains PII (`email`, optional `phoneNumber`) and is strictly readable/writable only by `request.auth.uid == userId` with `docId == 'account'`.
3. A `/directChats/{chatId}` document binds exactly two distinct participant UIDs (`uidA` and `uidB`), immutable after creation, and is readable/updatable only by `uidA` or `uidB`. Encrypted message previews (`lastMessageText`) are bounded to 500 chars.
4. A `/directChats/{chatId}/messages/{messageId}` document requires parent `directChats/$(chatId)` membership via `get()` Master Gate, requires `senderUid == request.auth.uid` on creation, stores end-to-end encrypted AES-256-GCM envelopes in `text` (bounded <= 8192 chars), and only permits the original sender to edit (`text`, `isEdited`, `updatedAt`) or soft-delete (`isDeleted`, `text`, `updatedAt`).
5. A `/callSignals/{callId}` document binds `callerUid` and `calleeUid` (`callerUid != calleeUid`) for cross-device WebRTC signaling with immutable `offerSdp`, `callerE2eePubKey`, and participants after creation; the callee writes `answerSdp`, `calleeE2eePubKey`, and `calleeFrameE2ee` on answer, while `/callSignals/{callId}/candidates/{candidateId}` requires parent `callSignals/$(callId)` participation.
6. Every `createdAt` and `updatedAt` timestamp must strictly equal `request.time`.
7. Shadow/ghost fields (such as `isAdmin`, `role`, `coins`, `diamonds`) are rejected via strict `keys().hasOnly(...)` and `affectedKeys().hasOnly(...)` guards.

## Dirty Dozen Adversarial Payloads (Must Return PERMISSION_DENIED)
1. Unauthenticated read or write to `/publicUsers/{uid}`, `/users/{uid}/private/account`, `/directChats/{chatId}`, or `/callSignals/{callId}`.
2. Unverified email (`email_verified == false`) attempting to create `/publicUsers/{uid}`, `/directChats/{chatId}`, messages, or calls.
3. Identity spoofing: user A creating `/publicUsers/userB`, or sending a message in `/directChats/{chatId}/messages/{msgId}` with `senderUid: "userB"`.
4. Shadow privilege escalation: adding `isAdmin: true`, `privateKey`, or `role: "admin"` during create/update on any collection.
5. PII leak attempt: user B calling `get` or `list` on `/users/userA/private/account`.
6. Cross-chat snooping: user C (not `uidA` or `uidB`) reading or listing `/directChats/{chatId}` or `/directChats/{chatId}/messages`.
7. Oversized `text` (>8192 chars), `e2eePublicKey` (>512 chars), `bio` (>240 chars), `displayName` (>80 chars), or `offerSdp` (>16384 chars) poisoning attack.
8. Type poisoning: updating `isOnline` to a string, `callerFrameE2ee` to a string, `isVideo` to a string, or `durationSeconds` to a negative number.
9. Client-forged `createdAt` or `updatedAt` timestamp not equal to `request.time`.
10. Modifying immutable `uid`, `uidA`, `uidB`, `senderUid`, `offerSdp`, `callerE2eePubKey`, or `createdAt` on `update`.
11. Deleting or editing another participant's message in `/directChats/{chatId}/messages/{msgId}`.
12. Hijacking a call signal by setting `calleeUid == callerUid` or updating `callerUid`/`calleeUid` on an active call.
