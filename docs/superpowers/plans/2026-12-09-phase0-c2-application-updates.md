# C2 Applicant Updates Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans for native implementation, with test-driven-development and one final independent review.

**Goal:** Reject unsafe applicant updates, support real optional-field clears and legacy IDs, and report save outcomes truthfully.
**Architecture:** Pure shared field allowlist; backend validated patch and transactional update/audit service; frontend diff serializer and awaited save consumers. Keep the legacy full-snapshot callable shape through a constrained adapter.
**Tech Stack:** Existing React19/TypeScript, Firebase v2/Admin SDK, Node22, node:test .cjs, real Firestore emulator.
**Spec:** docs/superpowers/specs/2026-12-09-phase0-c2-design.md
**Authorization:** User approved C2 implementation via “ทำ1–4 /goal”; continue native execution without another approval checkpoint for that supplied scope.

## Global Constraints

- Named DB ai-studio-fe3c4a48-112f-4eaf-a043-a8df974c73b0; asia-southeast1; Node22; Thai UI/English code.
- Immutable identity/provenance fields; clear only awardedAmount/reviewerNotes/finalRank; omitted retains.
- Preserve existing scoring/options and unknown unchanged legacy values;450KiB/file,650KiB total,850000bytes payload.
- No donation-owned files, new public-name policy, timeline API, clear-year operation or Firebase deployment.

## Review Focus

1. Unknown/immutable/prototype keys and bad enums/types must reject before a write (Task1).
2. A notes-only edit of a historical record must succeed without changing other fields (Tasks1/2/3).
3. Clearing a value must delete it remotely and locally; legacy fallback must not create a new document (Task2/3).
4. Audit failure or concurrent disjoint edits must not produce partial/overwritten results (Task2).
5. A rejected save must keep inputs/dialogs and never show success, including batch/notes consumers (Task4).

## Task 1: Shared field contract and patch validation

Files: create functions/src/applicationFields.ts and functions/src/applicationUpdates.ts; extend functions/src/validation.ts exports; create tests/application-updates.cjs.
Interfaces: export EDITABLE_APPLICATION_FIELDS/CLEARABLE_APPLICATION_FIELDS readonly tuples from pure applicationFields; export parseApplicationUpdate(input: unknown, existing: Record<string,unknown>): {changes:Record<string,unknown>,clearFields:string[]} from applicationUpdates; reuse exported attachment validation/text limits.
- [x] Write failing tests: unknown/prototype/immutable key rejects; legacy unchanged immutable fields accepted; invalid status, nonfinite/negative amount, fractional/nonpositive rank and oversized notes rejected; changed known options validated, unchanged historical options retained; conflicting set/clear rejected; unknown/duplicate clear keys rejected; attachment and effective payload budgets enforced.
- [x] Build Functions and run node --test tests/application-updates.cjs; verify RED for missing behavior.
- [x] Implement field contract and validation; parse only own plain-map input and normalize patch/legacy shape explicitly. Preserve missing fields and actual stored identity; no client-created timestamps.
- [x] Repeat build/tests to GREEN and run all root tests; commit fix: validate applicant update patches.

## Task 2: Transactional update, clears and legacy resolution

Files: functions/src/applicationUpdates.ts, functions/src/index.ts, tests/application-updates.cjs and tests/phase0-rules/application-updates.cjs.
Interfaces: createApplicationUpdateService({db:Firestore,now:()=>string}).update(actor:{uid:string,email:string},input:unknown):Promise<Record<string,unknown>>; callable still returns {application} and preserves C1 guard/AppCheck.
- [x] Write failing service/emulator tests: exact and APP-/FSS- fallback; not-found does not create; three clear values truly absent after commit; malformed input leaves record intact; audit-create collision aborts mutation; different-field concurrent patches both persist; full authoritative response contains retained legacy fields.
- [x] Verify RED using Functions build + focused root/emulator tests.
- [x] Read actual record inside transaction, parse against that snapshot, apply only validated changed fields and FieldValue.delete(), set server ISO updatedAt, create serverTimestamp audit in that transaction, read/return authoritative state. Audit only field names and target ID.
- [x] Verify GREEN and full suite; commit fix: atomically update and clear applicant fields.

## Task 3: Client serializer and acknowledged cache

Files: src/utils/applicationUpdate.ts, src/services/firebaseService.ts, src/types.ts; tests/application-update-client.cjs.
Interfaces: buildApplicationUpdate(app:ScholarshipApplication,original?:ScholarshipApplication):{applicationId:string,changes:Record<string,unknown>,clearFields:string[],expectedStudentId?:string}; saveApplicationOnline(app,original?) returns Promise<ScholarshipApplication>. Shared pure field tuples are imported from functions/src/applicationFields.
- [x] Write failing tests: diff sends changed editable fields only; own undefined in one of the three optional reviewer fields yields clearFields, omitted means retain; readonly fields never sent; unchanged historical enum/attachments excluded; server denial preserves cache; success replaces local record from authoritative response, including cleared keys; contradictory/missing acknowledgement rejects.
- [x] Verify RED, implement serializer/service and normalization of returned legacy display ID without rewriting stored identity.
- [x] Verify GREEN and root suite; commit fix: persist only acknowledged applicant updates.

## Task 4: Awaited UI saves and truthful errors

Files: ReviewerDashboard.tsx, AdminEditApplicantModal.tsx, ItemizedScoreModal.tsx and focused UI behavior tests. Add minimal React test dependencies only if needed to assert rendered behavior rather than source strings.
- [x] Write failing tests for rejected edit/notes/inline/status/batch saves: inputs and dialog stay, error is visible, no success indicator. Test valid clear rank/notes/amount and repeat edit-modal open/close/applicant changes.
- [x] Update all save call sites with original snapshots. Clear fields explicitly when inputs empty and do not substitute old rank/notes or default10000 on invalid/empty entered amounts. Preserve existing initial suggested amount where displayed; server validation governs actual input.
- [x] Propagate promises/errors through reviewer callbacks and notes modal; disable pending save controls, show Thai errors and only close/show success after acknowledgement. Batch reports exact succeeded/failed counts. Make immutable studentId read-only and use existing enum dropdowns where required to submit valid values. Fix edit-modal hook order/reinitialization needed by those cases without modifying scoring.
- [x] Verify focused UI tests and full required checks, inspect relevant local UI flow if browser tooling is available; commit fix: surface applicant save failures accurately.

## Task 5: Final review, evidence and integration

- [x] Run npm run lint, npm run build, npm --prefix functions run build, node --test tests/*.cjs, npm run test:phase0:emulator and git diff --check on the final diff.
- [x] Dispatch one independent whole-branch reviewer with spec/plan and Review Focus. Fix Critical/Important findings in one RED→GREEN pass, rerun affected/full checks; record any minors/rulings.
- [x] Record C1 PR/merge and Claude notification, local bootstrap configuration and live AppCheck findings in a handoff without secrets. Ensure ignored Functions environment file remains untracked.
- [x] Commit, push/open C2 PR and inspect CI. User's requested merge is explicitly for C1; deliver C2 as reviewable PR unless subsequent instructions authorize its integration. Keep checkout attached and preserve unrelated documents.

## Pre-flight

Task1 field contract is consumed by Tasks2/3; Task2 returned authoritative record is consumed by Task3; Task3 Promise return/throw semantics are consumed by Task4. Preserve the existing124 baseline tests. User's explicit implementation instruction supplies the execution method and scope; settle routine details in the ledger, not another approval round.

## Delivery evidence

C2 is open as Draft PR #13: https://github.com/phashara/student-scholarship-management/pull/13. Local final root167/167, real emulator13/13, lint and both builds pass. One independent review and one RED→GREEN fix pass completed; compatibility ruling and three deferred minors are in docs/phase0-c2-handoff.md. Hosted CI is tracked on the PR; the draft gate requires separate backend deployment before frontend release. C1 is already merged and Claude has received both handoffs.
