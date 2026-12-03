# Codexia Firestore Security Specification

## 1. Data Invariants
1. **Strict Owner Isolation**: Every workspace profile (`/users/{userId}`), wiki page (`/users/{userId}/pages/{pageId}`), and page revision (`/users/{userId}/pages/{pageId}/revisions/{revisionId}`) is strictly readable and writable only by the verified authenticated owner (`request.auth.uid == userId && request.auth.token.email_verified == true`).
2. **Master Gate Relational Sync**: A wiki page cannot be created, updated, or read individually unless the parent `/users/{userId}` workspace profile exists (or is created atomically in the same batch via `existsAfter`). A revision cannot exist unless both `/users/{userId}` and `/users/{userId}/pages/{pageId}` exist.
3. **Immutable Identity & Timestamps**: `ownerId`, `id`, `pageId`, and `createdAt` are immutable after creation. All `createdAt` (on create) and `updatedAt` (on create/update) values must equal `request.time`.
4. **Volumetric & Schema Strictness**: Every string has explicit `.size()` bounds synchronized verbatim with `firebase-blueprint.json`. No shadow/unknown fields are permitted (`hasOnly`). `linkedPageIds` is bounded to `<= 200` valid IDs.
5. **Immutable Revision Log**: `PageRevision` documents are append-only (`allow update: if false;`) so historical snapshots cannot be tampered with.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Unauthenticated Read**: `get /users/alice/pages/p1` with `auth == null` -> `PERMISSION_DENIED`.
2. **Unverified Email Write**: `create /users/alice` with `auth.uid == 'alice'`, `email_verified == false` -> `PERMISSION_DENIED`.
3. **Cross-Tenant Read**: `get /users/alice/pages/p1` with `auth.uid == 'bob'` -> `PERMISSION_DENIED`.
4. **Cross-Tenant List Scraping**: `list /users/alice/pages` with `auth.uid == 'bob'` -> `PERMISSION_DENIED`.
5. **Identity Spoofing on Create**: `create /users/alice/pages/p1` with `ownerId: 'bob'` -> `PERMISSION_DENIED`.
6. **Shadow Field Injection**: `create /users/alice/pages/p1` with extra field `isAdmin: true` -> `PERMISSION_DENIED`.
7. **ID Poisoning**: `create /users/alice/pages/../../bad$id` with invalid path characters or >128 chars -> `PERMISSION_DENIED`.
8. **Client-Forged Timestamp**: `create /users/alice/pages/p1` with `createdAt` set to a past client timestamp instead of `request.time` -> `PERMISSION_DENIED`.
9. **Immutable Field Tampering**: `update /users/alice/pages/p1` attempting to alter `ownerId` or `createdAt` -> `PERMISSION_DENIED`.
10. **Value Poisoning on Update**: `update /users/alice/pages/p1` sending `title: 12345` or `title` > 200 chars -> `PERMISSION_DENIED`.
11. **Array Flood Attack**: `create /users/alice/pages/p1` with `linkedPageIds` length > 200 or non-string element -> `PERMISSION_DENIED`.
12. **Revision Tampering**: `update /users/alice/pages/p1/revisions/r1` attempting to rewrite historical snapshot -> `PERMISSION_DENIED`.
