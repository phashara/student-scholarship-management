# Phase0 live rollout progress — 2026-12-09

The active goal covers all remaining items1–6. Local tests or a partial slice do not complete the live rollout.

## Confirmed decisions

- User: disclose names only for officially announced interview/award stages; keep scoring as before; retain project alpine-insight-1t3g1.
- Named database: ai-studio-fe3c4a48-112f-4eaf-a043-a8df974c73b0. Do not target the similarly named nusocialsciences database.
- Deploy Functions only by explicit names. Preserve all11 donation Functions already deployed; do not use an unqualified --only functions from a scholarship-only checkout.
- Preserve ignored Functions configuration. The C2 checkout has project-specific BOOTSTRAP_ADMIN_EMAILS=phasharak@gmail.com as explicitly confirmed by the user; the donation checkout's empty default is intentionally deny-all and must not replace that configuration silently.
- Do not enforce AppCheck globally now. Claude's handoff reports23% verified/77% unverified Firestore requests; registration and callable enforcement are distinct from the service-wide setting. Diagnose actual production clients before any enforcement change.

## Donation handoff received and revalidated

Read docs/phase2a-handoff-to-codex.md from donation commit ae6df1e332ba8de1940d43a9b58df08ac6db4cd5. GitHub now confirms PR12 already merged at main7ae7ee722b879c4d59aa976301523bfe2deabc90; its older handoff's pending-merge sentence is superseded. Do not merge again. Preserve donation export, indexes, Storage rules, MPA build, dependencies and both emulator workflows when integrating main.

## CORS completed

Live bucket alpine-insight-1t3g1.firebasestorage.app (projectNumber1021459386782, ASIA-SOUTHEAST1) had no CORS rules at metadata generation1. At2026-12-09T08:25:57Z, patched CORS through the authenticated Cloud Storage JSON API with metageneration precondition; re-read generation2 confirmed:

- origins https://phashara.github.io and http://localhost:3000
- method GET; responseHeader Content-Type; maxAgeSeconds3600

Only the CORS property changed. No IAM, object contents, donor records or account roles changed. Actual unauthenticated OPTIONS preflight to a nonexistent synthetic path returned the matching allowed origin/GET for each approved origin; https://unapproved.example received no allow-origin/method headers. No real slip was downloaded. The user does not need to paste a Cloud Shell command anymore.

## Implementation evidence so far

C2 former three minors: commit b07794a926db8ee64a189718ecf3aef35e546189, root169/169, emulator13/13, lint/builds; hosted PR13 validation48258325426 passed.

C3 backend/privacy and status UI in progress: shared stage matrix, opaque stage-specific directory, exact-year/newest status without identity/token, source-current projection sync, preview/confirm directory rebuild, legacy direct public reads denied, official-stage rules, automatic initial status lookup with stale-response suppression. Local root179/179, emulator23/23, lint/frontend/Functions builds passed before integrating new main. Public list client integration and disclosure text are implemented locally; staged client/type/initial-query/failure regressions pass. Combined main+C3 root324/324 and builds pass. The combined emulator initially had2 stale scholarship assertions in the donation rules harness, now updated narrowly to match C3; the final combined run passed137/137 (zero skips/failures). These changes must not be deployed before the reviewed directory migration/cutover.

Remaining work is tracked in docs/superpowers/plans/2026-12-09-phase0-completion.md and this goal's execution ledger. Production scholarship Functions/rules/frontend rollout has not occurred during this goal; CORS is the only production configuration mutation so far.

## Published recipient visibility check

User clarified that published recipient names must remain visible. Read-only live count audit2026-12-09T08:43:09Z confirms config academicYear2569/systemPhaseawarded,19 awarded records in scholarship_applications and19 in legacy public_applications. The C3 migration must preserve those19 published recipient names; only pre-release outcomes and private fields are withheld. No live applications were modified, and no names/IDs were printed in the audit.

## Audited timeline implementation

Timeline saves now use the guarded/AppCheck callable and a single transaction for config+server-time audit; nested steps/string arrays are validated, stale versions fail, customized dates survive reads, and changing year closes the new round before a separate opening/publication action. Editors await acknowledgement and retain failed drafts. Root329/329, focused namedDB8/8, lint and both builds pass. No live timeline or application writes were performed. Submission/delete/clear lifecycle work and full reviewed rollout remain pending.

## Application lifecycle implementation

Source now routes submission/deletion/clear through atomic audited services. New submissions require the configured open/current year, one(year,studentId) reservation and server timestamps; same-token retries return applicant fields with submitted status and submission time after closure, excluding reviewer metadata and unpublished outcomes. Legacy duplicates block new records. Single deletes remove derived projections with their audit and retain the identity barrier. Clear is now an actor-bound,15-minute preview/typed year-count confirmation with frozen document generations and durable bounded progress; old empty/unscoped requests reject. Other-year records and student drafts remain untouched. Root340/340, combined emulator151/151, lint and both builds pass. All lifecycle mutations were tested only against synthetic emulator data; no live clear/delete/submission was performed.

## UI and private cache implementation —2026-12-11

Fixed slip hook order/reopen lifecycle, shared department normalization and editor selection, and removed the production demo autofill. Student submission no longer persists a full applicant record. Verified admin caches are owner/session bound, logout/switch revokes immediately, asynchronous responses cannot restore a previous session, and IndexedDB operations await commit/abort and close their connections. Confirmed snapshots replace the IDB register; authorized fallback restores full data when localStorage fails. Drafts and attachment budgets remain intact. Root355/355, type check and both builds pass. Synthetic browser/native-IDB smoke passes with no console errors and no Firebase data calls. Review, output fixes and production rollout remain pending.

## Export and date implementation —2026-12-11

Both staff CSV exports now use one quote/formula-safe serializer with URL cleanup. Shared Bangkok day/month/Buddhist-year parsing fixes status/cache ordering and display. Application/score PDFs have distinct sanitized filenames, wait for fonts/images and complete attached PDFs, normalize modern CSS colors, and paginate the final cloned layout around text/rows/images. Print titles are escaped and asset failures remain visible. Score numbers/options are unchanged; explanations and the missing eighth summary category now match the existing formula. Root373/373, combined emulator152/152, type check and both builds pass. Browser-generated Thai fixtures were rendered and visually checked on all5 application/2 score pages with the complete2-page attachment. No live student writes occurred.

## Current integration facts from user/remote

Claude reports C2 updateApplication deployed and PR13 merged (af9fdb3); origin/main now additionally contains donation slip-callable PR14 and Auth diagnostics PR15. Preserve all21 deployed Functions, including11 donation handlers. Continue to deploy only explicitly named handlers. The service account was granted Firebase Authentication Admin by Claude; revalidate current Auth behavior instead of treating the old IAM denial as a persistent blocker.

A read-only donor launch check found no configured fund; a single attempted fund setup through the existing admin UI returned403 and did not confirm creation. Donation setup/role-check repair stays with Claude under the original ownership. Bank details remain in the user's chat/form, not this repository. Scholarship work continues independently.

## Final review fixes —2026-12-11

Five review findings fixed before release: public retry field projection, atomic staff updates to publication projections, timeline metadata-only server confirmation, authoritative survivor cache refresh after frozen-cohort clearing, and full authorized IndexedDB fallback without read-time empty-register creation. Regression tests were observed failing before the corresponding fixes. Final local baseline passes382 root tests,161 combined emulator cases, TypeScript and both builds. Independent reviewer reported these findings but hit a usage limit before returning its full report; this coverage limitation is retained.

Latest main now includes donation PRs16–20; integrate these without changing donor source ownership. No new scholarship Functions/rules/frontend from this branch have been deployed yet.

## Production cutover —2026-12-11

PR21 merged as f71dadcc087c98c22a187e872b54dc9e8573505d; validation48735671721 and Pages48736467166 both succeeded. Integrated source passed395 root tests and163 combined emulator cases, typecheck and both builds. Source matches merged main; donation PRs16–20 preserved.

Deployed exactly12 scholarship Functions by explicit names: syncPublicApplication, submitApplication, deleteApplication, clearApplications, getApplicationStatus, publicDirectory, bootstrapFirstAdmin, setRoleClaims, setAdminClaim, saveTimelineConfig, updateApplication, backfillPublicApplications. Production now has23 active Functions (12 scholarship +11 donation). Existing donor hashes differ from the older morning inventory due to Claude's intervening deployments; no unchanged-revision claim is made. This deployment log contains only scholarship function operations. NamedDB trigger revision syncpublicapplication-00002-noy is bound correctly. NamedDB indexes and restrictive rules released successfully. Previous ruleset61684d71-ef13-491b-9bda-9447ab851c56 retained as recovery evidence.

Read-only live audit07:22Z: year2569/awarded,21 private applications,19 awards, current verified operator has admin. App Check Enterprise registration exists; service-wide enforcement remains UNENFORCED as agreed. Derived backfill preview21, execute verified19 published awards/0 mismatches, private roster unchanged; no live applicant submission/edit/delete/clear. Anonymous production REST checks: private403, legacy403, wrong-year403, current awards200 with19 rows. Live browser displayed19 award rows.

Live status lookup with a synthetic nonexistent application ID reached the backend without an error, but the no-match wording incorrectly depended on the route's absent roster listener. A focused follow-up removes that obsolete cache dependency; failed lookups retain their error state. This was found after the review pass during the required live smoke check.

## Legacy reference protection follow-up

Historical public projection IDs embedded submission tokens (both FSS/APP prefixes). Even after blocking the old read path, a previously copied reference must not authorize private applicant-field retrieval via a submit retry. The server now rejects submit/retry for IDs still evidenced in the legacy public collection, including either alias, and directs the applicant to status/staff for a copy. This does not change any application or published name. New opaque-directory submissions retain idempotent retries; staff access remains unchanged. Regression reproduced the privacy failure before the guard.
