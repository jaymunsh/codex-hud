---
name: hud
description: Use when the user asks to inspect, run, configure, or troubleshoot the local Codex HUD plugin.
---

# Codex HUD

Use the bundled script to render the local HUD:

```bash
~/plugins/codex-hud/scripts/codex-hud once
~/plugins/codex-hud/scripts/codex-hud once --compact
~/plugins/codex-hud/scripts/codex-hud watch
~/plugins/codex-hud/scripts/codex-hud launch
~/plugins/codex-hud/scripts/codex-with-hud
~/plugins/codex-hud/scripts/codex-hud doctor
```

The HUD reads `~/.codex/sessions/**/rollout-*.jsonl` and optional hook state
from `~/.codex-hud/state.json`. It does not patch Codex and does not replace
Codex's built-in `/statusline`; it is meant for an external terminal pane,
tmux status command, or quick one-shot inspection.

For always-on usage, run `./install.sh --activate-shell` from the plugin source.
This adds a marked zsh alias so `codex` invokes `codex-with-hud`, which opens a
tmux side pane for the HUD when tmux is available. On macOS without tmux, it
opens HUD in Terminal.app.

If hooks are not recording, ask the user to install/enable the plugin, restart
Codex, then review and trust the bundled hooks with `/hooks`.
