# Donation Slip Repair Implementation Plan

> **For agentic workers:** Use executing-plans inline with one focused final review. Keep checks bounded and do not re-explore unchanged scholarship code.

**Goal:** New trial donation uploads store and load an image and print it; failed storage is truthful and retry cannot duplicate donations or replace evidence.
**Architecture:** Shared immutable Storage finalizer, existing transaction service and callable; direct bounded client transport, explicit acknowledgement and retained retry state.
**Tech Stack:** React19/TypeScript, Firebase Functions v2/Storage/Firestore, node:test, emulators.
**Spec:** docs/superpowers/specs/2026-12-11-donation-slip-repair-design.md

## Constraints
- Project alpine-insight-1t3g1/namedDB ai-studio-fe3c4a48-112f-4eaf-a043-a8df974c73b0/asia-southeast1; no IAM expansion, no permanent slip deletion/overwrite.
- Preserve all scholarship behavior and financial confirmation status/amounts. DN0003 has no source image.
- Synthetic clearly marked live testing is allowed by user; keep it outside confirmed fund totals.

## Review Focus
- Concurrent partial submissions must remain one donation and one immutable slip.
- A retry must not change the original receipt input or accept different bytes.
- A late failure cannot mark a successfully stored slip missing.
-403/404/network failures and donation switches must not display false missing/old content.

## Task1: Backend finalization
- [x] RED tests immutable persistence, denied write, cleanup failure, receipt acknowledgement, changed retry image, stored flag/audit and read error codes.
- [x] GREEN shared slipStorage.ts, service retry guards/confirmation transactions, named callable wiring; preserve old-client staging support.

## Task2: Client and print
- [x] RED direct callable transport, pending acknowledgement/retained token-file-payload, success gating, missing print label/reset.
- [x] GREEN minimal service/form/modal changes; root/emulator suites/typecheck/both builds.

## Task3: Review and live verification
- [ ] One focused independent review of changed behavior; fix important findings with regression tests.
- [ ] Named Functions deploy before frontend, PR/CI merge and Pages release; test synthetic upload/load/print through the real app, retain proof and report DN0003 missing honestly.

Evidence before final review: missing finalizer and four emulator regressions observed RED; six focused unit/rendered regressions GREEN; root403/403 and emulator168/168. Network-uncertain form lock regression separately RED before its fix. Function build/typecheck/frontend build pass. Original test slip unavailable by user; new clearly synthetic trial upload explicitly offered/authorized.

## Final review and integration rulings

One focused independent review found7important issues; all were reproduced RED and fixed GREEN. Old clients now receive a rejected pending callable with receipt details, never false success. New clients decode the pending reference. Receipt-conflicting retries reject and require staff reconciliation rather than mixing values; corrupt/duplicate pre-commit inputs unlock. Late failures use durable same-path/hash stored reconciliation. Native print frames are cancelled on identity changes. New records start pending; historical errors no longer claim current files are missing. Before PR27 merge: root410/410, combined171/171.

PR27 arrived concurrently. Preserve its403 regression using the shared error classifier; replace its source-string fallback assertion with behavior asserting the pending reference, because this repair intentionally eliminates that fallback. Preserve provider diagnostic logs for unknown reads. No scholarship edits or IAM expansion.
