# Order-to-Cash Operator Console Visual Redesign Previews

This directory records presentation-only visual modernization previews for the local Enterprise Revenue Integrity Platform operator console (`web/index.html`, `web/app.css`, `web/app.js`).

## Distinction from Historical Acceptance Evidence

- **Immutable historical records:** All prior acceptance runs under `docs/evidence/pass1/`, `docs/evidence/pass2/`, `docs/evidence/pass2-complete/`, `docs/evidence/internal-acceptance/`, `docs/evidence/operator-console/`, `docs/evidence/portable/`, and `docs/evidence/adversarial/` (including all 37 historical screenshots and manifests) remain **preserved byte-for-byte**.
- **Presentation previews (this directory):** Captured against a fresh live local PostgreSQL 17.11 and loopback HTTP contract stack (`Salesforce`, `Stripe`, `NetSuite`) using real Chromium (`1440x1080`, `390x900`, `320x900`), comparing the published `origin/main` dark interface (`before-*.png`) directly against the redesigned Order-to-Cash Audit & Exception Desk (`after-*.png`).

## Captured Views

- `before-login-1440.png` vs `after-login-1440.png`: Local operator authentication surface with the 3-system authority chain (`Salesforce` -> `Stripe` -> `NetSuite`).
- `before-overview-1440.png` vs `after-overview-1440.png`: Q1 invoice reconciliation working paper with double-ruled accounting totals, live ERP-vs-billing variance column, open exception banner, and independent source boundary health.
- `before-operations-1440.png` vs `after-operations-1440.png`: Financial exceptions, exhausted delivery intent, financial rechecks, and exact-content review queue.
- `after-lineage-1440.png` and `after-audit-1440.png`: Fresh independent receiver readback and append-only decision ledger.
- `after-mobile-overview-390.png` and `after-mobile-overview-320.png`: Zero-overflow narrow-viewport layouts.

Exact SHA-256 bindings for baseline web files, redesigned web files, and all preview captures are recorded in [provenance.json](provenance.json).
