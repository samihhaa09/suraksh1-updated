# Suraksh Firestore Security Specification

## 1. Data Invariants
1. Every personal safety document (`contacts`, `journeys`, `places`, `sosEvents`, `plateCaptures`, `private/profile`, `private/preferences`) belongs strictly to an existing `/users/{userId}` document where `userId == request.auth.uid` and `request.auth.token.email_verified == true`.
2. PII (`profile`, `phone`, `contacts`, `sosEvents`, `places`) is never readable or listable by any other signed-in user.
3. All `ownerId` and `createdAt` fields are immutable once written; `createdAt == request.time` on creation and `updatedAt == request.time` on creation and update.
4. `journeys` with `status == 'COMPLETED'` and `sosEvents` with `status == 'RESOLVED'` are terminally locked against subsequent edits.
5. Every document enforces strict `keys().hasAll(...)` + `keys().hasOnly(...)` on creation and `affectedKeys().hasOnly(...)` on named action updates, with string `.size()` bounds on every string field and `isValidId()` on all document IDs.

## 2. The "Dirty Dozen" Payloads (All Must Return `PERMISSION_DENIED`)
1. **Cross-user read**: Signed-in user `uid_A` attempts `get(/users/uid_B/contacts/c1)`.
2. **Unverified email write**: User with `email_verified == false` attempts `set(/users/uid_A/contacts/c1, ...)`.
3. **Orphan subcollection write**: User `uid_A` attempts creating `/users/uid_A/contacts/c1` before `/users/uid_A` exists.
4. **Identity spoofing**: User `uid_A` attempts creating `/users/uid_A/contacts/c1` with `ownerId: "uid_B"`.
5. **Shadow field injection**: User `uid_A` sends `{ ..., isAdmin: true }` on `/users/uid_A/private/profile`.
6. **ID poisoning**: User `uid_A` writes `/users/uid_A/places/../../../bad$id` or 200-char ID.
7. **Timestamp forgery**: User `uid_A` sends a backdated client timestamp instead of `request.time` for `createdAt` or `updatedAt`.
8. **Immutable field mutation**: User `uid_A` attempts to change `ownerId` or `createdAt` during an update on `/users/uid_A/contacts/c1`.
9. **Terminal state bypass (Journey)**: User `uid_A` attempts to update a `COMPLETED` journey back to `ACTIVE`.
10. **Terminal state bypass (SOS)**: User `uid_A` attempts to reopen a `RESOLVED` SOS event back to `ACTIVE`.
11. **Value/Size poisoning**: User `uid_A` writes a 1MB string into `plateCaptures.plateNumber` (`> 32` chars) or `places.name` (`> 140` chars).
12. **Blanket collection list**: Any user attempts `list` on `/users` or `/users/uid_B/sosEvents`.
