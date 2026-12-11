# Student Scholarship Management System

## Project Overview
ระบบรับสมัครทุนการศึกษา คณะสังคมศาสตร์ มหาวิทยาลัยนเรศวร (NU SocSci)
- **Repo**: github.com/phashara/student-scholarship-management
- **Stack**: React + TypeScript + Vite (frontend), Firebase Cloud Functions (backend), Cloud Firestore (database)
- **Hosting**: GitHub Pages (frontend), Firebase (functions)
- **Region**: asia-southeast1
- **Firestore DB**: named instance `ai-studio-fe3c4a48-112f-4eaf-a043-a8df974c73b0`

## Architecture

### Collections
- `scholarship_applications` — ข้อมูลใบสมัครฉบับเต็ม (admin-only read/write)
- `public_applications` — projection สาธารณะ (ชื่อ, สาขา, สถานะ) synced by trigger
- `timeline_configs` — กำหนดการและเงื่อนไข (public read, admin write)
- `system_metadata` — internal state (admin read, server write only)
- `role_claim_operations`, `role_claim_targets` — durable Auth mutation reservations (server only)
- `audit_logs` — บันทึกการกระทำทั้งหมด (admin read, Cloud Functions write only)
- `api_rate_limits` — rate limiting counters (system-managed)

### Cloud Functions (functions/src/index.ts)
- `submitApplication` — public callable, rate limited 50/hr
- `getApplicationStatus` — public callable, rate limited 60/min
- `deleteApplication` — admin-only callable
- `clearApplications` — admin-only callable
- `backfillPublicApplications` — admin-only migration
- `syncPublicApplication` — Firestore trigger, syncs public projection

### Donation Cloud Functions (functions/src/donations/index.ts)
Callable-only; every donation collection is `allow write: if false` in rules.
- `submitDonation` — public callable, records a transfer the donor already made
- `createSlipUploadUrl`, `releaseSlipHash` — signed-URL slip upload + duplicate-hash release
- `getDonationSlipImage` — reads the slip server-side (a browser cannot read a private object without a bucket CORS rule set by hand, and this path records who looked)
- `getDonationTaxDetails` — receipt details, audited per read with a `purpose`
- `getDonationAmendments`, `amendDonation`, `updateDonationWorkflowStatus`
- `upsertScholarshipFund`, `createFundQrUploadUrl`, `syncPublicFundSummary`

### ⚠ Deploying functions
**Always deploy by name**: `firebase deploy --only functions:<name>,functions:<name>`.
Bare `firebase deploy --only functions` offers to DELETE every function missing
from the source tree you deploy from — which would remove the whole donation
set if run from a branch that predates it. 24 functions are live (22 callables
and 2 Firestore triggers, counted 2026-12-11); `firebase
functions:list` is the authority on what exists.

### Auth
- Firebase Auth + Google Sign-In
- Verified Firebase custom claim `admin: true` authorizes the existing scholarship admin UI.
- Shared role keys: `admin`, `donation_admin`, `scholarship_admin`; granting one preserves all unrelated claims. Non-admin roles do not automatically gain scholarship application access in C1.
- `setRoleClaims({email, changes, operationId})` is super-admin only. `setAdminClaim` remains compatible; removal deletes the claim key, revokes refresh tokens, and cannot remove the caller's own `admin` role.
- Privileged callables check the current enabled/verified Auth account, current admin claim and session revocation time. Existing Firestore ID-token reads may remain valid until expiry; C1 does not add revocation-aware Firestore rules.
- `bootstrapFirstAdmin` requires App Check and a verified, enabled exact email in `BOOTSTRAP_ADMIN_EMAILS` (empty by default, denying bootstrap). Existing bootstrap markers remain closed.
- Auth and Firestore cannot share a transaction. A durable started audit/reservation precedes Auth changes; success requires a completion audit. Pending/uncertain operations require operator reconciliation, never automatic writer takeover.
- Admin removals share a global reservation and recheck the acting admin; explicit-ID replay precedes mutable email lookup. Operation snapshots use lossless JSON, with reserved/prepared phases and explicit terminal cancellation.
- Operations and recovery guide: `docs/phase0-c1-operations.md`.

### Key Files
- `firestore.rules` — Firestore security rules
- `functions/src/index.ts` — Cloud Functions
- `functions/src/validation.ts` — server-side input validation
- `src/services/firebaseService.ts` — client-side Firebase service layer
- `src/components/ReviewerDashboard.tsx` — admin dashboard (largest component)
- `src/components/ScholarshipForm.tsx` — student application form
- `src/utils/applicationSubmission.ts` — submission validation + preparation
- `src/utils/offlineStorage.ts` — LocalStorage/IndexedDB cache management

## Commands
- `npm run dev` — start dev server
- `npm run build` — production build
- `npm run lint` — type check (tsc --noEmit)
- `npm --prefix functions run build` — build/type-check backend before tests
- `node --test tests/*.cjs` — run baseline and role behavior tests
- `npm run test:phase0:emulator` — real Firestore rules/transaction tests (Java 21 required)
- `npm run test:rules` — donation rules tests; needs `PATH="/opt/homebrew/opt/openjdk/bin:$PATH"`, and its output must be redirected to a file rather than piped

## Development Roadmap

### Phase 1: Security Fixes (COMPLETED 2026-11-05)
1. ~~**Multi-admin** — Firebase Auth custom claims~~ ✅
2. ~~**Audit log** — audit_logs collection, all write ops logged~~ ✅
3. ~~**Migrate client writes to callables** — all mutations via Cloud Functions~~ ✅
4. ~~**PDPA basics** — Privacy Notice, consent checkbox, cache cleanup on logout~~ ✅
5. ~~**App Check + reduce status API** — enforceAppCheck enabled, PII removed from status~~ ✅

### Phase 2A: Donation System (IN PRODUCTION 2026-12-11)
1. ~~Data model (donors, donations, funds)~~ ✅
2. ~~Cloud Functions for donation recording~~ ✅
3. ~~Donation page (PromptPay QR / bank transfer)~~ ✅ at `/donate/`, entered from the scholarship site's footer
4. ~~Donation dashboard~~ ✅ at `/donate/#admin`
5. ~~Printable A4 intake form + donor thank-you slip~~ ✅ — no PDF service, no email at all
6. Public fund progress page — built, not yet linked publicly

**Receipt facts that drove the design.** คณะสังคมศาสตร์ issues the receipt for
every donation and posts it, so a name, a delivery address and a phone number
are required of **both** donor tracks. The tax-deduction track additionally
asks entity type, the 13-digit taxpayer id and a delivery preference; a
taxpayer id arriving on the other track is refused before any other check.
The donor gets no email and has no later lookup — the on-screen slip is their
only artifact, and it says so.

**Verified in production (2026-12-11):** fund setup, donation submission on
both tracks, storing a slip image, printing the A4 form with the image on it,
viewing receipt details (the audited read that the printable form performs),
and attaching a slip to an existing donation with `attachDonationSlip`.
**Not yet exercised by a human:** marking a donation verified, rejecting one,
and releasing a slip hash after a rejection.

**The lost slips (2026-12-11).** No slip image reached the bucket for any of
the first three donations. The runtime service account for every function in
this project, `1021459386782-compute@`, held no Cloud Storage role at all: the
write was refused and the donation was recorded pointing at a file that had
never been written. Four layers swallowed the error, so the donor saw a
printable thank-you slip implying the faculty held their transfer evidence.
Fixed in that order: the write failure is recorded on the donation as
`slipStorageError` and shown to staff; `getDonationSlipImage` separates 403
from 404 instead of reporting every failure as a missing file; the donor page
withholds the thank-you slip unless the server confirms the image was stored;
and `attachDonationSlip` lets staff attach a slip to an existing donation
under a new object name, since a slip is financial evidence and is never
overwritten. The bucket now grants `1021459386782-compute@` Storage Object
Admin, alongside the prefix-conditioned grants named Donation_slip_create,
Donation_staging_finalize and Donation_slip_read.

## Security Audit
- Audit report v2 completed 2026-11-05
- Phase 1 security fixes completed 2026-11-05 (5 commits)
- Remaining: App Check requires reCAPTCHA Enterprise setup in Firebase Console
- Full report: security-report.html in project root (also published as Artifact)

## Conventions
- Thai language for UI text and user-facing strings
- English for code, variable names, and comments
- Component files use PascalCase
- Utility files use camelCase
- Tests in tests/ directory as .cjs files
