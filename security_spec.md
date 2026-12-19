# Suraksh Firestore Security Specification

## 1. Data Invariants
1. Every personal safety document (`contacts`, `journeys`, `places`, `sosEvents`, `sosCallAttempts`, `plateCaptures`, `private/profile`, `private/preferences`, `private/autoSos`) belongs strictly to an existing `/users/{userId}` document where `userId == request.auth.uid` and `request.auth.token.email_verified == true`.
2. PII (`profile`, `phone`, `contacts`, `sosEvents`, `sosCallAttempts`, `places`, `autoSos`) is never readable or listable by any other signed-in user. External emergency contacts never read Firestore directly; they view a minimal live-location projection only through the backend route gated by a 256-bit secret share token.
3. All `ownerId` and `createdAt` fields are immutable once written; `createdAt == request.time` on creation and `updatedAt == request.time` on creation and update.
4. `journeys` with `status == 'COMPLETED'`, `sosEvents` with `status == 'RESOLVED'`, and `sosCallAttempts` in terminal states (`ACKNOWLEDGED`, `COMPLETED`, `NO_ANSWER`, `BUSY`, `FAILED`, `CANCELED`, `UNCONFIGURED`, `SKIPPED_BLOCKED`) are terminally locked against subsequent edits.
5. Every document enforces strict `keys().hasAll(...)` + `keys().hasOnly(...)` on creation and named `affectedKeys().hasOnly(...)` on updates, with string `.size()` bounds on every string field, list `.size() <= 20` on `autoSos.contactPriorityOrder`, and `isValidId()` on all document IDs.
6. Every `sosCallAttempts/{attemptId}` document created MUST reference an existing parent `/users/{userId}/sosEvents/$(incoming().eventDocId)` document.
7. Existing 11-field `sosEvents` documents remain valid on update while optional AutoSOS fields (`detectionType`, `isTest`, `confidenceScore`, `callStatus`, `answeredByName`, `answeredByPhone`, `acknowledgementStatus`, `acknowledgedByName`, `acknowledgedAtMillis`, `acknowledgementNote`, `locationSharingStatus`, `locationUpdatedAtMillis`, `liveShareToken`, `resolvedAtMillis`, `providerSummary`) are strictly type- and bound-checked whenever present.

## 2. The "Dirty Dozen" Payloads (All Must Return `PERMISSION_DENIED`)
1. **Cross-user read**: Signed-in user `uid_A` attempts `get(/users/uid_B/private/autoSos)` or `get(/users/uid_B/contacts/c1)`.
2. **Unverified email write**: User with `email_verified == false` attempts `set(/users/uid_A/private/autoSos, ...)`.
3. **Orphan subcollection write**: User `uid_A` attempts creating `/users/uid_A/sosCallAttempts/a1` before `/users/uid_A` or referenced `sosEvents/{eventDocId}` exists.
4. **Identity spoofing**: User `uid_A` attempts creating `/users/uid_A/sosCallAttempts/a1` with `ownerId: "uid_B"`.
5. **Shadow field injection**: User `uid_A` sends `{ ..., isAdmin: true }` on `/users/uid_A/private/autoSos` or `/users/uid_A/sosEvents/e1`.
6. **ID poisoning**: User `uid_A` writes `/users/uid_A/sosCallAttempts/../../../bad$id` or 200-char ID.
7. **Timestamp forgery**: User `uid_A` sends a backdated client timestamp instead of `request.time` for `createdAt` or `updatedAt`.
8. **Immutable field mutation**: User `uid_A` attempts to change `ownerId`, `createdAt`, or `eventDocId` during an update on `/users/uid_A/sosCallAttempts/a1`.
9. **Terminal state bypass (Journey / SOS)**: User `uid_A` attempts to reopen a `RESOLVED` SOS event back to `ACTIVE` or update `locationLabel` after resolution.
10. **Terminal state bypass (Call Attempt)**: User `uid_A` attempts to overwrite a `FAILED` or `ACKNOWLEDGED` call attempt back to `IN_PROGRESS`.
11. **Value/Size/Array poisoning**: User `uid_A` writes 50 items into `autoSos.contactPriorityOrder` (`> 20`), `cancellationSeconds: 999` (`> 60`), `confidenceScore: 250` (`> 100`), or a 1MB string into `providerSummary` (`> 300`).
12. **Blanket collection list**: Any user attempts `list` on `/users` or `/users/uid_B/sosCallAttempts` or `/users/uid_B/sosEvents`.
