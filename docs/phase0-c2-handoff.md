# Phase0 C1–C2 handoff — 2026-12-09

## C1 integration and Claude coordination

- C1 PR: https://github.com/phashara/student-scholarship-management/pull/11 — merged into main at `e8437fb735ca82e74eb002afbd64a76d2fe9508e`.
- GitHub PR validation run48229996842 passed; main GitHub Pages run48230252549 passed. These workflows do not deploy Firebase Functions or Firestore rules.
- Claude was notified in the existing “ANtigravity งาน” chat with the merge SHA, PR, shared role contract and operations guide. `changes: {role:false}` is removal input; the stored claim key is deleted. Preserve his donation collections/rules/functions and use main as the integration base.
- C1 operations: [phase0-c1-operations.md](phase0-c1-operations.md).

## C2 update contract

`updateApplication({applicationId, changes, clearFields, expectedStudentId?})` returns `{application}` containing the full committed record. The current-admin/Auth-session checks and callable App Check enforcement remain mandatory.

- Only fields listed in `functions/src/applicationFields.ts` can change. Identity, submission token, academic year, creation/update provenance and consents cannot be changed by this endpoint.
- Omitted fields remain stored. `clearFields` accepts only `awardedAmount`, `reviewerNotes` and `finalRank`; these keys are actually deleted. Zero amount is valid; rank must be a positive safe integer; notes limit5000 characters.
- Changed text/options/attachments are validated using current submission limits. Unchanged historical options remain valid for notes edits. Combined effective payload is limited to850000 bytes; historical oversized records may shrink without being rejected for their previous size.
- Resolve exact document ID first, then APP-/FSS- counterpart; never create an update target. Optional `expectedStudentId` protects alias resolution from writing another student's record. Preserve stored identity; normalize APP- to FSS- only for client display.
- Update and audit create commit in one Firestore transaction. Audits record operator UID/email, target and field names, never applicant values or notes. Audit failure rolls back the update.
- Legacy `{application, clearFields?}` callers remain supported through the same allowlist. Known immutable/display values must match storage; the old client timestamp is ignored. **Concurrency limitation:** unversioned legacy full snapshots cannot distinguish stale fields from intended edits; they retain last-snapshot semantics. Disjoint-write protection applies to explicit changed-field patches, not arbitrary legacy snapshots. Retire old clients before collaborative editing. Undefined/omitted legacy values retain data.
- `saveApplicationOnline(updated, original?)` sends changes and returns the acknowledged server state. Callers should provide their original snapshot to avoid writing unrelated stale fields. The cache update matches normalized application ID, retains the server timestamp and ignores acknowledgements older than the cached snapshot. Local cache is updated only from the acknowledged result; local cache failure after server success does not turn it into a failed save.
- Edit/status/notes/inline UI await saves and preserve inputs after failures. Unchanged historical amounts/notes are preserved; explicit status changes away from awarded may clear amount. Empty reviewer inputs explicitly clear values; amount0 stays0. Batch approval reports actual success/failure counts and retries only failed IDs at the confirmed amount, even when filters/listeners change.

## Bootstrap configuration and live App Check audit

Read-only production audit at **2026-12-09 11:43 Asia/Bangkok**, project `alpine-insight-1t3g1`:

- User confirmed `phasharak@gmail.com` as the bootstrap account. `BOOTSTRAP_ADMIN_EMAILS` is configured only in the ignored `functions/.env.alpine-insight-1t3g1` in the C2 checkout. It is deliberately absent from Git; deployment from a different checkout must supply the same parameter securely.
- Web App Check reCAPTCHA Enterprise registration exists and matches the configured app. Registration alone does not prove that all browser origins acquire valid tokens.
- Firestore App Check service enforcement is **UNENFORCED**. This audit did not change service enforcement. The source callables enforce App Check independently; that is distinct from the Firestore service setting.
- Bootstrap marker was absent. The deployed Functions list still contained the previous8 handlers and did not include C1 bootstrap/role callables. No production Functions/rules deploy, bootstrap invocation or role grant was performed.

Before a future deployment, verify valid App Check tokens from the actual hosting/custom origins; review App Check metrics before enabling Firestore enforcement. Use the C1 runbook for bootstrap prerequisites and post-grant token refresh. Keep the allowlist empty again after the intended one-time bootstrap if appropriate to the deployment procedure.

**Deployment order matters:** deploy the validated `updateApplication` backend before releasing the C2 frontend. The new client requires the authoritative `{application}` response; an older backend response is rejected and displayed as an unconfirmed save. Include the reviewed C1 role handlers and rules when planning that separate deployment. A GitHub merge alone does not complete this production rollout.

## Verification and scope

Node22 final after review fixes: root167/167, UI21/21 included; real named-DB emulator13/13; frontend TypeScript, frontend build, Functions build and whitespace checks pass after the single final review fix pass (backend emulator13/13 also verified). Emulator used an isolated localhost port8085 because8080 was occupied by another development task; no production data was used. Browser smoke test confirmed that a synthetic failed edit retains the corrected input and displays its error.

C2 changes no scoring formula, public-name policy, donation-owned paths, timeline API or clear-year operation. Existing direct-admin Firestore writes and legacy slip-modal behavior belong to later slices; this PR makes no broader claim about them. Final independent review findings and final verification are recorded in the PR and commit history.

## Review decisions and C2 follow-up

One independent whole-branch review found live editor/batch/cache/UI issues. Eleven new regressions were observed failing before fixes, then passed: opening edit baseline, frozen batch retry cohort, real multi-year cache and server timestamp, rejected inline draft/confirmation, pending controls, historical amounts/notes, zero/absent public amounts, and native numeric constraints. Full suite167/167, TypeScript/frontend/Functions builds and whitespace checks pass after the single fix pass. Legacy snapshot compatibility remains deliberately weaker than explicit patches, as described above. Numerical award display changes do not alter public-name/eligibility/release policy.

The three former deferred minors are now fixed: explicit clearFields:null rejects; final committed size includes the server timestamp; the notes callback type requires Promise<void>. Two behavioral regressions and a TypeScript negative contract were observed failing before fixes, then passed. Updated Node22 root169/169, emulator13/13, TypeScript and both builds pass. The earlier legacy full-snapshot concurrency limitation remains documented above.
