# C1 implementation handoff

Date: 2026-12-09 (Asia/Bangkok). Branch: `codex/c1-role-claims`. Base: `2e74fb641e8a2f1f686c1152ac40740037f18c24`.

## Result

C1 code and review fixes are complete locally. No production account or Firestore data was changed. The branch has not been pushed, merged or deployed; integration is the user's final choice. Existing untracked handoff/donation plans are preserved without being staged as C1 changes.

Shared callable: `setRoleClaims({email,changes,operationId})`; legacy `setAdminClaim` retained. Role keys: `admin`, `donation_admin`, `scholarship_admin`. Bootstrap requires exact-email parameter allowlisting, App Check, valid current session and a UID-bound verified account. All Auth mutations use durable reservations/audits; admin removals share a cross-target reservation and revalidate the actor. Internal metadata is client-write-denied. Full recovery/rollout contract: `docs/phase0-c1-operations.md`.

## Validation

| Check | Final result |
|---|---|
| Runtime used for final checks | Node 22.23.5 |
| Functions TypeScript build | Pass |
| Root TypeScript check | Pass |
| Frontend production build | Pass; existing large-bundle warning remains |
| `node --test tests/*.cjs` | 124 passed, 0 failed, 0 skipped |
| `npm run test:phase0:emulator` | 9 passed, 0 failed, 0 skipped |
| Java / Firebase CLI | Temurin21.0.13.1 / firebase-tools15.38.1 |
| `git diff --check` | Pass |
| Production/hosted CI | Not run locally; no live deployment claimed |

Independent review covered the whole branch. One Critical and six Important findings were accepted and fixed in one pass: bootstrap UID/session binding; mutual admin revocations; replay after target changes; owned legacy discovery; post-reservation claim capture; lossless Auth JSON snapshots; and cancelled-state/recovery revocation consistency. Each changed behavior has a RED→GREEN regression test; the final full suites pass. No second independent review was commissioned after the fix pass, as required by the execution workflow. No minor findings were deferred.

## Concrete PR draft

**Title:** fix: secure first-admin bootstrap and shared role claims

**Body:**

A verified account could claim first-admin ownership without an allowlist or transactional marker, and client rules allowed deletion of that marker. Bootstrap now requires App Check, an exact-email allowlist, a valid current session and a transactional marker, and pins the grant to the authenticated UID.

Add a shared three-role callable while retaining `setAdminClaim`. Role changes preserve unrelated claims, delete revoked keys, revoke refresh tokens and block self-demotion. Cross-target admin-removal coordination prevents reciprocal revocation from removing every admin. Durable single-writer operations/audits expose complete, pending, conflict and cancelled outcomes; explicit-ID replay survives target rename/disable/delete. JSON snapshots preserve all legal unrelated Auth claims.

Privileged scholarship callables recheck live admin authority. Protect internal metadata/operation records, add verified role helpers, and run Functions build plus real emulator tests in both workflows. Validation on Node22:124 root tests and9 emulator cases pass, both builds/type-check and diffcheck pass. Recovery/configuration instructions are included. Configure `BOOTSTRAP_ADMIN_EMAILS` and verify production App Check before live rollout; existing Firestore ID tokens are not immediately revoked by C1 rules. No scoring, public-name or donation-feature policy was changed.

## Rulings I made (complete ledger export)

- Ruling: skill shell helpers lack execute permission; reproduce brief extraction/task bookkeeping with Python/bash without modifying installed skills — equivalent ledger semantics — risk: manual bookkeeping omission.
- Ruling: rules-unit-testing loadFirestoreRules targets the default database for custom helper fixtures; use default only for helper truth-table harness, retain exact named DB for real production rules and all contention tests — validated installed SDK endpoint behavior — risk: helper harness alone cannot prove named DB configuration, covered separately by production tests.
- Final: Ruling: later application validation/direct scholarship writes/legacy audits remain later Phase0 scope — avoid unrelated C2 expansion — cost: those known risks persist until the next slice.
- Final: Ruling: scoring/public names/status disclosure remain deferred — owner/committee decisions are not part of C1 — cost: existing policy gaps persist until resolved.
- Final: Ruling: donation collection/storage/UI belong to Claude — preserve agreed ownership — cost: donation readiness depends on his separate validation.
- Final: Ruling: already-issued Firestore token access may persist until expiration — documented existing limitation, C1 checks current authority on callables — cost: direct rules access is not immediately revoked.
- Final: Ruling: live AppCheck setup/operator allowlist/deployment/migration/hosted CI require environment evidence — no production configuration claimed — cost: release cannot be considered live until those checks occur.
- Final: Ruling: IAM operators must honor maintenance single-writer discipline — Auth has no conditional claim CAS — cost: unsynchronized external IAM claim edits can still race.
- Final: Ruling: default-DB custom helper fixture is retained — actual named-DB rules and transactions separately tested — cost: harness results alone do not certify deployment configuration.

## Deferred minors

None. The later Phase0/donation work and live configuration remain explicit scope/deployment boundaries, not unreported completed work.
