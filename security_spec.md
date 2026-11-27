# Mi Salud 360 — Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. **Strict Single-User Isolation**: Every document under `/users/{userId}` and all 12 subcollections belongs exclusively to `request.auth.uid == userId`. No user can ever read, list, create, update, or delete another user's health records.
2. **Master Gate Parent Integrity**: No subcollection document (`labReports`, `hydrationLogs`, `sleepLogs`, `weightLogs`, `activityLogs`, `habits`, `goals`, `appointments`, `weeklyMenus`, `pantry`, `shoppingItems`, `dailyTasks`) can be read (`get`), created, updated, or deleted unless the parent `/users/{userId}` document exists.
3. **Verified Identity for Writes**: All write operations require `request.auth.token.email_verified == true`.
4. **Temporal & Ownership Immutability**: `userId` and `createdAt` are immutable after creation; `createdAt` on create and `updatedAt` on create/update must strictly equal `request.time`.
5. **Bounded Payloads & Path Hardening**: Every document ID matches `^[a-zA-Z0-9_\-]+$` (max 128 chars), every string enforces explicit `.size()`, every array enforces explicit `.size() <= MAX`, and no unexpected ghost keys are accepted (`hasOnly`).

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Cross-User Profile Read (PII Leak)**: User B attempts `get(/users/userA)` -> `PERMISSION_DENIED`.
2. **User Collection Enumeration**: Any user attempts `list(/users)` -> `PERMISSION_DENIED`.
3. **Unverified Email Write**: User A with `email_verified: false` attempts `create(/users/userA)` -> `PERMISSION_DENIED`.
4. **Identity Spoofing on Subcollection**: User A attempts `create(/users/userA/labReports/lab1)` with `userId: "userB"` -> `PERMISSION_DENIED`.
5. **Shadow / Ghost Field Injection**: User A sends `create(/users/userA/weightLogs/w1)` with extra key `isAdmin: true` -> `PERMISSION_DENIED`.
6. **Client-Forged Timestamp**: User A sends `createdAt: "2020-01-01T00:00:00Z"` instead of `request.time` -> `PERMISSION_DENIED`.
7. **Immutable Field Tampering**: User A attempts `update(/users/userA/goals/g1)` modifying `createdAt` or `userId` -> `PERMISSION_DENIED`.
8. **ID Poisoning**: User A attempts `create(/users/userA/pantry/../../../evil)` with invalid characters -> `PERMISSION_DENIED`.
9. **Resource Exhaustion / 1MB String**: User A sends `medicalNotes` of 5,000 characters on `labReports` -> `PERMISSION_DENIED`.
10. **Unbounded Array Injection**: User A sends `allergies` array with 100 entries (limit 50) -> `PERMISSION_DENIED`.
11. **Value Poisoning on Allowed Update Field**: User A updates `currentWeightKg` on `/users/userA` with a string `"heavy"` instead of a number -> `PERMISSION_DENIED`.
12. **Orphaned Subcollection Write**: User A attempts `create(/users/userA/hydrationLogs/h1)` before `/users/userA` exists -> `PERMISSION_DENIED`.
