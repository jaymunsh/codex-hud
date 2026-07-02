# Distribution

## Current Local Flow

```bash
./install.sh
```

The installer copies the plugin to `~/plugins/codex-hud` and updates
`~/.agents/plugins/marketplace.json`. When Codex CLI is available, it also runs
`codex plugin add codex-hud@personal`. That path matches the bundled hook
commands.

For always-on usage:

```bash
./install.sh --activate-shell
source ~/.zshrc
codex
```

This adds a marked zsh alias so `codex` invokes
`~/plugins/codex-hud/scripts/codex-with-hud`.

Use `./install.sh --skip-plugin-add` only for tests or packaging workflows that
should not call the local Codex CLI.

## GitHub Marketplace Shape

For a public marketplace, use a separate marketplace repo with this plugin under
`plugins/codex-hud` and a root `.agents/plugins/marketplace.json` entry:

```json
{
  "name": "codex-hud",
  "interface": {
    "displayName": "Codex HUD"
  },
  "plugins": [
    {
      "name": "codex-hud",
      "source": {
        "source": "local",
        "path": "./plugins/codex-hud"
      },
      "policy": {
        "installation": "AVAILABLE",
        "authentication": "ON_INSTALL"
      },
      "category": "Productivity"
    }
  ]
}
```

Then users can add the marketplace:

```bash
codex plugin marketplace add owner/codex-hud-marketplace
codex plugin add codex-hud@codex-hud
```

Before publishing, verify how Codex resolves plugin-bundled hook command paths
for GitHub marketplace installs. The current local hooks intentionally target
`$HOME/plugins/codex-hud` because that is stable for the personal marketplace
flow. The safest public launch path is therefore "clone this repo and run the
installer" until direct marketplace hook path resolution is confirmed.
