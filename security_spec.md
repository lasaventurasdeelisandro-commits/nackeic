# NAKEIC Firestore Security Specification (Phase 0)

## Data Invariants
1. A `/publicUsers/{userId}` document must have `uid == userId == request.auth.uid`, verified email (`request.auth.token.email_verified == true`), and zero PII fields (`email`, `phoneNumber`).
2. A `/users/{userId}/private/account` document contains PII (`email`, optional `phoneNumber`) and is strictly readable/writable only by `request.auth.uid == userId` with `docId == 'account'`.
3. Every `createdAt` and `updatedAt` timestamp must strictly equal `request.time`.
4. Shadow/ghost fields (such as `isAdmin`, `role`, `coins`, `diamonds`) are rejected via strict `keys().hasOnly(...)` and `affectedKeys().hasOnly(...)` guards.

## Dirty Dozen Adversarial Payloads (Must Return PERMISSION_DENIED)
1. Unauthenticated read or write to `/publicUsers/{uid}` or `/users/{uid}/private/account`.
2. Unverified email (`email_verified == false`) attempting to create `/publicUsers/{uid}`.
3. Identity spoofing: user A creating `/publicUsers/userB` or setting `uid: "userB"` in document data.
4. Shadow privilege escalation: adding `isAdmin: true` or `role: "admin"` during create/update.
5. PII leak attempt: user B calling `get` or `list` on `/users/userA/private/account`.
6. Oversized document ID (>128 chars or invalid characters) on `/publicUsers/{badId}`.
7. Oversized `bio` (>240 chars) or `displayName` (>80 chars) value poisoning attack.
8. Type poisoning: updating `isOnline` to a string or `displayName` to a boolean.
9. Client-forged `createdAt` or `updatedAt` timestamp not equal to `request.time`.
10. Modifying immutable `uid` or `createdAt` on `update`.
11. Writing arbitrary document IDs under `/users/{uid}/private/{otherDoc}` instead of `account`.
12. Deleting another user's `/publicUsers/{otherUid}` document.
