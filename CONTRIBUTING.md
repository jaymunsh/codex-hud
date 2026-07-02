# Contributing

Codex HUD is intentionally small and local-first.

Before opening a PR:

```bash
npm test
node scripts/codex-hud.mjs doctor
```

Design rules:

- Do not patch or rebuild Codex.
- Do not send telemetry or make background network calls.
- Keep compact output useful under 120 columns.
- Prefer tolerant parsers for rollout logs; unknown events should be ignored,
  not treated as fatal.
- Keep hooks observational. They should write local state only.
