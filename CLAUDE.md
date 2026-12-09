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

## Development Roadmap

### Phase 1: Security Fixes (COMPLETED 2026-11-05)
1. ~~**Multi-admin** — Firebase Auth custom claims~~ ✅
2. ~~**Audit log** — audit_logs collection, all write ops logged~~ ✅
3. ~~**Migrate client writes to callables** — all mutations via Cloud Functions~~ ✅
4. ~~**PDPA basics** — Privacy Notice, consent checkbox, cache cleanup on logout~~ ✅
5. ~~**App Check + reduce status API** — enforceAppCheck enabled, PII removed from status~~ ✅

### Phase 2: Donation System
1. Data model (donors, donations, funds)
2. Cloud Functions for donation recording
3. Donation page (PromptPay QR / bank transfer)
4. Donation dashboard
5. Receipt/thank-you letter (PDF)
6. Public fund progress page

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
