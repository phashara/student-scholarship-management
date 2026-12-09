# Phase 0 C1 and Role Claims Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Close first-admin takeover and deliver the shared three-role contract without losing claims, silently failing audits or allowing competing role writers.

**Architecture:** Keep existing callable names and introduce a generic role callable. Extract pure role policy and a dependency-injected role service; reserve Auth mutations transactionally and expose pending state rather than retrying uncertain side effects. Rules protect metadata and role-operation records; real emulator tests verify authorization and contention.

**Tech Stack:** Existing React/TypeScript/Vite app; Firebase Admin/Auth, Cloud Functions v2, named Firestore; Node 22 deployment; `.cjs` tests using `node:test`; Firebase CLI and rules-unit-testing for local emulator tests.

**Spec:** `docs/superpowers/specs/2026-12-09-phase0-execution-design.md`, implementing section 1 of `docs/superpowers/specs/2026-12-09-phase0-handoff-codex.md`.

**Status:** C1 approved by the user on 2026-12-09. Native implementation, independent review, one RED→GREEN fix pass and local Node22 release checks completed. Integration method remains the user's choice.

## Global Constraints

- `admin?: true; donation_admin?: true; scholarship_admin?: true;` are independent keys on one token; preserve unrelated claims.
- Region `asia-southeast1`; database `ai-studio-fe3c4a48-112f-4eaf-a043-a8df974c73b0`; runtime Node 22.
- UI ภาษาไทย / โค้ดและคอมเมนต์ภาษาอังกฤษ / tests เป็น `.cjs` ใน `tests/`.
- `transaction.create(marker)` for first bootstrap; App Check on bootstrap and role callables.
- `system_metadata`: `allow read: if isAdmin(); allow write: if false;`.
- Remove role keys rather than writing false; call `revokeRefreshTokens(uid)` whenever an existing role is removed.
- `admin` alone grants roles; verified email is required. Proposed stronger safety policy: no self-removal of `admin`.
- No Auth side effects inside Firestore transaction callbacks. Pending operations have exactly one invocation permitted to perform Auth changes and no automatic lock expiry/takeover.
- Do not edit Claude-owned paths or prune new dependencies. Preserve all existing untracked source documents and the donation shared contracts.
- No scoring/public-name-policy changes, donation feature work, email, Firebase migration or production-data mutation in this slice.

## Review Focus

1. Simultaneous bootstrap and duplicate role calls must produce at most one Auth writer; test in Task 2/4.
2. Auth update succeeds but revoke/final-audit fails: operation stays pending, no success, no second writer; test in Task 2.
3. Revoked, disabled or unverified actor with an old admin token must fail before applicant DB access; test in Task 3.
4. A legacy caller loses its response without an operation ID: the next request discovers the pending operation; test in Task 2/3.
5. An admin or overlapping role attempts to delete the bootstrap marker or access internal operation records: deny using the real rules engine; test in Task 4.

---

## File structure

| File | Responsibility |
|---|---|
| `functions/src/rolePolicy.ts` (new) | Parse allowed role changes, normalize allowlist and merge claims without side effects |
| `functions/src/roleClaims.ts` (new) | Single-writer reservation protocol, Auth integration, current-admin guard and legacy wrapper service |
| `functions/src/index.ts` | Thin callable bindings; preserve all unrelated handlers and donation exports |
| `firestore.rules` | Verified role helpers and client access to internal metadata/operation collections |
| `tests/role-policy.cjs`, `tests/role-claims.cjs` (new) | Behavioral policy/service tests with injected failures |
| `tests/phase0-rules/{role-access,role-operations}.cjs` (new) | Real rules authorization and transactional contention tests against local emulator |
| `package.json`, `package-lock.json`, `firebase.json` | Emulator tooling, `test:phase0:emulator` script and local ports; preserve other blocks |
| `.github/workflows/{validate,deploy}.yml` | Install/build Functions, run local emulator tests before release |
| `CLAUDE.md`, `docs/phase0-c1-operations.md` (new) | Current role contract, configuration, pending-operation recovery and handoff |

## Task 1: Pure role policy

**Files:** Create `functions/src/rolePolicy.ts`, `tests/role-policy.cjs`.

**Interfaces:**
- Export `type Role = 'admin' | 'donation_admin' | 'scholarship_admin'` and `type RoleChanges = Partial<Record<Role, boolean>>`.
- Export `parseRoleChanges(value: unknown): RoleChanges`, `mergeRoleClaims(current: Record<string, unknown>, changes: RoleChanges): Record<string, unknown>`, `removedRoles(current: Record<string, unknown>, changes: RoleChanges): Role[]`, `isBootstrapEmailAllowed(email: string, configuredEmails: string): boolean`.
- Validation errors use callable `invalid-argument`; policy helpers never read Auth or Firestore. Tests import built `functions/lib/rolePolicy.js`, not regex-extracted production functions.

- [x] **Step 1: Write failing behavioral tests.** At minimum assert:

```js
assert.deepEqual(mergeRoleClaims({admin: true, tenant: 'faculty'}, {donation_admin: true}),
  {admin: true, tenant: 'faculty', donation_admin: true});
assert.deepEqual(mergeRoleClaims({admin: true, donation_admin: true}, {donation_admin: false}),
  {admin: true});
assert.deepEqual(removedRoles({donation_admin: true}, {donation_admin: false}), ['donation_admin']);
assert.equal(isBootstrapEmailAllowed('Officer@nu.ac.th', ' officer@nu.ac.th '), true);
assert.equal(isBootstrapEmailAllowed('someone@nu.ac.th', 'officer@nu.ac.th'), false);
assert.equal(isBootstrapEmailAllowed('officer@nu.ac.th', ''), false);
```

Also reject `{}`, arrays, null, unknown/prototype-related keys and non-boolean role values; preserve unrelated nested claims; do not mutate inputs; reject lookalike domains/address suffixes. A false request for an absent role is idempotent and does not trigger revocation.

- [x] **Step 2: Establish red.** Run `npm --prefix functions run build` then `node --test tests/role-policy.cjs`. The new test must fail because its export/module is missing; correct unrelated environment errors before calling this a red result.
- [x] **Step 3: Implement only these policy functions** with the exact role set above and exact-address normalization; do not allow an entire domain by default.
- [x] **Step 4: Establish green.** Repeat the build and test command; require 0 failures.
- [x] **Step 5: Commit this unit** with message `feat: define shared role claims policy`, staging only its two files.

## Task 2: Audited single-writer role operations and bootstrap

**Files:** Create `functions/src/roleClaims.ts`, `tests/role-claims.cjs`.

**Interfaces:**
- Consume Task 1 policy exports.
- Export `type RoleActor = { uid: string; email: string }` and `type RoleResult = { operationId: string; email: string; changes: RoleChanges; state: 'complete' }`.
- Export `createRoleService(deps: { db: Firestore; auth: Auth; bootstrapEmails: () => string; makeId: () => string })` with `bootstrap(actor: RoleActor): Promise<RoleResult>`, `setRoles(actor: RoleActor, input: { email: string; changes: RoleChanges; operationId: string }): Promise<RoleResult>` and `setLegacyAdmin(actor: RoleActor, input: { email: string; admin?: boolean; operationId?: string }): Promise<RoleResult>`.
- `Firestore` and `Auth` are the existing Admin SDK types. Tests inject synthetic account records and local transaction-capable doubles; Task 4 supplies real transaction contention evidence.
- Operation document fields: actor UID/email, target UID/email, normalized changes, before/desired claims, `state: 'pending' | 'complete'`, started/completed server times, result, and a bounded non-sensitive error code. Target reservation stores operation ID. No user tokens are persisted.

- [x] **Step 1: Write failing tests named** `only_reserved_invocation_changes_auth`, `pending_replay_never_writes_auth`, `different_operation_for_locked_target_is_aborted`, `completed_replay_returns_recorded_result`, `changed_payload_or_actor_is_rejected`, `audit_reservation_failure_leaves_auth_untouched`, `auth_or_revoke_or_completion_failure_stays_pending`, `legacy_retry_discovers_pending_id`, `bootstrap_other_owner_is_denied`, `legacy_bootstrap_marker_is_already_complete`, and `self_admin_removal_is_denied`.

Assert call counts and exact stored state: one winning bootstrap writer, unrelated claims preserved, removed key absent, one revocation on a successful removal, server audit timestamp, no complete result after partial failure. After a delayed duplicate and a later independent update, the duplicate must never write an obsolete snapshot. Include Auth user-not-found/disabled targets and no-op grants. A pending retry must return `aborted` with `{operationId, state:'pending'}`; it must not call Auth mutation methods.

- [x] **Step 2: Establish red.** Run `npm --prefix functions run build` then `node --test tests/role-claims.cjs`; verify failures are missing behavior.
- [x] **Step 3: Implement the reservation state machine.** Transactionally create a started audit and operation/target reservation; bootstrap also creates `system_metadata/admin_bootstrapped`. Only the creating invocation runs Auth. Re-read claims, reject divergence from reserved pre-image, merge, set claims, revoke removed roles, then commit completion audit/result and release the target. On uncertain error keep reservation and return operation ID. Existing marker without the new status field remains an already-completed legacy marker. The legacy no-ID wrapper transactionally discovers a matching target reservation instead of creating a competing operation. Never auto-resume an existing pending writer or auto-delete a failed bootstrap marker.
- [x] **Step 4: Establish green** with the same build/tests plus `tests/role-policy.cjs`. Inspect stored audits to ensure they contain no tokens or applicant records.
- [x] **Step 5: Commit** as `fix: reserve and audit privileged role mutations`.

## Task 3: Callable integration and current-admin authorization

**Files:** Modify `functions/src/index.ts`, `functions/src/roleClaims.ts`, `tests/admin-access.cjs`; extend `tests/role-claims.cjs`.

**Interfaces:**
- Export `requireCurrentAdmin(auth: Auth, request: { auth?: { uid: string; token: Record<string, unknown> } | null }): Promise<RoleActor>`.
- `setRoleClaims` accepts `{email, changes, operationId}`. Keep `setAdminClaim` accepting `{email, admin?, operationId?}` and returning existing `{email, admin}` plus `operationId`/`state`. `bootstrapFirstAdmin` retains existing `{email, admin:true}` on completed success plus operation metadata.
- `BOOTSTRAP_ADMIN_EMAILS` comes from `defineString` in `firebase-functions/params`, with a default empty value. All three callables use `region`, `invoker: 'public'`, `enforceAppCheck:true`; explicit 60-second timeout for documented draining. Restrict configured instances/concurrency as defense in depth; reservations provide correctness.

- [x] **Step 1: Write failing transport/authorization tests.** Require App Check on all three bindings and prove missing/false/unverified/disabled/revoked/deleted-current-admin actor fails before application DB access. A token `admin:true` with current Auth `admin` absent must fail. A non-admin with only `donation_admin` or `scholarship_admin` cannot grant roles. Test verified allowlisted bootstrap versus non-allowlisted verified email, malformed legacy flags, wrapper default grant and legacy response fields.
- [x] **Step 2: Establish red.** Run Functions build and `node --test tests/admin-access.cjs tests/role-*.cjs`.
- [x] **Step 3: Bind callables to the service and await current-account guard** before each existing privileged application handler. Compare numeric token `auth_time` seconds to Auth `tokensValidAfterTime` using consistent milliseconds; reject missing auth-time on privileged requests. Require both token and current account to be verified, enabled and admin. Bootstrap checks the current enabled/verified account too, but intentionally does not require an existing admin role. Preserve region/named DB/triggers and all unrelated exports. Update old test doubles with real Auth shapes instead of weakening assertions.
- [x] **Step 4: Establish green.** Run Functions build and `node --test tests/*.cjs`; all existing 60 cases and new behavior must pass. Any changed historical test expectation must reflect the new explicit contract, not merely silence a failure.
- [x] **Step 5: Commit** as `fix: harden bootstrap and expose shared role callable`.

## Task 4: Rules and real emulator verification

**Files:** Modify `firestore.rules`, `firebase.json`, `package.json`, `package-lock.json`; create `tests/phase0-rules/role-access.cjs`, `tests/phase0-rules/role-operations.cjs`.

**Interfaces:**
- Add null-safe verified-email `isDonationAdmin()` / `isScholarshipAdmin()` helpers, each inheriting `isAdmin()`.
- Add server-only `role_claim_operations` and `role_claim_targets` matches. `system_metadata` is admin-read/client-write-denied. Preserve existing collection read policies and Claude's matches.
- Add `test:phase0:emulator` script: `firebase emulators:exec --only firestore --project demo-scholarship-phase0 "node --test tests/phase0-rules/*.cjs"`.
- Configure Firestore local port 8080 and disabled emulator UI unless already configured. Tests initialize the exact named DB, load actual rules and use isolated synthetic IDs. Integration imports built Functions service; no module should initialize a production SDK app merely by being imported.

- [x] **Step 1: Install the minimal compatible emulator devDependencies** (`firebase-tools`, `@firebase/rules-unit-testing`) using npm and preserve Claude additions. Select versions supported by the existing Node runtime/package engines and pin them in the lockfile. Emulator tests must require local host configuration and a `demo-` project; refuse production credentials/endpoints.
- [x] **Step 2: Write failing authorization tests**: admin may read metadata but cannot create/update/delete it; anonymous, unverified and non-super roles cannot read it; nobody using the client SDK may access role-operation collections. Verify no-role, each isolated role and super-admin role-helper truth tables with a test-only rule harness embedding the actual helper definitions; separately test the unchanged production matches using the unmodified rules file. Do not grant donation-role access to the full scholarship application collection merely to exercise a helper.
- [x] **Step 3: Write failing contention tests** with real emulator Firestore transactions and stubbed Auth: use `Promise.allSettled` on two bootstrap actors; exactly one Auth grant/complete bootstrap audit. Concurrent same-ID and different-ID role operations must preserve the single-writer invariant; duplicate delivery must not clobber a later operation. Force audit commit failure and verify no unauthorized success.
- [x] **Step 4: Establish red** by building Functions and running `npm run test:phase0:emulator`; distinguish expected rules/behavior failures from missing Java/port/tooling failures.
- [x] **Step 5: Implement the rules/helper changes** and any emulator-proven transaction fixes. Do not edit `tests/rules/**` or `storage.rules`.
- [x] **Step 6: Establish green.** Run Functions build, `npm run test:phase0:emulator`, and `node --test tests/*.cjs`; require 0 failures. Record Java/CLI versions for reproducibility.
- [x] **Step 7: Commit** as `test: enforce bootstrap and role rules with emulator`.

## Task 5: CI, recovery runbook and integration evidence

**Files:** Modify both workflows and `CLAUDE.md`; create `docs/phase0-c1-operations.md`.

**Interfaces:** CI consumes `test:phase0:emulator` and compiled Functions from earlier tasks. Documentation publishes the exact role requests and the pending-operation error details for Claude without changing his implementation.

- [x] **Step 1: Update both workflows** to install root and Functions dependencies from their locks, build Functions before tests importing its compiled modules, set up the Java version required by the selected Firestore emulator, then run root `.cjs` tests, lint, frontend build and `test:phase0:emulator`. Keep donation commands if present. Record and fix actual lock/peer conflicts rather than silently falling back to an unreviewed dependency tree.
- [x] **Step 2: Write the operator runbook.** Include exact-email parameter configuration, empty-allowlist denial, recognition of old bootstrap markers, generic and legacy role calls, token refresh after grants and revocation limits for existing Firestore ID tokens. Pending recovery must disable all three role-mutation endpoints/ingress, verify active invocations have drained beyond the configured timeout using logs, inspect actual claims plus started audit, reconcile/revoke as required, write completion/cancellation audit, and release only the corresponding target reservation. Keep the bootstrap marker permanently. Never prescribe blind claim overwrite or blanket metadata deletion. Recovery is a manual controlled operation, not a new public bypass callable.
- [x] **Step 3: Correct `CLAUDE.md`** to describe current custom claims/Google sign-in, new protected collections, parameters, commands and actual audit guarantees. Keep other documentation intact.
- [x] **Step 4: Run the release checks on the final diff:** `npm run lint`, `npm run build`, `npm --prefix functions run build`, `node --test tests/*.cjs`, `npm run test:phase0:emulator`, and `git diff --check`. Record actual command outcomes, not anticipated results. Preview the unauthorized and pending-operation UI/error surfaces if any client code is touched. Re-run only affected checks if review requires changes.
- [x] **Step 5: Obtain an independent security review** focused on bootstrap reservation, same-ID replay, cross-service failures, old-token authorization and the exact CI/test results. Fix actionable findings and rerun affected checks before integration.
- [x] **Step 6: Commit** as `ci: validate functions and document role operations`. Prepare a concrete PR and handoff note: base/head SHA, new callable contract, allowlist prerequisite, test evidence, pending-recovery and Firestore token-expiry limits. Integrate C1 first according to the approved execution scope; do not notify external parties automatically.

## Pre-execution environment steps

After plan approval, use `using-git-worktrees`, then `executing-plans` for native execution and `test-driven-development` for implementation. Create the worktree under `/Users/apple/.codex/worktrees/<name>/<repo>` per app instructions and attach it to this chat. Carry the referenced untracked source/spec/plan documents into that checkout without staging unrelated files. Install root and Functions dependencies with the current lockfiles; report actual missing network/Java/permissions blockers and continue unaffected work.

## Self-review record

- Coverage: C1/bootstrap, three claims, key deletion, revocation, self-lockout, audits, exact rules helpers and the donation prerequisite are assigned to Tasks 1–4; CI and operations to Task 5.
- Concurrency/recovery: builder-check gaps resolved using exactly one reservation-owning invocation and legacy target discovery; no leased takeover or replayed Auth writer remains in the plan.
- Types: `RoleChanges`, `RoleActor`, `RoleResult` and `createRoleService` are defined once and consumed by later tasks; existing callable compatibility is explicit.
- Scope: remaining Phase 0 work is mapped in `2026-12-09-phase0-roadmap.md`; no first-slice claim implies all Phase 0 is complete.
- Pending user review: exact-email allowlist choice, stronger no-self-demotion rule and operator-assisted recovery on ambiguous Auth failures. Committee scoring and public-name choices do not block this slice.

## Final evidence (2026-12-09)

Node22.23.5: root tests124/124; real emulator9/9; Functions build, frontend type-check/build and diff check pass. One Critical and six Important independent-review findings fixed with regression tests that failed before the fixes. No deferred minors. See `docs/phase0-c1-handoff.md` for the concrete PR text, full rulings and deployment limitations. No merge, push or live Firebase deployment was performed.
