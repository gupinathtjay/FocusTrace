# FocusTrace Firestore Security Specification

## Data Invariants
1. All workspace documents reside strictly under `/users/{userId}/...` and belong exclusively to that verified owner (`request.auth.uid == userId && request.auth.token.email_verified == true`).
2. PII (`email`, `displayName`) is isolated inside `/users/{userId}/profile/{docId}` and is never publicly readable or listable.
3. No unverified user (`email_verified == false`) or unauthenticated caller may read or write any workspace subcollection.
4. All document IDs (`userId`, `taskId`, `scheduleId`, etc.) must match `^[a-zA-Z0-9_-]+$` and length `<= 128`.
5. All `createdAt` fields on create and `updatedAt` fields on create/update must equal `request.time`.
6. Ownership (`userId`) and `createdAt` are immutable once created.
7. All `create` writes enforce exact `hasAll` and `hasOnly` key allowlists; all `update` writes invoke entity-specific `isValid*()` validators and `affectedKeys().hasOnly(...)`.
8. Incognito URLs, passwords, messages, and form inputs are prohibited from schemas and rules.

## The "Dirty Dozen" Payloads (Expected Result: PERMISSION_DENIED)
1. Unauthenticated read of `/users/u1/tasks/t1` -> PERMISSION_DENIED.
2. Unverified email user (`email_verified: false`) writing `/users/u1/profile/main` -> PERMISSION_DENIED.
3. Cross-user access (`uid: u2` reading `/users/u1/tasks/t1`) -> PERMISSION_DENIED.
4. Identity spoofing (`uid: u1` writing `userId: "u2"` inside `/users/u1/tasks/t1`) -> PERMISSION_DENIED.
5. Ghost field / shadow update (`isAdmin: true` or `extraField: "x"`) -> PERMISSION_DENIED.
6. Admin privilege escalation (`uid: u1` writing `/admins/u1`) -> PERMISSION_DENIED.
7. Invalid document ID (1.5KB string or invalid characters in `taskId`) -> PERMISSION_DENIED.
8. Client-spoofed `createdAt` or `updatedAt` timestamp != `request.time` -> PERMISSION_DENIED.
9. Changing immutable `userId` or `createdAt` during `update` -> PERMISSION_DENIED.
10. Unbounded string poisoning (`title` > 160 chars or `domain` > 120 chars) -> PERMISSION_DENIED.
11. Invalid task duration (`estimatedMinutes: 0` or `estimatedMinutes: 9999`) or invalid priority -> PERMISSION_DENIED.
12. Terminal state tampering (`COMPLETED` task update violating allowed fields or invalid status enum) -> PERMISSION_DENIED.
