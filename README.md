# Codex HUD

[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

[한국어](README.ko.md)

A patch-free, local HUD for Codex CLI.

Codex HUD reads Codex rollout logs and optional plugin hook events, then renders
a compact view of the current session: model, project, Git state, context usage,
rate-limit windows, tool activity, plan progress, and recent prompt/status text.

It is designed as a practical companion to Codex's built-in `/statusline`.
`/statusline` is great for first-party footer items; Codex HUD is for people
who want a more readable external panel without rebuilding or patching Codex.

## Preview

```text
Codex HUD gpt-5.3-codex | /Users/me/project git:(main*)
Context ████████████ 100% (502k/258k) | Usage 5h 5% resets 3h 20m | 7d 1% resets 6d 23h
Tools   done sh sed -n ... | done sh git clone ... | run sh npm test
Plan    2/4 Add release-ready docs and tests
Prompt  Build a Codex CLI HUD plugin
```

Compact mode is built for tmux, terminal titles, or a narrow split:

```text
[gpt-5.3-codex] project-hud main* | ctx 100% | 5h 5% 3h 20m | run npm test
```

## Install

From this repository:

```bash
cd codex-hud
./install.sh
```

Restart Codex, then open `/hooks` and trust the Codex HUD hooks if you want
event capture. The HUD still works without hooks by reading rollout logs.

## Always-On Mode

Codex plugins can install skills and hooks, but they cannot directly create a
long-running terminal side panel when Codex starts. Codex HUD ships a wrapper
that opens Codex and HUD together:

- Inside tmux: split the current window and run HUD in the side pane.
- Outside tmux with tmux installed: create a new tmux session with Codex and HUD panes.
- On macOS without tmux: open HUD in Terminal.app and run Codex in the current terminal.
- On Linux without tmux: try common terminal emulators, then fall back to plain Codex.

One-time launch:

```bash
~/plugins/codex-hud/scripts/codex-with-hud
```

Make every new `codex` command use the HUD wrapper:

```bash
./install.sh --activate-shell
source ~/.zshrc
codex
```

The shell integration adds a marked alias block to `~/.zshrc`:

```bash
alias codex="$HOME/plugins/codex-hud/scripts/codex-with-hud"
```

Use `CODEX_HUD_DISABLE=1 codex` to bypass the wrapper for one run. If tmux is
not installed and no supported terminal can be opened, the wrapper prints a
short warning and runs plain Codex.

## Commands

```bash
~/plugins/codex-hud/scripts/codex-hud once
~/plugins/codex-hud/scripts/codex-hud once --compact
~/plugins/codex-hud/scripts/codex-hud watch
~/plugins/codex-hud/scripts/codex-hud launch
~/plugins/codex-hud/scripts/codex-hud doctor
```

Use a specific session log:

```bash
~/plugins/codex-hud/scripts/codex-hud once --rollout ~/.codex/sessions/2026/07/02/rollout-example.jsonl
```

tmux example:

```tmux
set -g status-right '#(~/plugins/codex-hud/scripts/codex-hud once --compact --no-color --width 120)'
set -g status-interval 2
```

## What It Shows

- Current model, project path, Git branch, and dirty state
- Context tokens and context-window percentage
- Five-hour and seven-day rate-limit windows when present in Codex logs
- Active and recent tool calls from rollout logs
- Current task plan progress when `update_plan` is used
- Last prompt, last visible assistant status update, and latest HUD hook event

## Hook Behavior

The plugin bundles `hooks/hooks.json`. When the plugin is installed and enabled,
Codex can load those hooks after restart. Review and trust them with `/hooks` in
the CLI. Hook output is written to `~/.codex-hud/events.jsonl` and
`~/.codex-hud/state.json`.

The hooks are observational only. They append local JSON state and do not block,
rewrite, or approve commands.

## Privacy

Codex HUD is local-only. It reads files under `~/.codex` and writes HUD state
under `~/.codex-hud`. It does not make network calls and does not collect
telemetry.

## Distribution Notes

This is ready for a personal local marketplace today. For a public GitHub
marketplace, the remaining product work is mainly packaging: decide whether the
marketplace repo stores the plugin at `plugins/codex-hud` or publishes this repo
as a source consumed by a separate marketplace file.

Codex currently exposes a built-in `/statusline` item picker rather than a
public command-based status-line API. Codex HUD therefore uses an external panel
or tmux-style command output instead of pretending to be a native footer item.
The optional shell integration is what makes the wrapper feel automatic for
every new `codex` launch.

## Development

```bash
npm test
node scripts/codex-hud.mjs doctor
```

If you have the Codex plugin creator validation script installed, also run its
`validate_plugin.py` against the repository root.

See `docs/ROADMAP.md` for the product direction and `docs/DISTRIBUTION.md` for
the public marketplace packaging plan.
