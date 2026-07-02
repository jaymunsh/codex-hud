#!/usr/bin/env sh
set -eu

PLUGIN_NAME=codex-hud
SOURCE_DIR=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
TARGET_DIR="$HOME/plugins/$PLUGIN_NAME"
MARKETPLACE_DIR="$HOME/.agents/plugins"
MARKETPLACE_FILE="$MARKETPLACE_DIR/marketplace.json"
ACTIVATE_SHELL=0
SKIP_PLUGIN_ADD=0

while [ "$#" -gt 0 ]; do
  case "$1" in
    --activate-shell)
      ACTIVATE_SHELL=1
      ;;
    --skip-plugin-add)
      SKIP_PLUGIN_ADD=1
      ;;
    --help|-h)
      echo "Usage: ./install.sh [--activate-shell] [--skip-plugin-add]"
      echo "  --activate-shell  Add a zsh alias so 'codex' opens Codex HUD automatically."
      echo "  --skip-plugin-add Skip automatic 'codex plugin add codex-hud@personal'."
      exit 0
      ;;
    *)
      echo "Unknown option: $1" >&2
      exit 2
      ;;
  esac
  shift
done

mkdir -p "$HOME/plugins" "$MARKETPLACE_DIR"
rm -rf "$TARGET_DIR"
mkdir -p "$TARGET_DIR"

cp -R "$SOURCE_DIR/.codex-plugin" "$TARGET_DIR/.codex-plugin"
cp -R "$SOURCE_DIR/hooks" "$TARGET_DIR/hooks"
cp -R "$SOURCE_DIR/scripts" "$TARGET_DIR/scripts"
cp -R "$SOURCE_DIR/skills" "$TARGET_DIR/skills"
cp "$SOURCE_DIR/README.md" "$TARGET_DIR/README.md"
cp "$SOURCE_DIR/README.ko.md" "$TARGET_DIR/README.ko.md"
cp "$SOURCE_DIR/LICENSE" "$TARGET_DIR/LICENSE"
cp "$SOURCE_DIR/SECURITY.md" "$TARGET_DIR/SECURITY.md"
cp "$SOURCE_DIR/CONTRIBUTING.md" "$TARGET_DIR/CONTRIBUTING.md"
cp "$SOURCE_DIR/DESIGN.md" "$TARGET_DIR/DESIGN.md"
cp "$SOURCE_DIR/package.json" "$TARGET_DIR/package.json"
cp -R "$SOURCE_DIR/docs" "$TARGET_DIR/docs"
cp -R "$SOURCE_DIR/examples" "$TARGET_DIR/examples"
chmod +x "$TARGET_DIR/scripts/codex-hud" "$TARGET_DIR/scripts/codex-hud.mjs" "$TARGET_DIR/scripts/codex-with-hud"

node "$SOURCE_DIR/scripts/write-marketplace.mjs" "$MARKETPLACE_FILE"

PLUGIN_ADD_STATUS=skipped
if [ "$SKIP_PLUGIN_ADD" -eq 0 ]; then
  if command -v codex >/dev/null 2>&1; then
    if codex plugin add codex-hud@personal; then
      PLUGIN_ADD_STATUS=installed
    else
      PLUGIN_ADD_STATUS=failed
    fi
  else
    PLUGIN_ADD_STATUS=missing-codex
  fi
fi

if [ "$ACTIVATE_SHELL" -eq 1 ]; then
  SHELL_RC="${ZDOTDIR:-$HOME}/.zshrc"
  START_MARK="# >>> codex-hud shell integration >>>"
  END_MARK="# <<< codex-hud shell integration <<<"
  TMP_FILE=$(mktemp)

  if [ -f "$SHELL_RC" ]; then
    awk -v start="$START_MARK" -v end="$END_MARK" '
      $0 == start { skip = 1; next }
      $0 == end { skip = 0; next }
      skip != 1 { print }
    ' "$SHELL_RC" > "$TMP_FILE"
  else
    : > "$TMP_FILE"
  fi

  {
    printf '\n%s\n' "$START_MARK"
    printf 'alias codex="$HOME/plugins/codex-hud/scripts/codex-with-hud"\n'
    printf '%s\n' "$END_MARK"
  } >> "$TMP_FILE"

  mv "$TMP_FILE" "$SHELL_RC"
  echo "Shell integration enabled in $SHELL_RC"
fi

echo "Installed $PLUGIN_NAME to $TARGET_DIR"
echo "Marketplace: $MARKETPLACE_FILE"
case "$PLUGIN_ADD_STATUS" in
  installed)
    echo "Codex plugin enabled: codex-hud@personal"
    ;;
  failed)
    echo "Codex plugin add failed; run manually: codex plugin add codex-hud@personal"
    ;;
  missing-codex)
    echo "Codex CLI not found; run later: codex plugin add codex-hud@personal"
    ;;
  skipped)
    echo "Plugin add skipped; run manually: codex plugin add codex-hud@personal"
    ;;
esac
if [ "$ACTIVATE_SHELL" -eq 1 ]; then
  echo "Restart your terminal or run: source \"${ZDOTDIR:-$HOME}/.zshrc\""
  echo "Then 'codex' will open with Codex HUD by tmux pane or terminal window."
else
  echo "Optional always-on mode: ./install.sh --activate-shell"
fi
