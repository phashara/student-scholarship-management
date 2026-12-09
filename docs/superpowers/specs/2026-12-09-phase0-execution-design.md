# Phase 0 execution design — C1 approved

Date: 2026-12-09 (Asia/Bangkok). Status: C1 approved by the user and implemented; later Phase 0 slices remain proposals.

## Intent and sources

Make the existing scholarship application system safe and consistent before the donation system goes live. Codex owns Phase 0; Claude owns Phase 2A. The first deliverable is C1 plus the shared role-claims contract.

Read these in order of specificity: `2026-12-09-phase0-handoff-codex.md`, the shared contracts in `2026-12-09-donation-system-design.md`, `docs/HANDOFF.md`, then `CLAUDE.md` and `README.md`. The newer specs explicitly remove donation emails. This work does not reintroduce them.

## Verified current state

- Checkout: `main`, commit `2e74fb6`; GitHub `main` was independently checked and matches `2e74fb641e8a2f1f686c1152ac40740037f18c24`. No open PRs were returned. `docs/` was already untracked before this work. Preserve those source documents.
- `node --test tests/*.cjs`: 60 passed, 0 failed on Node v24.22.0. Root and Functions dependencies are absent; lint/build have not been validated.
- `bootstrapFirstAdmin` lacks App Check, an identity allowlist and a transactional marker. Rules permit an admin to delete the marker.
- Contrary to one sentence in the handoff, current `setAdminClaim` already merges/removes the `admin` key. It still lacks the generic role contract, refresh-token revocation and self-lockout protection.
- `scholarship_applications` also permits direct admin writes. Closing only the three collections named in H2 would leave an audit/validation bypass.
- Status lookup exposes the token-bearing document ID. Client updates drop `undefined`; both edit-modal hooks and the listener demand check have the reported defects.

## Goals, exclusions and constraints

Deliver C1 first, followed by validated/audited writes, submission and status correctness, UI/cache repairs, export/print repairs and CI. Preserve Thai UI, English identifiers/comments, `.cjs` tests, Node 22 deployment, region `asia-southeast1` and named DB `ai-studio-fe3c4a48-112f-4eaf-a043-a8df974c73b0`. Do not move Firebase projects, change scoring policy, implement donation code or touch Claude-owned `tests/rules/**`, `storage.rules`, `donate/**`, `src/donation/**`, `functions/src/donations.ts` or `tests/donation-*.cjs`.

A failure must not display success, erase unsent input or replace confirmed records with a partial cache. Changes to existing data require a preview and explicit execution step; reading a list must never mutate records.

## Approaches

1. **One Phase 0 change:** simpler scheduling, but delays the claims dependency and makes review and recovery harder.
2. **Ordered, independently verifiable slices (recommended):** ship C1/claims first; retain a separate roadmap for the remaining subsystems, with detailed plans before each slice. This matches the handoff's merge order and reduces overlap with Claude.
3. **Build donations and repairs together:** conflicts with the recorded ownership split and is excluded.

The user approved implementing C1 using approach 2 on 2026-12-09; this does not approve the later deferred policy decisions. The accompanying implementation plan covers only the first slice; the roadmap covers every remaining handoff item.

## First-slice design and interfaces

### Bootstrap identity

Use an exact-email allowlist supplied as the Functions string parameter `BOOTSTRAP_ADMIN_EMAILS` (comma-separated). Trim and lowercase entries; compare complete addresses. An empty list denies all bootstrap calls. This chooses the allowlist option allowed by the handoff and avoids allowing every university account to claim admin. Never hardcode a personal email or invent the authorized operator. Parameter configuration is required before deployment, not before writing/testing the code.

### Shared claims

`setRoleClaims({ email, changes, operationId })` accepts `changes: Partial<Record<'admin' | 'donation_admin' | 'scholarship_admin', boolean>>` and a UUID operation ID. `true` grants; `false` deletes the key. Reject empty changes, unknown keys and non-boolean values. Preserve unrelated custom claims, including values the scholarship service does not interpret. Only a verified, enabled, currently authorized super-admin may invoke it. `setAdminClaim({ email, admin?, operationId? })` remains as a compatibility wrapper; missing `admin` retains the current grant behavior, while malformed non-boolean values are rejected.

Conservative builder choice: reject every request removing the caller's own `admin` claim, even if another admin exists. This guarantees last-admin protection without introducing an unreliable Auth-wide admin count. Another super-admin can remove the role. Admin removals also share the server-write-only metadata reservation `system_metadata/admin_role_removal`, with acting-admin revalidation after acquisition, to prevent reciprocal removals leaving zero admins. Call this stronger policy out for user review.

Rules provide null-safe, verified-email `isAdmin()`, `isDonationAdmin()` and `isScholarshipAdmin()` helpers, with super-admin inheritance. Adding a helper does not grant access to any donation collection: Claude still owns those matches.

### Cross-service consistency and retries

Firebase Auth cannot participate in a Firestore transaction. Never call Auth APIs inside a Firestore transaction callback: retries could repeat side effects.

Use a persistent operation protocol for bootstrap and role changes:

1. Transactionally reserve the operation/target and write a `started` audit event using `FieldValue.serverTimestamp()`. Bootstrap specifically uses `transaction.create(system_metadata/admin_bootstrapped)`; it records owner UID, operation ID and `pending` status.
2. Outside the reservation transaction, revalidate the actor and capture the latest target claims. Persist `beforeJson`/`desiredJson` losslessly in a prepared operation before Auth side effects, recheck external divergence, apply the merged claims, and revoke refresh tokens whenever any existing role is removed. A reserved operation without snapshots has not attempted Auth mutation. Bootstrap always targets the authenticated UID and revalidates its current verified allowlisted email; its entry guard checks session revocation.
3. Transactionally mark the operation complete, finalize the bootstrap marker when relevant, release the target reservation and write the completion audit.

Store role operations and target reservations in server-only `role_claim_operations/{operationId}` and `role_claim_targets/{uid}`. Only the invocation that creates the reservation may execute Auth side effects. Different operations targeting the same UID cannot overlap, and a second invocation of the same operation must not execute Auth again while the first is pending. A pending operation never expires automatically: uncertain in-flight Auth work must not race a replacement writer. Repeating a completed operation resolves the ledger before any mutable target lookup and returns its recorded result without changing roles again, including after target rename/disable/delete. Terminal cancelled operations return `failed-precondition` with cancelled state. Compare retry input and owner UID with the original operation; reject changes and conflicts.

Return `aborted` with `details: { operationId, state: 'pending' }` for a repeated pending operation. A failed or crashed pending operation requires operator reconciliation; ordinary requests do not steal or resume its writer reservation. Document a maintenance procedure that first disables role-mutation ingress and drains all active executions, verifies the actual Auth account, then completes or cancels the ledger operation with an audit before re-enabling ingress. Never automatically roll claims back or delete the bootstrap marker. This intentionally favors safety over automatic recovery for an infrequent administrative operation.

For the legacy wrapper without an operation ID, transactionally discover an existing reservation for the same target and actor/input. Return its operation ID and pending state rather than generating a competing writer. A different owner/payload is unaccepted contention (`aborted`, `state:conflict`, no operation ID). If there is no reservation, allocate a fresh operation ID. This lets a lost response be diagnosed without changing the existing request shape.

For bootstrap, the recorded owner can inspect a pending operation through the bootstrap response after rechecking the identity allowlist and verified account, but cannot start a second Auth writer. Another caller receives `already-exists`; two concurrent callers cannot both become bootstrap owner. A completed bootstrap remains closed to new callers. Audit entries contain role changes and identifiers, never tokens or application PII.

An error before reservation commits makes no Auth change. An error after an Auth change leaves a durable pending operation plus its started audit and reports the operation ID, never success. Ordinary retries can discover pending state or return a recorded completed result; uncertain Auth side effects are reconciled only under maintenance. This is recoverable cross-service consistency, not a false claim of all-or-nothing Auth/Firestore atomicity.

### Revocation boundary

Always call `revokeRefreshTokens(uid)` on removal. For privileged callables, re-check the current Auth account's enabled/verified state, current `admin` claim and token `auth_time` against `tokensValidAfterTime`; old sessions and revoked/disabled actors must fail. Convert existing call sites to await the guard before database operations.

Revoking refresh tokens alone does not immediately invalidate an already-issued ID token in Firestore rules. This slice does not promise immediate invalidation of every direct Firestore read; existing ID tokens can remain accepted until expiration unless a revocation-aware rule is added. Direct sensitive writes will be closed in the subsequent callable-only slice. Document this operational limit explicitly; coordinate revocation-aware donation read rules with Claude before production activation.

### Rules and rollout

`system_metadata` stays admin-readable and client-write-denied. Both role-operation collections deny all client reads and writes. All new/modified privileged callables enforce App Check and explicitly retain the deployment region. Local tests use synthetic users and emulator data only.

Keep legacy admin assignments; do not bootstrap production again or rewrite existing users automatically. Inspect an existing bootstrap marker as read-only when deploying and record how old markers are recognized as already complete. Deploy compatible Functions before restrictive rules. No push, merge or deployment is part of the planning turn; later C1 integration follows the handoff after checks and review. The handoff requests notifying Claude; prepare a handoff note for the user rather than sending an external message without explicit authorization.

## Deferred decisions

1. Committee scoring decision: accommodation weight, missing options, empty-field scores and the treatment of questions 24–26. Preserve numeric behavior until the committee answers; fix only labels that misdescribe the current implementation.
2. Public names: submitted versus eligible/awarded. Preserve current name policy pending the user's answer. Removing the status API's document ID and gating unpublished results can proceed separately.
3. Firebase migration date: use the current project for code and local tests; no migration is assumed.
4. Authorized bootstrap email(s): needed only when configuring deployment. Default-deny until configured.

## Verification and review

Use behavioral `.cjs` tests for claim merging, concurrency, retries and errors. Use the real Firestore rules emulator for authorization, not regex/VM as evidence of rule correctness. Add new Phase 0 emulator files under `tests/phase0-rules/` to avoid Claude's namespace. Auth can be stubbed for failure injection; emulator rules results do not prove production App Check configuration or production Auth/Firestore atomicity.

The first slice must pass the existing suite plus the new tests, root type-check/build, Functions build and the Phase 0 emulator script. CI must run those checks before the first slice is considered ready for integration. Document unavailable prerequisites and actual failures rather than treating a skipped check as passed.

## Left to the builder

Routine module extraction, pinned compatible test dependency versions, test fixtures and Thai error wording are implementation choices. Do not expand access policies, scoring, public disclosure or the donation feature while making them.

## Builder-check resolution

The independent read identified two consequential gaps: duplicate pending invocations could become delayed writers, and legacy callers could lose a server-generated operation ID. Both are resolved above by a single reservation-owning invocation, no automatic takeover, and target-based discovery for the legacy wrapper. The new conservative choices for user review are exact-email bootstrap allowlisting, forbidding self-demotion, and operator-assisted recovery for ambiguous Auth failures.
