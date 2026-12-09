# Security

## Report a vulnerability

Report it privately through [GitHub private vulnerability reporting](https://github.com/3dyonic/rerunix/security/advisories/new). Do not open a public issue for a vulnerability, a leaked secret or credential, or a way to make Rerunix read or change files it should not.

You get an answer within 7 days. When the fix is out, the advisory is published and you are credited, unless you ask not to be.

## Supported versions

Only the latest release of the `rerunix` package gets security fixes. Run the latest with `npx rerunix@latest`.

## What this repository does

- It holds no secrets, tokens, deploy settings or private notes.
- Every pull request is checked for vulnerable dependencies, leaked secrets and unsafe workflows (`.github/workflows/security.yml`), and by CodeQL.
- The npm package is published from CI through npm Trusted Publishing, with provenance. No npm token is stored anywhere.
- Each GitHub release tarball carries a build provenance attestation and an SBOM.
