# Phase0 Remaining Items1–6 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans for the existing native execution method; test-driven-development for changes and one independent final review per shipped subsystem slice. Use checkboxes and this plan's persistent ledger.

**Goal:** Finish all remaining numbered groups1–6, including verified live rollout, under the user's confirmed disclosure/scoring/project decisions.
**Architecture:** Preserve React19/Firebase Node22. Separate pure validation/policy, transactional scholarship services, client DTO/cache helpers and output helpers; retain existing callable names through explicit compatible adapters where safe. Existing C1/C2 form the base.
**Tech Stack:** TypeScript, React19, Firebase v2/Admin SDK, Node22, Firestore named database, node:test .cjs, real emulator, synthetic browser tests.
**Spec:** docs/superpowers/specs/2026-12-09-phase0-completion-design.md

## Global Constraints
- Region asia-southeast1; project alpine-insight-1t3g1; namedDB ai-studio-fe3c4a48-112f-4eaf-a043-a8df974c73b0; no project migration.
- Keep numeric scoring and option values unchanged. Names only after official interview/award publication for corresponding eligible statuses.
- Do not edit donation-owned functions/src/donations.ts, donate/**, src/donation/**, storage.rules, tests/donation-*.cjs, tests/rules/**. Preserve overlaps when integrating.
- Current-admin/Auth-session guard and AppCheck on privileged callables. Audit serverTimestamp and transactionally couple scholarship mutations/audits.
- No live student mutations/purge for testing; synthetic fixtures/emulator only. Read-only live evidence never prints PII/tokens.
- Existing167 root/13 emulator cases remain valid or are deliberately updated where a newly approved security contract supersedes old assertions.

## Review Focus
1. Old direct-document/legacy/publicDirectory paths must not bypass release gates, even during migration/rollback.
2. Closure, duplicate requests, legacy IDs, server clocks, and concurrent edits must not create duplicate applicants or unaudited writes.
3. Preview confirmation must bind actor/year/exact cohort, with partial-progress recovery and no newly added rows joining a purge.
4. Listener/auth/route changes and failed saves must preserve unsent work, never restore private caches to public visitors, never fabricate scores.
5. Export malicious/unicode/long text and multi-page attachments must remain safe/readable and not overwrite other PDF types.

## Task 1: Close three C2 minors
Files functions/src/applicationUpdates.ts, src/components/ItemizedScoreModal.tsx, tests/application-updates.cjs, tests/application-update-ui.cjs; update C2 handoff.
Interfaces: unchanged parser/service/callable contracts; notes callback Promise<void> only. Final stored payload validated after server updatedAt is inserted.
- [x] RED tests explicit clearFields:null rejects; exact850000 record with missing/short timestamp cannot grow over limit during service commit and creates no audit; valid just-under final payload passes; notes promise awaiting stays covered.
- [x] Implement strict omission default, shared effective-byte validation at final transaction state, narrow callback type; preserve legacy oversized shrinking behavior.
- [x] Build Functions; focused tests -> GREEN; root suite+lint+both builds; commit fix: finish C2 validation edge cases and update PR13 without deploying.

## Task 2: Public privacy and status release contracts (C3)
Files new functions/src/applicationVisibility.ts and tests/application-visibility.cjs; index.ts, firestore.rules, publicDirectory callable, projection/backfill service; src/types.ts, firebaseService.ts, StatusTracker.tsx, AnnouncementsSection.tsx, ApplicantListSection.tsx, PrivacyNotice.tsx; emulator and rendered UI tests.
Interfaces: ApplicationStatus DTO without identity/token; published directory entries with opaque publicId/name/department/year/status and stage-authorized amount/rank only; explicit year query and opaque cursor; versioned derived collection, stage checks against authoritative timeline.
- [x] RED public leak/status field/year/release tests, pagination and direct legacy URL emulator denials, initialQuery asynchronous lookup/stale-response tests; public rows have no made-up document score.
- [x] Implement centralized stage visibility and safe IDs, current-year lookup, directory/projection/backfill without private data deletion; update client types/read path and release-aware UI/privacy copy.
- [x] Real namedDB emulator proves all old reads denied and only released current-year status queries succeed; test phase rollback immediately denies old rows. Read-only preview before production projection rebuild.
- [x] Full suite/lint/builds; commit fix: enforce scholarship publication boundaries.

## Task 3: Audited server-only timeline and application writes (H2)
Files new functions/src/timeline.ts, scholarshipMutation service, index.ts/rules; timeline client/editors; tests/timeline-policy.cjs and emulator cases.
Interfaces: saveTimelineConfig callable({config,expectedVersion?})->{config}; validate all AnnouncementItem fields and string arrays; return authoritative server update metadata. Shared transactional audit helper supplies serverTimestamp without swallowing errors.
- [x] RED invalid nested objects/array members, stale timelines, audit failure rollback, direct verified-admin write denial for scholarship/private/public/timeline metadata; all client errors remain visible and inputs retained.
- [x] Implement service/callables and awaited client/UI; remove direct setDoc scholarship/timeline mutations, preserve legitimate customized config on normalize/read. Keep donation blocks untouched.
- [x] GREEN real emulator and root suites; commit fix: require audited scholarship mutations.

## Task 4: Submission identity/lifecycle and safe year clearing (H1/H3)
Files new functions/src/applicationLifecycle.ts, index.ts, validation.ts, firestore.indexes.json, firebase.json; clear-year UI/service and submission/status tests.
Interfaces: submit retry idempotency for same token, active-year+open required for new records, uniqueness reservation(year,studentId), server ISO timestamps+atomic serverTimestamp audit. clear preview({academicYear})->{operationId,count,confirmation}; confirm({operationId,confirmation})->durable progress, captured cohort only and actor-bound. Single deletion also audits atomically.
- [x] RED concurrent same-student/new-token duplicate, closed year/new submission, old-token retry after closure, legacy duplicate, audit fail, timestamp spoof, status latest/year tests; clear without preview/wrong year/actor/expired confirmation/new row after preview must reject or remain untouched; partial retries must preserve audited progress.
- [x] Implement transactional lifecycle and bounded batch clear protocol with server-owned preview IDs, explicit UI year/count/typed confirmation; no live clear invocation. Include required query indexes.
- [x] GREEN real emulator concurrency/rollback/year scoping and rendered failures; full suite/lint/builds; commit fix: guard scholarship lifecycle and scoped clears.

## Task 5: UI, listeners, departments and private caches (C4/C5/H4)
Files ApplicationSlipModal, App, form, offlineStorage, firebaseService, scholarshipData, relevant .cjs/React/IDB tests.
Interfaces: canonicalDepartment and shared options; IDB read/replace/close lifecycle; private application persistence admin-only and logout-cleared; draft lifecycle preserved; application subscriptions only when route/role demands.
- [x] RED reopen/null-switch hooks, mixed-prefix department filters and edits, unused-tab no subscription, logout/cache ordering, IDB fallback and connection-close/failure cases, student successful submit no full applicant persistent cache; no production autofill button.
- [x] Implement minimal shared helpers and lifecycle repairs, preserve unsubmitted drafts and budgets, explanatory attachment feedback, remove demo action. Do not change score policy.
- [x] GREEN suite/lint/builds and synthetic browser smoke; commit fix: align scholarship UI and private cache lifecycle.

## Task 6: CSV, PDFs, print, dates and truthful score labels
Files new csv.ts/print helpers, dateUtils/pdfExport/pdfRenderer, scholarship export consumers/modals and scoring explanatory labels; tests/output-safety.cjs and browser artifacts.
Interfaces: serializeCsv(rows:unknown[][]):string, download helper revokes URL; escaped print document with async asset readiness; distinct application/score filenames; content-aware pagination and supported color handling; Thai date parsing before native fallback.
- [x] RED quotes/comma/newline/unicode/all formula prefixes, URL cleanup, unsafe print title, unresolved fonts/images, file-name separation, Thai ambiguous/DD-MM/Buddhist dates, page-boundary splits; labels must describe the existing unchanged formula.
- [x] Implement helpers and switch all scholarship output consumers; match installed pdf.js worker/cmap; inspect synthetic Thai PDFs/print pages. Keep donation outputs untouched.
- [x] GREEN suites/builds and browser/render evidence; commit fix: make scholarship exports safe and readable.

## Task 7: Final review and integration
- [x] Create whole-branch package; one independent read-only reviewer on most capable model with Review Focus; grade by user effect, single RED→GREEN fix pass; ledger all rulings/deferreds.
- [x] Full root tests, lint/frontend/Functions builds, namedDB emulator/rules/lifecycle tests and output/browser checks; verify CI includes them and preserves donation checks on integration.
- [x] Push reviewable PR(s), inspect hosted CI, coordinate overlap with Claude. Merge PR13/new scholarship work as authorized only with compatible rollout order; do not infer permission to publish donation PR12 solely from this goal.

## Task 8: Live rollout and completion audit
- [x] Read-only exact project/DB/roles/functions/AppCheck/config audit; record reviewed deploy manifest and projection preview counts without PII, backup/recovery and stage compatibility.
- [x] Deploy approved compatible Functions and indexes, execute reviewed derived-projection migration, release verified frontend, apply restrictive rules at coordinated cutover. Preserve existing production-only handlers until explicitly secured/replaced; never auto-delete unmanaged functions.
- [ ] Verify live namedDB bindings, status DTO/no identity, directory phase/year gate, old direct reads denied, admin authority, valid production AppCheck. Enable Firestore enforcement only after real client validity evidence, with exact-action manual/approval gates if required.
- [ ] Record deployed versions, merged SHAs, hosted CI, safe live smoke, all1–6 evidence and user policy choices. Keep goal active for any external gate; mark complete only when actual production and all requirements pass audit.

## Pre-flight interfaces
Task1 retains C2 API; Task2 public DTO/collection is consumed by Task5 listeners and Task8 migration. Task3 timeline/audit service is consumed by Task4 lifecycle and Task2 stage authorization. Task4 server phase enforcement must not reject valid idempotent retries. Task5 shared department helpers must not alter Task6's unchanged numeric scoring. Task7 combines all slices before Task8 production rollout. Detailed task briefs may be refined from installed code before each task, with any consequential ruling recorded.
