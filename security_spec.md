# Security Specification — NEXUS AI MANAGER Firestore Rules

## 1. Data Invariants
1. **Default Deny**: Every unmatched path is denied read and write (`match /{document=**}`).
2. **Verified Identity**: All reads and writes require `request.auth != null` and `request.auth.token.email_verified == true`.
3. **Master Gate Parent Sync**: Every subcollection under `/users/{userId}` (`channels`, `drafts`, `auditLogs`, `chatMessages`, `settings`) verifies that the parent `/users/{userId}` document exists and its `ownerId == request.auth.uid` (or `isAdmin()`).
4. **Immutable Ownership & Timestamps**: `ownerId` and `createdAt` can never change on update. `createdAt == request.time` on create; `updatedAt == request.time` on update.
5. **No Shadow Fields**: Every `create` verifies `keys().hasAll(...)` and `keys().hasOnly(...)`. Every `update` action branch validates `affectedKeys().hasOnly(...)` and invokes `isValid[Entity](incoming())`.
6. **Terminal State Lock**: Once a `DraftPost` reaches `published` or `cancelled`, non-admin updates are rejected.
7. **Immutable Audit Logs**: `auditLogs` entries can be created and read by their owner/admin, never updated by non-admins.
8. **No Base64 Blobs**: All string fields have strict `.size()` caps preventing 1MB document poisoning.
9. **Safe Queries**: Every `allow list` verifies `resource.data.ownerId == request.auth.uid || isAdmin()`.
10. **Path ID Hardening**: Every single-doc `get`, `create`, `update`, `delete` enforces `isValidId(id)` (`<= 128` chars, `^[a-zA-Z0-9_\-]+$`).

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Identity Spoofing on Channel Create**: `{ ownerId: "victim_uid", chatId: -100123, title: "Test", canPostMessages: true, connected: true, createdAt: serverTime, updatedAt: serverTime }` -> `PERMISSION_DENIED`.
2. **Ghost / Shadow Field Injection**: `{ ownerId: auth.uid, chatId: -100123, title: "Test", canPostMessages: true, connected: true, isVerified: true, createdAt: serverTime, updatedAt: serverTime }` -> `PERMISSION_DENIED`.
3. **Client-Forged Timestamp**: `{ ownerId: auth.uid, chatId: -100123, title: "Test", canPostMessages: true, connected: true, createdAt: "2020-01-01T00:00:00Z", updatedAt: serverTime }` -> `PERMISSION_DENIED`.
4. **Email Spoofing (Unverified Admin Email)**: Token `{ email: "suhtobinatillayev@gmail.com", email_verified: false }` trying to read `/admins/{uid}` -> `PERMISSION_DENIED`.
5. **Oversized String / Resource Poisoning**: `DraftPost.content` with 10,000 characters -> `PERMISSION_DENIED`.
6. **Invalid Document ID Poisoning**: Creating `/users/{uid}/channels/bad$id%20!` or ID > 128 chars -> `PERMISSION_DENIED`.
7. **Terminal Draft Mutation**: Updating a `DraftPost` whose existing `status == "published"` back to `"pending_approval"` as non-admin -> `PERMISSION_DENIED`.
8. **Type Poisoning on Update**: Updating `ConnectedChannel.title` to boolean `true` -> `PERMISSION_DENIED`.
9. **Cross-User Read (PII/Workspace Leak)**: User A reading `/users/{userB}/channels/{chId}` -> `PERMISSION_DENIED`.
10. **Cross-User List Query**: User A listing `/users/{userB}/drafts` -> `PERMISSION_DENIED`.
11. **Self-Assigned Admin Escalation**: Non-admin creating `/admins/{selfUid}` with `{ uid: selfUid, email: "x@y.com", role: "admin", ... }` -> `PERMISSION_DENIED`.
12. **Audit Log Tampering**: Owner attempting to `update` an existing `/users/{uid}/auditLogs/{logId}` -> `PERMISSION_DENIED`.
