# Security Specification — ClientCheck Private Share Links

## Data Invariants
1. A `/projects/{projectId}` document belongs exclusively to a single verified Google account (`ownerUid == request.auth.uid`) and cannot be read, listed, updated, or deleted by any other user or unauthenticated visitor.
2. A `/sharedProjects/{shareToken}` document uses a 24–64 char unguessable token ID (`^[a-zA-Z0-9_-]+$`), contains zero owner PII (no email, phone, or display name), and explicitly forbids collection listing (`allow list: if false`).
3. Creating a `/projects/{projectId}` or `/sharedProjects/{shareToken}` requires both documents to exist atomically via `existsAfter` / `getAfter` with matching `ownerUid`, `projectId`, and `shareToken`.
4. Tasks under `/sharedProjects/{shareToken}/tasks/{taskId}` are readable only when the exact `shareToken` document exists, and writable/deletable solely by the verified `ownerUid` of that parent project. Each task bounds `subtasks` to `<= 50` entries.
5. Comments under `/sharedProjects/{shareToken}/comments/{commentId}` allow zero-login creation ONLY when the parent project exists with `clientCommentsEnabled == true`, AND the incoming comment has `isOwner == false`, `resolved == false`, and `createdAt == request.time`. Only the verified project owner can resolve, edit, or delete comments.
6. Immutable fields (`ownerUid`, `projectId`, `createdAt`, and comment `taskId`/`subtaskId`/`author`/`isOwner`) cannot be changed on update.

## Dirty Dozen Adversarial Payloads
1. **Unauthenticated list of `/projects`** -> `PERMISSION_DENIED` (`allow list` requires `isVerifiedUser() && resource.data.ownerUid == request.auth.uid`).
2. **List/scrape `/sharedProjects`** -> `PERMISSION_DENIED` (`allow list: if false`).
3. **Unauthenticated `get` on `/projects/{projectId}`** -> `PERMISSION_DENIED`.
4. **Other signed-in user reading `/projects/{ownerProjectId}`** -> `PERMISSION_DENIED`.
5. **Identity spoofing on project create** (`ownerUid: "victim_uid"`) -> `PERMISSION_DENIED`.
6. **Shadow/ghost field on project create** (`isAdmin: true`) -> `PERMISSION_DENIED` (`hasOnly` check).
7. **Short/weak `shareToken`** (`"abc123"`) -> `PERMISSION_DENIED` (`isValidShareToken` min 24 chars).
8. **Anonymous client trying to create/update/delete a task** -> `PERMISSION_DENIED`.
9. **Anonymous client spoofing owner comment** (`isOwner: true`) -> `PERMISSION_DENIED`.
10. **Anonymous client pre-resolving a comment or forging `createdAt`** (`resolved: true` or client timestamp) -> `PERMISSION_DENIED`.
11. **Anonymous client commenting when `clientCommentsEnabled == false`** -> `PERMISSION_DENIED`.
12. **Resource poisoning** (task title > 240 chars, comment text > 1500 chars, or > 50 subtasks) -> `PERMISSION_DENIED`.
