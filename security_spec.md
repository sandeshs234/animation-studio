# Firestore Security Architecture Specification (`security_spec.md`)

## 1. Data Invariants
1. **Identity Integrity**: Every document across `/users/{userId}/public/profile`, `/users/{userId}/private/account`, `/workstationSync/{recordId}`, and `/workstationSync/{recordId}/notes/{noteId}` must enforce `ownerId == request.auth.uid` on creation and preserve `ownerId` immutably on update.
2. **Verified Authentication**: All client reads and writes require `request.auth != null` and `request.auth.token.email_verified == true`.
3. **PII Isolation**: Email addresses are stored exclusively in `/users/{userId}/private/account`, isolated from `/users/{userId}/public/profile`, and readable only by the verified document owner.
4. **Master Gate Relational Sync**: Notes under `/workstationSync/{recordId}/notes/{noteId}` require `exists()` and ownership verification against parent `/workstationSync/$(recordId)` via `get()`.
5. **Terminal State Locking**: Once a `workstationSync` record reaches `status == 'archived'` or a note reaches `status == 'locked'`, subsequent client updates are rejected.
6. **Temporal Integrity & Anti-Update-Gap**: `createdAt == request.time` on create (immutable thereafter) and `updatedAt == request.time` on create/update, with `keys().hasOnly(...)` and `affectedKeys().hasOnly(...)` blocking shadow/ghost fields.
7. **Volumetric Bounds & ID Hardening**: Document IDs match `^[a-zA-Z0-9_\-]+$` (`<= 128` chars), strings are bounded (`title <= 160`, `summary <= 1000`, `body <= 1000`), and `tags` is strictly bounded (`<= 10` items).

---

## 2. The "Dirty Dozen" Adversarial Payloads (Expected: `PERMISSION_DENIED`)

1. **Identity Spoofing on Create**: Creating `/workstationSync/rec_spoof` with `ownerId: "victim-uid"` while authenticated as `"attacker-uid"`.
2. **Unverified Email Bypass**: Authenticated write where `request.auth.token.email_verified == false`.
3. **Shadow / Ghost Field Injection (Create)**: Creating `/workstationSync/rec_ghost` with all valid keys plus `"isAdmin": true` or `"role": "superuser"`.
4. **Shadow / Ghost Field Injection (Update)**: Updating `/workstationSync/rec_1` to inject `"systemVerified": true` alongside `"title"`.
5. **Owner Hijack (Update)**: Updating `/workstationSync/rec_1` to reassign `ownerId` to another UID.
6. **Client-Forged Timestamp**: Creating `/workstationSync/rec_time` with `createdAt: "2020-01-01T00:00:00Z"` instead of `request.time`.
7. **Immutable `createdAt` Tampering**: Updating `/workstationSync/rec_1` while mutating `createdAt`.
8. **Terminal State Violation**: Updating a `workstationSync` document whose existing `status` is `'archived'`, or updating a note whose existing `status` is `'locked'`.
9. **ID Poisoning / Oversized Document ID**: Writing to `/workstationSync/` + 200-character or `$bad/id` string ID.
10. **PII Cross-User Read**: Authenticated user A reading `/users/userB/private/account`.
11. **Orphaned Subcollection Note**: Creating `/workstationSync/nonexistent_parent/notes/note_1` where parent does not exist or belongs to another user.
12. **Unbounded Array / Payload Exhaustion**: Creating `/workstationSync/rec_tags` with `tags` containing 15 items (`> 10`), non-string first element `[123]`, or a 2,000-character `summary`.
