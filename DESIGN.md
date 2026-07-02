# Codex HUD Design System

## 1. Atmosphere & Identity

Codex HUD should feel like a terminal-native instrument panel: dense, readable,
and calm under pressure. The signature is stacked usage bars with muted labels,
so context and limits are understood before reading the numbers.

## 2. Color

### Palette

| Role | Token | ANSI | Usage |
|------|-------|------|-------|
| Text/primary | hud.text.primary | 37;1 | Model, project, active values |
| Text/secondary | hud.text.secondary | 90 | Labels and reset hints |
| Text/accent | hud.text.accent | 36;1 | Model badge and reasoning effort |
| Bar/context | hud.bar.context | 92 | Bright green context usage |
| Bar/usage | hud.bar.usage | 34;1 | Blue five-hour usage |
| Bar/weekly | hud.bar.weekly | 34;1 | Blue weekly usage |
| Status/success | hud.status.success | 32 | Completed tools |
| Status/warning | hud.status.warning | 33;1 | Active tools |
| Status/error | hud.status.error | 31;1 | Failed tools |

### Rules

- Context uses bright green. Usage and Weekly use the same restrained blue.
- Labels stay muted; bars and percentages carry emphasis.
- No network or browser-only color features. Output must degrade cleanly with
  `--no-color`.

## 3. Typography

### Scale

Terminal output uses the user's monospace font. Hierarchy comes from spacing,
label alignment, color, and bar density rather than font size.

### Font Stack

- Mono: user terminal monospace

### Rules

- Keep labels fixed-width for scanability.
- Keep compact mode readable at 100-120 columns.

## 4. Spacing & Layout

### Base Unit

Terminal spacing derives from one character cell.

| Token | Value | Usage |
|-------|-------|-------|
| cell.1 | 1 column | Label/value gap |
| cell.2 | 2 columns | Major inline separation |
| bar.short | 8 columns | Compact bars |
| bar.default | 10 columns | Full HUD bars |

### Grid

- Full mode: identity row, single metrics row, optional activity rows.
- Compact mode: one line with abbreviated metric labels.

### Rules

- Header row is `[Model Effort] | Git | Session time`.
- Metrics row is `Context bar | Usage bar (remaining) | Weekly bar (remaining)` when it fits.
- If it does not fit, wrap as `Context bar` followed by a grouped `Usage bar | Weekly bar` line.
- Lines must fit within the requested `--width`.

## 5. Components

### Metric Bar

- **Structure**: label, colored bar, percentage, optional detail.
- **Variants**: context, usage, weekly.
- **Spacing**: one cell after label, one cell after bar.
- **States**: empty, normal, warning, critical.
- **Accessibility**: percentage is always printed as text; bar is not the only signal.
- **Motion**: none.

### Activity Line

- **Structure**: label plus active/recent tool chips.
- **Variants**: active, done, failed.
- **Spacing**: pipe-separated chips.
- **States**: empty omitted.
- **Accessibility**: words `run`, `done`, and `fail` are printed.
- **Motion**: none.

## 6. Motion & Interaction

No animation inside generated output. Watch mode refreshes the whole frame at a
fixed interval.

Always-on mode opens the HUD through `codex-with-hud`. tmux gets an integrated
side pane; macOS without tmux gets a separate Terminal.app HUD window. The Codex
surface remains primary, and the HUD surface is observational.

## 7. Depth & Surface

### Strategy

Terminal tonal-shift: hierarchy is created by muted labels, bright values, and
solid metric bars. No borders, shadows, or decorative frames.
