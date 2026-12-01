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
