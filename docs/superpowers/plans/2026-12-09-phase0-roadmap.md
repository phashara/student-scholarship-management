# Phase 0 roadmap — proposal for review

Source: `../specs/2026-12-09-phase0-handoff-codex.md`; execution design: `../specs/2026-12-09-phase0-execution-design.md`.

This is the scope/sequence map, not authorization to guess deferred policy. A detailed executable plan is provided now for slice 1. Write and review a focused plan for each later slice before changing that subsystem; carry over completed interfaces and fresh code references. Do not produce one giant implementation branch.

## Baseline and sequence

- [x] Read `CLAUDE.md`, `README.md`, both handoffs and the donation design's shared contracts.
- [x] Verify the local base against GitHub `main`: `2e74fb641e8a2f1f686c1152ac40740037f18c24`; no open PRs returned on 2026-12-09.
- [x] Run the existing tests: 60 pass, 0 fail. Dependencies are not installed; lint and both builds remain unverified.
- [x] Draft the execution design and perform the required independent builder check; incorporate the two recovery/concurrency gaps.
- [ ] User reviews the proposal and first-slice plan. Recommended execution: native in this chat, with an independent security review before C1 integration.
- [ ] Create an isolated branch/worktree at execution time; preserve existing untracked source documents. Register the checkout with this chat using Codex attachment tooling.

## Slice 1 — C1 and the shared claims contract

Detailed plan: `2026-12-09-phase0-c1-role-claims.md`.

Deliver App Check, exact-email bootstrap allowlist, transactional create-only bootstrap marker, merged three-role grants, actual key removal, refresh-token revocation, self-lockout prevention, durable audits and recovery, rules helpers and deny-client-write metadata. Add Functions build and real emulator checks to CI now, because this is the first security gate for the donation work. First integration must preserve Claude's future exports and rules blocks.

## Slice 2 — Validated, audited mutations (C2, H2, H3)

Files: `functions/src/index.ts`, `functions/src/validation.ts`, `firestore.rules`, `src/services/firebaseService.ts`, `src/types.ts`, `src/App.tsx`, `src/components/{ReviewerDashboard,AdminEditApplicantModal,TimelineEditorModal,LifecyclePhaseControl}.tsx`; new focused `.cjs` tests and `tests/phase0-rules/` cases.

- [ ] Define a patch API using `{ applicationId, changes, clearFields }`, allowlisting editable student fields and reviewer status/amount/rank/notes. Identity keys (`id`, `submissionToken`, `studentId`, `academicYear`, creation time and consent provenance) remain immutable. Reuse server validation for attachment/text budgets and exact existing option values; preserve unchanged historical option strings instead of rejecting an unrelated notes edit.
- [ ] Explicitly clear `awardedAmount`, `reviewerNotes` and `finalRank` using `FieldValue.delete()`; omitted means retain. Resolve `FSS-`/legacy `APP-` IDs without overwriting an unrelated record. Validate status enum, finite nonnegative amounts and positive integer ranks; no invented fund-allocation rules.
- [ ] Write every Firestore mutation and its server-timestamp audit in the same transaction/batch, including delete, clear, timeline updates and backfill checkpoints. Inject audit failure and prove no associated mutation commits. The Auth exception follows the first-slice protocol.
- [ ] Add `saveTimelineConfig` callable with validation of every array member, map key, size and phase. Read back authoritative timestamps; update UI/cache only after acknowledgement and show server errors.
- [ ] Deny all direct client writes to full applications, public projections, metadata and timeline. Keep existing read policy until the explicit privacy decision; preserve donation matches/helpers.
- [ ] Make clear-year deletion require a valid `academicYear` and a typed confirmation of that same year. Reject `all`. Delete at most 400 records plus audit per batch, report partial progress on failure, and preserve unrelated years and their caches.
- [ ] Propagate errors through reviewer notes, applicant editing, inline saves and batch operations. Success indicators appear only after acknowledgement; batch UI reports actual successes and failures.

Exit: bad fields/status/ranks/amounts rejected, explicit clears persist, legacy IDs work, audit failure aborts mutations, offline/denied saves keep input, clear-year preserves other years, and real emulator tests prove even admins cannot bypass callables.

## Slice 3 — Submission, lookup and publication (H1, C3 technical part)

Files: Functions validation/handlers, `src/types.ts`, service, tracker, announcements, data normalization and new `firestore.indexes.json` plus its `firebase.json` reference.

- [ ] Transactionally read authoritative timeline and require open phase/current year. Retry of an already-committed matching submission token remains idempotent even if the phase closes afterwards.
- [ ] Reserve a server-only `(academicYear, studentId)` uniqueness document in the submission transaction; release it consistently on authorized deletion. Before activation, produce a read-only duplicate/legacy-ID report and review a backfill strategy; never silently delete duplicate existing applicants. A missing index must not allow existing applications to be duplicated.
- [ ] Set server creation/update timestamps and normalize both Firestore Timestamp and legacy string dates at the API boundary to ISO strings, keeping current client types compatible.
- [ ] Define `ApplicationStatusResult` separately from full `ScholarshipApplication`. Lookup accepts year explicitly, defaults to authoritative current year, and deterministically chooses the latest legacy matching record. Supply the compound index used by that query; support direct legacy application-number lookup.
- [ ] Remove `id`, token and all full-application PII from status responses. Amount appears only when status is `awarded` and that year's phase is published. Do not expose awarded/not-selected outcomes before publication through status, public projection, public list, or direct document reads. Use consistent pending wording across views.
- [ ] Publication gating must be enforced server-side. Plan a bounded rebuild of public projections on publish/unpublish and a dry-run/backfill for already-existing public documents; changing a trigger only protects future writes. Decide the exact year/phase authorization mechanism in the slice design while preserving the pending public-name decision.
- [ ] Trigger initial lookup when `initialQuery` is populated/changed; handle stale overlapping requests, errors, no-match and loading distinctly. Status-only navigation must not subscribe to the full public roster.
- [ ] Update privacy copy to accurately describe collected fields, including family health information, without asserting a legal basis or release policy that has not been approved. Formal privacy/consent policy is an owner decision.

Exit: closed phase rejects new submissions, concurrent same-student submissions create one record, retry does not duplicate, same student in two years resolves correctly, no token-bearing ID is returned, and unpublished results are unavailable by every public path.

## Slice 4 — Forms, departments, demand loading and cache (C4, C5, H4, UX)

Files: `src/App.tsx`, existing form/edit/slip/list/tracker components, `scholarshipData.ts`, service and offline utilities. No edits to `src/donation/**`.

- [ ] Fix unconditional hook order in both modals; reinitialize edit state when changing applicant, retain unsaved input on failed save, and prevent delayed PDF loading from replacing the next applicant's documents.
- [ ] Use `OFFICIAL_DEPARTMENTS_2569`, `STUDY_YEAR_OPTIONS` and existing marital/income option constants. Normalize the legacy `ภาควิชา` display prefix without rewriting historical records on reads. Preserve genuinely unknown old values for review.
- [ ] Gate roster subscription to actual list/announcement/admin demand and unsubscribe on tab/auth changes; preserve cooldown/error recovery. Lazy-load large staff, scoring and document views with a Thai loading/error state; retain the Vite MPA donation input if added by Claude.
- [ ] Stop saving a submitted student's full application and attachments to browser application caches. Clear legacy public visitor caches; preserve in-memory submission slip and submission retry token. Existing draft auto-save remains as the documented separate behavior until an explicit retention policy is chosen; clear it only after verified success/logout as appropriate.
- [ ] Make admin IndexedDB backup actually readable, replace stale snapshots atomically, await transaction completion and close connections on success/error/abort; never expose those records to public visitors or a different account.
- [ ] Retain validated current base64 budgets (450 KiB/file, 650 KiB combined, 850,000-byte payload) and test exact boundaries. Scholarship attachment migration to Storage needs its own design coordinated with Claude's Storage rules; do not silently change that storage contract in this slice.
- [ ] Replace hardcoded date rewrites in `normalizeTimelineConfig` with missing-value defaults that preserve deliberately edited values and version. Remove the production Demo Auto-Fill control (or restrict to `import.meta.env.DEV`).
- [ ] Remove public recalculation of scores from incomplete projections: display only deliberately published ordering, use committee rank when available and a deterministic tie-break. Any new public score field needs disclosure approval; do not export private scoring inputs to make the list work.

Exit: repeat modal open/close/switch has no hook warning, filters match all official and prefixed legacy departments, private cache does not cross auth boundaries, unrelated tabs open no roster listener, and saved timeline edits survive reload.

## Slice 5 — CSV, print/PDF, dates and scoring explanations

Files: `ReviewerDashboard.tsx`, `ApplicationSlipModal.tsx`, `ItemizedScoreModal.tsx`, `ScoringCriteriaModal.tsx`, `AnnouncementsSection.tsx`, `scholarshipData.ts`, and focused export/date/print utilities.

- [ ] One CSV cell encoder handles every cell in both exports: double quotes, comma, CR/LF, BOM, and spreadsheet formulas beginning with `=`, `+`, `-`, `@`, including preceding whitespace/control characters. Preserve phone/student identifiers as text. Revoke object URLs after download dispatch.
- [ ] Escape every dynamic string interpolated into print HTML including titles; test hostile names/notes. Validate embedded attachment URLs. Wait for fonts, all image decode results and PDF page rendering rather than a fixed timeout; failed resources show an error and do not print a false complete document. Audit adjacent announcement print HTML too.
- [ ] Design a print-only hex-color document and section/row-aware A4 pagination before replacing screenshot slicing; preserve all existing print and explicit PDF-download actions. Use distinct sanitized filenames for application and score PDFs. Visually inspect Thai long names, notes, portrait/landscape attachments and multi-page PDFs.
- [ ] Bundle PDF.js CMaps from the installed package version under the correct Vite base instead of the hardcoded 4.0.379 CDN URL; verify a Thai PDF renders under the GitHub Pages subpath and clean up PDF workers/documents.
- [ ] Parse D/M/Y before native Date, normalize BE exactly once, validate calendar dates/leap days and use Bangkok consistently; invalid inputs sort predictably without throwing.
- [ ] Correct the income `criteriaNote` for 90,000–119,999 and UI explanations to mirror the current eight-term sum. Regression fixtures must prove unchanged numeric scores, including the known empty-input default. Label accommodation honestly as calculated but excluded pending committee decision.

Exit: CSV round-trips adversarial cells without executable formulas, print names cannot inject markup, resources finish before print, exported pages are visually inspected, dates are deterministic and numeric scoring remains unchanged.

## Slice 6 — Integration and targeted cleanup

- [ ] Keep both workflows running root tests/type-check/build, Functions install/build and real Phase 0 rules emulator tests. Preserve Claude's separate donation emulator command; no regex/VM tests count as rules-engine verification.
- [ ] `testConnection()` reads an actually public timeline resource only if a probe is requested; retain the existing no-probe-on-every-visit behavior.
- [ ] Remove `untitled.tsx` and `SubmissionSuccessModal.tsx` only after verifying no references. Remove only the handoff's unused dependencies after import/script checks; move Vite/plugins to devDependencies, update npm locks, and remove `bun.lock` after confirming npm is the repo's intended installer. Preserve every dependency Claude added.
- [ ] Update HTML year metadata and stale `CLAUDE.md` Auth/collection descriptions to reflect the final behavior and shared role contract. Include exact recovery/configuration steps and remaining privacy/scoring decisions.
- [ ] Rebase with fresh GitHub state; retain MPA input, storage config, donation rule blocks, exports and CI additions. Independently review the resulting diff, run required checks, and integrate C1 before dependent donation rollout. Prepare a handoff note containing commit, contracts, commands/results and limitations.

## Decisions still required; do not guess

| Decision | Who answers | Work that can continue |
|---|---|---|
| Accommodation inclusion, missing option scores, blank defaults, questions 24–26 | Scholarship committee | All non-scoring fixes; explanation-only corrections |
| Whether/when public applicant names appear | User/privacy owner | Remove status ID, gate unpublished results, minimize other response fields |
| Timing of migration to faculty Firebase project | Project owner | Code and local tests against existing config |
| Exact bootstrap email allowlist | Authorized operator before deployment | Implement default-deny parameter and synthetic tests |

## Completion evidence

Phase 0 is not complete until every implemented slice passes the four repository checks plus real rules emulator tests, UI/print smoke checks are recorded, and deferred decisions are resolved or explicitly excluded from the release scope by the user. Passing the existing 60 tests alone proves only the baseline.
