# Dependency Security Remediation

This record documents the targeted transitive dependency remediation applied to `requirements.lock` on top of historical adversarial acceptance baseline `05ec1a91ceb6f34e72406e979a942ab060f0bfed`.

## Remediated advisories

| Package | Previous pinned version | Remediated pinned version | Advisories resolved |
|---|---:|---:|---|
| `filelock` | `4.2.4` | `4.3.0` | 30 advisories (`CVE-2026-144333`–`CVE-2026-144405`) |
| `opentelemetry-api` | `1.45.1` | `1.45.2` | `CVE-2026-126360` |
| `sqlparse` | `0.6.0` | `0.6.1` | `CVE-2026-112307` |

## Verification and historical preservation

- `python -m pip_audit -r requirements.lock --no-deps --disable-pip --strict` reports **zero known vulnerabilities**.
- All **114** historical evidence files under `docs/evidence/adversarial/preserved-files.json`, plus historical acceptance bundles `docs/evidence/adversarial/run01/` and `docs/evidence/adversarial/container-run01/`, remain **byte-for-byte unchanged** and bound to their original `source_commit` revisions.
- Fresh PostgreSQL regression (65 tests), strict `pip_audit`, Playwright browser acceptance (47 checks / 10 accessibility states), isolated non-root container adversarial acceptance (25 probes), and repeated Docker Compose operator acceptance execute against the patched `requirements.lock` in hosted GitHub Actions CI.
- See [remediation.json](remediation.json) for exact baseline and remediated `requirements.lock` SHA-256 digests verified by `scripts/check_adversarial.py`.
