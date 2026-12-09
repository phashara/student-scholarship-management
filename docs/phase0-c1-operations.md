# C1: shared role operations and deployment handoff

C1 implements bootstrap protection and shared role management only. It does not deploy Firebase, change scholarship scoring/public-name policy, implement donations or complete the rest of Phase 0.

## Configuration before deployment

- Runtime: Node 22; region: `asia-southeast1`.
- Firebase project: `alpine-insight-1t3g1`; named database: `ai-studio-fe3c4a48-112f-4eaf-a043-a8df974c73b0`.
- Set Functions string parameter `BOOTSTRAP_ADMIN_EMAILS` to the comma-separated **exact authorized email addresses**, through the deployment parameter prompt or an uncommitted Functions `.env.<projectId>` file. Addresses are trimmed/case-normalized. No configured address means all bootstrap requests are denied. This is not an allowlist for all university staff.
- Do not commit operator emails, credentials, service-account keys or App Check debug tokens. `.env*` files are already ignored.
- Verify the frontend obtains a valid App Check token before enforcing the new callable transport. All three role callables require App Check. This repository's tests do not prove Firebase Console enforcement/configuration.
- Deploy compatible Functions before the restrictive Firestore metadata rules. Existing admin accounts and bootstrap markers require no migration. Never delete a legacy marker to bootstrap again.

## Contract for the donation implementer

`admin`, `donation_admin`, `scholarship_admin` are independent true-valued keys. Super-admin inherits both limited roles. Adding role helpers does not grant donation roles access to private scholarship applications; Claude owns donation collection matches.

```ts
await httpsCallable(functions, 'setRoleClaims')({
  email: targetEmail,
  changes: { donation_admin: true, scholarship_admin: false },
  operationId: crypto.randomUUID(),
});
// Response: {email, changes, operationId, state: 'complete'}
```

Persist/reuse the same operation ID while retrying the same request. A completed replay returns its recorded result without touching current claims, even if the target was subsequently renamed, disabled or deleted. A changed request with that ID is invalid. A fresh intentional change needs a fresh ID.

The legacy `setAdminClaim({email, admin?})` remains supported: omitted `admin` grants, false removes, non-boolean values reject. It returns `{email, admin, operationId, changes, state:'complete'}`. It also accepts an explicit operation ID. If a no-ID caller loses a response while an operation is pending, retrying discovers the existing target reservation and returns its ID; it never starts another Auth writer.

`bootstrapFirstAdmin` accepts the currently signed-in verified account, rechecks that account in Auth and compares its email to the configured allowlist. The grant recipient is pinned to the authenticated UID throughout; mutable email is never used to select another recipient. The current verified allowlisted email is rechecked immediately before mutation, and the bootstrap session is checked for revocation. A transactional create-only marker chooses one bootstrap owner. Existing legacy markers are treated as already complete. A completed replay by its recorded owner can return the recorded result; it cannot grant roles again.

Only a current verified, enabled super-admin may grant/revoke roles. Removing the caller's own `admin` role is always rejected, even if another admin exists. Another super-admin must perform that removal. Admin removals across both bindings also reserve `system_metadata/admin_role_removal`; the acting admin is revalidated under that shared reservation. This prevents different admins from revoking one another simultaneously until none remain. No attempt is made to enumerate/count every admin in Auth.

After a grant, the affected user must refresh their ID token or sign in again to see the new role. After removal, the key is deleted and refresh tokens are revoked. Privileged C1 callables recheck current Auth authority and `auth_time`. Firestore rules still evaluate already-issued ID tokens: direct reads/writes permitted by old scholarship rules can continue until token expiry. Do not claim immediate revocation of all Firestore access. Callable-only scholarship writes and revocation-aware donation read rules remain separate release prerequisites.

## Audit and failure guarantees

A transaction creates `role_claim_operations/{operationId}`, reserves `role_claim_targets/{uid}` and creates `audit_logs/{operationId}_started` before Auth is changed. Bootstrap additionally creates `system_metadata/admin_bootstrapped` with `state:'pending'`. These records use server timestamps. Clients, including admins, cannot read/write the operation/reservation collections or mutate metadata.

Exactly the invocation that creates the reservation may execute Auth side effects. An operation starts at `phase:reserved`, without an Auth snapshot. After obtaining the reservation and revalidating the actor, it captures authoritative current claims, stores lossless `beforeJson`/`desiredJson` strings with `phase:prepared`, rechecks for external divergence, then applies changes and revokes sessions on removal. JSON snapshots preserve unrelated claim values such as nested arrays that Firestore cannot store natively. Completion audit, operation result and reservation release commit together; bootstrap marker completion is in that same transaction. Success is returned only after completion commits.

A matching owned pending replay returns callable code `aborted` and details `{operationId, state:'pending'}`. An unrelated occupied target/global reservation instead returns `aborted` with `{state:'conflict'}` and no operation ID: that new request was not accepted. A terminal cancelled operation returns `failed-precondition` with `{operationId, state:'cancelled'}`; it never reports pending or executes again. A failure after reservation returns `unavailable` with the same details. Do not display success, immediately submit a new operation ID, auto-expire the reservation or automatically roll Auth backwards. An Auth request that timed out can still have committed remotely. The started audit is durable even when completion/revocation fails.

Older scholarship write handlers still use their pre-C1 audit helper. The atomic audit guarantees above apply to the new role service; the Phase 0 roadmap tracks conversion of all other mutations.

## Operator-assisted recovery of a pending operation

This is a maintenance procedure for a trusted Firebase operator using Admin SDK/IAM access. It is not an end-user callable. Start with a read-only inspection and record the intended result before mutation.

1. Record the operation ID from the callable error. Read the exact operation, its target reservation, any `system_metadata/admin_role_removal` reservation, both audit IDs, actual Auth claims and `tokensValidAfterTime`. For bootstrap, also read the permanent marker. Do not copy tokens or application records into tickets/logs.
2. Disable invocation ingress to **all three** role endpoints (`bootstrapFirstAdmin`, `setAdminClaim`, `setRoleClaims`) so no new role writer can start. Check execution logs until all existing invocations have exited and the configured 60-second timeout plus a conservative observation margin has elapsed. Time alone is not evidence that an active Auth request has drained. If completion is uncertain, keep ingress disabled and investigate.
3. If `phase:prepared`, parse `beforeJson` and `desiredJson` and compare actual claims with those snapshots. If `phase:reserved` has no snapshots, the service has not reached any Auth mutation: after ingress is disabled and every writer is confirmed drained, explicitly revalidate the operator/target, capture current claims and prepare the desired JSON snapshot under the held reservation before continuing, or cancel the ordinary request with an audit. Missing snapshots must never be guessed from an old email lookup. For bootstrap keep the recorded UID, verified exact allowlisted email and permanent marker. If actual is desired, verify/retry required refresh-token revocation before finalizing. If actual is before, apply the recorded desired changes only after confirming no divergent external update and no active writer. If actual matches neither, stop and explicitly reconcile the divergent roles; never overwrite an unrelated claim from a stale snapshot. Whenever the recorded operation removes a previously granted role, run/verify `revokeRefreshTokens(targetUid)` after applying or confirming the removal in **every branch**, before recording completion.
4. Finish with a single Admin Firestore transaction: verify reservation still points to this operation and it is pending; create the missing completion audit with `FieldValue.serverTimestamp()`, save its completed result, delete only that target reservation, release the matching shared admin-removal reservation if held, and finalize the bootstrap marker if applicable. If the operator decides not to apply an ordinary role operation, record `state:'cancelled'`, cancellation actor/time and a separate cancellation audit before releasing its target and matching shared reservation; the cancelled ID must not be reused. Bootstrap recovery must establish the intended authorized admin and finalize the marker; never delete/reset the marker to admit another caller.
5. Confirm stored result/audits and live Auth claims, then restore ingress and have the affected account sign in again. Record who reconciled the operation, what was verified and which roles changed. If revocation or audit writes remain unavailable, leave the reservation pending and do not report success.

## Reproducible checks

Install dependencies with `npm ci` and `npm --prefix functions ci`. Use Node 22 for deployment/CI and Java 21 for the emulator. Commands, in order:

```sh
npm --prefix functions run build
node --test tests/*.cjs
npm run lint
npm run build
npm run test:phase0:emulator
git diff --check
```

The emulator uses only loopback and demo project IDs. Production rules and contention tests use the exact named database; the isolated helper truth-table harness uses the default emulator DB because rules-unit-testing loads its custom fixture there. Do not treat helper fixture tests alone as proof of deployment configuration. Failure-injection Auth is synthetic; no real accounts or production records are modified by these tests.

Both GitHub workflows build Functions before importing backend tests, set up Java 21 and run the real emulator suite before frontend publication. Actual GitHub Actions results are separate evidence from a successful local run.
