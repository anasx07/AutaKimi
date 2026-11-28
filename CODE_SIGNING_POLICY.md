# Code Signing Policy

Free code signing is provided by [SignPath.io](https://signpath.io), using a certificate issued by the **SignPath Foundation**.

## Team Roles

- **Committers & Approvers:** [`@anasx07`](https://github.com/anasx07) (Project Owner & Maintainer)
- **Reviewers:** Repository maintainers with write access to `anasx07/AutaKimi`

## Privacy Policy

AutaKimi is a 100% local-first, privacy-first application. It does not collect telemetry, analytics, user accounts, or personal data, and it never transmits user library or browsing data to external servers.

## Signing Scope & Provenance

- Only official release artifacts built from `main` or release tags (`v*`) via GitHub-hosted runners in [`.github/workflows/release.yml`](./.github/workflows/release.yml) are submitted for signing.
- Binary signing is strictly automated through SignPath's GitHub Actions integration without exposing private signing keys.
