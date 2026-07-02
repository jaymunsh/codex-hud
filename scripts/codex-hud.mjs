#!/usr/bin/env node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { execFileSync, spawn, spawnSync } from 'node:child_process';

const ANSI_RE = /\x1b\[[0-9;]*m/g;

const DEFAULTS = {
  codexHome: process.env.CODEX_HOME || path.join(os.homedir(), '.codex'),
  stateDir: process.env.CODEX_HUD_HOME || path.join(os.homedir(), '.codex-hud'),
  intervalMs: 1500,
  width: Number.parseInt(process.env.CODEX_HUD_WIDTH || process.env.COLUMNS || '0', 10) || 120,
  color: process.env.NO_COLOR !== '1' && process.env.FORCE_COLOR !== '0',
};

function usage() {
  console.log(`codex-hud

Usage:
  codex-hud once [--compact] [--json]
  codex-hud watch [--compact] [--interval <ms>]
  codex-hud launch [codex args...]
  codex-hud hook <event-name>
  codex-hud doctor

Options:
  --rollout <path>      Read a specific Codex rollout JSONL file.
  --codex-home <path>   Override CODEX_HOME, default ~/.codex.
  --state-dir <path>    Override HUD state dir, default ~/.codex-hud.
  --width <columns>     Render width for compact output.
  --no-color            Disable ANSI color.

Launch env:
  CODEX_HUD_PANE_WIDTH  HUD pane or terminal width, default 64.
  CODEX_HUD_CODEX_BIN   Codex executable, default codex.
  CODEX_HUD_DISABLE=1   Run Codex without opening HUD.
`);
}

function parseArgs(argv) {
  const args = {
    command: 'once',
    compact: false,
    json: false,
    clear: true,
    codexHome: DEFAULTS.codexHome,
    stateDir: DEFAULTS.stateDir,
    intervalMs: DEFAULTS.intervalMs,
    width: DEFAULTS.width,
    color: DEFAULTS.color,
    rollout: undefined,
    hookEvent: undefined,
    codexArgs: [],
  };

  const rest = [...argv];
  if (rest[0] && !rest[0].startsWith('-')) {
    args.command = rest.shift();
  }

  if (args.command === 'hook' && rest[0] && !rest[0].startsWith('-')) {
    args.hookEvent = rest.shift();
  }

  if (args.command === 'launch') {
    args.codexArgs = rest;
    return args;
  }

  for (let i = 0; i < rest.length; i += 1) {
    const arg = rest[i];
    if (arg === '--compact') args.compact = true;
    else if (arg === '--json') args.json = true;
    else if (arg === '--no-clear') args.clear = false;
    else if (arg === '--no-color') args.color = false;
    else if (arg === '--rollout' && rest[i + 1]) args.rollout = rest[++i];
    else if (arg === '--codex-home' && rest[i + 1]) args.codexHome = rest[++i];
    else if (arg === '--state-dir' && rest[i + 1]) args.stateDir = rest[++i];
    else if (arg === '--interval' && rest[i + 1]) args.intervalMs = positiveInt(rest[++i], DEFAULTS.intervalMs);
    else if (arg === '--width' && rest[i + 1]) args.width = positiveInt(rest[++i], DEFAULTS.width);
    else if (arg === '--help' || arg === '-h') {
      usage();
      process.exit(0);
    }
  }

  return args;
}

function positiveInt(value, fallback) {
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function readJsonLineFile(file) {
  if (!file || !fs.existsSync(file)) return [];
  const text = fs.readFileSync(file, 'utf8');
  const out = [];
  for (const line of text.split('\n')) {
    if (!line.trim()) continue;
    try {
      out.push(JSON.parse(line));
    } catch {
      out.push({ type: 'invalid_json', raw: line.slice(0, 240) });
    }
  }
  return out;
}

function findLatestRollout(codexHome) {
  const root = path.join(codexHome, 'sessions');
  if (!fs.existsSync(root)) return undefined;

  let latest;
  let latestMtime = -1;
  const stack = [root];

  while (stack.length > 0) {
    const dir = stack.pop();
    let entries = [];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      continue;
    }

    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        stack.push(full);
        continue;
      }
      if (!entry.isFile() || !entry.name.startsWith('rollout-') || !entry.name.endsWith('.jsonl')) {
        continue;
      }
      const stat = fs.statSync(full);
      if (stat.mtimeMs > latestMtime) {
        latest = full;
        latestMtime = stat.mtimeMs;
      }
    }
  }

  return latest;
}

function emptySnapshot(source) {
  return {
    source,
    sessionId: undefined,
    cwd: process.cwd(),
    cliVersion: undefined,
    model: undefined,
    reasoningEffort: undefined,
    state: 'idle',
    contextTokens: undefined,
    contextWindow: undefined,
    contextPercent: undefined,
    ratePrimary: undefined,
    rateSecondary: undefined,
    plan: [],
    activeTools: [],
    recentTools: [],
    latestPrompt: undefined,
    latestAgentMessage: undefined,
    sessionStartedAt: undefined,
    updatedAt: undefined,
  };
}

function buildSnapshot(rolloutPath, stateDir) {
  const snapshot = emptySnapshot(rolloutPath || 'no-rollout');
  const running = new Map();
  const tools = [];

  for (const item of readJsonLineFile(rolloutPath)) {
    const at = parseDate(item.timestamp) || new Date();
    snapshot.updatedAt = at.toISOString();

    if (item.type === 'session_meta' && item.payload && typeof item.payload === 'object') {
      snapshot.sessionId = stringValue(item.payload.session_id) || stringValue(item.payload.id);
      snapshot.cwd = stringValue(item.payload.cwd) || snapshot.cwd;
      snapshot.cliVersion = stringValue(item.payload.cli_version);
      snapshot.sessionStartedAt = stringValue(item.payload.timestamp) || item.timestamp || snapshot.sessionStartedAt;
      continue;
    }

    if (item.type === 'turn_context' && item.payload && typeof item.payload === 'object') {
      snapshot.cwd = stringValue(item.payload.cwd) || snapshot.cwd;
      snapshot.model = stringValue(item.payload.model) || snapshot.model;
      snapshot.reasoningEffort = reasoningEffortFrom(item.payload) || snapshot.reasoningEffort;
      continue;
    }

    if (item.type === 'event_msg' && item.payload && typeof item.payload === 'object') {
      applyEventPayload(snapshot, item.payload, at);
      continue;
    }

    if (item.type === 'response_item' && item.payload && typeof item.payload === 'object') {
      applyResponseItem(snapshot, item.payload, at, running, tools);
    }
  }

  for (const tool of running.values()) {
    tool.status = 'running';
  }

  const hookState = readHookState(stateDir);
  if (hookState?.latestEvent) {
    snapshot.hookEvent = hookState.latestEvent;
  }

  const allTools = [...tools, ...running.values()].sort((a, b) => a.startedAt - b.startedAt);
  snapshot.activeTools = allTools.filter((tool) => tool.status === 'running').slice(-6);
  snapshot.recentTools = allTools.filter((tool) => tool.status !== 'running').slice(-8);
  snapshot.git = gitInfo(snapshot.cwd);

  return snapshot;
}

function applyEventPayload(snapshot, payload, at) {
  if (payload.type === 'task_started') {
    snapshot.state = 'running';
    snapshot.contextWindow = numberValue(payload.model_context_window) || snapshot.contextWindow;
    if (!snapshot.sessionStartedAt && numberValue(payload.started_at)) {
      snapshot.sessionStartedAt = new Date(payload.started_at * 1000).toISOString();
    }
    return;
  }

  if (payload.type === 'token_count') {
    const info = payload.info || {};
    const total = info.total_token_usage || {};
    const last = info.last_token_usage || {};
    snapshot.contextTokens = numberValue(last.input_tokens) || numberValue(total.total_tokens) || snapshot.contextTokens;
    snapshot.contextWindow = numberValue(info.model_context_window) || snapshot.contextWindow;
    if (snapshot.contextTokens !== undefined && snapshot.contextWindow) {
      snapshot.contextPercent = clamp(Math.round((snapshot.contextTokens / snapshot.contextWindow) * 100), 0, 100);
    }
    snapshot.ratePrimary = parseRate(payload.rate_limits?.primary);
    snapshot.rateSecondary = parseRate(payload.rate_limits?.secondary);
    snapshot.planType = stringValue(payload.rate_limits?.plan_type);
    return;
  }

  if (payload.type === 'user_message') {
    snapshot.latestPrompt = trimOneLine(stringValue(payload.message), 120);
    return;
  }

  if (payload.type === 'agent_message') {
    snapshot.latestAgentMessage = trimOneLine(stringValue(payload.message), 120);
  }
}

function applyResponseItem(snapshot, payload, at, running, tools) {
  if (payload.type === 'function_call') {
    const callId = stringValue(payload.call_id) || `${payload.name || 'tool'}-${at.getTime()}`;
    const label = toolLabel(payload.name, payload.arguments);
    const tool = { id: callId, label, status: 'running', startedAt: at.getTime(), endedAt: undefined };
    running.set(callId, tool);

    if (payload.name === 'update_plan') {
      const parsed = parseJsonObject(payload.arguments);
      if (Array.isArray(parsed?.plan)) {
        snapshot.plan = parsed.plan
          .map((item) => ({ step: stringValue(item?.step), status: stringValue(item?.status) }))
          .filter((item) => item.step && item.status);
      }
    }
    return;
  }

  if (payload.type === 'function_call_output') {
    const callId = stringValue(payload.call_id);
    if (!callId) return;
    const tool = running.get(callId);
    if (!tool) return;
    tool.status = outputLooksFailed(payload.output) ? 'failed' : 'done';
    tool.endedAt = at.getTime();
    running.delete(callId);
    tools.push(tool);
  }
}

function parseRate(value) {
  if (!value || typeof value !== 'object') return undefined;
  const usedPercent = numberValue(value.used_percent);
  if (usedPercent === undefined) return undefined;
  return {
    usedPercent,
    windowMinutes: numberValue(value.window_minutes),
    resetsAt: numberValue(value.resets_at) ? new Date(value.resets_at * 1000).toISOString() : undefined,
  };
}

function readHookState(stateDir) {
  const file = path.join(stateDir, 'state.json');
  if (!fs.existsSync(file)) return undefined;
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return undefined;
  }
}

function gitInfo(cwd) {
  if (!cwd || !fs.existsSync(cwd)) return undefined;
  try {
    const branch = execFileSync('git', ['-C', cwd, 'branch', '--show-current'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    const status = execFileSync('git', ['-C', cwd, 'status', '--porcelain'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
    return { branch: branch || 'detached', dirty: status.trim().length > 0 };
  } catch {
    return undefined;
  }
}

function toolLabel(name, rawArgs) {
  const parsed = parseJsonObject(rawArgs);
  if (name === 'exec_command') return shorten(`sh ${parsed?.cmd || ''}`, 48);
  if (name === 'apply_patch') return 'patch';
  if (name === 'update_plan') return 'plan';
  if (name === 'imagegen') return 'image';
  if (name) return shorten(name.replace(/^functions\./, ''), 42);
  return 'tool';
}

function outputLooksFailed(output) {
  const text = typeof output === 'string' ? output : JSON.stringify(output || '');
  return /Process exited with code [1-9]/.test(text) || /error:/i.test(text.slice(0, 500));
}

function parseJsonObject(value) {
  if (!value) return undefined;
  if (typeof value === 'object') return value;
  if (typeof value !== 'string') return undefined;
  try {
    return JSON.parse(value);
  } catch {
    return undefined;
  }
}

function parseDate(value) {
  if (typeof value !== 'string') return undefined;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? undefined : date;
}

function numberValue(value) {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

function stringValue(value) {
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}

function reasoningEffortFrom(payload) {
  return stringValue(payload?.reasoning_effort)
    || stringValue(payload?.reasoningEffort)
    || stringValue(payload?.collaboration_mode?.settings?.reasoning_effort)
    || stringValue(payload?.collaborationMode?.settings?.reasoningEffort);
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function shorten(value, max) {
  const text = trimOneLine(String(value || ''), max + 1);
  return visibleLength(text) > max ? `${text.slice(0, Math.max(0, max - 1))}~` : text;
}

function trimOneLine(value, max) {
  if (!value) return undefined;
  return String(value).replace(/\s+/g, ' ').trim().slice(0, max);
}

function visibleLength(text) {
  return displayWidth(String(text || '').replace(ANSI_RE, ''));
}

function charWidth(char) {
  const code = char.codePointAt(0) || 0;
  if (code === 0) return 0;
  if (code < 32 || (code >= 0x7f && code < 0xa0)) return 0;
  if (
    code >= 0x1100 && (
      code <= 0x115f ||
      code === 0x2329 ||
      code === 0x232a ||
      (code >= 0x2e80 && code <= 0xa4cf && code !== 0x303f) ||
      (code >= 0xac00 && code <= 0xd7a3) ||
      (code >= 0xf900 && code <= 0xfaff) ||
      (code >= 0xfe10 && code <= 0xfe19) ||
      (code >= 0xfe30 && code <= 0xfe6f) ||
      (code >= 0xff00 && code <= 0xff60) ||
      (code >= 0xffe0 && code <= 0xffe6)
    )
  ) {
    return 2;
  }
  return 1;
}

function displayWidth(text) {
  let width = 0;
  for (const char of String(text || '')) {
    width += charWidth(char);
  }
  return width;
}

function colorize(enabled, code, text) {
  return enabled ? `\x1b[${code}m${text}\x1b[0m` : text;
}

function bar(percent, width = 12) {
  const bounded = clamp(Math.round(percent), 0, 100);
  const filled = Math.round((bounded / 100) * width);
  return `${'█'.repeat(filled)}${'░'.repeat(width - filled)}`;
}

function colorBar(args, percent, width, colorCode) {
  const bounded = clamp(Math.round(percent), 0, 100);
  const filled = Math.round((bounded / 100) * width);
  if (!args.color) return bar(bounded, width);
  const full = filled > 0 ? colorize(true, `${colorCode};1`, '█'.repeat(filled)) : '';
  const empty = width - filled > 0 ? colorize(true, '2;90', '░'.repeat(width - filled)) : '';
  return `${full}${empty}`;
}

function formatTokens(value) {
  if (value === undefined) return '--';
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`;
  if (value >= 1_000) return `${Math.round(value / 1000)}k`;
  return String(value);
}

function formatRemaining(iso) {
  if (!iso) return '--';
  const diff = new Date(iso).getTime() - Date.now();
  if (!Number.isFinite(diff) || diff <= 0) return 'now';
  const minutes = Math.ceil(diff / 60000);
  if (minutes >= 1440) return `${Math.floor(minutes / 1440)}d ${Math.floor((minutes % 1440) / 60)}h`;
  if (minutes >= 60) return `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
  return `${minutes}m`;
}

function formatDurationSince(iso) {
  if (!iso) return '--';
  const started = new Date(iso).getTime();
  if (!Number.isFinite(started)) return '--';
  const seconds = Math.max(0, Math.floor((Date.now() - started) / 1000));
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${minutes}m`;
  return `${Math.max(1, minutes)}m`;
}

function percentColor(args, percent, text) {
  if (percent >= 90) return colorize(args.color, '31;1', text);
  if (percent >= 70) return colorize(args.color, '33;1', text);
  return colorize(args.color, '36', text);
}

function metricLine(args, label, percent, options = {}) {
  const width = options.width || 10;
  const color = options.color || '36';
  const detail = options.detail ? ` ${colorize(args.color, '90', options.detail)}` : '';
  const paddedLabel = label.padEnd(7, ' ');
  if (percent === undefined) {
    return `${colorize(args.color, '90', paddedLabel)} ${colorize(args.color, '2;90', '░'.repeat(width))} --${detail}`;
  }
  return `${colorize(args.color, '90', paddedLabel)} ${colorBar(args, percent, width, color)} ${colorize(args.color, color, `${Math.round(percent)}%`)}${detail}`;
}

function compactMetric(args, label, percent, color, detail = '') {
  const value = percent === undefined
    ? `${colorize(args.color, '2;90', '░'.repeat(6))} --`
    : `${colorBar(args, percent, 6, color)} ${colorize(args.color, color, `${Math.round(percent)}%`)}`;
  return `${label} ${value}${detail ? ` ${colorize(args.color, '90', detail)}` : ''}`;
}

function modelBadge(snapshot) {
  const model = snapshot.model || 'model?';
  return snapshot.reasoningEffort ? `[${model} ${snapshot.reasoningEffort}]` : `[${model}]`;
}

function render(snapshot, args) {
  if (args.json) return `${JSON.stringify(snapshot, null, 2)}\n`;
  return args.compact ? `${renderCompact(snapshot, args)}\n` : `${renderFull(snapshot, args).join('\n')}\n`;
}

function renderCompact(snapshot, args) {
  const project = path.basename(snapshot.cwd || '') || 'project?';
  const git = snapshot.git?.branch ? ` ${snapshot.git.branch}${snapshot.git.dirty ? '*' : ''}` : '';
  const context = compactMetric(args, 'C', snapshot.contextPercent, '92');
  const rate = compactMetric(args, 'U', snapshot.ratePrimary?.usedPercent, '34;1', snapshot.ratePrimary ? formatRemaining(snapshot.ratePrimary.resetsAt) : '');
  const weekly = compactMetric(args, 'W', snapshot.rateSecondary?.usedPercent, '34;1', snapshot.rateSecondary ? formatRemaining(snapshot.rateSecondary.resetsAt) : '');
  const active = snapshot.activeTools.length > 0 ? `run ${snapshot.activeTools.map((tool) => tool.label).join(',')}` : 'idle';
  const text = `${colorize(args.color, '36;1', modelBadge(snapshot))} ${project}${git} | ${context} | ${rate} | ${weekly} | ${active}`;
  return fit(text, args.width);
}

function renderFull(snapshot, args) {
  const c = (code, text) => colorize(args.color, code, text);
  const lines = [];
  const git = snapshot.git?.branch ? `git:(${snapshot.git.branch}${snapshot.git.dirty ? '*' : ''})` : 'git:(none)';
  const sessionTime = formatDurationSince(snapshot.sessionStartedAt);
  lines.push(`${c('36;1', modelBadge(snapshot))} ${c('90', '|')} ${c('37;1', git)} ${c('90', '|')} ${c('90', 'session')} ${sessionTime}`);

  const contextDetail = snapshot.contextTokens !== undefined
    ? `(${formatTokens(snapshot.contextTokens)}/${formatTokens(snapshot.contextWindow)})`
    : '';
  const contextLine = metricLine(args, 'Context', snapshot.contextPercent, { color: '92', detail: contextDetail });
  const usageWeeklyLine = [
    metricLine(args, 'Usage', snapshot.ratePrimary?.usedPercent, {
      color: '34;1',
      detail: snapshot.ratePrimary ? `(${formatRemaining(snapshot.ratePrimary.resetsAt)})` : '',
    }),
    metricLine(args, 'Weekly', snapshot.rateSecondary?.usedPercent, {
      color: '34;1',
      detail: snapshot.rateSecondary ? `(${formatRemaining(snapshot.rateSecondary.resetsAt)})` : '',
    }),
  ].join(` ${c('90', '|')} `);
  const allMetricsLine = `${contextLine} ${c('90', '|')} ${usageWeeklyLine}`;
  if (visibleLength(allMetricsLine) <= args.width) {
    lines.push(allMetricsLine);
  } else {
    lines.push(contextLine);
    lines.push(usageWeeklyLine);
  }

  const active = snapshot.activeTools.slice(-3).map((tool) => `${c('33;1', 'run')} ${tool.label}`);
  const recent = snapshot.recentTools.slice(-3).map((tool) => `${tool.status === 'failed' ? c('31;1', 'fail') : c('32', 'done')} ${tool.label}`);
  if (active.length || recent.length) {
    lines.push(`${c('90', 'Tools  ')} ${[...active, ...recent].join(` ${c('90', '|')} `)}`);
  }

  if (snapshot.plan.length > 0) {
    const done = snapshot.plan.filter((item) => item.status === 'completed').length;
    const current = snapshot.plan.find((item) => item.status === 'in_progress') || snapshot.plan.find((item) => item.status !== 'completed');
    lines.push(`${c('90', 'Plan   ')} ${done}/${snapshot.plan.length}${current ? ` ${current.step}` : ''}`);
  }

  if (snapshot.latestPrompt) lines.push(`${c('90', 'Prompt ')} ${snapshot.latestPrompt}`);
  if (snapshot.latestAgentMessage) lines.push(`${c('90', 'Last   ')} ${snapshot.latestAgentMessage}`);
  if (snapshot.hookEvent) lines.push(`${c('90', 'Hook   ')} ${snapshot.hookEvent.event} at ${snapshot.hookEvent.timestamp}`);
  lines.push(c('2', snapshot.source));
  return lines.map((line) => fit(line, args.width));
}

function fit(text, width) {
  if (!width || visibleLength(text) <= width) return text;
  if (width < 4) return text.slice(0, width);
  let out = '';
  let visible = 0;
  for (let i = 0; i < text.length && visible < width - 1;) {
    if (text[i] === '\x1b') {
      const match = text.slice(i).match(ANSI_RE);
      if (match) {
        out += match[0];
        i += match[0].length;
        continue;
      }
    }
    const char = Array.from(text.slice(i))[0];
    const widthToAdd = charWidth(char);
    if (visible + widthToAdd > width - 1) break;
    out += char;
    visible += widthToAdd;
    i += char.length;
  }
  return `${out}${text.includes('\x1b') ? '\x1b[0m' : ''}~`;
}

function readStdin() {
  try {
    return fs.readFileSync(0, 'utf8');
  } catch {
    return '';
  }
}

function runHook(args) {
  fs.mkdirSync(args.stateDir, { recursive: true });
  const raw = readStdin();
  const parsed = parseJsonObject(raw);
  const event = {
    timestamp: new Date().toISOString(),
    event: args.hookEvent || 'unknown',
    cwd: process.cwd(),
    payload: parsed || undefined,
    raw: parsed ? undefined : raw.slice(0, 4000),
  };
  fs.appendFileSync(path.join(args.stateDir, 'events.jsonl'), `${JSON.stringify(event)}\n`);
  fs.writeFileSync(path.join(args.stateDir, 'state.json'), `${JSON.stringify({ latestEvent: event }, null, 2)}\n`);
}

async function watch(args) {
  for (;;) {
    const rollout = args.rollout || findLatestRollout(args.codexHome);
    const snapshot = buildSnapshot(rollout, args.stateDir);
    if (args.clear) process.stdout.write('\x1Bc');
    process.stdout.write(render(snapshot, args));
    await new Promise((resolve) => setTimeout(resolve, args.intervalMs));
  }
}

function doctor(args) {
  const rollout = args.rollout || findLatestRollout(args.codexHome);
  const checks = {
    codexHome: args.codexHome,
    stateDir: args.stateDir,
    latestRollout: rollout || null,
    hookState: fs.existsSync(path.join(args.stateDir, 'state.json')),
    node: process.version,
  };
  console.log(JSON.stringify(checks, null, 2));
}

function shellQuotePart(value) {
  const text = String(value);
  if (/^[A-Za-z0-9_./:=@%+-]+$/.test(text)) return text;
  return `'${text.replace(/'/g, "'\\''")}'`;
}

function shellQuote(parts) {
  return parts.map(shellQuotePart).join(' ');
}

function hasCommand(command) {
  const result = spawnSync('sh', ['-lc', `command -v ${shellQuotePart(command)} >/dev/null 2>&1`], {
    stdio: 'ignore',
  });
  return result.status === 0;
}

function appleScriptString(value) {
  return `"${String(value).replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
}

function openExternalHudTerminal(hudCommand) {
  if (process.platform === 'darwin' && hasCommand('osascript')) {
    const script = [
      'tell application "Terminal"',
      `  do script ${appleScriptString(hudCommand)}`,
      '  activate',
      'end tell',
    ].join('\n');
    const result = spawnSync('osascript', ['-e', script], { stdio: 'ignore' });
    return result.status === 0;
  }

  const linuxTerminals = [
    ['x-terminal-emulator', ['-e', 'sh', '-lc', hudCommand]],
    ['gnome-terminal', ['--', 'sh', '-lc', hudCommand]],
    ['konsole', ['-e', 'sh', '-lc', hudCommand]],
    ['xfce4-terminal', ['--command', `sh -lc ${shellQuotePart(hudCommand)}`]],
    ['alacritty', ['-e', 'sh', '-lc', hudCommand]],
  ];

  for (const [command, commandArgs] of linuxTerminals) {
    if (!hasCommand(command)) continue;
    const result = spawnSync(command, commandArgs, { stdio: 'ignore', detached: true });
    if (result.status === 0 || result.error === undefined) return true;
  }

  return false;
}

function runCodex(codexArgs) {
  const codexBin = process.env.CODEX_HUD_CODEX_BIN || 'codex';
  return new Promise((resolve, reject) => {
    const child = spawn(codexBin, codexArgs, { stdio: 'inherit' });
    child.on('error', reject);
    child.on('exit', (code, signal) => {
      if (signal) {
        process.kill(process.pid, signal);
        return;
      }
      process.exitCode = code ?? 0;
      resolve();
    });
  });
}

async function launchCodex(args) {
  if (process.env.CODEX_HUD_DISABLE === '1') {
    await runCodex(args.codexArgs);
    return;
  }

  const paneWidth = positiveInt(process.env.CODEX_HUD_PANE_WIDTH || '64', 64);
  const hudScript = path.resolve(process.argv[1] || 'codex-hud.mjs');
  const hudCommand = shellQuote([process.execPath, hudScript, 'watch', '--width', String(paneWidth)]);

  if (hasCommand('tmux') && process.env.TMUX) {
    const split = spawnSync('tmux', ['split-window', '-h', '-l', String(paneWidth), hudCommand], {
      stdio: 'inherit',
    });
    if (split.status !== 0) {
      console.error('Could not open the Codex HUD tmux pane. Running Codex without HUD.');
    }
    await runCodex(args.codexArgs);
    return;
  }

  if (!hasCommand('tmux')) {
    if (openExternalHudTerminal(hudCommand)) {
      await runCodex(args.codexArgs);
      return;
    }
    console.error('Could not open a Codex HUD terminal. Running Codex without HUD.');
    await runCodex(args.codexArgs);
    return;
  }

  const session = `codex-hud-${process.pid}`;
  const codexCommand = shellQuote([process.env.CODEX_HUD_CODEX_BIN || 'codex', ...args.codexArgs]);
  const created = spawnSync('tmux', ['new-session', '-d', '-s', session, codexCommand], {
    stdio: 'inherit',
  });

  if (created.status !== 0) {
    console.error('Could not create the Codex HUD tmux session. Running Codex without HUD.');
    await runCodex(args.codexArgs);
    return;
  }

  spawnSync('tmux', ['split-window', '-h', '-l', String(paneWidth), '-t', session, hudCommand], {
    stdio: 'inherit',
  });
  spawnSync('tmux', ['select-pane', '-t', `${session}:0.0`], { stdio: 'ignore' });
  const attached = spawnSync('tmux', ['attach-session', '-t', session], { stdio: 'inherit' });
  process.exitCode = attached.status ?? 0;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.command === 'hook') {
    runHook(args);
    return;
  }
  if (args.command === 'launch') {
    await launchCodex(args);
    return;
  }
  if (args.command === 'doctor') {
    doctor(args);
    return;
  }
  if (args.command === 'watch') {
    await watch(args);
    return;
  }
  if (args.command !== 'once') {
    usage();
    process.exitCode = 2;
    return;
  }
  const rollout = args.rollout || findLatestRollout(args.codexHome);
  const snapshot = buildSnapshot(rollout, args.stateDir);
  process.stdout.write(render(snapshot, args));
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
