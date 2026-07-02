# Security

Codex HUD reads local Codex session logs and optional hook payloads. Those files
can contain prompts, file paths, command output, and other sensitive development
context.

## Reporting

For now, report security issues privately to the repository owner before opening
a public issue.

## Project Commitments

- No telemetry.
- No network calls from the HUD script.
- No command approval, denial, or mutation from bundled hooks.
- No secrets written outside `~/.codex-hud`.
