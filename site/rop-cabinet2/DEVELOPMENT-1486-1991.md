# MIRLEX — ПП № 1486 / № 1991 — isolated development
2026-12-01. Branch: cabinet2-1486-1991. Base: cabinet2-development @ 1fa5f5452ec6416bfae2200013a486e750d2d76b.
Scope limited to specialized 1486/1991 code and tests. No shared DEVELOPMENT.md or UI changes.
## Implemented
- PP1486 isolated export document-line reservation gate: exact gram summation, organization ownership, duplicate customs/statistical document-line prevention including prior reservations, verified-evidence gate. It returns staging only and explicitly requires persistent transactional enforcement.
- Regression scenarios: two distinct lines, duplicate lines, previously reserved lines, foreign organization, unverified evidence, 24-digit mass.
## Legal basis and limitations
- PP1486 three appendices and evidence routing remain subject to independent official-form/footnote review; this module does not certify FCS evidence or statutory entitlement. Reference: https://www.consultant.ru/document/cons_doc_LAW_489920/
- PP1991 two separate Minpromtorg procedures remain independent; no new PP1991 functionality claimed here. Reference: https://www.consultant.ru/document/cons_doc_LAW_495351/
- Persistent DB uniqueness, atomic reservations, actual customs/statistics verification, full reconciliation with source lot balances and protected server integration not implemented.
## Checks
- Code and tests authored; CI outcome pending. No claim of passing GitHub Actions until verified.
- PR target cabinet2-development; no merge or publication.

## 2026-12-01 — PP1991 secondary-material evidence gate
- Added core/pp1991-secondary-evidence.mjs and dedicated core/pp1991-secondary-evidence.test.mjs. Exact BigInt grams; verified organization/year/source lines; duplicate detection per movement category; opening + receipts - consumption - other outflow; negative stock and claimed confirmation exceeding documented consumption blocked.
- Isolated local Node test execution: 8/8 tests passed (Node built-in test runner); tests include duplicates, ownership, verification, overdraw, excess claimed mass and 24-digit exact arithmetic. GitHub Actions for the new commit not yet confirmed.
- This is a technical staging reconciliation, NOT either Minpromtorg confirmation, statutory approval, official form, or proof of actual material origin. Independent legal form/footnote audit, stock persistence, document authenticity, transactional evidence reuse, date-effective PP1991 rules and protected API integration remain open.
- Baseline cabinet2-development @ 1fa5f545; comparison before writes showed zero commits behind and only three previously approved specialized files. No shared or production files edited.

## 2026-12-01 — PP1486 isolated source-lot capacity gate
- Added core/export1486-lot-capacity.mjs and its dedicated test file. Reconciles verified lot availability with prior and new export-document reservations, rejects excess allocation, reused document lines, unknown/duplicate lots, foreign organizations and unverified evidence. Exact BigInt grams, explicit non-official STAGING result.
- Isolated Node.js built-in runner executed against locally authored identical module and test source: 8/8 tests passed, including 24-digit mass and delimiter-safe document keys. GitHub-hosted CI for pushed commit 9728ea997ad1228fed1870b9f6a03bba4fee99d2: no associated PR-triggered workflow runs returned at time of check; do not claim CI success.
- GitHub compare after pushes: branch 0 commits behind cabinet2-development; changed files limited to seven PP1486/1991 specialized paths and this ledger. PR #5 remains unmerged.
- This is a separate technical gate, not yet wired to persistent source inventory or existing export1486-evidence.mjs. Integration must pass trusted source lot availability and execute reservations atomically in PostgreSQL. PP1486 all three official forms and PP1991 both Minpromtorg procedures still require full legal form/footnote review, protected integration and end-to-end testing. No official confirmation or Tilda readiness.

## 2026-12-01 — PP1486 composition gate
- Added core/export1486-batch.mjs to compose existing independently validated export document-line uniqueness and lot capacity gates, returning only new reservations, exact BigInt totals, remaining balances and explicit STAGING flags. No public form, customs confirmation, database write or submission is claimed.
- Added core/export1486-batch.test.mjs with eight Node test scenarios (positive, prior reservations, duplicates, overcapacity, foreign organization, unverified/unsupported documents, 24-digit exact mass, empty batch). Tests authored but execution NOT CONFIRMED; GitHub workflow runs for commit 9f3938dcaf6df9b8bbf96a8b778df170e3d0e6c7 returned empty. No claim of successful CI.
- Comparison before writes: 0 behind cabinet2-development; only specialized 1486/1991 paths changed. Integration still requires an atomic PostgreSQL transaction locking source lots and evidence reservations, independent official-form legal audit and actual FCS/Minpromtorg evidence checks. PR #5 remains unmerged.

## 2026-12-01 — PP1991 cross-procedure claim ledger
- Added core/pp1991-confirmation-ledger.mjs and dedicated core/pp1991-confirmation-ledger.test.mjs. Separate ROP_SECONDARY and MANDATORY_SHARE claims; verified source-line ownership and identity; exact BigInt grams; previously reserved claims and new claims cannot exceed physical source mass across procedures; duplicate claim IDs and delimiter collisions blocked.
- Isolated Node.js local run against equivalent module/test logic: 9/9 tests passed. GitHub commit bffaef183a5f824a71f757cfac4e9699e4d858fb has no associated PR-triggered workflow runs at inspection; repository-hosted CI NOT CONFIRMED. Local source was authored and tested before GitHub upload; byte-for-byte GitHub test execution not independently confirmed.
- Compare before and after writes: 0 behind cabinet2-development; changed files exclusively PP1486/1991 specialized paths and this journal. PR #5 not merged.
- Important legal limitation: cross-procedure shared-source reservation is a conservative anti-double-counting technical policy, NOT a verified statutory rule forbidding any lawful dual-use of the same physical material. Actual entitlement, official form fields, decisions, procedure-specific accounting and statutory treatment must be separately reviewed. No direct Minpromtorg integration, transaction or protected server integration. Not ready for Tilda.

## 2026-12-01 — PP1486 isolated revision delta preview
- Added core/export1486-recalculation.mjs and its dedicated test. Compares two independently verified document-line snapshots, detects added/removed/changed lines, calculates exact signed BigInt gram deltas, rejects duplicate lines, foreign organizations, unverified evidence, malformed masses and same revision IDs. Output explicitly STAGING, not an official recalculation, customs decision or statutory form.
- Local Node built-in runner executed against an equivalent source/test implementation: 8/8 passed. GitHub-hosted execution of the committed files NOT CONFIRMED; do not infer CI pass from the local run. Code commits 41b710bc, e99e2c03.
- This is a read-only revision preview. Persistent source of revision snapshots, atomic reservations, actual customs/statistics checks, statutory recalculation formula and official PP1486 appendix/footnote acceptance remain open. No UI, common files, main, protected server or infrastructure changed. PR #5 remains unmerged.

## 2026-12-01 — PP1991 decision revision state gate
- Added core/pp1991-decision-versions.mjs and dedicated core/pp1991-decision-versions.test.mjs (12 test cases). Separates ROP_SECONDARY from MANDATORY_SHARE, rejects unverified/foreign/duplicate/ambiguous decisions, non-confirmed selected revisions, and multiple simultaneously confirmed revisions. Exact integer-gram representation, explicit STAGING flags. These are conservative technical integrity rules, NOT verified statutory decision statuses or evidence of Minpromtorg approval.
- GitHub commits: 883287890c3d60bcbdcee6d1de29816b036689f9 (code), 66e1ee490a408af93ccae4bb9b5ecfa332554cf1 (tests). CI execution NOT CONFIRMED. Attempted direct retrieval of committed source for local Node execution; environment DNS could not resolve raw.githubusercontent.com. Do not claim tests passed.
- Before commits and ledger update: branch 0 behind cabinet2-development; changed paths confined to PP1486/1991 specialization. No shared or production files edited. PR #5 remains unmerged. Remaining: authentic decisions and official form/footnote legal audit, persistent transaction, protected integration and end-to-end testing.

## 2026-12-01 — PP1991 decision-to-claim capacity gate
- Added core/pp1991-decision-claim-gate.mjs and its dedicated test. Reconciles one selected technical CONFIRMED revision with prior/new claim rows of the same organization, year, procedure and decision, preventing duplicate claim IDs and overclaim of decision mass. Uses exact BigInt grams; never infers an authentic Minpromtorg approval. All outputs are STAGING or BLOCKED.
- Local Node built-in test runner executed 13/13 tests against locally authored source, covering ownership, decision status, cross-procedure isolation, duplicate claims, previous allocations, exact 24-digit mass and invalid input. GitHub-hosted CI for committed files NOT CONFIRMED; no assertion of remote success.
- GitHub code commit 600bad61b1b2b7836fe46015da17234e3c2cd236; test commit 6af1378d28692784d76d8790db0ecb62d2835deb. Before commits, branch was zero behind cabinet2-development. Diff remained limited to specialized PP1486/1991 files and this journal. PR #5 remains unmerged.
- Integration contract: call only with authenticated, version-pinned decision and claim snapshots within a PostgreSQL transaction; database constraints and official-form/legal validation remain unimplemented. Decision status labels are internal technical labels, not verified legal states. No protected server, common modules, interface, main or production modified.
