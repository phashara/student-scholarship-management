# Phase0 live rollout progress — 2026-12-09

The active goal covers all remaining items1–6. Local tests or a partial slice do not complete the live rollout.

## Confirmed decisions

- User: disclose names only for officially announced interview/award stages; keep scoring as before; retain project alpine-insight-1t3g1.
- Named database: ai-studio-fe3c4a48-112f-4eaf-a043-a8df974c73b0. Do not target the similarly named nusocialsciences database.
- Deploy Functions only by explicit names. Preserve the10 donation Functions already deployed; do not use an unqualified --only functions from a scholarship-only checkout.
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

C3 backend/privacy and status UI in progress: shared stage matrix, opaque stage-specific directory, exact-year/newest status without identity/token, source-current projection sync, preview/confirm directory rebuild, legacy direct public reads denied, official-stage rules, automatic initial status lookup with stale-response suppression. Local root179/179, emulator23/23, lint/frontend/Functions builds passed before integrating new main. Public list client integration and disclosure text are still pending; these partial changes must not be deployed yet.

Remaining work is tracked in docs/superpowers/plans/2026-12-09-phase0-completion.md and this goal's execution ledger. Production scholarship Functions/rules/frontend rollout has not occurred during this goal; CORS is the only production configuration mutation so far.
