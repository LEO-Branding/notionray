# Security policy

English | [Tiếng Việt](SECURITY.vi.md)

## Reporting a vulnerability

Please report security problems privately. Do not open a public issue or pull request for them.

Use GitHub's private vulnerability reporting: open the **Security** tab of this repository and choose **Report a vulnerability**. Include what you found, the steps or a proof of concept to reproduce it, the version or commit you tested, and what an attacker could do with it.

You will get an acknowledgement through that private thread. Please give us a reasonable time to fix the problem before you disclose it.

## Supported versions

Only the latest `main` branch is supported. Fixes land there; older commits are not patched.

## What is in scope

Reports are especially welcome about:

- Authentication of API keys and agent keys: a key accepted when it should not be, access outside the key's owner, or a leaked secret.
- Private pages reachable through `/p/` or through sharing: a page that was not shared, or a tree share that exposes more than it should.
- Public forms: submissions that bypass limits, read other people's responses, or inject content.
- File upload: type or size checks that can be bypassed, or files served in a way that runs attacker content.
- Task webhooks signed with HMAC: signatures that can be forged, replayed in a harmful way, or skipped.
- Cross-site scripting or HTML injection in pages, public pages or exports.

## Out of scope

- Problems that need an already-compromised server, database or browser.
- Findings from automated scanners with no demonstrated impact.
- Denial of service by sending a very large volume of traffic.
- Issues in your own deployment settings, such as a weak password you chose or an open database port.

## Notes for people running a server

Every `VITE_*` variable is inlined into the public client bundle, so never put a secret in one. Keep API keys, `LLM_API_KEY` and webhook secrets in the server environment only.
