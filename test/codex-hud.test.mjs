#!/usr/bin/env node
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const script = path.join(root, 'scripts', 'codex-hud.mjs');
const fixture = path.join(root, 'test', 'fixtures', 'rollout-sample.jsonl');

const json = execFileSync(process.execPath, [script, 'once', '--json', '--rollout', fixture, '--no-color'], {
  encoding: 'utf8',
});
const snapshot = JSON.parse(json);
assert.equal(snapshot.model, 'gpt-5.3-codex');
assert.equal(snapshot.reasoningEffort, 'high');
assert.equal(snapshot.contextPercent, 25);
assert.equal(snapshot.plan.length, 2);
assert.equal(snapshot.activeTools[0].label, 'sh npm test');

const compact = execFileSync(process.execPath, [script, 'once', '--compact', '--rollout', fixture, '--no-color', '--width', '120'], {
  encoding: 'utf8',
});
assert.match(compact, /\[gpt-5\.3-codex high\]/);
assert.match(compact, /C .*25%/);
assert.match(compact, /U .*25%/);
assert.match(compact, /W .*10%/);
assert.match(compact, /run sh npm test/);

const full = execFileSync(process.execPath, [script, 'once', '--rollout', fixture, '--no-color', '--width', '120'], {
  encoding: 'utf8',
});
assert.match(full, /\[gpt-5\.3-codex high\] \| git:\(none\) \| session/);
assert.match(full, /Context ███░░░░░░░ 25%/);
assert.match(full, /Usage\s+███░░░░░░░ 25%/);
assert.match(full, /Weekly\s+█░░░░░░░░░ 10%/);

const narrow = execFileSync(process.execPath, [script, 'once', '--rollout', fixture, '--no-color', '--width', '82'], {
  encoding: 'utf8',
});
const narrowLines = narrow.trimEnd().split('\n');
assert.match(narrowLines[1] || '', /^Context /);
assert.match(narrowLines[2] || '', /^Usage\s+/);
assert.match(narrowLines[2] || '', / \| Weekly\s+/);
assert.doesNotMatch(narrowLines[1] || '', /Weekly/);

const stateDir = fs.mkdtempSync(path.join(os.tmpdir(), 'codex-hud-test-'));
execFileSync(process.execPath, [script, 'hook', 'UnitTest', '--state-dir', stateDir], {
  input: '{"ok":true}',
  encoding: 'utf8',
});
const state = JSON.parse(fs.readFileSync(path.join(stateDir, 'state.json'), 'utf8'));
assert.equal(state.latestEvent.event, 'UnitTest');

const help = execFileSync(process.execPath, [script, '--help'], {
  encoding: 'utf8',
});
assert.match(help, /codex-hud launch \[codex args\.\.\.\]/);
assert.match(help, /CODEX_HUD_DISABLE=1/);

console.log('codex-hud tests passed');
