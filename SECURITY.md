# Security Policy

NEURA AI handles authentication sessions, connected-provider credentials, user memories, documents, and task execution. Please treat security reports with care.

## Supported versions
Security fixes are prioritised for the latest code on the `main` branch.

## Reporting a vulnerability
**Do not report exploitable vulnerabilities in a public issue or pull request.**

Use GitHub's private vulnerability reporting feature from the repository's **Security** tab if it is enabled. If private reporting is unavailable, contact the maintainer through a private channel listed on the maintainer's GitHub profile. Include the impact, reproduction steps, affected commit or component, and any suggested mitigation.

Do not access, modify, or retain other users' data while validating a report. Allow maintainers reasonable time to investigate and prepare a fix before public disclosure.

## Deployment security
See [docs/SECURITY.md](docs/SECURITY.md) for implemented controls and the production checklist, and [docs/SETUP.md](docs/SETUP.md) for configuration. Never commit real secrets. If a credential is exposed, revoke or rotate it immediately; deleting it from the latest commit is not sufficient.
